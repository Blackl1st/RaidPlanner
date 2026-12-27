import {
  type BlizzardUserInfoResponse,
  type BlizzardUserWowProfileResponse,
  type BnetRegion,
  CORS_HEADERS,
  buildCharacterSlug,
  buildDisplayName,
  createServiceClient,
  createUserClient,
  defaultNamespaceForRegion,
  jsonResponse,
  normalizeBnetRegion,
  normalizeGuildId,
} from '../_shared/bnet.ts';

interface VerifyUserRequestBody {
  provider_token?: unknown;
  guild_id?: unknown;
  region?: unknown;
  namespace?: unknown;
}

interface GuildConfigRow {
  id: string;
  auth_mode: string;
  bnet_region: string | null;
  bnet_namespace: string | null;
}

interface UserBnetCharacterRow {
  user_id: string;
  bnet_character_id: number;
  region: BnetRegion;
  namespace: string;
  character_slug: string;
  name: string;
  surname: string | null;
  display_name: string;
  level: number;
  playable_class_id: number | null;
  playable_race_id: number | null;
  faction: string | null;
  last_verified_at: string;
}

interface MatchingGuildCharacter {
  bnet_character_id: number;
  character_slug: string;
  display_name: string;
  level: number;
  playable_class_id: number;
  guild_rank: number;
}

