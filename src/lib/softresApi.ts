import type {
  BlpBalance,
  HardReserveMetaEntry,
  LootAward,
  LootCategory,
  NativeSoftReserve,
  RaidAttendanceSnapshot,
  SrWeek,
  SrWeekReservesResponse,
  WowClassId,
} from '../types';
import { getSupabaseClient } from './supabaseSync';

interface DbSrWeekRow {
  id: string;
  guild_id: string;
  label: string;
  week_start: string;
  max_reserves: number;
  allow_double_reserve: boolean;
  enabled_raids: string[] | null;
  hard_reserved_item_ids: Array<number | string> | null;
  hard_reserve_meta: Record<string, HardReserveMetaEntry> | null;
  hide_reserves_from_raiders: boolean;
  locked: boolean;
  lock_at?: string | null;
  blp_bonus_amount: number;
  blp_finalized_at: string | null;
  created_by: string;
  created_at: string;
}

interface DbBlpRow {
  guild_id: string;
  bnet_character_id: number | string;
  character_name: string;
  character_slug: string;
  bonus_roll: number;
  last_updated_week_id: string | null;
  last_reason: string | null;
  updated_at: string;
}

interface DbLootAwardRow {
  id: string;
  guild_id: string;
  week_id: string | null;
  bnet_character_id: number | string | null;
  character_name: string;
  character_slug: string;
  class_id: string | null;
  raid_id: string;
  instance_name: string;
  boss_name: string;
  item_id: number | string | null;
  item_name: string;
  slot: string;
  category: LootCategory;
  awarded_at: string;
  source: string;
  rclc_response?: string | null;
  award_note?: string | null;
  counts_for_plus_one?: boolean | null;
}

function mapWeek(r: DbSrWeekRow): SrWeek {
  return {
    id: r.id,
    guildId: r.guild_id,
    label: r.label,
    weekStart: r.week_start,
    maxReserves: r.max_reserves,
    allowDoubleReserve: Boolean(r.allow_double_reserve),
    enabledRaids: Array.isArray(r.enabled_raids) ? r.enabled_raids : [],
    hardReservedItemIds: Array.isArray(r.hard_reserved_item_ids)
      ? r.hard_reserved_item_ids.map((id) => Number(id)).filter((n) => Number.isFinite(n))
      : [],
    hardReserveMeta:
      r.hard_reserve_meta && typeof r.hard_reserve_meta === 'object'
        ? r.hard_reserve_meta
        : {},
    hideReservesFromRaiders: Boolean(r.hide_reserves_from_raiders),
    locked: Boolean(r.locked),
    lockAt: r.lock_at ?? null,
    blpBonusAmount: typeof r.blp_bonus_amount === 'number' ? r.blp_bonus_amount : 10,
    blpFinalizedAt: r.blp_finalized_at ?? null,
    createdBy: r.created_by,
    createdAt: r.created_at,
  };
}

function mapReserve(raw: Record<string, unknown>): NativeSoftReserve {
  return {
    id: String(raw.id ?? ''),
    weekId: String(raw.week_id ?? ''),
    bnetCharacterId: Number(raw.bnet_character_id ?? 0),
    characterName: String(raw.character_name ?? ''),
    characterSlug: String(raw.character_slug ?? ''),
    classId: String(raw.class_id ?? 'warrior') as WowClassId,
    raidId: String(raw.raid_id ?? ''),
    bossName: String(raw.boss_name ?? ''),
    itemId: Number(raw.item_id ?? 0),
    itemName: String(raw.item_name ?? ''),
    slot: String(raw.slot ?? ''),
    note: typeof raw.note === 'string' && raw.note.trim() ? raw.note : null,
    bonusRoll: Number(raw.bonus_roll ?? 0),
    createdAt: String(raw.created_at ?? ''),
  };
}

