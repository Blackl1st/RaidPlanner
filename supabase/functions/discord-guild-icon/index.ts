import {
  CORS_HEADERS,
  createServiceClient,
  createUserClient,
  jsonResponse,
  normalizeGuildId,
} from '../_shared/bnet.ts';

interface RequestBody {
  guild_id?: unknown;
  passcode?: unknown;
  invite_url?: unknown;
  clear?: unknown;
}

function extractDiscordInviteCode(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(
    /(?:discord\.gg|discord(?:app)?\.com\/invite)\/([A-Za-z0-9-]+)/i,
  );
  if (urlMatch?.[1]) return urlMatch[1];
  if (/^[A-Za-z0-9-]{2,64}$/.test(trimmed)) return trimmed;
  return null;
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    let body: RequestBody = {};
    try {
      const parsed = await req.json();
      if (parsed && typeof parsed === 'object') body = parsed as RequestBody;
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
    }

    const guildId = normalizeGuildId(body.guild_id);
    const serviceClient = createServiceClient();

    // Officer auth (Battle.net JWT, passcode, or site admin)
    let authorized = false;
    const authHeader = req.headers.get('Authorization');
    if (authHeader && authHeader.trim().length > 0) {
      const userClient = createUserClient(authHeader);
      const { data: userData, error: userErr } = await userClient.auth.getUser();
      if (!userErr && userData?.user) {
        const { data: isOfficer } = await serviceClient.rpc('_is_bnet_officer', {
          p_guild_id: guildId,
          p_user_id: userData.user.id,
        });
        if (isOfficer === true) {
          authorized = true;
        } else {
          const { data: adminRow } = await serviceClient
            .from('app_admins')
            .select('user_id')
            .eq('user_id', userData.user.id)
            .maybeSingle();
          if (adminRow) authorized = true;
        }
      }
    }

    if (!authorized) {
      const passcode = typeof body.passcode === 'string' ? body.passcode : '';
      if (passcode.length > 0) {
        const { data: valid } = await serviceClient.rpc('verify_officer_passcode', {
          p_guild_id: guildId,
          p_passcode: passcode,
        });
        if (valid === true) authorized = true;
      }
    }

    if (!authorized) {
      return jsonResponse({ error: 'Forbidden. Officer authentication required.' }, 403);
    }

    if (body.clear === true) {
      const { error: clearErr } = await serviceClient
        .from('guilds')
        .update({ discord_invite_url: null, logo_url: null, updated_at: new Date().toISOString() })
        .eq('id', guildId);
      if (clearErr) {
        return jsonResponse({ error: `Failed to clear guild logo (${clearErr.message}).` }, 500);
      }
      return jsonResponse({ guild_id: guildId, discord_invite_url: null, logo_url: null });
    }

    const rawInvite = typeof body.invite_url === 'string' ? body.invite_url : '';
    const code = extractDiscordInviteCode(rawInvite);
    if (!code) {
      return jsonResponse(
        { error: 'Enter a valid Discord invite link (e.g. https://discord.gg/abc123).' },
        400,
      );
    }

    const discordRes = await fetch(
      `https://discord.com/api/v10/invites/${encodeURIComponent(code)}?with_counts=false`,
      { headers: { Accept: 'application/json' } },
    );

    if (!discordRes.ok) {
      return jsonResponse(
        {
          error:
            discordRes.status === 404
              ? 'Discord invite not found or expired. Make sure it is a permanent server invite.'
              : `Discord API returned HTTP ${discordRes.status}.`,
        },
        400,
      );
    }

    const payload = (await discordRes.json()) as {
      guild?: { id?: string; name?: string; icon?: string | null };
    };
    const guild = payload?.guild;
    if (!guild?.id) {
      return jsonResponse({ error: 'Invite did not resolve to a Discord server.' }, 400);
    }
    if (!guild.icon) {
      return jsonResponse(
        { error: `"${guild.name ?? 'That Discord server'}" does not have a server icon set.` },
        400,
      );
    }

    const ext = guild.icon.startsWith('a_') ? 'gif' : 'png';
    const logoUrl = `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.${ext}?size=128`;
    const inviteUrl = `https://discord.gg/${code}`;

    const { error: upErr } = await serviceClient
      .from('guilds')
      .update({
        discord_invite_url: inviteUrl,
        logo_url: logoUrl,
        updated_at: new Date().toISOString(),
      })
      .eq('id', guildId);

    if (upErr) {
      return jsonResponse({ error: `Failed to save guild logo (${upErr.message}).` }, 500);
    }

    return jsonResponse({
      guild_id: guildId,
      discord_invite_url: inviteUrl,
      logo_url: logoUrl,
      discord_guild_name: guild.name ?? null,
    });
  } catch (err) {
    console.error('discord-guild-icon error:', err);
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unexpected server error.' },
      500,
    );
  }
});
