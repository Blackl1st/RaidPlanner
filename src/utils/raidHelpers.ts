import {
  CLASS_LIST,
  doesRaiderProvideBuff,
  getEffectiveSpecDef,
  getEffectiveSpecId,
  getRaiderRole,
  getSpecDef,
  isFlexActive,
  WOW_CLASSES,
  WOW_FOREVER_BUFFS,
} from '../data/wowForever';
import type {
  PartySwapHint,
  RaidBuffDefinition,
  Raider,
  RaidGroup,
  RaidHelperSignupStatus,
  RaidHistoryEntry,
  RaidPreset,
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

export function createRaidPreset(
  name: string,
  raidSize: RaidSize = 10,
  groupCount = 2,
  id?: string,
): RaidPreset {
  return {
    id: id ?? createId('plan'),
    name,
    raidSize,
    groupCount,
    raidGroups: Array.from({ length: groupCount }, (_, i) =>
      createEmptyRaidGroup(i, raidSize),
    ),
    benchIds: [],
  };
}

export function getCharacterRootId(
  raiderId: string,
  raiderMap: Map<string, Raider>,
): string {
  let currId = raiderId;
  const visited = new Set<string>();
  while (!visited.has(currId)) {
    visited.add(currId);
    const r = raiderMap.get(currId);
    if (!r?.mainId || !raiderMap.has(r.mainId)) break;
    currId = r.mainId;
  }
  return currId;
}

export function findAltConflicts(
  raiderIds: string[],
  raiderMap: Map<string, Raider>,
): Map<string, Raider[]> {
  const byRoot = new Map<string, Raider[]>();
  for (const id of raiderIds) {
    const r = raiderMap.get(id);
    if (!r) continue;
    const rootId = getCharacterRootId(id, raiderMap);
    const list = byRoot.get(rootId) ?? [];
    if (!list.some((x) => x.id === r.id)) {
      list.push(r);
    }
    byRoot.set(rootId, list);
  }
  const conflicts = new Map<string, Raider[]>();
  for (const group of byRoot.values()) {
    if (group.length <= 1) continue;
    for (const r of group) {
      conflicts.set(
        r.id,
        group.filter((other) => other.id !== r.id),
      );
    }
  }
  return conflicts;
}

export interface RaiderBenchStats {
  benchCount: number;
  raidCount: number;
  lastBenchedAt: string | null;
  lastRaidedAt: string | null;
  nightsSinceBench: number | null;
}

export function computeBenchStats(
  history: RaidHistoryEntry[],
): Map<string, RaiderBenchStats> {
  const sorted = [...history].sort((a, b) =>
    b.loggedAt.localeCompare(a.loggedAt),
  );
  const stats = new Map<string, RaiderBenchStats>();
  const ensure = (id: string): RaiderBenchStats => {
    let entry = stats.get(id);
    if (!entry) {
      entry = {
        benchCount: 0,
        raidCount: 0,
        lastBenchedAt: null,
        lastRaidedAt: null,
        nightsSinceBench: null,
      };
      stats.set(id, entry);
    }
    return entry;
  };

  sorted.forEach((night, idx) => {
    const raidedInNight = new Set<string>();
    for (const r of night.raids) {
      for (const id of r.raiderIds) raidedInNight.add(id);
    }
    for (const id of raidedInNight) {
      const s = ensure(id);
      s.raidCount += 1;
      if (!s.lastRaidedAt) s.lastRaidedAt = night.loggedAt;
    }
    for (const id of night.benchIds) {
      const s = ensure(id);
      s.benchCount += 1;
      if (!s.lastBenchedAt) {
        s.lastBenchedAt = night.loggedAt;
        s.nightsSinceBench = idx;
      }
    }
  });

  return stats;
}

interface PartyFeatureProfile {
  score: number;
  gainedLabels: string[];
}

function scorePartySynergy(
  party: Raider[],
  raidSize: RaidSize,
): PartyFeatureProfile {
  if (party.length === 0) return { score: 0, gainedLabels: [] };

  let meleeOrTank = 0;
  let physDpsOrTank = 0;
  let casterOrHealer = 0;
  let tanks = 0;
  let healers = 0;

  let hasShaman = false;
  let hasEnhOrRestoShaman = false;
  let hasWarrior = false;
  let hasPaladin = false;
  let hasWarlock = false;
  let hasFeral = false;
  let hasShadow = false;
  let hasMoonkin = false;

  for (const r of party) {
    const role = getRaiderRole(r, raidSize);
    const specId = getEffectiveSpecId(r, raidSize);
    if (role === 'tank') {
      tanks += 1;
      meleeOrTank += 1;
      physDpsOrTank += 1;
    } else if (role === 'melee') {
      meleeOrTank += 1;
      physDpsOrTank += 1;
    } else if (role === 'healer') {
      healers += 1;
      casterOrHealer += 1;
    } else if (role === 'ranged') {
      if (r.classId === 'hunter') {
        physDpsOrTank += 1;
      } else {
        casterOrHealer += 1;
      }
    }

    if (r.classId === 'shaman') {
      hasShaman = true;
      if (specId === 'enhancement' || specId === 'restoration') {
        hasEnhOrRestoShaman = true;
      }
    }
    if (r.classId === 'warrior') hasWarrior = true;
    if (r.classId === 'paladin') hasPaladin = true;
    if (r.classId === 'warlock') hasWarlock = true;
    if (r.classId === 'druid' && (specId === 'feral_tank' || specId === 'feral_dps')) {
      hasFeral = true;
    }
    if (r.classId === 'druid' && specId === 'balance') hasMoonkin = true;
    if (r.classId === 'priest' && specId === 'shadow') hasShadow = true;
  }

  let score = 0;
  const gainedLabels: string[] = [];

  if (hasShaman && meleeOrTank > 0) {
    score += meleeOrTank * (hasEnhOrRestoShaman ? 3 : 2.5);
    gainedLabels.push('Windfury Totem');
  }
  if (hasShaman && casterOrHealer > 0) {
    score += casterOrHealer * 1.5;
    gainedLabels.push('Mana Totem');
  }
  if (hasWarrior && physDpsOrTank > 0) {
    score += physDpsOrTank * 2;
    gainedLabels.push('Battle Shout');
  }
  if (hasPaladin && party.length > 1) {
    score += tanks * 2 + meleeOrTank * 1 + healers * 1;
    gainedLabels.push('Paladin Aura');
  }
  if (hasWarlock && (tanks > 0 || healers > 0)) {
    score += tanks * 2 + healers * 1;
    gainedLabels.push('Blood Pact');
  }
  if ((hasFeral || hasMoonkin) && (physDpsOrTank + casterOrHealer) > 1) {
    score += physDpsOrTank * 1.5 + casterOrHealer * 1.5;
    gainedLabels.push('LotP / Moonkin Aura');
  }
  if (hasShadow && (casterOrHealer > 1 || tanks > 0)) {
    score += casterOrHealer * 1.8 + tanks * 1;
    gainedLabels.push('Vampiric Embrace');
  }

  return { score, gainedLabels };
}

export function computePartySwapHints(
  raid: RaidGroup,
  raiderMap: Map<string, Raider>,
  raidSize: RaidSize,
): PartySwapHint[] {
  const partyCount = Math.ceil(raid.slots.length / 5);
  if (partyCount < 2) return [];

  const parties: Array<Array<{ slotIdx: number; raider: Raider }>> = [];
  for (let p = 0; p < partyCount; p++) {
    const items: Array<{ slotIdx: number; raider: Raider }> = [];
    for (let offset = 0; offset < 5; offset++) {
      const slotIdx = p * 5 + offset;
      const id = raid.slots[slotIdx];
      if (!id) continue;
      const raider = raiderMap.get(id);
      if (raider) items.push({ slotIdx, raider });
    }
    parties.push(items);
  }

  const baseScores = parties.map((p) =>
    scorePartySynergy(
      p.map((x) => x.raider),
      raidSize,
    ),
  );

  const candidates: PartySwapHint[] = [];

  for (let pA = 0; pA < partyCount; pA++) {
    for (let pB = pA + 1; pB < partyCount; pB++) {
      for (const itemA of parties[pA]) {
        for (const itemB of parties[pB]) {
          // Never suggest swapping identical class + effective spec
          if (
            itemA.raider.classId === itemB.raider.classId &&
            getEffectiveSpecId(itemA.raider, raidSize) ===
              getEffectiveSpecId(itemB.raider, raidSize)
          ) {
            continue;
          }

          const nextPartyA = parties[pA].map((x) =>
            x.slotIdx === itemA.slotIdx ? itemB.raider : x.raider,
          );
          const nextPartyB = parties[pB].map((x) =>
            x.slotIdx === itemB.slotIdx ? itemA.raider : x.raider,
          );

          const nextScoreA = scorePartySynergy(nextPartyA, raidSize);
          const nextScoreB = scorePartySynergy(nextPartyB, raidSize);
          const delta =
            nextScoreA.score +
            nextScoreB.score -
            (baseScores[pA].score + baseScores[pB].score);

          if (delta < 2.2) continue;

          const newForA = nextScoreA.gainedLabels.filter(
            (l) => !baseScores[pA].gainedLabels.includes(l),
          );
          const newForB = nextScoreB.gainedLabels.filter(
            (l) => !baseScores[pB].gainedLabels.includes(l),
          );

          const reasonParts: string[] = [];
          if (newForA.length > 0) {
            reasonParts.push(`P${pA + 1} gains ${newForA.slice(0, 2).join(' & ')}`);
          }
          if (newForB.length > 0) {
            reasonParts.push(`P${pB + 1} gains ${newForB.slice(0, 2).join(' & ')}`);
          }
          if (reasonParts.length === 0) {
            reasonParts.push(`Improves melee/caster party alignment (+${delta.toFixed(1)})`);
          }

          candidates.push({
            id: `${itemA.slotIdx}_${itemB.slotIdx}`,
            partyAIndex: pA,
            slotAIndex: itemA.slotIdx,
            raiderAId: itemA.raider.id,
            partyBIndex: pB,
            slotBIndex: itemB.slotIdx,
            raiderBId: itemB.raider.id,
            reason: reasonParts.join(' · '),
            impactScore: delta,
          });
        }
      }
    }
  }

  candidates.sort((a, b) => b.impactScore - a.impactScore);

  const selected: PartySwapHint[] = [];
  const usedSlots = new Set<number>();
  for (const c of candidates) {
    if (usedSlots.has(c.slotAIndex) || usedSlots.has(c.slotBIndex)) continue;
    selected.push(c);
    usedSlots.add(c.slotAIndex);
    usedSlots.add(c.slotBIndex);
    if (selected.length >= 2) break;
  }

  return selected;
}

export function syncBenchIds(
  benchIds: string[] | undefined,
  validRaiderIds: Set<string>,
  draftedIds: Set<string>,
): string[] {
  if (!Array.isArray(benchIds)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const id of benchIds) {
    if (
      typeof id === 'string' &&
      validRaiderIds.has(id) &&
      !draftedIds.has(id) &&
      !seen.has(id)
    ) {
      seen.add(id);
      result.push(id);
    }
  }
  return result;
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

    const onyAttuned =
      remainder.includes('ony') ||
      remainder.includes('attuned') ||
      remainder.includes('drakefire');

    parsed.push({
      name,
      classId: matchedClass,
      specId: matchedSpec,
      ...(onyAttuned ? { onyAttuned: true } : {}),
    });
  }

  return { parsed, errors };
}

