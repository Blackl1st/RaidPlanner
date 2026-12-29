import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AuthMode,
  BnetAccountGroup,
  BnetGuildStatus,
  BnetRosterSyncResult,
  DiscordUserLink,
  GuildProfile,
  Raider,
  RaidGroup,
  RaidHelperEventData,
  RaidHistoryEntry,
  RaidPreset,
  RaidSize,
  SoftResConfig,
  WclReportsResponse,
  WowClassId,
} from '../types';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
export const DEFAULT_GUILD_ID =
  (import.meta.env.VITE_DEFAULT_GUILD_ID as string | undefined)?.trim().toLowerCase() ||
  'smilers';

const GUILD_SLUG_ALIASES: Record<string, string> = {
  smiler: 'smilers',
};

export function canonicalizeGuildSlug(raw: string | null | undefined): string | null {
  const cleaned = (raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');
  if (!cleaned) return null;
  return GUILD_SLUG_ALIASES[cleaned] ?? cleaned;
}

export function sanitizeGuildSlug(raw: string | null | undefined): string {
  return canonicalizeGuildSlug(raw) || DEFAULT_GUILD_ID;
}

export function getGuildRouteSlug(guildId: string): string {
  return guildId === 'smilers' ? 'smiler' : guildId;
}

export function resolveGuildIdFromLocation(): string | null {
  if (typeof window === 'undefined') return null;

  // 1. Query param: ?guild=mediocre
  const params = new URLSearchParams(window.location.search);
  const queryGuild = params.get('guild') ?? params.get('g');
  const canonicalQuery = canonicalizeGuildSlug(queryGuild);
  if (canonicalQuery) {
    return canonicalQuery;
  }

  // 2. Clean path route: /g/smiler or /g/mediocre
  const pathMatch = /^\/g\/([a-zA-Z0-9_-]+)\/?$/i.exec(window.location.pathname);
  if (pathMatch) {
    return canonicalizeGuildSlug(pathMatch[1]);
  }

  return null;
}

export function getGuildShareUrl(guildId: string): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}/g/${encodeURIComponent(getGuildRouteSlug(guildId))}`;
}

export const isSupabaseConfigured = Boolean(
  SUPABASE_URL &&
    SUPABASE_ANON_KEY &&
    !SUPABASE_URL.includes('YOUR_PROJECT_ID') &&
    !SUPABASE_ANON_KEY.includes('YOUR_SUPABASE_ANON_KEY'),
);

let clientInstance: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  if (!clientInstance) {
    clientInstance = createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    });
  }
  return clientInstance;
}

export interface CloudGuildSnapshot {
  guild: GuildProfile;
  raiders: Raider[];
  presets: RaidPreset[];
  history: RaidHistoryEntry[];
  notFound?: boolean;
}

export interface OnlinePresence {
  total: number;
  officers: number;
  names: string[];
}

interface DbGuildRow {
  id: string;
  name: string;
  server_name: string | null;
  default_plan_id: string | null;
  discord_invite_url?: string | null;
  craft_discord_channel_id?: string | null;
  logo_url?: string | null;
  accent_color?: string | null;
  raid_schedule?: string | null;
  recruitment_status?: 'open' | 'selective' | 'closed' | null;
  recruitment_note?: string | null;
  hide_draft_public?: boolean | null;
  enable_softres?: boolean | null;
  loot_mode?: import('../types').GuildLootMode | null;
  plus_one_reset_mode?: import('../types').PlusOneResetMode | null;
  plus_one_os_counts?: boolean | null;
  plus_one_enabled_raids?: string[] | null;
  auth_mode?: AuthMode | null;
  bnet_region?: string | null;
  bnet_namespace?: string | null;
  bnet_guild_slug?: string | null;
  bnet_guild_id?: number | null;
  bnet_officer_ranks?: number[] | null;
  bnet_import_ranks?: number[] | null;
  bnet_min_level?: number | null;
  bnet_rank_labels?: Record<string, string> | null;
  bnet_last_synced_at?: string | null;
  sr_auto_create_enabled?: boolean | null;
  sr_carry_over_enabled?: boolean | null;
  sr_discord_role_id?: string | null;
  sr_default_lock_day?: number | null;
  sr_default_lock_time?: string | null;
  sr_default_timezone?: string | null;
  sr_default_enabled_raids?: string[] | null;
  sr_default_max_reserves?: number | null;
  sr_default_allow_double?: boolean | null;
  sr_default_hide_reserves?: boolean | null;
  raid_helper_server_id?: string | null;
  raid_helper_channel_id?: string | null;
  raid_helper_auto_sync_enabled?: boolean | null;
  raid_helper_last_synced_at?: string | null;
  wcl_guild_name?: string | null;
  wcl_server_slug?: string | null;
  wcl_server_region?: string | null;
  wcl_endpoint_host?: string | null;
  wcl_show_parses_public?: boolean | null;
  wcl_show_consumables_public?: boolean | null;
  wcl_report_limit?: number | null;
  wcl_last_synced_at?: string | null;
}

interface DbPlanRow {
  id: string;
  guild_id?: string | null;
  name?: string | null;
  sort_order?: number | null;
  raid_size: number;
  group_count: number;
  bench_ids?: string[] | null;
  softres_config?: SoftResConfig | null;
  raid_helper_event_id?: string | null;
  raid_helper_signups?: RaidHelperEventData | null;
  updated_by: string;
  updated_at: string;
}

interface DbRaiderRow {
  id: string;
  plan_id: string;
  name: string;
  alias?: string | null;
  class_id: string;
  spec_id: string;
  flex_spec_id: string | null;
  flex_in_sizes: number[] | null;
  status?: string | null;
  ony_attuned?: boolean | null;
  is_non_raider?: boolean | null;
  main_id?: string | null;
  bnet_character_id?: number | string | null;
  bnet_guild_rank?: number | null;
  bnet_level?: number | null;
  note: string | null;
  created_at: string;
}

interface DbRaidHistoryRow {
  id: string;
  preset_id: string;
  preset_name: string;
  raid_size: number;
  raids: Array<{ name: string; raiderIds: string[] }>;
  bench_ids: string[];
  logged_by: string;
  logged_at: string;
}

interface DbRaidGroupRow {
  id: string;
  plan_id: string;
  position: number;
  name: string;
  slots: Array<string | null>;
}

function toError(err: { message?: string; code?: string; details?: string }): Error {
  const parts = [err.message, err.code ? `(${err.code})` : '', err.details].filter(Boolean);
  return new Error(parts.join(' ') || 'Supabase request failed');
}

function mapDbRaider(row: DbRaiderRow): Raider {
  const flexSizes = row.flex_in_sizes?.filter(
    (s): s is RaidSize => s === 10 || s === 20 || s === 40,
  );

  return {
    id: row.id,
    name: row.name,
    ...(row.alias ? { alias: row.alias } : {}),
    classId: row.class_id as WowClassId,
    specId: row.spec_id,
    onyAttuned: Boolean(row.ony_attuned),
    isNonRaider: Boolean(row.is_non_raider),
    ...(row.flex_spec_id ? { flexSpecId: row.flex_spec_id } : {}),
    ...(flexSizes && flexSizes.length > 0 ? { flexInSizes: flexSizes } : {}),
    ...(row.main_id ? { mainId: row.main_id } : {}),
    ...(row.bnet_character_id !== null && row.bnet_character_id !== undefined
      ? { bnetCharacterId: Number(row.bnet_character_id) }
      : {}),
    ...(typeof row.bnet_guild_rank === 'number'
      ? { bnetGuildRank: row.bnet_guild_rank }
      : {}),
    ...(typeof row.bnet_level === 'number' ? { bnetLevel: row.bnet_level } : {}),
    ...(row.note ? { note: row.note } : {}),
  };
}

function mapPlanRows(
  planRows: DbPlanRow[],
  groupRows: DbRaidGroupRow[],
  defaultPlanId: string,
): RaidPreset[] {
  const groupsByPlan = new Map<string, RaidGroup[]>();
  for (const g of groupRows) {
    const list = groupsByPlan.get(g.plan_id) ?? [];
    list.push({
      id: g.id,
      name: g.name,
      slots: Array.isArray(g.slots) ? g.slots : [],
    });
    groupsByPlan.set(g.plan_id, list);
  }

  return planRows.map((p) => {
    const raidSize: RaidSize =
      p.raid_size === 10 || p.raid_size === 20 || p.raid_size === 40
        ? p.raid_size
        : 10;
    const rawGroups = groupsByPlan.get(p.id) ?? [];
    const raidGroups = rawGroups.map((g) => ({
      ...g,
      slots:
        g.slots.length === raidSize
          ? g.slots
          : Array.from({ length: raidSize }, (_, i) => g.slots[i] ?? null),
    }));
    return {
      id: p.id,
      guildId: p.guild_id ?? undefined,
      name: p.name?.trim() || (p.id === defaultPlanId ? 'Main Raid' : 'Raid Night'),
      raidSize,
      groupCount: p.group_count,
      raidGroups,
      benchIds: Array.isArray(p.bench_ids)
        ? p.bench_ids.filter((id): id is string => typeof id === 'string')
        : [],
      ...(p.softres_config &&
      typeof p.softres_config === 'object' &&
      Object.keys(p.softres_config).length > 0
        ? { softresConfig: p.softres_config }
        : {}),
      raidHelperEventId: p.raid_helper_event_id ?? null,
      raidHelperSignups:
        p.raid_helper_signups &&
        typeof p.raid_helper_signups === 'object' &&
        Array.isArray(p.raid_helper_signups.signups)
          ? p.raid_helper_signups
          : null,
      updatedBy: p.updated_by,
      updatedAt: p.updated_at,
    };
  });
}

function mapHistoryRows(rows: DbRaidHistoryRow[]): RaidHistoryEntry[] {
  return rows.map((h) => ({
    id: h.id,
    presetId: h.preset_id,
    presetName: h.preset_name,
    raidSize: h.raid_size === 10 || h.raid_size === 20 || h.raid_size === 40 ? h.raid_size : 10,
    raids: Array.isArray(h.raids) ? h.raids : [],
    benchIds: Array.isArray(h.bench_ids) ? h.bench_ids : [],
    loggedBy: h.logged_by,
    loggedAt: h.logged_at,
  }));
}

export async function fetchAllGuilds(): Promise<GuildProfile[]> {
  const fallback: GuildProfile[] = [
    {
      id: DEFAULT_GUILD_ID,
      name: '<Smilers>',
      serverName: 'WoW: Forever',
      defaultPlanId: 'default',
    },
  ];
  const client = getSupabaseClient();
  if (!client) return fallback;

  const { data, error } = await client
    .from('guilds')
    .select(
      'id, name, server_name, default_plan_id, discord_invite_url, logo_url, accent_color, raid_schedule, recruitment_status, recruitment_note',
    )
    .order('name', { ascending: true });

  if (error || !data || data.length === 0) {
    return fallback;
  }

  return (data as DbGuildRow[]).map((row) => ({
    id: row.id,
    name: row.name,
    serverName: row.server_name?.trim() || 'WoW: Forever',
    defaultPlanId: row.default_plan_id?.trim() || 'default',
    discordInviteUrl: row.discord_invite_url ?? null,
    logoUrl: row.logo_url ?? null,
    accentColor: row.accent_color ?? '#5865f2',
    raidSchedule: row.raid_schedule ?? null,
    recruitmentStatus:
      row.recruitment_status === 'open' ||
      row.recruitment_status === 'selective' ||
      row.recruitment_status === 'closed'
        ? row.recruitment_status
        : null,
    recruitmentNote: row.recruitment_note ?? null,
  }));
}

export async function fetchCloudGuild(
  guildId: string = DEFAULT_GUILD_ID,
): Promise<CloudGuildSnapshot | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const guildRes = await client
    .from('guilds')
    .select('*')
    .eq('id', guildId)
    .maybeSingle();

  // Graceful fallback if the multi-guild SQL migration hasn't been applied yet
  const isMissingGuildsTable =
    Boolean(guildRes.error) &&
    (guildRes.error?.code === '42P01' ||
      guildRes.error?.code === 'PGRST205' ||
      guildRes.error?.message?.includes('public.guilds'));

  if (isMissingGuildsTable && guildId === DEFAULT_GUILD_ID) {
    const [plansRes, raidersRes, groupsRes, historyRes] = await Promise.all([
      client
        .from('raid_plans')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('id', { ascending: true }),
      client
        .from('raiders')
        .select('*')
        .order('created_at', { ascending: true })
        .order('id', { ascending: true }),
      client
        .from('raid_groups')
        .select('*')
        .order('position', { ascending: true })
        .order('id', { ascending: true }),
      client
        .from('raid_history')
        .select('*')
        .order('logged_at', { ascending: false })
        .order('id', { ascending: true })
        .limit(50),
    ]);
    if (plansRes.error) throw toError(plansRes.error);
    if (raidersRes.error) throw toError(raidersRes.error);
    if (groupsRes.error) throw toError(groupsRes.error);

    return {
      guild: {
        id: DEFAULT_GUILD_ID,
        name: '<Smilers>',
        serverName: 'WoW: Forever',
        defaultPlanId: 'default',
      },
      raiders: ((raidersRes.data ?? []) as DbRaiderRow[]).map(mapDbRaider),
      presets: mapPlanRows(
        (plansRes.data ?? []) as DbPlanRow[],
        (groupsRes.data ?? []) as DbRaidGroupRow[],
        'default',
      ),
      history: historyRes.error
        ? []
        : mapHistoryRows((historyRes.data ?? []) as DbRaidHistoryRow[]),
    };
  }

  if (guildRes.error) throw toError(guildRes.error);
  const guildRow = guildRes.data as DbGuildRow | null;
  if (!guildRow) {
    return {
      guild: {
        id: guildId,
        name: guildId,
        serverName: 'WoW: Forever',
        defaultPlanId: `plan_${guildId}_default`,
      },
      raiders: [],
      presets: [],
      history: [],
      notFound: true,
    };
  }

  const guild: GuildProfile = {
    id: guildRow.id,
    name: guildRow.name,
    serverName: guildRow.server_name?.trim() || 'WoW: Forever',
    defaultPlanId: guildRow.default_plan_id?.trim() || 'default',
    discordInviteUrl: guildRow.discord_invite_url ?? null,
    craftDiscordChannelId: guildRow.craft_discord_channel_id ?? null,
    logoUrl: guildRow.logo_url ?? null,
    accentColor: guildRow.accent_color ?? '#5865f2',
    raidSchedule: guildRow.raid_schedule ?? null,
    recruitmentStatus:
      guildRow.recruitment_status === 'open' ||
      guildRow.recruitment_status === 'selective' ||
      guildRow.recruitment_status === 'closed'
        ? guildRow.recruitment_status
        : null,
    recruitmentNote: guildRow.recruitment_note ?? null,
    hideDraftPublic: Boolean(guildRow.hide_draft_public),
    enableSoftres: guildRow.enable_softres !== false,
    lootMode:
      guildRow.loot_mode === 'softres_plus1' ||
      guildRow.loot_mode === 'loot_council' ||
      guildRow.loot_mode === 'ms_os_plus1' ||
      guildRow.loot_mode === 'history_only' ||
      guildRow.loot_mode === 'softres'
        ? guildRow.loot_mode
        : guildRow.enable_softres === false
          ? 'history_only'
          : 'softres',
    plusOneResetMode:
      guildRow.plus_one_reset_mode === 'per_raid' ||
      guildRow.plus_one_reset_mode === 'manual'
        ? guildRow.plus_one_reset_mode
        : 'weekly',
    plusOneOsCounts: Boolean(guildRow.plus_one_os_counts),
    plusOneEnabledRaids: Array.isArray(guildRow.plus_one_enabled_raids)
      ? guildRow.plus_one_enabled_raids.map((r) => String(r).trim().toLowerCase()).filter(Boolean)
      : ['hyjal-summit', 'barrow-deeps', 'onyxias-lair'],
    authMode:
      guildRow.auth_mode === 'hybrid' || guildRow.auth_mode === 'bnet'
        ? guildRow.auth_mode
        : 'passcode',
    bnetRegion: guildRow.bnet_region ?? null,
    bnetNamespace: guildRow.bnet_namespace ?? null,
    bnetGuildSlug: guildRow.bnet_guild_slug ?? null,
    bnetGuildId: guildRow.bnet_guild_id ?? null,
    bnetOfficerRanks: Array.isArray(guildRow.bnet_officer_ranks)
      ? guildRow.bnet_officer_ranks
      : [0, 1],
    bnetImportRanks: Array.isArray(guildRow.bnet_import_ranks)
      ? guildRow.bnet_import_ranks
      : [0, 1, 3],
    bnetMinLevel:
      typeof guildRow.bnet_min_level === 'number' ? guildRow.bnet_min_level : 60,
    bnetRankLabels:
      guildRow.bnet_rank_labels && typeof guildRow.bnet_rank_labels === 'object'
        ? guildRow.bnet_rank_labels
        : {},
    bnetLastSyncedAt: guildRow.bnet_last_synced_at ?? null,
    srAutoCreateEnabled: Boolean(guildRow.sr_auto_create_enabled),
    srCarryOverEnabled: guildRow.sr_carry_over_enabled !== false,
    srDiscordRoleId: guildRow.sr_discord_role_id ?? null,
    srDefaultLockDay:
      typeof guildRow.sr_default_lock_day === 'number'
        ? guildRow.sr_default_lock_day
        : 2,
    srDefaultLockTime: guildRow.sr_default_lock_time || '20:00',
    srDefaultTimezone: guildRow.sr_default_timezone || 'America/New_York',
    srDefaultEnabledRaids: Array.isArray(guildRow.sr_default_enabled_raids)
      ? guildRow.sr_default_enabled_raids
      : ['hyjal-summit', 'onyxias-lair'],
    srDefaultMaxReserves:
      typeof guildRow.sr_default_max_reserves === 'number'
        ? guildRow.sr_default_max_reserves
        : 2,
    srDefaultAllowDouble: guildRow.sr_default_allow_double !== false,
    srDefaultHideReserves: guildRow.sr_default_hide_reserves !== false,
    raidHelperServerId: guildRow.raid_helper_server_id ?? null,
    raidHelperChannelId: guildRow.raid_helper_channel_id ?? null,
    raidHelperAutoSyncEnabled: Boolean(guildRow.raid_helper_auto_sync_enabled),
    raidHelperLastSyncedAt: guildRow.raid_helper_last_synced_at ?? null,
    wclGuildName: guildRow.wcl_guild_name ?? null,
    wclServerSlug: guildRow.wcl_server_slug ?? null,
    wclServerRegion: guildRow.wcl_server_region ?? 'us',
    wclEndpointHost: guildRow.wcl_endpoint_host ?? 'forever.warcraftlogs.com',
    wclShowParsesPublic: Boolean(guildRow.wcl_show_parses_public),
    wclShowConsumablesPublic: Boolean(guildRow.wcl_show_consumables_public),
    wclReportLimit:
      typeof guildRow.wcl_report_limit === 'number' &&
      Number.isFinite(guildRow.wcl_report_limit)
        ? Math.min(25, Math.max(1, Math.floor(guildRow.wcl_report_limit)))
        : 5,
    wclLastSyncedAt: guildRow.wcl_last_synced_at ?? null,
  };

  const [plansRes, raidersRes, groupsRes, historyRes] = await Promise.all([
    client
      .from('raid_plans')
      .select('*')
      .eq('guild_id', guildId)
      .order('sort_order', { ascending: true })
      .order('id', { ascending: true }),
    client
      .from('raiders')
      .select('*')
      .eq('guild_id', guildId)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true }),
    client
      .from('raid_groups')
      .select('*')
      .eq('guild_id', guildId)
      .order('position', { ascending: true })
      .order('id', { ascending: true }),
    client
      .from('raid_history')
      .select('*')
      .eq('guild_id', guildId)
      .order('logged_at', { ascending: false })
      .order('id', { ascending: true })
      .limit(50),
  ]);

  if (plansRes.error) throw toError(plansRes.error);
  if (raidersRes.error) throw toError(raidersRes.error);
  if (groupsRes.error) throw toError(groupsRes.error);

  return {
    guild,
    raiders: ((raidersRes.data ?? []) as DbRaiderRow[]).map(mapDbRaider),
    presets: mapPlanRows(
      (plansRes.data ?? []) as DbPlanRow[],
      (groupsRes.data ?? []) as DbRaidGroupRow[],
      guild.defaultPlanId,
    ),
    history: historyRes.error
      ? []
      : mapHistoryRows((historyRes.data ?? []) as DbRaidHistoryRow[]),
  };
}

export function subscribeToCloudGuild(
  guildId: string,
  presencePayload: { name: string; isOfficer: boolean },
  onRemoteChange: () => void,
  onPresenceChange: (presence: OnlinePresence) => void,
  onStatusChange?: (status: 'SUBSCRIBED' | 'ERROR' | 'CLOSED') => void,
): () => void {
  const client = getSupabaseClient();
  if (!client) return () => {};

  const presenceKey = `user_${Math.random().toString(36).slice(2, 10)}`;
  const channel: RealtimeChannel = client.channel(`guild_raid_planner:${guildId}`, {
    config: { presence: { key: presenceKey } },
  });

  channel
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'guilds', filter: `id=eq.${guildId}` },
      () => onRemoteChange(),
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'raid_plans', filter: `guild_id=eq.${guildId}` },
      () => onRemoteChange(),
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'raiders', filter: `guild_id=eq.${guildId}` },
      () => onRemoteChange(),
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'raid_groups', filter: `guild_id=eq.${guildId}` },
      () => onRemoteChange(),
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'raid_history', filter: `guild_id=eq.${guildId}` },
      () => onRemoteChange(),
    )
    .on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState<{ name?: string; isOfficer?: boolean }>();
      const entries = Object.values(state).flat();
      const officers = entries.filter((e) => e.isOfficer).length;
      const names = Array.from(
        new Set(entries.map((e) => e.name?.trim()).filter((n): n is string => Boolean(n))),
      );
      onPresenceChange({
        total: entries.length,
        officers,
        names,
      });
    })
    .subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        onStatusChange?.('SUBSCRIBED');
        await channel.track(presencePayload);
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        onStatusChange?.('ERROR');
      } else if (status === 'CLOSED') {
        onStatusChange?.('CLOSED');
      }
    });

  return () => {
    void client.removeChannel(channel);
  };
}

export async function verifyOfficerPasscode(
  guildId: string,
  passcode: string,
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  const { data, error } = await client.rpc('verify_officer_passcode', {
    p_guild_id: guildId,
    p_passcode: passcode,
  });
  if (error) throw toError(error);
  return Boolean(data);
}

export async function changeOfficerPasscode(
  guildId: string,
  currentPasscode: string,
  newPasscode: string,
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  const { data, error } = await client.rpc('set_officer_passcode', {
    p_guild_id: guildId,
    p_current_passcode: currentPasscode,
    p_new_passcode: newPasscode,
  });
  if (error) throw toError(error);
  return Boolean(data);
}

export async function rpcUpdateGuildProfile(
  guildId: string,
  passcode: string,
  name: string,
  serverName: string,
  options?: {
    hideDraftPublic?: boolean;
    enableSoftres?: boolean;
  },
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.rpc('update_guild_profile', {
    p_guild_id: guildId,
    p_passcode: passcode,
    p_name: name,
    p_server_name: serverName,
    p_hide_draft_public: options?.hideDraftPublic ?? null,
    p_enable_softres: options?.enableSoftres ?? null,
  });
  if (error) throw toError(error);
}

export async function rpcUpsertRaider(
  guildId: string,
  planId: string,
  passcode: string,
  officerName: string,
  raider: Raider,
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.rpc('upsert_raider', {
    p_guild_id: guildId,
    p_plan_id: planId,
    p_passcode: passcode,
    p_officer_name: officerName,
    p_raider: raider,
  });
  if (error) throw toError(error);
}

export async function rpcUpsertRaidersBulk(
  guildId: string,
  planId: string,
  passcode: string,
  officerName: string,
  raiders: Raider[],
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.rpc('upsert_raiders_bulk', {
    p_guild_id: guildId,
    p_plan_id: planId,
    p_passcode: passcode,
    p_officer_name: officerName,
    p_raiders: raiders,
  });
  if (error) throw toError(error);
}

export async function rpcDeleteRaider(
  guildId: string,
  planId: string,
  passcode: string,
  officerName: string,
  raiderId: string,
  updatedGroups: RaidGroup[],
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.rpc('delete_raider', {
    p_guild_id: guildId,
    p_plan_id: planId,
    p_passcode: passcode,
    p_officer_name: officerName,
    p_raider_id: raiderId,
    p_groups: updatedGroups.map((g, position) => ({ ...g, position })),
  });
  if (error) throw toError(error);
}

export async function rpcSaveRaidGroups(
  guildId: string,
  planId: string,
  passcode: string,
  officerName: string,
  groups: Array<{ group: RaidGroup; position: number }>,
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.rpc('save_raid_groups', {
    p_guild_id: guildId,
    p_plan_id: planId,
    p_passcode: passcode,
    p_officer_name: officerName,
    p_groups: groups.map(({ group, position }) => ({ ...group, position })),
  });
  if (error) throw toError(error);
}

export async function rpcSaveRaidDraft(
  guildId: string,
  planId: string,
  passcode: string,
  officerName: string,
  groups: Array<{ group: RaidGroup; position: number }>,
  benchIds: string[],
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.rpc('save_raid_draft', {
    p_guild_id: guildId,
    p_plan_id: planId,
    p_passcode: passcode,
    p_officer_name: officerName,
    p_groups: groups.map(({ group, position }) => ({ ...group, position })),
    p_bench_ids: benchIds,
  });
  if (error) throw toError(error);
}

export async function rpcUpdatePlanConfig(
  guildId: string,
  planId: string,
  passcode: string,
  officerName: string,
  raidSize: RaidSize,
  groupCount: number,
  groups: RaidGroup[],
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.rpc('update_plan_config', {
    p_guild_id: guildId,
    p_plan_id: planId,
    p_passcode: passcode,
    p_officer_name: officerName,
    p_raid_size: raidSize,
    p_group_count: groupCount,
    p_groups: groups.map((g, position) => ({ ...g, position })),
  });
  if (error) throw toError(error);
}

export async function rpcCreateRaidPreset(
  guildId: string,
  passcode: string,
  officerName: string,
  preset: RaidPreset,
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.rpc('create_raid_preset', {
    p_guild_id: guildId,
    p_passcode: passcode,
    p_officer_name: officerName,
    p_new_plan_id: preset.id,
    p_name: preset.name,
    p_raid_size: preset.raidSize,
    p_group_count: preset.groupCount,
    p_groups: preset.raidGroups.map((g, position) => ({ ...g, position })),
    p_bench_ids: preset.benchIds ?? [],
  });
  if (error) throw toError(error);
}

export async function rpcRenameRaidPreset(
  guildId: string,
  passcode: string,
  officerName: string,
  planId: string,
  name: string,
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.rpc('rename_raid_preset', {
    p_guild_id: guildId,
    p_passcode: passcode,
    p_officer_name: officerName,
    p_plan_id: planId,
    p_name: name,
  });
  if (error) throw toError(error);
}

export async function rpcDeleteRaidPreset(
  guildId: string,
  passcode: string,
  planId: string,
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.rpc('delete_raid_preset', {
    p_guild_id: guildId,
    p_passcode: passcode,
    p_plan_id: planId,
  });
  if (error) throw toError(error);
}

export async function rpcReplaceEntirePlan(
  guildId: string,
  planId: string,
  passcode: string,
  officerName: string,
  raidSize: RaidSize,
  groupCount: number,
  raiders: Raider[],
  groups: RaidGroup[],
  benchIds: string[] = [],
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.rpc('replace_entire_plan', {
    p_guild_id: guildId,
    p_plan_id: planId,
    p_passcode: passcode,
    p_officer_name: officerName,
    p_raid_size: raidSize,
    p_group_count: groupCount,
    p_raiders: raiders,
    p_groups: groups.map((g, position) => ({ ...g, position })),
    p_bench_ids: benchIds,
  });
  if (error) throw toError(error);
}

export async function rpcLogRaidHistory(
  guildId: string,
  passcode: string,
  officerName: string,
  entry: RaidHistoryEntry,
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.rpc('log_raid_history', {
    p_guild_id: guildId,
    p_passcode: passcode,
    p_officer_name: officerName,
    p_entry: entry,
  });
  if (error) throw toError(error);
}

export async function rpcDeleteRaidHistory(
  guildId: string,
  passcode: string,
  entryId: string,
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.rpc('delete_raid_history', {
    p_guild_id: guildId,
    p_passcode: passcode,
    p_entry_id: entryId,
  });
  if (error) throw toError(error);
}

export async function rpcHasDiscordWebhook(
  guildId: string = DEFAULT_GUILD_ID,
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  const { data, error } = await client.rpc('has_discord_webhook', {
    p_guild_id: guildId,
  });
  if (error) return false;
  return Boolean(data);
}

export async function rpcSetDiscordWebhook(
  guildId: string,
  passcode: string,
  webhookUrl: string,
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  const { data, error } = await client.rpc('set_discord_webhook', {
    p_guild_id: guildId,
    p_passcode: passcode,
    p_webhook_url: webhookUrl,
  });
  if (error) throw toError(error);
  return Boolean(data);
}

export async function rpcPostDiscordWebhook(
  guildId: string,
  passcode: string,
  payload: Record<string, unknown>,
): Promise<number | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data, error } = await client.rpc('post_discord_webhook', {
    p_guild_id: guildId,
    p_passcode: passcode,
    p_payload: payload,
  });
  if (error) throw toError(error);
  return typeof data === 'number' ? data : null;
}

export async function rpcSaveSoftresConfig(
  guildId: string,
  planId: string,
  passcode: string,
  officerName: string,
  config: SoftResConfig,
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.rpc('save_softres_config', {
    p_guild_id: guildId,
    p_plan_id: planId,
    p_passcode: passcode,
    p_officer_name: officerName,
    p_softres_config: config,
  });
  if (error) throw toError(error);
}

// ----------------------------------------------------------------------------
// Phase 2: Optional Battle.net OAuth & Guild Roster Sync helpers
// ----------------------------------------------------------------------------

const BNET_PROVIDER_TOKEN_STORAGE_KEY = 'wow_forever_bnet_provider_token_session';

export function cacheBnetProviderToken(token: string | null): void {
  try {
    if (token) {
      sessionStorage.setItem(BNET_PROVIDER_TOKEN_STORAGE_KEY, token);
    } else {
      sessionStorage.removeItem(BNET_PROVIDER_TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function getCachedBnetProviderToken(): string | null {
  try {
    return sessionStorage.getItem(BNET_PROVIDER_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export async function signInWithBattleNet(redirectTo?: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const targetUrl =
    redirectTo ||
    (typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}${window.location.search}`
      : undefined);

  const { error } = await client.auth.signInWithOAuth({
    // Supabase custom OIDC/OAuth2 provider identifier configured in Auth settings
    provider: 'custom:battlenet' as never,
    options: {
      redirectTo: targetUrl,
      scopes: 'openid wow.profile',
    },
  });
  if (error) throw toError(error);
}

