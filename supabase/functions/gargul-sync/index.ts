import {
  CORS_HEADERS,
  WOW_FOREVER_CLASS_MAP,
  createServiceClient,
  jsonResponse,
  normalizeGuildId,
} from '../_shared/bnet.ts';

interface SyncRequestBody {
  action?: unknown;
  guild_id?: unknown;
  week_id?: unknown;
  awards?: unknown;
}

interface IncomingAward {
  checksum?: string;
  dedupe_key?: string;
  character_name?: string;
  character_slug?: string;
  winner_class_id?: number | null;
  class_id?: string | null;
  item_id?: number | null;
  item_name?: string;
  slot?: string;
  raid_id?: string;
  instance_name?: string;
  boss_name?: string;
  is_sr?: boolean;
  is_os?: boolean;
  category?: string;
  awarded_at?: string;
  timestamp?: number;
}

interface RosterLookupRow {
  bnet_character_id: number;
  display_name: string;
  character_slug: string;
  playable_class_id: number;
}

interface WeekRow {
  id: string;
  label: string;
  week_start: string;
  max_reserves: number;
  allow_double_reserve: boolean;
  enabled_raids: string[];
  hard_reserved_item_ids: Array<number | string>;
  hard_reserve_meta: Record<string, { itemName?: string; recipient?: string; note?: string }>;
  hide_reserves_from_raiders: boolean;
  locked: boolean;
  blp_bonus_amount: number;
  blp_finalized_at: string | null;
}

const GARGUL_INSTANCE_SLUGS: Record<string, string> = {
  'hyjal-summit': 'hyjalsummit',
  'barrow-deeps': 'barrowdeeps',
  'onyxias-lair': 'onyxiaslair',
};

