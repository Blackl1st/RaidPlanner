import {
  AlertTriangle,
  Award,
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Eye,
  EyeOff,
  Link2,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  FOREVER_ITEM_BY_ID,
  FOREVER_RAID_LOOT_CATALOG,
  getFlatLootForRaids,
  normalizeSlotCategory,
} from '../data/foreverLootCatalog';
import { WOW_CLASSES } from '../data/wowForever';
import { useCharacterProfile } from '../lib/characterProfileContext';
import { fetchLootAwards, fetchSrWeekReserves } from '../lib/softresApi';
import { getGuildRouteSlug } from '../lib/supabaseSync';
import type {
  BlpBalance,
  BnetGuildStatus,
  GuildProfile,
  HardReserveMetaEntry,
  LootAward,
  NativeSoftReserve,
  Raider,
  SrWeek,
  SrWeekReservesResponse,
} from '../types';
import { isCountedLootAward } from '../utils/lootFilters';
import {
  buildSyntheticGargulPayload,
  encodeGargulString,
  parseSoftResInput,
} from '../utils/softresHelpers';

interface NativeSoftResPanelProps {
  guildId: string;
  guildName: string;
  guildProfile?: GuildProfile;
  hasDiscordWebhook: boolean;
  weeks: SrWeek[];
  activeWeek: SrWeek | null;
  reservesResponse: SrWeekReservesResponse | null;
  blpBalances: BlpBalance[];
  bnetStatus: BnetGuildStatus | null;
  raiders?: Raider[];
  officerName?: string;
  canEdit: boolean;
  schemaMissing: boolean;
  busy: boolean;
  error: string | null;
  onSelectWeek: (weekId: string) => void;
  onBnetSignIn: () => Promise<void>;
  onSetWeekLockAt: (weekId: string, lockAt: string | null) => Promise<void>;
  onCarryOverPrevious: (weekId: string) => Promise<number>;
  onSendDiscordReminder: (weekId: string) => Promise<void>;
  onSaveAutomation: (params: {
    autoCreateEnabled?: boolean;
    carryOverEnabled?: boolean;
    discordRoleId?: string;
    defaultLockDay?: number;
    defaultLockTime?: string;
    defaultEnabledRaids?: string[];
    defaultMaxReserves?: number;
    defaultAllowDouble?: boolean;
    defaultHideReserves?: boolean;
  }) => Promise<void>;
  onCreateWeek: (params: {
    label: string;
    weekStart: string;
    maxReserves: number;
    allowDoubleReserve: boolean;
    enabledRaids: string[];
    hideReservesFromRaiders: boolean;
    blpBonusAmount: number;
  }) => Promise<void>;
  onUpdateWeek: (params: {
    weekId: string;
    label?: string;
    maxReserves?: number;
    allowDoubleReserve?: boolean;
    enabledRaids?: string[];
    hardReservedItemIds?: number[];
    hardReserveMeta?: Record<string, HardReserveMetaEntry>;
    hideReservesFromRaiders?: boolean;
    locked?: boolean;
    blpBonusAmount?: number;
  }) => Promise<void>;
  onDeleteWeek: (weekId: string) => Promise<void>;
  onSubmitMyReserve: (params: {
    bnetCharacterId: number;
    raidId: string;
    bossName: string;
    itemId: number;
    itemName: string;
    slot: string;
    note?: string;
  }) => Promise<void>;
  onOfficerSubmitReserve?: (params: {
    bnetCharacterId: number;
    raidId: string;
    bossName: string;
    itemId: number;
    itemName: string;
    slot: string;
    note?: string;
  }) => Promise<void>;
  onDeleteMyReserve: (reserveId: string) => Promise<void>;
  onOfficerDeleteReserve: (reserveId: string) => Promise<void>;
  onImportBaseline: (params: {
    weekId: string;
    reserves: Array<{
      character_name: string;
      item_id: number;
      item_name: string;
      raid_id?: string;
      boss_name?: string;
      slot?: string;
      note?: string;
    }>;
    hardReservedItemIds?: number[];
    hardReserveMeta?: Record<string, HardReserveMetaEntry>;
    bonusRolls?: Array<{ character_name: string; bonus_roll: number }>;
    replaceExisting?: boolean;
  }) => Promise<{ inserted: number; skipped: number; blp_updated: number }>;
  onFinalizeWeekBlp: (weekId: string) => Promise<{
    reset_count: number;
    boosted_count: number;
    unchanged_count: number;
    bonus_amount: number;
  }>;
}

function getNextTuesdayIso(): string {
  const d = new Date();
  const diff = (2 - d.getDay() + 7) % 7;
  d.setDate(d.getDate() + diff);
  return d.toISOString().slice(0, 10);
}