export async function fetchSrWeeks(guildId: string): Promise<{
  weeks: SrWeek[];
  schemaMissing: boolean;
}> {
  const client = getSupabaseClient();
  if (!client) return { weeks: [], schemaMissing: false };
  const { data, error } = await client
    .from('sr_weeks')
    .select('*')
    .eq('guild_id', guildId)
    .order('week_start', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) {
    if (error.code === '42P01' || error.code === 'PGRST205' || error.message?.includes('sr_weeks')) {
      return { weeks: [], schemaMissing: true };
    }
    throw new Error(error.message);
  }
  return { weeks: ((data ?? []) as DbSrWeekRow[]).map(mapWeek), schemaMissing: false };
}

export async function fetchSrWeekReserves(
  guildId: string,
  weekId: string,
  passcode = '',
): Promise<SrWeekReservesResponse> {
  const client = getSupabaseClient();
  if (!client) return { hidden: false, is_officer: false, total_count: 0, reserves: [] };
  const { data, error } = await client.rpc('get_sr_week_reserves', {
    p_guild_id: guildId,
    p_week_id: weekId,
    p_passcode: passcode,
  });
  if (error) throw new Error(error.message);
  const raw = (data ?? {}) as {
    hidden?: boolean;
    is_officer?: boolean;
    total_count?: number;
    reserves?: Array<Record<string, unknown>>;
  };
  return {
    hidden: Boolean(raw.hidden),
    is_officer: Boolean(raw.is_officer),
    total_count: Number(raw.total_count ?? 0),
    reserves: Array.isArray(raw.reserves) ? raw.reserves.map(mapReserve) : [],
  };
}

export async function fetchBlpBalances(guildId: string): Promise<BlpBalance[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  const { data, error } = await client
    .from('blp_balances')
    .select('*')
    .eq('guild_id', guildId)
    .order('bonus_roll', { ascending: false });
  if (error) return [];
  return ((data ?? []) as DbBlpRow[]).map((r) => ({
    guildId: r.guild_id,
    bnetCharacterId: Number(r.bnet_character_id),
    characterName: r.character_name,
    characterSlug: r.character_slug,
    bonusRoll: Number(r.bonus_roll ?? 0),
    lastUpdatedWeekId: r.last_updated_week_id ?? null,
    lastReason: r.last_reason ?? null,
    updatedAt: r.updated_at,
  }));
}

export async function fetchLootAwards(guildId: string): Promise<LootAward[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  const { data, error } = await client
    .from('loot_awards')
    .select('*')
    .eq('guild_id', guildId)
    .order('awarded_at', { ascending: false })
    .limit(1000);
  if (error) return [];
  return ((data ?? []) as DbLootAwardRow[]).map((r) => ({
    id: r.id,
    guildId: r.guild_id,
    weekId: r.week_id ?? null,
    bnetCharacterId: r.bnet_character_id !== null ? Number(r.bnet_character_id) : null,
    characterName: r.character_name,
    characterSlug: r.character_slug,
    classId: r.class_id ? (r.class_id as WowClassId) : null,
    raidId: r.raid_id ?? '',
    instanceName: r.instance_name ?? '',
    bossName: r.boss_name ?? '',
    itemId: r.item_id !== null ? Number(r.item_id) : null,
    itemName: r.item_name,
    slot: r.slot || 'Other',
    category: r.category,
    awardedAt: r.awarded_at,
    source: r.source ?? 'manual',
    rclcResponse: r.rclc_response ?? null,
    awardNote: r.award_note ?? null,
    countsForPlusOne: r.counts_for_plus_one !== false,
  }));
}

export async function rpcSubmitMySoftReserve(params: {
  guildId: string;
  weekId: string;
  bnetCharacterId: number;
  raidId: string;
  bossName: string;
  itemId: number;
  itemName: string;
  slot: string;
  note?: string;
}): Promise<string> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { data, error } = await client.rpc('submit_my_soft_reserve', {
    p_guild_id: params.guildId,
    p_week_id: params.weekId,
    p_bnet_character_id: params.bnetCharacterId,
    p_raid_id: params.raidId,
    p_boss_name: params.bossName,
    p_item_id: params.itemId,
    p_item_name: params.itemName,
    p_slot: params.slot,
    p_note: params.note ?? null,
  });
  if (error) throw new Error(error.message);
  return String(data ?? '');
}

