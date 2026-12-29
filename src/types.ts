export type WowClassId =
  | 'warrior'
  | 'paladin'
  | 'hunter'
  | 'rogue'
  | 'priest'
  | 'shaman'
  | 'mage'
  | 'warlock'
  | 'druid';

export type RaidRole = 'tank' | 'healer' | 'melee' | 'ranged';

export type RaidSize = 10 | 20 | 40;

export interface SpecDefinition {
  id: string;
  name: string;
  role: RaidRole;
  shortLabel: string;
}

export interface ClassDefinition {
  id: WowClassId;
  name: string;
  color: string;
  bgTint: string;
  borderTint: string;
  specs: SpecDefinition[];
}

export type BuffScope = 'raid' | 'party' | 'debuff';

export type BuffCategory = 'raid_aura' | 'core_stat' | 'party_utility' | 'debuff';

export interface RaidBuffDefinition {
  id: string;
  name: string;
  shortName: string;
  category: BuffCategory;
  scope: BuffScope;
  description: string;
  effect: string;
  /** Minimum count of matching providers for full coverage (e.g. Paladins for multiple Blessings). Defaults to 1. */
  recommendedCount?: number;
  /** Which classes/specs provide this buff */
  providers: Array<{
    classId: WowClassId;
    /** If omitted, any spec of that class provides it */
    specIds?: string[];
  }>;
  /** Optional note shown when covered or missing */
  providerHint: string;
}

export interface Raider {
  id: string;
  name: string;
  /** Optional player nickname / alias (e.g. "Jon" for "Black List") */
  alias?: string;
  classId: WowClassId;
  /** Primary / default spec ID */
  specId: string;
  /** Optional secondary/flex spec ID */
  flexSpecId?: string;
  /** Raid sizes (10, 20, 40) where this raider automatically plays their flexSpecId */
  flexInSizes?: RaidSize[];
  /** Whether the raider holds the Drakefire Amulet for Onyxia's Lair (40-man) */
  onyAttuned?: boolean;
  /** When true, hidden from the Raid Draft sidebar pool (social/bank/non-raiding alt) */
  isNonRaider?: boolean;
  /** Optional ID of this character's Main raider if this entry is an alt */
  mainId?: string;
  /** Linked Battle.net Forever character metadata (read-only from Blizzard roster sync) */
  bnetCharacterId?: number;
  bnetGuildRank?: number;
  bnetLevel?: number;
  note?: string;
}

export interface BnetAccountGroup {
  group_key: string;
  character_ids: number[];
}

export interface RaidGroup {
  id: string;
  name: string;
  /** Array of length `raidSize` where each element is a raider ID or null */
  slots: Array<string | null>;
}

export interface SoftResEntry {
  id: string;
  playerName: string;
  className?: string;
  itemId?: number;
  itemName: string;
  boss?: string;
  slot?: string;
  note?: string;
  bonusRoll?: number;
  raidGroupId?: string;
}

export interface HardReserveRule {
  id: string;
  itemName: string;
  recipient: string;
  note?: string;
}

export interface ExternalLinkItem {
  id: string;
  label: string;
  url: string;
}

export interface LootRulesConfig {
  systemTitle: string;
  hardReserves: HardReserveRule[];
  tieBreakerNote: string;
}

export interface SoftResConfig {
  softresUrl?: string;
  raidUrls?: Record<string, string>;
  locked?: boolean;
  cutoffNote?: string;
  entries: SoftResEntry[];
  rawGargulPayload?: Record<string, unknown> | null;
  bonusRolls?: Record<string, number>;
  importedAt?: string;
  sourceLabel?: string;
  lootRules: LootRulesConfig;
  externalLinks: ExternalLinkItem[];
}

export type AuthMode = 'passcode' | 'hybrid' | 'bnet';

export interface BnetCharacterMatch {
  bnet_character_id: number;
  character_slug: string;
  display_name: string;
  level: number;
  playable_class_id: number;
  guild_rank: number;
}

export interface BnetGuildStatus {
  guild_found: boolean;
  auth_mode: AuthMode;
  linked: boolean;
  is_officer: boolean;
  battletag?: string;
  region?: string;
  last_synced_at?: string;
  character_count?: number;
  matching_characters: BnetCharacterMatch[];
}

