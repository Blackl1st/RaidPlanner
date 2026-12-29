import { getSupabaseClient } from './supabaseSync';
import type {
  CharacterAudit,
  CraftRequest,
  CraftRequestStatus,
  EquippedItemSummary,
  GuildAuditLogEntry,
} from '../types';

interface DbAuditRow {
  guild_id: string;
  bnet_character_id: number | null;
  character_slug: string;
  character_name: string;
  avatar_url: string | null;
  race_name: string | null;
  average_item_level: number | null;
  last_login_at: string | null;
  missing_enchants: unknown;
  equipped_summary: unknown;
  synced_at: string;
}

export async function fetchCharacterAudits(
  guildId: string,
): Promise<CharacterAudit[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  const { data, error } = await client
    .from('bnet_character_audits')
    .select(
      'guild_id, bnet_character_id, character_slug, character_name, avatar_url, race_name, average_item_level, last_login_at, missing_enchants, equipped_summary, synced_at',
    )
    .eq('guild_id', guildId)
    .order('character_name', { ascending: true });

  if (error) return [];
  return ((data ?? []) as DbAuditRow[]).map((row) => ({
    guildId: row.guild_id,
    bnetCharacterId: Number(row.bnet_character_id ?? 0),
    characterSlug: row.character_slug,
    characterName: row.character_name,
    avatarUrl: row.avatar_url ?? null,
    raceName: row.race_name ?? '',
    averageItemLevel:
      row.average_item_level !== null && Number.isFinite(Number(row.average_item_level))
        ? Number(row.average_item_level)
        : null,
    lastLoginAt: row.last_login_at ?? null,
    missingEnchants: Array.isArray(row.missing_enchants)
      ? row.missing_enchants.map((s) => String(s))
      : [],
    equippedSummary: Array.isArray(row.equipped_summary)
      ? (row.equipped_summary as EquippedItemSummary[])
      : [],
    syncedAt: row.synced_at,
  }));
}

export async function invokeSyncGuildAudits(params: {
  guildId: string;
  passcode?: string;
}): Promise<{ audits_synced: number; characters_checked: number }> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { data, error } = await client.functions.invoke('bnet-sync-roster', {
    body: {
      guild_id: params.guildId,
      passcode: params.passcode || undefined,
      sync_audits_only: true,
    },
  });
  if (error) {
    throw new Error(error.message || 'Failed to sync character audits.');
  }
  if (data && typeof data === 'object' && 'error' in data && (data as { error?: string }).error) {
    throw new Error(String((data as { error: string }).error));
  }
  return data as { audits_synced: number; characters_checked: number };
}

interface DbCraftRow {
  id: string;
  guild_id: string;
  recipe_id: number | null;
  recipe_name: string;
  profession_name: string;
  requester_user_id: string | null;
  requester_bnet_char_id: number | null;
  requester_name: string;
  mats_ready: boolean;
  note: string | null;
  status: CraftRequestStatus;
  claimed_by_name: string | null;
  created_at: string;
  updated_at: string;
}

export async function fetchCraftRequests(guildId: string): Promise<CraftRequest[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  const { data, error } = await client
    .from('craft_requests')
    .select('*')
    .eq('guild_id', guildId)
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) return [];
  return ((data ?? []) as DbCraftRow[]).map((r) => ({
    id: r.id,
    guildId: r.guild_id,
    recipeId: r.recipe_id ?? null,
    recipeName: r.recipe_name,
    professionName: r.profession_name,
    requesterUserId: r.requester_user_id ?? null,
    requesterBnetCharId: r.requester_bnet_char_id ?? null,
    requesterName: r.requester_name,
    matsReady: Boolean(r.mats_ready),
    note: r.note ?? null,
    status: r.status,
    claimedByName: r.claimed_by_name ?? null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export async function rpcSubmitCraftRequest(params: {
  guildId: string;
  recipeName: string;
  professionName: string;
  recipeId?: number | null;
  matsReady: boolean;
  note?: string;
  requesterBnetCharId?: number | null;
  requesterName?: string;
  mentionDiscordIds?: string[];
}): Promise<string> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { data, error } = await client.rpc('submit_craft_request', {
    p_guild_id: params.guildId,
    p_recipe_name: params.recipeName,
    p_profession_name: params.professionName,
    p_recipe_id: params.recipeId ?? null,
    p_mats_ready: params.matsReady,
    p_note: params.note ?? null,
    p_requester_bnet_char_id: params.requesterBnetCharId ?? null,
    p_requester_name: params.requesterName ?? null,
    p_mention_discord_ids:
      params.mentionDiscordIds && params.mentionDiscordIds.length > 0
        ? params.mentionDiscordIds
        : null,
  });
  if (error) throw new Error(error.message);
  return String(data ?? '');
}

export async function rpcUpdateCraftRequestStatus(params: {
  guildId: string;
  passcode?: string;
  requestId: string;
  status: CraftRequestStatus;
  actorName?: string;
}): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { error } = await client.rpc('update_craft_request_status', {
    p_guild_id: params.guildId,
    p_passcode: params.passcode ?? '',
    p_request_id: params.requestId,
    p_status: params.status,
    p_actor_name: params.actorName ?? null,
  });
  if (error) throw new Error(error.message);
}

export async function rpcHasCraftDiscordWebhook(guildId: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  const { data, error } = await client.rpc('has_craft_discord_webhook', {
    p_guild_id: guildId,
  });
  if (error) return false;
  return data === true;
}

export async function rpcSetCraftDiscordWebhook(
  guildId: string,
  passcode: string,
  webhookUrl: string,
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { data, error } = await client.rpc('set_craft_discord_webhook', {
    p_guild_id: guildId,
    p_passcode: passcode,
    p_webhook_url: webhookUrl,
  });
  if (error) throw new Error(error.message);
  return data === true;
}

export async function rpcGetGuildAuditLog(
  guildId: string,
  passcode = '',
  limit = 100,
): Promise<GuildAuditLogEntry[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  const { data, error } = await client.rpc('get_guild_audit_log', {
    p_guild_id: guildId,
    p_passcode: passcode,
    p_limit: limit,
  });
  if (error) throw new Error(error.message);
  return Array.isArray(data) ? (data as GuildAuditLogEntry[]) : [];
}