export async function rpcOfficerSubmitSoftReserve(params: {
  guildId: string;
  passcode?: string;
  weekId: string;
  bnetCharacterId: number;
  raidId: string;
  bossName: string;
  itemId: number;
  itemName: string;
  slot: string;
  note?: string;
  officerName?: string;
}): Promise<string> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { data, error } = await client.rpc('officer_submit_soft_reserve', {
    p_guild_id: params.guildId,
    p_passcode: params.passcode ?? '',
    p_week_id: params.weekId,
    p_bnet_character_id: params.bnetCharacterId,
    p_raid_id: params.raidId,
    p_boss_name: params.bossName,
    p_item_id: params.itemId,
    p_item_name: params.itemName,
    p_slot: params.slot,
    p_note: params.note ?? null,
    p_officer_name: params.officerName ?? null,
  });
  if (error) throw new Error(error.message);
  return String(data ?? '');
}

export async function rpcDeleteMySoftReserve(
  guildId: string,
  reserveId: string,
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { error } = await client.rpc('delete_my_soft_reserve', {
    p_guild_id: guildId,
    p_reserve_id: reserveId,
  });
  if (error) throw new Error(error.message);
}

export async function rpcCreateSrWeek(params: {
  guildId: string;
  passcode?: string;
  officerName: string;
  label: string;
  weekStart: string;
  maxReserves: number;
  allowDoubleReserve: boolean;
  enabledRaids: string[];
  hideReservesFromRaiders: boolean;
  blpBonusAmount?: number;
}): Promise<string> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { data, error } = await client.rpc('create_sr_week', {
    p_guild_id: params.guildId,
    p_passcode: params.passcode ?? '',
    p_officer_name: params.officerName,
    p_label: params.label,
    p_week_start: params.weekStart,
    p_max_reserves: params.maxReserves,
    p_allow_double_reserve: params.allowDoubleReserve,
    p_enabled_raids: params.enabledRaids,
    p_hide_reserves_from_raiders: params.hideReservesFromRaiders,
    p_blp_bonus_amount: params.blpBonusAmount ?? 10,
  });
  if (error) throw new Error(error.message);
  return String(data ?? '');
}

export async function rpcUpdateSrWeek(params: {
  guildId: string;
  passcode?: string;
  weekId: string;
  label?: string;
  maxReserves?: number;
  allowDoubleReserve?: boolean;
  enabledRaids?: string[];
  hardReservedItemIds?: number[];
  hardReserveMeta?: Record<string, HardReserveMetaEntry>;
  hideReservesFromRaiders?: boolean;
  locked?: boolean;
  blpBonusAmount?: number;
}): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { error } = await client.rpc('update_sr_week', {
    p_guild_id: params.guildId,
    p_passcode: params.passcode ?? '',
    p_week_id: params.weekId,
    p_label: params.label ?? null,
    p_max_reserves: params.maxReserves ?? null,
    p_allow_double_reserve: params.allowDoubleReserve ?? null,
    p_enabled_raids: params.enabledRaids ?? null,
    p_hard_reserved_item_ids: params.hardReservedItemIds ?? null,
    p_hard_reserve_meta: params.hardReserveMeta ?? null,
    p_hide_reserves_from_raiders: params.hideReservesFromRaiders ?? null,
    p_locked: params.locked ?? null,
    p_blp_bonus_amount: params.blpBonusAmount ?? null,
  });
  if (error) throw new Error(error.message);
}

export async function rpcDeleteSrWeek(
  guildId: string,
  passcode: string,
  weekId: string,
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { error } = await client.rpc('delete_sr_week', {
    p_guild_id: guildId,
    p_passcode: passcode,
    p_week_id: weekId,
  });
  if (error) throw new Error(error.message);
}