export async function signOutBattleNet(): Promise<void> {
  cacheBnetProviderToken(null);
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.auth.signOut();
  if (error) throw toError(error);
}

export async function rpcGetMyBnetGuildStatus(
  guildId: string = DEFAULT_GUILD_ID,
): Promise<BnetGuildStatus | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data, error } = await client.rpc('get_my_bnet_guild_status', {
    p_guild_id: guildId,
  });
  if (error) {
    // Gracefully return null if Phase 1 migration is not yet present on another env
    if (error.code === 'PGRST202' || error.message?.includes('get_my_bnet_guild_status')) {
      return null;
    }
    throw toError(error);
  }
  return (data as BnetGuildStatus | null) ?? null;
}

async function extractEdgeFunctionError(
  error: unknown,
  fallbackMessage: string,
): Promise<string> {
  if (!error || typeof error !== 'object') return fallbackMessage;
  const errObj = error as { message?: string; context?: unknown };
  if (errObj.context instanceof Response) {
    try {
      const cloned = errObj.context.clone();
      const body = await cloned.json();
      if (body && typeof body === 'object') {
        if ('error' in body && body.error) return String(body.error);
        if ('message' in body && body.message) return String(body.message);
      }
    } catch {
      try {
        const text = await errObj.context.clone().text();
        if (text.trim()) return text.trim().slice(0, 240);
      } catch {
        // fall back to error.message
      }
    }
  }
  return errObj.message || fallbackMessage;
}