/**
 * Distributes non-benched raiders evenly across raid splits while balancing roles and spreading buff classes.
 */
const SIGNUP_PRIORITY: Record<RaidHelperSignupStatus, number> = {
  confirmed: 0,
  late: 1,
  tentative: 2,
  bench: 99,
  absent: 99,
};

export interface AutoBalanceOptions {
  /** Optional map of raider.id -> WCL Best Perf. Avg (0-100) for balancing within each role. */
  parseAvgByRaiderId?: Map<string, number>;
  /** Balance by missing WOW_FOREVER_BUFFS coverage (default: true). */
  balanceByBuffs?: boolean;
  /** Balance by WCL Best Perf. Avg within each role when parseAvgByRaiderId is provided (default: true). */
  balanceByParses?: boolean;
}

function medianValue(nums: number[]): number | null {
  if (nums.length === 0) return null;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

function computeBuffCoverageScore(
  members: Raider[],
  raidSize: RaidSize,
): number {
  let score = 0;
  for (const buff of WOW_FOREVER_BUFFS) {
    const required = buff.recommendedCount ?? 1;
    let count = 0;
    for (const m of members) {
      if (doesRaiderProvideBuff(m, buff, raidSize)) count += 1;
    }
    if (count >= required) score += 1;
    else if (count > 0) score += 0.5;
  }
  return score;
}

function computeBuffGain(
  existingMembers: Raider[],
  candidate: Raider,
  raidSize: RaidSize,
): number {
  let gain = 0;
  for (const buff of WOW_FOREVER_BUFFS) {
    if (!doesRaiderProvideBuff(candidate, buff, raidSize)) continue;
    const required = buff.recommendedCount ?? 1;
    let current = 0;
    for (const m of existingMembers) {
      if (doesRaiderProvideBuff(m, buff, raidSize)) current += 1;
    }
    if (current < required) {
      gain += current === 0 ? 1 : 0.5;
    }
  }
  return gain;
}

export function autoBalanceDraft(
  raiders: Raider[],
  groups: RaidGroup[],
  raidSize: RaidSize,
  benchIds: string[] = [],
  signupStatusByRaiderId?: Map<string, RaidHelperSignupStatus>,
  options?: AutoBalanceOptions,
): RaidGroup[] {
  const fresh: RaidGroup[] = groups.map((g) => ({
    ...g,
    slots: Array<string | null>(raidSize).fill(null),
  }));
  if (fresh.length === 0 || raiders.length === 0) return fresh;

  const balanceByBuffs = options?.balanceByBuffs !== false;
  const parseMap = options?.parseAvgByRaiderId;
  const balanceByParses =
    options?.balanceByParses !== false && Boolean(parseMap && parseMap.size > 0);

  const hasSignups = Boolean(signupStatusByRaiderId && signupStatusByRaiderId.size > 0);
  const benchSet = new Set(benchIds);
  const raiderLookup = new Map(raiders.map((r) => [r.id, r]));

  const nonBenched = raiders.filter((r) => {
    if (benchSet.has(r.id) || r.isNonRaider) return false;
    if (hasSignups) {
      const status = signupStatusByRaiderId!.get(r.id);
      if (status !== 'confirmed' && status !== 'late' && status !== 'tentative') {
        return false;
      }
    }
    return true;
  });

  // Avoid drafting both a Main and its Alt in the same raid night split:
  // prefer higher signup tier first, then Mains before Alts
  const seenRoots = new Set<string>();
  const orderedCandidates = [...nonBenched].sort((a, b) => {
    if (hasSignups) {
      const pa = SIGNUP_PRIORITY[signupStatusByRaiderId!.get(a.id) ?? 'absent'];
      const pb = SIGNUP_PRIORITY[signupStatusByRaiderId!.get(b.id) ?? 'absent'];
      if (pa !== pb) return pa - pb;
    }
    return (a.mainId ? 1 : 0) - (b.mainId ? 1 : 0);
  });
  const eligible: Raider[] = [];
  for (const r of orderedCandidates) {
    const rootId = getCharacterRootId(r.id, raiderLookup);
    if (seenRoots.has(rootId)) continue;
    seenRoots.add(rootId);
    eligible.push(r);
  }
  if (eligible.length === 0) return fresh;

  // Build apples-to-apples fallback parse score per role (so missing/low-kill
  // raiders default to their role median instead of 0).
  const roleOrder: RaidRole[] = ['tank', 'healer', 'melee', 'ranged'];
  const effectiveScoreById = new Map<string, number>();
  if (balanceByParses && parseMap) {
    const globalScores: number[] = [];
    for (const r of eligible) {
      const v = parseMap.get(r.id);
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
        globalScores.push(v);
      }
    }
    const globalMedian = medianValue(globalScores) ?? 50;
    for (const role of roleOrder) {
      const roleScores: number[] = [];
      for (const r of eligible) {
        if (getRaiderRole(r, raidSize) !== role) continue;
        const v = parseMap.get(r.id);
        if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
          roleScores.push(v);
        }
      }
      const fallback = roleScores.length >= 2 ? (medianValue(roleScores) ?? globalMedian) : globalMedian;
      for (const r of eligible) {
        if (getRaiderRole(r, raidSize) !== role) continue;
        const v = parseMap.get(r.id);
        effectiveScoreById.set(
          r.id,
          typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : fallback,
        );
      }
    }
  }

  const getScore = (id: string): number => effectiveScoreById.get(id) ?? 50;
  const getTier = (id: string): number =>
    hasSignups ? SIGNUP_PRIORITY[signupStatusByRaiderId!.get(id) ?? 'absent'] : 0;

  const orderedPool: Raider[] = [];
  const tiers: Array<number | null> = hasSignups ? [0, 1, 2] : [null];
  for (const tier of tiers) {
    const tierMembers =
      tier === null
        ? eligible
        : eligible.filter(
            (r) => SIGNUP_PRIORITY[signupStatusByRaiderId!.get(r.id) ?? 'absent'] === tier,
          );
    for (const role of roleOrder) {
      const groupOfRole = tierMembers
        .filter((r) => getRaiderRole(r, raidSize) === role)
        .sort((a, b) => {
          if (balanceByParses) {
            const diff = getScore(b.id) - getScore(a.id);
            if (Math.abs(diff) > 0.05) return diff;
          }
          return a.classId.localeCompare(b.classId) || a.name.localeCompare(b.name);
        });
      orderedPool.push(...groupOfRole);
    }
  }

  // Pass 1: Greedy placement prioritizing:
  //   1) Even total count & role balance across splits
  //   2) Most missing WOW_FOREVER_BUFFS gained (when balanceByBuffs is on)
  //   3) Lowest current role Best Perf. Avg sum (when balanceByParses is on)
  //   4) Fewest same-class members already in that split
  const groupMembers = (raidIdx: number): Raider[] =>
    fresh[raidIdx].slots
      .filter((id): id is string => id !== null)
      .map((id) => raiderLookup.get(id))
      .filter((r): r is Raider => Boolean(r));

  const tryPlaceInRaid = (raidIndex: number, raiderId: string): boolean => {
    const target = fresh[raidIndex];
    const emptyIdx = target.slots.findIndex((s) => s === null);
    if (emptyIdx === -1) return false;
    target.slots[emptyIdx] = raiderId;
    return true;
  };

  for (const raider of orderedPool) {
    const role = getRaiderRole(raider, raidSize);
    const candidates = fresh
      .map((g, idx) => {
        const members = groupMembers(idx);
        const roleMembers = members.filter((m) => getRaiderRole(m, raidSize) === role);
        const roleParseSum = balanceByParses
          ? roleMembers.reduce((acc, m) => acc + getScore(m.id), 0)
          : 0;
        const buffGain = balanceByBuffs ? computeBuffGain(members, raider, raidSize) : 0;
        const sameClassCount = members.filter((m) => m.classId === raider.classId).length;
        return {
          idx,
          totalCount: members.length,
          roleCount: roleMembers.length,
          buffGain,
          roleParseSum,
          sameClassCount,
          hasOpen: g.slots.some((s) => s === null),
        };
      })
      .filter((c) => c.hasOpen)
      .sort((a, b) => {
        // Keep role counts even (and avoid stacking one raid far ahead in total count)
        if (a.roleCount !== b.roleCount) return a.roleCount - b.roleCount;
        if (a.totalCount !== b.totalCount) return a.totalCount - b.totalCount;
        if (balanceByBuffs && b.buffGain !== a.buffGain) return b.buffGain - a.buffGain;
        if (balanceByParses && Math.abs(a.roleParseSum - b.roleParseSum) > 0.05) {
          return a.roleParseSum - b.roleParseSum;
        }
        if (a.sameClassCount !== b.sameClassCount) return a.sameClassCount - b.sameClassCount;
        return a.idx - b.idx;
      });

    if (candidates.length > 0) {
      tryPlaceInRaid(candidates[0].idx, raider.id);
    }
  }

  // Pass 2: Deterministic same-role swap polish to tighten Best Perf. Avg balance
  // across splits without losing total raid buff coverage.
  if (fresh.length >= 2 && balanceByParses) {
    const getRoleSum = (raidIdx: number, role: RaidRole): number =>
      groupMembers(raidIdx)
        .filter((m) => getRaiderRole(m, raidSize) === role)
        .reduce((acc, m) => acc + getScore(m.id), 0);

    for (let pass = 0; pass < 20; pass++) {
      let improved = false;
      for (let i = 0; i < fresh.length; i++) {
        for (let j = i + 1; j < fresh.length; j++) {
          for (const role of roleOrder) {
            const membersI = groupMembers(i);
            const membersJ = groupMembers(j);
            const sumI = getRoleSum(i, role);
            const sumJ = getRoleSum(j, role);
            const currentGap = Math.abs(sumI - sumJ);
            if (currentGap <= 1.0) continue;

            const buffBefore = balanceByBuffs
              ? computeBuffCoverageScore(membersI, raidSize) +
                computeBuffCoverageScore(membersJ, raidSize)
              : 0;

            let bestSwap: { slotI: number; slotJ: number; newGap: number } | null = null;
            for (let si = 0; si < fresh[i].slots.length; si++) {
              const idA = fresh[i].slots[si];
              if (!idA) continue;
              const rA = raiderLookup.get(idA);
              if (!rA || getRaiderRole(rA, raidSize) !== role) continue;

              for (let sj = 0; sj < fresh[j].slots.length; sj++) {
                const idB = fresh[j].slots[sj];
                if (!idB) continue;
                const rB = raiderLookup.get(idB);
                if (!rB || getRaiderRole(rB, raidSize) !== role) continue;
                if (getTier(idA) !== getTier(idB)) continue;

                const sA = getScore(idA);
                const sB = getScore(idB);
                const newGap = Math.abs((sumI - sA + sB) - (sumJ - sB + sA));
                if (newGap >= currentGap - 1.0) continue;

                if (balanceByBuffs) {
                  const nextI = membersI.map((m) => (m.id === idA ? rB : m));
                  const nextJ = membersJ.map((m) => (m.id === idB ? rA : m));
                  const buffAfter =
                    computeBuffCoverageScore(nextI, raidSize) +
                    computeBuffCoverageScore(nextJ, raidSize);
                  if (buffAfter < buffBefore) continue;
                }

                if (!bestSwap || newGap < bestSwap.newGap) {
                  bestSwap = { slotI: si, slotJ: sj, newGap };
                }
              }
            }

            if (bestSwap) {
              const tmp = fresh[i].slots[bestSwap.slotI];
              fresh[i].slots[bestSwap.slotI] = fresh[j].slots[bestSwap.slotJ];
              fresh[j].slots[bestSwap.slotJ] = tmp;
              improved = true;
            }
          }
        }
      }
      if (!improved) break;
    }
  }

  // Within each raid, sort slots nicely: tanks & healers in Party 1 where helpful, or clean role order
  const roleWeight: Record<RaidRole, number> = { tank: 0, healer: 1, melee: 2, ranged: 3 };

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

