import type { LootAward, SrWeek } from '../types';

const EXCLUDED_LOOT_ITEM_NAMES = new Set([
  'unsullied owl statue',
  'onyxia hide backpack',
]);

const EXCLUDED_LOOT_ITEM_IDS = new Set([
  17966, // Onyxia Hide Backpack
]);

const KNOWN_ONYXIA_ITEM_IDS = new Set([
  18422, // Head of Onyxia (Alliance)
  18423, // Head of Onyxia (Horde)
]);

const WEEK_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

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
  if (typeof award.itemId === 'number' && KNOWN_ONYXIA_ITEM_IDS.has(award.itemId)) {
    return 'onyxias-lair';
  }
  const itemName = (award.itemName || '').trim().toLowerCase();
  if (itemName === 'head of onyxia' || itemName === 'head of onyxia (horde)') {
    return 'onyxias-lair';
  }
  return '';
}

function getWeekStartMs(weekStart: string): number {
  // Parse YYYY-MM-DD as midnight UTC with a generous 5h shift for EST raid-night rollover
  // so late Monday raids still match the ending week.
  const base = Date.parse(`${weekStart}T00:00:00Z`);
  if (Number.isNaN(base)) return Number.NaN;
  return base + 5 * 60 * 60 * 1000;
}

function resolveAwardWeek(award: LootAward, weeks: SrWeek[]): SrWeek | null {
  if (award.weekId) {
    const exact = weeks.find((w) => w.id === award.weekId);
    if (exact) return exact;
  }
  const awardedMs = Date.parse(award.awardedAt);
  if (Number.isNaN(awardedMs)) return null;
  for (const w of weeks) {
    const startMs = getWeekStartMs(w.weekStart);
    if (Number.isNaN(startMs)) continue;
    if (awardedMs >= startMs && awardedMs < startMs + WEEK_WINDOW_MS) {
      return w;
    }
  }
  return null;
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
 * Counts loot belonging to the enabled SR raids for that award's OWN week
 * (so enabling Onyxia's Lair next week never retroactively pulls in previous
 * weeks' Onyxia loot), while excluding utility/bag items like Unsullied Owl
 * Statue and Onyxia Hide Backpack.
 *
 * When `weeks` is omitted or no matching week is found, defaults safely to
 * `['hyjal-summit']`.
 */
export function isCountedLootAward(award: LootAward, weeks?: SrWeek[]): boolean {
  if (isExcludedLootItem(award.itemName, award.itemId)) return false;
  const raidId = inferAwardRaidId(award);
  if (!raidId) return false;

  if (weeks && weeks.length > 0) {
    const matchedWeek = resolveAwardWeek(award, weeks);
    if (matchedWeek) {
      const enabled =
        matchedWeek.enabledRaids && matchedWeek.enabledRaids.length > 0
          ? matchedWeek.enabledRaids
          : ['hyjal-summit'];
      return enabled.includes(raidId);
    }
  }

  return raidId === 'hyjal-summit';
}

export function filterCountedLootAwards(
  awards: LootAward[],
  weeks?: SrWeek[],
): LootAward[] {
  return awards.filter((a) => isCountedLootAward(a, weeks));
}
