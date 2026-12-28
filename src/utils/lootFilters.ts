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

/**
 * Counts only Hyjal Summit loot (the active SR raid) and excludes
 * utility/bag/quest items like Unsullied Owl Statue and Onyxia Hide Backpack.
 */
export function isCountedLootAward(award: LootAward): boolean {
  if (isExcludedLootItem(award.itemName, award.itemId)) return false;
  const raidId = (award.raidId || '').trim().toLowerCase();
  const instanceName = (award.instanceName || '').trim().toLowerCase();
  return raidId === 'hyjal-summit' || instanceName.includes('hyjal');
}

export function filterCountedLootAwards(awards: LootAward[]): LootAward[] {
  return awards.filter(isCountedLootAward);
}
