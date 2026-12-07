import type {
  AttendanceStatus,
  ClassDefinition,
  RaidBuffDefinition,
  Raider,
  RaidRole,
  RaidSize,
  WowClassId,
} from '../types';

export const WOW_CLASSES: Record<WowClassId, ClassDefinition> = {
  warrior: {
    id: 'warrior',
    name: 'Warrior',
    color: '#C79C6E',
    bgTint: 'rgba(199, 156, 110, 0.14)',
    borderTint: 'rgba(199, 156, 110, 0.45)',
    specs: [
      { id: 'protection', name: 'Protection', role: 'tank', shortLabel: 'Prot' },
      { id: 'fury', name: 'Fury', role: 'melee', shortLabel: 'Fury' },
      { id: 'arms', name: 'Arms', role: 'melee', shortLabel: 'Arms' },
    ],
  },
  paladin: {
    id: 'paladin',
    name: 'Paladin',
    color: '#F58CBA',
    bgTint: 'rgba(245, 140, 186, 0.14)',
    borderTint: 'rgba(245, 140, 186, 0.45)',
    specs: [
      { id: 'holy', name: 'Holy', role: 'healer', shortLabel: 'Holy' },
      { id: 'protection', name: 'Protection', role: 'tank', shortLabel: 'Prot' },
      { id: 'retribution', name: 'Retribution', role: 'melee', shortLabel: 'Ret' },
    ],
  },
  hunter: {
    id: 'hunter',
    name: 'Hunter',
    color: '#ABD473',
    bgTint: 'rgba(171, 212, 115, 0.14)',
    borderTint: 'rgba(171, 212, 115, 0.45)',
    specs: [
      { id: 'marksmanship', name: 'Marksmanship', role: 'ranged', shortLabel: 'MM' },
      { id: 'beast_mastery', name: 'Beast Mastery', role: 'ranged', shortLabel: 'BM' },
      { id: 'survival', name: 'Survival', role: 'ranged', shortLabel: 'Surv' },
    ],
  },
  rogue: {
    id: 'rogue',
    name: 'Rogue',
    color: '#FFF569',
    bgTint: 'rgba(255, 245, 105, 0.12)',
    borderTint: 'rgba(255, 245, 105, 0.42)',
    specs: [
      { id: 'combat', name: 'Combat', role: 'melee', shortLabel: 'Combat' },
      { id: 'assassination', name: 'Assassination', role: 'melee', shortLabel: 'Assn' },
      { id: 'subtlety', name: 'Subtlety', role: 'melee', shortLabel: 'Sub' },
    ],
  },
  priest: {
    id: 'priest',
    name: 'Priest',
    color: '#F1F5F9',
    bgTint: 'rgba(241, 245, 249, 0.12)',
    borderTint: 'rgba(241, 245, 249, 0.4)',
    specs: [
      { id: 'holy', name: 'Holy', role: 'healer', shortLabel: 'Holy' },
      { id: 'discipline', name: 'Discipline', role: 'healer', shortLabel: 'Disc' },
      { id: 'shadow', name: 'Shadow', role: 'ranged', shortLabel: 'Shadow' },
    ],
  },
  shaman: {
    id: 'shaman',
    name: 'Shaman',
    color: '#0084FF',
    bgTint: 'rgba(0, 132, 255, 0.15)',
    borderTint: 'rgba(0, 132, 255, 0.48)',
    specs: [
      { id: 'restoration', name: 'Restoration', role: 'healer', shortLabel: 'Resto' },
      { id: 'enhancement', name: 'Enhancement', role: 'melee', shortLabel: 'Enh' },
      { id: 'elemental', name: 'Elemental', role: 'ranged', shortLabel: 'Ele' },
    ],
  },
  mage: {
    id: 'mage',
    name: 'Mage',
    color: '#3FC7EB',
    bgTint: 'rgba(63, 199, 235, 0.14)',
    borderTint: 'rgba(63, 199, 235, 0.45)',
    specs: [
      { id: 'fire', name: 'Fire', role: 'ranged', shortLabel: 'Fire' },
      { id: 'frost', name: 'Frost', role: 'ranged', shortLabel: 'Frost' },
      { id: 'arcane', name: 'Arcane', role: 'ranged', shortLabel: 'Arcane' },
    ],
  },
  warlock: {
    id: 'warlock',
    name: 'Warlock',
    color: '#9482C9',
    bgTint: 'rgba(148, 130, 201, 0.15)',
    borderTint: 'rgba(148, 130, 201, 0.48)',
    specs: [
      { id: 'affliction', name: 'Affliction', role: 'ranged', shortLabel: 'Affl' },
      { id: 'destruction', name: 'Destruction', role: 'ranged', shortLabel: 'Destro' },
      { id: 'demonology', name: 'Demonology', role: 'ranged', shortLabel: 'Demo' },
    ],
  },
  druid: {
    id: 'druid',
    name: 'Druid',
    color: '#FF7D0A',
    bgTint: 'rgba(255, 125, 10, 0.14)',
    borderTint: 'rgba(255, 125, 10, 0.45)',
    specs: [
      { id: 'restoration', name: 'Restoration', role: 'healer', shortLabel: 'Resto' },
      { id: 'feral_tank', name: 'Feral (Tank)', role: 'tank', shortLabel: 'Bear' },
      { id: 'feral_dps', name: 'Feral (DPS)', role: 'melee', shortLabel: 'Cat' },
      { id: 'balance', name: 'Balance', role: 'ranged', shortLabel: 'Boomy' },
    ],
  },
};

