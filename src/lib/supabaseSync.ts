import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import type {
  Raider,
  RaidGroup,
  RaidHistoryEntry,
  RaidPreset,
  RaidSize,
  SoftResConfig,
  WowClassId,
} from '../types';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
export const DEFAULT_PLAN_ID =
  (import.meta.env.VITE_GUILD_PLAN_ID as string | undefined)?.trim() || 'default';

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
  raiders: Raider[];
  presets: RaidPreset[];
  history: RaidHistoryEntry[];
}

export interface OnlinePresence {
  total: number;
  officers: number;
  names: string[];
}

interface DbPlanRow {
  id: string;
  name?: string | null;
  sort_order?: number | null;
  raid_size: number;
  group_count: number;
  bench_ids?: string[] | null;
  softres_config?: SoftResConfig | null;
  updated_by: string;
  updated_at: string;
}

interface DbRaiderRow {
  id: string;
  plan_id: string;
  name: string;
  class_id: string;
  spec_id: string;
  flex_spec_id: string | null;
  flex_in_sizes: number[] | null;
  status?: string | null;
  ony_attuned?: boolean | null;
  main_id?: string | null;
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
    classId: row.class_id as WowClassId,
    specId: row.spec_id,
    onyAttuned: Boolean(row.ony_attuned),
    ...(row.flex_spec_id ? { flexSpecId: row.flex_spec_id } : {}),
    ...(flexSizes && flexSizes.length > 0 ? { flexInSizes: flexSizes } : {}),
    ...(row.main_id ? { mainId: row.main_id } : {}),
    ...(row.note ? { note: row.note } : {}),
  };
}

export async function fetchCloudGuild(): Promise<CloudGuildSnapshot | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const [plansRes, raidersRes, groupsRes, historyRes] = await Promise.all([
    client
      .from('raid_plans')
      .select('*')
      .order('sort_order', { ascending: true }),
    client
      .from('raiders')
      .select('*')
      .order('created_at', { ascending: true }),
    client
      .from('raid_groups')
      .select('*')
      .order('position', { ascending: true }),
    client
      .from('raid_history')
      .select('*')
      .order('logged_at', { ascending: false })
      .limit(50),
  ]);

  if (plansRes.error) throw toError(plansRes.error);
  if (raidersRes.error) throw toError(raidersRes.error);
  if (groupsRes.error) throw toError(groupsRes.error);

  const planRows = (plansRes.data ?? []) as DbPlanRow[];
  const raiders = ((raidersRes.data ?? []) as DbRaiderRow[]).map(mapDbRaider);
  const groupRows = (groupsRes.data ?? []) as DbRaidGroupRow[];
  const historyRows = historyRes.error ? [] : ((historyRes.data ?? []) as DbRaidHistoryRow[]);

  const history: RaidHistoryEntry[] = historyRows.map((h) => ({
    id: h.id,
    presetId: h.preset_id,
    presetName: h.preset_name,
    raidSize: h.raid_size === 10 || h.raid_size === 20 || h.raid_size === 40 ? h.raid_size : 10,
    raids: Array.isArray(h.raids) ? h.raids : [],
    benchIds: Array.isArray(h.bench_ids) ? h.bench_ids : [],
    loggedBy: h.logged_by,
    loggedAt: h.logged_at,
  }));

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

  const presets: RaidPreset[] = planRows.map((p) => {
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
      name: p.name?.trim() || (p.id === 'default' ? 'Main Raid' : 'Raid Night'),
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
      updatedBy: p.updated_by,
      updatedAt: p.updated_at,
    };
  });

  return { raiders, presets, history };
}

export function subscribeToCloudGuild(
  presencePayload: { name: string; isOfficer: boolean },
  onRemoteChange: () => void,
  onPresenceChange: (presence: OnlinePresence) => void,
  onStatusChange?: (status: 'SUBSCRIBED' | 'ERROR' | 'CLOSED') => void,
): () => void {
  const client = getSupabaseClient();
  if (!client) return () => {};

  const presenceKey = `user_${Math.random().toString(36).slice(2, 10)}`;
  const channel: RealtimeChannel = client.channel('guild_raid_planner', {
    config: { presence: { key: presenceKey } },
  });

  channel
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'raid_plans' },
      () => onRemoteChange(),
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'raiders' },
      () => onRemoteChange(),
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'raid_groups' },
      () => onRemoteChange(),
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'raid_history' },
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
  planId: string,
  passcode: string,
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  const { data, error } = await client.rpc('verify_officer_passcode', {
    p_plan_id: planId,
    p_passcode: passcode,
  });
  if (error) throw toError(error);
  return Boolean(data);
}

