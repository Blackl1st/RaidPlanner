import {
  CLASS_LIST,
  doesRaiderProvideBuff,
  getEffectiveSpecId,
  getRaiderRole,
  getSpecDef,
  WOW_CLASSES,
  WOW_FOREVER_BUFFS,
} from '../data/wowForever';
import type {
  RaidBuffDefinition,
  Raider,
  RaidGroup,
  RaidRole,
  RaidSize,
  WowClassId,
} from '../types';

export function createId(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

export function createEmptyRaidGroup(index: number, raidSize: RaidSize): RaidGroup {
  return {
    id: createId('raid'),
    name: `Raid ${index + 1}`,
    slots: Array<string | null>(raidSize).fill(null),
  };
}

export function syncRaidGroups(
  existing: RaidGroup[],
  groupCount: number,
  raidSize: RaidSize,
  validRaiderIds: Set<string>,
): RaidGroup[] {
  const result: RaidGroup[] = [];
  for (let i = 0; i < groupCount; i++) {
    const prev = existing[i];
    if (!prev) {
      result.push(createEmptyRaidGroup(i, raidSize));
    } else {
      const cleaned = prev.slots.map((id) => (id && validRaiderIds.has(id) ? id : null));
      const resized = Array<string | null>(raidSize).fill(null);
      // Preserve existing placements cleanly, compressing if shrinking from larger raid size
      const nonNull = cleaned.filter((x): x is string => x !== null);
      if (cleaned.length >= raidSize) {
        // Keep exact positions for slots that fit, then place overflow into remaining empty slots
        const overflow: string[] = [];
        for (let s = 0; s < cleaned.length; s++) {
          if (s < raidSize) {
            resized[s] = cleaned[s];
          } else if (cleaned[s]) {
            overflow.push(cleaned[s]!);
          }
        }
        for (const id of overflow) {
          const emptyIdx = resized.findIndex((x) => x === null);
          if (emptyIdx !== -1) resized[emptyIdx] = id;
        }
      } else {
        for (let s = 0; s < cleaned.length; s++) {
          resized[s] = cleaned[s];
        }
      }
      void nonNull;
      result.push({
        ...prev,
        slots: resized,
      });
    }
  }
  return result;
}

export interface BuffCoverageItem {
  buff: RaidBuffDefinition;
  covered: boolean;
  partial: boolean;
  providers: Raider[];
  requiredCount: number;
}

export interface RaidMetrics {
  filledCount: number;
  capacity: number;
  roles: Record<RaidRole, number>;
  buffs: BuffCoverageItem[];
  raidWideCovered: number;
  raidWideTotal: number;
  coreCovered: number;
  coreTotal: number;
  /** Per 5-player party utility summary */
  partyBuffs: Array<{
    partyIndex: number;
    hasBloodPact: boolean;
    hasPaladinAura: boolean;
    hasManaOrTremor: boolean;
    hasShadowBattery: boolean;
  }>;
}

export function evaluateRaidGroup(
  raid: RaidGroup,
  raiderMap: Map<string, Raider>,
  raidSize: RaidSize,
): RaidMetrics {
  const members: Raider[] = [];
  for (const id of raid.slots) {
    if (!id) continue;
    const r = raiderMap.get(id);
    if (r) members.push(r);
  }

  const roles: Record<RaidRole, number> = {
    tank: 0,
    healer: 0,
    melee: 0,
    ranged: 0,
  };
  for (const m of members) {
    roles[getRaiderRole(m, raidSize)] += 1;
  }

  const buffs: BuffCoverageItem[] = WOW_FOREVER_BUFFS.map((buff) => {
    const providers = members.filter((m) => doesRaiderProvideBuff(m, buff, raidSize));
    const requiredCount = buff.recommendedCount ?? 1;
    const covered = providers.length >= requiredCount;
    const partial = !covered && providers.length > 0;
    return { buff, covered, partial, providers, requiredCount };
  });

  const raidWideList = buffs.filter((b) => b.buff.category === 'raid_aura');
  const coreList = buffs.filter((b) => b.buff.category === 'core_stat');

  const partyCount = Math.ceil(raid.slots.length / 5);
  const partyBuffs = [];
  for (let p = 0; p < partyCount; p++) {
    const slice = raid.slots
      .slice(p * 5, p * 5 + 5)
      .map((id) => (id ? raiderMap.get(id) : undefined))
      .filter((r): r is Raider => Boolean(r));
    partyBuffs.push({
      partyIndex: p,
      hasBloodPact: slice.some((r) => r.classId === 'warlock'),
      hasPaladinAura: slice.some((r) => r.classId === 'paladin'),
      hasManaOrTremor: slice.some((r) => r.classId === 'shaman'),
      hasShadowBattery: slice.some(
        (r) => r.classId === 'priest' && getEffectiveSpecId(r, raidSize) === 'shadow',
      ),
    });
  }

  return {
    filledCount: members.length,
    capacity: raid.slots.length,
    roles,
    buffs,
    raidWideCovered: raidWideList.filter((b) => b.covered).length,
    raidWideTotal: raidWideList.length,
    coreCovered: coreList.filter((b) => b.covered).length,
    coreTotal: coreList.length,
    partyBuffs,
  };
}

/**
 * Parse lines like:
 *   "Grommash, Warrior, Fury"
 *   "Grommash - Fury Warrior"
 *   "Grommash Warrior Protection"
 */
export function parseBulkRaiders(rawText: string): {
  parsed: Omit<Raider, 'id'>[];
  errors: string[];
} {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const parsed: Omit<Raider, 'id'>[] = [];
  const errors: string[] = [];

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    const parts = line
      .split(/[,|\t-]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (parts.length < 2) {
      errors.push(`Line ${idx + 1}: "${line}" (expected Name, Class, Spec)`);
      continue;
    }

    const name = parts[0];
    const remainder = parts.slice(1).join(' ').toLowerCase();

    let matchedClass: WowClassId | null = null;
    for (const cls of CLASS_LIST) {
      if (remainder.includes(cls.id) || remainder.includes(cls.name.toLowerCase())) {
        matchedClass = cls.id;
        break;
      }
    }

    if (!matchedClass) {
      errors.push(`Line ${idx + 1}: "${line}" (unknown WoW class)`);
      continue;
    }

    const classDef = WOW_CLASSES[matchedClass];
    let matchedSpec = classDef.specs[0].id;
    for (const spec of classDef.specs) {
      const specTokens = [
        spec.id.replace('_', ' '),
        spec.name.toLowerCase(),
        spec.shortLabel.toLowerCase(),
      ];
      if (
        specTokens.some((tok) => remainder.includes(tok)) ||
        (matchedClass === 'druid' &&
          remainder.includes('feral') &&
          (remainder.includes('tank') || remainder.includes('bear')) &&
          spec.id === 'feral_tank') ||
        (matchedClass === 'druid' &&
          remainder.includes('feral') &&
          !remainder.includes('tank') &&
          !remainder.includes('bear') &&
          spec.id === 'feral_dps')
      ) {
        matchedSpec = spec.id;
        break;
      }
    }

    parsed.push({
      name,
      classId: matchedClass,
      specId: matchedSpec,
    });
  }

  return { parsed, errors };
}

/**
 * Distributes raiders evenly across raid splits while balancing roles and spreading buff classes.
 */
export function autoBalanceDraft(
  raiders: Raider[],
  groups: RaidGroup[],
  raidSize: RaidSize,
): RaidGroup[] {
  const fresh: RaidGroup[] = groups.map((g) => ({
    ...g,
    slots: Array<string | null>(raidSize).fill(null),
  }));
  if (fresh.length === 0 || raiders.length === 0) return fresh;

  const roleOrder: RaidRole[] = ['tank', 'healer', 'melee', 'ranged'];
  const orderedPool: Raider[] = [];
  for (const role of roleOrder) {
    const groupOfRole = raiders
      .filter((r) => getRaiderRole(r, raidSize) === role)
      .sort((a, b) => a.classId.localeCompare(b.classId) || a.name.localeCompare(b.name));
    orderedPool.push(...groupOfRole);
  }

  // Round-robin assignment across raid groups, keeping same classes spread out
  // and placing tanks/healers in earlier party slots cleanly.
  const perClassCursor = new Map<WowClassId, number>();

  const tryPlaceInRaid = (raidIndex: number, raiderId: string): boolean => {
    const target = fresh[raidIndex];
    const emptyIdx = target.slots.findIndex((s) => s === null);
    if (emptyIdx === -1) return false;
    target.slots[emptyIdx] = raiderId;
    return true;
  };

  for (const raider of orderedPool) {
    const classCount = perClassCursor.get(raider.classId) ?? 0;
    const preferredStart = classCount % fresh.length;
    perClassCursor.set(raider.classId, classCount + 1);

    // Pick among raids with open slots starting from preferredStart, preferring the raid with fewer total members
    const candidates = fresh
      .map((g, idx) => ({
        idx,
        count: g.slots.filter(Boolean).length,
        hasOpen: g.slots.some((s) => s === null),
        dist: (idx - preferredStart + fresh.length) % fresh.length,
      }))
      .filter((c) => c.hasOpen)
      .sort((a, b) => a.count - b.count || a.dist - b.dist);

    if (candidates.length > 0) {
      tryPlaceInRaid(candidates[0].idx, raider.id);
    }
  }

  // Within each raid, sort slots nicely: tanks & healers in Party 1 where helpful, or clean role order
  const roleWeight: Record<RaidRole, number> = { tank: 0, healer: 1, melee: 2, ranged: 3 };
  const raiderLookup = new Map(raiders.map((r) => [r.id, r]));

  return fresh.map((g) => {
    const assigned = g.slots
      .filter((id): id is string => id !== null)
      .sort((a, b) => {
        const ra = raiderLookup.get(a);
        const rb = raiderLookup.get(b);
        if (!ra || !rb) return 0;
        return (
          roleWeight[getRaiderRole(ra, raidSize)] - roleWeight[getRaiderRole(rb, raidSize)] ||
          ra.classId.localeCompare(rb.classId)
        );
      });
    const nextSlots = Array<string | null>(raidSize).fill(null);
    assigned.forEach((id, i) => {
      nextSlots[i] = id;
    });
    return { ...g, slots: nextSlots };
  });
}

export function formatRaiderSummary(raider: Raider): string {
  const cls = WOW_CLASSES[raider.classId];
  const spec = getSpecDef(raider.classId, raider.specId);
  return `${raider.name} (${spec.name} ${cls.name})`;
}
