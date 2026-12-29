import type { LootAward } from '../types';

const EXCLUDED_LOOT_ITEM_NAMES = new Set([
  'unsullied owl statue',
  'onyxia hide backpack',
]);

const EXCLUDED_LOOT_ITEM_IDS = new Set([
  17966, // Onyxia Hide Backpack
]);

export function isExcludedLootItem(
  itemName: string,
  itemId?: number | null,
): boolean {
  if (typeof itemId === 'number' && EXCLUDED_LOOT_ITEM_IDS.has(itemId)) {
    return true;
  }
  const normalized = itemName.trim().toLowerCase();
  return EXCLUDED_LOOT_ITEM_NAMES.has(normalized);
}

export const LOOT_RAID_OPTIONS = [
  { id: 'hyjal-summit', label: 'Hyjal Summit' },
  { id: 'barrow-deeps', label: 'Barrow Deeps' },
  { id: 'onyxias-lair', label: "Onyxia's Lair" },
] as const;

export function inferAwardRaidId(award: LootAward): string {
  const raidId = (award.raidId || '').trim().toLowerCase();
  if (raidId === 'hyjal-summit' || raidId === 'barrow-deeps' || raidId === 'onyxias-lair') {
    return raidId;
  }
  const inst = (award.instanceName || '').trim().toLowerCase();
  if (inst.includes('hyjal')) return 'hyjal-summit';
  if (inst.includes('barrow')) return 'barrow-deeps';
  if (inst.includes('onyxia')) return 'onyxias-lair';
  return '';
}

export function matchesSelectedRaids(
  award: LootAward,
  enabledRaidIds: string[],
): boolean {
  if (enabledRaidIds.length === 0) return false;
  const inferred = inferAwardRaidId(award);
  if (!inferred) return enabledRaidIds.length === LOOT_RAID_OPTIONS.length;
  return enabledRaidIds.includes(inferred);
}

/**
 * Counts only Hyjal Summit loot (the active SR raid) and excludes
 * utility/bag/quest items like Unsullied Owl Statue and Onyxia Hide Backpack.
 */
export function isCountedLootAward(award: LootAward): boolean {
  if (isExcludedLootItem(award.itemName, award.itemId)) return false;
  return inferAwardRaidId(award) === 'hyjal-summit';
}

export function filterCountedLootAwards(awards: LootAward[]): LootAward[] {
  return awards.filter(isCountedLootAward);
}