export const CLASS_LIST: ClassDefinition[] = Object.values(WOW_CLASSES);

export const ROLE_META: Record<
  RaidRole,
  { label: string; short: string; colorClass: string; badgeBg: string }
> = {
  tank: {
    label: 'Tank',
    short: 'T',
    colorClass: 'text-sky-300',
    badgeBg: 'bg-sky-500/15 border-sky-400/35 text-sky-300',
  },
  healer: {
    label: 'Healer',
    short: 'H',
    colorClass: 'text-emerald-300',
    badgeBg: 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300',
  },
  melee: {
    label: 'Melee DPS',
    short: 'M',
    colorClass: 'text-amber-300',
    badgeBg: 'bg-amber-500/15 border-amber-400/35 text-amber-300',
  },
  ranged: {
    label: 'Ranged DPS',
    short: 'R',
    colorClass: 'text-violet-300',
    badgeBg: 'bg-violet-500/15 border-violet-400/35 text-violet-300',
  },
};

export const ATTENDANCE_META: Record<
  AttendanceStatus,
  { label: string; short: string; badgeClass: string }
> = {
  confirmed: {
    label: 'Confirmed',
    short: 'In',
    badgeClass: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  },
  tentative: {
    label: 'Tentative',
    short: 'Tent',
    badgeClass: 'border-amber-500/40 bg-amber-500/15 text-amber-200',
  },
  bench: {
    label: 'Bench',
    short: 'Bench',
    badgeClass: 'border-sky-500/40 bg-sky-500/15 text-sky-300',
  },
  absent: {
    label: 'Absent',
    short: 'Out',
    badgeClass: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
  },
};

export const ATTENDANCE_LIST: AttendanceStatus[] = [
  'confirmed',
  'tentative',
  'bench',
  'absent',
];

export function getRaiderStatus(
  raider: Raider,
  attendance?: Record<string, AttendanceStatus>,
): AttendanceStatus {
  return attendance?.[raider.id] ?? raider.status ?? 'confirmed';
}

export const RAID_SIZE_META: Record<
  RaidSize,
  {
    label: string;
    exampleRaid: string;
    parties: number;
    recommendedRoles: { tank: string; healer: string; dps: string };
  }
> = {
  10: {
    label: '10-Man',
    exampleRaid: 'Barrow Deeps',
    parties: 2,
    recommendedRoles: { tank: '2', healer: '2', dps: '6' },
  },
  20: {
    label: '20-Man',
    exampleRaid: 'Hyjal Summit',
    parties: 4,
    recommendedRoles: { tank: '2', healer: '4-5', dps: '13-14' },
  },
  40: {
    label: '40-Man',
    exampleRaid: "Onyxia's Lair",
    parties: 8,
    recommendedRoles: { tank: '2-4', healer: '8', dps: '28-30' },
  },
};

/**
 * Class & spec raid buffs in World of Warcraft: Forever.
 * Reflects Forever's Classic+ shift where Battle Shout, Trueshot Aura,
 * Leader of the Pack, Moonkin Aura, and core Shaman weapon/stat totems
 * apply raid-wide, while Devotion/Resistance Auras, Blood Pact, and
 * Mana Spring / Tremor Totem remain 5-man party-scoped.
 */
