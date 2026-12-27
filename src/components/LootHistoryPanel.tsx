import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Award,
  Check,
  ExternalLink,
  FileSpreadsheet,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { type ChangeEvent, type FormEvent, useMemo, useRef, useState } from 'react';
import {
  FOREVER_ITEM_BY_ID,
  FOREVER_RAID_LOOT_CATALOG,
  type FlatForeverLootItem,
  normalizeSlotCategory,
} from '../data/foreverLootCatalog';
import { WOW_CLASSES } from '../data/wowForever';
import type {
  BlpBalance,
  LootAward,
  LootCategory,
  NativeSoftReserve,
  Raider,
  SrWeek,
  WowClassId,
} from '../types';

export interface LootHistoryPanelProps {
  awards: LootAward[];
  blpBalances: BlpBalance[];
  raiders: Raider[];
  weeks: SrWeek[];
  activeWeekId: string | null;
  activeWeekReserves: NativeSoftReserve[];
  canEdit: boolean;
  onRecordAwards: (
    awards: Array<{
      week_id?: string | null;
      bnet_character_id?: number | null;
      character_name: string;
      character_slug?: string;
      class_id?: string | null;
      raid_id?: string;
      instance_name?: string;
      boss_name?: string;
      item_id?: number | null;
      item_name: string;
      slot?: string;
      category: LootCategory;
      awarded_at?: string;
      source?: string;
    }>,
  ) => Promise<number>;
  onDeleteAward: (awardId: string) => Promise<void>;
  onSetCharacterBlp: (params: {
    bnetCharacterId: number;
    characterName: string;
    characterSlug: string;
    bonusRoll: number;
    reason?: string;
  }) => Promise<void>;
}

const CATEGORY_META: Record<
  LootCategory,
  {
    label: string;
    shortLabel: string;
    color: string;
    pillClass: string;
    dotClass: string;
  }
> = {
  offspec: {
    label: 'Offspec',
    shortLabel: 'OS',
    color: '#eab308',
    pillClass: 'border-[#eab308]/40 bg-[#eab308]/15 text-[#fde047]',
    dotClass: 'bg-[#eab308]',
  },
  mainspec: {
    label: 'Mainspec',
    shortLabel: 'MS',
    color: '#22c55e',
    pillClass: 'border-[#22c55e]/40 bg-[#22c55e]/15 text-[#86efac]',
    dotClass: 'bg-[#22c55e]',
  },
  soft_reserve: {
    label: 'Soft Reserve',
    shortLabel: 'SR',
    color: '#a855f7',
    pillClass: 'border-[#a855f7]/40 bg-[#a855f7]/15 text-[#d8b4fe]',
    dotClass: 'bg-[#a855f7]',
  },
};

const CATEGORY_ORDER: LootCategory[] = ['offspec', 'mainspec', 'soft_reserve'];

const DEFAULT_INSTANCES = ['Hyjal Summit', 'Barrow Deeps', "Onyxia's Lair"];

const SLOT_SORT_ORDER = [
  'Head',
  'Neck',
  'Shoulder',
  'Back',
  'Chest',
  'Wrist',
  'Hands',
  'Waist',
  'Legs',
  'Feet',
  'Finger',
  'Trinket',
  'Weapon / Off-Hand',
  'Relic',
  'Token',
  'Quest / Misc',
  'Other',
];

type SortKey = 'character' | 'awarded' | 'avg' | 'lastLoot';

interface CharacterSummary {
  slug: string;
  name: string;
  classId: WowClassId | null;
  bnetCharacterId: number | null;
  bonusRoll: number;
  blpReason: string | null;
  counts: Record<LootCategory, number>;
  visibleTotal: number;
  allTimeFilteredTotal: number;
  avgPerWeek: number | null;
  lastLootAt: string | null;
  lastLootMs: number;
  awards: LootAward[];
}

interface ParsedImportRow {
  tempId: string;
  itemId: number | null;
  itemName: string;
  characterName: string;
  characterSlug: string;
  bnetCharacterId: number | null;
  classId: WowClassId | null;
  raidId: string;
  instanceName: string;
  bossName: string;
  slot: string;
  category: LootCategory;
  autoMatchedSr: boolean;
  awardedAt: string;
  source: string;
  note: string;
}

