import { getSupabaseClient } from './supabaseSync';
import type {
  CharacterAudit,
  CraftRequest,
  CraftRequestStatus,
  EquippedItemSummary,
  GuildAuditLogEntry,
  PinnedRecipe,
  RaidAbsence,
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

export async function rpcSetCraftDiscordChannel(
  guildId: string,
  passcode: string,
  channelId: string,
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { error } = await client.rpc('set_craft_discord_channel', {
    p_guild_id: guildId,
    p_passcode: passcode || '',
    p_channel_id: channelId,
  });
  if (error) throw new Error(error.message || 'Failed to save craft Discord channel ID.');
}

export async function invokeCraftDiscordPost(params: {
  action: 'post' | 'sync_message';
  requestId: string;
  mentionDiscordIds?: string[];
}): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  try {
    await client.functions.invoke('craft-discord-post', {
      body: {
        action: params.action,
        request_id: params.requestId,
        mention_discord_ids: params.mentionDiscordIds,
      },
    });
  } catch {
    // Non-fatal: DB row is already saved; bot post is skipped if token/channel isn't set
  }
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

// ============================================================================
// Planned Absences / Vacation Calendar
// ============================================================================
interface DbAbsenceRow {
  id: string;
  guild_id: string;
  user_id: string | null;
  bnet_character_id: number | null;
  character_name: string;
  character_slug: string;
  start_date: string;
  end_date: string;
  reason: string | null;
  created_by_name: string | null;
  added_by_officer: boolean;
  created_at: string;
}

export async function fetchRaidAbsences(guildId: string): Promise<RaidAbsence[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  const { data, error } = await client
    .from('raid_absences')
    .select('*')
    .eq('guild_id', guildId)
    .order('start_date', { ascending: true });

  if (error) return [];
  return ((data ?? []) as DbAbsenceRow[]).map((r) => ({
    id: r.id,
    guildId: r.guild_id,
    userId: r.user_id ?? null,
    bnetCharacterId: r.bnet_character_id !== null ? Number(r.bnet_character_id) : null,
    characterName: r.character_name,
    characterSlug: r.character_slug,
    startDate: r.start_date,
    endDate: r.end_date,
    reason: r.reason ?? null,
    createdByName: r.created_by_name ?? null,
    addedByOfficer: Boolean(r.added_by_officer),
    createdAt: r.created_at,
  }));
}

export async function rpcHasAbsenceDiscordWebhook(guildId: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  const { data, error } = await client.rpc('has_absence_discord_webhook', {
    p_guild_id: guildId,
  });
  if (error) return false;
  return data === true;
}

export async function rpcSetAbsenceDiscordWebhook(
  guildId: string,
  passcode: string,
  webhookUrl: string,
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { data, error } = await client.rpc('set_absence_discord_webhook', {
    p_guild_id: guildId,
    p_passcode: passcode,
    p_webhook_url: webhookUrl,
  });
  if (error) throw new Error(error.message);
  return data === true;
}

export async function rpcTestChannelDiscordWebhook(
  guildId: string,
  passcode: string,
  channel: 'craft' | 'absence',
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { error } = await client.rpc('test_channel_discord_webhook', {
    p_guild_id: guildId,
    p_passcode: passcode,
    p_channel: channel,
  });
  if (error) throw new Error(error.message);
}

export async function rpcSubmitRaidAbsence(params: {
  guildId: string;
  startDate: string;
  endDate: string;
  reason?: string;
  bnetCharacterId?: number | null;
  characterName?: string;
  notifyDiscord?: boolean;
}): Promise<string> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { data, error } = await client.rpc('submit_raid_absence', {
    p_guild_id: params.guildId,
    p_start_date: params.startDate,
    p_end_date: params.endDate,
    p_reason: params.reason ?? null,
    p_bnet_character_id: params.bnetCharacterId ?? null,
    p_character_name: params.characterName ?? null,
    p_notify_discord: Boolean(params.notifyDiscord),
  });
  if (error) throw new Error(error.message);
  return String(data ?? '');
}

export async function rpcOfficerSubmitRaidAbsence(params: {
  guildId: string;
  passcode: string;
  bnetCharacterId?: number | null;
  characterName: string;
  startDate: string;
  endDate: string;
  reason?: string;
  officerName?: string;
  notifyDiscord?: boolean;
}): Promise<string> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { data, error } = await client.rpc('officer_submit_raid_absence', {
    p_guild_id: params.guildId,
    p_passcode: params.passcode,
    p_bnet_character_id: params.bnetCharacterId ?? null,
    p_character_name: params.characterName,
    p_start_date: params.startDate,
    p_end_date: params.endDate,
    p_reason: params.reason ?? null,
    p_officer_name: params.officerName ?? null,
    p_notify_discord: Boolean(params.notifyDiscord),
  });
  if (error) throw new Error(error.message);
  return String(data ?? '');
}