export async function rpcOfficerDeleteSoftReserve(
  guildId: string,
  passcode: string,
  reserveId: string,
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { error } = await client.rpc('officer_delete_soft_reserve', {
    p_guild_id: guildId,
    p_passcode: passcode,
    p_reserve_id: reserveId,
  });
  if (error) throw new Error(error.message);
}

export async function rpcSetCharacterBlp(params: {
  guildId: string;
  passcode?: string;
  bnetCharacterId: number;
  characterName: string;
  characterSlug: string;
  bonusRoll: number;
  reason?: string;
}): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { error } = await client.rpc('set_character_blp', {
    p_guild_id: params.guildId,
    p_passcode: params.passcode ?? '',
    p_bnet_character_id: params.bnetCharacterId,
    p_character_name: params.characterName,
    p_character_slug: params.characterSlug,
    p_bonus_roll: params.bonusRoll,
    p_reason: params.reason ?? 'Manual officer adjustment',
  });
  if (error) throw new Error(error.message);
}

export async function rpcRecordLootAwards(
  guildId: string,
  passcode: string,
  awards: Array<{
    week_id?: string | null;
    bnet_character_id?: number | null;
    character_name: string;
    character_slug?: string;
    class_id?: string | null;
    raid_id?: string;
    instance_name?: string;
    boss_name?: string;
    item_id?: number | null;
    item_name: string;
    slot?: string;
    category: LootCategory;
    awarded_at?: string;
    source?: string;
    dedupe_key?: string;
  }>,
): Promise<number> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { data, error } = await client.rpc('record_loot_awards', {
    p_guild_id: guildId,
    p_passcode: passcode,
    p_awards: awards,
  });
  if (error) throw new Error(error.message);
  return Number(data ?? 0);
}

export async function rpcDeleteLootAward(
  guildId: string,
  passcode: string,
  awardId: string,
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { error } = await client.rpc('delete_loot_award', {
    p_guild_id: guildId,
    p_passcode: passcode,
    p_award_id: awardId,
  });
  if (error) throw new Error(error.message);
}

export async function rpcFinalizeSrWeekBlp(
  guildId: string,
  passcode: string,
  weekId: string,
): Promise<{
  reset_count: number;
  boosted_count: number;
  unchanged_count: number;
  bonus_amount: number;
}> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { data, error } = await client.rpc('finalize_sr_week_blp', {
    p_guild_id: guildId,
    p_passcode: passcode,
    p_week_id: weekId,
  });
  if (error) throw new Error(error.message);
  return data as {
    reset_count: number;
    boosted_count: number;
    unchanged_count: number;
    bonus_amount: number;
  };
}

interface DbAttendanceRow {
  id: string;
  guild_id: string;
  week_id: string | null;
  raid_id: string;
  instance_name: string;
  encounter_name: string;
  member_count: number;
  attendees: Array<{
    bnet_character_id?: number | null;
    character_name?: string;
    character_slug?: string;
    class_id?: string | null;
  }> | null;
  recorded_at: string;
  source: string;
}

export async function fetchRaidAttendance(
  guildId: string,
): Promise<RaidAttendanceSnapshot[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  const { data, error } = await client
    .from('raid_attendance')
    .select('*')
    .eq('guild_id', guildId)
    .order('recorded_at', { ascending: false })
    .limit(500);

  if (error) return [];
  return ((data ?? []) as DbAttendanceRow[]).map((r) => ({
    id: r.id,
    guildId: r.guild_id,
    weekId: r.week_id ?? null,
    raidId: r.raid_id ?? '',
    instanceName: r.instance_name ?? '',
    encounterName: r.encounter_name ?? 'Encounter',
    memberCount: Number(r.member_count ?? 0),
    attendees: Array.isArray(r.attendees)
      ? r.attendees.map((a) => ({
          bnet_character_id:
            typeof a.bnet_character_id === 'number' ? a.bnet_character_id : null,
          character_name: String(a.character_name ?? 'Unknown'),
          character_slug: String(a.character_slug ?? ''),
          class_id: a.class_id ? (a.class_id as WowClassId) : null,
        }))
      : [],
    recordedAt: r.recorded_at,
    source: r.source ?? 'addon',
  }));
}

