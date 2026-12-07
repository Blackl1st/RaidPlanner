import {
  CLASS_LIST,
  doesRaiderProvideBuff,
  getEffectiveSpecDef,
  getEffectiveSpecId,
  getRaiderRole,
  getRaiderStatus,
  getSpecDef,
  isFlexActive,
  WOW_CLASSES,
  WOW_FOREVER_BUFFS,
} from '../data/wowForever';
import type {
  AttendanceStatus,
  RaidBuffDefinition,
  Raider,
  RaidGroup,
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

    let status: AttendanceStatus = 'confirmed';
    if (remainder.includes('absent') || remainder.includes('out')) {
      status = 'absent';
    } else if (remainder.includes('bench')) {
      status = 'bench';
    } else if (remainder.includes('tentative') || remainder.includes('late')) {
      status = 'tentative';
    }

    const onyAttuned =
      remainder.includes('ony') ||
      remainder.includes('attuned') ||
      remainder.includes('drakefire');

    parsed.push({
      name,
      classId: matchedClass,
      specId: matchedSpec,
      status,
      ...(onyAttuned ? { onyAttuned: true } : {}),
    });
  }

  return { parsed, errors };
}

/**
 * Distributes confirmed/tentative raiders evenly across raid splits while balancing roles and spreading buff classes.
 */
export function autoBalanceDraft(
  raiders: Raider[],
  groups: RaidGroup[],
  raidSize: RaidSize,
  attendance?: Record<string, AttendanceStatus>,
): RaidGroup[] {
  const fresh: RaidGroup[] = groups.map((g) => ({
    ...g,
    slots: Array<string | null>(raidSize).fill(null),
  }));
  if (fresh.length === 0 || raiders.length === 0) return fresh;

  const eligible = raiders.filter((r) => {
    const st = getRaiderStatus(r, attendance);
    return st === 'confirmed' || st === 'tentative';
  });
  if (eligible.length === 0) return fresh;

  const roleOrder: RaidRole[] = ['tank', 'healer', 'melee', 'ranged'];
  const orderedPool: Raider[] = [];
  for (const role of roleOrder) {
    const groupOfRole = eligible
      .filter((r) => getRaiderRole(r, raidSize) === role)
      .sort((a, b) => {
        const stDiff =
          (getRaiderStatus(a, attendance) === 'confirmed' ? 0 : 1) -
          (getRaiderStatus(b, attendance) === 'confirmed' ? 0 : 1);
        return (
          stDiff ||
          a.classId.localeCompare(b.classId) ||
          a.name.localeCompare(b.name)
        );
      });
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

const CLASS_EMOJI: Record<WowClassId, string> = {
  warrior: '⚔️',
  paladin: '🛡️',
  druid: '🐾',
  rogue: '🗡️',
  hunter: '🏹',
  priest: '✨',
  mage: '🔥',
  shaman: '⚡',
  warlock: '🔮',
};

function formatSlotLine(
  raider: Raider,
  slotIdx: number,
  raidSize: RaidSize,
  attendance?: Record<string, AttendanceStatus>,
): string {
  const spec = getEffectiveSpecDef(raider, raidSize);
  const partyNum = Math.floor(slotIdx / 5) + 1;
  const tags = [
    isFlexActive(raider, raidSize) ? 'FLEX' : null,
    getRaiderStatus(raider, attendance) === 'tentative' ? 'Tentative' : null,
  ]
    .filter(Boolean)
    .join(', ');
  return `\`${slotIdx + 1}\` **${raider.name}** *(${spec.shortLabel} • P${partyNum}${tags ? ` • ${tags}` : ''})*`;
}

export function formatRaidDiscordMarkdown(
  raid: RaidGroup,
  raiderMap: Map<string, Raider>,
  raidSize: RaidSize,
  attendance?: Record<string, AttendanceStatus>,
  nightTitle?: string,
): string {
  const metrics = evaluateRaidGroup(raid, raiderMap, raidSize);
  const title = nightTitle ? `${nightTitle} — ${raid.name}` : raid.name;

  const lines: string[] = [];
  lines.push(`## ${title} (${raidSize}-Man • ${metrics.filledCount}/${metrics.capacity})`);
  lines.push(
    `🛡️ Tanks **${metrics.roles.tank}**  •  💚 Healers **${metrics.roles.healer}**  •  ⚔️ Melee **${metrics.roles.melee}**  •  🏹 Ranged **${metrics.roles.ranged}**`,
  );

  // 1. Tanks section (Raid-Helper style)
  const tankLines: string[] = [];
  raid.slots.forEach((id, slotIdx) => {
    if (!id) return;
    const r = raiderMap.get(id);
    if (!r || getRaiderRole(r, raidSize) !== 'tank') return;
    tankLines.push(formatSlotLine(r, slotIdx, raidSize, attendance));
  });
  if (tankLines.length > 0) {
    lines.push('');
    lines.push(`🛡️ __**Tank**__ (${tankLines.length})`);
    lines.push(...tankLines);
  }

  // 2. Remaining raiders grouped by Class
  for (const cls of CLASS_LIST) {
    const classLines: string[] = [];
    raid.slots.forEach((id, slotIdx) => {
      if (!id) return;
      const r = raiderMap.get(id);
      if (!r || r.classId !== cls.id || getRaiderRole(r, raidSize) === 'tank') {
        return;
      }
      classLines.push(formatSlotLine(r, slotIdx, raidSize, attendance));
    });
    if (classLines.length > 0) {
      lines.push('');
      lines.push(`${CLASS_EMOJI[cls.id]} __**${cls.name}**__ (${classLines.length})`);
      lines.push(...classLines);
    }
  }

  const missingCore = metrics.buffs
    .filter(
      (b) =>
        !b.covered &&
        (b.buff.category === 'raid_aura' || b.buff.category === 'core_stat'),
    )
    .map((b) => b.buff.shortName);

  lines.push('');
  lines.push(
    missingCore.length > 0
      ? `> ⚠️ Missing Buffs: ${missingCore.join(', ')}`
      : `> ✅ All raid-wide & core buffs covered`,
  );

  return lines.join('\n');
}

export function formatAllRaidsDiscordMarkdown(
  presetName: string,
  raidGroups: RaidGroup[],
  raiderMap: Map<string, Raider>,
  raidSize: RaidSize,
  raiders?: Raider[],
  attendance?: Record<string, AttendanceStatus>,
): string {
  const sections = raidGroups.map((g) =>
    formatRaidDiscordMarkdown(
      g,
      raiderMap,
      raidSize,
      attendance,
      raidGroups.length > 1 ? presetName : undefined,
    ),
  );

  if (raidGroups.length === 1) {
    sections[0] = sections[0].replace(
      `## ${raidGroups[0].name}`,
      `## ${presetName} — ${raidGroups[0].name}`,
    );
  }

  if (raiders && raiders.length > 0) {
    const benchNames = raiders
      .filter((r) => getRaiderStatus(r, attendance) === 'bench')
      .map((r) => `${r.name} *(${getEffectiveSpecDef(r, raidSize).shortLabel})*`);
    if (benchNames.length > 0) {
      sections.push(`🪑 **Bench (${benchNames.length}):** ${benchNames.join(', ')}`);
    }
  }

  return sections.join('\n\n');
}