export async function rpcDeleteRaidAbsence(params: {
  guildId: string;
  passcode?: string;
  absenceId: string;
}): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { error } = await client.rpc('delete_raid_absence', {
    p_guild_id: params.guildId,
    p_passcode: params.passcode ?? '',
    p_absence_id: params.absenceId,
  });
  if (error) throw new Error(error.message);
}

// ============================================================================
// Private Per-User Pinned Recipes (RLS + localStorage fallback when signed out)
// ============================================================================
function getPinStorageKey(guildId: string): string {
  return `rp_pinned_recipes_${guildId}`;
}

function readLocalPins(guildId: string): PinnedRecipe[] {
  try {
    const raw = window.localStorage.getItem(getPinStorageKey(guildId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PinnedRecipe =>
        Boolean(item) &&
        typeof item.recipeKey === 'string' &&
        typeof item.recipeName === 'string' &&
        typeof item.professionName === 'string',
    );
  } catch {
    return [];
  }
}

function writeLocalPins(guildId: string, pins: PinnedRecipe[]): void {
  try {
    window.localStorage.setItem(getPinStorageKey(guildId), JSON.stringify(pins));
  } catch {
    // ignore storage quota errors
  }
}

export async function fetchUserPinnedRecipes(
  guildId: string,
  signedIn: boolean,
): Promise<PinnedRecipe[]> {
  if (!signedIn) return readLocalPins(guildId);
  const client = getSupabaseClient();
  if (!client) return readLocalPins(guildId);
  const { data: userData } = await client.auth.getUser();
  if (!userData.user) return readLocalPins(guildId);
  const { data, error } = await client
    .from('user_pinned_recipes')
    .select('recipe_key, recipe_name, profession_name')
    .eq('guild_id', guildId)
    .order('created_at', { ascending: false });

  if (error) return readLocalPins(guildId);
  return ((data ?? []) as Array<{
    recipe_key: string;
    recipe_name: string;
    profession_name: string;
  }>).map((r) => ({
    recipeKey: r.recipe_key,
    recipeName: r.recipe_name,
    professionName: r.profession_name,
  }));
}

export async function toggleUserPinnedRecipe(params: {
  guildId: string;
  signedIn: boolean;
  recipe: PinnedRecipe;
  currentlyPinned: boolean;
  currentLocalPins: PinnedRecipe[];
}): Promise<PinnedRecipe[]> {
  const nextLocal = params.currentlyPinned
    ? params.currentLocalPins.filter((p) => p.recipeKey !== params.recipe.recipeKey)
    : [params.recipe, ...params.currentLocalPins.filter((p) => p.recipeKey !== params.recipe.recipeKey)];

  if (!params.signedIn) {
    writeLocalPins(params.guildId, nextLocal);
    return nextLocal;
  }

  const client = getSupabaseClient();
  if (!client) {
    writeLocalPins(params.guildId, nextLocal);
    return nextLocal;
  }
  const { data: userData } = await client.auth.getUser();
  if (!userData.user) {
    writeLocalPins(params.guildId, nextLocal);
    return nextLocal;
  }

  if (params.currentlyPinned) {
    const { error } = await client
      .from('user_pinned_recipes')
      .delete()
      .eq('user_id', userData.user.id)
      .eq('guild_id', params.guildId)
      .eq('recipe_key', params.recipe.recipeKey);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await client.from('user_pinned_recipes').insert({
      user_id: userData.user.id,
      guild_id: params.guildId,
      recipe_key: params.recipe.recipeKey,
      recipe_name: params.recipe.recipeName,
      profession_name: params.recipe.professionName,
    });
    if (error && error.code !== '23505') throw new Error(error.message);
  }
  return nextLocal;
}

// ============================================================================
// Guild Branding: Accent Color, Raid Schedule & Recruitment Badge (#10)
// ============================================================================
export async function rpcUpdateGuildBranding(params: {
  guildId: string;
  passcode: string;
  accentColor: string;
  raidSchedule?: string;
  recruitmentStatus?: 'open' | 'selective' | 'closed' | '';
  recruitmentNote?: string;
}): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { error } = await client.rpc('update_guild_branding', {
    p_guild_id: params.guildId,
    p_passcode: params.passcode,
    p_accent_color: params.accentColor,
    p_raid_schedule: params.raidSchedule?.trim() || null,
    p_recruitment_status: params.recruitmentStatus || null,
    p_recruitment_note: params.recruitmentNote?.trim() || null,
  });
  if (error) throw new Error(error.message);
}
