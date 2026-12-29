import { getSupabaseClient } from './supabaseSync';
import type {
  GuildLootMode,
  LcVoteEntry,
  LcWishlistEntry,
  PlusOneBalance,
  PlusOneResetMode,
} from '../types';
import type { ParsedRclcAward } from '../utils/rclcParser';

export async function rpcSetGuildLootMode(params: {
  guildId: string;
  passcode: string;
  lootMode: GuildLootMode;
  plusOneResetMode?: PlusOneResetMode;
  plusOneOsCounts?: boolean;
  plusOneEnabledRaids?: string[];
}): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { error } = await client.rpc('set_guild_loot_mode', {
    p_guild_id: params.guildId,
    p_passcode: params.passcode || '',
    p_loot_mode: params.lootMode,
    p_plus_one_reset_mode: params.plusOneResetMode ?? null,
    p_plus_one_os_counts:
      typeof params.plusOneOsCounts === 'boolean' ? params.plusOneOsCounts : null,
    p_plus_one_enabled_raids: params.plusOneEnabledRaids ?? null,
  });
  if (error) throw new Error(error.message || 'Failed to update loot mode.');
}

export async function fetchLcWishlists(guildId: string): Promise<LcWishlistEntry[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  const { data, error } = await client
    .from('loot_council_wishlists')
    .select('*')
    .eq('guild_id', guildId)
    .order('priority_rank', { ascending: true })
    .order('character_name', { ascending: true });
  if (error) return [];
  return (data ?? []).map((r: Record<string, unknown>) => ({
    id: String(r.id),
    guildId: String(r.guild_id),
    userId: r.user_id ? String(r.user_id) : null,
    bnetCharacterId:
      r.bnet_character_id !== null && r.bnet_character_id !== undefined
        ? Number(r.bnet_character_id)
        : null,
    characterName: String(r.character_name ?? ''),
    characterSlug: String(r.character_slug ?? ''),
    raidId: String(r.raid_id ?? 'hyjal-summit'),
    bossName: String(r.boss_name ?? ''),
    itemId:
      r.item_id !== null && r.item_id !== undefined ? Number(r.item_id) : null,
    itemName: String(r.item_name ?? ''),
    priorityRank: Number(r.priority_rank ?? 1),
    note: r.note ? String(r.note) : null,
    updatedAt: String(r.updated_at ?? ''),
  }));
}

export async function rpcUpsertLcWishlist(params: {
  guildId: string;
  passcode?: string;
  characterName?: string;
  bnetCharacterId?: number | null;
  raidId?: string;
  bossName?: string;
  itemId?: number | null;
  itemName: string;
  priorityRank?: number;
  note?: string;
}): Promise<string> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { data, error } = await client.rpc('upsert_lc_wishlist', {
    p_guild_id: params.guildId,
    p_passcode: params.passcode || '',
    p_character_name: params.characterName ?? null,
    p_bnet_character_id: params.bnetCharacterId ?? null,
    p_raid_id: params.raidId ?? 'hyjal-summit',
    p_boss_name: params.bossName ?? '',
    p_item_id: params.itemId ?? null,
    p_item_name: params.itemName,
    p_priority_rank: params.priorityRank ?? 1,
    p_note: params.note ?? null,
  });
  if (error) throw new Error(error.message || 'Failed to save wishlist entry.');
  return String(data ?? '');
}

export async function rpcDeleteLcWishlist(
  guildId: string,
  wishlistId: string,
  passcode = '',
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { error } = await client.rpc('delete_lc_wishlist', {
    p_guild_id: guildId,
    p_wishlist_id: wishlistId,
    p_passcode: passcode,
  });
  if (error) throw new Error(error.message || 'Failed to remove wishlist entry.');
}

export async function rpcGetLcVotes(
  guildId: string,
  passcode: string,
): Promise<LcVoteEntry[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  const { data, error } = await client.rpc('get_lc_votes', {
    p_guild_id: guildId,
    p_passcode: passcode || '',
  });
  if (error) return [];
  return Array.isArray(data) ? (data as LcVoteEntry[]) : [];
}