export async function invokeBnetVerifyUser(params: {
  providerToken: string;
  guildId: string;
  region?: string | null;
  namespace?: string | null;
}): Promise<BnetGuildStatus> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { data, error } = await client.functions.invoke('bnet-verify-user', {
    body: {
      provider_token: params.providerToken,
      guild_id: params.guildId,
      region: params.region ?? undefined,
      namespace: params.namespace ?? undefined,
    },
  });
  if (error) {
    throw new Error(
      await extractEdgeFunctionError(error, 'Failed to verify Battle.net characters.'),
    );
  }
  if (data && typeof data === 'object' && 'error' in data && (data as { error?: string }).error) {
    throw new Error(String((data as { error: string }).error));
  }
  return data as BnetGuildStatus;
}

export async function invokeBnetSyncRoster(params: {
  guildId: string;
  passcode?: string;
  importToRoster?: boolean;
  planId?: string;
  importRanks?: number[];
  minLevel?: number;
}): Promise<BnetRosterSyncResult> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { data, error } = await client.functions.invoke('bnet-sync-roster', {
    body: {
      guild_id: params.guildId,
      passcode: params.passcode || undefined,
      import_to_roster: Boolean(params.importToRoster),
      plan_id: params.planId || undefined,
      import_ranks: params.importRanks,
      min_level: params.minLevel,
    },
  });
  if (error) {
    throw new Error(
      await extractEdgeFunctionError(error, 'Failed to sync Blizzard guild roster.'),
    );
  }
  if (data && typeof data === 'object' && 'error' in data && (data as { error?: string }).error) {
    throw new Error(String((data as { error: string }).error));
  }
  return data as BnetRosterSyncResult;
}