const ROLE_SHORT_EMOJI: Record<RaidRole, string> = {
  tank: '🛡️',
  healer: '💚',
  melee: '⚔️',
  ranged: '🏹',
};

interface DiscordEmbedField {
  name: string;
  value: string;
  inline: boolean;
}

export function buildRaidDiscordEmbed(
  raid: RaidGroup,
  raiderMap: Map<string, Raider>,
  raidSize: RaidSize,
  options?: {
    guildName?: string;
    nightTitle?: string;
    officerName?: string;
    benchIds?: string[];
    softresUrl?: string;
    softresLocked?: boolean;
    cutoffNote?: string;
  },
): Record<string, unknown> {
  const guildLabel = options?.guildName?.trim() || '<Smilers>';
  const metrics = evaluateRaidGroup(raid, raiderMap, raidSize);
  const title = options?.nightTitle
    ? `${guildLabel} — ${options.nightTitle} (${raid.name})`
    : `${guildLabel} — ${raid.name}`;

  const partyCount = Math.ceil(raid.slots.length / 5);
  const fields: DiscordEmbedField[] = [];

  for (let p = 0; p < partyCount; p++) {
    const pInfo = metrics.partyBuffs[p];
    const tags: string[] = [];
    if (pInfo?.hasPaladinAura) tags.push('Aura');
    if (pInfo?.hasBloodPact) tags.push('Imp');
    if (pInfo?.hasManaOrTremor) tags.push('Totem');
    if (pInfo?.hasShadowBattery) tags.push('VE');

    const slotLines: string[] = [];
    for (let offset = 0; offset < 5; offset++) {
      const slotIdx = p * 5 + offset;
      const id = raid.slots[slotIdx];
      const raider = id ? raiderMap.get(id) : undefined;
      if (raider) {
        const role = getRaiderRole(raider, raidSize);
        const spec = getEffectiveSpecDef(raider, raidSize);
        const flexTag = isFlexActive(raider, raidSize) ? ' • FLEX' : '';
        slotLines.push(
          `\`${offset + 1}\` ${ROLE_SHORT_EMOJI[role]} **${raider.name}** *(${spec.shortLabel}${flexTag})*`,
        );
      } else {
        slotLines.push(`\`${offset + 1}\` *— Open —*`);
      }
    }

    fields.push({
      name: `Party ${p + 1}${tags.length > 0 ? ` · ${tags.join(' · ')}` : ''}`,
      value: slotLines.join('\n'),
      inline: true,
    });

    // For 20-Man (4 parties), add a crisp row break after Party 2 so Discord renders a symmetrical 2x2 grid
    if (partyCount === 4 && p === 1) {
      fields.push({ name: '\u200b', value: '\u200b', inline: false });
    }
  }

  const benchIds = options?.benchIds ?? [];
  const benchNames = benchIds
    .map((id) => raiderMap.get(id))
    .filter((r): r is Raider => Boolean(r))
    .map((r) => `**${r.name}** *(${getEffectiveSpecDef(r, raidSize).shortLabel})*`);

  if (benchNames.length > 0) {
    fields.push({
      name: `🪑 Bench (${benchNames.length})`,
      value: benchNames.join('  ·  '),
      inline: false,
    });
  }

  if (options?.softresUrl) {
    fields.push({
      name: options.softresLocked ? '🎲 Soft-Reserves (Locked)' : '🎲 Soft-Reserves',
      value: `[Reserve Loot on Softres.it](${options.softresUrl})${options.cutoffNote ? ` · ${options.cutoffNote}` : ''}`,
      inline: false,
    });
  }

  const missingCore = metrics.buffs
    .filter(
      (b) =>
        !b.covered &&
        (b.buff.category === 'raid_aura' || b.buff.category === 'core_stat'),
    )
    .map((b) => b.buff.shortName);

  const buffStatus =
    missingCore.length > 0
      ? `⚠️ Missing: ${missingCore.join(', ')}`
      : '✅ All raid & core buffs covered';

  const isFull = metrics.filledCount === metrics.capacity;
  const color = isFull && missingCore.length === 0 ? 0x23a559 : 0x5865f2;

  return {
    title,
    color,
    description: `🛡️ **Tanks:** ${metrics.roles.tank}  ·  💚 **Heals:** ${metrics.roles.healer}  ·  ⚔️ **Melee:** ${metrics.roles.melee}  ·  🏹 **Ranged:** ${metrics.roles.ranged}  ·  👥 **${metrics.filledCount}/${metrics.capacity}**`,
    fields,
    footer: {
      text: `${buffStatus}${options?.officerName ? ` · Posted by ${options.officerName}` : ''}`,
    },
    timestamp: new Date().toISOString(),
  };
}