export async function rpcSetLcVote(params: {
  guildId: string;
  passcode: string;
  itemKey: string;
  itemName: string;
  bossName?: string;
  candidateName: string;
  voterName: string;
  voteValue: 'up' | 'maybe' | 'down' | 'clear';
}): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { error } = await client.rpc('set_lc_vote', {
    p_guild_id: params.guildId,
    p_passcode: params.passcode || '',
    p_item_key: params.itemKey,
    p_item_name: params.itemName,
    p_boss_name: params.bossName ?? '',
    p_candidate_name: params.candidateName,
    p_voter_name: params.voterName || 'Officer',
    p_vote_value: params.voteValue,
  });
  if (error) throw new Error(error.message || 'Failed to save vote.');
}

export async function rpcUpdateLootAwardMeta(params: {
  guildId: string;
  passcode: string;
  awardId: string;
  countsForPlusOne?: boolean;
  awardNote?: string | null;
  rclcResponse?: string | null;
}): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { error } = await client.rpc('update_loot_award_meta', {
    p_guild_id: params.guildId,
    p_passcode: params.passcode || '',
    p_award_id: params.awardId,
    p_counts_for_plus_one:
      typeof params.countsForPlusOne === 'boolean' ? params.countsForPlusOne : null,
    p_award_note: params.awardNote === undefined ? null : params.awardNote,
    p_rclc_response: params.rclcResponse === undefined ? null : params.rclcResponse,
  });
  if (error) throw new Error(error.message || 'Failed to update loot award.');
}

export async function rpcImportRclcAwards(
  guildId: string,
  passcode: string,
  awards: ParsedRclcAward[],
): Promise<number> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { data, error } = await client.rpc('import_rclc_awards', {
    p_guild_id: guildId,
    p_passcode: passcode || '',
    p_awards: awards.map((a) => ({
      character_name: a.characterName,
      item_name: a.itemName,
      item_id: a.itemId ?? null,
      boss_name: a.bossName ?? '',
      instance_name: a.instanceName ?? '',
      category: a.category,
      rclc_response: a.rclcResponse ?? null,
      award_note: a.awardNote ?? null,
      awarded_at: a.awardedAt,
      slot: a.slot ?? 'Other',
    })),
  });
  if (error) throw new Error(error.message || 'Failed to import RCLootCouncil export.');
  return Number(data ?? 0);
}

export async function fetchPlusOneBalances(guildId: string): Promise<PlusOneBalance[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  const { data, error } = await client
    .from('plus_one_balances')
    .select('*')
    .eq('guild_id', guildId);
  if (error) return [];
  return (data ?? []).map((r: Record<string, unknown>) => ({
    guildId: String(r.guild_id),
    characterSlug: String(r.character_slug),
    characterName: String(r.character_name),
    bonusCount: Number(r.bonus_count ?? 0),
    lastReason: r.last_reason ? String(r.last_reason) : null,
    resetAt: r.reset_at ? String(r.reset_at) : null,
    updatedAt: String(r.updated_at ?? ''),
  }));
}

export async function rpcAdjustPlusOne(params: {
  guildId: string;
  passcode: string;
  characterName: string;
  bonusCount: number;
  reason?: string;
}): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { error } = await client.rpc('adjust_plus_one', {
    p_guild_id: params.guildId,
    p_passcode: params.passcode || '',
    p_character_name: params.characterName,
    p_bonus_count: Math.max(0, Math.floor(params.bonusCount)),
    p_reason: params.reason ?? null,
  });
  if (error) throw new Error(error.message || 'Failed to adjust +1.');
}

export async function rpcResetAllPlusOne(
  guildId: string,
  passcode: string,
  reason = 'Manual reset',
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { error } = await client.rpc('reset_all_plus_one', {
    p_guild_id: guildId,
    p_passcode: passcode || '',
    p_reason: reason,
  });
  if (error) throw new Error(error.message || 'Failed to reset +1 counts.');
}
