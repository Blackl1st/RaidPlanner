import { getSupabaseClient } from './supabaseSync';

export interface AdminGuildHealth {
  id: string;
  name: string;
  serverName: string;
  authMode: 'passcode' | 'hybrid' | 'bnet_only';
  enableSoftres: boolean;
  bnetRegion: string;
  bnetNamespace: string;
  bnetGuildSlug: string;
  bnetGuildId: number | null;
  bnetOfficerRanks: number[];
  bnetImportRanks: number[];
  bnetMinLevel: number;
  bnetLastSyncedAt: string | null;
  raidHelperServerId: string;
  raidHelperChannelId: string;
  raidHelperAutoSync: boolean;
  raidHelperLastSyncedAt: string | null;
  wclGuildName: string;
  wclServerSlug: string;
  wclServerRegion: string;
  wclEndpointHost: string;
  wclShowParsesPublic: boolean;
  wclShowConsumablesPublic: boolean;
  wclLastSyncedAt: string | null;
  srAutoCreateEnabled: boolean;
  srCarryOverEnabled: boolean;
  srDiscordRoleId: string;
  srDefaultLockDay: number;
  srDefaultLockTime: string;
  srDefaultEnabledRaids: string[];
  hasDiscordWebhook: boolean;
  hasRaidHelperKey: boolean;
  hasWclCredentials: boolean;
  rosterTotal: number;
  activeRaiders: number;
  bnetMembersCount: number;
  professionsCount: number;
  srWeeksCount: number;
  latestSrWeekLabel: string | null;
  latestSrWeekLocked: boolean | null;
  wclReportsCount: number;
  attendanceCount: number;
}

export interface AdminCronStatus {
  jobname: string;
  schedule: string;
  active: boolean;
  lastStatus: string | null;
  lastRunAt: string | null;
}

export interface AdminAuditEntry {
  id: string;
  targetGuildId: string;
  action: string;
  details: { fields?: string[] };
  createdAt: string;
}

export interface AdminHealthResponse {
  guilds: AdminGuildHealth[];
  crons: AdminCronStatus[];
  auditLogs: AdminAuditEntry[];
}

export async function rpcIsSiteAdmin(): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  try {
    const { data, error } = await client.rpc('is_site_admin');
    if (error) return false;
    return data === true;
  } catch {
    return false;
  }
}

export async function rpcAdminGetGuildsHealth(): Promise<AdminHealthResponse> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { data, error } = await client.rpc('admin_get_guilds_health');
  if (error) throw new Error(error.message);
  const rec = (data ?? {}) as Partial<AdminHealthResponse>;
  return {
    guilds: Array.isArray(rec.guilds) ? rec.guilds : [],
    crons: Array.isArray(rec.crons) ? rec.crons : [],
    auditLogs: Array.isArray(rec.auditLogs) ? rec.auditLogs : [],
  };
}

export async function rpcAdminUpdateGuildSettings(
  targetGuildId: string,
  settings: Partial<AdminGuildHealth>,
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { error } = await client.rpc('admin_update_guild_settings', {
    p_target_guild_id: targetGuildId,
    p_settings: settings,
  });
  if (error) throw new Error(error.message);
}