function parseAccountId(info: BlizzardUserInfoResponse): number | null {
  if (typeof info.id === 'number' && Number.isSafeInteger(info.id) && info.id > 0) {
    return info.id;
  }
  if (typeof info.id === 'string' && /^\d+$/.test(info.id.trim())) {
    const parsed = Number(info.id.trim());
    if (Number.isSafeInteger(parsed) && parsed > 0) return parsed;
  }
  if (typeof info.sub === 'string' && /^\d+$/.test(info.sub.trim())) {
    const parsed = Number(info.sub.trim());
    if (Number.isSafeInteger(parsed) && parsed > 0) return parsed;
  }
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
    const authHeader = req.headers.get('Authorization');
    if (!authHeader || authHeader.trim().length === 0) {
      return jsonResponse({ error: 'Authentication required. Please sign in first.' }, 401);
    }

    const userClient = createUserClient(authHeader);
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData?.user) {
      return jsonResponse({ error: 'Invalid or expired session. Please sign in again.' }, 401);
    }
    const user = userData.user;

    let body: VerifyUserRequestBody = {};
    try {
      const parsed = await req.json();
      if (parsed && typeof parsed === 'object') {
        body = parsed as VerifyUserRequestBody;
      }
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
    }

    const providerToken = typeof body.provider_token === 'string' ? body.provider_token.trim() : '';
    if (!providerToken) {
      return jsonResponse(
        {
          error:
            'Missing Battle.net provider token. Please re-authenticate with Battle.net to link your account.',
        },
        400,
      );
    }

    if (body.region !== undefined && body.region !== null && body.region !== '') {
      if (!normalizeBnetRegion(body.region)) {
        return jsonResponse(
          { error: 'Invalid Battle.net region. Expected one of: us, eu, kr, tw.' },
          400,
        );
      }
    }

    const guildId = normalizeGuildId(body.guild_id);
    const serviceClient = createServiceClient();

    const { data: guildRow, error: guildError } = await serviceClient
      .from('guilds')
      .select('id, auth_mode, bnet_region, bnet_namespace')
      .eq('id', guildId)
      .maybeSingle<GuildConfigRow>();

    if (guildError) {
      console.error('bnet-verify-user guild lookup error:', guildError);
      return jsonResponse({ error: 'Failed to load guild configuration.' }, 500);
    }

    const region: BnetRegion =
      normalizeBnetRegion(body.region) ??
      normalizeBnetRegion(guildRow?.bnet_region) ??
      'us';

    const requestedNamespace =
      typeof body.namespace === 'string' ? body.namespace.trim() : '';
    const guildNamespace =
      typeof guildRow?.bnet_namespace === 'string' ? guildRow.bnet_namespace.trim() : '';
    const namespace = requestedNamespace || guildNamespace || defaultNamespaceForRegion(region);

    const bnetHeaders = {
      Authorization: `Bearer ${providerToken}`,
    };

    const [userInfoRes, profileRes] = await Promise.all([
      fetch(`https://${region}.battle.net/oauth/userinfo`, { headers: bnetHeaders }),
      fetch(
        `https://${region}.api.blizzard.com/profile/user/wow?namespace=${encodeURIComponent(
          namespace,
        )}&locale=en_US`,
        { headers: bnetHeaders },
      ),
    ]);

    if (userInfoRes.status === 401 || userInfoRes.status === 403) {
      return jsonResponse(
        {
          error:
            'Battle.net session token was rejected or expired. Please re-authenticate with Battle.net.',
        },
        401,
      );
    }

    if (!userInfoRes.ok) {
      const detail = await userInfoRes.text().catch(() => '');
      console.error('bnet-verify-user userinfo error:', userInfoRes.status, detail.slice(0, 300));
      return jsonResponse(
        { error: `Failed to fetch Battle.net account info (HTTP ${userInfoRes.status}).` },
        502,
      );
    }

    const userInfo = (await userInfoRes.json()) as BlizzardUserInfoResponse;
    const bnetAccountId = parseAccountId(userInfo);
    const battletag = typeof userInfo.battletag === 'string' ? userInfo.battletag.trim() : '';

    if (bnetAccountId === null || !battletag) {
      return jsonResponse(
        {
          error:
            'Battle.net account info response did not include a valid account ID and BattleTag.',
        },
        502,
      );
    }

    let profileData: BlizzardUserWowProfileResponse = { wow_accounts: [] };
    if (profileRes.status === 401 || profileRes.status === 403) {
      return jsonResponse(
        {
          error:
            'Battle.net token lacks permission to read WoW characters or has expired. Please re-authenticate with Battle.net.',
        },
        401,
      );
    } else if (profileRes.status === 404) {
      // Accounts with no characters in the target namespace can return 404.
      profileData = { wow_accounts: [] };
    } else if (!profileRes.ok) {
      const detail = await profileRes.text().catch(() => '');
      console.error('bnet-verify-user profile error:', profileRes.status, detail.slice(0, 300));
      return jsonResponse(
        { error: `Failed to fetch WoW characters from Blizzard (HTTP ${profileRes.status}).` },
        502,
      );
    } else {
      profileData = (await profileRes.json()) as BlizzardUserWowProfileResponse;
    }

    const now = new Date().toISOString();

    const { error: linkError } = await serviceClient.from('user_bnet_links').upsert(
      {
        user_id: user.id,
        bnet_account_id: bnetAccountId,
        battletag,
        region,
        last_synced_at: now,
        updated_at: now,
      },
      { onConflict: 'user_id' },
    );

    if (linkError) {
      const isUniqueAccountConflict =
        linkError.code === '23505' ||
        linkError.message?.toLowerCase().includes('bnet_account_id');
      if (isUniqueAccountConflict) {
        return jsonResponse(
          {
            error:
              'This Battle.net account is already linked to another user. Sign in with the original account or unlink it first.',
          },
          409,
        );
      }
      console.error('bnet-verify-user link upsert error:', linkError);
      return jsonResponse({ error: 'Failed to save Battle.net account link.' }, 500);
    }

    const charById = new Map<number, UserBnetCharacterRow>();
    for (const account of profileData.wow_accounts ?? []) {
      for (const ch of account.characters ?? []) {
        const charId = typeof ch.id === 'number' && Number.isSafeInteger(ch.id) ? ch.id : null;
        const name = typeof ch.name === 'string' ? ch.name.trim() : '';
        if (charId === null || charId <= 0 || !name) continue;

        const surname =
          typeof ch.surname === 'string' && ch.surname.trim().length > 0
            ? ch.surname.trim()
            : null;
        const displayName = buildDisplayName(name, surname);
        const characterSlug = buildCharacterSlug(name, surname, ch.slug);
        const level =
          typeof ch.level === 'number' && Number.isFinite(ch.level) && ch.level > 0
            ? Math.floor(ch.level)
            : 1;
        const classId =
          typeof ch.playable_class?.id === 'number' && Number.isFinite(ch.playable_class.id)
            ? ch.playable_class.id
            : null;
        const raceId =
          typeof ch.playable_race?.id === 'number' && Number.isFinite(ch.playable_race.id)
            ? ch.playable_race.id
            : null;
        const faction =
          typeof ch.faction?.type === 'string' && ch.faction.type.trim().length > 0
            ? ch.faction.type.trim()
            : null;

        charById.set(charId, {
          user_id: user.id,
          bnet_character_id: charId,
          region,
          namespace,
          character_slug: characterSlug,
          name,
          surname,
          display_name: displayName,
          level,
          playable_class_id: classId,
          playable_race_id: raceId,
          faction,
          last_verified_at: now,
        });
      }
    }

    const charRows = Array.from(charById.values());
    if (charRows.length > 0) {
      const { error: upsertCharsError } = await serviceClient
        .from('user_bnet_characters')
        .upsert(charRows, { onConflict: 'user_id,bnet_character_id' });

      if (upsertCharsError) {
        console.error('bnet-verify-user characters upsert error:', upsertCharsError);
        return jsonResponse({ error: 'Failed to save verified Battle.net characters.' }, 500);
      }
    }

    // Remove stale characters for this (user_id, namespace) no longer returned by Blizzard
    const { data: existingNsChars, error: existingNsError } = await serviceClient
      .from('user_bnet_characters')
      .select('bnet_character_id')
      .eq('user_id', user.id)
      .eq('namespace', namespace);

    if (existingNsError) {
      console.error('bnet-verify-user existing chars lookup error:', existingNsError);
      return jsonResponse({ error: 'Failed to reconcile existing Battle.net characters.' }, 500);
    }

    const staleIds = (existingNsChars ?? [])
      .map((row) => Number((row as { bnet_character_id: number }).bnet_character_id))
      .filter((id) => Number.isFinite(id) && !charById.has(id));

    if (staleIds.length > 0) {
      const { error: deleteStaleError } = await serviceClient
        .from('user_bnet_characters')
        .delete()
        .eq('user_id', user.id)
        .eq('namespace', namespace)
        .in('bnet_character_id', staleIds);

      if (deleteStaleError) {
        console.error('bnet-verify-user stale delete error:', deleteStaleError);
        return jsonResponse({ error: 'Failed to remove stale Battle.net characters.' }, 500);
      }
    }

    // Find all of the user's verified character IDs (across namespaces) matching this guild
    const { data: allUserChars, error: allUserCharsError } = await serviceClient
      .from('user_bnet_characters')
      .select('bnet_character_id')
      .eq('user_id', user.id);

    if (allUserCharsError) {
      console.error('bnet-verify-user all user chars lookup error:', allUserCharsError);
      return jsonResponse({ error: 'Failed to check guild roster matches.' }, 500);
    }

    const allUserCharIds = (allUserChars ?? []).map((row) =>
      Number((row as { bnet_character_id: number }).bnet_character_id),
    );

    let matchingCharacters: MatchingGuildCharacter[] = [];
    if (guildRow && allUserCharIds.length > 0) {
      const { data: matches, error: matchError } = await serviceClient
        .from('bnet_guild_roster')
        .select(
          'bnet_character_id, character_slug, display_name, level, playable_class_id, guild_rank',
        )
        .eq('guild_id', guildId)
        .eq('in_guild', true)
        .in('bnet_character_id', allUserCharIds)
        .order('guild_rank', { ascending: true })
        .order('level', { ascending: false })
        .order('display_name', { ascending: true });

      if (matchError) {
        console.error('bnet-verify-user roster match error:', matchError);
        return jsonResponse({ error: 'Failed to match characters against guild roster.' }, 500);
      }

      matchingCharacters = (matches ?? []) as MatchingGuildCharacter[];
    }

    let isOfficer = false;
    if (guildRow) {
      const { data: officerData, error: officerError } = await serviceClient.rpc(
        '_is_bnet_officer',
        {
          p_guild_id: guildId,
          p_user_id: user.id,
        },
      );

      if (officerError) {
        console.error('bnet-verify-user _is_bnet_officer error:', officerError);
        return jsonResponse({ error: 'Failed to verify officer permissions.' }, 500);
      }

      isOfficer = officerData === true;
    }

    return jsonResponse({
      linked: true,
      battletag,
      region,
      namespace,
      character_count: charRows.length,
      is_officer: isOfficer,
      matching_characters: matchingCharacters,
      auth_mode: guildRow?.auth_mode ?? 'passcode',
      last_synced_at: now,
    });
  } catch (err) {
    console.error('bnet-verify-user unexpected error:', err);
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return jsonResponse({ error: message }, 500);
  }
});