export const WOW_FOREVER_BUFFS: RaidBuffDefinition[] = [
  // Raid-Wide Auras & Totems (WoW: Forever)
  {
    id: 'battle_shout',
    name: 'Battle Shout',
    shortName: 'Battle Shout',
    category: 'raid_aura',
    scope: 'raid',
    effect: 'Raid-wide Attack Power',
    description: 'Boosts melee & physical Attack Power across the entire raid in WoW: Forever.',
    providers: [{ classId: 'warrior' }],
    providerHint: 'Any Warrior',
  },
  {
    id: 'trueshot_aura',
    name: 'Trueshot Aura',
    shortName: 'Trueshot Aura',
    category: 'raid_aura',
    scope: 'raid',
    effect: 'Raid-wide Ranged/Physical AP',
    description: 'Provides raid-wide Attack Power aura from Marksmanship Hunters.',
    providers: [{ classId: 'hunter', specIds: ['marksmanship'] }],
    providerHint: 'Marksmanship Hunter',
  },
  {
    id: 'leader_of_the_pack',
    name: 'Leader of the Pack',
    shortName: 'LotP (Crit)',
    category: 'raid_aura',
    scope: 'raid',
    effect: 'Raid-wide Physical Crit',
    description: 'Grants melee & ranged physical critical strike chance to the entire raid.',
    providers: [{ classId: 'druid', specIds: ['feral_tank', 'feral_dps'] }],
    providerHint: 'Feral Druid (Tank or DPS)',
  },
  {
    id: 'moonkin_aura',
    name: 'Moonkin Aura',
    shortName: 'Moonkin Crit',
    category: 'raid_aura',
    scope: 'raid',
    effect: 'Raid-wide Spell Crit',
    description: 'Grants spell critical strike chance to all casters across the raid.',
    providers: [{ classId: 'druid', specIds: ['balance'] }],
    providerHint: 'Balance Druid',
  },
  {
    id: 'windfury_totem',
    name: 'Windfury Totem',
    shortName: 'Windfury',
    category: 'raid_aura',
    scope: 'raid',
    effect: 'Raid-wide Extra Melee Swings',
    description: 'Applies raid-wide Windfury weapon procs to all eligible melee in WoW: Forever.',
    providers: [{ classId: 'shaman' }],
    providerHint: 'Any Shaman',
  },
  {
    id: 'stat_totems',
    name: 'Strength of Earth & Grace of Air',
    shortName: 'Str / Agi Totems',
    category: 'raid_aura',
    scope: 'raid',
    effect: 'Raid-wide Strength & Agility',
    description: 'Shaman Earth & Air stat totems scale raid-wide in WoW: Forever.',
    providers: [{ classId: 'shaman' }],
    providerHint: 'Any Shaman',
  },

  // Core Raid Stat Buffs & Blessings
  {
    id: 'fortitude',
    name: 'Power Word: Fortitude',
    shortName: 'Fortitude',
    category: 'core_stat',
    scope: 'raid',
    effect: '+Stamina',
    description: 'Prayer of Fortitude provides essential raid-wide Stamina.',
    providers: [{ classId: 'priest' }],
    providerHint: 'Any Priest',
  },
  {
    id: 'divine_spirit',
    name: 'Divine Spirit',
    shortName: 'Spirit',
    category: 'core_stat',
    scope: 'raid',
    effect: '+Spirit / Mana Regen',
    description: 'Prayer of Spirit increases Spirit & mana regeneration for healers and casters.',
    providers: [{ classId: 'priest', specIds: ['holy', 'discipline'] }],
    providerHint: 'Holy or Discipline Priest',
  },
  {
    id: 'arcane_brilliance',
    name: 'Arcane Brilliance',
    shortName: 'Arcane Int',
    category: 'core_stat',
    scope: 'raid',
    effect: '+Intellect & Spell Crit',
    description: 'Raid-wide Intellect buff plus Mage portals & conjured food/water.',
    providers: [{ classId: 'mage' }],
    providerHint: 'Any Mage',
  },
  {
    id: 'mark_of_the_wild',
    name: 'Mark of the Wild',
    shortName: 'MotW',
    category: 'core_stat',
    scope: 'raid',
    effect: '+Stats, Armor & Resist',
    description: 'Gift of the Wild boosts all attributes, armor, and resistances.',
    providers: [{ classId: 'druid' }],
    providerHint: 'Any Druid',
  },
  {
    id: 'blessing_kings',
    name: 'Blessing of Kings',
    shortName: 'Kings',
    category: 'core_stat',
    scope: 'raid',
    effect: '+10% All Stats',
    description: 'Paladin Greater Blessing scaling all primary stats across the raid.',
    providers: [{ classId: 'paladin' }],
    providerHint: 'Any Paladin',
  },
  {
    id: 'blessing_might_wisdom',
    name: 'Might / Wisdom / Salvation',
    shortName: '2nd Blessing',
    category: 'core_stat',
    scope: 'raid',
    effect: 'AP / MP5 / Threat Reduction',
    description: 'A 2nd Paladin lets the raid run Might/Wisdom or Salvation alongside Kings.',
    recommendedCount: 2,
    providers: [{ classId: 'paladin' }],
    providerHint: '2+ Paladins recommended',
  },

  // Party-Only Utility (5-Man Group Scoped in WoW: Forever)
  {
    id: 'blood_pact',
    name: 'Blood Pact (Imp)',
    shortName: 'Blood Pact',
    category: 'party_utility',
    scope: 'party',
    effect: '5-Man Party Stamina',
    description: 'Party-scoped Stamina aura from Warlock Imp — place with Tanks.',
    providers: [{ classId: 'warlock' }],
    providerHint: 'Any Warlock (Party-only)',
  },
  {
    id: 'paladin_aura',
    name: 'Devotion / Resistance Aura',
    shortName: 'Paladin Aura',
    category: 'party_utility',
    scope: 'party',
    effect: '5-Man Party Armor / Resist',
    description: 'Party-scoped Paladin aura for Tank armor or elemental resistance.',
    providers: [{ classId: 'paladin' }],
    providerHint: 'Any Paladin (Party-only)',
  },
  {
    id: 'mana_tremor_totem',
    name: 'Mana Spring & Tremor Totem',
    shortName: 'Mana / Tremor',
    category: 'party_utility',
    scope: 'party',
    effect: '5-Man Party Mana & Fear Break',
    description: 'Party-scoped utility totems — ideal in healer or tank groups.',
    providers: [{ classId: 'shaman' }],
    providerHint: 'Any Shaman (Party-only)',
  },
  {
    id: 'vampiric_battery',
    name: 'Shadow Mana / Vampiric',
    shortName: 'Shadow Battery',
    category: 'party_utility',
    scope: 'party',
    effect: 'Healer Mana & Healing Support',
    description: 'Shadow Priest provides sustained mana/healing support to healers.',
    providers: [{ classId: 'priest', specIds: ['shadow'] }],
    providerHint: 'Shadow Priest',
  },

  // Essential Raid Debuffs & Utility
  {
    id: 'sunder_armor',
    name: 'Sunder Armor & Demo Shout',
    shortName: 'Sunder / Demo',
    category: 'debuff',
    scope: 'debuff',
    effect: 'Major Armor & Boss AP Reduction',
    description: 'Essential physical mitigation and armor shred from Warriors.',
    providers: [{ classId: 'warrior' }],
    providerHint: 'Any Warrior',
  },
  {
    id: 'expose_armor',
    name: 'Expose Armor & Interrupts',
    shortName: 'Expose Armor',
    category: 'debuff',
    scope: 'debuff',
    effect: 'Max Armor Reduction & Kick',
    description: 'Rogue armor shred, reliable interrupts, and stealth utility.',
    providers: [{ classId: 'rogue' }],
    providerHint: 'Any Rogue',
  },
  {
    id: 'warlock_curses',
    name: 'Warlock Curses & Healthstones',
    shortName: 'Curses / Stones',
    category: 'debuff',
    scope: 'debuff',
    effect: 'CoE / CoR / Summons / Stones',
    description: 'Spell damage & armor curses plus Healthstones and Ritual of Summoning.',
    providers: [{ classId: 'warlock' }],
    providerHint: 'Any Warlock',
  },
  {
    id: 'faerie_fire',
    name: 'Faerie Fire & Rebirth',
    shortName: 'Faerie / Brez',
    category: 'debuff',
    scope: 'debuff',
    effect: 'Armor Reduction & Battle Res',
    description: 'Faerie Fire armor shred plus in-combat Rebirth resurrection.',
    providers: [{ classId: 'druid' }],
    providerHint: 'Any Druid',
  },
];