export async function rpcUpdateGuildBnetSettings(params: {
  guildId: string;
  passcode?: string;
  authMode?: AuthMode;
  officerRanks?: number[];
  importRanks?: number[];
  minLevel?: number;
  rankLabels?: Record<string, string>;
}): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { error } = await client.rpc('update_guild_bnet_settings', {
    p_guild_id: params.guildId,
    p_passcode: params.passcode ?? '',
    p_auth_mode: params.authMode ?? null,
    p_bnet_officer_ranks: params.officerRanks ?? null,
    p_bnet_import_ranks: params.importRanks ?? null,
    p_bnet_min_level: params.minLevel ?? null,
    p_bnet_rank_labels: params.rankLabels ?? null,
  });
  if (error) throw toError(error);
}

// ----------------------------------------------------------------------------
// Per-Officer Battle.net-Tied Desktop Sync Token RPCs (SHA-256 hashed)
// ----------------------------------------------------------------------------

export async function rpcGetMyBnetSyncTokenStatus(
  guildId: string = DEFAULT_GUILD_ID,
): Promise<{
  isOfficer: boolean;
  configured: boolean;
  createdAt: string | null;
  lastUsedAt: string | null;
}> {
  const client = getSupabaseClient();
  if (!client) {
    return { isOfficer: false, configured: false, createdAt: null, lastUsedAt: null };
  }
  const { data, error } = await client.rpc('get_my_bnet_sync_token_status', {
    p_guild_id: guildId,
  });
  if (error || !data || typeof data !== 'object') {
    return { isOfficer: false, configured: false, createdAt: null, lastUsedAt: null };
  }
  const obj = data as {
    is_officer?: boolean;
    has_token?: boolean;
    created_at?: string | null;
    last_used_at?: string | null;
  };
  return {
    isOfficer: Boolean(obj.is_officer),
    configured: Boolean(obj.has_token),
    createdAt: obj.created_at ?? null,
    lastUsedAt: obj.last_used_at ?? null,
  };
}