export async function changeOfficerPasscode(
  planId: string,
  currentPasscode: string,
  newPasscode: string,
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  const { data, error } = await client.rpc('set_officer_passcode', {
    p_plan_id: planId,
    p_current_passcode: currentPasscode,
    p_new_passcode: newPasscode,
  });
  if (error) throw toError(error);
  return Boolean(data);
}

export async function rpcUpsertRaider(
  planId: string,
  passcode: string,
  officerName: string,
  raider: Raider,
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.rpc('upsert_raider', {
    p_plan_id: planId,
    p_passcode: passcode,
    p_officer_name: officerName,
    p_raider: raider,
  });
  if (error) throw toError(error);
}

export async function rpcUpsertRaidersBulk(
  planId: string,
  passcode: string,
  officerName: string,
  raiders: Raider[],
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.rpc('upsert_raiders_bulk', {
    p_plan_id: planId,
    p_passcode: passcode,
    p_officer_name: officerName,
    p_raiders: raiders,
  });
  if (error) throw toError(error);
}

export async function rpcDeleteRaider(
  planId: string,
  passcode: string,
  officerName: string,
  raiderId: string,
  updatedGroups: RaidGroup[],
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.rpc('delete_raider', {
    p_plan_id: planId,
    p_passcode: passcode,
    p_officer_name: officerName,
    p_raider_id: raiderId,
    p_groups: updatedGroups.map((g, position) => ({ ...g, position })),
  });
  if (error) throw toError(error);
}

export async function rpcSaveRaidGroups(
  planId: string,
  passcode: string,
  officerName: string,
  groups: Array<{ group: RaidGroup; position: number }>,
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.rpc('save_raid_groups', {
    p_plan_id: planId,
    p_passcode: passcode,
    p_officer_name: officerName,
    p_groups: groups.map(({ group, position }) => ({ ...group, position })),
  });
  if (error) throw toError(error);
}

export async function rpcSaveRaidDraft(
  planId: string,
  passcode: string,
  officerName: string,
  groups: Array<{ group: RaidGroup; position: number }>,
  benchIds: string[],
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.rpc('save_raid_draft', {
    p_plan_id: planId,
    p_passcode: passcode,
    p_officer_name: officerName,
    p_groups: groups.map(({ group, position }) => ({ ...group, position })),
    p_bench_ids: benchIds,
  });
  if (error) throw toError(error);
}

export async function rpcUpdatePlanConfig(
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
  passcode: string,
  officerName: string,
  preset: RaidPreset,
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.rpc('create_raid_preset', {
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
  passcode: string,
  officerName: string,
  planId: string,
  name: string,
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.rpc('rename_raid_preset', {
    p_passcode: passcode,
    p_officer_name: officerName,
    p_plan_id: planId,
    p_name: name,
  });
  if (error) throw toError(error);
}

export async function rpcDeleteRaidPreset(
  passcode: string,
  planId: string,
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.rpc('delete_raid_preset', {
    p_passcode: passcode,
    p_plan_id: planId,
  });
  if (error) throw toError(error);
}

export async function rpcReplaceEntirePlan(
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
  passcode: string,
  officerName: string,
  entry: RaidHistoryEntry,
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.rpc('log_raid_history', {
    p_passcode: passcode,
    p_officer_name: officerName,
    p_entry: entry,
  });
  if (error) throw toError(error);
}

export async function rpcDeleteRaidHistory(
  passcode: string,
  entryId: string,
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.rpc('delete_raid_history', {
    p_passcode: passcode,
    p_entry_id: entryId,
  });
  if (error) throw toError(error);
}

export async function rpcHasDiscordWebhook(
  planId = DEFAULT_PLAN_ID,
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  const { data, error } = await client.rpc('has_discord_webhook', {
    p_plan_id: planId,
  });
  if (error) return false;
  return Boolean(data);
}

export async function rpcSetDiscordWebhook(
  planId: string,
  passcode: string,
  webhookUrl: string,
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  const { data, error } = await client.rpc('set_discord_webhook', {
    p_plan_id: planId,
    p_passcode: passcode,
    p_webhook_url: webhookUrl,
  });
  if (error) throw toError(error);
  return Boolean(data);
}

export async function rpcPostDiscordWebhook(
  planId: string,
  passcode: string,
  payload: Record<string, unknown>,
): Promise<number | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data, error } = await client.rpc('post_discord_webhook', {
    p_plan_id: planId,
    p_passcode: passcode,
    p_payload: payload,
  });
  if (error) throw toError(error);
  return typeof data === 'number' ? data : null;
}

export async function rpcSaveSoftresConfig(
  planId: string,
  passcode: string,
  officerName: string,
  config: SoftResConfig,
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.rpc('save_softres_config', {
    p_plan_id: planId,
    p_passcode: passcode,
    p_officer_name: officerName,
    p_softres_config: config,
  });
  if (error) throw toError(error);
}