export function getSpecDef(classId: WowClassId, specId: string) {
  const cls = WOW_CLASSES[classId];
  return cls.specs.find((s) => s.id === specId) ?? cls.specs[0];
}

export function isFlexActive(raider: Raider, raidSize: RaidSize): boolean {
  return Boolean(
    raider.flexSpecId &&
      raider.flexSpecId !== raider.specId &&
      raider.flexInSizes?.includes(raidSize),
  );
}

export function getEffectiveSpecId(raider: Raider, raidSize?: RaidSize): string {
  if (raidSize && isFlexActive(raider, raidSize)) {
    return raider.flexSpecId!;
  }
  return raider.specId;
}

export function getEffectiveSpecDef(raider: Raider, raidSize?: RaidSize) {
  return getSpecDef(raider.classId, getEffectiveSpecId(raider, raidSize));
}

export function getRaiderRole(raider: Raider, raidSize?: RaidSize): RaidRole {
  return getEffectiveSpecDef(raider, raidSize).role;
}

export function doesRaiderProvideBuff(
  raider: Raider,
  buff: RaidBuffDefinition,
  raidSize?: RaidSize,
): boolean {
  const activeSpecId = getEffectiveSpecId(raider, raidSize);
  return buff.providers.some((p) => {
    if (p.classId !== raider.classId) return false;
    if (!p.specIds || p.specIds.length === 0) return true;
    return p.specIds.includes(activeSpecId);
  });
}