export async function rpcGenerateMyBnetSyncToken(
  guildId: string,
): Promise<string> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { data, error } = await client.rpc('generate_my_bnet_sync_token', {
    p_guild_id: guildId,
  });
  if (error) throw toError(error);
  return String(data ?? '');
}

export async function rpcRevokeMyBnetSyncToken(
  guildId: string,
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { error } = await client.rpc('revoke_my_bnet_sync_token', {
    p_guild_id: guildId,
  });
  if (error) throw toError(error);
}

export async function rpcGetGuildBnetAccountGroups(
  guildId: string = DEFAULT_GUILD_ID,
): Promise<BnetAccountGroup[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  const { data, error } = await client.rpc('get_guild_bnet_account_groups', {
    p_guild_id: guildId,
  });
  if (error || !Array.isArray(data)) return [];
  return (data as Array<{ group_key?: string; character_ids?: Array<number | string> }>)
    .map((g) => ({
      group_key: String(g.group_key ?? ''),
      character_ids: Array.isArray(g.character_ids)
        ? g.character_ids.map((id) => Number(id)).filter((n) => Number.isFinite(n))
        : [],
    }))
    .filter((g) => g.group_key && g.character_ids.length >= 2);
}

// ----------------------------------------------------------------------------
// Raid-Helper Discord Signup Integration RPCs & Edge Function
// ----------------------------------------------------------------------------