export interface BnetRosterSyncResult {
  guild_id: string;
  bnet_guild_id?: number | null;
  member_count: number;
  active_count: number;
  marked_departed: number;
  imported_count: number;
  linked_existing_count: number;
  skipped_unmapped_class: number;
  synced_at: string;
  rank_counts: Record<string, number>;
}

export type GuildLootMode = 'softres' | 'softres_plus1' | 'loot_council' | 'ms_os_plus1' | 'history_only';
export type PlusOneResetMode = 'weekly' | 'per_raid' | 'manual';

export interface GuildProfile {
  id: string;
  name: string;
  serverName: string;
  defaultPlanId: string;
  discordInviteUrl?: string | null;
  craftDiscordChannelId?: string | null;
  logoUrl?: string | null;
  accentColor?: string | null;
  raidSchedule?: string | null;
  recruitmentStatus?: 'open' | 'selective' | 'closed' | null;
  recruitmentNote?: string | null;
  hideDraftPublic?: boolean;
  enableSoftres?: boolean;
  lootMode?: GuildLootMode;
  plusOneResetMode?: PlusOneResetMode;
  plusOneOsCounts?: boolean;
  plusOneEnabledRaids?: string[];
  authMode?: AuthMode;
  bnetRegion?: string | null;
  bnetNamespace?: string | null;
  bnetGuildSlug?: string | null;
  bnetGuildId?: number | null;
  bnetOfficerRanks?: number[];
  bnetImportRanks?: number[];
  bnetMinLevel?: number;
  bnetRankLabels?: Record<string, string>;
  bnetLastSyncedAt?: string | null;
  srAutoCreateEnabled?: boolean;
  srCarryOverEnabled?: boolean;
  srDiscordRoleId?: string | null;
  srDefaultLockDay?: number;
  srDefaultLockTime?: string;
  srDefaultTimezone?: string;
  srDefaultEnabledRaids?: string[];
  srDefaultMaxReserves?: number;
  srDefaultAllowDouble?: boolean;
  srDefaultHideReserves?: boolean;
  raidHelperServerId?: string | null;
  raidHelperChannelId?: string | null;
  raidHelperAutoSyncEnabled?: boolean;
  raidHelperLastSyncedAt?: string | null;
  wclGuildName?: string | null;
  wclServerSlug?: string | null;
  wclServerRegion?: string | null;
  wclEndpointHost?: string | null;
  wclShowParsesPublic?: boolean;
  wclShowConsumablesPublic?: boolean;
  wclReportLimit?: number;
  wclLastSyncedAt?: string | null;
}

export interface WclFightSummary {
  id: number;
  name: string;
  kill: boolean;
  startTimeMs: number;
  endTimeMs: number;
  durationSec: number;
  bossPercentage: number | null;
  friendlyPlayers: number[];
}

export interface WclActorSummary {
  id: number;
  name: string;
  className: string;
  server: string;
}

export interface WclPlayerRanking {
  name: string;
  className: string;
  spec: string;
  role: string;
  bestParse: number | null;
  medianParse: number | null;
  avgDps: number;
  avgHps: number;
  fightsCount: number;
}

export interface WclFightConsumablePlayer {
  name: string;
  className: string;
  hasFlask: boolean;
  flaskNames: string[];
  hasElixir: boolean;
  elixirNames: string[];
  hasFood: boolean;
  foodNames: string[];
  hasWorldBuff: boolean;
  worldBuffNames: string[];
}

export interface WclFightConsumables {
  fightId: number;
  fightName: string;
  kill: boolean;
  players: WclFightConsumablePlayer[];
}

export interface WclDeathEntry {
  name: string;
  className: string;
  ability: string;
  fightName: string;
  damage: number;
  count: number;
}

export interface WclUtilityEntry {
  name: string;
  className: string;
  total: number;
  topAbility: string;
}

export interface WclDebuffEntry {
  name: string;
  uptimePct: number;
}

export interface WclReportAnalysis {
  analyzedAt: string;
  fightsAnalyzed: number;
  totalDeaths: number;
  deaths: WclDeathEntry[];
  interrupts: WclUtilityEntry[];
  dispels: WclUtilityEntry[];
  debuffs: WclDebuffEntry[];
  survivalCasts: WclUtilityEntry[];
  byFight?: Record<string, Omit<WclReportAnalysis, 'byFight'>>;
}

