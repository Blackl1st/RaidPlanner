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

export type AttendanceStatus = 'confirmed' | 'tentative' | 'bench' | 'absent';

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
  classId: WowClassId;
  /** Primary / default spec ID */
  specId: string;
  /** Optional secondary/flex spec ID */
  flexSpecId?: string;
  /** Raid sizes (10, 20, 40) where this raider automatically plays their flexSpecId */
  flexInSizes?: RaidSize[];
  /** Sign-up / attendance status (defaults to 'confirmed') */
  status?: AttendanceStatus;
  /** Whether the raider holds the Drakefire Amulet for Onyxia's Lair (40-man) */
  onyAttuned?: boolean;
  note?: string;
}

export interface RaidGroup {
  id: string;
  name: string;
  /** Array of length `raidSize` where each element is a raider ID or null */
  slots: Array<string | null>;
}

export interface RaidPreset {
  id: string;
  name: string;
  raidSize: RaidSize;
  groupCount: number;
  raidGroups: RaidGroup[];
  /** Per-night attendance status keyed by raider ID (defaults to 'confirmed') */
  attendance?: Record<string, AttendanceStatus>;
  updatedBy?: string;
  updatedAt?: string;
}

export interface DragPayload {
  type: 'pool' | 'slot';
  raiderId: string;
  sourceRaidId?: string;
  sourceSlotIndex?: number;
}