export async function rpcHasRaidHelperApiKey(
  guildId: string = DEFAULT_GUILD_ID,
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  const { data, error } = await client.rpc('has_raid_helper_api_key', {
    p_guild_id: guildId,
  });
  if (error) return false;
  return Boolean(data);
}

export async function rpcSetRaidHelperApiKey(
  guildId: string,
  passcode: string,
  apiKey: string,
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { data, error } = await client.rpc('set_raid_helper_api_key', {
    p_guild_id: guildId,
    p_passcode: passcode,
    p_api_key: apiKey,
  });
  if (error) throw toError(error);
  return Boolean(data);
}

export async function rpcGetDiscordUserLinks(
  guildId: string = DEFAULT_GUILD_ID,
): Promise<DiscordUserLink[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  const { data, error } = await client.rpc('get_discord_user_links', {
    p_guild_id: guildId,
  });
  if (error || !Array.isArray(data)) return [];
  return (data as DiscordUserLink[]).filter(
    (l) => Boolean(l.discord_user_id) && Boolean(l.raider_id),
  );
}

export async function rpcSetDiscordUserLink(
  guildId: string,
  passcode: string,
  discordUserId: string,
  raiderId: string | null,
  discordName?: string | null,
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { error } = await client.rpc('set_discord_user_link', {
    p_guild_id: guildId,
    p_passcode: passcode,
    p_discord_user_id: discordUserId,
    p_raider_id: raiderId ?? '',
    p_discord_name: discordName ?? null,
  });
  if (error) throw toError(error);
}

