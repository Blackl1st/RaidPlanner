import {
  AlertTriangle,
  Award,
  Bell,
  Check,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileSpreadsheet,
  Gavel,
  Link2,
  Lock,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { WOW_CLASSES } from '../data/wowForever';
import {
  fetchBlpBalances,
  fetchLootAwards,
  fetchSrWeekReserves,
  fetchSrWeeks,
  rpcCarryOverSrFromPreviousWeek,
  rpcCreateSrWeek,
  rpcDeleteLootAward,
  rpcDeleteMySoftReserve,
  rpcDeleteSrWeek,
  rpcFinalizeSrWeekBlp,
  rpcOfficerDeleteSoftReserve,
  rpcOfficerImportSrWeekBaseline,
  rpcOfficerSubmitSoftReserve,
  rpcRecordLootAwards,
  rpcSendSrDiscordReminder,
  rpcSetCharacterBlp,
  rpcSetSrWeekLockAt,
  rpcSubmitMySoftReserve,
  rpcUpdateGuildSrAutomation,
  rpcUpdateSrWeek,
} from '../lib/softresApi';
import type {
  BlpBalance,
  BnetGuildStatus,
  ExternalLinkItem,
  GuildProfile,
  HardReserveMetaEntry,
  HardReserveRule,
  LootAward,
  LootCategory,
  Raider,
  RaidGroup,
  SoftResConfig,
  SoftResEntry,
  SrWeek,
  SrWeekReservesResponse,
} from '../types';
import { filterCountedLootAwards } from '../utils/lootFilters';
import { createId } from '../utils/raidHelpers';
import {
  computeSoftResAnalysis,
  exportGargulStringForRoster,
  normalizeSoftresUrl,
  parseSoftResInput,
} from '../utils/softresHelpers';
import { LootCouncilPanel } from './LootCouncilPanel';
import { LootHistoryPanel } from './LootHistoryPanel';
import { MsOsPlusOnePanel } from './MsOsPlusOnePanel';
import { NativeSoftResPanel } from './NativeSoftResPanel';

interface LootSoftResTabProps {
  guildId?: string;
  guildName?: string;
  guildProfile?: GuildProfile;
  officerName?: string;
  officerPasscode?: string;
  bnetStatus?: BnetGuildStatus | null;
  onBnetSignIn?: () => Promise<void>;
  onGuildProfileUpdated?: () => Promise<void>;
  config: SoftResConfig;
  raidGroups: RaidGroup[];
  raiderMap: Map<string, Raider>;
  canEdit: boolean;
  hasDiscordWebhook: boolean;
  isSupabaseConfigured: boolean;
  onUpdateConfig: (next: SoftResConfig) => void;
  onPingMissingDiscord?: (
    missingRaiders: Raider[],
    filterLabel: string,
    softresUrl?: string,
  ) => Promise<void>;
}

export function LootSoftResTab({
  guildId = 'smilers',
  guildName = '<Smilers>',
  guildProfile,
  officerName = 'Officer',
  officerPasscode = '',
  bnetStatus = null,
  onBnetSignIn,
  onGuildProfileUpdated,
  config,
  raidGroups,
  raiderMap,
  canEdit,
  hasDiscordWebhook,
  isSupabaseConfigured,
  onUpdateConfig,
  onPingMissingDiscord,
}: LootSoftResTabProps) {
  const lootMode =
    guildProfile?.lootMode ??
    (guildProfile?.enableSoftres === false ? 'history_only' : 'softres');
  const hasSoftres = lootMode === 'softres' || lootMode === 'softres_plus1';
  const hasPlusOne = lootMode === 'ms_os_plus1' || lootMode === 'softres_plus1';

  const [subTab, setSubTab] = useState<'weekly' | 'history' | 'external' | 'lc' | 'msos' | 'fairness'>(() => {
    if (typeof window === 'undefined') {
      if (lootMode === 'loot_council') return 'lc';
      if (lootMode === 'ms_os_plus1') return 'msos';
      if (lootMode === 'history_only') return 'history';
      return 'weekly';
    }
    const tab = (new URLSearchParams(window.location.search).get('tab') ?? '').toLowerCase();
    if (tab === 'history') return 'history';
    if (tab === 'fairness' && lootMode !== 'loot_council') return 'fairness';
    if (tab === 'plus1' && hasPlusOne) return 'msos';
    if (tab === 'external' && hasSoftres) return 'external';
    if (lootMode === 'loot_council') return 'lc';
    if (lootMode === 'ms_os_plus1') return 'msos';
    if (lootMode === 'history_only') return 'history';
    return 'weekly';
  });

  const effectiveSubTab =
    lootMode === 'history_only'
      ? subTab === 'fairness'
        ? 'fairness'
        : 'history'
      : lootMode === 'loot_council'
        ? subTab === 'history'
          ? 'history'
          : 'lc'
        : lootMode === 'ms_os_plus1'
          ? subTab === 'history' || subTab === 'fairness'
            ? subTab
            : 'msos'
          : lootMode === 'softres_plus1'
            ? subTab === 'history' || subTab === 'external' || subTab === 'msos' || subTab === 'fairness'
              ? subTab
              : 'weekly'
            : subTab === 'history' || subTab === 'external' || subTab === 'fairness'
              ? subTab
              : 'weekly';
  const [raidFilter, setRaidFilter] = useState<'all' | string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Native Weekly Soft-Res & WoWAudit Loot History state
  const [srWeeks, setSrWeeks] = useState<SrWeek[]>([]);
  const [activeWeekId, setActiveWeekId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('week');
  });

  // Persist active sub-tab (and selected SR week) in URL so refresh returns here
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (url.searchParams.has('code') || url.searchParams.has('error')) return;
    const paramValue =
      subTab === 'weekly'
        ? 'sr'
        : subTab === 'history'
          ? 'history'
          : 'external';
    url.searchParams.set('tab', paramValue);
    if (subTab === 'weekly' && activeWeekId) {
      url.searchParams.set('week', activeWeekId);
    } else if (subTab !== 'weekly') {
      url.searchParams.delete('week');
    }
    const next = `${url.pathname}${url.search}${url.hash}`;
    const curr = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (next !== curr) {
      window.history.replaceState(null, '', next);
    }
  }, [subTab, activeWeekId]);
  const [reservesResponse, setReservesResponse] = useState<SrWeekReservesResponse | null>(null);
  const [blpBalances, setBlpBalances] = useState<BlpBalance[]>([]);
  const [lootAwards, setLootAwards] = useState<LootAward[]>([]);
  const [srSchemaMissing, setSrSchemaMissing] = useState(false);
  const [srBusy, setSrBusy] = useState(false);
  const [srError, setSrError] = useState<string | null>(null);

  const countedLootAwards = useMemo(
    () => filterCountedLootAwards(lootAwards, srWeeks),
    [lootAwards, srWeeks],
  );

  const activeWeek = useMemo(
    () => srWeeks.find((w) => w.id === activeWeekId) ?? srWeeks[0] ?? null,
    [activeWeekId, srWeeks],
  );

  const refreshNativeData = useCallback(
    async (targetWeekId?: string | null) => {
      if (!isSupabaseConfigured) return;
      try {
        const [weeksRes, blps, awards] = await Promise.all([
          fetchSrWeeks(guildId),
          fetchBlpBalances(guildId),
          fetchLootAwards(guildId),
        ]);
        setSrSchemaMissing(weeksRes.schemaMissing);
        setSrWeeks(weeksRes.weeks);
        setBlpBalances(blps);
        setLootAwards(awards);
        const resolvedWeekId =
          targetWeekId && weeksRes.weeks.some((w) => w.id === targetWeekId)
            ? targetWeekId
            : activeWeekId && weeksRes.weeks.some((w) => w.id === activeWeekId)
              ? activeWeekId
              : weeksRes.weeks[0]?.id ?? null;
        if (resolvedWeekId) {
          setActiveWeekId(resolvedWeekId);
          const resp = await fetchSrWeekReserves(guildId, resolvedWeekId, officerPasscode);
          setReservesResponse(resp);
        } else {
          setReservesResponse(null);
        }
        setSrError(null);
      } catch (err) {
        setSrError(err instanceof Error ? err.message : 'Failed to load weekly soft-res data.');
      }
    },
    [activeWeekId, guildId, isSupabaseConfigured, officerPasscode],
  );

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelled = false;
    void (async () => {
      try {
        const [weeksRes, blps, awards] = await Promise.all([
          fetchSrWeeks(guildId),
          fetchBlpBalances(guildId),
          fetchLootAwards(guildId),
        ]);
        if (cancelled) return;
        setSrSchemaMissing(weeksRes.schemaMissing);
        setSrWeeks(weeksRes.weeks);
        setBlpBalances(blps);
        setLootAwards(awards);
        const resolvedWeekId =
          activeWeekId && weeksRes.weeks.some((w) => w.id === activeWeekId)
            ? activeWeekId
            : weeksRes.weeks[0]?.id ?? null;
        if (resolvedWeekId) {
          setActiveWeekId(resolvedWeekId);
          const resp = await fetchSrWeekReserves(guildId, resolvedWeekId, officerPasscode);
          if (!cancelled) setReservesResponse(resp);
        }
      } catch (err) {
        if (!cancelled) {
          setSrError(err instanceof Error ? err.message : 'Failed to load weekly soft-res data.');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeWeekId, bnetStatus?.linked, guildId, isSupabaseConfigured, officerPasscode]);

  const allRaiders = useMemo(() => Array.from(raiderMap.values()), [raiderMap]);

  // Modals / Inline forms
  const [showImportModal, setShowImportModal] = useState(false);
  const [importText, setImportText] = useState('');
  const [importMode, setImportMode] = useState<'replace' | 'merge'>('replace');
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const [showAddSrModal, setShowAddSrModal] = useState(false);
  const [manualPlayer, setManualPlayer] = useState('');
  const [manualItemName, setManualItemName] = useState('');
  const [manualItemId, setManualItemId] = useState('');
  const [manualBoss, setManualBoss] = useState('');
  const [manualNote, setManualNote] = useState('');
  const [manualBonus, setManualBonus] = useState('');

  const [editingRules, setEditingRules] = useState(false);
  const [editingLinks, setEditingLinks] = useState(false);

  // Copy & Ping feedback states
  const [copiedGargulKey, setCopiedGargulKey] = useState<string | null>(null);
  const [gargulError, setGargulError] = useState<string | null>(null);
  const [copiedMissing, setCopiedMissing] = useState(false);
  const [pingingDiscord, setPingingDiscord] = useState(false);
  const [pingedDiscord, setPingedDiscord] = useState(false);
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);

  // Local draft inputs for rules/links editing
  const [draftSystem, setDraftSystem] = useState(config.lootRules.systemTitle);
  const [draftTieBreaker, setDraftTieBreaker] = useState(
    config.lootRules.tieBreakerNote,
  );
  const [draftHardReserves, setDraftHardReserves] = useState<HardReserveRule[]>(
    config.lootRules.hardReserves,
  );
  const [newHrItem, setNewHrItem] = useState('');
  const [newHrRecipient, setNewHrRecipient] = useState('');
  const [newHrNote, setNewHrNote] = useState('');

  const [draftMasterUrl, setDraftMasterUrl] = useState(config.softresUrl ?? '');
  const [draftRaidUrls, setDraftRaidUrls] = useState<Record<string, string>>(
    config.raidUrls ?? {},
  );
  const [draftCutoff, setDraftCutoff] = useState(config.cutoffNote ?? '');
  const [draftLinks, setDraftLinks] = useState<ExternalLinkItem[]>(
    config.externalLinks,
  );
  const [newLinkLabel, setNewLinkLabel] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');

  const analysis = useMemo(
    () => computeSoftResAnalysis(config, raidGroups, raiderMap, raidFilter),
    [config, raidGroups, raiderMap, raidFilter],
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return analysis.groupedItems;
    return analysis.groupedItems.filter((item) => {
      if (item.itemName.toLowerCase().includes(q)) return true;
      if (item.boss?.toLowerCase().includes(q)) return true;
      if (item.slot?.toLowerCase().includes(q)) return true;
      return item.reserves.some((r) =>
        r.entry.playerName.toLowerCase().includes(q),
      );
    });
  }, [analysis.groupedItems, searchQuery]);

  const activeRaidObj = useMemo(
    () => (raidFilter === 'all' ? undefined : raidGroups.find((g) => g.id === raidFilter)),
    [raidFilter, raidGroups],
  );

  const activeSoftresUrl =
    (activeRaidObj ? config.raidUrls?.[activeRaidObj.id] : undefined) ||
    config.softresUrl;

  const draftedRaiderNames = useMemo(() => {
    const names: string[] = [];
    for (const g of raidGroups) {
      for (const id of g.slots) {
        if (!id) continue;
        const r = raiderMap.get(id);
        if (r) names.push(r.name);
      }
    }
    return Array.from(new Set(names)).sort((a, b) => a.localeCompare(b));
  }, [raidGroups, raiderMap]);

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setImporting(true);
    setImportError(null);
    try {
      const parsed = await parseSoftResInput(importText);
      const nextEntries =
        importMode === 'merge'
          ? [...config.entries, ...parsed.entries]
          : parsed.entries;

      const nextBonusRolls =
        importMode === 'merge'
          ? { ...(config.bonusRolls ?? {}), ...parsed.bonusRolls }
          : parsed.bonusRolls;

      const nextHardReserves =
        parsed.hardReserves.length > 0 && importMode === 'replace'
          ? parsed.hardReserves
          : config.lootRules.hardReserves;

      onUpdateConfig({
        ...config,
        softresUrl: parsed.softresUrl || config.softresUrl,
        entries: nextEntries,
        bonusRolls: nextBonusRolls,
        rawGargulPayload: parsed.rawGargulPayload,
        importedAt: new Date().toISOString(),
        sourceLabel: parsed.sourceLabel,
        lootRules: {
          ...config.lootRules,
          hardReserves: nextHardReserves,
        },
      });
      setShowImportModal(false);
      setImportText('');
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Failed to import soft-reserves',
      );
    } finally {
      setImporting(false);
    }
  };

  const handleAddManualSr = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !manualPlayer.trim() || !manualItemName.trim()) return;
    const itemIdNum = manualItemId.trim() ? Number(manualItemId.trim()) : undefined;
    const bonusNum = manualBonus.trim() ? Number(manualBonus.trim()) : undefined;
    const matchedRaider = Array.from(raiderMap.values()).find(
      (r) => r.name.toLowerCase() === manualPlayer.trim().toLowerCase(),
    );

    const newEntry: SoftResEntry = {
      id: createId('sr'),
      playerName: manualPlayer.trim(),
      className: matchedRaider ? WOW_CLASSES[matchedRaider.classId].name.toUpperCase() : undefined,
      ...(itemIdNum && Number.isFinite(itemIdNum) ? { itemId: itemIdNum } : {}),
      itemName: manualItemName.trim(),
      ...(manualBoss.trim() ? { boss: manualBoss.trim() } : {}),
      ...(manualNote.trim() ? { note: manualNote.trim() } : {}),
      ...(bonusNum && Number.isFinite(bonusNum) && bonusNum > 0
        ? { bonusRoll: bonusNum }
        : {}),
      ...(raidFilter !== 'all' ? { raidGroupId: raidFilter } : {}),
    };

    onUpdateConfig({
      ...config,
      entries: [...config.entries, newEntry],
      importedAt: new Date().toISOString(),
      sourceLabel: config.sourceLabel || 'Manual Entry',
    });

    setManualPlayer('');
    setManualItemName('');
    setManualItemId('');
    setManualBoss('');
    setManualNote('');
    setManualBonus('');
    setShowAddSrModal(false);
  };

  const handleRemoveEntry = (entryId: string) => {
    if (!canEdit) return;
    onUpdateConfig({
      ...config,
      entries: config.entries.filter((e) => e.id !== entryId),
    });
  };

  const handleCopyGargulForTarget = async (targetRaidId: 'all' | string) => {
    setGargulError(null);
    try {
      let targetNames: Set<string> | null = null;
      if (targetRaidId !== 'all') {
        const group = raidGroups.find((g) => g.id === targetRaidId);
        targetNames = new Set<string>();
        if (group) {
          for (const id of group.slots) {
            if (!id) continue;
            const r = raiderMap.get(id);
            if (r) targetNames.add(r.name);
          }
        }
      }
      const { gargulString } = await exportGargulStringForRoster(
        config,
        targetNames,
      );
      await navigator.clipboard.writeText(gargulString);
      setCopiedGargulKey(targetRaidId);
      setTimeout(() => setCopiedGargulKey(null), 2500);
    } catch (err) {
      setGargulError(
        err instanceof Error ? err.message : 'Could not generate Gargul string',
      );
    }
  };

  const handleCopyMissingReminder = async () => {
    if (analysis.allDraftedMissingSr.length === 0) return;
    const names = analysis.allDraftedMissingSr.map((r) => r.name).join(', ');
    const linkPart = activeSoftresUrl ? ` → ${activeSoftresUrl}` : '';
    const text = `Soft-Res Reminder (${activeRaidObj ? activeRaidObj.name : 'All Raids'}): Missing SR from ${names}${linkPart}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMissing(true);
      setTimeout(() => setCopiedMissing(false), 2000);
    } catch {
      // ignore
    }
  };

  const handlePingMissing = async () => {
    if (!onPingMissingDiscord || analysis.allDraftedMissingSr.length === 0) return;
    setPingingDiscord(true);
    try {
      await onPingMissingDiscord(
        analysis.allDraftedMissingSr,
        activeRaidObj ? activeRaidObj.name : 'All Raids',
        activeSoftresUrl || undefined,
      );
      setPingedDiscord(true);
      setTimeout(() => setPingedDiscord(false), 2500);
    } finally {
      setPingingDiscord(false);
    }
  };

  const openRulesEditor = () => {
    setDraftSystem(config.lootRules.systemTitle);
    setDraftTieBreaker(config.lootRules.tieBreakerNote);
    setDraftHardReserves(config.lootRules.hardReserves);
    setEditingRules(true);
  };

  const saveRulesEditor = () => {
    onUpdateConfig({
      ...config,
      lootRules: {
        systemTitle: draftSystem.trim() || '2 Soft-Reserves + MS > OS (+1)',
        hardReserves: draftHardReserves,
        tieBreakerNote: draftTieBreaker.trim(),
      },
    });
    setEditingRules(false);
  };

  const addHardReserve = () => {
    if (!newHrItem.trim() || !newHrRecipient.trim()) return;
    setDraftHardReserves((prev) => [
      ...prev,
      {
        id: createId('hr'),
        itemName: newHrItem.trim(),
        recipient: newHrRecipient.trim(),
        ...(newHrNote.trim() ? { note: newHrNote.trim() } : {}),
      },
    ]);
    setNewHrItem('');
    setNewHrRecipient('');
    setNewHrNote('');
  };

  const openLinksEditor = () => {
    setDraftMasterUrl(config.softresUrl ?? '');
    setDraftRaidUrls(config.raidUrls ?? {});
    setDraftCutoff(config.cutoffNote ?? '');
    setDraftLinks(config.externalLinks);
    setEditingLinks(true);
  };

  const saveLinksEditor = () => {
    const cleanedRaidUrls: Record<string, string> = {};
    for (const [k, v] of Object.entries(draftRaidUrls)) {
      const normalized = normalizeSoftresUrl(v);
      if (normalized) cleanedRaidUrls[k] = normalized;
    }
    onUpdateConfig({
      ...config,
      softresUrl: normalizeSoftresUrl(draftMasterUrl),
      raidUrls: cleanedRaidUrls,
      cutoffNote: draftCutoff.trim(),
      externalLinks: draftLinks,
    });
    setEditingLinks(false);
  };

  const addExternalLink = () => {
    if (!newLinkLabel.trim() || !newLinkUrl.trim()) return;
    setDraftLinks((prev) => [
      ...prev,
      {
        id: createId('link'),
        label: newLinkLabel.trim(),
        url: normalizeSoftresUrl(newLinkUrl),
      },
    ]);
    setNewLinkLabel('');
    setNewLinkUrl('');
  };

  const handleCopyUrl = async (id: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLinkId(id);
      setTimeout(() => setCopiedLinkId(null), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="mx-auto max-w-[1720px] space-y-4 p-3 sm:p-6">
      {/* Sub-navigation adapts cleanly to the guild's chosen loot_mode */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#2d2f36] bg-[#1e1f22] p-1.5">
        <div className="flex w-full items-center gap-1 overflow-x-auto sm:w-auto">
          {hasSoftres && (
            <button
              type="button"
              onClick={() => setSubTab('weekly')}
              className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                effectiveSubTab === 'weekly'
                  ? 'bg-purple-600 text-white'
                  : 'text-[#b5bac1] hover:bg-[#2c2e36] hover:text-white'
              }`}
            >
              Weekly Soft-Res
            </button>
          )}
          {lootMode === 'loot_council' && (
            <button
              type="button"
              onClick={() => setSubTab('lc')}
              className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                effectiveSubTab === 'lc'
                  ? 'bg-[#5865f2] text-white'
                  : 'text-[#b5bac1] hover:bg-[#2c2e36] hover:text-white'
              }`}
            >
              Loot Council
            </button>
          )}
          {hasPlusOne && (
            <button
              type="button"
              onClick={() => setSubTab('msos')}
              className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                effectiveSubTab === 'msos'
                  ? 'bg-[#5865f2] text-white'
                  : 'text-[#b5bac1] hover:bg-[#2c2e36] hover:text-white'
              }`}
            >
              MS &gt; OS (+1)
            </button>
          )}
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              effectiveSubTab === 'history'
                ? 'bg-purple-600 text-white'
                : 'text-[#b5bac1] hover:bg-[#2c2e36] hover:text-white'
            }`}
          >
            Loot History
            {countedLootAwards.length > 0 && (
              <span className="ml-1.5 rounded bg-black/25 px-1.5 py-0.5 text-[10px]">
                {countedLootAwards.length}
              </span>
            )}
          </button>
          {lootMode !== 'loot_council' && (
            <button
              type="button"
              onClick={() => setSubTab('fairness')}
              className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                effectiveSubTab === 'fairness'
                  ? 'bg-[#5865f2] text-white'
                  : 'text-[#b5bac1] hover:bg-[#2c2e36] hover:text-white'
              }`}
            >
              Fairness Matrix
            </button>
          )}
          {hasSoftres && (
            <button
              type="button"
              onClick={() => setSubTab('external')}
              className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                effectiveSubTab === 'external'
                  ? 'bg-[#5865f2] text-white'
                  : 'text-[#b5bac1] hover:bg-[#2c2e36] hover:text-white'
              }`}
            >
              Softres.it / External
            </button>
          )}
        </div>
      </div>

      {effectiveSubTab === 'lc' ? (
        <LootCouncilPanel
          guildId={guildId}
          officerName={officerName}
          officerPasscode={officerPasscode}
          canEdit={canEdit}
          bnetStatus={bnetStatus}
          raiders={allRaiders}
          awards={lootAwards}
          onRefreshAwards={() => refreshNativeData(activeWeek?.id)}
        />
      ) : effectiveSubTab === 'fairness' ? (
        <LootCouncilPanel
          guildId={guildId}
          officerName={officerName}
          officerPasscode={officerPasscode}
          canEdit={canEdit}
          bnetStatus={bnetStatus}
          raiders={allRaiders}
          awards={lootAwards}
          onRefreshAwards={() => refreshNativeData(activeWeek?.id)}
          fairnessOnly
          defaultRaidFilter={hasSoftres ? 'hyjal-summit' : 'all'}
        />
      ) : effectiveSubTab === 'msos' ? (
        <MsOsPlusOnePanel
          guildId={guildId}
          guildProfile={guildProfile}
          officerPasscode={officerPasscode}
          canEdit={canEdit}
          raiders={allRaiders}
          awards={lootAwards}
          onRefreshAwards={() => refreshNativeData(activeWeek?.id)}
          onGuildProfileUpdated={onGuildProfileUpdated}
        />
      ) : effectiveSubTab === 'weekly' ? (
        <NativeSoftResPanel
          guildId={guildId}
          guildName={guildName}
          guildProfile={guildProfile}
          hasDiscordWebhook={hasDiscordWebhook}
          weeks={srWeeks}
          activeWeek={activeWeek}
          reservesResponse={reservesResponse}
          blpBalances={blpBalances}
          bnetStatus={bnetStatus}
          raiders={allRaiders}
          officerName={officerName}
          canEdit={canEdit}
          schemaMissing={srSchemaMissing}
          busy={srBusy}
          error={srError}
          onSelectWeek={(weekId) => setActiveWeekId(weekId)}
          onBnetSignIn={async () => {
            if (onBnetSignIn) await onBnetSignIn();
          }}
          onSetWeekLockAt={async (weekId, lockAt) => {
            setSrBusy(true);
            try {
              await rpcSetSrWeekLockAt({ guildId, passcode: officerPasscode, weekId, lockAt });
              await refreshNativeData(weekId);
            } finally {
              setSrBusy(false);
            }
          }}
          onCarryOverPrevious={async (weekId) => {
            setSrBusy(true);
            try {
              const count = await rpcCarryOverSrFromPreviousWeek(guildId, officerPasscode, weekId);
              await refreshNativeData(weekId);
              return count;
            } finally {
              setSrBusy(false);
            }
          }}
          onSendDiscordReminder={async (weekId) => {
            setSrBusy(true);
            try {
              await rpcSendSrDiscordReminder(guildId, officerPasscode, weekId);
            } finally {
              setSrBusy(false);
            }
          }}
          onSaveAutomation={async (params) => {
            setSrBusy(true);
            try {
              await rpcUpdateGuildSrAutomation({
                guildId,
                passcode: officerPasscode,
                ...params,
              });
              if (onGuildProfileUpdated) await onGuildProfileUpdated();
            } finally {
              setSrBusy(false);
            }
          }}
          onCreateWeek={async (params) => {
            setSrBusy(true);
            try {
              const newId = await rpcCreateSrWeek({
                guildId,
                passcode: officerPasscode,
                officerName,
                ...params,
              });
              await refreshNativeData(newId);
            } finally {
              setSrBusy(false);
            }
          }}
          onUpdateWeek={async (params: {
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
          }) => {
            setSrBusy(true);
            try {
              await rpcUpdateSrWeek({ guildId, passcode: officerPasscode, ...params });
              await refreshNativeData(params.weekId);
            } finally {
              setSrBusy(false);
            }
          }}
          onDeleteWeek={async (weekId) => {
            setSrBusy(true);
            try {
              await rpcDeleteSrWeek(guildId, officerPasscode, weekId);
              await refreshNativeData(null);
            } finally {
              setSrBusy(false);
            }
          }}
          onSubmitMyReserve={async (params) => {
            if (!activeWeek) return;
            setSrBusy(true);
            try {
              await rpcSubmitMySoftReserve({
                guildId,
                weekId: activeWeek.id,
                ...params,
              });
              await refreshNativeData(activeWeek.id);
            } finally {
              setSrBusy(false);
            }
          }}
          onOfficerSubmitReserve={async (params) => {
            if (!activeWeek) return;
            setSrBusy(true);
            try {
              await rpcOfficerSubmitSoftReserve({
                guildId,
                passcode: officerPasscode,
                weekId: activeWeek.id,
                officerName,
                ...params,
              });
              await refreshNativeData(activeWeek.id);
            } finally {
              setSrBusy(false);
            }
          }}
          onDeleteMyReserve={async (reserveId) => {
            setSrBusy(true);
            try {
              await rpcDeleteMySoftReserve(guildId, reserveId);
              await refreshNativeData(activeWeek?.id);
            } finally {
              setSrBusy(false);
            }
          }}
          onOfficerDeleteReserve={async (reserveId) => {
            setSrBusy(true);
            try {
              await rpcOfficerDeleteSoftReserve(guildId, officerPasscode, reserveId);
              await refreshNativeData(activeWeek?.id);
            } finally {
              setSrBusy(false);
            }
          }}
          onImportBaseline={async (params) => {
            setSrBusy(true);
            try {
              const res = await rpcOfficerImportSrWeekBaseline({
                guildId,
                passcode: officerPasscode,
                ...params,
              });
              await refreshNativeData(params.weekId);
              return res;
            } finally {
              setSrBusy(false);
            }
          }}
          onFinalizeWeekBlp={async (weekId) => {
            setSrBusy(true);
            try {
              const res = await rpcFinalizeSrWeekBlp(guildId, officerPasscode, weekId);
              await refreshNativeData(weekId);
              return res;
            } finally {
              setSrBusy(false);
            }
          }}
        />
      ) : effectiveSubTab === 'history' ? (
        <LootHistoryPanel
          awards={lootAwards}
          blpBalances={blpBalances}
          raiders={allRaiders}
          weeks={srWeeks}
          activeWeekId={activeWeek?.id ?? null}
          activeWeekReserves={reservesResponse?.reserves ?? []}
          canEdit={canEdit}
          onRecordAwards={async (awards: Array<{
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
          }>) => {
            const count = await rpcRecordLootAwards(guildId, officerPasscode, awards);
            await refreshNativeData(activeWeek?.id);
            return count;
          }}
          onDeleteAward={async (awardId) => {
            await rpcDeleteLootAward(guildId, officerPasscode, awardId);
            await refreshNativeData(activeWeek?.id);
          }}
          onSetCharacterBlp={async (params) => {
            await rpcSetCharacterBlp({ guildId, passcode: officerPasscode, ...params });
            await refreshNativeData(activeWeek?.id);
          }}
        />
      ) : (
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Main Soft-Reserve & Contention Workspace */}
        <div className="space-y-4 xl:col-span-8">
          <div className="rounded-lg border border-[#2d2f36] bg-[#1e1f22] p-4">
            {/* Header Row */}
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-base font-bold text-[#f2f3f5]">
                    Tonight&apos;s Soft-Reserves
                  </h2>
                  <span
                    className={`rounded border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                      config.locked
                        ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                        : 'border-[#23a559]/40 bg-[#23a559]/12 text-[#6ee7a0]'
                    }`}
                  >
                    {activeRaidObj ? `${activeRaidObj.name} · ` : ''}
                    {analysis.draftedWithSrCount}/{analysis.totalDraftedCount}{' '}
                    {config.locked ? 'Locked' : 'Submitted'}
                  </span>
                  {config.sourceLabel && (
                    <span className="rounded bg-[#141517] px-2 py-0.5 text-[10px] font-medium text-[#949ba4]">
                      {config.sourceLabel} · {config.entries.length} SRs
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-[#949ba4]">
                  Sync your{' '}
                  <a
                    href="https://softres.it/"
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#c9cdfb] underline hover:text-white"
                  >
                    Softres.it
                  </a>{' '}
                  Raid Series export for bad-luck protection tracking, cross-split loot contention, and per-raid{' '}
                  <code className="rounded bg-[#141517] px-1 py-0.5 text-[11px] text-[#dbdee1]">
                    /gl sr
                  </code>{' '}
                  Gargul strings.
                </p>
              </div>

              {canEdit && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setImportError(null);
                      setShowImportModal(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded border border-[#2d2f36] bg-[#25272d] px-3 py-1.5 text-xs font-medium text-[#f2f3f5] transition-colors hover:bg-[#2c2e36]"
                  >
                    <Upload size={13} />
                    Import Softres.it / Gargul
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddSrModal(true)}
                    className="inline-flex items-center gap-1 rounded border border-[#2d2f36] bg-[#25272d] px-2.5 py-1.5 text-xs font-medium text-[#dbdee1] transition-colors hover:bg-[#2c2e36] hover:text-white"
                  >
                    <Plus size={13} />
                    Add SR
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateConfig({ ...config, locked: !config.locked })
                    }
                    className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
                      config.locked
                        ? 'border border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                        : 'bg-[#5865f2] text-white hover:bg-[#4752c4]'
                    }`}
                  >
                    {config.locked ? <Unlock size={13} /> : <Lock size={13} />}
                    {config.locked ? 'Unlock Reserves' : 'Lock Reserves'}
                  </button>
                  {config.entries.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateConfig({
                          ...config,
                          entries: [],
                          rawGargulPayload: null,
                          bonusRolls: {},
                          sourceLabel: undefined,
                          importedAt: undefined,
                        })
                      }
                      className="rounded border border-[#2d2f36] bg-[#141517] p-1.5 text-[#949ba4] hover:border-[#f23f42]/50 hover:text-[#fda4af]"
                      title="Clear imported soft-reserves"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Filter Tabs + Search + Per-Raid Gargul Export */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1 rounded border border-[#2d2f36] bg-[#141517] p-1">
                <button
                  type="button"
                  onClick={() => setRaidFilter('all')}
                  className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                    raidFilter === 'all'
                      ? 'bg-[#25272d] text-amber-300'
                      : 'text-[#949ba4] hover:text-[#f2f3f5]'
                  }`}
                >
                  All
                </button>
                {raidGroups.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setRaidFilter(g.id)}
                    className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                      raidFilter === g.id
                        ? 'bg-[#25272d] text-amber-300'
                        : 'text-[#949ba4] hover:text-[#f2f3f5]'
                    }`}
                  >
                    {g.name}
                  </button>
                ))}
              </div>

              <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
                <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
                  <Search
                    size={13}
                    className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[#949ba4]"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search item, boss, or player..."
                    className="w-full rounded border border-[#2d2f36] bg-[#141517] py-1.5 pr-3 pl-8 text-xs text-[#f2f3f5] placeholder-[#7c828d] focus:border-[#5865f2] focus:outline-none"
                  />
                </div>

                {config.entries.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleCopyGargulForTarget(raidFilter)}
                    className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                      copiedGargulKey === raidFilter
                        ? 'border-[#23a559]/50 bg-[#23a559]/15 text-[#6ee7a0]'
                        : 'border-[#5865f2]/50 bg-[#5865f2]/15 text-[#c9cdfb] hover:bg-[#5865f2]/25'
                    }`}
                    title="Copy a Gargul (/gl sr) import string filtered to the active raid split, preserving Raid Series bad-luck protection bonus rolls"
                  >
                    {copiedGargulKey === raidFilter ? (
                      <Check size={13} />
                    ) : (
                      <Download size={13} />
                    )}
                    {copiedGargulKey === raidFilter
                      ? 'Copied /gl sr!'
                      : `Copy Gargul (${activeRaidObj ? activeRaidObj.name : 'All'})`}
                  </button>
                )}
              </div>
            </div>

            {gargulError && (
              <p className="mt-2.5 rounded border border-[#f23f42]/40 bg-[#f23f42]/10 px-3 py-1.5 text-xs text-[#fda4af]">
                {gargulError}
              </p>
            )}

            {/* Missing SR Alert Banner */}
            {analysis.totalDraftedCount > 0 && analysis.allDraftedMissingSr.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded border border-[#f23f42]/40 bg-[#f23f42]/10 px-3 py-2 text-xs">
                <div className="flex flex-wrap items-center gap-1.5 text-[#fda4af]">
                  <AlertTriangle size={14} className="shrink-0 text-[#f23f42]" />
                  <strong className="text-[#f2f3f5]">
                    {analysis.allDraftedMissingSr.length} drafted{' '}
                    {analysis.allDraftedMissingSr.length === 1 ? 'raider' : 'raiders'}{' '}
                    missing SR:
                  </strong>
                  <span>
                    {analysis.allDraftedMissingSr.map((r) => r.name).join(', ')}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyMissingReminder}
                    className="inline-flex items-center gap-1 rounded border border-[#2d2f36] bg-[#141517] px-2 py-1 text-[11px] font-medium text-[#dbdee1] hover:bg-[#25272d] hover:text-white"
                  >
                    {copiedMissing ? <Check size={11} /> : <Copy size={11} />}
                    {copiedMissing ? 'Copied' : 'Copy Reminder'}
                  </button>
                  {canEdit &&
                    isSupabaseConfigured &&
                    hasDiscordWebhook &&
                    onPingMissingDiscord && (
                      <button
                        type="button"
                        disabled={pingingDiscord}
                        onClick={() => void handlePingMissing()}
                        className="inline-flex items-center gap-1 rounded bg-[#5865f2] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#4752c4] disabled:opacity-50"
                      >
                        {pingedDiscord ? <Check size={11} /> : <Bell size={11} />}
                        {pingingDiscord
                          ? 'Sending...'
                          : pingedDiscord
                            ? 'Pinged!'
                            : 'Ping in Discord'}
                      </button>
                    )}
                </div>
              </div>
            )}

            {/* Raid Series Bad-Luck Protection Bonus Roll Strip */}
            {analysis.topBonusHolders.length > 0 && (
              <div className="mt-3 rounded border border-amber-500/30 bg-amber-500/5 px-3 py-2">
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-300">
                    <Sparkles size={12} />
                    Raid Series Bad-Luck Protection ({analysis.topBonusHolders.length}):
                  </span>
                  {analysis.topBonusHolders.slice(0, 10).map((holder) => {
                    const cls = holder.raider
                      ? WOW_CLASSES[holder.raider.classId]
                      : null;
                    return (
                      <span
                        key={holder.playerName}
                        className="inline-flex items-center gap-1 rounded border border-[#2d2f36] bg-[#141517] px-1.5 py-0.5 text-[11px]"
                      >
                        <span
                          className="font-semibold"
                          style={{ color: cls?.color ?? '#f2f3f5' }}
                        >
                          {holder.playerName}
                        </span>
                        <span className="font-bold text-amber-300 tabular-nums">
                          +{holder.points}
                        </span>
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Contention / Reserves Table */}
            <div className="mt-4 overflow-x-auto rounded border border-[#2d2f36] bg-[#141517]">
              {filteredItems.length === 0 ? (
                <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                  <FileSpreadsheet size={28} className="text-[#7c828d]" />
                  <p className="mt-2.5 text-sm font-semibold text-[#f2f3f5]">
                    {config.entries.length === 0
                      ? 'No Soft-Reserves Imported Yet'
                      : 'No Matching Soft-Reserves'}
                  </p>
                  <p className="mt-1 max-w-md text-xs text-[#949ba4]">
                    {config.entries.length === 0
                      ? 'Export your Softres.it Raid Series sheet as Gargul or CSV, or paste your Softres.it link to track missing SRs, bad-luck bonus rolls, and split per-raid /gl sr imports.'
                      : 'Try clearing your search filter or switching raid splits.'}
                  </p>
                  {canEdit && config.entries.length === 0 && (
                    <button
                      type="button"
                      onClick={() => setShowImportModal(true)}
                      className="mt-4 inline-flex items-center gap-1.5 rounded bg-[#5865f2] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#4752c4]"
                    >
                      <Upload size={13} />
                      Import from Softres.it / Gargul
                    </button>
                  )}
                </div>
              ) : (
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[#2d2f36] bg-[#232529] text-[10px] font-semibold tracking-wider text-[#949ba4] uppercase">
                      <th className="px-3.5 py-2.5">Item Name &amp; Boss / Slot</th>
                      <th className="px-3.5 py-2.5">Reserved By</th>
                      <th className="px-3.5 py-2.5">Count</th>
                      <th className="px-3.5 py-2.5">Roll Note / Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#2d2f36]/70 text-xs">
                    {filteredItems.map((group) => {
                      const count = group.reserves.length;
                      const countBadgeClass = group.isHardReserved
                        ? 'border-amber-500/45 bg-amber-500/15 text-amber-300'
                        : count >= 3
                          ? 'border-[#f23f42]/50 bg-[#f23f42]/15 text-[#fda4af]'
                          : count === 2
                            ? 'border-amber-500/40 bg-amber-500/12 text-amber-300'
                            : 'border-[#23a559]/40 bg-[#23a559]/12 text-[#6ee7a0]';

                      const countLabel = group.isHardReserved
                        ? `${count}x · HR`
                        : count === 1
                          ? '1x Uncontested'
                          : `${count}x Contested`;

                      const metaLine = [
                        group.boss,
                        group.slot,
                        group.itemId ? `#${group.itemId}` : undefined,
                      ]
                        .filter(Boolean)
                        .join(' · ');

                      return (
                        <tr
                          key={group.key}
                          className="transition-colors hover:bg-[#1e1f22]/70"
                        >
                          <td className="px-3.5 py-2.5 align-top">
                            <div className="flex items-center gap-1.5">
                              {group.itemId ? (
                                <a
                                  href={`https://www.wowhead.com/classic/item=${group.itemId}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="font-semibold text-[#c084fc] hover:underline"
                                >
                                  {group.itemName}
                                </a>
                              ) : (
                                <span className="font-semibold text-[#c084fc]">
                                  {group.itemName}
                                </span>
                              )}
                            </div>
                            {metaLine && (
                              <div className="mt-0.5 text-[11px] text-[#949ba4]">
                                {metaLine}
                              </div>
                            )}
                          </td>

                          <td className="px-3.5 py-2.5 align-top">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {group.reserves.map((res) => {
                                const cls = res.raider
                                  ? WOW_CLASSES[res.raider.classId]
                                  : null;
                                return (
                                  <span
                                    key={res.entry.id}
                                    className="inline-flex items-center gap-1 rounded border border-[#2d2f36] bg-[#1e1f22] px-2 py-0.5 text-[11px]"
                                    title={res.entry.note || undefined}
                                  >
                                    <span
                                      className="font-semibold"
                                      style={{ color: cls?.color ?? '#f2f3f5' }}
                                    >
                                      {res.entry.playerName}
                                    </span>
                                    {raidFilter === 'all' && res.raidName && (
                                      <span className="rounded bg-[#141517] px-1 text-[9px] font-semibold text-[#949ba4]">
                                        {res.raidName.replace(/^Raid\s+/i, 'R')}
                                      </span>
                                    )}
                                    {!res.raider && (
                                      <span
                                        className="rounded bg-[#2d2f36]/60 px-1 text-[9px] text-[#b5bac1]"
                                        title="Player name not matched in guild roster"
                                      >
                                        Ext
                                      </span>
                                    )}
                                    {res.bonusRoll && res.bonusRoll > 0 && (
                                      <span
                                        className="rounded bg-amber-500/20 px-1 text-[9px] font-bold text-amber-300 tabular-nums"
                                        title="Softres.it Raid Series Bad-Luck Protection bonus roll"
                                      >
                                        +{res.bonusRoll}
                                      </span>
                                    )}
                                    {canEdit && (
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveEntry(res.entry.id)}
                                        className="ml-0.5 text-[#7c828d] hover:text-[#fda4af]"
                                        title="Remove this reserve"
                                      >
                                        <X size={10} />
                                      </button>
                                    )}
                                  </span>
                                );
                              })}
                            </div>
                          </td>

                          <td className="px-3.5 py-2.5 align-top whitespace-nowrap">
                            <span
                              className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${countBadgeClass}`}
                            >
                              {countLabel}
                            </span>
                            {raidFilter === 'all' &&
                              group.raidNamesRepresented.length > 1 && (
                                <div className="mt-1 text-[10px] text-[#949ba4]">
                                  Across {group.raidNamesRepresented.join(' & ')}
                                </div>
                              )}
                          </td>

                          <td className="px-3.5 py-2.5 align-top text-[11px] text-[#b5bac1]">
                            {group.hardReserveNote ? (
                              <span className="font-medium text-amber-300">
                                HR: {group.hardReserveNote}
                              </span>
                            ) : (
                              group.reserves
                                .map((r) => r.entry.note)
                                .filter(Boolean)
                                .join(' · ') ||
                              (count === 1
                                ? 'Auto-award on drop'
                                : 'MS > OS / +BLP Roll')
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>

        {/* Right Sidebar: Loot Rules & Softres.it / Gargul Links */}
        <div className="space-y-4 xl:col-span-4">
          {/* Guild Loot Rules Card */}
          <div className="rounded-lg border border-[#2d2f36] bg-[#1e1f22] p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="inline-flex items-center gap-2 text-sm font-bold text-[#f2f3f5]">
                <Gavel size={15} className="text-amber-300" />
                {guildName} Loot Rules
              </h3>
              {canEdit && !editingRules && (
                <button
                  type="button"
                  onClick={openRulesEditor}
                  className="inline-flex items-center gap-1 rounded border border-[#2d2f36] bg-[#25272d] px-2 py-1 text-[11px] font-medium text-[#dbdee1] hover:bg-[#2c2e36] hover:text-white"
                >
                  <Edit3 size={11} />
                  Edit Rules
                </button>
              )}
            </div>

            {editingRules ? (
              <div className="mt-3 space-y-3">
                <div>
                  <label className="text-[11px] font-semibold text-[#b5bac1]">
                    System
                  </label>
                  <input
                    type="text"
                    value={draftSystem}
                    onChange={(e) => setDraftSystem(e.target.value)}
                    className="mt-1 w-full rounded border border-[#2d2f36] bg-[#141517] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-[#b5bac1]">
                    Hard-Reserves for Tonight
                  </label>
                  <div className="mt-1 space-y-1.5">
                    {draftHardReserves.map((hr) => (
                      <div
                        key={hr.id}
                        className="flex items-center justify-between gap-2 rounded border border-[#2d2f36] bg-[#141517] px-2.5 py-1.5 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-[#f2f3f5]">
                            {hr.itemName}
                          </span>
                          <span className="text-[#949ba4]"> → {hr.recipient}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setDraftHardReserves((prev) =>
                              prev.filter((item) => item.id !== hr.id),
                            )
                          }
                          className="text-[#949ba4] hover:text-[#fda4af]"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))}
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      <input
                        type="text"
                        value={newHrItem}
                        onChange={(e) => setNewHrItem(e.target.value)}
                        placeholder="Item name"
                        className="rounded border border-[#2d2f36] bg-[#141517] px-2 py-1 text-xs text-[#f2f3f5] placeholder-[#7c828d] focus:border-[#5865f2] focus:outline-none"
                      />
                      <input
                        type="text"
                        value={newHrRecipient}
                        onChange={(e) => setNewHrRecipient(e.target.value)}
                        placeholder="Recipient / Prio"
                        className="rounded border border-[#2d2f36] bg-[#141517] px-2 py-1 text-xs text-[#f2f3f5] placeholder-[#7c828d] focus:border-[#5865f2] focus:outline-none"
                      />
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={newHrNote}
                        onChange={(e) => setNewHrNote(e.target.value)}
                        placeholder="Optional note"
                        className="flex-1 rounded border border-[#2d2f36] bg-[#141517] px-2 py-1 text-xs text-[#f2f3f5] placeholder-[#7c828d] focus:border-[#5865f2] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={addHardReserve}
                        className="rounded border border-[#2d2f36] bg-[#25272d] px-2.5 py-1 text-xs font-medium text-[#f2f3f5] hover:bg-[#2c2e36]"
                      >
                        + Add HR
                      </button>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-[#b5bac1]">
                    Tie-Breaker &amp; Attendance
                  </label>
                  <textarea
                    rows={3}
                    value={draftTieBreaker}
                    onChange={(e) => setDraftTieBreaker(e.target.value)}
                    className="mt-1 w-full rounded border border-[#2d2f36] bg-[#141517] p-2 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                  />
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingRules(false)}
                    className="rounded border border-[#2d2f36] bg-[#25272d] px-2.5 py-1 text-xs text-[#dbdee1]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={saveRulesEditor}
                    className="rounded bg-[#5865f2] px-3 py-1 text-xs font-semibold text-white hover:bg-[#4752c4]"
                  >
                    Save Rules
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-3 space-y-2.5">
                <div className="rounded border border-[#2d2f36] bg-[#141517] p-3">
                  <div className="text-[11px] font-semibold text-amber-300">
                    System
                  </div>
                  <div className="mt-1 text-xs font-medium text-[#f2f3f5]">
                    {config.lootRules.systemTitle}
                  </div>
                </div>

                <div className="rounded border border-[#2d2f36] bg-[#141517] p-3">
                  <div className="text-[11px] font-semibold text-amber-300">
                    Hard-Reserves for Tonight
                  </div>
                  {config.lootRules.hardReserves.length === 0 ? (
                    <p className="mt-1 text-xs text-[#949ba4]">
                      No hard-reserves listed.
                    </p>
                  ) : (
                    <ul className="mt-1.5 space-y-1 text-xs text-[#dbdee1]">
                      {config.lootRules.hardReserves.map((hr) => (
                        <li key={hr.id} className="flex items-start gap-1.5">
                          <span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-amber-300" />
                          <span>
                            <strong className="text-[#f2f3f5]">{hr.itemName}</strong>{' '}
                            → {hr.recipient}
                            {hr.note ? (
                              <span className="text-[#949ba4]"> ({hr.note})</span>
                            ) : null}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded border border-[#2d2f36] bg-[#141517] p-3">
                  <div className="text-[11px] font-semibold text-amber-300">
                    Tie-Breaker &amp; Bad-Luck Protection
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#dbdee1]">
                    {config.lootRules.tieBreakerNote}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Softres.it & Gargul Integration Links Card */}
          <div className="rounded-lg border border-[#2d2f36] bg-[#1e1f22] p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="inline-flex items-center gap-2 text-sm font-bold text-[#f2f3f5]">
                <Link2 size={15} className="text-[#c9cdfb]" />
                Softres.it &amp; Gargul Links
              </h3>
              {canEdit && !editingLinks && (
                <button
                  type="button"
                  onClick={openLinksEditor}
                  className="inline-flex items-center gap-1 rounded border border-[#2d2f36] bg-[#25272d] px-2 py-1 text-[11px] font-medium text-[#dbdee1] hover:bg-[#2c2e36] hover:text-white"
                >
                  <Edit3 size={11} />
                  Configure
                </button>
              )}
            </div>

            <p className="mt-1 text-[11px] text-[#949ba4]">
              Linked Softres.it sheets automatically attach to your{' '}
              <strong className="text-[#dbdee1]">Post Discord</strong> embeds.
            </p>

            {editingLinks ? (
              <div className="mt-3 space-y-3">
                <div>
                  <label className="text-[11px] font-semibold text-[#b5bac1]">
                    Master Softres.it URL / Raid Series Link
                  </label>
                  <input
                    type="text"
                    value={draftMasterUrl}
                    onChange={(e) => setDraftMasterUrl(e.target.value)}
                    placeholder="https://softres.it/raid/..."
                    className="mt-1 w-full rounded border border-[#2d2f36] bg-[#141517] px-2.5 py-1.5 text-xs text-[#f2f3f5] placeholder-[#7c828d] focus:border-[#5865f2] focus:outline-none"
                  />
                </div>

                {raidGroups.length > 1 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-[#b5bac1]">
                      Optional Per-Split Softres.it Overrides
                    </div>
                    {raidGroups.map((g) => (
                      <div key={g.id} className="flex items-center gap-2">
                        <span className="w-16 shrink-0 text-[11px] text-[#949ba4]">
                          {g.name}
                        </span>
                        <input
                          type="text"
                          value={draftRaidUrls[g.id] ?? ''}
                          onChange={(e) =>
                            setDraftRaidUrls((prev) => ({
                              ...prev,
                              [g.id]: e.target.value,
                            }))
                          }
                          placeholder="Uses Master URL if blank"
                          className="flex-1 rounded border border-[#2d2f36] bg-[#141517] px-2 py-1 text-xs text-[#f2f3f5] placeholder-[#7c828d] focus:border-[#5865f2] focus:outline-none"
                        />
                      </div>
                    ))}
                  </div>
                )}

                <div>
                  <label className="text-[11px] font-semibold text-[#b5bac1]">
                    Cutoff / Embed Note
                  </label>
                  <input
                    type="text"
                    value={draftCutoff}
                    onChange={(e) => setDraftCutoff(e.target.value)}
                    placeholder="Locks 15m before pull · Import to Gargul (/gl sr)"
                    className="mt-1 w-full rounded border border-[#2d2f36] bg-[#141517] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                  />
                </div>

                <div>
                  <div className="text-[11px] font-semibold text-[#b5bac1]">
                    External References
                  </div>
                  <div className="mt-1 space-y-1.5">
                    {draftLinks.map((lnk) => (
                      <div
                        key={lnk.id}
                        className="flex items-center justify-between gap-2 rounded border border-[#2d2f36] bg-[#141517] px-2.5 py-1.5 text-xs"
                      >
                        <span className="truncate text-[#f2f3f5]">
                          {lnk.label}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setDraftLinks((prev) =>
                              prev.filter((item) => item.id !== lnk.id),
                            )
                          }
                          className="text-[#949ba4] hover:text-[#fda4af]"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))}
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      <input
                        type="text"
                        value={newLinkLabel}
                        onChange={(e) => setNewLinkLabel(e.target.value)}
                        placeholder="Label (e.g. Raid Series)"
                        className="rounded border border-[#2d2f36] bg-[#141517] px-2 py-1 text-xs text-[#f2f3f5] placeholder-[#7c828d] focus:border-[#5865f2] focus:outline-none"
                      />
                      <input
                        type="text"
                        value={newLinkUrl}
                        onChange={(e) => setNewLinkUrl(e.target.value)}
                        placeholder="https://..."
                        className="rounded border border-[#2d2f36] bg-[#141517] px-2 py-1 text-xs text-[#f2f3f5] placeholder-[#7c828d] focus:border-[#5865f2] focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={addExternalLink}
                      className="rounded border border-[#2d2f36] bg-[#25272d] px-2.5 py-1 text-xs font-medium text-[#f2f3f5] hover:bg-[#2c2e36]"
                    >
                      + Add Link
                    </button>
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingLinks(false)}
                    className="rounded border border-[#2d2f36] bg-[#25272d] px-2.5 py-1 text-xs text-[#dbdee1]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={saveLinksEditor}
                    className="rounded bg-[#5865f2] px-3 py-1 text-xs font-semibold text-white hover:bg-[#4752c4]"
                  >
                    Save Links
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-3 space-y-2">
                {config.softresUrl ? (
                  <div className="flex items-center justify-between gap-2 rounded border border-[#5865f2]/40 bg-[#141517] px-3 py-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[#f2f3f5]">
                        <Award size={13} className="shrink-0 text-amber-300" />
                        <span>Master Softres.it Sheet</span>
                      </div>
                      <div className="truncate text-[11px] text-[#949ba4]">
                        {config.softresUrl}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyUrl('master', config.softresUrl!)
                        }
                        className="rounded border border-[#2d2f36] bg-[#1e1f22] p-1.5 text-[#dbdee1] hover:text-white"
                        title="Copy Softres.it link"
                      >
                        {copiedLinkId === 'master' ? (
                          <Check size={12} className="text-[#6ee7a0]" />
                        ) : (
                          <Copy size={12} />
                        )}
                      </button>
                      <a
                        href={config.softresUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded border border-[#2d2f36] bg-[#1e1f22] p-1.5 text-[#dbdee1] hover:text-white"
                        title="Open Softres.it sheet"
                      >
                        <ExternalLink size={12} />
                      </a>
                    </div>
                  </div>
                ) : (
                  <div className="rounded border border-dashed border-[#2d2f36] bg-[#141517] px-3 py-2.5 text-xs text-[#949ba4]">
                    No Softres.it link configured yet.
                    {canEdit && (
                      <button
                        type="button"
                        onClick={openLinksEditor}
                        className="ml-1.5 font-semibold text-[#c9cdfb] hover:underline"
                      >
                        Add link
                      </button>
                    )}
                  </div>
                )}

                {raidGroups
                  .filter((g) => Boolean(config.raidUrls?.[g.id]))
                  .map((g) => {
                    const url = config.raidUrls![g.id];
                    return (
                      <div
                        key={g.id}
                        className="flex items-center justify-between gap-2 rounded border border-[#2d2f36] bg-[#141517] px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[#f2f3f5]">
                            {g.name} Soft-Res Sheet
                          </div>
                          <div className="truncate text-[11px] text-[#949ba4]">
                            {url}
                          </div>
                        </div>
                        <a
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                          className="shrink-0 rounded border border-[#2d2f36] bg-[#1e1f22] p-1.5 text-[#dbdee1] hover:text-white"
                        >
                          <ExternalLink size={12} />
                        </a>
                      </div>
                    );
                  })}

                {config.externalLinks.map((lnk) => (
                  <a
                    key={lnk.id}
                    href={lnk.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between gap-2 rounded border border-[#2d2f36] bg-[#141517] px-3 py-2 text-xs font-medium text-[#dbdee1] transition-colors hover:border-[#4e5058] hover:text-white"
                  >
                    <span className="truncate">{lnk.label}</span>
                    <ExternalLink size={12} className="shrink-0 text-[#949ba4]" />
                  </a>
                ))}

                {config.cutoffNote && (
                  <p className="pt-1 text-[11px] text-[#949ba4]">
                    {config.cutoffNote}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      )}

      {/* Import Softres.it / Gargul Modal */}
      {showImportModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setShowImportModal(false)}
        >
          <div
            className="w-full max-w-xl rounded-lg border border-[#2d2f36] bg-[#1e1f22] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#2d2f36] pb-3">
              <div>
                <h3 className="text-sm font-bold text-[#f2f3f5]">
                  Import Soft-Reserves (Softres.it / Gargul / CSV)
                </h3>
                <p className="mt-0.5 text-[11px] text-[#949ba4]">
                  Supports native <strong>Gargul</strong> strings (with Raid Series bonus rolls), CSV exports, JSON, or Softres.it URLs.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="rounded p-1 text-[#949ba4] hover:bg-[#25272d] hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={(e) => void handleImportSubmit(e)} className="mt-4 space-y-3">
              <div className="flex items-center gap-3 text-xs">
                <label className="flex cursor-pointer items-center gap-1.5 text-[#dbdee1]">
                  <input
                    type="radio"
                    name="importMode"
                    checked={importMode === 'replace'}
                    onChange={() => setImportMode('replace')}
                    className="accent-[#5865f2]"
                  />
                  Replace current SRs
                </label>
                <label className="flex cursor-pointer items-center gap-1.5 text-[#dbdee1]">
                  <input
                    type="radio"
                    name="importMode"
                    checked={importMode === 'merge'}
                    onChange={() => setImportMode('merge')}
                    className="accent-[#5865f2]"
                  />
                  Merge / Append (multi-sheet splits)
                </label>
              </div>

              <textarea
                rows={7}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder="Paste your Softres.it Gargul export string, CSV export, JSON, or https://softres.it/raid/..."
                className="w-full rounded border border-[#2d2f36] bg-[#141517] p-3 font-mono text-xs text-[#f2f3f5] placeholder-[#7c828d] focus:border-[#5865f2] focus:outline-none"
                autoFocus
              />

              {importError && (
                <p className="rounded border border-[#f23f42]/40 bg-[#f23f42]/10 px-3 py-2 text-xs text-[#fda4af]">
                  {importError}
                </p>
              )}

              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-[#949ba4]">
                  Tip: On Softres.it, click <strong>Gargul</strong> to preserve Bad-Luck bonus rolls.
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowImportModal(false)}
                    className="rounded border border-[#2d2f36] bg-[#25272d] px-3 py-1.5 text-xs text-[#dbdee1]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={importing || !importText.trim()}
                    className="rounded bg-[#5865f2] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#4752c4] disabled:opacity-50"
                  >
                    {importing ? 'Importing...' : 'Import Soft-Reserves'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manual Add SR Modal */}
      {showAddSrModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setShowAddSrModal(false)}
        >
          <div
            className="w-full max-w-md rounded-lg border border-[#2d2f36] bg-[#1e1f22] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#2d2f36] pb-3">
              <h3 className="text-sm font-bold text-[#f2f3f5]">
                Add Soft-Reserve Manually
              </h3>
              <button
                type="button"
                onClick={() => setShowAddSrModal(false)}
                className="rounded p-1 text-[#949ba4] hover:bg-[#25272d] hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleAddManualSr} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="text-[11px] font-semibold text-[#b5bac1]">
                  Player Name *
                </label>
                <input
                  type="text"
                  list="drafted-raider-names"
                  required
                  value={manualPlayer}
                  onChange={(e) => setManualPlayer(e.target.value)}
                  placeholder="Character name"
                  className="mt-1 w-full rounded border border-[#2d2f36] bg-[#141517] px-2.5 py-1.5 text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                />
                <datalist id="drafted-raider-names">
                  {draftedRaiderNames.map((n) => (
                    <option key={n} value={n} />
                  ))}
                </datalist>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="text-[11px] font-semibold text-[#b5bac1]">
                    Item Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={manualItemName}
                    onChange={(e) => setManualItemName(e.target.value)}
                    placeholder="e.g. Drake Fang Talisman"
                    className="mt-1 w-full rounded border border-[#2d2f36] bg-[#141517] px-2.5 py-1.5 text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-[#b5bac1]">
                    Item ID
                  </label>
                  <input
                    type="number"
                    value={manualItemId}
                    onChange={(e) => setManualItemId(e.target.value)}
                    placeholder="19406"
                    className="mt-1 w-full rounded border border-[#2d2f36] bg-[#141517] px-2.5 py-1.5 text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-semibold text-[#b5bac1]">
                    Boss / Source
                  </label>
                  <input
                    type="text"
                    value={manualBoss}
                    onChange={(e) => setManualBoss(e.target.value)}
                    placeholder="Optional"
                    className="mt-1 w-full rounded border border-[#2d2f36] bg-[#141517] px-2.5 py-1.5 text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-[#b5bac1]">
                    BLP Bonus (+)
                  </label>
                  <input
                    type="number"
                    value={manualBonus}
                    onChange={(e) => setManualBonus(e.target.value)}
                    placeholder="0"
                    className="mt-1 w-full rounded border border-[#2d2f36] bg-[#141517] px-2.5 py-1.5 text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-[#b5bac1]">
                  Roll Note
                </label>
                <input
                  type="text"
                  value={manualNote}
                  onChange={(e) => setManualNote(e.target.value)}
                  placeholder="Optional note (e.g. MS > OS)"
                  className="mt-1 w-full rounded border border-[#2d2f36] bg-[#141517] px-2.5 py-1.5 text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddSrModal(false)}
                  className="rounded border border-[#2d2f36] bg-[#25272d] px-3 py-1.5 text-[#dbdee1]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded bg-[#5865f2] px-4 py-1.5 font-semibold text-white hover:bg-[#4752c4]"
                >
                  Add Soft-Reserve
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