export const SAMPLE_20_ROSTER: Omit<Raider, 'id'>[] = [
  { name: 'Thorgar', classId: 'warrior', specId: 'protection', status: 'confirmed', onyAttuned: true },
  { name: 'Baelen', classId: 'paladin', specId: 'protection', status: 'confirmed', onyAttuned: true },
  {
    name: 'Ursok',
    classId: 'druid',
    specId: 'feral_dps',
    flexSpecId: 'feral_tank',
    flexInSizes: [10],
    status: 'confirmed',
    onyAttuned: true,
  },
  {
    name: 'Kaelith',
    classId: 'warrior',
    specId: 'fury',
    flexSpecId: 'protection',
    flexInSizes: [10],
    status: 'confirmed',
    onyAttuned: true,
  },
  { name: 'Mirabel', classId: 'priest', specId: 'holy', status: 'confirmed', onyAttuned: true },
  { name: 'Talia', classId: 'paladin', specId: 'holy', status: 'confirmed', onyAttuned: true },
  { name: 'Rehgar', classId: 'shaman', specId: 'restoration', status: 'confirmed', onyAttuned: true },
  { name: 'Sylva', classId: 'druid', specId: 'restoration', status: 'confirmed', onyAttuned: true },
  { name: 'Grommash', classId: 'warrior', specId: 'fury', status: 'confirmed', onyAttuned: true },
  { name: 'Vexis', classId: 'rogue', specId: 'combat', status: 'confirmed', onyAttuned: true },
  { name: 'Ashwind', classId: 'shaman', specId: 'enhancement', status: 'confirmed', onyAttuned: true },
  { name: 'Tirion', classId: 'paladin', specId: 'retribution', status: 'confirmed', onyAttuned: true },
  { name: 'Clawfang', classId: 'druid', specId: 'feral_dps', status: 'confirmed', onyAttuned: true },
  { name: 'Nightblade', classId: 'rogue', specId: 'assassination', status: 'confirmed', onyAttuned: false },
  { name: 'Windrunner', classId: 'hunter', specId: 'marksmanship', status: 'confirmed', onyAttuned: true },
  { name: 'Rextor', classId: 'hunter', specId: 'marksmanship', status: 'tentative', onyAttuned: true },
  { name: 'Aeloria', classId: 'mage', specId: 'fire', status: 'confirmed', onyAttuned: true },
  { name: 'Frostweave', classId: 'mage', specId: 'frost', status: 'confirmed', onyAttuned: true },
  { name: 'Malakor', classId: 'warlock', specId: 'affliction', status: 'confirmed', onyAttuned: false },
  { name: 'Nyxara', classId: 'priest', specId: 'shadow', status: 'confirmed', onyAttuned: true },
];