export async function invokeRaidHelperSync(params: {
  guildId: string;
  planId: string;
  eventId: string;
  passcode?: string;
}): Promise<RaidHelperEventData> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { data, error } = await client.functions.invoke('raid-helper-sync', {
    body: {
      guild_id: params.guildId,
      plan_id: params.planId,
      event_id: params.eventId,
      passcode: params.passcode || undefined,
    },
  });
  if (error) {
    throw new Error(
      await extractEdgeFunctionError(error, 'Failed to sync Raid-Helper signups.'),
    );
  }
  if (data && typeof data === 'object' && 'error' in data && (data as { error?: string }).error) {
    throw new Error(String((data as { error: string }).error));
  }
  return data as RaidHelperEventData;
}

export async function rpcUpdateRaidHelperSettings(params: {
  guildId: string;
  passcode?: string;
  serverId?: string;
  channelId?: string;
  autoSyncEnabled?: boolean;
}): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { error } = await client.rpc('update_raid_helper_settings', {
    p_guild_id: params.guildId,
    p_passcode: params.passcode ?? '',
    p_server_id: params.serverId ?? null,
    p_channel_id: params.channelId ?? null,
    p_auto_sync_enabled: params.autoSyncEnabled ?? null,
  });
  if (error) throw toError(error);
}

export async function invokeRaidHelperServerSync(params: {
  guildId: string;
  passcode?: string;
}): Promise<{
  created_drafts: number;
  updated_drafts: number;
  total_upcoming: number;
  synced_at: string;
}> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { data, error } = await client.functions.invoke('raid-helper-sync', {
    body: {
      action: 'sync_server',
      guild_id: params.guildId,
      passcode: params.passcode || undefined,
    },
  });
  if (error) {
    throw new Error(
      await extractEdgeFunctionError(error, 'Failed to sync upcoming Raid-Helper events.'),
    );
  }
  if (data && typeof data === 'object' && 'error' in data && (data as { error?: string }).error) {
    throw new Error(String((data as { error: string }).error));
  }
  return data as {
    created_drafts: number;
    updated_drafts: number;
    total_upcoming: number;
    synced_at: string;
  };
}

// ----------------------------------------------------------------------------
// WarcraftLogs v2 GraphQL Integration RPCs & Edge Function
// ----------------------------------------------------------------------------

export async function rpcHasWclCredentials(
  guildId: string = DEFAULT_GUILD_ID,
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  const { data, error } = await client.rpc('has_wcl_credentials', {
    p_guild_id: guildId,
  });
  if (error) return false;
  return Boolean(data);
}

