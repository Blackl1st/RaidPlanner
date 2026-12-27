import {
  type BlizzardGuildRosterResponse,
  type BnetRegion,
  CORS_HEADERS,
  DEFAULT_SPEC_BY_CLASS,
  WOW_FOREVER_CLASS_MAP,
  buildCharacterSlug,
  buildDisplayName,
  createServiceClient,
  createUserClient,
  defaultNamespaceForRegion,
  getBnetAppToken,
  jsonResponse,
  normalizeBnetRegion,
  normalizeGuildId,
  normalizeGuildSlug,
} from '../_shared/bnet.ts';

interface SyncRosterRequestBody {
  scheduled?: unknown;
  guild_id?: unknown;
  passcode?: unknown;
  import_to_roster?: unknown;
  plan_id?: unknown;
  import_ranks?: unknown;
  min_level?: unknown;
  guild_slug?: unknown;
  region?: unknown;
  namespace?: unknown;
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

interface GuildRow {
  id: string;
  default_plan_id: string | null;
  auth_mode: string;
  bnet_region: string | null;
  bnet_namespace: string | null;
  bnet_guild_slug: string | null;
  bnet_guild_id: number | null;
  bnet_officer_ranks: number[] | null;
  bnet_import_ranks: number[] | null;
  bnet_min_level: number | null;
  bnet_rank_labels: Record<string, string> | null;
  bnet_last_synced_at: string | null;
}

interface RosterUpsertRow {
  guild_id: string;
  bnet_character_id: number;
  character_slug: string;
  name: string;
  surname: string | null;
  display_name: string;
  level: number;
  playable_class_id: number;
  playable_race_id: number | null;
  faction: string | null;
  guild_rank: number;
  in_guild: boolean;
  last_synced_at: string;
}

interface ExistingRaiderRow {
  id: string;
  name: string;
  bnet_character_id: number | null;
}

const UPSERT_CHUNK_SIZE = 250;
const SELECT_PAGE_SIZE = 1000;

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    let body: SyncRosterRequestBody = {};
    try {
      const parsed = await req.json();
      if (parsed && typeof parsed === 'object') {
        body = parsed as SyncRosterRequestBody;
      }
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
    }

    const guildId = normalizeGuildId(body.guild_id);
    const serviceClient = createServiceClient();

    // Check internal hourly cron trigger first (X-Cron-Secret matched against system_cron_secrets)
    const cronSecretHeader = (
      req.headers.get('X-Cron-Secret') ??
      req.headers.get('x-cron-secret') ??
      ''
    ).trim();

    let isCronAuthorized = false;
    if (cronSecretHeader.length >= 16) {
      const { data: secretRow } = await serviceClient
        .from('system_cron_secrets')
        .select('secret')
        .eq('name', 'bnet_roster_sync')
        .maybeSingle<{ secret: string }>();

      if (secretRow?.secret && timingSafeEqual(cronSecretHeader, secretRow.secret)) {
        isCronAuthorized = true;
      } else {
        return jsonResponse({ error: 'Invalid cron secret.' }, 403);
      }
    }

