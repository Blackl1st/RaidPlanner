import { createServiceClient } from '../_shared/bnet.ts';
import {
  buildCraftDiscordMessage,
  type CraftRequestDbRow,
} from '../_shared/craftDiscord.ts';

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function verifyDiscordSignature(
  req: Request,
  rawBody: string,
  publicKeyHex: string,
): Promise<boolean> {
  const sigHex = req.headers.get('X-Signature-Ed25519') ?? '';
  const timestamp = req.headers.get('X-Signature-Timestamp') ?? '';
  if (!sigHex || !timestamp || !publicKeyHex) return false;

  try {
    const key = await crypto.subtle.importKey(
      'raw',
      hexToBytes(publicKeyHex),
      { name: 'Ed25519' },
      false,
      ['verify'],
    );
    const data = new TextEncoder().encode(timestamp + rawBody);
    return await crypto.subtle.verify('Ed25519', key, hexToBytes(sigHex), data);
  } catch (err) {
    console.error('Ed25519 verification error:', err);
    return false;
  }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function ephemeral(content: string): Response {
  return json({
    type: 4, // CHANNEL_MESSAGE_WITH_SOURCE
    data: { content, flags: 64 }, // EPHEMERAL
  });
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

  const publicKey = (Deno.env.get('DISCORD_PUBLIC_KEY') ?? '').trim();
  if (!publicKey) {
    console.error('DISCORD_PUBLIC_KEY secret is not configured.');
    return json({ error: 'Bot public key not configured' }, 500);
  }

  const rawBody = await req.text();
  const valid = await verifyDiscordSignature(req, rawBody, publicKey);
  if (!valid) {
    return json({ error: 'Invalid request signature' }, 401);
  }

  let interaction: {
    type?: number;
    data?: { custom_id?: string };
    member?: { nick?: string | null; user?: { id?: string; global_name?: string | null; username?: string } };
    user?: { id?: string; global_name?: string | null; username?: string };
  };
  try {
    interaction = JSON.parse(rawBody);
  } catch {
    return json({ error: 'Invalid JSON' }, 400);
  }

  // Discord PING verification
  if (interaction.type === 1) {
    return json({ type: 1 });
  }

  // Message component button clicks
  if (interaction.type !== 3) {
    return ephemeral('Unsupported interaction type.');
  }

  const customId = String(interaction.data?.custom_id ?? '');
  const parts = customId.split(':');
  if (parts.length !== 3 || parts[0] !== 'craft') {
    return ephemeral('Unknown button action.');
  }

  const [, action, requestId] = parts;
  if (action !== 'claim' && action !== 'done' && action !== 'reopen') {
    return ephemeral('Cancelling requests is only available on the website.');
  }

  const discordUser = interaction.member?.user ?? interaction.user;
  const discordUserId = String(discordUser?.id ?? '').trim();
  const fallbackName =
    (interaction.member?.nick && interaction.member.nick.trim()) ||
    (discordUser?.global_name && discordUser.global_name.trim()) ||
    (discordUser?.username && discordUser.username.trim()) ||
    'Crafter';

  const serviceClient = createServiceClient();

  const { data: reqRow, error: rErr } = await serviceClient
    .from('craft_requests')
    .select('*')
    .eq('id', requestId)
    .maybeSingle<CraftRequestDbRow>();

  if (rErr || !reqRow) {
    return ephemeral('This craft request could not be found (it may have been deleted).');
  }

  if (reqRow.status === 'cancelled') {
    return ephemeral('This craft request was cancelled on the website.');
  }

  // Resolve actor name from discord_user_links (raider_id -> raiders.name) if linked in this guild
  let actorName = fallbackName;
  if (discordUserId) {
    const { data: linkRow } = await serviceClient
      .from('discord_user_links')
      .select('raider_id')
      .eq('guild_id', reqRow.guild_id)
      .eq('discord_user_id', discordUserId)
      .maybeSingle<{ raider_id?: string | null }>();
    if (linkRow?.raider_id) {
      const { data: raiderRow } = await serviceClient
        .from('raiders')
        .select('name')
        .eq('id', linkRow.raider_id)
        .eq('guild_id', reqRow.guild_id)
        .maybeSingle<{ name?: string | null }>();
      if (raiderRow?.name && raiderRow.name.trim()) {
        actorName = raiderRow.name.trim();
      }
    }
  }

  // Lightweight state & anti-grief checks
  let nextStatus: CraftRequestDbRow['status'] = reqRow.status;
  let nextClaimedBy: string | null = reqRow.claimed_by_name;

  if (action === 'claim') {
    if (reqRow.status !== 'open') {
      return ephemeral(
        reqRow.status === 'claimed'
          ? `Already claimed by **${reqRow.claimed_by_name || 'someone'}**.`
          : 'This request is already completed.',
      );
    }
    nextStatus = 'claimed';
    nextClaimedBy = actorName;
  } else if (action === 'done') {
    if (reqRow.status === 'completed') {
      return ephemeral('Already marked complete!');
    }
    nextStatus = 'completed';
    nextClaimedBy = reqRow.claimed_by_name || actorName;
  } else if (action === 'reopen') {
    if (reqRow.status !== 'claimed') {
      return ephemeral('Only claimed requests can be reopened from Discord.');
    }
    // Only the person who claimed it can unclaim/reopen in Discord
    if (
      reqRow.claimed_by_name &&
      reqRow.claimed_by_name.toLowerCase() !== actorName.toLowerCase() &&
      reqRow.claimed_by_name.toLowerCase() !== fallbackName.toLowerCase()
    ) {
      return ephemeral(
        `Only **${reqRow.claimed_by_name}** can reopen this claim in Discord (officers can reopen on the website).`,
      );
    }
    nextStatus = 'open';
    nextClaimedBy = null;
  }

  const { data: updated, error: updErr } = await serviceClient
    .from('craft_requests')
    .update({
      status: nextStatus,
      claimed_by_name: nextClaimedBy,
      updated_at: new Date().toISOString(),
    })
    .eq('id', reqRow.id)
    .select('*')
    .single<CraftRequestDbRow>();

  if (updErr || !updated) {
    return ephemeral(`Failed to update craft request: ${updErr?.message || 'unknown error'}`);
  }

  const { data: guildRow } = await serviceClient
    .from('guilds')
    .select('name')
    .eq('id', reqRow.guild_id)
    .maybeSingle<{ name?: string | null }>();

  const messagePayload = buildCraftDiscordMessage({
    req: updated,
    guildName: guildRow?.name || reqRow.guild_id,
    includeMentions: false,
  });

  return json({
    type: 7, // UPDATE_MESSAGE
    data: messagePayload,
  });
});