export async function rpcSetWclCredentials(
  guildId: string,
  passcode: string,
  clientId: string,
  clientSecret: string,
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { data, error } = await client.rpc('set_wcl_credentials', {
    p_guild_id: guildId,
    p_passcode: passcode,
    p_client_id: clientId,
    p_client_secret: clientSecret,
  });
  if (error) throw toError(error);
  return Boolean(data);
}

export async function rpcUpdateWclSettings(params: {
  guildId: string;
  passcode?: string;
  guildName?: string;
  serverSlug?: string;
  serverRegion?: string;
  endpointHost?: string;
  showParsesPublic?: boolean;
  showConsumablesPublic?: boolean;
  reportLimit?: number;
}): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { error } = await client.rpc('update_wcl_settings', {
    p_guild_id: params.guildId,
    p_passcode: params.passcode ?? '',
    p_guild_name: params.guildName ?? null,
    p_server_slug: params.serverSlug ?? null,
    p_server_region: params.serverRegion ?? null,
    p_endpoint_host: params.endpointHost ?? null,
    p_show_parses_public: params.showParsesPublic ?? null,
    p_show_consumables_public: params.showConsumablesPublic ?? null,
    p_report_limit:
      typeof params.reportLimit === 'number' && Number.isFinite(params.reportLimit)
        ? Math.min(25, Math.max(1, Math.floor(params.reportLimit)))
        : null,
  });
  if (error) throw toError(error);
}

export async function rpcGetWclReports(
  guildId: string = DEFAULT_GUILD_ID,
  passcode = '',
): Promise<WclReportsResponse> {
  const client = getSupabaseClient();
  if (!client) {
    return {
      isOfficer: false,
      showParsesPublic: false,
      showConsumablesPublic: false,
      canSeeParses: false,
      canSeeConsumables: false,
      reports: [],
      characterParses: [],
    };
  }
  const { data, error } = await client.rpc('get_wcl_reports', {
    p_guild_id: guildId,
    p_passcode: passcode,
  });
  if (error || !data || typeof data !== 'object') {
    return {
      isOfficer: false,
      showParsesPublic: false,
      showConsumablesPublic: false,
      canSeeParses: false,
      canSeeConsumables: false,
      reports: [],
      characterParses: [],
    };
  }
  const rec = data as Partial<WclReportsResponse>;
  return {
    isOfficer: Boolean(rec.isOfficer),
    showParsesPublic: Boolean(rec.showParsesPublic),
    showConsumablesPublic: Boolean(rec.showConsumablesPublic),
    canSeeParses: Boolean(rec.canSeeParses),
    canSeeConsumables: Boolean(rec.canSeeConsumables),
    reports: Array.isArray(rec.reports) ? rec.reports : [],
    characterParses: Array.isArray(rec.characterParses) ? rec.characterParses : [],
  };
}

export async function invokeWclSync(params: {
  guildId: string;
  passcode?: string;
  reportUrl?: string;
  syncAttendance?: boolean;
  limit?: number;
  parsesOnly?: boolean;
}): Promise<{
  synced_reports: number;
  skipped_reports?: number;
  total_found?: number;
  character_parses_synced?: number;
  skipped_parses?: number;
  rate_limited?: boolean;
  parse_errors?: string[];
}> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { data, error } = await client.functions.invoke('warcraftlogs-sync', {
    body: {
      guild_id: params.guildId,
      passcode: params.passcode || undefined,
      report_url: params.reportUrl || undefined,
      sync_attendance: params.syncAttendance !== false,
      limit: params.limit,
      parses_only: params.parsesOnly === true ? true : undefined,
    },
  });
  if (error) {
    throw new Error(
      await extractEdgeFunctionError(error, 'Failed to sync WarcraftLogs reports.'),
    );
  }
  if (data && typeof data === 'object' && 'error' in data && (data as { error?: string }).error) {
    throw new Error(String((data as { error: string }).error));
  }
  return data as {
    synced_reports: number;
    total_found?: number;
    character_parses_synced?: number;
  };
}

export async function invokeWclAnalyzeReport(params: {
  guildId: string;
  passcode?: string;
  reportCode: string;
  fightId?: number | null;
  force?: boolean;
}): Promise<{
  code: string;
  analysis: import('../types').WclReportAnalysis;
  cached?: boolean;
}> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { data, error } = await client.functions.invoke('warcraftlogs-sync', {
    body: {
      guild_id: params.guildId,
      passcode: params.passcode || undefined,
      analyze_report_code: params.reportCode,
      fight_id: typeof params.fightId === 'number' ? params.fightId : undefined,
      force: params.force === true ? true : undefined,
    },
  });
  if (error) {
    throw new Error(
      await extractEdgeFunctionError(error, 'Failed to analyze WarcraftLogs report.'),
    );
  }
  if (data && typeof data === 'object' && 'error' in data && (data as { error?: string }).error) {
    throw new Error(String((data as { error: string }).error));
  }
  return data as {
    code: string;
    analysis: import('../types').WclReportAnalysis;
    cached?: boolean;
  };
}

export async function invokeFetchDiscordGuildIcon(params: {
  guildId: string;
  passcode?: string;
  inviteUrl?: string;
  clear?: boolean;
}): Promise<{
  guild_id: string;
  discord_invite_url: string | null;
  logo_url: string | null;
  discord_guild_name?: string | null;
}> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { data, error } = await client.functions.invoke('discord-guild-icon', {
    body: {
      guild_id: params.guildId,
      passcode: params.passcode || undefined,
      invite_url: params.inviteUrl || undefined,
      clear: params.clear || undefined,
    },
  });
  if (error) {
    throw new Error(
      await extractEdgeFunctionError(error, 'Failed to fetch Discord server icon.'),
    );
  }
  if (data && typeof data === 'object' && 'error' in data && (data as { error?: string }).error) {
    throw new Error(String((data as { error: string }).error));
  }
  return data as {
    guild_id: string;
    discord_invite_url: string | null;
    logo_url: string | null;
    discord_guild_name?: string | null;
  };
}