    // Handle scheduled hourly sync across all guilds with Battle.net roster configured
    if (isCronAuthorized && body.scheduled === true) {
      const { data: guilds, error: listErr } = await serviceClient
        .from('guilds')
        .select('id, default_plan_id, bnet_guild_slug, bnet_import_ranks, bnet_min_level')
        .not('bnet_guild_slug', 'is', null);

      if (listErr) {
        console.error('bnet-sync-roster cron guild list error:', listErr);
        return jsonResponse({ error: 'Failed to load Battle.net-configured guilds.' }, 500);
      }

      const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim().replace(/\/+$/, '') ?? '';
      const selfUrl = supabaseUrl
        ? `${supabaseUrl}/functions/v1/bnet-sync-roster`
        : new URL(req.url).toString();
      const results: Array<{ guild_id: string; ok: boolean; status: number; summary?: unknown; error?: string }> = [];

      for (const g of (guilds ?? []) as Array<{
        id: string;
        default_plan_id: string | null;
        bnet_guild_slug: string | null;
        bnet_import_ranks: number[] | null;
        bnet_min_level: number | null;
      }>) {
        if (!g.bnet_guild_slug || !g.bnet_guild_slug.trim()) continue;
        try {
          const res = await fetch(selfUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Cron-Secret': cronSecretHeader,
            },
            body: JSON.stringify({
              guild_id: g.id,
              import_to_roster: true,
              plan_id: g.default_plan_id ?? 'default',
              import_ranks: Array.isArray(g.bnet_import_ranks) ? g.bnet_import_ranks : [0, 1, 3],
              min_level: typeof g.bnet_min_level === 'number' ? g.bnet_min_level : 60,
            }),
          });
          const payload = await res.json().catch(() => null);
          results.push({
            guild_id: g.id,
            ok: res.ok,
            status: res.status,
            ...(res.ok ? { summary: payload } : { error: payload?.error ?? `HTTP ${res.status}` }),
          });
        } catch (err) {
          results.push({
            guild_id: g.id,
            ok: false,
            status: 500,
            error: err instanceof Error ? err.message : 'Unexpected error',
          });
        }
      }

      return jsonResponse({ scheduled: true, count: results.length, results });
    }

    // Authorize via (a) verified cron secret, (b) verified Battle.net officer JWT, OR (c) valid guild passcode
    let authorized = isCronAuthorized;
    let updatedByLabel = isCronAuthorized ? 'Auto Roster Sync' : 'Officer';

    const authHeader = req.headers.get('Authorization');
    if (!authorized && authHeader && authHeader.trim().length > 0) {
      const userClient = createUserClient(authHeader);
      const { data: userData, error: userError } = await userClient.auth.getUser();
      if (!userError && userData?.user) {
        const userId = userData.user.id;
        const { data: isOfficer, error: officerError } = await serviceClient.rpc(
          '_is_bnet_officer',
          {
            p_guild_id: guildId,
            p_user_id: userId,
          },
        );
        if (officerError) {
          console.error('bnet-sync-roster _is_bnet_officer error:', officerError);
          return jsonResponse({ error: 'Failed to verify officer permissions.' }, 500);
        }
        if (isOfficer === true) {
          authorized = true;
          updatedByLabel = 'Battle.net Sync';
        }
      }
    }

    if (!authorized) {
      const passcode = typeof body.passcode === 'string' ? body.passcode : '';
      if (passcode.length > 0) {
        const { data: passcodeValid, error: passcodeError } = await serviceClient.rpc(
          'verify_officer_passcode',
          {
            p_guild_id: guildId,
            p_passcode: passcode,
          },
        );
        if (passcodeError) {
          console.error('bnet-sync-roster verify_officer_passcode error:', passcodeError);
          return jsonResponse({ error: 'Failed to verify officer passcode.' }, 500);
        }
        if (passcodeValid === true) {
          authorized = true;
          updatedByLabel = 'Officer';
        }
      }
    }

    if (!authorized) {
      return jsonResponse(
        { error: 'Forbidden. Officer Battle.net verification or valid officer passcode required.' },
        403,
      );
    }

    const { data: guildRow, error: guildError } = await serviceClient
      .from('guilds')
      .select(
        'id, default_plan_id, auth_mode, bnet_region, bnet_namespace, bnet_guild_slug, bnet_guild_id, bnet_officer_ranks, bnet_import_ranks, bnet_min_level, bnet_rank_labels, bnet_last_synced_at',
      )
      .eq('id', guildId)
      .maybeSingle<GuildRow>();

    if (guildError) {
      console.error('bnet-sync-roster guild fetch error:', guildError);
      return jsonResponse({ error: 'Failed to load guild configuration.' }, 500);
    }
    if (!guildRow) {
      return jsonResponse({ error: `Guild "${guildId}" not found.` }, 404);
    }

    if (body.region !== undefined && body.region !== null && body.region !== '') {
      if (!normalizeBnetRegion(body.region)) {
        return jsonResponse(
          { error: 'Invalid Battle.net region. Expected one of: us, eu, kr, tw.' },
          400,
        );
      }
    }

    const region: BnetRegion =
      normalizeBnetRegion(body.region) ??
      normalizeBnetRegion(guildRow.bnet_region) ??
      'us';

    const requestedNamespace =
      typeof body.namespace === 'string' ? body.namespace.trim() : '';
    const guildNamespace =
      typeof guildRow.bnet_namespace === 'string' ? guildRow.bnet_namespace.trim() : '';
    const namespace = requestedNamespace || guildNamespace || defaultNamespaceForRegion(region);

    const rawGuildSlug =
      typeof body.guild_slug === 'string' && body.guild_slug.trim().length > 0
        ? body.guild_slug
        : guildRow.bnet_guild_slug ?? '';
    const guildSlug = normalizeGuildSlug(rawGuildSlug);

    if (!guildSlug) {
      return jsonResponse(
        {
          error:
            'No Battle.net guild slug is configured for this guild. Pass guild_slug or configure bnet_guild_slug.',
        },
        400,
      );
    }

    const appToken = await getBnetAppToken();
    const rosterUrl = `https://${region}.api.blizzard.com/data/wow/guild/${encodeURIComponent(
      guildSlug,
    )}/roster?namespace=${encodeURIComponent(namespace)}&locale=en_US`;

    const rosterRes = await fetch(rosterUrl, {
      headers: {
        Authorization: `Bearer ${appToken}`,
      },
    });

    if (rosterRes.status === 404) {
      return jsonResponse(
        {
          error: `Guild "${guildSlug}" was not found on Blizzard API (${region} / ${namespace}).`,
        },
        404,
      );
    }

    if (!rosterRes.ok) {
      const detail = await rosterRes.text().catch(() => '');
      console.error('bnet-sync-roster Blizzard API error:', rosterRes.status, detail.slice(0, 300));
      return jsonResponse(
        { error: `Failed to fetch guild roster from Blizzard API (HTTP ${rosterRes.status}).` },
        502,
      );
    }

    const rosterData = (await rosterRes.json()) as BlizzardGuildRosterResponse;
    const fetchedGuildId =
      typeof rosterData.guild?.id === 'number' && Number.isSafeInteger(rosterData.guild.id)
        ? rosterData.guild.id
        : null;

    const syncedAt = new Date().toISOString();
    const membersById = new Map<number, RosterUpsertRow>();
    const rankCounts: Record<string, number> = {};

    for (const entry of rosterData.members ?? []) {
      const ch = entry.character;
      if (!ch) continue;

      const charId = typeof ch.id === 'number' && Number.isSafeInteger(ch.id) ? ch.id : null;
      const name = typeof ch.name === 'string' ? ch.name.trim() : '';
      const rank = typeof entry.rank === 'number' && Number.isFinite(entry.rank)
        ? Math.floor(entry.rank)
        : null;
      const classId =
        typeof ch.playable_class?.id === 'number' && Number.isFinite(ch.playable_class.id)
          ? Math.floor(ch.playable_class.id)
          : null;

      if (charId === null || charId <= 0 || !name || rank === null || classId === null) {
        continue;
      }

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
      const raceId =
        typeof ch.playable_race?.id === 'number' && Number.isFinite(ch.playable_race.id)
          ? Math.floor(ch.playable_race.id)
          : null;
      const faction =
        typeof ch.faction?.type === 'string' && ch.faction.type.trim().length > 0
          ? ch.faction.type.trim()
          : null;

      if (!membersById.has(charId)) {
        const rankKey = String(rank);
        rankCounts[rankKey] = (rankCounts[rankKey] ?? 0) + 1;
      }

      membersById.set(charId, {
        guild_id: guildId,
        bnet_character_id: charId,
        character_slug: characterSlug,
        name,
        surname,
        display_name: displayName,
        level,
        playable_class_id: classId,
        playable_race_id: raceId,
        faction,
        guild_rank: rank,
        in_guild: true,
        last_synced_at: syncedAt,
      });
    }

    const activeMembers = Array.from(membersById.values());

    // Upsert all active members into bnet_guild_roster
    for (const chunk of chunkArray(activeMembers, UPSERT_CHUNK_SIZE)) {
      const { error: upsertError } = await serviceClient
        .from('bnet_guild_roster')
        .upsert(chunk, { onConflict: 'guild_id,bnet_character_id' });

      if (upsertError) {
        console.error('bnet-sync-roster roster upsert error:', upsertError);
        return jsonResponse({ error: 'Failed to save guild roster snapshot.' }, 500);
      }
    }

    // Mark previously active members no longer present as departed (in_guild = false)
    const departedIds: number[] = [];
    for (let offset = 0; ; offset += SELECT_PAGE_SIZE) {
      const { data: existingPage, error: existingError } = await serviceClient
        .from('bnet_guild_roster')
        .select('bnet_character_id')
        .eq('guild_id', guildId)
        .eq('in_guild', true)
        .range(offset, offset + SELECT_PAGE_SIZE - 1);

      if (existingError) {
        console.error('bnet-sync-roster existing roster fetch error:', existingError);
        return jsonResponse({ error: 'Failed to reconcile departed guild members.' }, 500);
      }

      const rows = existingPage ?? [];
      for (const row of rows) {
        const id = Number((row as { bnet_character_id: number }).bnet_character_id);
        if (Number.isFinite(id) && !membersById.has(id)) {
          departedIds.push(id);
        }
      }

      if (rows.length < SELECT_PAGE_SIZE) break;
    }

    for (const chunk of chunkArray(departedIds, UPSERT_CHUNK_SIZE)) {
      const { error: departError } = await serviceClient
        .from('bnet_guild_roster')
        .update({ in_guild: false, last_synced_at: syncedAt })
        .eq('guild_id', guildId)
        .in('bnet_character_id', chunk);

      if (departError) {
        console.error('bnet-sync-roster mark departed error:', departError);
        return jsonResponse({ error: 'Failed to mark departed guild members.' }, 500);
      }
    }

    // Update guild sync timestamp and bnet_guild_id (keep slug/region/namespace read-only)
    // Also persist chosen import ranks & min level when importing manually so they stick
    const guildUpdate: {
      bnet_last_synced_at: string;
      bnet_guild_id?: number;
      bnet_import_ranks?: number[];
      bnet_min_level?: number;
    } = {
      bnet_last_synced_at: syncedAt,
    };
    const isConfiguredGuildSlug =
      !guildRow.bnet_guild_slug ||
      normalizeGuildSlug(guildRow.bnet_guild_slug) === guildSlug;
    if (fetchedGuildId !== null && isConfiguredGuildSlug) {
      guildUpdate.bnet_guild_id = fetchedGuildId;
    }
    if (!isCronAuthorized && body.import_to_roster === true) {
      if (Array.isArray(body.import_ranks)) {
        const cleanedRanks = Array.from(
          new Set(
            body.import_ranks
              .map((r) => Number(r))
              .filter((r) => Number.isFinite(r) && r >= 0 && r <= 9)
              .map((r) => Math.floor(r)),
          ),
        ).sort((a, b) => a - b);
        if (cleanedRanks.length > 0) {
          guildUpdate.bnet_import_ranks = cleanedRanks;
        }
      }
      if (typeof body.min_level === 'number' && Number.isFinite(body.min_level)) {
        guildUpdate.bnet_min_level = Math.max(1, Math.min(60, Math.floor(body.min_level)));
      }
    }

    const { error: guildUpdateError } = await serviceClient
      .from('guilds')
      .update(guildUpdate)
      .eq('id', guildId);

    if (guildUpdateError) {
      console.error('bnet-sync-roster guild update error:', guildUpdateError);
      return jsonResponse({ error: 'Failed to update guild sync timestamp.' }, 500);
    }

    let importedCount = 0;
    let linkedExistingCount = 0;
    let skippedUnmappedClass = 0;

    if (body.import_to_roster === true) {
      const targetPlanId =
        typeof body.plan_id === 'string' && body.plan_id.trim().length > 0
          ? body.plan_id.trim()
          : guildRow.default_plan_id ?? 'default';

      const { data: planRow, error: planError } = await serviceClient
        .from('raid_plans')
        .select('id')
        .eq('id', targetPlanId)
        .eq('guild_id', guildId)
        .maybeSingle<{ id: string }>();

      if (planError) {
        console.error('bnet-sync-roster plan lookup error:', planError);
        return jsonResponse({ error: 'Failed to verify target raid plan.' }, 500);
      }
      if (!planRow) {
        return jsonResponse(
          { error: `Raid plan "${targetPlanId}" not found for guild "${guildId}".` },
          404,
        );
      }

      const rawImportRanks = Array.isArray(body.import_ranks)
        ? body.import_ranks
        : guildRow.bnet_import_ranks ?? [0, 1, 3];
      const importRanks = new Set<number>(
        rawImportRanks
          .map((r) => Number(r))
          .filter((r) => Number.isFinite(r))
          .map((r) => Math.floor(r)),
      );

      const rawMinLevel =
        typeof body.min_level === 'number' && Number.isFinite(body.min_level)
          ? body.min_level
          : guildRow.bnet_min_level ?? 60;
      const minLevel = Math.max(1, Math.min(60, Math.floor(rawMinLevel)));

      const existingRaiders: ExistingRaiderRow[] = [];
      for (let offset = 0; ; offset += SELECT_PAGE_SIZE) {
        const { data: raiderPage, error: raiderError } = await serviceClient
          .from('raiders')
          .select('id, name, bnet_character_id')
          .eq('guild_id', guildId)
          .range(offset, offset + SELECT_PAGE_SIZE - 1);

        if (raiderError) {
          console.error('bnet-sync-roster raiders lookup error:', raiderError);
          return jsonResponse(
            {
              error: `Failed to load existing roster raiders (${raiderError.code ?? 'err'}: ${raiderError.message}).`,
            },
            500,
          );
        }

        const rows = (raiderPage ?? []) as ExistingRaiderRow[];
        existingRaiders.push(...rows);
        if (rows.length < SELECT_PAGE_SIZE) break;
      }

      const raiderById = new Map<string, ExistingRaiderRow>();
      const raiderByCharId = new Map<number, ExistingRaiderRow>();
      const raiderByExactName = new Map<string, ExistingRaiderRow | null>();

      for (const raider of existingRaiders) {
        raiderById.set(raider.id, raider);
        if (raider.bnet_character_id !== null && Number.isFinite(Number(raider.bnet_character_id))) {
          raiderByCharId.set(Number(raider.bnet_character_id), raider);
        }
        const key = raider.name.trim().toLowerCase();
        if (!key) continue;
        // Mark ambiguous duplicate names as null so we don't link the wrong raider
        if (raiderByExactName.has(key)) {
          raiderByExactName.set(key, null);
        } else {
          raiderByExactName.set(key, raider);
        }
      }

      const claimedRaiderIds = new Set<string>();
      const existingUpdates: Array<{
        id: string;
        bnet_character_id: number;
        bnet_character_slug: string;
        bnet_guild_rank: number;
        bnet_level: number;
        bnet_synced_at: string;
      }> = [];
      const newRaiders: Array<{
        id: string;
        guild_id: string;
        plan_id: string;
        name: string;
        class_id: string;
        spec_id: string;
        status: string;
        ony_attuned: boolean;
        bnet_character_id: number;
        bnet_character_slug: string;
        bnet_guild_rank: number;
        bnet_level: number;
        bnet_synced_at: string;
        updated_at: string;
      }> = [];

      for (const member of activeMembers) {
        if (!importRanks.has(member.guild_rank)) continue;
        if (member.level < minLevel) continue;

        const classId = WOW_FOREVER_CLASS_MAP[member.playable_class_id];
        if (!classId) {
          skippedUnmappedClass += 1;
          continue;
        }

        const generatedId = `bnet_${guildId}_${member.bnet_character_id}`;

        // Strict matching: (1) bnet_character_id, (2) deterministic bnet id, else (3) exact case-insensitive display_name or character_slug
        let matched: ExistingRaiderRow | undefined =
          raiderByCharId.get(member.bnet_character_id) ?? raiderById.get(generatedId);
        if (matched && claimedRaiderIds.has(matched.id)) {
          matched = undefined;
        }

        if (!matched) {
          const displayKey = member.display_name.trim().toLowerCase();
          const slugKey = member.character_slug.trim().toLowerCase();
          const byDisplay = displayKey ? raiderByExactName.get(displayKey) : undefined;
          const bySlug = slugKey ? raiderByExactName.get(slugKey) : undefined;
          const candidate = byDisplay ?? bySlug ?? undefined;

          if (
            candidate &&
            !claimedRaiderIds.has(candidate.id) &&
            (candidate.bnet_character_id === null ||
              Number(candidate.bnet_character_id) === member.bnet_character_id)
          ) {
            matched = candidate;
          }
        }

        if (matched) {
          claimedRaiderIds.add(matched.id);
          existingUpdates.push({
            id: matched.id,
            bnet_character_id: member.bnet_character_id,
            bnet_character_slug: member.character_slug,
            bnet_guild_rank: member.guild_rank,
            bnet_level: member.level,
            bnet_synced_at: syncedAt,
          });
        } else {
          newRaiders.push({
            id: generatedId,
            guild_id: guildId,
            plan_id: targetPlanId,
            name: member.display_name,
            class_id: classId,
            spec_id: DEFAULT_SPEC_BY_CLASS[classId],
            status: 'confirmed',
            ony_attuned: false,
            bnet_character_id: member.bnet_character_id,
            bnet_character_slug: member.character_slug,
            bnet_guild_rank: member.guild_rank,
            bnet_level: member.level,
            bnet_synced_at: syncedAt,
            updated_at: syncedAt,
          });
        }
      }

      // Update ONLY bnet_* metadata fields on matched raiders (preserving officer edits)
      for (const update of existingUpdates) {
        const { error: updateRaiderError } = await serviceClient
          .from('raiders')
          .update({
            bnet_character_id: update.bnet_character_id,
            bnet_character_slug: update.bnet_character_slug,
            bnet_guild_rank: update.bnet_guild_rank,
            bnet_level: update.bnet_level,
            bnet_synced_at: update.bnet_synced_at,
          })
          .eq('id', update.id)
          .eq('guild_id', guildId);

        if (updateRaiderError) {
          console.error('bnet-sync-roster raider update error:', updateRaiderError);
          return jsonResponse(
            {
              error: `Failed to update matched roster raiders (${updateRaiderError.code ?? 'err'}: ${updateRaiderError.message}).`,
            },
            500,
          );
        }
        linkedExistingCount += 1;
      }

      // Insert newly qualifying raiders (idempotent on primary key)
      for (const chunk of chunkArray(newRaiders, UPSERT_CHUNK_SIZE)) {
        const { error: insertRaiderError } = await serviceClient
          .from('raiders')
          .upsert(chunk, { onConflict: 'id', ignoreDuplicates: true });

        if (insertRaiderError) {
          console.error('bnet-sync-roster raider insert error:', insertRaiderError);
          return jsonResponse(
            {
              error: `Failed to insert newly imported raiders (${insertRaiderError.code ?? 'err'}: ${insertRaiderError.message}).`,
            },
            500,
          );
        }
        importedCount += chunk.length;
      }

      // Touch raid_plans so Realtime subscribers refresh cleanly
      const { error: touchPlanError } = await serviceClient
        .from('raid_plans')
        .update({
          updated_by: updatedByLabel,
          updated_at: syncedAt,
        })
        .eq('id', targetPlanId)
        .eq('guild_id', guildId);

      if (touchPlanError) {
        console.error('bnet-sync-roster raid_plans touch error:', touchPlanError);
        return jsonResponse({ error: 'Failed to update raid plan timestamp.' }, 500);
      }
    }

    return jsonResponse({
      guild_id: guildId,
      bnet_guild_id: fetchedGuildId ?? guildRow.bnet_guild_id,
      member_count: rosterData.members?.length ?? 0,
      active_count: activeMembers.length,
      marked_departed: departedIds.length,
      imported_count: importedCount,
      linked_existing_count: linkedExistingCount,
      skipped_unmapped_class: skippedUnmappedClass,
      synced_at: syncedAt,
      rank_counts: rankCounts,
    });
  } catch (err) {
    console.error('bnet-sync-roster unexpected error:', err);
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return jsonResponse({ error: message }, 500);
  }
});