export interface WclBossPlayerRanking {
  name: string;
  className: string;
  spec: string;
  role: string;
  metric: 'dps' | 'hps';
  parse: number | null;
  amount: number;
}

export interface WclBossRanking {
  fightId: number;
  bossName: string;
  durationSec: number;
  players: WclBossPlayerRanking[];
}

export interface WclReport {
  code: string;
  title: string;
  zoneName: string;
  endpointHost: string;
  startTime: string;
  endTime: string | null;
  durationSec: number;
  bossKills: number;
  bossWipes: number;
  fights: WclFightSummary[];
  actors: WclActorSummary[];
  rankings: WclPlayerRanking[];
  bossRankings?: WclBossRanking[];
  consumables: WclFightConsumables[];
  analysis?: WclReportAnalysis | null;
  attendanceSyncedCount: number;
  syncedAt: string;
}

export interface WclCharacterParse {
  characterName: string;
  characterSlug: string;
  className: string;
  spec: string;
  zoneId: number | null;
  zoneName: string;
  bestPerfAvg: number | null;
  medianPerfAvg: number | null;
  bossKills: number;
  wclUrl: string;
  syncedAt: string;
}

export interface WclReportsResponse {
  isOfficer: boolean;
  showParsesPublic?: boolean;
  showConsumablesPublic?: boolean;
  canSeeParses: boolean;
  canSeeConsumables: boolean;
  reports: WclReport[];
  characterParses?: WclCharacterParse[];
}

export type RaidHelperSignupStatus =
  | 'confirmed'
  | 'late'
  | 'tentative'
  | 'bench'
  | 'absent';

export interface RaidHelperSignup {
  userId: string;
  name: string;
  status: RaidHelperSignupStatus;
  className: string;
  specName: string;
  roleName: string;
  position: number;
}

export interface RaidHelperEventData {
  eventId: string;
  title: string;
  startTime: string | null;
  syncedAt: string;
  signups: RaidHelperSignup[];
}

export interface DiscordUserLink {
  discord_user_id: string;
  raider_id: string;
  discord_name?: string | null;
}

export interface RaidPreset {
  id: string;
  guildId?: string;
  name: string;
  raidSize: RaidSize;
  groupCount: number;
  raidGroups: RaidGroup[];
  /** Raider IDs placed on the bench for this raid night */
  benchIds?: string[];
  softresConfig?: SoftResConfig;
  raidHelperEventId?: string | null;
  raidHelperSignups?: RaidHelperEventData | null;
  updatedBy?: string;
  updatedAt?: string;
}

export interface DragPayload {
  type: 'pool' | 'slot' | 'bench';
  raiderId: string;
  sourceRaidId?: string;
  sourceSlotIndex?: number;
}

export interface RaidHistoryEntry {
  id: string;
  presetId: string;
  presetName: string;
  raidSize: RaidSize;
  raids: Array<{ name: string; raiderIds: string[] }>;
  benchIds: string[];
  loggedBy: string;
  loggedAt: string;
}

export interface PartySwapHint {
  id: string;
  partyAIndex: number;
  slotAIndex: number;
  raiderAId: string;
  partyBIndex: number;
  slotBIndex: number;
  raiderBId: string;
  reason: string;
  impactScore: number;
}

export type LootCategory = 'soft_reserve' | 'mainspec' | 'offspec';

export interface HardReserveMetaEntry {
  itemName?: string;
  recipient?: string;
  note?: string;
}

export interface SrWeek {
  id: string;
  guildId: string;
  label: string;
  weekStart: string;
  maxReserves: number;
  allowDoubleReserve: boolean;
  enabledRaids: string[];
  hardReservedItemIds: number[];
  hardReserveMeta: Record<string, HardReserveMetaEntry>;
  hideReservesFromRaiders: boolean;
  locked: boolean;
  lockAt: string | null;
  blpBonusAmount: number;
  blpFinalizedAt: string | null;
  createdBy: string;
  createdAt: string;
}

export interface NativeSoftReserve {
  id: string;
  weekId: string;
  bnetCharacterId: number;
  characterName: string;
  characterSlug: string;
  classId: WowClassId;
  raidId: string;
  bossName: string;
  itemId: number;
  itemName: string;
  slot: string;
  note: string | null;
  bonusRoll: number;
  createdAt: string;
}

