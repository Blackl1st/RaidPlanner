import {
  CORS_HEADERS,
  createServiceClient,
  jsonResponse,
} from '../_shared/bnet.ts';
import {
  buildCraftDiscordMessage,
  type CraftRequestDbRow,
} from '../_shared/craftDiscord.ts';

interface RequestBody {
  action?: 'post' | 'sync_message';
  request_id?: string;
  mention_discord_ids?: string[];
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const botToken = (Deno.env.get('DISCORD_BOT_TOKEN') ?? '').trim();
  if (!botToken) {
    // Gracefully no-op so guilds keep working cleanly with webhooks until bot token is set
    return jsonResponse({ posted: false, reason: 'bot_token_not_configured' });
  }

  let body: RequestBody = {};
  try {
    body = (await req.json()) as RequestBody;
  } catch {
    return jsonResponse({ error: 'Invalid JSON body' }, 400);
  }

  const requestId = String(body.request_id ?? '').trim();
  if (!requestId) {
    return jsonResponse({ error: 'Missing request_id' }, 400);
  }

  const serviceClient = createServiceClient();
  const { data: reqRow, error: rErr } = await serviceClient
    .from('craft_requests')
    .select('*')
    .eq('id', requestId)
    .maybeSingle<CraftRequestDbRow>();

  if (rErr || !reqRow) {
    return jsonResponse({ error: 'Craft request not found' }, 404);
  }

  const { data: guildRow } = await serviceClient
    .from('guilds')
    .select('name, craft_discord_channel_id')
    .eq('id', reqRow.guild_id)
    .maybeSingle<{ name?: string | null; craft_discord_channel_id?: string | null }>();

  const channelId =
    body.action === 'sync_message'
      ? reqRow.discord_channel_id
      : guildRow?.craft_discord_channel_id?.trim() || null;

  if (!channelId) {
    return jsonResponse({ posted: false, reason: 'no_channel_configured' });
  }

  // Update existing message when status changes from the Web UI (e.g. Cancelled / Reopened / Claimed)
  if (body.action === 'sync_message') {
    if (!reqRow.discord_message_id) {
      return jsonResponse({ updated: false, reason: 'no_discord_message' });
    }
    const payload = buildCraftDiscordMessage({
      req: reqRow,
      guildName: guildRow?.name || reqRow.guild_id,
      includeMentions: false,
    });
    const res = await fetch(
      `https://discord.com/api/v10/channels/${channelId}/messages/${reqRow.discord_message_id}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bot ${botToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      },
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return jsonResponse({ updated: false, error: `Discord PATCH failed (${res.status}): ${txt.slice(0, 180)}` }, 502);
    }
    return jsonResponse({ updated: true });
  }

  // Avoid duplicate bot posts if already posted
  if (reqRow.discord_message_id) {
    return jsonResponse({ posted: false, reason: 'already_posted' });
  }

  // Validate mention IDs strictly against guild's discord_user_links
  let validMentions: string[] = [];
  if (Array.isArray(body.mention_discord_ids) && body.mention_discord_ids.length > 0) {
    const rawIds = Array.from(
      new Set(
        body.mention_discord_ids
          .map((id) => String(id ?? '').trim())
          .filter((id) => /^\d{5,32}$/.test(id)),
      ),
    ).slice(0, 10);
    if (rawIds.length > 0) {
      const { data: linkRows } = await serviceClient
        .from('discord_user_links')
        .select('discord_user_id')
        .eq('guild_id', reqRow.guild_id)
        .in('discord_user_id', rawIds);
      validMentions = (linkRows ?? [])
        .map((r: { discord_user_id?: string }) => String(r.discord_user_id ?? ''))
        .filter(Boolean);
    }
  }

  const payload = buildCraftDiscordMessage({
    req: reqRow,
    guildName: guildRow?.name || reqRow.guild_id,
    mentionIds: validMentions,
    includeMentions: true,
  });

  const res = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bot ${botToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    return jsonResponse(
      { posted: false, error: `Discord POST failed (${res.status}): ${txt.slice(0, 180)}` },
      502,
    );
  }

  const msg = (await res.json()) as { id?: string };
  if (msg.id) {
    await serviceClient
      .from('craft_requests')
      .update({
        discord_channel_id: channelId,
        discord_message_id: msg.id,
      })
      .eq('id', reqRow.id);
  }

  return jsonResponse({ posted: true, message_id: msg.id ?? null });
});