function estimateEmbedCharCount(embed: {
  title?: string;
  description?: string;
  fields?: DiscordEmbedField[];
  footer?: { text?: string };
}): number {
  let count = (embed.title?.length ?? 0) + (embed.description?.length ?? 0) + (embed.footer?.text?.length ?? 0);
  for (const field of embed.fields ?? []) {
    count += field.name.length + field.value.length;
  }
  return count;
}

export function buildDiscordWebhookPayloads(
  presetName: string,
  raidGroups: RaidGroup[],
  raiderMap: Map<string, Raider>,
  raidSize: RaidSize,
  benchIds: string[] = [],
  officerName?: string,
  softresOptions?: {
    guildName?: string;
    softresUrl?: string;
    raidUrls?: Record<string, string>;
    locked?: boolean;
    cutoffNote?: string;
  },
): Record<string, unknown>[] {
  const guildLabel = softresOptions?.guildName?.trim() || '<Smilers>';
  const nonEmptyRaids = raidGroups.filter((g) => g.slots.some(Boolean));
  const targetRaids = nonEmptyRaids.length > 0 ? nonEmptyRaids : raidGroups.slice(0, 1);

  const embeds = targetRaids.map((raid, idx) =>
    buildRaidDiscordEmbed(raid, raiderMap, raidSize, {
      guildName: guildLabel,
      nightTitle: presetName,
      officerName,
      benchIds: idx === targetRaids.length - 1 ? benchIds : [],
      softresUrl:
        softresOptions?.raidUrls?.[raid.id] || softresOptions?.softresUrl,
      softresLocked: softresOptions?.locked,
      cutoffNote: softresOptions?.cutoffNote,
    }),
  );

  // Batch embeds to respect Discord's 6,000 total embed character limit & 10 embed max per message
  const payloads: Record<string, unknown>[] = [];
  let currentBatch: Record<string, unknown>[] = [];
  let currentChars = 0;

  for (const embed of embeds) {
    const chars = estimateEmbedCharCount(
      embed as {
        title?: string;
        description?: string;
        fields?: DiscordEmbedField[];
        footer?: { text?: string };
      },
    );
    if (
      currentBatch.length > 0 &&
      (currentBatch.length >= 8 || currentChars + chars > 5500)
    ) {
      payloads.push({
        username: `${guildLabel} Raid Planner`,
        embeds: currentBatch,
      });
      currentBatch = [];
      currentChars = 0;
    }
    currentBatch.push(embed);
    currentChars += chars;
  }

  if (currentBatch.length > 0) {
    payloads.push({
      username: `${guildLabel} Raid Planner`,
      embeds: currentBatch,
    });
  }

  return payloads;
}