export interface SrWeekReservesResponse {
  hidden: boolean;
  is_officer: boolean;
  total_count: number;
  reserves: NativeSoftReserve[];
}

export interface BlpBalance {
  guildId: string;
  bnetCharacterId: number;
  characterName: string;
  characterSlug: string;
  bonusRoll: number;
  lastUpdatedWeekId: string | null;
  lastReason: string | null;
  updatedAt: string;
}

export interface LootAward {
  id: string;
  guildId: string;
  weekId: string | null;
  bnetCharacterId: number | null;
  characterName: string;
  characterSlug: string;
  classId: WowClassId | null;
  raidId: string;
  instanceName: string;
  bossName: string;
  itemId: number | null;
  itemName: string;
  slot: string;
  category: LootCategory;
  awardedAt: string;
  source: string;
  rclcResponse?: string | null;
  awardNote?: string | null;
  countsForPlusOne?: boolean;
}

export interface LcWishlistEntry {
  id: string;
  guildId: string;
  userId: string | null;
  bnetCharacterId: number | null;
  characterName: string;
  characterSlug: string;
  raidId: string;
  bossName: string;
  itemId: number | null;
  itemName: string;
  priorityRank: number;
  note: string | null;
  updatedAt: string;
}

export interface LcVoteEntry {
  id: string;
  itemKey: string;
  itemName: string;
  bossName: string;
  candidateName: string;
  candidateSlug: string;
  voterName: string;
  voteValue: 'up' | 'maybe' | 'down';
  updatedAt: string;
}

export interface PlusOneBalance {
  guildId: string;
  characterSlug: string;
  characterName: string;
  bonusCount: number;
  lastReason: string | null;
  resetAt: string | null;
  updatedAt: string;
}

export interface AttendanceMember {
  bnet_character_id: number | null;
  character_name: string;
  character_slug: string;
  class_id: WowClassId | null;
}

export interface RaidAttendanceSnapshot {
  id: string;
  guildId: string;
  weekId: string | null;
  raidId: string;
  instanceName: string;
  encounterName: string;
  memberCount: number;
  attendees: AttendanceMember[];
  recordedAt: string;
  source: string;
}

export interface KnownRecipe {
  id: number;
  name: string;
}

export interface CharacterProfession {
  guildId: string;
  bnetCharacterId: number;
  characterSlug: string;
  characterName: string;
  professionId: number;
  professionName: string;
  isPrimary: boolean;
  skillPoints: number;
  maxSkillPoints: number;
  knownRecipes: KnownRecipe[];
  syncedAt: string;
}

export interface EquippedItemSummary {
  slot: string;
  slotLabel: string;
  itemId: number | null;
  name: string;
  itemLevel: number | null;
  quality: string;
  enchanted: boolean;
  enchantText: string;
}

export interface CharacterAudit {
  guildId: string;
  bnetCharacterId: number;
  characterSlug: string;
  characterName: string;
  avatarUrl: string | null;
  raceName: string;
  averageItemLevel: number | null;
  lastLoginAt: string | null;
  missingEnchants: string[];
  equippedSummary: EquippedItemSummary[];
  syncedAt: string;
}

export type CraftRequestStatus = 'open' | 'claimed' | 'completed' | 'cancelled';

export interface CraftRequest {
  id: string;
  guildId: string;
  recipeId: number | null;
  recipeName: string;
  professionName: string;
  requesterUserId: string | null;
  requesterBnetCharId: number | null;
  requesterName: string;
  matsReady: boolean;
  note: string | null;
  status: CraftRequestStatus;
  claimedByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GuildAuditLogEntry {
  id: string;
  actorName: string;
  action: string;
  targetName: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface RaidAbsence {
  id: string;
  guildId: string;
  userId: string | null;
  bnetCharacterId: number | null;
  characterName: string;
  characterSlug: string;
  startDate: string;
  endDate: string;
  reason: string | null;
  createdByName: string | null;
  addedByOfficer: boolean;
  createdAt: string;
}

export interface PinnedRecipe {
  recipeKey: string;
  recipeName: string;
  professionName: string;
}