const ALL_CATALOG_ITEMS: FlatForeverLootItem[] = (() => {
  const seen = new Set<string>();
  const out: FlatForeverLootItem[] = [];
  for (const raid of FOREVER_RAID_LOOT_CATALOG) {
    for (const boss of raid.bosses) {
      for (const item of boss.items) {
        const key = `${item.id}:${raid.id}:${boss.name}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({
          ...item,
          raidId: raid.id,
          raidName: raid.name,
          bossName: boss.name,
        });
      }
    }
  }
  return out;
})();

function stripRealmSuffix(rawName: string): string {
  const trimmed = rawName.trim().replace(/^["']|["']$/g, '');
  if (!trimmed) return '';
  const dashIdx = trimmed.indexOf('-');
  if (dashIdx > 0 && !trimmed.includes(' ')) {
    return trimmed.slice(0, dashIdx).trim();
  }
  return trimmed;
}

function toCharacterSlug(name: string): string {
  return stripRealmSuffix(name)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function normalizeItemName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[[\]"']/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function getTodayIsoDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getIsoWeekKey(dateIso: string): string {
  const d = new Date(dateIso);
  if (Number.isNaN(d.getTime())) return 'unknown';
  const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function formatShortDate(iso: string | null): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Never';
  const now = new Date();
  if (d.getFullYear() === now.getFullYear()) {
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: '2-digit',
  });
}

function formatFullDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function parseFlexibleDateToIso(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return new Date().toISOString();

  // Unix epoch seconds or milliseconds
  if (/^\d{10}$/.test(trimmed)) {
    const d = new Date(Number(trimmed) * 1000);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  if (/^\d{13}$/.test(trimmed)) {
    const d = new Date(Number(trimmed));
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }

  // Date-only YYYY-MM-DD -> noon UTC to avoid TZ off-by-one
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const d = new Date(`${trimmed}T12:00:00Z`);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }

  // DD/MM/YYYY or MM/DD/YYYY or YYYY/MM/DD
  const slashMatch = /^(\d{4})[/.](\d{1,2})[/.](\d{1,2})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(
    trimmed,
  );
  if (slashMatch) {
    const [, y, mo, da, h = '12', mi = '00', s = '00'] = slashMatch;
    const d = new Date(
      Date.UTC(Number(y), Number(mo) - 1, Number(da), Number(h), Number(mi), Number(s)),
    );
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }

  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();

  return new Date().toISOString();
}

function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      fields.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

function extractItemId(raw: string | number | null | undefined): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.trunc(raw);
  }
  const str = String(raw ?? '').trim();
  if (!str) return null;
  if (/^\d+$/.test(str)) {
    const n = Number(str);
    return Number.isFinite(n) && n > 0 ? Math.trunc(n) : null;
  }
  const wowLinkMatch = /item:(\d+)/i.exec(str);
  if (wowLinkMatch) {
    return Number(wowLinkMatch[1]);
  }
  const wowheadMatch = /item=(\d+)/i.exec(str);
  if (wowheadMatch) {
    return Number(wowheadMatch[1]);
  }
  return null;
}

function detectCategoryHint(raw: string | undefined | null): LootCategory | null {
  const text = (raw ?? '').toLowerCase().trim();
  if (!text) return null;
  if (
    text === 'offspec' ||
    text === 'os' ||
    /\boff[\s_-]?spec\b/.test(text) ||
    /\bos\b/.test(text) ||
    /\bgreed\b/.test(text)
  ) {
    return 'offspec';
  }
  if (
    text === 'soft_reserve' ||
    text === 'softres' ||
    text === 'sr' ||
    /\bsoft[\s_-]?res(erve)?\b/.test(text) ||
    /\bsr\b/.test(text)
  ) {
    return 'soft_reserve';
  }
  if (
    text === 'mainspec' ||
    text === 'ms' ||
    /\bmain[\s_-]?spec\b/.test(text) ||
    /\bms\b/.test(text) ||
    /\bneed\b/.test(text)
  ) {
    return 'mainspec';
  }
  return null;
}

function findInstanceName(raidId: string | undefined): string {
  if (!raidId) return '';
  return FOREVER_RAID_LOOT_CATALOG.find((r) => r.id === raidId)?.name ?? '';
}

function getRaidIdByInstanceName(instanceName: string): string {
  const norm = instanceName.toLowerCase().trim();
  return FOREVER_RAID_LOOT_CATALOG.find((r) => r.name.toLowerCase() === norm)?.id ?? '';
}

function getClassColor(classId: WowClassId | null): string {
  if (!classId) return '#f2f3f5';
  return WOW_CLASSES[classId]?.color ?? '#f2f3f5';
}

function getSourceLabel(source: string): string {
  if (!source) return 'Manual';
  if (source === 'gargul_csv') return 'Gargul CSV';
  if (source === 'gargul_json') return 'Gargul JSON';
  if (source === 'manual') return 'Manual';
  return source;
}

export function LootHistoryPanel({
  awards,
  blpBalances,
  raiders,
  weeks,
  activeWeekId,
  activeWeekReserves,
  canEdit,
  onRecordAwards,
  onDeleteAward,
  onSetCharacterBlp,
}: LootHistoryPanelProps) {
  // Filter state
  const [slotFilter, setSlotFilter] = useState<string>('all');
  const [instanceFilter, setInstanceFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [enabledCategories, setEnabledCategories] = useState<Record<LootCategory, boolean>>({
    offspec: true,
    mainspec: true,
    soft_reserve: true,
  });

  // Sort state
  const [sortKey, setSortKey] = useState<SortKey>('awarded');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  // Toast / status banner
  const [banner, setBanner] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  // Character Loot History modal
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [modalShowAllLoot, setModalShowAllLoot] = useState<boolean>(false);
  const [blpDraft, setBlpDraft] = useState<string>('0');
  const [blpReasonDraft, setBlpReasonDraft] = useState<string>('');
  const [savingBlp, setSavingBlp] = useState<boolean>(false);
  const [deletingAwardId, setDeletingAwardId] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [modalSuccess, setModalSuccess] = useState<string | null>(null);

  // Log Loot modal
  const [showLogModal, setShowLogModal] = useState<boolean>(false);
  const [logCharName, setLogCharName] = useState<string>('');
  const [logItemSearch, setLogItemSearch] = useState<string>('');
  const [logItemId, setLogItemId] = useState<string>('');
  const [logItemName, setLogItemName] = useState<string>('');
  const [logRaidId, setLogRaidId] = useState<string>('');
  const [logInstanceName, setLogInstanceName] = useState<string>('Hyjal Summit');
  const [logBossName, setLogBossName] = useState<string>('');
  const [logSlot, setLogSlot] = useState<string>('Other');
  const [logCategory, setLogCategory] = useState<LootCategory>('mainspec');
  const [logDate, setLogDate] = useState<string>(() => getTodayIsoDate());
  const [logWeekId, setLogWeekId] = useState<string>(activeWeekId ?? '');
  const [logBusy, setLogBusy] = useState<boolean>(false);
  const [logError, setLogError] = useState<string | null>(null);

  // Import Gargul CSV modal
  const [showImportModal, setShowImportModal] = useState<boolean>(false);
  const [importText, setImportText] = useState<string>('');
  const [importWeekId, setImportWeekId] = useState<string>(activeWeekId ?? '');
  const [importPreview, setImportPreview] = useState<ParsedImportRow[] | null>(null);
  const [importSkippedCount, setImportSkippedCount] = useState<number>(0);
  const [importBusy, setImportBusy] = useState<boolean>(false);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Lookup indices for enriching character metadata
  const characterMetaBySlug = useMemo(() => {
    const map = new Map<
      string,
      { name: string; classId: WowClassId | null; bnetCharacterId: number | null }
    >();

    for (const r of raiders) {
      const slug = toCharacterSlug(r.name);
      if (!slug) continue;
      map.set(slug, {
        name: r.name,
        classId: r.classId,
        bnetCharacterId: null,
      });
    }

    for (const b of blpBalances) {
      const slug = b.characterSlug ? toCharacterSlug(b.characterSlug) : toCharacterSlug(b.characterName);
      if (!slug) continue;
      const existing = map.get(slug);
      map.set(slug, {
        name: existing?.name || b.characterName,
        classId: existing?.classId ?? null,
        bnetCharacterId: b.bnetCharacterId || existing?.bnetCharacterId || null,
      });
    }

    for (const sr of activeWeekReserves) {
      const slug = sr.characterSlug
        ? toCharacterSlug(sr.characterSlug)
        : toCharacterSlug(sr.characterName);
      if (!slug) continue;
      const existing = map.get(slug);
      map.set(slug, {
        name: existing?.name || sr.characterName,
        classId: existing?.classId ?? sr.classId ?? null,
        bnetCharacterId: existing?.bnetCharacterId ?? (sr.bnetCharacterId || null),
      });
    }

    for (const a of awards) {
      const slug = a.characterSlug ? toCharacterSlug(a.characterSlug) : toCharacterSlug(a.characterName);
      if (!slug) continue;
      const existing = map.get(slug);
      map.set(slug, {
        name: existing?.name || a.characterName,
        classId: existing?.classId ?? a.classId ?? null,
        bnetCharacterId: existing?.bnetCharacterId ?? a.bnetCharacterId ?? null,
      });
    }

    return map;
  }, [raiders, blpBalances, activeWeekReserves, awards]);

  const blpBySlug = useMemo(() => {
    const map = new Map<string, BlpBalance>();
    for (const b of blpBalances) {
      const slug = b.characterSlug ? toCharacterSlug(b.characterSlug) : toCharacterSlug(b.characterName);
      if (!slug) continue;
      const prev = map.get(slug);
      if (!prev || b.bonusRoll >= prev.bonusRoll) {
        map.set(slug, b);
      }
    }
    return map;
  }, [blpBalances]);

  // Active week SR lookup sets for auto-tagging imported Gargul CSV rows
  const activeSrLookup = useMemo(() => {
    const byItemId = new Set<string>();
    const byItemName = new Set<string>();
    for (const sr of activeWeekReserves) {
      const slug = sr.characterSlug
        ? toCharacterSlug(sr.characterSlug)
        : toCharacterSlug(sr.characterName);
      if (!slug) continue;
      if (sr.itemId > 0) byItemId.add(`${slug}:${sr.itemId}`);
      if (sr.itemName) byItemName.add(`${slug}:${normalizeItemName(sr.itemName)}`);
    }
    return { byItemId, byItemName };
  }, [activeWeekReserves]);

  // Dropdown options
  const slotOptions = useMemo(() => {
    const set = new Set<string>();
    for (const item of ALL_CATALOG_ITEMS) {
      set.add(normalizeSlotCategory(item.slot));
    }
    for (const a of awards) {
      set.add(normalizeSlotCategory(a.slot));
    }
    return Array.from(set).sort((a, b) => {
      const ia = SLOT_SORT_ORDER.indexOf(a);
      const ib = SLOT_SORT_ORDER.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });
  }, [awards]);

  const instanceOptions = useMemo(() => {
    const set = new Set<string>(DEFAULT_INSTANCES);
    for (const a of awards) {
      const name = a.instanceName?.trim() || findInstanceName(a.raidId);
      if (name) set.add(name);
    }
    return Array.from(set);
  }, [awards]);

  // Awards filtered by Slot + Instance (and optional item/character search)
  const slotInstanceFilteredAwards = useMemo(() => {
    return awards.filter((a) => {
      if (slotFilter !== 'all') {
        if (normalizeSlotCategory(a.slot) !== slotFilter) return false;
      }
      if (instanceFilter !== 'all') {
        const inst = a.instanceName?.trim() || findInstanceName(a.raidId);
        if (inst.toLowerCase() !== instanceFilter.toLowerCase()) return false;
      }
      return true;
    });
  }, [awards, slotFilter, instanceFilter]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  // Distinct week count across currently filtered awards (for Avg/wk)
  const distinctWeekCount = useMemo(() => {
    const set = new Set<string>();
    for (const a of slotInstanceFilteredAwards) {
      if (!enabledCategories[a.category]) continue;
      if (a.weekId) {
        set.add(`week:${a.weekId}`);
      } else {
        set.add(`iso:${getIsoWeekKey(a.awardedAt)}`);
      }
    }
    return set.size;
  }, [slotInstanceFilteredAwards, enabledCategories]);

  // Live category totals (reflecting Slot, Instance, and Search filters)
  const categoryTotals = useMemo(() => {
    const totals: Record<LootCategory, number> = {
      offspec: 0,
      mainspec: 0,
      soft_reserve: 0,
    };
    for (const a of slotInstanceFilteredAwards) {
      if (normalizedQuery) {
        const matchesChar = a.characterName.toLowerCase().includes(normalizedQuery);
        const matchesItem = a.itemName.toLowerCase().includes(normalizedQuery);
        const matchesBoss = a.bossName.toLowerCase().includes(normalizedQuery);
        if (!matchesChar && !matchesItem && !matchesBoss) continue;
      }
      if (totals[a.category] !== undefined) {
        totals[a.category] += 1;
      }
    }
    return totals;
  }, [slotInstanceFilteredAwards, normalizedQuery]);

  // Build merged character rows (raiders U awards U blpBalances)
  const allCharacterSummaries = useMemo(() => {
    const map = new Map<string, CharacterSummary>();

    const ensure = (
      rawSlug: string,
      fallbackName: string,
      classId?: WowClassId | null,
      bnetCharacterId?: number | null,
    ): CharacterSummary => {
      const slug = rawSlug || toCharacterSlug(fallbackName);
      let entry = map.get(slug);
      if (!entry) {
        const meta = characterMetaBySlug.get(slug);
        const blp = blpBySlug.get(slug);
        entry = {
          slug,
          name: meta?.name || fallbackName || slug,
          classId: meta?.classId ?? classId ?? null,
          bnetCharacterId: meta?.bnetCharacterId ?? blp?.bnetCharacterId ?? bnetCharacterId ?? null,
          bonusRoll: blp?.bonusRoll ?? 0,
          blpReason: blp?.lastReason ?? null,
          counts: { offspec: 0, mainspec: 0, soft_reserve: 0 },
          visibleTotal: 0,
          allTimeFilteredTotal: 0,
          avgPerWeek: null,
          lastLootAt: null,
          lastLootMs: 0,
          awards: [],
        };
        map.set(slug, entry);
      } else {
        if (!entry.classId && classId) entry.classId = classId;
        if (!entry.bnetCharacterId && bnetCharacterId) entry.bnetCharacterId = bnetCharacterId;
      }
      return entry;
    };

    for (const r of raiders) {
      const slug = toCharacterSlug(r.name);
      if (!slug) continue;
      ensure(slug, r.name, r.classId, null);
    }

    for (const b of blpBalances) {
      const slug = b.characterSlug ? toCharacterSlug(b.characterSlug) : toCharacterSlug(b.characterName);
      if (!slug) continue;
      ensure(slug, b.characterName, null, b.bnetCharacterId);
    }

    for (const a of awards) {
      const slug = a.characterSlug ? toCharacterSlug(a.characterSlug) : toCharacterSlug(a.characterName);
      if (!slug) continue;
      const entry = ensure(slug, a.characterName, a.classId, a.bnetCharacterId);
      entry.awards.push(a);
    }

    for (const a of slotInstanceFilteredAwards) {
      const slug = a.characterSlug ? toCharacterSlug(a.characterSlug) : toCharacterSlug(a.characterName);
      if (!slug) continue;
      const entry = ensure(slug, a.characterName, a.classId, a.bnetCharacterId);
      entry.counts[a.category] += 1;
      entry.allTimeFilteredTotal += 1;

      if (enabledCategories[a.category]) {
        entry.visibleTotal += 1;
        const ms = new Date(a.awardedAt).getTime();
        if (!Number.isNaN(ms) && ms >= entry.lastLootMs) {
          entry.lastLootMs = ms;
          entry.lastLootAt = a.awardedAt;
        }
      }
    }

    for (const entry of map.values()) {
      entry.awards.sort((a, b) => {
        const ma = new Date(a.awardedAt).getTime();
        const mb = new Date(b.awardedAt).getTime();
        return (Number.isNaN(mb) ? 0 : mb) - (Number.isNaN(ma) ? 0 : ma);
      });
      entry.avgPerWeek =
        entry.visibleTotal > 0 && distinctWeekCount > 0
          ? entry.visibleTotal / distinctWeekCount
          : null;
    }

    return Array.from(map.values());
  }, [
    raiders,
    blpBalances,
    awards,
    slotInstanceFilteredAwards,
    characterMetaBySlug,
    blpBySlug,
    enabledCategories,
    distinctWeekCount,
  ]);

  const displayedRows = useMemo(() => {
    const filtered = normalizedQuery
      ? allCharacterSummaries.filter((row) => {
          if (row.name.toLowerCase().includes(normalizedQuery)) return true;
          return row.awards.some(
            (a) =>
              a.itemName.toLowerCase().includes(normalizedQuery) ||
              a.bossName.toLowerCase().includes(normalizedQuery),
          );
        })
      : allCharacterSummaries;

    const sorted = [...filtered].sort((a, b) => {
      const dir = sortDir === 'asc' ? 1 : -1;
      switch (sortKey) {
        case 'character':
          return a.name.localeCompare(b.name) * dir;
        case 'awarded':
          if (a.visibleTotal !== b.visibleTotal) return (a.visibleTotal - b.visibleTotal) * dir;
          if (a.bonusRoll !== b.bonusRoll) return (b.bonusRoll - a.bonusRoll);
          return a.name.localeCompare(b.name);
        case 'avg': {
          const av = a.avgPerWeek ?? -1;
          const bv = b.avgPerWeek ?? -1;
          if (av !== bv) return (av - bv) * dir;
          return a.name.localeCompare(b.name);
        }
        case 'lastLoot':
          if (a.lastLootMs !== b.lastLootMs) return (a.lastLootMs - b.lastLootMs) * dir;
          return a.name.localeCompare(b.name);
      }
    });
    return sorted;
  }, [allCharacterSummaries, normalizedQuery, sortKey, sortDir]);

  const maxAwarded = useMemo(() => {
    let max = 0;
    for (const r of displayedRows) {
      if (r.visibleTotal > max) max = r.visibleTotal;
    }
    return max;
  }, [displayedRows]);

  const highBlpSummary = useMemo(() => {
    const high = blpBalances.filter((b) => b.bonusRoll >= 10);
    if (high.length === 0) return null;
    const maxBlp = Math.max(...high.map((b) => b.bonusRoll));
    return { count: high.length, maxBlp };
  }, [blpBalances]);

  const allCategoriesEnabled =
    enabledCategories.offspec && enabledCategories.mainspec && enabledCategories.soft_reserve;

  const hasActiveFilters = slotFilter !== 'all' || instanceFilter !== 'all';

  const selectedCharacter = useMemo(() => {
    if (!selectedSlug) return null;
    return allCharacterSummaries.find((r) => r.slug === selectedSlug) ?? null;
  }, [selectedSlug, allCharacterSummaries]);

  const selectedCharacterAwards = useMemo(() => {
    if (!selectedCharacter) return [];
    if (!hasActiveFilters || modalShowAllLoot) return selectedCharacter.awards;
    return selectedCharacter.awards.filter((a) => {
      if (slotFilter !== 'all' && normalizeSlotCategory(a.slot) !== slotFilter) return false;
      if (instanceFilter !== 'all') {
        const inst = a.instanceName?.trim() || findInstanceName(a.raidId);
        if (inst.toLowerCase() !== instanceFilter.toLowerCase()) return false;
      }
      return true;
    });
  }, [selectedCharacter, hasActiveFilters, modalShowAllLoot, slotFilter, instanceFilter]);

  const catalogSuggestions = useMemo(() => {
    const q = logItemSearch.trim().toLowerCase();
    if (!q) return ALL_CATALOG_ITEMS.slice(0, 12);
    return ALL_CATALOG_ITEMS.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        String(item.id).includes(q) ||
        item.bossName.toLowerCase().includes(q) ||
        item.raidName.toLowerCase().includes(q),
    ).slice(0, 18);
  }, [logItemSearch]);

  const rosterNameOptions = useMemo(() => {
    return allCharacterSummaries
      .map((c) => c.name)
      .sort((a, b) => a.localeCompare(b));
  }, [allCharacterSummaries]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'character' ? 'asc' : 'desc');
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return null;
    return sortDir === 'asc' ? (
      <ArrowUp size={12} className="inline-block opacity-80" />
    ) : (
      <ArrowDown size={12} className="inline-block opacity-80" />
    );
  };

  const openCharacterModal = (row: CharacterSummary) => {
    setSelectedSlug(row.slug);
    setModalShowAllLoot(false);
    setBlpDraft(String(row.bonusRoll));
    setBlpReasonDraft('');
    setModalError(null);
    setModalSuccess(null);
  };

  const openLogLootModal = (prefillCharName?: string) => {
    setLogCharName(prefillCharName ?? '');
    setLogItemSearch('');
    setLogItemId('');
    setLogItemName('');
    setLogRaidId('');
    setLogInstanceName(instanceFilter !== 'all' ? instanceFilter : 'Hyjal Summit');
    setLogBossName('');
    setLogSlot('Other');
    setLogCategory('mainspec');
    setLogDate(getTodayIsoDate());
    setLogWeekId(activeWeekId ?? '');
    setLogError(null);
    setShowLogModal(true);
  };

  const openImportModal = () => {
    setImportText('');
    setImportWeekId(activeWeekId ?? '');
    setImportPreview(null);
    setImportSkippedCount(0);
    setImportError(null);
    setShowImportModal(true);
  };

  const handlePickCatalogItem = (item: FlatForeverLootItem) => {
    setLogItemId(String(item.id));
    setLogItemName(item.name);
    setLogRaidId(item.raidId);
    setLogInstanceName(item.raidName);
    setLogBossName(item.bossName);
    setLogSlot(normalizeSlotCategory(item.slot));
    setLogItemSearch('');
  };

  const handleLogLootSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanedName = stripRealmSuffix(logCharName);
    const cleanedItemName = logItemName.trim();
    if (!cleanedName) {
      setLogError('Enter or select a character name.');
      return;
    }
    if (!cleanedItemName) {
      setLogError('Select an item or enter an item name.');
      return;
    }

    const parsedId = logItemId.trim() ? extractItemId(logItemId.trim()) : null;
    const slug = toCharacterSlug(cleanedName);
    const meta = characterMetaBySlug.get(slug);
    const catalogMeta = parsedId ? FOREVER_ITEM_BY_ID.get(parsedId) : undefined;
    const instanceName = logInstanceName.trim() || catalogMeta?.raidName || '';
    const raidId = logRaidId || catalogMeta?.raidId || getRaidIdByInstanceName(instanceName);
    const bossName = logBossName.trim() || catalogMeta?.bossName || '';
    const slot = logSlot.trim() || (catalogMeta ? normalizeSlotCategory(catalogMeta.slot) : 'Other');

    setLogBusy(true);
    setLogError(null);
    try {
      await onRecordAwards([
        {
          week_id: logWeekId || null,
          bnet_character_id: meta?.bnetCharacterId ?? null,
          character_name: meta?.name || cleanedName,
          character_slug: slug,
          class_id: meta?.classId ?? null,
          raid_id: raidId,
          instance_name: instanceName,
          boss_name: bossName,
          item_id: parsedId,
          item_name: cleanedItemName,
          slot,
          category: logCategory,
          awarded_at: parseFlexibleDateToIso(logDate),
          source: 'manual',
        },
      ]);
      setShowLogModal(false);
      setBanner({
        kind: 'success',
        text: `Logged "${cleanedItemName}" to ${meta?.name || cleanedName} (${CATEGORY_META[logCategory].label}).`,
      });
    } catch (err) {
      setLogError(err instanceof Error ? err.message : 'Failed to log loot award.');
    } finally {
      setLogBusy(false);
    }
  };

  const handleSaveBlp = async () => {
    if (!selectedCharacter) return;
    if (!selectedCharacter.bnetCharacterId) {
      setModalError('This character is not linked to Battle.net yet.');
      return;
    }
    const numeric = Number(blpDraft);
    if (!Number.isFinite(numeric) || numeric < 0) {
      setModalError('Bonus roll must be a non-negative number.');
      return;
    }
    setSavingBlp(true);
    setModalError(null);
    setModalSuccess(null);
    try {
      await onSetCharacterBlp({
        bnetCharacterId: selectedCharacter.bnetCharacterId,
        characterName: selectedCharacter.name,
        characterSlug: selectedCharacter.slug,
        bonusRoll: Math.trunc(numeric),
        reason: blpReasonDraft.trim() || 'Manual officer adjustment',
      });
      setBlpReasonDraft('');
      setModalSuccess(`Updated Bonus Roll to +${Math.trunc(numeric)}.`);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to update Bonus Roll.');
    } finally {
      setSavingBlp(false);
    }
  };

  const handleDeleteAwardClick = async (award: LootAward) => {
    if (!window.confirm(`Delete "${award.itemName}" from ${award.characterName}'s history?`)) {
      return;
    }
    setDeletingAwardId(award.id);
    setModalError(null);
    setModalSuccess(null);
    try {
      await onDeleteAward(award.id);
      setModalSuccess(`Removed "${award.itemName}".`);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to delete award.');
    } finally {
      setDeletingAwardId(null);
    }
  };

  const parseImportContent = (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) {
      setImportPreview(null);
      setImportSkippedCount(0);
      setImportError('Paste Gargul Award History CSV or JSON content first.');
      return;
    }

    const resolveCategory = (
      slug: string,
      itemId: number | null,
      itemName: string,
      explicitHint: string | undefined,
      note: string | undefined,
    ): { category: LootCategory; autoMatchedSr: boolean } => {
      const hint = detectCategoryHint(explicitHint) ?? detectCategoryHint(note);
      if (hint) {
        return { category: hint, autoMatchedSr: hint === 'soft_reserve' };
      }
      if (itemId && activeSrLookup.byItemId.has(`${slug}:${itemId}`)) {
        return { category: 'soft_reserve', autoMatchedSr: true };
      }
      if (itemName && activeSrLookup.byItemName.has(`${slug}:${normalizeItemName(itemName)}`)) {
        return { category: 'soft_reserve', autoMatchedSr: true };
      }
      return { category: 'mainspec', autoMatchedSr: false };
    };

    const parsedRows: ParsedImportRow[] = [];
    let skipped = 0;

    // 1. JSON array support
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      try {
        const json = JSON.parse(trimmed) as unknown;
        const arr = Array.isArray(json)
          ? json
          : json && typeof json === 'object' && 'awards' in json && Array.isArray((json as { awards: unknown[] }).awards)
            ? (json as { awards: unknown[] }).awards
            : [json];

        arr.forEach((rawEntry, idx) => {
          if (!rawEntry || typeof rawEntry !== 'object') {
            skipped += 1;
            return;
          }
          const rec = rawEntry as Record<string, unknown>;
          const rawItemId =
            rec.item_id ?? rec.itemID ?? rec.itemId ?? rec.id ?? rec.itemLink ?? rec.link;
          const itemId = extractItemId(rawItemId as string | number | null | undefined);
          const catalog = itemId ? FOREVER_ITEM_BY_ID.get(itemId) : undefined;
          const rawItemName = String(
            rec.item_name ?? rec.itemName ?? rec.item ?? catalog?.name ?? '',
          ).trim();
          const rawWinner = String(
            rec.character_name ?? rec.winner ?? rec.character ?? rec.player ?? rec.to ?? '',
          ).trim();
          const winner = stripRealmSuffix(rawWinner);
          if (!winner || (!rawItemName && !itemId)) {
            skipped += 1;
            return;
          }
          const slug = toCharacterSlug(winner);
          const meta = characterMetaBySlug.get(slug);
          const note = String(rec.note ?? rec.comment ?? rec.reason ?? '').trim();
          const explicitCat = String(rec.category ?? rec.type ?? rec.response ?? '').trim();
          const { category, autoMatchedSr } = resolveCategory(
            slug,
            itemId,
            rawItemName || catalog?.name || '',
            explicitCat,
            note,
          );
          const instanceName = String(
            rec.instance_name ?? rec.instance ?? rec.raid ?? catalog?.raidName ?? '',
          ).trim();
          const raidId =
            String(rec.raid_id ?? rec.raidId ?? catalog?.raidId ?? '').trim() ||
            getRaidIdByInstanceName(instanceName);
          const bossName = String(rec.boss_name ?? rec.boss ?? catalog?.bossName ?? '').trim();
          const rawSlot = String(rec.slot ?? catalog?.slot ?? '').trim();
          const slot = rawSlot ? normalizeSlotCategory(rawSlot) : 'Other';
          const awardedAt = parseFlexibleDateToIso(
            String(rec.awarded_at ?? rec.date ?? rec.timestamp ?? ''),
          );

          parsedRows.push({
            tempId: `json-${idx}-${slug}-${itemId ?? rawItemName}`,
            itemId,
            itemName: rawItemName || catalog?.name || `Item #${itemId}`,
            characterName: meta?.name || winner,
            characterSlug: slug,
            bnetCharacterId: meta?.bnetCharacterId ?? null,
            classId: meta?.classId ?? null,
            raidId,
            instanceName,
            bossName,
            slot,
            category,
            autoMatchedSr,
            awardedAt,
            source: 'gargul_json',
            note,
          });
        });

        setImportPreview(parsedRows);
        setImportSkippedCount(skipped);
        setImportError(
          parsedRows.length === 0 ? 'No valid loot award entries found in JSON.' : null,
        );
        return;
      } catch {
        // Fall through to CSV parser if invalid JSON
      }
    }

    // 2. CSV parsing (default format: itemID,itemName,winner,date,note,... or header-mapped)
    const lines = trimmed
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith('#'));

    if (lines.length === 0) {
      setImportPreview(null);
      setImportSkippedCount(0);
      setImportError('No rows found to parse.');
      return;
    }

    const firstFields = parseCsvLine(lines[0]).map((h) => h.toLowerCase().trim());
    const hasHeader =
      firstFields.some((f) =>
        [
          'itemid',
          'item_id',
          'itemname',
          'item_name',
          'winner',
          'character',
          'player',
          'date',
          'timestamp',
          'awarded_at',
          'note',
          'comment',
        ].includes(f),
      );

    const findCol = (candidates: string[], fallback: number): number => {
      if (!hasHeader) return fallback;
      for (const c of candidates) {
        const idx = firstFields.indexOf(c);
        if (idx !== -1) return idx;
      }
      return -1;
    };

    const colItemId = findCol(['itemid', 'item_id', 'id', 'itemlink'], 0);
    const colItemName = findCol(['itemname', 'item_name', 'item'], 1);
    const colWinner = findCol(['winner', 'character', 'character_name', 'player', 'to'], 2);
    const colDate = findCol(['date', 'timestamp', 'awarded_at', 'time'], 3);
    const colNote = findCol(['note', 'comment', 'reason', 'response'], 4);
    const colCategory = findCol(['category', 'type', 'rolltype'], -1);
    const colBoss = findCol(['boss', 'boss_name'], -1);
    const colInstance = findCol(['instance', 'instance_name', 'raid', 'zone'], -1);
    const colSlot = findCol(['slot', 'equipslot'], -1);

    const startIdx = hasHeader ? 1 : 0;
    for (let i = startIdx; i < lines.length; i += 1) {
      const cols = parseCsvLine(lines[i]);
      if (cols.length < 2) {
        skipped += 1;
        continue;
      }
      const rawItemId = colItemId >= 0 ? cols[colItemId] : '';
      const itemId = extractItemId(rawItemId);
      const catalog = itemId ? FOREVER_ITEM_BY_ID.get(itemId) : undefined;
      const rawItemName = colItemName >= 0 ? (cols[colItemName] ?? '').trim() : '';
      const rawWinner = colWinner >= 0 ? (cols[colWinner] ?? '').trim() : '';
      const winner = stripRealmSuffix(rawWinner);

      if (!winner || (!rawItemName && !itemId)) {
        skipped += 1;
        continue;
      }

      const slug = toCharacterSlug(winner);
      const meta = characterMetaBySlug.get(slug);
      const dateRaw = colDate >= 0 ? cols[colDate] : '';
      const note = colNote >= 0 ? (cols[colNote] ?? '').trim() : '';
      const explicitCat = colCategory >= 0 ? (cols[colCategory] ?? '').trim() : '';
      const { category, autoMatchedSr } = resolveCategory(
        slug,
        itemId,
        rawItemName || catalog?.name || '',
        explicitCat,
        note,
      );

      const instanceName =
        (colInstance >= 0 ? (cols[colInstance] ?? '').trim() : '') || catalog?.raidName || '';
      const raidId = catalog?.raidId || getRaidIdByInstanceName(instanceName);
      const bossName =
        (colBoss >= 0 ? (cols[colBoss] ?? '').trim() : '') || catalog?.bossName || '';
      const rawSlot = (colSlot >= 0 ? (cols[colSlot] ?? '').trim() : '') || catalog?.slot || '';
      const slot = rawSlot ? normalizeSlotCategory(rawSlot) : 'Other';

      parsedRows.push({
        tempId: `csv-${i}-${slug}-${itemId ?? rawItemName}`,
        itemId,
        itemName: rawItemName || catalog?.name || `Item #${itemId}`,
        characterName: meta?.name || winner,
        characterSlug: slug,
        bnetCharacterId: meta?.bnetCharacterId ?? null,
        classId: meta?.classId ?? null,
        raidId,
        instanceName,
        bossName,
        slot,
        category,
        autoMatchedSr,
        awardedAt: parseFlexibleDateToIso(dateRaw),
        source: 'gargul_csv',
        note,
      });
    }

    setImportPreview(parsedRows);
    setImportSkippedCount(skipped);
    setImportError(
      parsedRows.length === 0
        ? 'Could not parse any valid rows. Expected: itemID,itemName,winner,date,note or a JSON array.'
        : null,
    );
  };

  const handleImportFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setImportText(content);
      parseImportContent(content);
    };
    reader.onerror = () => {
      setImportError('Failed to read file.');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleConfirmImport = async () => {
    if (!importPreview || importPreview.length === 0) return;
    setImportBusy(true);
    setImportError(null);
    try {
      const inserted = await onRecordAwards(
        importPreview.map((row) => ({
          week_id: importWeekId || null,
          bnet_character_id: row.bnetCharacterId,
          character_name: row.characterName,
          character_slug: row.characterSlug,
          class_id: row.classId,
          raid_id: row.raidId,
          instance_name: row.instanceName,
          boss_name: row.bossName,
          item_id: row.itemId,
          item_name: row.itemName,
          slot: row.slot,
          category: row.category,
          awarded_at: row.awardedAt,
          source: row.source,
        })),
      );
      setShowImportModal(false);
      setImportPreview(null);
      setImportText('');
      const count = Number.isFinite(inserted) ? inserted : importPreview.length;
      setBanner({
        kind: 'success',
        text: `Imported ${count} loot award${count === 1 ? '' : 's'}.`,
      });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to import loot awards.');
    } finally {
      setImportBusy(false);
    }
  };

  const toggleAllCategories = () => {
    const next = !allCategoriesEnabled;
    setEnabledCategories({
      offspec: next,
      mainspec: next,
      soft_reserve: next,
    });
  };

  const previewSrCount = importPreview
    ? importPreview.filter((r) => r.category === 'soft_reserve').length
    : 0;

  return (
    <div className="space-y-3">
      {/* Status Banner */}
      {banner && (
        <div
          className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
            banner.kind === 'success'
              ? 'border-[#22c55e]/40 bg-[#22c55e]/10 text-[#86efac]'
              : 'border-[#f23f42]/45 bg-[#f23f42]/10 text-[#fda4af]'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            {banner.kind === 'success' ? <Check size={13} /> : <AlertTriangle size={13} />}
            {banner.text}
          </span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-current opacity-70 hover:opacity-100"
            aria-label="Dismiss message"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* 1. Top Filter Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#3f4147] bg-[#2b2d31] p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <label htmlFor="loot-history-slot" className="text-[11px] font-medium text-[#949ba4]">
              Slot
            </label>
            <select
              id="loot-history-slot"
              value={slotFilter}
              onChange={(e) => setSlotFilter(e.target.value)}
              className="rounded-md border border-[#3f4147] bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
            >
              <option value="all">All slots</option>
              {slotOptions.map((slot) => (
                <option key={slot} value={slot}>
                  {slot}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <label
              htmlFor="loot-history-instance"
              className="text-[11px] font-medium text-[#949ba4]"
            >
              Instance
            </label>
            <select
              id="loot-history-instance"
              value={instanceFilter}
              onChange={(e) => setInstanceFilter(e.target.value)}
              className="rounded-md border border-[#3f4147] bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
            >
              <option value="all">All instances</option>
              {instanceOptions.map((inst) => (
                <option key={inst} value={inst}>
                  {inst}
                </option>
              ))}
            </select>
          </div>

          <div className="relative">
            <Search
              size={13}
              className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[#949ba4]"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search character or item..."
              className="w-48 rounded-md border border-[#3f4147] bg-[#1e1f22] py-1.5 pr-7 pl-8 text-xs text-[#f2f3f5] placeholder-[#949ba4] focus:border-[#5865f2] focus:outline-none sm:w-56"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute top-1/2 right-2 -translate-y-1/2 text-[#949ba4] hover:text-[#f2f3f5]"
                aria-label="Clear search"
              >
                <X size={12} />
              </button>
            )}
          </div>

          {(hasActiveFilters || searchQuery) && (
            <button
              type="button"
              onClick={() => {
                setSlotFilter('all');
                setInstanceFilter('all');
                setSearchQuery('');
              }}
              className="text-[11px] font-medium text-[#b5bac1] underline-offset-2 hover:text-[#f2f3f5] hover:underline"
            >
              Reset
            </button>
          )}
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openLogLootModal()}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#5865f2] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#4752c4]"
            >
              <Plus size={13} />
              Log Loot
            </button>
            <button
              type="button"
              onClick={openImportModal}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#3f4147] bg-[#313338] px-3 py-1.5 text-xs font-semibold text-[#f2f3f5] transition hover:bg-[#3f4147]"
            >
              <FileSpreadsheet size={13} className="text-[#22c55e]" />
              Import Gargul CSV
            </button>
          </div>
        )}
      </div>

      {/* 2. Category Legend / Toggle Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex flex-wrap items-center gap-3">
          {CATEGORY_ORDER.map((cat) => {
            const meta = CATEGORY_META[cat];
            const active = enabledCategories[cat];
            return (
              <button
                key={cat}
                type="button"
                onClick={() =>
                  setEnabledCategories((prev) => ({
                    ...prev,
                    [cat]: !prev[cat],
                  }))
                }
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? 'border-[#3f4147] bg-[#2b2d31] text-[#f2f3f5] hover:bg-[#313338]'
                    : 'border-transparent bg-[#2b2d31]/40 text-[#949ba4] opacity-60 hover:opacity-90'
                }`}
              >
                <span
                  className="h-2.5 w-2.5 rounded-xs"
                  style={{
                    backgroundColor: active ? meta.color : '#4e5058',
                  }}
                />
                <span>{meta.label}</span>
                <span className="ml-0.5 rounded bg-[#1e1f22] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[#b5bac1]">
                  {categoryTotals[cat]}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={toggleAllCategories}
            className="text-[11px] font-medium text-[#949ba4] underline-offset-2 transition hover:text-[#f2f3f5] hover:underline"
          >
            {allCategoriesEnabled ? 'hide all' : 'show all'}
          </button>
        </div>

        <div className="flex items-center gap-3 text-[11px] text-[#949ba4]">
          {highBlpSummary && (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#a855f7]/35 bg-[#a855f7]/12 px-2.5 py-0.5 font-medium text-[#d8b4fe]">
              <Sparkles size={11} />
              {highBlpSummary.count} player{highBlpSummary.count === 1 ? '' : 's'} at +10+ BLP
              {highBlpSummary.maxBlp > 10 ? ` (max +${highBlpSummary.maxBlp})` : ''}
            </span>
          )}
          {distinctWeekCount > 0 && (
            <span>
              {distinctWeekCount} week{distinctWeekCount === 1 ? '' : 's'} tracked
            </span>
          )}
        </div>
      </div>

      {/* 3. Main WoWAudit-Style Loot History Table */}
      <div className="overflow-hidden rounded-lg border border-[#3f4147] bg-[#2b2d31]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#3f4147] bg-[#1e1f22]/70 text-[11px] font-semibold uppercase tracking-wide text-[#949ba4]">
                <th className="w-52 px-4 py-2.5">
                  <button
                    type="button"
                    onClick={() => handleSort('character')}
                    className="inline-flex items-center gap-1 uppercase hover:text-[#f2f3f5]"
                  >
                    Character {renderSortIcon('character')}
                  </button>
                </th>
                <th className="w-20 px-2 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('awarded')}
                    className="inline-flex items-center justify-end gap-1 uppercase hover:text-[#f2f3f5]"
                  >
                    Awarded {renderSortIcon('awarded')}
                  </button>
                </th>
                <th className="px-3 py-2.5">Distribution</th>
                <th className="w-20 px-2 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('avg')}
                    className="inline-flex items-center justify-end gap-1 uppercase hover:text-[#f2f3f5]"
                  >
                    Avg/wk {renderSortIcon('avg')}
                  </button>
                </th>
                <th className="w-28 px-4 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('lastLoot')}
                    className="inline-flex items-center justify-end gap-1 uppercase hover:text-[#f2f3f5]"
                  >
                    Last loot {renderSortIcon('lastLoot')}
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#3f4147]/60">
              {displayedRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-sm text-[#949ba4]">
                    {normalizedQuery
                      ? 'No characters or items match your search.'
                      : 'No raiders or loot awards recorded yet.'}
                  </td>
                </tr>
              ) : (
                displayedRows.map((row) => {
                  const classColor = getClassColor(row.classId);
                  const visibleOs = enabledCategories.offspec ? row.counts.offspec : 0;
                  const visibleMs = enabledCategories.mainspec ? row.counts.mainspec : 0;
                  const visibleSr = enabledCategories.soft_reserve ? row.counts.soft_reserve : 0;
                  const barTotalPct =
                    maxAwarded > 0 && row.visibleTotal > 0
                      ? Math.max((row.visibleTotal / maxAwarded) * 100, 1.5)
                      : 0;
                  const tooltip = `${row.name}: ${visibleOs} Offspec · ${visibleMs} Mainspec · ${visibleSr} Soft Reserve${row.bonusRoll > 0 ? ` · +${row.bonusRoll} BLP` : ''}`;

                  return (
                    <tr
                      key={row.slug}
                      onClick={() => openCharacterModal(row)}
                      className="cursor-pointer transition-colors hover:bg-[#313338]"
                    >
                      <td className="px-4 py-2">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold" style={{ color: classColor }}>
                            {row.name}
                          </span>
                          {row.bonusRoll > 0 && (
                            <span
                              title={row.blpReason || 'Bad Luck Protection Bonus Roll'}
                              className="inline-flex items-center rounded border border-[#a855f7]/35 bg-[#a855f7]/15 px-1.5 py-0.25 text-[10px] font-semibold tabular-nums text-[#d8b4fe]"
                            >
                              +{row.bonusRoll}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-2 py-2 text-right font-semibold tabular-nums text-[#f2f3f5]">
                        {row.visibleTotal}
                      </td>

                      <td className="px-3 py-2" title={tooltip}>
                        <div className="flex h-4 w-full items-center rounded-sm bg-[#1e1f22]/70 p-0.5">
                          {row.visibleTotal > 0 && (
                            <div
                              className="flex h-full overflow-hidden rounded-xs"
                              style={{
                                width: `${barTotalPct}%`,
                                minWidth: '6px',
                              }}
                            >
                              {visibleOs > 0 && (
                                <div
                                  className="h-full transition-all"
                                  style={{
                                    width: `${(visibleOs / row.visibleTotal) * 100}%`,
                                    backgroundColor: CATEGORY_META.offspec.color,
                                  }}
                                />
                              )}
                              {visibleMs > 0 && (
                                <div
                                  className="h-full transition-all"
                                  style={{
                                    width: `${(visibleMs / row.visibleTotal) * 100}%`,
                                    backgroundColor: CATEGORY_META.mainspec.color,
                                  }}
                                />
                              )}
                              {visibleSr > 0 && (
                                <div
                                  className="h-full transition-all"
                                  style={{
                                    width: `${(visibleSr / row.visibleTotal) * 100}%`,
                                    backgroundColor: CATEGORY_META.soft_reserve.color,
                                  }}
                                />
                              )}
                            </div>
                          )}
                        </div>
                      </td>

                      <td className="px-2 py-2 text-right tabular-nums text-[#b5bac1]">
                        {row.avgPerWeek !== null ? row.avgPerWeek.toFixed(1) : '-'}
                      </td>

                      <td className="px-4 py-2 text-right tabular-nums text-[#b5bac1]">
                        {row.lastLootAt ? formatShortDate(row.lastLootAt) : (
                          <span className="text-[#949ba4]">Never</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Character Loot History Modal */}
      {selectedCharacter && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setSelectedSlug(null)}
        >
          <div
            className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#3f4147] bg-[#313338] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 border-b border-[#3f4147] bg-[#2b2d31] px-5 py-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3
                    className="text-lg font-bold"
                    style={{ color: getClassColor(selectedCharacter.classId) }}
                  >
                    {selectedCharacter.name}
                  </h3>
                  {selectedCharacter.classId && (
                    <span className="text-xs font-medium text-[#949ba4]">
                      {WOW_CLASSES[selectedCharacter.classId].name}
                    </span>
                  )}
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                      selectedCharacter.bonusRoll > 0
                        ? 'border-[#a855f7]/45 bg-[#a855f7]/15 text-[#d8b4fe]'
                        : 'border-[#3f4147] bg-[#1e1f22] text-[#b5bac1]'
                    }`}
                  >
                    <Award size={11} />+{selectedCharacter.bonusRoll} BLP
                  </span>
                </div>
                {selectedCharacter.blpReason && (
                  <p className="text-[11px] text-[#949ba4]">
                    Last BLP note: {selectedCharacter.blpReason}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2">
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      const name = selectedCharacter.name;
                      setSelectedSlug(null);
                      openLogLootModal(name);
                    }}
                    className="inline-flex items-center gap-1 rounded-md bg-[#5865f2] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#4752c4]"
                  >
                    <Plus size={12} />
                    Log Loot
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedSlug(null)}
                  className="rounded-md p-1 text-[#949ba4] hover:bg-[#3f4147] hover:text-[#f2f3f5]"
                  aria-label="Close modal"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
              {/* Category Breakdown */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-lg border border-[#3f4147] bg-[#2b2d31] px-3 py-2">
                  <div className="text-[11px] text-[#949ba4]">Total</div>
                  <div className="text-lg font-bold tabular-nums text-[#f2f3f5]">
                    {selectedCharacterAwards.length}
                  </div>
                </div>
                {CATEGORY_ORDER.map((cat) => {
                  const meta = CATEGORY_META[cat];
                  const count = selectedCharacterAwards.filter((a) => a.category === cat).length;
                  return (
                    <div
                      key={cat}
                      className="rounded-lg border border-[#3f4147] bg-[#2b2d31] px-3 py-2"
                    >
                      <div className="flex items-center gap-1.5 text-[11px] text-[#b5bac1]">
                        <span
                          className="h-2 w-2 rounded-xs"
                          style={{ backgroundColor: meta.color }}
                        />
                        {meta.label}
                      </div>
                      <div className="text-lg font-bold tabular-nums text-[#f2f3f5]">{count}</div>
                    </div>
                  );
                })}
              </div>

              {/* Officer Inline BLP Adjuster */}
              {canEdit && (
                <div className="rounded-lg border border-[#3f4147] bg-[#1e1f22] p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#f2f3f5]">
                      Adjust Bonus Roll (BLP)
                    </span>
                    {!selectedCharacter.bnetCharacterId && (
                      <span className="text-[11px] text-[#eab308]">
                        Requires Battle.net linked character
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      step={1}
                      value={blpDraft}
                      disabled={!selectedCharacter.bnetCharacterId || savingBlp}
                      onChange={(e) => setBlpDraft(e.target.value)}
                      className="w-24 rounded-md border border-[#3f4147] bg-[#2b2d31] px-2.5 py-1.5 text-xs tabular-nums text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none disabled:opacity-50"
                      placeholder="0"
                    />
                    <input
                      type="text"
                      value={blpReasonDraft}
                      disabled={!selectedCharacter.bnetCharacterId || savingBlp}
                      onChange={(e) => setBlpReasonDraft(e.target.value)}
                      className="min-w-[160px] flex-1 rounded-md border border-[#3f4147] bg-[#2b2d31] px-2.5 py-1.5 text-xs text-[#f2f3f5] placeholder-[#949ba4] focus:border-[#5865f2] focus:outline-none disabled:opacity-50"
                      placeholder="Reason (optional)"
                    />
                    <button
                      type="button"
                      disabled={!selectedCharacter.bnetCharacterId || savingBlp}
                      onClick={() => void handleSaveBlp()}
                      className="rounded-md bg-purple-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-purple-500 disabled:opacity-50"
                    >
                      {savingBlp ? 'Saving...' : 'Save BLP'}
                    </button>
                  </div>
                </div>
              )}

              {modalError && (
                <div className="rounded-md border border-[#f23f42]/45 bg-[#f23f42]/10 px-3 py-2 text-xs text-[#fda4af]">
                  {modalError}
                </div>
              )}
              {modalSuccess && (
                <div className="rounded-md border border-[#22c55e]/40 bg-[#22c55e]/10 px-3 py-2 text-xs text-[#86efac]">
                  {modalSuccess}
                </div>
              )}

              {/* Chronological Item History */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-[#949ba4]">
                    Awarded Items ({selectedCharacterAwards.length})
                  </h4>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={() => setModalShowAllLoot((v) => !v)}
                      className="text-[11px] font-medium text-[#949ba4] underline-offset-2 hover:text-[#f2f3f5] hover:underline"
                    >
                      {modalShowAllLoot
                        ? 'Show active filter only'
                        : `Show all loot (${selectedCharacter.awards.length})`}
                    </button>
                  )}
                </div>

                {selectedCharacterAwards.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-[#3f4147] bg-[#2b2d31]/50 px-4 py-8 text-center text-xs text-[#949ba4]">
                    No loot awarded{hasActiveFilters && !modalShowAllLoot ? ' matching active filters' : ''} yet.
                  </div>
                ) : (
                  <div className="divide-y divide-[#3f4147]/70 overflow-hidden rounded-lg border border-[#3f4147] bg-[#2b2d31]">
                    {selectedCharacterAwards.map((award) => {
                      const catMeta = CATEGORY_META[award.category] ?? CATEGORY_META.mainspec;
                      const inst = award.instanceName?.trim() || findInstanceName(award.raidId);
                      return (
                        <div
                          key={award.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs hover:bg-[#313338]/70"
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              {award.itemId ? (
                                <a
                                  href={`https://www.wowhead.com/forever/item=${award.itemId}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 font-semibold text-[#f2f3f5] hover:text-[#d8b4fe] hover:underline"
                                >
                                  {award.itemName}
                                  <ExternalLink size={11} className="text-[#949ba4]" />
                                </a>
                              ) : (
                                <span className="font-semibold text-[#f2f3f5]">
                                  {award.itemName}
                                </span>
                              )}
                              <span
                                className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold ${catMeta.pillClass}`}
                              >
                                {catMeta.label}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#949ba4]">
                              {award.bossName && <span>{award.bossName}</span>}
                              {award.bossName && inst && <span>·</span>}
                              {inst && <span>{inst}</span>}
                              {(award.bossName || inst) && <span>·</span>}
                              <span>{normalizeSlotCategory(award.slot)}</span>
                              {award.source && award.source !== 'manual' && (
                                <>
                                  <span>·</span>
                                  <span className="text-[#b5bac1]">
                                    {getSourceLabel(award.source)}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <span className="tabular-nums text-[11px] text-[#b5bac1]">
                              {formatFullDate(award.awardedAt)}
                            </span>
                            {canEdit && (
                              <button
                                type="button"
                                disabled={deletingAwardId === award.id}
                                onClick={() => void handleDeleteAwardClick(award)}
                                className="rounded p-1 text-[#949ba4] hover:bg-[#f23f42]/15 hover:text-[#fda4af] disabled:opacity-40"
                                title="Delete award"
                                aria-label={`Delete ${award.itemName}`}
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* + Log Loot Modal */}
      {showLogModal && canEdit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setShowLogModal(false)}
        >
          <form
            onSubmit={(e) => void handleLogLootSubmit(e)}
            className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-[#3f4147] bg-[#313338] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#3f4147] bg-[#2b2d31] px-5 py-3.5">
              <h3 className="text-sm font-bold text-[#f2f3f5]">Log Loot Award</h3>
              <button
                type="button"
                onClick={() => setShowLogModal(false)}
                className="rounded-md p-1 text-[#949ba4] hover:bg-[#3f4147] hover:text-[#f2f3f5]"
                aria-label="Close modal"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4 text-xs">
              {logError && (
                <div className="rounded-md border border-[#f23f42]/45 bg-[#f23f42]/10 px-3 py-2 text-[#fda4af]">
                  {logError}
                </div>
              )}

              {/* Character */}
              <div className="space-y-1">
                <label className="block font-medium text-[#b5bac1]">Character</label>
                <input
                  type="text"
                  list="loot-history-roster-names"
                  value={logCharName}
                  onChange={(e) => setLogCharName(e.target.value)}
                  placeholder="Pick from roster or type character name..."
                  className="w-full rounded-md border border-[#3f4147] bg-[#1e1f22] px-3 py-2 text-[#f2f3f5] placeholder-[#949ba4] focus:border-[#5865f2] focus:outline-none"
                  required
                />
                <datalist id="loot-history-roster-names">
                  {rosterNameOptions.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </div>

              {/* Catalog Item Picker */}
              <div className="space-y-1.5 rounded-lg border border-[#3f4147] bg-[#2b2d31] p-3">
                <label className="block font-medium text-[#b5bac1]">
                  Search WoW: Forever Loot Catalog
                </label>
                <div className="relative">
                  <Search
                    size={13}
                    className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[#949ba4]"
                  />
                  <input
                    type="text"
                    value={logItemSearch}
                    onChange={(e) => setLogItemSearch(e.target.value)}
                    placeholder="Search item name, ID, boss, or raid..."
                    className="w-full rounded-md border border-[#3f4147] bg-[#1e1f22] py-1.5 pr-3 pl-8 text-[#f2f3f5] placeholder-[#949ba4] focus:border-[#5865f2] focus:outline-none"
                  />
                </div>
                {logItemSearch.trim() && (
                  <div className="max-h-40 divide-y divide-[#3f4147]/60 overflow-y-auto rounded-md border border-[#3f4147] bg-[#1e1f22]">
                    {catalogSuggestions.length === 0 ? (
                      <div className="px-3 py-2 text-[11px] text-[#949ba4]">
                        No catalog matches — enter item name manually below.
                      </div>
                    ) : (
                      catalogSuggestions.map((item) => (
                        <button
                          key={`${item.id}-${item.raidId}-${item.bossName}`}
                          type="button"
                          onClick={() => handlePickCatalogItem(item)}
                          className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left hover:bg-[#313338]"
                        >
                          <div className="min-w-0 truncate">
                            <span className="font-medium text-[#f2f3f5]">{item.name}</span>
                            <span className="ml-1.5 text-[10px] text-[#949ba4]">#{item.id}</span>
                          </div>
                          <span className="shrink-0 text-[10px] text-[#949ba4]">
                            {item.bossName} · {normalizeSlotCategory(item.slot)}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Manual Item Name & ID */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div className="space-y-1 sm:col-span-2">
                  <label className="block font-medium text-[#b5bac1]">Item Name</label>
                  <input
                    type="text"
                    value={logItemName}
                    onChange={(e) => setLogItemName(e.target.value)}
                    placeholder="e.g. Moonwake Bands"
                    className="w-full rounded-md border border-[#3f4147] bg-[#1e1f22] px-3 py-2 text-[#f2f3f5] placeholder-[#949ba4] focus:border-[#5865f2] focus:outline-none"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-medium text-[#b5bac1]">Item ID (optional)</label>
                  <input
                    type="text"
                    value={logItemId}
                    onChange={(e) => setLogItemId(e.target.value)}
                    placeholder="278210"
                    className="w-full rounded-md border border-[#3f4147] bg-[#1e1f22] px-3 py-2 tabular-nums text-[#f2f3f5] placeholder-[#949ba4] focus:border-[#5865f2] focus:outline-none"
                  />
                </div>
              </div>

              {/* Category Picker */}
              <div className="space-y-1">
                <label className="block font-medium text-[#b5bac1]">Category</label>
                <div className="grid grid-cols-3 gap-2">
                  {CATEGORY_ORDER.map((cat) => {
                    const meta = CATEGORY_META[cat];
                    const selected = logCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setLogCategory(cat)}
                        className={`flex items-center justify-center gap-1.5 rounded-md border px-2.5 py-2 font-semibold transition ${
                          selected
                            ? meta.pillClass
                            : 'border-[#3f4147] bg-[#1e1f22] text-[#949ba4] hover:text-[#f2f3f5]'
                        }`}
                      >
                        <span
                          className="h-2 w-2 rounded-xs"
                          style={{ backgroundColor: meta.color }}
                        />
                        {meta.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Instance / Boss / Slot */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div className="space-y-1">
                  <label className="block font-medium text-[#b5bac1]">Instance</label>
                  <input
                    type="text"
                    list="loot-history-instances"
                    value={logInstanceName}
                    onChange={(e) => {
                      setLogInstanceName(e.target.value);
                      setLogRaidId(getRaidIdByInstanceName(e.target.value));
                    }}
                    placeholder="Hyjal Summit"
                    className="w-full rounded-md border border-[#3f4147] bg-[#1e1f22] px-2.5 py-1.5 text-[#f2f3f5] placeholder-[#949ba4] focus:border-[#5865f2] focus:outline-none"
                  />
                  <datalist id="loot-history-instances">
                    {instanceOptions.map((inst) => (
                      <option key={inst} value={inst} />
                    ))}
                  </datalist>
                </div>
                <div className="space-y-1">
                  <label className="block font-medium text-[#b5bac1]">Boss</label>
                  <input
                    type="text"
                    value={logBossName}
                    onChange={(e) => setLogBossName(e.target.value)}
                    placeholder="Optional"
                    className="w-full rounded-md border border-[#3f4147] bg-[#1e1f22] px-2.5 py-1.5 text-[#f2f3f5] placeholder-[#949ba4] focus:border-[#5865f2] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-medium text-[#b5bac1]">Slot</label>
                  <select
                    value={logSlot}
                    onChange={(e) => setLogSlot(e.target.value)}
                    className="w-full rounded-md border border-[#3f4147] bg-[#1e1f22] px-2.5 py-1.5 text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                  >
                    {slotOptions.map((slot) => (
                      <option key={slot} value={slot}>
                        {slot}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Date & Week */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block font-medium text-[#b5bac1]">Date Awarded</label>
                  <input
                    type="date"
                    value={logDate}
                    onChange={(e) => setLogDate(e.target.value)}
                    className="w-full rounded-md border border-[#3f4147] bg-[#1e1f22] px-2.5 py-1.5 text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-medium text-[#b5bac1]">SR Week Link</label>
                  <select
                    value={logWeekId}
                    onChange={(e) => setLogWeekId(e.target.value)}
                    className="w-full rounded-md border border-[#3f4147] bg-[#1e1f22] px-2.5 py-1.5 text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                  >
                    <option value="">No week linked</option>
                    {weeks.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[#3f4147] bg-[#2b2d31] px-5 py-3">
              <button
                type="button"
                onClick={() => setShowLogModal(false)}
                className="rounded-md border border-[#3f4147] bg-[#313338] px-3 py-1.5 text-xs font-medium text-[#b5bac1] hover:text-[#f2f3f5]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={logBusy}
                className="rounded-md bg-[#5865f2] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#4752c4] disabled:opacity-50"
              >
                {logBusy ? 'Logging...' : 'Save Loot Award'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Import Gargul CSV Modal */}
      {showImportModal && canEdit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setShowImportModal(false)}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[#3f4147] bg-[#313338] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#3f4147] bg-[#2b2d31] px-5 py-3.5">
              <div className="flex items-center gap-2">
                <FileSpreadsheet size={16} className="text-[#22c55e]" />
                <h3 className="text-sm font-bold text-[#f2f3f5]">Import Gargul Award History</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="rounded-md p-1 text-[#949ba4] hover:bg-[#3f4147] hover:text-[#f2f3f5]"
                aria-label="Close modal"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4 text-xs">
              <p className="text-[#b5bac1]">
                Paste Gargul Award History CSV lines (
                <code className="rounded bg-[#1e1f22] px-1 py-0.5 text-[11px] text-[#f2f3f5]">
                  itemID,itemName,winner,date,note,...
                </code>
                ), upload a <code className="text-[#f2f3f5]">.csv</code>/
                <code className="text-[#f2f3f5]">.txt</code> file, or paste a JSON array. Items
                matching active Soft Reserves ({activeWeekReserves.length}) are automatically
                tagged <span className="font-semibold text-[#d8b4fe]">Soft Reserve</span>.
              </p>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,.txt,.json,text/csv,text/plain,application/json"
                    onChange={handleImportFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#3f4147] bg-[#2b2d31] px-3 py-1.5 font-medium text-[#f2f3f5] hover:bg-[#3f4147]"
                  >
                    <Upload size={13} />
                    Upload CSV / TXT
                  </button>
                  <button
                    type="button"
                    onClick={() => parseImportContent(importText)}
                    className="rounded-md bg-[#5865f2] px-3 py-1.5 font-semibold text-white hover:bg-[#4752c4]"
                  >
                    Parse Preview
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <label htmlFor="import-week-link" className="text-[11px] text-[#949ba4]">
                    Week:
                  </label>
                  <select
                    id="import-week-link"
                    value={importWeekId}
                    onChange={(e) => setImportWeekId(e.target.value)}
                    className="rounded-md border border-[#3f4147] bg-[#1e1f22] px-2 py-1 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                  >
                    <option value="">No week linked</option>
                    {weeks.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <textarea
                rows={5}
                value={importText}
                onChange={(e) => {
                  setImportText(e.target.value);
                  setImportPreview(null);
                  setImportError(null);
                }}
                placeholder={'278210,Moonwake Bands,Thorgar,2026-12-23,SR\n278208,Seed of Eternity,Mirabel,2026-12-23,MS'}
                className="w-full rounded-md border border-[#3f4147] bg-[#1e1f22] p-2.5 font-mono text-[11px] text-[#f2f3f5] placeholder-[#949ba4] focus:border-[#5865f2] focus:outline-none"
              />

              {importError && (
                <div className="flex items-center gap-1.5 rounded-md border border-[#f23f42]/45 bg-[#f23f42]/10 px-3 py-2 text-[#fda4af]">
                  <AlertTriangle size={13} />
                  {importError}
                </div>
              )}

              {importPreview && importPreview.length > 0 && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[#f2f3f5]">
                        Preview: {importPreview.length} award
                        {importPreview.length === 1 ? '' : 's'} ready
                      </span>
                      {previewSrCount > 0 && (
                        <span className="rounded border border-[#a855f7]/40 bg-[#a855f7]/15 px-1.5 py-0.5 font-medium text-[#d8b4fe]">
                          {previewSrCount} Soft Reserve
                        </span>
                      )}
                      {importSkippedCount > 0 && (
                        <span className="rounded border border-[#eab308]/40 bg-[#eab308]/10 px-1.5 py-0.5 text-[#fde047]">
                          {importSkippedCount} skipped
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="max-h-60 overflow-auto rounded-lg border border-[#3f4147] bg-[#2b2d31]">
                    <table className="w-full border-collapse text-left text-[11px]">
                      <thead className="sticky top-0 border-b border-[#3f4147] bg-[#1e1f22] text-[#949ba4]">
                        <tr>
                          <th className="px-2.5 py-1.5">Winner</th>
                          <th className="px-2.5 py-1.5">Item</th>
                          <th className="px-2.5 py-1.5">Boss / Slot</th>
                          <th className="px-2.5 py-1.5">Category</th>
                          <th className="px-2.5 py-1.5">Date</th>
                          <th className="w-8 px-2 py-1.5" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#3f4147]/60">
                        {importPreview.map((row) => (
                          <tr key={row.tempId}>
                            <td
                              className="px-2.5 py-1.5 font-semibold"
                              style={{ color: getClassColor(row.classId) }}
                            >
                              {row.characterName}
                            </td>
                            <td className="px-2.5 py-1.5 text-[#f2f3f5]">
                              {row.itemName}
                              {row.itemId && (
                                <span className="ml-1 text-[10px] text-[#949ba4]">
                                  #{row.itemId}
                                </span>
                              )}
                            </td>
                            <td className="px-2.5 py-1.5 text-[#949ba4]">
                              {[row.bossName, row.slot].filter(Boolean).join(' · ') || '-'}
                            </td>
                            <td className="px-2.5 py-1.5">
                              <div className="flex items-center gap-1">
                                <select
                                  value={row.category}
                                  onChange={(e) => {
                                    const nextCat = e.target.value as LootCategory;
                                    setImportPreview((prev) =>
                                      prev
                                        ? prev.map((item) =>
                                            item.tempId === row.tempId
                                              ? {
                                                  ...item,
                                                  category: nextCat,
                                                  autoMatchedSr: false,
                                                }
                                              : item,
                                          )
                                        : null,
                                    );
                                  }}
                                  className="rounded border border-[#3f4147] bg-[#1e1f22] px-1.5 py-0.5 text-[11px] text-[#f2f3f5]"
                                >
                                  <option value="soft_reserve">Soft Reserve</option>
                                  <option value="mainspec">Mainspec</option>
                                  <option value="offspec">Offspec</option>
                                </select>
                                {row.autoMatchedSr && (
                                  <span
                                    title="Matched active SR or note"
                                    className="rounded bg-[#a855f7]/20 px-1 py-0.5 text-[9px] font-bold text-[#d8b4fe]"
                                  >
                                    SR
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-2.5 py-1.5 tabular-nums text-[#b5bac1]">
                              {formatShortDate(row.awardedAt)}
                            </td>
                            <td className="px-2 py-1.5 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  setImportPreview((prev) =>
                                    prev ? prev.filter((item) => item.tempId !== row.tempId) : null,
                                  )
                                }
                                className="rounded p-0.5 text-[#949ba4] hover:text-[#fda4af]"
                                aria-label="Remove preview row"
                              >
                                <X size={12} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[#3f4147] bg-[#2b2d31] px-5 py-3">
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="rounded-md border border-[#3f4147] bg-[#313338] px-3 py-1.5 text-xs font-medium text-[#b5bac1] hover:text-[#f2f3f5]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={importBusy || !importPreview || importPreview.length === 0}
                onClick={() => void handleConfirmImport()}
                className="rounded-md bg-[#22c55e] px-4 py-1.5 text-xs font-semibold text-[#111214] hover:bg-[#16a34a] disabled:opacity-50"
              >
                {importBusy
                  ? 'Importing...'
                  : importPreview && importPreview.length > 0
                    ? `Import ${importPreview.length} Award${importPreview.length === 1 ? '' : 's'}`
                    : 'Import Awards'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