export function buildSingleRaidWebhookPayload(
  raid: RaidGroup,
  raiderMap: Map<string, Raider>,
  raidSize: RaidSize,
  officerName?: string,
  nightTitle?: string,
  softresOptions?: {
    guildName?: string;
    softresUrl?: string;
    locked?: boolean;
    cutoffNote?: string;
  },
): Record<string, unknown> {
  const guildLabel = softresOptions?.guildName?.trim() || '<Smilers>';
  return {
    username: `${guildLabel} Raid Planner`,
    embeds: [
      buildRaidDiscordEmbed(raid, raiderMap, raidSize, {
        guildName: guildLabel,
        nightTitle,
        officerName,
        softresUrl: softresOptions?.softresUrl,
        softresLocked: softresOptions?.locked,
        cutoffNote: softresOptions?.cutoffNote,
      }),
    ],
  };
}

export function buildMissingSrWebhookPayload(
  presetName: string,
  filterLabel: string,
  missingRaiders: Raider[],
  softresUrl?: string,
  officerName?: string,
  guildName?: string,
): Record<string, unknown> {
  const guildLabel = guildName?.trim() || '<Smilers>';
  const names = missingRaiders.map((r) => `**${r.name}**`).join(', ');
  return {
    username: `${guildLabel} Raid Planner`,
    embeds: [
      {
        title: `🎲 Soft-Res Reminder — ${presetName} (${filterLabel})`,
        color: 0xf59e0b,
        description: [
          `Still waiting on Soft-Reserves from **${missingRaiders.length}** drafted ${missingRaiders.length === 1 ? 'raider' : 'raiders'}:`,
          names,
          softresUrl ? `\n🔗 **[Submit Your Soft-Reserves on Softres.it](${softresUrl})**` : '',
        ]
          .filter(Boolean)
          .join('\n'),
        footer: {
          text: officerName
            ? `Reminder sent by ${officerName} · Import ready for Gargul`
            : 'Import ready for Gargul',
        },
        timestamp: new Date().toISOString(),
      },
    ],
  };
}