function formatWeekLabel(dateIso: string): string {
  const d = new Date(`${dateIso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return `Week of ${dateIso}`;
  return `Week of ${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
}

function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function NativeSoftResPanel({
  guildId,
  guildName,
  guildProfile,
  hasDiscordWebhook,
  weeks,
  activeWeek,
  reservesResponse,
  blpBalances,
  bnetStatus,
  raiders = [],
  officerName,
  canEdit,
  schemaMissing,
  busy,
  error,
  onSelectWeek,
  onBnetSignIn,
  onSetWeekLockAt,
  onCarryOverPrevious,
  onSendDiscordReminder,
  onSaveAutomation,
  onCreateWeek,
  onUpdateWeek,
  onDeleteWeek,
  onSubmitMyReserve,
  onOfficerSubmitReserve,
  onDeleteMyReserve,
  onOfficerDeleteReserve,
  onImportBaseline,
  onFinalizeWeekBlp,
}: NativeSoftResPanelProps) {
  const { openCharacterProfile } = useCharacterProfile();
  const [selectedCharId, setSelectedCharId] = useState<number | null>(null);
  const [raidFilter, setRaidFilter] = useState<string>('all');
  const [bossFilter, setBossFilter] = useState<string>('all');
  const [slotFilter, setSlotFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [reservesViewMode, setReservesViewMode] = useState<'list' | 'boss'>('list');
  const [historyLoadedForGuild, setHistoryLoadedForGuild] = useState<string | null>(null);
  const historyFetchStartedForRef = useRef<string | null>(null);
  const [historicalReservesByWeek, setHistoricalReservesByWeek] = useState<
    Array<{ weekId: string; weekStart: string; reserves: NativeSoftReserve[] }>
  >([]);
  const [lootAwardsHistory, setLootAwardsHistory] = useState<LootAward[]>([]);
  const [copiedGargul, setCopiedGargul] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [lockAtInput, setLockAtInput] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Guild Tuesday auto-reset & Discord reminder defaults
  const [autoEnabled, setAutoEnabled] = useState(Boolean(guildProfile?.srAutoCreateEnabled));
  const [autoCarryOver, setAutoCarryOver] = useState(guildProfile?.srCarryOverEnabled !== false);
  const [autoRoleId, setAutoRoleId] = useState(guildProfile?.srDiscordRoleId ?? '');
  const [autoLockDay, setAutoLockDay] = useState<number>(guildProfile?.srDefaultLockDay ?? 2);
  const [autoLockTime, setAutoLockTime] = useState(guildProfile?.srDefaultLockTime ?? '20:00');
  const [autoRaids, setAutoRaids] = useState<string[]>(
    guildProfile?.srDefaultEnabledRaids ?? ['hyjal-summit', 'onyxias-lair'],
  );

  // Officer panels
  const [showNewWeekForm, setShowNewWeekForm] = useState(false);
  const [showWeekSettings, setShowWeekSettings] = useState(false);
  const [showBaselineImport, setShowBaselineImport] = useState(false);
  const [baselineInput, setBaselineInput] = useState('');
  const [baselineImportBlp, setBaselineImportBlp] = useState(true);
  const [baselineReplace, setBaselineReplace] = useState(true);
  const [newLabel, setNewLabel] = useState(() => formatWeekLabel(getNextTuesdayIso()));
  const [newWeekStart, setNewWeekStart] = useState(() => getNextTuesdayIso());
  const [newMaxSr, setNewMaxSr] = useState<number>(2);
  const [newDoubleRes, setNewDoubleRes] = useState<boolean>(true);
  const [newHideFromRaiders, setNewHideFromRaiders] = useState<boolean>(true);
  const [newEnabledRaids, setNewEnabledRaids] = useState<string[]>([
    'hyjal-summit',
    'onyxias-lair',
  ]);
  const [newBlpAmount, setNewBlpAmount] = useState<number>(10);

  const blpByCharId = useMemo(() => {
    const map = new Map<number, BlpBalance>();
    for (const b of blpBalances) {
      map.set(b.bnetCharacterId, b);
    }
    return map;
  }, [blpBalances]);

  const myChars = useMemo(() => bnetStatus?.matching_characters ?? [], [bnetStatus]);
  const myCharIdSet = useMemo(
    () => new Set(myChars.map((c) => c.bnet_character_id)),
    [myChars],
  );
  const defaultMyMainChar = useMemo(() => {
    if (myChars.length === 0) return null;
    const raiderByCharId = new Map<number, Raider>();
    for (const r of raiders) {
      if (r.bnetCharacterId) raiderByCharId.set(r.bnetCharacterId, r);
    }
    const mains = myChars.filter((c) => !raiderByCharId.get(c.bnet_character_id)?.mainId);
    if (mains.length > 0) {
      return [...mains].sort((a, b) => a.guild_rank - b.guild_rank || b.level - a.level)[0];
    }
    return [...myChars].sort((a, b) => a.guild_rank - b.guild_rank || b.level - a.level)[0];
  }, [myChars, raiders]);

  const otherGuildChars = useMemo(() => {
    if (!canEdit) return [];
    const seen = new Set<number>(myCharIdSet);
    const list: Array<{ bnet_character_id: number; display_name: string; level: number }> = [];
    for (const r of raiders) {
      if (!r.bnetCharacterId || r.bnetCharacterId <= 0 || seen.has(r.bnetCharacterId)) continue;
      seen.add(r.bnetCharacterId);
      list.push({
        bnet_character_id: r.bnetCharacterId,
        display_name: r.name,
        level: r.bnetLevel ?? 60,
      });
    }
    return list.sort((a, b) => a.display_name.localeCompare(b.display_name));
  }, [canEdit, myCharIdSet, raiders]);

  const selectableChars = useMemo(() => {
    if (!canEdit) return myChars;
    return [...myChars, ...otherGuildChars];
  }, [canEdit, myChars, otherGuildChars]);

  const activeChar =
    selectableChars.find((c) => c.bnet_character_id === selectedCharId) ??
    defaultMyMainChar ??
    selectableChars[0] ??
    null;
  const isReservingForOther = Boolean(
    canEdit && activeChar && !myCharIdSet.has(activeChar.bnet_character_id),
  );

  const reserves = useMemo(() => reservesResponse?.reserves ?? [], [reservesResponse]);
  const reservesHidden = Boolean(reservesResponse?.hidden && !canEdit);
  const showByBoss = canEdit && !reservesHidden && reservesViewMode === 'boss';

  // Lazy-load historical SR weeks + Hyjal loot drops when officer opens By Boss contention view
  useEffect(() => {
    if (
      !showByBoss ||
      !guildId ||
      historyLoadedForGuild === guildId ||
      historyFetchStartedForRef.current === guildId
    ) {
      return;
    }
    let cancelled = false;
    historyFetchStartedForRef.current = guildId;
    const orderedWeeks = [...weeks]
      .sort((a, b) => b.weekStart.localeCompare(a.weekStart))
      .slice(0, 12);

    void Promise.all([
      fetchLootAwards(guildId).catch(() => [] as LootAward[]),
      Promise.all(
        orderedWeeks.map(async (w) => {
          const resp = await fetchSrWeekReserves(guildId, w.id).catch(() => null);
          return {
            weekId: w.id,
            weekStart: w.weekStart,
            reserves: resp?.reserves ?? [],
          };
        }),
      ),
    ]).then(([nextAwards, nextHistory]) => {
      if (cancelled) return;
      setLootAwardsHistory(nextAwards.filter((a) => isCountedLootAward(a, weeks)));
      setHistoricalReservesByWeek(nextHistory);
      setHistoryLoadedForGuild(guildId);
    });
    return () => {
      cancelled = true;
    };
  }, [guildId, historyLoadedForGuild, showByBoss, weeks]);

  const lastDropByItemKey = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of lootAwardsHistory) {
      const key = a.itemName.trim().toLowerCase();
      const prev = map.get(key);
      if (!prev || a.awardedAt > prev) {
        map.set(key, a.awardedAt);
      }
    }
    return map;
  }, [lootAwardsHistory]);

  const dryStreakByCharAndItem = useMemo(() => {
    const map = new Map<string, number>();
    if (!activeWeek) return map;

    const sortedHistory = [...historicalReservesByWeek].sort((a, b) =>
      b.weekStart.localeCompare(a.weekStart),
    );
    // Track last date each player won each item so streak resets after a win
    const lastWinByCharItem = new Map<string, string>();
    for (const a of lootAwardsHistory) {
      const charKey = a.characterName.trim().toLowerCase();
      const itemKey = a.itemName.trim().toLowerCase();
      const k = `${charKey}|${itemKey}`;
      const prev = lastWinByCharItem.get(k);
      if (!prev || a.awardedAt > prev) {
        lastWinByCharItem.set(k, a.awardedAt.slice(0, 10));
      }
    }

    for (const r of reserves) {
      const charKey = r.characterName.trim().toLowerCase();
      const itemKey = r.itemName.trim().toLowerCase();
      const k = `${charKey}|${itemKey}`;
      const lastWinDate = lastWinByCharItem.get(k) ?? null;

      let streak = 0;
      for (const weekEntry of sortedHistory) {
        if (weekEntry.weekStart > activeWeek.weekStart) continue;
        if (lastWinDate && weekEntry.weekStart < lastWinDate) break;
        const reservedThatWeek = weekEntry.reserves.some(
          (hr) =>
            hr.characterName.trim().toLowerCase() === charKey &&
            hr.itemName.trim().toLowerCase() === itemKey,
        );
        if (reservedThatWeek) streak += 1;
        else if (weekEntry.weekId !== activeWeek.id) break;
      }
      if (streak > 0) map.set(k, streak);
    }
    return map;
  }, [activeWeek, historicalReservesByWeek, lootAwardsHistory, reserves]);

  const reservesByBoss = useMemo(() => {
    const bossMap = new Map<
      string,
      {
        bossName: string;
        totalReserves: number;
        itemsMap: Map<
          string,
          {
            itemId: number;
            itemName: string;
            lastDroppedAt: string | null;
            picks: Array<{
              reserve: NativeSoftReserve;
              blp: number;
              streak: number;
              classColor: string;
            }>;
          }
        >;
      }
    >();

    for (const r of reserves) {
      const bossName = r.bossName?.trim() || 'Unknown Boss';
      let bossEntry = bossMap.get(bossName);
      if (!bossEntry) {
        bossEntry = { bossName, totalReserves: 0, itemsMap: new Map() };
        bossMap.set(bossName, bossEntry);
      }
      bossEntry.totalReserves += 1;

      const itemKey = r.itemName.trim().toLowerCase();
      let itemEntry = bossEntry.itemsMap.get(itemKey);
      if (!itemEntry) {
        itemEntry = {
          itemId: r.itemId,
          itemName: r.itemName,
          lastDroppedAt: lastDropByItemKey.get(itemKey) ?? null,
          picks: [],
        };
        bossEntry.itemsMap.set(itemKey, itemEntry);
      }
      const cls = WOW_CLASSES[r.classId];
      const blp = blpByCharId.get(r.bnetCharacterId)?.bonusRoll ?? r.bonusRoll ?? 0;
      const streak =
        dryStreakByCharAndItem.get(
          `${r.characterName.trim().toLowerCase()}|${itemKey}`,
        ) ?? 0;
      itemEntry.picks.push({
        reserve: r,
        blp,
        streak,
        classColor: cls?.color ?? '#f2f3f5',
      });
    }

    return Array.from(bossMap.values())
      .sort((a, b) => a.bossName.localeCompare(b.bossName))
      .map((boss) => ({
        bossName: boss.bossName,
        totalReserves: boss.totalReserves,
        items: Array.from(boss.itemsMap.values())
          .map((item) => ({
            ...item,
            picks: [...item.picks].sort(
              (a, b) =>
                b.blp - a.blp ||
                b.streak - a.streak ||
                a.reserve.characterName.localeCompare(b.reserve.characterName),
            ),
          }))
          .sort(
            (a, b) =>
              b.picks.length - a.picks.length ||
              a.itemName.localeCompare(b.itemName),
          ),
      }));
  }, [blpByCharId, dryStreakByCharAndItem, lastDropByItemKey, reserves]);

  const myWeekReserves = useMemo(() => {
    if (!activeChar) return [];
    return reserves.filter((r) => r.bnetCharacterId === activeChar.bnet_character_id);
  }, [activeChar, reserves]);

  const myCountByItem = useMemo(() => {
    const map = new Map<number, NativeSoftReserve[]>();
    for (const r of myWeekReserves) {
      const list = map.get(r.itemId) ?? [];
      list.push(r);
      map.set(r.itemId, list);
    }
    return map;
  }, [myWeekReserves]);

  const totalCountByItem = useMemo(() => {
    const map = new Map<number, number>();
    if (reservesHidden) return map;
    for (const r of reserves) {
      map.set(r.itemId, (map.get(r.itemId) ?? 0) + 1);
    }
    return map;
  }, [reserves, reservesHidden]);

  const hardReservedSet = useMemo(
    () => new Set(activeWeek?.hardReservedItemIds ?? []),
    [activeWeek],
  );

  const catalogItems = useMemo(() => {
    if (!activeWeek) return [];
    return getFlatLootForRaids(activeWeek.enabledRaids);
  }, [activeWeek]);

  const availableBosses = useMemo(() => {
    const set = new Set<string>();
    for (const item of catalogItems) {
      if (raidFilter === 'all' || item.raidId === raidFilter) {
        set.add(item.bossName);
      }
    }
    return Array.from(set);
  }, [catalogItems, raidFilter]);

  const availableSlots = useMemo(() => {
    const set = new Set<string>();
    for (const item of catalogItems) {
      set.add(normalizeSlotCategory(item.slot));
    }
    return Array.from(set).sort();
  }, [catalogItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalogItems.filter((item) => {
      if (raidFilter !== 'all' && item.raidId !== raidFilter) return false;
      if (bossFilter !== 'all' && item.bossName !== bossFilter) return false;
      if (slotFilter !== 'all' && normalizeSlotCategory(item.slot) !== slotFilter) return false;
      if (q) {
        const hit =
          item.name.toLowerCase().includes(q) ||
          item.bossName.toLowerCase().includes(q) ||
          (item.armorType ?? '').toLowerCase().includes(q) ||
          String(item.id).includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [bossFilter, catalogItems, raidFilter, searchQuery, slotFilter]);

  const directSrUrl = useMemo(() => {
    if (typeof window === 'undefined' || !activeWeek) return '';
    const slug = getGuildRouteSlug(guildId);
    return `${window.location.origin}/g/${encodeURIComponent(slug)}?tab=sr&week=${encodeURIComponent(activeWeek.id)}`;
  }, [activeWeek, guildId]);

  const isWeekEffectivelyLocked = Boolean(
    activeWeek &&
      (activeWeek.locked ||
        (activeWeek.lockAt && nowMs >= new Date(activeWeek.lockAt).getTime())),
  );

  const activeWeekIndex = weeks.findIndex((w) => w.id === activeWeek?.id);

  const handleToggleRaid = async (raidId: string) => {
    if (!activeWeek) return;
    const curr = activeWeek.enabledRaids;
    const next = curr.includes(raidId)
      ? curr.filter((r) => r !== raidId)
      : [...curr, raidId];
    if (next.length === 0) {
      setActionError('At least one raid must stay enabled for the week.');
      return;
    }
    setActionError(null);
    try {
      await onUpdateWeek({ weekId: activeWeek.id, enabledRaids: next });
      if (raidFilter !== 'all' && !next.includes(raidFilter)) setRaidFilter('all');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update raids.');
    }
  };

  const handleToggleHardReserve = async (itemId: number, itemName: string) => {
    if (!activeWeek) return;
    setActionError(null);
    const exists = hardReservedSet.has(itemId);
    const nextIds = exists
      ? activeWeek.hardReservedItemIds.filter((id) => id !== itemId)
      : [...activeWeek.hardReservedItemIds, itemId];
    const nextMeta = { ...activeWeek.hardReserveMeta };
    if (exists) {
      delete nextMeta[String(itemId)];
    } else {
      nextMeta[String(itemId)] = { itemName };
    }
    try {
      await onUpdateWeek({
        weekId: activeWeek.id,
        hardReservedItemIds: nextIds,
        hardReserveMeta: nextMeta,
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to toggle Hard Reserve.');
    }
  };

  const handleExportGargul = async () => {
    if (!activeWeek) return;
    setActionError(null);
    try {
      const entries = reserves.map((r) => ({
        id: r.id,
        playerName: r.characterName,
        className: WOW_CLASSES[r.classId]?.name?.toLowerCase() ?? r.classId,
        itemId: r.itemId,
        itemName: r.itemName,
        boss: r.bossName,
        slot: r.slot,
        note: r.note ?? '',
        bonusRoll: blpByCharId.get(r.bnetCharacterId)?.bonusRoll ?? r.bonusRoll ?? 0,
      }));
      const bonusRollMap: Record<string, number> = {};
      for (const b of blpBalances) {
        if (b.bonusRoll > 0) {
          bonusRollMap[b.characterName] = b.bonusRoll;
        }
      }
      const hardReserves = activeWeek.hardReservedItemIds.map((id) => {
        const meta = activeWeek.hardReserveMeta[String(id)];
        return {
          id,
          for: meta?.recipient ?? '',
          note: meta?.note ?? '',
        };
      });
      const startSec = Math.floor(
        new Date(`${activeWeek.weekStart}T20:00:00Z`).getTime() / 1000,
      );
      const payload = buildSyntheticGargulPayload(entries, bonusRollMap, {
        id: activeWeek.id.replace(/-/g, '').slice(0, 8),
        instances: activeWeek.enabledRaids,
        maxReservesPerPlayer: activeWeek.maxReserves,
        hardReserves,
        hidden: activeWeek.hideReservesFromRaiders,
        raidStartsAt: Number.isFinite(startSec) ? startSec : Math.floor(Date.now() / 1000),
        note: `${guildName} — ${activeWeek.label}`,
      });
      const gargulString = await encodeGargulString(payload);
      await navigator.clipboard.writeText(gargulString);
      setCopiedGargul(true);
      setStatusMessage(
        `Copied Gargul v8 import string (${entries.length} SR${entries.length === 1 ? '' : 's'}, ${hardReserves.length} HR${hardReserves.length === 1 ? '' : 's'})!`,
      );
      setTimeout(() => setCopiedGargul(false), 2500);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not export Gargul string.');
    }
  };

  if (schemaMissing) {
    return (
      <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-5 text-sm text-amber-100">
        <div className="flex items-center gap-2 font-semibold">
          <AlertTriangle size={16} />
          Native Weekly Soft-Res SQL migration not applied yet
        </div>
        <p className="mt-1.5 text-xs text-amber-200/90">
          Run{' '}
          <code className="rounded bg-black/30 px-1.5 py-0.5">
            supabase/migrations/20261226234500_native_softres_loot_history.sql
          </code>{' '}
          in your Supabase SQL Editor to enable weekly Battle.net soft-reserves, +10 Bonus Rolls,
          and WoWAudit-style Loot History.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Week Switcher & Officer Create Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#2d2f36] bg-[#1e1f22] p-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={activeWeekIndex === -1 || activeWeekIndex >= weeks.length - 1}
            onClick={() => onSelectWeek(weeks[activeWeekIndex + 1].id)}
            className="rounded border border-[#2d2f36] bg-[#141517] p-1.5 text-[#b5bac1] hover:bg-[#2c2e36] hover:text-white disabled:opacity-35"
            title="Previous raid week"
          >
            <ChevronLeft size={14} />
          </button>

          {weeks.length > 0 ? (
            <select
              value={activeWeek?.id ?? ''}
              onChange={(e) => onSelectWeek(e.target.value)}
              className="rounded border border-[#2d2f36] bg-[#141517] px-3 py-1.5 text-xs font-semibold text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
            >
              {weeks.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.label}
                  {w.locked ? ' (Locked)' : ''}
                  {w.blpFinalizedAt ? ' ✓ Finalized' : ''}
                </option>
              ))}
            </select>
          ) : (
            <span className="px-2 text-xs text-[#949ba4]">No raid weeks created yet</span>
          )}

          <button
            type="button"
            disabled={activeWeekIndex <= 0}
            onClick={() => onSelectWeek(weeks[activeWeekIndex - 1].id)}
            className="rounded border border-[#2d2f36] bg-[#141517] p-1.5 text-[#b5bac1] hover:bg-[#2c2e36] hover:text-white disabled:opacity-35"
            title="Next raid week"
          >
            <ChevronRight size={14} />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeWeek && (
            <button
              type="button"
              onClick={async () => {
                if (!directSrUrl) return;
                await navigator.clipboard.writeText(directSrUrl);
                setCopiedLink(true);
                setStatusMessage(`Copied direct link: ${directSrUrl}`);
                setTimeout(() => setCopiedLink(false), 2000);
              }}
              className="inline-flex items-center gap-1.5 rounded border border-[#2d2f36] bg-[#25272d] px-2.5 py-1.5 text-xs font-medium text-[#f2f3f5] hover:bg-[#2c2e36]"
              title="Copy direct link to this week's Soft-Res page"
            >
              {copiedLink ? <Check size={13} className="text-[#6ee7a0]" /> : <Link2 size={13} />}
              {copiedLink ? 'Copied Link!' : 'Copy SR Link'}
            </button>
          )}
          {activeWeek && canEdit && (
            <>
              {hasDiscordWebhook && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setActionError(null);
                    try {
                      await onSendDiscordReminder(activeWeek.id);
                      setStatusMessage('Sent Soft-Res reminder ping to Discord!');
                    } catch (err) {
                      setActionError(
                        err instanceof Error ? err.message : 'Failed to send Discord reminder.',
                      );
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded border border-[#5865f2]/50 bg-[#5865f2]/15 px-2.5 py-1.5 text-xs font-medium text-[#c9cdfb] hover:bg-[#5865f2]/25 disabled:opacity-45"
                  title="Ping @raider role in Discord with the direct Soft-Res link"
                >
                  <Bell size={13} />
                  Discord Ping
                </button>
              )}
              {reserves.length === 0 && weeks.length > 1 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setActionError(null);
                    try {
                      const count = await onCarryOverPrevious(activeWeek.id);
                      setStatusMessage(`Carried over ${count} soft reserve(s) from last week!`);
                    } catch (err) {
                      setActionError(
                        err instanceof Error ? err.message : 'Failed to carry over SRs.',
                      );
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded border border-purple-500/45 bg-purple-500/15 px-2.5 py-1.5 text-xs font-medium text-purple-200 hover:bg-purple-500/25 disabled:opacity-45"
                >
                  <RefreshCw size={13} />
                  Carry Over Last Week
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setLockAtInput(toDatetimeLocalValue(activeWeek.lockAt));
                  setAutoEnabled(Boolean(guildProfile?.srAutoCreateEnabled));
                  setAutoCarryOver(guildProfile?.srCarryOverEnabled !== false);
                  setAutoRoleId(guildProfile?.srDiscordRoleId ?? '');
                  setAutoLockDay(guildProfile?.srDefaultLockDay ?? 2);
                  setAutoLockTime(guildProfile?.srDefaultLockTime ?? '20:00');
                  setAutoRaids(
                    guildProfile?.srDefaultEnabledRaids ?? ['hyjal-summit', 'onyxias-lair'],
                  );
                  setShowWeekSettings((v) => !v);
                }}
                className="inline-flex items-center gap-1.5 rounded border border-[#2d2f36] bg-[#25272d] px-2.5 py-1.5 text-xs font-medium text-[#f2f3f5] hover:bg-[#2c2e36]"
              >
                <Settings2 size={13} />
                Week Rules
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setActionError(null);
                  try {
                    await onUpdateWeek({ weekId: activeWeek.id, locked: !activeWeek.locked });
                  } catch (err) {
                    setActionError(err instanceof Error ? err.message : 'Failed to toggle lock.');
                  }
                }}
                className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1.5 text-xs font-medium ${
                  activeWeek.locked
                    ? 'border-amber-500/45 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                    : 'border-[#2d2f36] bg-[#25272d] text-[#f2f3f5] hover:bg-[#2c2e36]'
                }`}
              >
                {activeWeek.locked ? <Lock size={13} /> : <Unlock size={13} />}
                {activeWeek.locked ? 'Locked' : 'Lock Week'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setActionError(null);
                  try {
                    await onUpdateWeek({
                      weekId: activeWeek.id,
                      hideReservesFromRaiders: !activeWeek.hideReservesFromRaiders,
                    });
                  } catch (err) {
                    setActionError(
                      err instanceof Error ? err.message : 'Failed to toggle visibility.',
                    );
                  }
                }}
                className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1.5 text-xs font-medium ${
                  activeWeek.hideReservesFromRaiders
                    ? 'border-[#5865f2]/50 bg-[#5865f2]/15 text-[#c9cdfb]'
                    : 'border-[#2d2f36] bg-[#25272d] text-[#f2f3f5] hover:bg-[#2c2e36]'
                }`}
              >
                {activeWeek.hideReservesFromRaiders ? <EyeOff size={13} /> : <Eye size={13} />}
                {activeWeek.hideReservesFromRaiders ? 'Hidden from Raiders' : 'Visible to All'}
              </button>
              <button
                type="button"
                onClick={() => setShowBaselineImport((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded border border-[#2d2f36] bg-[#25272d] px-2.5 py-1.5 text-xs font-medium text-[#f2f3f5] hover:bg-[#2c2e36]"
                title="Import Softres.it / Gargul string straight into this raid week"
              >
                <Upload size={13} />
                Import SR String
              </button>
              <button
                type="button"
                disabled={reserves.length === 0}
                onClick={() => void handleExportGargul()}
                className="inline-flex items-center gap-1.5 rounded bg-[#5865f2] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#4752c4] disabled:opacity-45"
              >
                {copiedGargul ? <Check size={13} /> : <Download size={13} />}
                {copiedGargul ? 'Copied!' : 'Export Gargul'}
              </button>
            </>
          )}
          {canEdit && (
            <button
              type="button"
              onClick={() => setShowNewWeekForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded bg-[#23a559] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1e8e4c]"
            >
              <Plus size={13} />
              New Week
            </button>
          )}
        </div>
      </div>

      {(error || actionError) && (
        <div className="rounded border border-[#f23f42]/45 bg-[#f23f42]/10 p-2.5 text-xs text-[#fda4af]">
          {actionError ?? error}
        </div>
      )}
      {statusMessage && (
        <div className="flex items-center justify-between rounded border border-[#23a559]/45 bg-[#23a559]/10 p-2.5 text-xs text-[#6ee7a0]">
          <span>{statusMessage}</span>
          <button type="button" onClick={() => setStatusMessage(null)}>
            <X size={13} />
          </button>
        </div>
      )}

      {/* Officer Import Softres.it / Gargul String into Active Week */}
      {showBaselineImport && activeWeek && canEdit && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setActionError(null);
            setStatusMessage(null);
            try {
              const parsed = await parseSoftResInput(baselineInput);
              const reservesPayload = parsed.entries
                .filter((en) => Boolean(en.itemId))
                .map((en) => {
                  const meta = en.itemId ? FOREVER_ITEM_BY_ID.get(en.itemId) : undefined;
                  return {
                    character_name: en.playerName,
                    item_id: en.itemId!,
                    item_name: meta?.name ?? en.itemName,
                    raid_id: meta?.raidId ?? activeWeek.enabledRaids[0] ?? 'hyjal-summit',
                    boss_name: meta?.bossName ?? en.boss ?? 'Unknown Boss',
                    slot: meta ? normalizeSlotCategory(meta.slot) : en.slot ?? 'Other',
                    note: en.note,
                  };
                });

              const rawHrs = Array.isArray(parsed.rawGargulPayload?.hardreserves)
                ? (parsed.rawGargulPayload.hardreserves as Array<{
                    id?: number;
                    for?: string;
                    note?: string;
                  }>)
                : [];
              const hrIds: number[] = [];
              const hrMeta: Record<string, HardReserveMetaEntry> = {};
              for (const hr of rawHrs) {
                const idNum = Number(hr?.id);
                if (!Number.isFinite(idNum) || idNum <= 0) continue;
                hrIds.push(Math.round(idNum));
                const meta = FOREVER_ITEM_BY_ID.get(Math.round(idNum));
                hrMeta[String(Math.round(idNum))] = {
                  itemName: meta?.name ?? `Item #${Math.round(idNum)}`,
                  ...(hr.for ? { recipient: hr.for } : {}),
                  ...(hr.note ? { note: hr.note } : {}),
                };
              }

              const blpList = baselineImportBlp
                ? Object.entries(parsed.bonusRolls).map(([character_name, bonus_roll]) => ({
                    character_name,
                    bonus_roll,
                  }))
                : [];

              const res = await onImportBaseline({
                weekId: activeWeek.id,
                reserves: reservesPayload,
                hardReservedItemIds: hrIds.length > 0 ? hrIds : undefined,
                hardReserveMeta: hrIds.length > 0 ? hrMeta : undefined,
                bonusRolls: blpList,
                replaceExisting: baselineReplace,
              });
              setBaselineInput('');
              setShowBaselineImport(false);
              setStatusMessage(
                `Imported ${res.inserted} SR(s) into ${activeWeek.label}${hrIds.length > 0 ? ` · ${hrIds.length} HR(s)` : ''}${res.blp_updated > 0 ? ` · ${res.blp_updated} Bonus Roll(s)` : ''}${res.skipped > 0 ? ` · ${res.skipped} unmatched/skipped` : ''}.`,
              );
            } catch (err) {
              setActionError(
                err instanceof Error ? err.message : 'Failed to import Softres/Gargul string.',
              );
            }
          }}
          className="space-y-2.5 rounded-lg border border-[#2d2f36] bg-[#141517] p-4 text-xs"
        >
          <div className="font-semibold text-[#f2f3f5]">
            Import Softres.it / Gargul String into {activeWeek.label}
          </div>
          <p className="text-[11px] text-[#949ba4]">
            Paste your Softres.it Gargul export string (e.g. from Dec 22nd) to seed this week&apos;s
            soft reserves, hard reserves, and +10 Bonus Rolls as your carry-over baseline.
          </p>
          <textarea
            value={baselineInput}
            onChange={(e) => setBaselineInput(e.target.value)}
            rows={4}
            placeholder="Paste eNqt... Gargul export string, JSON, or CSV here"
            className="w-full rounded border border-[#2d2f36] bg-[#1e1f22] p-2.5 font-mono text-[11px] text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
          />
          <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#dbdee1]">
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={baselineImportBlp}
                onChange={(e) => setBaselineImportBlp(e.target.checked)}
              />
              Also import +10 Bonus Rolls into guild balances
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={baselineReplace}
                onChange={(e) => setBaselineReplace(e.target.checked)}
              />
              Replace existing SRs in this week
            </label>
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={busy || !baselineInput.trim()}
              className="rounded bg-[#5865f2] px-3 py-1.5 font-semibold text-white hover:bg-[#4752c4] disabled:opacity-50"
            >
              {busy ? 'Importing...' : 'Import Baseline'}
            </button>
            <button
              type="button"
              onClick={() => setShowBaselineImport(false)}
              className="rounded border border-[#2d2f36] bg-[#25272d] px-3 py-1.5 text-[#dbdee1] hover:bg-[#2c2e36]"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* New Raid Week Form */}
      {showNewWeekForm && canEdit && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setActionError(null);
            if (newEnabledRaids.length === 0) {
              setActionError('Select at least one raid.');
              return;
            }
            try {
              await onCreateWeek({
                label: newLabel.trim() || formatWeekLabel(newWeekStart),
                weekStart: newWeekStart,
                maxReserves: newMaxSr,
                allowDoubleReserve: newDoubleRes,
                enabledRaids: newEnabledRaids,
                hideReservesFromRaiders: newHideFromRaiders,
                blpBonusAmount: newBlpAmount,
              });
              setShowNewWeekForm(false);
              setStatusMessage('Created new raid week!');
            } catch (err) {
              setActionError(err instanceof Error ? err.message : 'Failed to create week.');
            }
          }}
          className="space-y-3 rounded-lg border border-[#2d2f36] bg-[#141517] p-4 text-xs"
        >
          <div className="font-semibold text-[#f2f3f5]">Create Weekly Soft-Res Session</div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <input
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="e.g. Week of Dec 29, 2026"
              className="rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-[#f2f3f5]"
            />
            <input
              type="date"
              value={newWeekStart}
              onChange={(e) => {
                setNewWeekStart(e.target.value);
                setNewLabel(formatWeekLabel(e.target.value));
              }}
              className="rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-[#f2f3f5]"
            />
            <div className="flex items-center gap-2">
              <select
                value={newMaxSr}
                onChange={(e) => setNewMaxSr(Number(e.target.value))}
                className="flex-1 rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-[#f2f3f5]"
              >
                <option value={1}>1 SR / week</option>
                <option value={2}>2 SR / week</option>
                <option value={3}>3 SR / week</option>
              </select>
              <label className="flex items-center gap-1 text-[11px] text-[#b5bac1]">
                +BLP
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={newBlpAmount}
                  onChange={(e) => setNewBlpAmount(Number(e.target.value) || 0)}
                  className="w-14 rounded border border-[#2d2f36] bg-[#1e1f22] px-2 py-1 text-[#f2f3f5]"
                />
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-[#b5bac1]">Enabled Raids:</span>
            {FOREVER_RAID_LOOT_CATALOG.map((r) => {
              const checked = newEnabledRaids.includes(r.id);
              return (
                <label
                  key={r.id}
                  className={`flex cursor-pointer items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] ${
                    checked
                      ? 'border-[#5865f2] bg-[#5865f2]/20 text-[#f2f3f5]'
                      : 'border-[#2d2f36] bg-[#1e1f22] text-[#949ba4]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setNewEnabledRaids((curr) =>
                        curr.includes(r.id) ? curr.filter((x) => x !== r.id) : [...curr, r.id],
                      )
                    }
                  />
                  {r.name} ({r.size}m)
                </label>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#dbdee1]">
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={newDoubleRes}
                onChange={(e) => setNewDoubleRes(e.target.checked)}
              />
              Allow Double-Reserving same item
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={newHideFromRaiders}
                onChange={(e) => setNewHideFromRaiders(e.target.checked)}
              />
              Hide other players&apos; SRs from raiders
            </label>
          </div>

          <div className="flex gap-2">
            <button
              type="submit"
              disabled={busy}
              className="rounded bg-[#23a559] px-3 py-1.5 font-semibold text-white hover:bg-[#1e8e4c] disabled:opacity-50"
            >
              Create Week
            </button>
            <button
              type="button"
              onClick={() => setShowNewWeekForm(false)}
              className="rounded border border-[#2d2f36] bg-[#25272d] px-3 py-1.5 text-[#dbdee1] hover:bg-[#2c2e36]"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Officer Week Rules Panel */}
      {showWeekSettings && activeWeek && canEdit && (
        <div className="space-y-3 rounded-lg border border-[#2d2f36] bg-[#141517] p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[#f2f3f5]">
              Rules for {activeWeek.label}
            </span>
            <div className="flex items-center gap-2">
              {!activeWeek.blpFinalizedAt && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    if (
                      !window.confirm(
                        `Finalize ${activeWeek.label}?\n\n• Anyone who won an SR item (Hyjal) resets to 0.\n• Anyone who attended with 0 MS/SR Hyjal loot gets +${activeWeek.blpBonusAmount} Bonus Roll (OS doesn't block BLP).\n• Anyone with MS only stays unchanged.\n\nThis also locks the week.`,
                      )
                    ) {
                      return;
                    }
                    setActionError(null);
                    try {
                      const res = await onFinalizeWeekBlp(activeWeek.id);
                      setStatusMessage(
                        `Bonus Rolls updated! ${res.boosted_count} got +${res.bonus_amount} · ${res.reset_count} reset to 0 · ${res.unchanged_count} unchanged.`,
                      );
                    } catch (err) {
                      setActionError(
                        err instanceof Error ? err.message : 'Failed to finalize week.',
                      );
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded bg-purple-600 px-2.5 py-1.5 font-semibold text-white hover:bg-purple-500 disabled:opacity-50"
                >
                  <Award size={12} />
                  Finalize Week &amp; Update +{activeWeek.blpBonusAmount} Bonus Rolls
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  if (!window.confirm(`Delete "${activeWeek.label}" and all its SRs?`)) return;
                  try {
                    await onDeleteWeek(activeWeek.id);
                    setShowWeekSettings(false);
                  } catch (err) {
                    setActionError(err instanceof Error ? err.message : 'Failed to delete week.');
                  }
                }}
                className="inline-flex items-center gap-1 rounded border border-[#f23f42]/45 bg-[#f23f42]/10 px-2.5 py-1.5 text-[#fda4af] hover:bg-[#f23f42]/20"
              >
                <Trash2 size={12} />
                Delete Week
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              value={activeWeek.maxReserves}
              onChange={(e) =>
                void onUpdateWeek({ weekId: activeWeek.id, maxReserves: Number(e.target.value) })
              }
              className="rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1 text-[#f2f3f5]"
            >
              <option value={1}>1 SR / week</option>
              <option value={2}>2 SR / week</option>
              <option value={3}>3 SR / week</option>
            </select>

            <label className="flex cursor-pointer items-center gap-1.5 text-[#dbdee1]">
              <input
                type="checkbox"
                checked={activeWeek.allowDoubleReserve}
                onChange={(e) =>
                  void onUpdateWeek({
                    weekId: activeWeek.id,
                    allowDoubleReserve: e.target.checked,
                  })
                }
              />
              Allow Double Reserve
            </label>

            <div className="flex flex-wrap items-center gap-1.5">
              {FOREVER_RAID_LOOT_CATALOG.map((r) => {
                const enabled = activeWeek.enabledRaids.includes(r.id);
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => void handleToggleRaid(r.id)}
                    className={`rounded border px-2 py-1 text-[11px] font-medium ${
                      enabled
                        ? 'border-[#5865f2] bg-[#5865f2]/20 text-[#f2f3f5]'
                        : 'border-[#2d2f36] bg-[#1e1f22] text-[#949ba4]'
                    }`}
                  >
                    {enabled ? '✓ ' : ''}
                    {r.name}
                  </button>
                );
              })}
            </div>
          </div>
          <p className="text-[11px] text-[#949ba4]">
            Tip: Click <strong>HR</strong> on any item in the loot list below to Hard Reserve it
            (blocks players from reserving it).
          </p>

          {/* Per-Week Auto-Lock Time */}
          <div className="flex flex-wrap items-center gap-2 border-t border-[#2d2f36] pt-3">
            <Clock size={13} className="text-[#5865f2]" />
            <span className="font-semibold text-[#f2f3f5]">Auto-Lock at Raid Time:</span>
            <input
              type="datetime-local"
              value={lockAtInput}
              onChange={(e) => setLockAtInput(e.target.value)}
              className="rounded border border-[#2d2f36] bg-[#1e1f22] px-2 py-1 text-xs text-[#f2f3f5]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setActionError(null);
                try {
                  const iso = lockAtInput ? new Date(lockAtInput).toISOString() : null;
                  await onSetWeekLockAt(activeWeek.id, iso);
                  setStatusMessage(iso ? 'Saved auto-lock raid time!' : 'Cleared auto-lock time.');
                } catch (err) {
                  setActionError(
                    err instanceof Error ? err.message : 'Failed to save lock time.',
                  );
                }
              }}
              className="rounded bg-[#5865f2] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#4752c4] disabled:opacity-50"
            >
              Save Lock Time
            </button>
            {activeWeek.lockAt && (
              <button
                type="button"
                onClick={async () => {
                  setLockAtInput('');
                  await onSetWeekLockAt(activeWeek.id, null);
                  setStatusMessage('Cleared auto-lock time.');
                }}
                className="rounded border border-[#2d2f36] bg-[#25272d] px-2 py-1 text-[11px] text-[#b5bac1] hover:text-white"
              >
                Clear
              </button>
            )}
          </div>

          {/* Weekly Tuesday Auto-Create, Carry-Over & Discord @Role Ping */}
          <div className="space-y-2 border-t border-[#2d2f36] pt-3">
            <div className="font-semibold text-[#f2f3f5]">
              Tuesday Auto-Rollover &amp; Discord Ping
            </div>
            <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#dbdee1]">
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={autoEnabled}
                  onChange={(e) => setAutoEnabled(e.target.checked)}
                />
                Auto-create new week every Tuesday
              </label>
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={autoCarryOver}
                  onChange={(e) => setAutoCarryOver(e.target.checked)}
                />
                Carry over previous week&apos;s Soft-Reserves
              </label>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                type="text"
                value={autoRoleId}
                onChange={(e) => setAutoRoleId(e.target.value)}
                placeholder="Discord Role ID for @Raider ping"
                className="rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-[11px] text-[#f2f3f5]"
              />
              <select
                value={autoLockDay}
                onChange={(e) => setAutoLockDay(Number(e.target.value))}
                className="rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-[11px] text-[#f2f3f5]"
              >
                <option value={2}>Locks Tuesday</option>
                <option value={3}>Locks Wednesday</option>
                <option value={4}>Locks Thursday</option>
                <option value={5}>Locks Friday</option>
                <option value={6}>Locks Saturday</option>
                <option value={0}>Locks Sunday</option>
                <option value={1}>Locks Monday</option>
              </select>
              <input
                type="time"
                value={autoLockTime}
                onChange={(e) => setAutoLockTime(e.target.value)}
                className="rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-[11px] text-[#f2f3f5]"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-[#949ba4]">Default Raids:</span>
              {FOREVER_RAID_LOOT_CATALOG.map((r) => {
                const checked = autoRaids.includes(r.id);
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() =>
                      setAutoRaids((curr) =>
                        curr.includes(r.id) ? curr.filter((x) => x !== r.id) : [...curr, r.id],
                      )
                    }
                    className={`rounded border px-2 py-0.5 text-[10px] ${
                      checked
                        ? 'border-[#5865f2] bg-[#5865f2]/20 text-[#f2f3f5]'
                        : 'border-[#2d2f36] bg-[#1e1f22] text-[#949ba4]'
                    }`}
                  >
                    {checked ? '✓ ' : ''}
                    {r.name}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setActionError(null);
                try {
                  await onSaveAutomation({
                    autoCreateEnabled: autoEnabled,
                    carryOverEnabled: autoCarryOver,
                    discordRoleId: autoRoleId.trim(),
                    defaultLockDay: autoLockDay,
                    defaultLockTime: autoLockTime,
                    defaultEnabledRaids: autoRaids.length > 0 ? autoRaids : ['hyjal-summit'],
                  });
                  setStatusMessage('Saved weekly Tuesday auto-rollover settings!');
                } catch (err) {
                  setActionError(
                    err instanceof Error ? err.message : 'Failed to save automation settings.',
                  );
                }
              }}
              className="rounded bg-[#23a559] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1e8e4c] disabled:opacity-50"
            >
              Save Automation Settings
            </button>
          </div>
        </div>
      )}

      {!activeWeek ? (
        <div className="rounded-lg border border-dashed border-[#2d2f36] bg-[#1e1f22]/50 p-10 text-center text-sm text-[#949ba4]">
          {canEdit
            ? 'Click "New Week" above to open your first weekly Soft-Res session.'
            : 'No weekly Soft-Res session is open yet. Check back once an officer opens this week!'}
        </div>
      ) : (
        <>
          {/* Active Week Status Pills */}
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="rounded bg-[#5865f2]/20 px-2 py-1 font-semibold text-[#c9cdfb]">
              {activeWeek.maxReserves} SR / week
            </span>
            <span className="rounded bg-[#25272d] px-2 py-1 text-[#dbdee1]">
              {activeWeek.allowDoubleReserve ? 'Double-Res Allowed' : 'No Double-Res'}
            </span>
            <span className="rounded bg-purple-500/20 px-2 py-1 font-medium text-purple-200">
              +{activeWeek.blpBonusAmount} Bonus Roll (0 MS/SR loot week)
            </span>
            {activeWeek.enabledRaids.map((rid) => {
              const found = FOREVER_RAID_LOOT_CATALOG.find((r) => r.id === rid);
              return (
                <span
                  key={rid}
                  className="rounded border border-[#2d2f36] bg-[#141517] px-2 py-1 text-[#b5bac1]"
                >
                  {found?.name ?? rid}
                </span>
              );
            })}
            {activeWeek.hardReservedItemIds.length > 0 && (
              <span className="rounded bg-amber-500/20 px-2 py-1 font-medium text-amber-200">
                {activeWeek.hardReservedItemIds.length} Hard Reserved
              </span>
            )}
            {activeWeek.lockAt && (
              <span
                className={`inline-flex items-center gap-1 rounded px-2 py-1 font-medium ${
                  isWeekEffectivelyLocked
                    ? 'bg-[#f23f42]/20 text-[#fda4af]'
                    : 'bg-[#141517] text-[#dbdee1]'
                }`}
              >
                <Clock size={11} />
                {isWeekEffectivelyLocked ? 'Auto-Locked' : 'Locks'}{' '}
                {new Date(activeWeek.lockAt).toLocaleString('en-US', {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                  hour: 'numeric',
                  minute: '2-digit',
                })}
              </span>
            )}
            {activeWeek.blpFinalizedAt && (
              <span className="rounded bg-[#23a559]/20 px-2 py-1 font-semibold text-[#6ee7a0]">
                ✓ Bonus Rolls Finalized
              </span>
            )}
          </div>

          {/* Visible Hard Reserves Summary */}
          {activeWeek.hardReservedItemIds.length > 0 && (
            <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs">
              <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-amber-200">
                <Lock size={13} />
                Hard Reserved This Week (cannot be soft reserved)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activeWeek.hardReservedItemIds.map((id) => {
                  const meta = activeWeek.hardReserveMeta[String(id)];
                  const itemLabel = meta?.itemName || `Item #${id}`;
                  return (
                    <span
                      key={id}
                      className="inline-flex items-center gap-1.5 rounded border border-amber-500/40 bg-[#141517] px-2 py-1 text-[11px] text-amber-100"
                    >
                      <a
                        href={`https://www.wowhead.com/forever/item=${id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="font-medium hover:underline"
                      >
                        {itemLabel}
                      </a>
                      {meta?.recipient && (
                        <span className="text-[10px] text-amber-300/80">→ {meta.recipient}</span>
                      )}
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => void handleToggleHardReserve(id, itemLabel)}
                          className="text-amber-300 hover:text-white"
                          title="Remove Hard Reserve"
                        >
                          <X size={11} />
                        </button>
                      )}
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {/* Player Battle.net Selection Card */}
          <div className="rounded-lg border border-[#2d2f36] bg-[#1e1f22] p-3.5 text-xs">
            {!bnetStatus?.linked && !(canEdit && selectableChars.length > 0) ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-[#dbdee1]">
                  <ShieldCheck size={16} className="text-[#0074e0]" />
                  <span>
                    Sign in with <strong>Battle.net</strong> to reserve loot for your verified{' '}
                    {guildName} character(s).
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void onBnetSignIn()}
                  className="inline-flex items-center gap-1.5 rounded bg-[#0074e0] px-3 py-1.5 font-semibold text-white hover:bg-[#0062bd]"
                >
                  <ShieldCheck size={13} />
                  Sign in with Battle.net
                </button>
              </div>
            ) : selectableChars.length === 0 ? (
              <div className="text-[#b5bac1]">
                Signed in as <strong className="text-[#f2f3f5]">{bnetStatus?.battletag}</strong>, but
                no characters matched the latest guild roster snapshot. Ask an officer to click{' '}
                <strong>Sync Blizzard Roster</strong>.
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-[#949ba4]">Reserving as:</span>
                  <select
                    value={activeChar?.bnet_character_id ?? ''}
                    onChange={(e) => setSelectedCharId(Number(e.target.value))}
                    style={{ colorScheme: 'dark' }}
                    className="rounded border border-[#2d2f36] bg-[#141517] px-2.5 py-1.5 font-semibold text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                  >
                    {myChars.length > 0 && (
                      <optgroup label={canEdit ? 'Your Characters' : 'Characters'}>
                        {myChars.map((ch) => (
                          <option
                            key={ch.bnet_character_id}
                            value={ch.bnet_character_id}
                            className="bg-[#141517] text-[#f2f3f5]"
                          >
                            {ch.display_name} (Lv {ch.level})
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {canEdit && otherGuildChars.length > 0 && (
                      <optgroup label="Other Guild Members (Officer Override)">
                        {otherGuildChars.map((ch) => (
                          <option
                            key={ch.bnet_character_id}
                            value={ch.bnet_character_id}
                            className="bg-[#141517] text-[#f2f3f5]"
                          >
                            {ch.display_name}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                  {activeChar && (
                    <>
                      <span className="rounded bg-purple-500/20 px-2 py-1 font-semibold text-purple-200">
                        +
                        {blpByCharId.get(activeChar.bnet_character_id)?.bonusRoll ?? 0} Bonus Roll
                      </span>
                      <span
                        className={`rounded px-2 py-1 font-semibold ${
                          myWeekReserves.length >= activeWeek.maxReserves
                            ? 'bg-[#23a559]/20 text-[#6ee7a0]'
                            : 'bg-amber-500/20 text-amber-200'
                        }`}
                      >
                        {myWeekReserves.length} / {activeWeek.maxReserves} Selected
                      </span>
                      {isReservingForOther && (
                        <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-1 text-[11px] font-medium text-amber-200">
                          Officer note: &quot;Reserved by {defaultMyMainChar?.display_name ?? officerName ?? 'Officer'}&quot;
                        </span>
                      )}
                    </>
                  )}
                </div>

                {myWeekReserves.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {myWeekReserves.map((r) => (
                      <span
                        key={r.id}
                        className="inline-flex items-center gap-1.5 rounded border border-purple-500/40 bg-purple-500/15 px-2 py-1 text-[11px] text-purple-100"
                      >
                        <span>{r.itemName}</span>
                        {(canEdit || !isWeekEffectivelyLocked) && (
                          <button
                            type="button"
                            onClick={() =>
                              void (canEdit
                                ? onOfficerDeleteReserve(r.id)
                                : onDeleteMyReserve(r.id))
                            }
                            className="text-purple-300 hover:text-white"
                            title="Remove soft reserve"
                          >
                            <X size={11} />
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Loot Catalog Picker */}
            <div className="space-y-3 rounded-lg border border-[#2d2f36] bg-[#1e1f22] p-3.5 lg:col-span-7">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[160px] flex-1">
                  <Search
                    size={13}
                    className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#949ba4]"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search item, boss, armor type, or ID..."
                    className="w-full rounded border border-[#2d2f36] bg-[#141517] py-1.5 pl-8 pr-2.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                  />
                </div>
                <select
                  value={raidFilter}
                  onChange={(e) => {
                    setRaidFilter(e.target.value);
                    setBossFilter('all');
                  }}
                  className="rounded border border-[#2d2f36] bg-[#141517] px-2 py-1.5 text-xs text-[#f2f3f5]"
                >
                  <option value="all">All Enabled Raids</option>
                  {FOREVER_RAID_LOOT_CATALOG.filter((r) =>
                    activeWeek.enabledRaids.includes(r.id),
                  ).map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
                <select
                  value={bossFilter}
                  onChange={(e) => setBossFilter(e.target.value)}
                  className="rounded border border-[#2d2f36] bg-[#141517] px-2 py-1.5 text-xs text-[#f2f3f5]"
                >
                  <option value="all">All Bosses</option>
                  {availableBosses.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
                <select
                  value={slotFilter}
                  onChange={(e) => setSlotFilter(e.target.value)}
                  className="rounded border border-[#2d2f36] bg-[#141517] px-2 py-1.5 text-xs text-[#f2f3f5]"
                >
                  <option value="all">All Slots</option>
                  {availableSlots.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div className="max-h-[520px] space-y-1 overflow-y-auto pr-1">
                {filteredItems.map((item) => {
                  const isHr = hardReservedSet.has(item.id);
                  const myPicks = myCountByItem.get(item.id) ?? [];
                  const totalPicks = totalCountByItem.get(item.id) ?? 0;
                  const canReserveMore =
                    Boolean(activeChar) &&
                    (!isWeekEffectivelyLocked || isReservingForOther || canEdit) &&
                    !isHr &&
                    myWeekReserves.length < activeWeek.maxReserves &&
                    (activeWeek.allowDoubleReserve || myPicks.length === 0);

                  return (
                    <div
                      key={`${item.raidId}-${item.bossName}-${item.id}`}
                      className={`flex items-center justify-between gap-2 rounded border px-2.5 py-2 text-xs ${
                        isHr
                          ? 'border-amber-500/35 bg-amber-500/5'
                          : myPicks.length > 0
                            ? 'border-purple-500/45 bg-purple-500/10'
                            : 'border-[#2d2f36]/70 bg-[#141517]/70 hover:bg-[#25272d]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <a
                            href={`https://www.wowhead.com/forever/item=${item.id}`}
                            target="_blank"
                            rel="noreferrer"
                            className="truncate font-semibold text-[#c084fc] hover:underline"
                          >
                            {item.name}
                          </a>
                          {item.isToken && (
                            <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-200">
                              Token
                            </span>
                          )}
                          {isHr && (
                            <span className="rounded bg-amber-500/25 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                              HR
                            </span>
                          )}
                          {myPicks.length > 0 && (
                            <span className="rounded bg-purple-500/30 px-1.5 py-0.5 text-[10px] font-bold text-purple-100">
                              {myPicks.length > 1 ? `${myPicks.length}× Reserved` : 'Reserved'}
                            </span>
                          )}
                          {!reservesHidden && totalPicks > 0 && (
                            <span className="rounded bg-[#25272d] px-1.5 py-0.5 text-[10px] text-[#949ba4]">
                              {totalPicks} SR
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[10px] text-[#949ba4]">
                          {item.bossName} · {item.raidName} · {normalizeSlotCategory(item.slot)}
                          {item.armorType ? ` (${item.armorType})` : ''} · #{item.id}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => void handleToggleHardReserve(item.id, item.name)}
                            className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[10px] font-semibold ${
                              isHr
                                ? 'border-amber-500/60 bg-amber-500/25 text-amber-100'
                                : 'border-[#2d2f36] bg-[#1e1f22] text-[#b5bac1] hover:border-amber-500/40 hover:text-amber-200'
                            }`}
                            title={isHr ? 'Remove Hard Reserve' : 'Hard Reserve this item'}
                          >
                            <Lock size={11} />
                            {isHr ? 'Un-HR' : 'HR'}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={!canReserveMore || busy}
                          onClick={async () => {
                            if (!activeChar) return;
                            setActionError(null);
                            try {
                              const payload = {
                                bnetCharacterId: activeChar.bnet_character_id,
                                raidId: item.raidId,
                                bossName: item.bossName,
                                itemId: item.id,
                                itemName: item.name,
                                slot: normalizeSlotCategory(item.slot),
                              };
                              if (
                                canEdit &&
                                onOfficerSubmitReserve &&
                                (isReservingForOther || isWeekEffectivelyLocked)
                              ) {
                                await onOfficerSubmitReserve(payload);
                              } else {
                                await onSubmitMyReserve(payload);
                              }
                            } catch (err) {
                              setActionError(
                                err instanceof Error ? err.message : 'Could not reserve item.',
                              );
                            }
                          }}
                          className="rounded bg-purple-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-purple-500 disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          {isHr ? 'HR' : 'SR'}
                        </button>
                      </div>
                    </div>
                  );
                })}
                {filteredItems.length === 0 && (
                  <p className="py-8 text-center text-xs text-[#949ba4]">
                    No items match your filters.
                  </p>
                )}
              </div>
            </div>

            {/* Submitted Reserves Summary */}
            <div className="space-y-2.5 rounded-lg border border-[#2d2f36] bg-[#1e1f22] p-3.5 lg:col-span-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#b5bac1]">
                  {reservesHidden
                    ? 'Your Reserves (Others Hidden)'
                    : `Submitted Reserves (${reserves.length})`}
                </h3>
                <div className="flex items-center gap-2">
                  {reservesResponse && reservesHidden && (
                    <span className="text-[11px] text-[#949ba4]">
                      {reservesResponse.total_count} total guild picks
                    </span>
                  )}
                  {canEdit && !reservesHidden && (
                    <div className="inline-flex rounded-md border border-[#2d2f36] bg-[#141517] p-0.5 text-[10px] font-semibold">
                      <button
                        type="button"
                        onClick={() => setReservesViewMode('list')}
                        className={`rounded px-2 py-0.5 transition-colors ${
                          reservesViewMode === 'list'
                            ? 'bg-[#5865f2] text-white'
                            : 'text-[#949ba4] hover:text-white'
                        }`}
                      >
                        List
                      </button>
                      <button
                        type="button"
                        onClick={() => setReservesViewMode('boss')}
                        className={`rounded px-2 py-0.5 transition-colors ${
                          reservesViewMode === 'boss'
                            ? 'bg-[#5865f2] text-white'
                            : 'text-[#949ba4] hover:text-white'
                        }`}
                      >
                        By Boss
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {reservesHidden && (
                <div className="rounded border border-[#5865f2]/35 bg-[#5865f2]/10 p-2.5 text-[11px] text-[#c9cdfb]">
                  <EyeOff size={12} className="mr-1 inline" />
                  Officers have hidden other players&apos; soft reserves until lock/reveal so picks
                  stay blind.
                </div>
              )}

              {showByBoss ? (
                <div className="max-h-[480px] space-y-2.5 overflow-y-auto pr-1">
                  {reservesByBoss.map((boss) => (
                    <div
                      key={boss.bossName}
                      className="overflow-hidden rounded-lg border border-[#2d2f36]/80 bg-[#141517]/75"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-[#2d2f36]/60 bg-[#1a1b1f] px-2.5 py-1.5">
                        <span className="truncate text-[11px] font-bold uppercase tracking-wide text-[#dbdee1]">
                          {boss.bossName}
                        </span>
                        <span className="shrink-0 rounded-full bg-[#25272d] px-2 py-0.5 text-[10px] font-semibold tabular-nums text-[#b5bac1]">
                          {boss.totalReserves} SR
                        </span>
                      </div>

                      <div className="divide-y divide-[#2d2f36]/45">
                        {boss.items.map((item) => {
                          const contested = item.picks.length >= 2;
                          return (
                            <div
                              key={`${boss.bossName}-${item.itemName}`}
                              className="space-y-1.5 px-2.5 py-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <a
                                  href={`https://www.wowhead.com/forever/item=${item.itemId}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="min-w-0 truncate text-xs font-semibold text-[#c084fc] hover:underline"
                                >
                                  {item.itemName}
                                </a>
                                <div className="flex shrink-0 items-center gap-1.5">
                                  {historyLoadedForGuild === guildId && (
                                    <span
                                      className="rounded border border-[#2d2f36]/70 bg-[#141517] px-1.5 py-0.5 text-[9px] font-medium text-[#949ba4]"
                                      title="Last recorded Hyjal Summit drop in Loot History"
                                    >
                                      {item.lastDroppedAt
                                        ? `Last drop ${new Date(item.lastDroppedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`
                                        : 'No drop logged'}
                                    </span>
                                  )}
                                  <span
                                    className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                                      contested
                                        ? 'border-amber-500/45 bg-amber-500/20 text-amber-200'
                                        : 'border-[#2d2f36] bg-[#1e1f22] text-[#b5bac1]'
                                    }`}
                                  >
                                    {item.picks.length} SR
                                  </span>
                                </div>
                              </div>

                              <div className="flex flex-wrap gap-1">
                                {item.picks.map((pick) => (
                                  <span
                                    key={pick.reserve.id}
                                    className="group inline-flex items-center gap-1 rounded border border-[#2d2f36]/80 bg-[#1e1f22] py-0.5 pl-2 pr-1 text-[11px]"
                                    title={pick.reserve.note ?? undefined}
                                  >
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openCharacterProfile({
                                          name: pick.reserve.characterName,
                                          bnetCharacterId: pick.reserve.bnetCharacterId,
                                          classId: pick.reserve.classId,
                                        })
                                      }
                                      className="font-semibold hover:underline"
                                      style={{ color: pick.classColor }}
                                    >
                                      {pick.reserve.characterName}
                                    </button>
                                    <span
                                      className={`rounded px-1 py-0.25 text-[9px] font-bold tabular-nums ${
                                        pick.blp > 0
                                          ? 'bg-purple-500/25 text-purple-200'
                                          : 'bg-[#141517] text-[#7c828d]'
                                      }`}
                                    >
                                      +{pick.blp}
                                    </span>
                                    {pick.streak >= 2 && (
                                      <span
                                        className="rounded bg-amber-500/20 px-1 py-0.25 text-[9px] font-bold tabular-nums text-amber-300"
                                        title={`Reserved ${pick.streak} weeks in a row without winning`}
                                      >
                                        {pick.streak}w
                                      </span>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => void onOfficerDeleteReserve(pick.reserve.id)}
                                      className="rounded p-0.5 text-[#949ba4] opacity-0 transition-opacity hover:bg-[#2c2e36] hover:text-[#fda4af] focus:opacity-100 group-hover:opacity-100"
                                      title={`Remove ${pick.reserve.characterName}'s reserve`}
                                      aria-label={`Remove ${pick.reserve.characterName}'s reserve`}
                                    >
                                      <X size={10} />
                                    </button>
                                  </span>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                  {reservesByBoss.length === 0 && (
                    <p className="py-8 text-center text-xs text-[#949ba4]">
                      No soft reserves submitted for this week yet.
                    </p>
                  )}
                </div>
              ) : (
              <div className="max-h-[480px] space-y-1.5 overflow-y-auto pr-1">
                {reserves.map((r) => {
                  const cls = WOW_CLASSES[r.classId];
                  const isMine = myChars.some(
                    (c) => c.bnet_character_id === r.bnetCharacterId,
                  );
                  const blp = blpByCharId.get(r.bnetCharacterId)?.bonusRoll ?? r.bonusRoll ?? 0;
                  return (
                    <div
                      key={r.id}
                      className="flex items-center justify-between gap-2 rounded border border-[#2d2f36]/70 bg-[#141517]/70 px-2.5 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              openCharacterProfile({
                                name: r.characterName,
                                bnetCharacterId: r.bnetCharacterId,
                                classId: r.classId,
                              })
                            }
                            className="font-semibold hover:underline"
                            style={{ color: cls?.color ?? '#f2f3f5' }}
                          >
                            {r.characterName}
                          </button>
                          {blp > 0 && (
                            <span className="rounded bg-purple-500/20 px-1.5 py-0.5 text-[10px] font-bold text-purple-200">
                              +{blp}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-[#dbdee1]">
                          <a
                            href={`https://www.wowhead.com/forever/item=${r.itemId}`}
                            target="_blank"
                            rel="noreferrer"
                            className="hover:underline"
                          >
                            {r.itemName}
                          </a>
                          <span className="text-[10px] text-[#949ba4]">· {r.bossName}</span>
                        </div>
                        {r.note && (
                          <div className="mt-0.5 text-[10px] italic text-amber-200/80">
                            {r.note}
                          </div>
                        )}
                      </div>

                      {(canEdit || (isMine && !isWeekEffectivelyLocked)) && (
                        <button
                          type="button"
                          onClick={() =>
                            void (canEdit
                              ? onOfficerDeleteReserve(r.id)
                              : onDeleteMyReserve(r.id))
                          }
                          className="rounded p-1 text-[#949ba4] hover:bg-[#2c2e36] hover:text-[#fda4af]"
                          title="Remove reserve"
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  );
                })}
                {reserves.length === 0 && (
                  <p className="py-8 text-center text-xs text-[#949ba4]">
                    {reservesHidden
                      ? 'You have not reserved any items for this week yet.'
                      : 'No soft reserves submitted for this week yet.'}
                  </p>
                )}
              </div>
              )}

              {!reservesHidden && reserves.length > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    const text = reserves
                      .map((r) => `${r.characterName} — ${r.itemName} (${r.bossName})`)
                      .join('\n');
                    await navigator.clipboard.writeText(text);
                    setStatusMessage('Copied reserves summary to clipboard.');
                  }}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded border border-[#2d2f36] bg-[#25272d] py-1.5 text-xs font-medium text-[#dbdee1] hover:bg-[#2c2e36]"
                >
                  <Copy size={12} />
                  Copy Reserves List
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
