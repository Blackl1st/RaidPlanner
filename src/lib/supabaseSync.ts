import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import type { Raider, RaidGroup, RaidSize, WowClassId } from '../types';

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

export interface CloudPlanSnapshot {
  raidSize: RaidSize;
  groupCount: number;
  raiders: Raider[];
  raidGroups: RaidGroup[];
  updatedBy: string;
  updatedAt: string;
}

export interface OnlinePresence {
  total: number;
  officers: number;
  names: string[];
}

interface DbPlanRow {
  id: string;
  raid_size: number;
  group_count: number;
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
  note: string | null;
  created_at: string;
}

interface DbRaidGroupRow {
  id: string;
  plan_id: string;
  position: number;
  name: string;
  slots: Array<string | null>;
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
    ...(row.flex_spec_id ? { flexSpecId: row.flex_spec_id } : {}),
    ...(flexSizes && flexSizes.length > 0 ? { flexInSizes: flexSizes } : {}),
    ...(row.note ? { note: row.note } : {}),
  };
}

function toError(err: { message?: string; code?: string; details?: string }): Error {
  const parts = [err.message, err.code ? `(${err.code})` : '', err.details].filter(Boolean);
  return new Error(parts.join(' ') || 'Supabase request failed');
}

export async function fetchCloudPlan(
  planId = DEFAULT_PLAN_ID,
): Promise<CloudPlanSnapshot | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const [planRes, raidersRes, groupsRes] = await Promise.all([
    client.from('raid_plans').select('*').eq('id', planId).maybeSingle(),
    client
      .from('raiders')
      .select('*')
      .eq('plan_id', planId)
      .order('created_at', { ascending: true }),
    client
      .from('raid_groups')
      .select('*')
      .eq('plan_id', planId)
      .order('position', { ascending: true }),
  ]);

  if (planRes.error) throw toError(planRes.error);
  if (raidersRes.error) throw toError(raidersRes.error);
  if (groupsRes.error) throw toError(groupsRes.error);

  const plan = planRes.data as DbPlanRow | null;
  if (!plan) return null;

  const raidSize: RaidSize =
    plan.raid_size === 10 || plan.raid_size === 20 || plan.raid_size === 40
      ? plan.raid_size
      : 10;

  const raiders = ((raidersRes.data ?? []) as DbRaiderRow[]).map(mapDbRaider);
  const raidGroups = ((groupsRes.data ?? []) as DbRaidGroupRow[]).map((g) => ({
    id: g.id,
    name: g.name,
    slots: Array.isArray(g.slots) ? g.slots : Array<string | null>(raidSize).fill(null),
  }));

  return {
    raidSize,
    groupCount: plan.group_count,
    raiders,
    raidGroups,
    updatedBy: plan.updated_by,
    updatedAt: plan.updated_at,
  };
}

export function subscribeToCloudPlan(
  planId: string,
  presencePayload: { name: string; isOfficer: boolean },
  onRemoteChange: () => void,
  onPresenceChange: (presence: OnlinePresence) => void,
  onStatusChange?: (status: 'SUBSCRIBED' | 'ERROR' | 'CLOSED') => void,
): () => void {
  const client = getSupabaseClient();
  if (!client) return () => {};

  const presenceKey = `user_${Math.random().toString(36).slice(2, 10)}`;
  const channel: RealtimeChannel = client.channel(`raid_plan_${planId}`, {
    config: { presence: { key: presenceKey } },
  });

  channel
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'raid_plans', filter: `id=eq.${planId}` },
      () => onRemoteChange(),
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'raiders', filter: `plan_id=eq.${planId}` },
      () => onRemoteChange(),
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'raid_groups', filter: `plan_id=eq.${planId}` },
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

export async function rpcReplaceEntirePlan(
  planId: string,
  passcode: string,
  officerName: string,
  raidSize: RaidSize,
  groupCount: number,
  raiders: Raider[],
  groups: RaidGroup[],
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
  });
  if (error) throw toError(error);
}