export async function rpcSetSrWeekLockAt(params: {
  guildId: string;
  passcode?: string;
  weekId: string;
  lockAt: string | null;
}): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { error } = await client.rpc('set_sr_week_lock_at', {
    p_guild_id: params.guildId,
    p_passcode: params.passcode ?? '',
    p_week_id: params.weekId,
    p_lock_at: params.lockAt,
  });
  if (error) throw new Error(error.message);
}

export async function rpcCarryOverSrFromPreviousWeek(
  guildId: string,
  passcode: string,
  targetWeekId: string,
): Promise<number> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { data, error } = await client.rpc('carry_over_sr_from_previous_week', {
    p_guild_id: guildId,
    p_passcode: passcode,
    p_target_week_id: targetWeekId,
  });
  if (error) throw new Error(error.message);
  return Number(data ?? 0);
}

export async function rpcSendSrDiscordReminder(
  guildId: string,
  passcode: string,
  weekId: string,
): Promise<number | null> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { data, error } = await client.rpc('send_sr_discord_reminder', {
    p_guild_id: guildId,
    p_passcode: passcode,
    p_week_id: weekId,
  });
  if (error) throw new Error(error.message);
  return typeof data === 'number' ? data : null;
}

export async function rpcUpdateGuildSrAutomation(params: {
  guildId: string;
  passcode?: string;
  autoCreateEnabled?: boolean;
  carryOverEnabled?: boolean;
  discordRoleId?: string;
  defaultLockDay?: number;
  defaultLockTime?: string;
  defaultTimezone?: string;
  defaultEnabledRaids?: string[];
  defaultMaxReserves?: number;
  defaultAllowDouble?: boolean;
  defaultHideReserves?: boolean;
}): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { error } = await client.rpc('update_guild_sr_automation', {
    p_guild_id: params.guildId,
    p_passcode: params.passcode ?? '',
    p_auto_create_enabled: params.autoCreateEnabled ?? null,
    p_carry_over_enabled: params.carryOverEnabled ?? null,
    p_discord_role_id: params.discordRoleId ?? null,
    p_default_lock_day: params.defaultLockDay ?? null,
    p_default_lock_time: params.defaultLockTime ?? null,
    p_default_timezone: params.defaultTimezone ?? null,
    p_default_enabled_raids: params.defaultEnabledRaids ?? null,
    p_default_max_reserves: params.defaultMaxReserves ?? null,
    p_default_allow_double: params.defaultAllowDouble ?? null,
    p_default_hide_reserves: params.defaultHideReserves ?? null,
  });
  if (error) throw new Error(error.message);
}

export async function rpcOfficerImportSrWeekBaseline(params: {
  guildId: string;
  passcode?: string;
  weekId: string;
  reserves: Array<{
    character_name: string;
    item_id: number;
    item_name: string;
    raid_id?: string;
    boss_name?: string;
    slot?: string;
    note?: string;
  }>;
  hardReservedItemIds?: number[];
  hardReserveMeta?: Record<string, HardReserveMetaEntry>;
  bonusRolls?: Array<{ character_name: string; bonus_roll: number }>;
  replaceExisting?: boolean;
}): Promise<{ inserted: number; skipped: number; blp_updated: number }> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { data, error } = await client.rpc('officer_import_sr_week_baseline', {
    p_guild_id: params.guildId,
    p_passcode: params.passcode ?? '',
    p_week_id: params.weekId,
    p_reserves: params.reserves,
    p_hard_reserved_item_ids: params.hardReservedItemIds ?? null,
    p_hard_reserve_meta: params.hardReserveMeta ?? null,
    p_bonus_rolls: params.bonusRolls ?? [],
    p_replace_existing: params.replaceExisting !== false,
  });
  if (error) throw new Error(error.message);
  return data as { inserted: number; skipped: number; blp_updated: number };
}