function toSlug(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  if (req.method !== 'POST' && req.method !== 'GET') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const syncToken = (
      req.headers.get('X-Guild-Sync-Token') ??
      req.headers.get('x-guild-sync-token') ??
      ''
    ).trim();

    if (!syncToken) {
      return jsonResponse({ error: 'Missing X-Guild-Sync-Token header.' }, 401);
    }

    let body: SyncRequestBody = {};
    if (req.method === 'POST') {
      try {
        const parsed = await req.json();
        if (parsed && typeof parsed === 'object') body = parsed as SyncRequestBody;
      } catch {
        return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
      }
    }

    const url = new URL(req.url);
    const guildId = normalizeGuildId(body.guild_id ?? url.searchParams.get('guild_id'));
    const action =
      typeof body.action === 'string'
        ? body.action
        : req.method === 'GET'
          ? 'pull_sr'
          : '';

    const serviceClient = createServiceClient();

    const { data: validToken, error: tokenErr } = await serviceClient.rpc(
      '_verify_guild_sync_token',
      {
        p_guild_id: guildId,
        p_token: syncToken,
      },
    );

    if (tokenErr || !validToken) {
      return jsonResponse({ error: 'Invalid or revoked guild sync token.' }, 403);
    }

    // Load guild weeks (newest first)
    const { data: weeksData, error: weeksErr } = await serviceClient
      .from('sr_weeks')
      .select('*')
      .eq('guild_id', guildId)
      .order('week_start', { ascending: false })
      .order('created_at', { ascending: false });

    if (weeksErr) {
      console.error('gargul-sync weeks load error:', weeksErr);
      return jsonResponse({ error: 'Failed to load guild SR weeks.' }, 500);
    }

    const weeks = (weeksData ?? []) as WeekRow[];
    const requestedWeekId =
      typeof body.week_id === 'string' && body.week_id.trim()
        ? body.week_id.trim()
        : url.searchParams.get('week_id')?.trim() || '';

    const targetWeek =
      (requestedWeekId ? weeks.find((w) => w.id === requestedWeekId) : weeks[0]) ?? null;

    if (action === 'pull_sr' || action === 'status') {
      const { data: blpRows } = await serviceClient
        .from('blp_balances')
        .select('bnet_character_id, character_name, character_slug, bonus_roll')
        .eq('guild_id', guildId);

      const { data: guildRow } = await serviceClient
        .from('guilds')
        .select('id, name')
        .eq('id', guildId)
        .maybeSingle();

      if (!targetWeek) {
        return jsonResponse({
          guild_id: guildId,
          guild_name: guildRow?.name ?? guildId,
          weeks: [],
          week: null,
          gargul_payload: null,
          reserve_count: 0,
        });
      }

      const { data: srRows, error: srErr } = await serviceClient
        .from('soft_reserves')
        .select('*')
        .eq('guild_id', guildId)
        .eq('week_id', targetWeek.id)
        .order('character_name', { ascending: true })
        .order('created_at', { ascending: true });

      if (srErr) {
        console.error('gargul-sync soft_reserves load error:', srErr);
        return jsonResponse({ error: 'Failed to load soft reserves.' }, 500);
      }

      const blpByCharId = new Map<number, { name: string; bonus: number }>();
      for (const b of (blpRows ?? []) as Array<{
        bnet_character_id: number;
        character_name: string;
        bonus_roll: number;
      }>) {
        if (b.bonus_roll > 0) {
          blpByCharId.set(Number(b.bnet_character_id), {
            name: b.character_name,
            bonus: Number(b.bonus_roll),
          });
        }
      }

      // Build exact Gargul v8.1.9 / Softres.it JSON schema
      const byPlayer = new Map<
        string,
        {
          name: string;
          class: string;
          note: string | null;
          items: Array<{ id: number; note: string; order: number }>;
        }
      >();

      for (const row of (srRows ?? []) as Array<{
        bnet_character_id: number;
        character_name: string;
        class_id: string;
        item_id: number;
        note: string | null;
      }>) {
        const key = row.character_name.trim().toLowerCase();
        const existing = byPlayer.get(key) ?? {
          name: row.character_name.trim(),
          class: (row.class_id || 'warrior').toLowerCase(),
          note: null,
          items: [],
        };
        existing.items.push({
          id: Math.round(Number(row.item_id)),
          note: (row.note ?? '').trim(),
          order: existing.items.length,
        });
        byPlayer.set(key, existing);
      }

      const instances = (targetWeek.enabled_raids ?? ['hyjal-summit']).map(
        (rid) => GARGUL_INSTANCE_SLUGS[rid.toLowerCase()] ?? rid.replace(/[^a-z0-9]/gi, '').toLowerCase(),
      );
      const raidLimits: Record<string, number> = {};
      const disabledBosses: Record<string, number[]> = {};
      for (const inst of instances) {
        raidLimits[inst] = 0;
        disabledBosses[inst] = [];
      }

      const hardreserves = (targetWeek.hard_reserved_item_ids ?? [])
        .map((id) => Number(id))
        .filter((id) => Number.isFinite(id) && id > 0)
        .map((id) => {
          const meta = targetWeek.hard_reserve_meta?.[String(id)];
          return {
            id: Math.round(id),
            for: (meta?.recipient ?? '').trim(),
            note: (meta?.note ?? '').trim(),
          };
        });

      const bonusrolls = Array.from(blpByCharId.values())
        .sort((a, b) => a.name.localeCompare(b.name));

      const nowSec = Math.floor(Date.now() / 1000);
      const startSec = Math.floor(new Date(`${targetWeek.week_start}T20:00:00Z`).getTime() / 1000);
      const code = targetWeek.id.replace(/-/g, '').slice(0, 8).toUpperCase();

      const gargulPayload = {
        metadata: {
          id: code,
          url: `https://raidplanner.blackl1st.com/g/${guildId}`,
          instances,
          maxReservesPerPlayer: targetWeek.max_reserves,
          raidLimits,
          disabledBosses,
          hidden: targetWeek.hide_reserves_from_raiders,
          created_at: nowSec,
          updated_at: nowSec,
          raidStartsAt: Number.isFinite(startSec) ? startSec : nowSec,
          lockedAt: null,
          discordUrl: '',
          note: `${guildRow?.name ?? guildId} — ${targetWeek.label}`,
          bonusrolls_reserved_only: false,
          bonusrolls_consumed_on_use: false,
        },
        softreserves: Array.from(byPlayer.values()).sort((a, b) => a.name.localeCompare(b.name)),
        hardreserves,
        bonusrolls,
      };

      return jsonResponse({
        guild_id: guildId,
        guild_name: guildRow?.name ?? guildId,
        weeks: weeks.map((w) => ({
          id: w.id,
          label: w.label,
          week_start: w.week_start,
          locked: w.locked,
          blp_finalized_at: w.blp_finalized_at,
        })),
        week: {
          id: targetWeek.id,
          label: targetWeek.label,
          week_start: targetWeek.week_start,
          locked: targetWeek.locked,
          blp_finalized_at: targetWeek.blp_finalized_at,
          blp_bonus_amount: targetWeek.blp_bonus_amount,
          enabled_raids: targetWeek.enabled_raids,
        },
        reserve_count: (srRows ?? []).length,
        hard_reserve_count: hardreserves.length,
        bonus_roll_count: bonusrolls.length,
        gargul_payload: gargulPayload,
      });
    }

    if (action === 'upload_awards') {
      const incoming = Array.isArray(body.awards) ? (body.awards as IncomingAward[]) : [];
      if (incoming.length === 0) {
        return jsonResponse({
          inserted: 0,
          skipped: 0,
          total_received: 0,
        });
      }

      const { data: rosterRows } = await serviceClient
        .from('bnet_guild_roster')
        .select('bnet_character_id, display_name, character_slug, playable_class_id')
        .eq('guild_id', guildId);

      const rosterByName = new Map<string, RosterLookupRow>();
      const rosterBySlug = new Map<string, RosterLookupRow>();
      for (const r of (rosterRows ?? []) as RosterLookupRow[]) {
        rosterByName.set(r.display_name.trim().toLowerCase(), r);
        rosterBySlug.set(r.character_slug.trim().toLowerCase(), r);
      }

      // Match award timestamp to the nearest sr_week (week_start <= date < week_start + 7d)
      const findWeekForTimestamp = (iso: string): string | null => {
        if (requestedWeekId) return requestedWeekId;
        const tsMs = new Date(iso).getTime();
        if (!Number.isFinite(tsMs)) return targetWeek?.id ?? null;
        for (const w of weeks) {
          const startMs = new Date(`${w.week_start}T00:00:00Z`).getTime();
          const endMs = startMs + 7 * 24 * 60 * 60 * 1000;
          if (tsMs >= startMs && tsMs < endMs) return w.id;
        }
        return targetWeek?.id ?? null;
      };

      let inserted = 0;
      let skipped = 0;

      for (const item of incoming) {
        const charName = (item.character_name ?? '').trim();
        const itemName = (item.item_name ?? '').trim();
        // Skip Gargul special non-player awards (e.g. ||de|| disenchant, ||bank||)
        if (!charName || !itemName || /^\|+.*\|+$/.test(charName)) {
          skipped += 1;
          continue;
        }

        const charSlug = toSlug(item.character_slug ?? charName);
        const rosterMatch =
          rosterByName.get(charName.toLowerCase()) ?? rosterBySlug.get(charSlug) ?? null;

        const awardedIso =
          item.awarded_at && !Number.isNaN(new Date(item.awarded_at).getTime())
            ? item.awarded_at
            : typeof item.timestamp === 'number' && Number.isFinite(item.timestamp)
              ? new Date(item.timestamp * 1000).toISOString()
              : new Date().toISOString();

        const rawCat = typeof item.category === 'string' ? item.category.toLowerCase() : '';
        const category =
          rawCat === 'soft_reserve' || item.is_sr
            ? 'soft_reserve'
            : rawCat === 'offspec' || item.is_os
              ? 'offspec'
              : 'mainspec';

        const classId =
          (typeof item.class_id === 'string' && item.class_id) ||
          (typeof item.winner_class_id === 'number'
            ? WOW_FOREVER_CLASS_MAP[item.winner_class_id]
            : null) ||
          (rosterMatch ? WOW_FOREVER_CLASS_MAP[rosterMatch.playable_class_id] : null) ||
          null;

        const dedupeKey =
          (item.checksum && item.checksum.trim()) ||
          (item.dedupe_key && item.dedupe_key.trim()) ||
          `${charSlug}:${item.item_id ?? ''}:${awardedIso}`;

        const row = {
          guild_id: guildId,
          week_id: findWeekForTimestamp(awardedIso),
          bnet_character_id: rosterMatch?.bnet_character_id ?? null,
          character_name: rosterMatch?.display_name ?? charName,
          character_slug: rosterMatch?.character_slug ?? charSlug,
          class_id: classId,
          raid_id: item.raid_id ?? '',
          instance_name: item.instance_name ?? '',
          boss_name: item.boss_name ?? '',
          item_id:
            typeof item.item_id === 'number' && Number.isFinite(item.item_id)
              ? Math.round(item.item_id)
              : null,
          item_name: itemName,
          slot: item.slot || 'Other',
          category,
          awarded_at: awardedIso,
          source: 'desktop_app',
          dedupe_key: dedupeKey,
        };

        const { data: insData, error: insErr } = await serviceClient
          .from('loot_awards')
          .upsert(row, { onConflict: 'guild_id,dedupe_key', ignoreDuplicates: true })
          .select('id');

        if (insErr) {
          console.error('gargul-sync insert award error:', insErr);
          skipped += 1;
          continue;
        }
        if (insData && insData.length > 0) {
          inserted += 1;
        } else {
          skipped += 1;
        }
      }

      return jsonResponse({
        inserted,
        skipped,
        total_received: incoming.length,
      });
    }

    if (action === 'finalize_week') {
      if (!targetWeek) {
        return jsonResponse({ error: 'No matching SR week found to finalize.' }, 404);
      }
      if (targetWeek.blp_finalized_at) {
        return jsonResponse(
          { error: `Week "${targetWeek.label}" was already finalized.` },
          409,
        );
      }

      // Compute BLP directly with service_role (mirrors finalize_sr_week_blp SQL rule)
      const { data: srChars } = await serviceClient
        .from('soft_reserves')
        .select('bnet_character_id, character_name, character_slug')
        .eq('guild_id', guildId)
        .eq('week_id', targetWeek.id);

      const { data: weekAwards } = await serviceClient
        .from('loot_awards')
        .select('bnet_character_id, character_name, character_slug, category')
        .eq('guild_id', guildId)
        .eq('week_id', targetWeek.id);

      const participants = new Map<
        number,
        { bnet_character_id: number; character_name: string; character_slug: string }
      >();
      for (const r of (srChars ?? []) as Array<{
        bnet_character_id: number;
        character_name: string;
        character_slug: string;
      }>) {
        participants.set(Number(r.bnet_character_id), {
          bnet_character_id: Number(r.bnet_character_id),
          character_name: r.character_name,
          character_slug: r.character_slug,
        });
      }
      for (const a of (weekAwards ?? []) as Array<{
        bnet_character_id: number | null;
        character_name: string;
        character_slug: string;
      }>) {
        if (a.bnet_character_id !== null) {
          participants.set(Number(a.bnet_character_id), {
            bnet_character_id: Number(a.bnet_character_id),
            character_name: a.character_name,
            character_slug: a.character_slug,
          });
        }
      }

      const { data: currentBlps } = await serviceClient
        .from('blp_balances')
        .select('bnet_character_id, bonus_roll')
        .eq('guild_id', guildId);
      const blpMap = new Map<number, number>();
      for (const b of (currentBlps ?? []) as Array<{
        bnet_character_id: number;
        bonus_roll: number;
      }>) {
        blpMap.set(Number(b.bnet_character_id), Number(b.bonus_roll));
      }

      let resetCount = 0;
      let boostedCount = 0;
      let unchangedCount = 0;
      const nowIso = new Date().toISOString();

      for (const p of participants.values()) {
        const won = (weekAwards ?? []).filter(
          (a: { bnet_character_id: number | null; character_slug: string }) =>
            Number(a.bnet_character_id) === p.bnet_character_id ||
            a.character_slug.toLowerCase() === p.character_slug.toLowerCase(),
        );
        const srWins = won.filter((a: { category: string }) => a.category === 'soft_reserve').length;
        const totalWins = won.length;

        if (srWins > 0) {
          await serviceClient.from('blp_balances').upsert(
            {
              guild_id: guildId,
              bnet_character_id: p.bnet_character_id,
              character_name: p.character_name,
              character_slug: p.character_slug,
              bonus_roll: 0,
              last_updated_week_id: targetWeek.id,
              last_reason: `Won SR item in ${targetWeek.label} — reset to 0`,
              updated_at: nowIso,
            },
            { onConflict: 'guild_id,bnet_character_id' },
          );
          resetCount += 1;
        } else if (totalWins === 0) {
          const nextBonus = (blpMap.get(p.bnet_character_id) ?? 0) + targetWeek.blp_bonus_amount;
          await serviceClient.from('blp_balances').upsert(
            {
              guild_id: guildId,
              bnet_character_id: p.bnet_character_id,
              character_name: p.character_name,
              character_slug: p.character_slug,
              bonus_roll: nextBonus,
              last_updated_week_id: targetWeek.id,
              last_reason: `No loot in ${targetWeek.label} (+${targetWeek.blp_bonus_amount})`,
              updated_at: nowIso,
            },
            { onConflict: 'guild_id,bnet_character_id' },
          );
          boostedCount += 1;
        } else {
          unchangedCount += 1;
        }
      }

      await serviceClient
        .from('sr_weeks')
        .update({ blp_finalized_at: nowIso, locked: true, updated_at: nowIso })
        .eq('id', targetWeek.id)
        .eq('guild_id', guildId);

      return jsonResponse({
        week_label: targetWeek.label,
        reset_count: resetCount,
        boosted_count: boostedCount,
        unchanged_count: unchangedCount,
        bonus_amount: targetWeek.blp_bonus_amount,
      });
    }

    return jsonResponse({ error: `Unknown action "${action}".` }, 400);
  } catch (err) {
    console.error('gargul-sync unhandled error:', err);
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      500,
    );
  }
});
