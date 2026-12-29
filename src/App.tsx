import {
  ArrowLeft,
  CalendarPlus,
  Check,
  ChevronDown,
  Cloud,
  CloudOff,
  Download,
  Edit3,
  Eraser,
  Eye,
  EyeOff,
  Gavel,
  Hammer,
  HelpCircle,
  History,
  Home,
  LayoutGrid,
  Lock,
  Minus,
  MoreHorizontal,
  Plus,
  Scale,
  ScrollText,
  Send,
  ShieldAlert,
  Shuffle,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdminSupportModal } from './components/AdminSupportModal';
import { BenchPanel } from './components/BenchPanel';
import { CharacterProfileProvider } from './components/CharacterProfileContext';
import { CraftingTab } from './components/CraftingTab';
import { GuildAuditLogModal } from './components/GuildAuditLogModal';
import { GuildEmblem } from './components/GuildEmblem';
import { GuildSelectorLanding } from './components/GuildSelectorLanding';
import { GuildSetupWizardModal, type SetupWizardStep } from './components/GuildSetupWizardModal';
import { HelpCenterTab, type HelpNavigateTab } from './components/HelpCenterTab';
import { LogsPanel } from './components/LogsPanel';
import { LootSoftResTab } from './components/LootSoftResTab';
import { OfficerLockModal } from './components/OfficerLockModal';
import { OnboardingTourModal, type TourTargetTab } from './components/OnboardingTourModal';
import { OverviewTab } from './components/OverviewTab';
import { RaidGroupCard } from './components/RaidGroupCard';
import { RaidHelperModal } from './components/RaidHelperModal';
import { RaidHistoryModal } from './components/RaidHistoryModal';
import { RosterOverviewTab } from './components/RosterOverviewTab';
import { RosterSidebar } from './components/RosterSidebar';
import { SplitFairnessPanel } from './components/SplitFairnessPanel';
import { isFlexActive, RAID_SIZE_META } from './data/wowForever';
import {
  cacheBnetProviderToken,
  canonicalizeGuildSlug,
  changeOfficerPasscode,
  DEFAULT_GUILD_ID,
  fetchCloudGuild,
  getCachedBnetProviderToken,
  getGuildRouteSlug,
  getGuildShareUrl,
  getSupabaseClient,
  invokeBnetSyncRoster,
  invokeBnetVerifyUser,
  invokeRaidHelperServerSync,
  invokeRaidHelperSync,
  invokeWclSync,
  isSupabaseConfigured,
  type OnlinePresence,
  resolveGuildIdFromLocation,
  rpcCreateRaidPreset,
  rpcDeleteRaider,
  rpcDeleteRaidHistory,
  rpcDeleteRaidPreset,
  rpcGenerateMyBnetSyncToken,
  rpcGetDiscordUserLinks,
  rpcGetGuildBnetAccountGroups,
  rpcGetMyBnetGuildStatus,
  rpcGetMyBnetSyncTokenStatus,
  rpcGetWclReports,
  rpcHasDiscordWebhook,
  rpcHasRaidHelperApiKey,
  rpcHasWclCredentials,
  rpcLogRaidHistory,
  rpcPostDiscordWebhook,
  rpcRenameRaidPreset,
  rpcReplaceEntirePlan,
  rpcRevokeMyBnetSyncToken,
  rpcSaveRaidDraft,
  rpcSaveRaidGroups,
  rpcSaveSoftresConfig,
  rpcSetDiscordUserLink,
  rpcSetDiscordWebhook,
  rpcSetRaidHelperApiKey,
  rpcSetWclCredentials,
  rpcUpdateGuildBnetSettings,
  rpcUpdateGuildProfile,
  rpcUpdatePlanConfig,
  rpcUpdateRaidHelperSettings,
  rpcUpdateWclSettings,
  rpcUpsertRaider,
  rpcUpsertRaidersBulk,
  signInWithBattleNet,
  signOutBattleNet,
  subscribeToCloudGuild,
  verifyOfficerPasscode,
} from './lib/supabaseSync';
import { rpcIsSiteAdmin } from './lib/adminApi';
import type {
  AuthMode,
  BnetAccountGroup,
  BnetGuildStatus,
  BnetRosterSyncResult,
  DiscordUserLink,
  DragPayload,
  GuildProfile,
  PartySwapHint,
  Raider,
  RaidGroup,
  RaidHelperSignupStatus,
  RaidHistoryEntry,
  RaidPreset,
  RaidSize,
  SoftResConfig,
  WclCharacterParse,
} from './types';
import {
  autoBalanceDraft,
  buildDiscordWebhookPayloads,
  buildMissingSrWebhookPayload,
  buildSingleRaidWebhookPayload,
  computeBenchStats,
  createId,
  createRaidPreset,
  findAltConflicts,
  getCharacterRootId,
  syncBenchIds,
  syncRaidGroups,
} from './utils/raidHelpers';
import {
  computeSoftResAnalysis,
  createDefaultSoftResConfig,
} from './utils/softresHelpers';

function getStorageKeyV2(guildId: string): string {
  return guildId === DEFAULT_GUILD_ID
    ? 'wow_forever_raid_planner_v2'
    : `wow_forever_raid_planner_v2:${guildId}`;
}

function getOfficerAuthKey(guildId: string): string {
  return guildId === DEFAULT_GUILD_ID
    ? 'wow_forever_officer_auth_v1'
    : `wow_forever_officer_auth_v1:${guildId}`;
}

function getGuildPrefsKey(guildId: string): string {
  return `wow_forever_guild_prefs:${guildId}`;
}

function loadGuildPrefs(guildId: string): {
  hideDraftPublic?: boolean;
  enableSoftres?: boolean;
} {
  try {
    const raw = localStorage.getItem(getGuildPrefsKey(guildId));
    if (raw) {
      return JSON.parse(raw) as {
        hideDraftPublic?: boolean;
        enableSoftres?: boolean;
      };
    }
  } catch {
    // ignore
  }
  return {};
}

function defaultPlanIdForGuild(guildId: string): string {
  return guildId === DEFAULT_GUILD_ID ? 'default' : `plan_${guildId}_default`;
}

const STORAGE_KEY_V1 = 'wow_forever_raid_planner_v1';

interface SavedStateV2 {
  raiders: Raider[];
  presets: RaidPreset[];
  activePresetId: string;
  history?: RaidHistoryEntry[];
}

interface LegacySavedStateV1 {
  raiders?: Raider[];
  raidSize?: RaidSize;
  groupCount?: number;
  raidGroups?: RaidGroup[];
}

interface SavedOfficerAuth {
  officerName: string;
  passcode: string;
}

function normalizePresets(
  rawPresets: RaidPreset[],
  validIds: Set<string>,
  defaultPlanId = 'default',
): RaidPreset[] {
  if (!Array.isArray(rawPresets) || rawPresets.length === 0) {
    return [createRaidPreset('Main Raid', 10, 2, defaultPlanId)];
  }
  return rawPresets.map((p, idx) => {
    const raidSize: RaidSize =
      p.raidSize === 10 || p.raidSize === 20 || p.raidSize === 40 ? p.raidSize : 10;
    const groupCount =
      typeof p.groupCount === 'number' && p.groupCount >= 1 && p.groupCount <= 8
        ? p.groupCount
        : 2;
    const raidGroups = syncRaidGroups(
      Array.isArray(p.raidGroups) ? p.raidGroups : [],
      groupCount,
      raidSize,
      validIds,
    );
    const draftedIds = new Set<string>();
    for (const g of raidGroups) {
      for (const id of g.slots) {
        if (id) draftedIds.add(id);
      }
    }
    return {
      ...p,
      id: p.id || (idx === 0 ? defaultPlanId : createId('plan')),
      name: p.name?.trim() || `Raid Night ${idx + 1}`,
      raidSize,
      groupCount,
      raidGroups,
      benchIds: syncBenchIds(p.benchIds, validIds, draftedIds),
    };
  });
}

function loadInitialState(guildId: string): SavedStateV2 {
  const storageKey = getStorageKeyV2(guildId);
  const fallbackPlanId = defaultPlanIdForGuild(guildId);
  try {
    const rawV2 = localStorage.getItem(storageKey);
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as Partial<SavedStateV2>;
      const raiders = Array.isArray(parsed.raiders) ? parsed.raiders : [];
      const validIds = new Set(raiders.map((r) => r.id));
      const presets = normalizePresets(parsed.presets ?? [], validIds, fallbackPlanId);
      const activePresetId = presets.some((p) => p.id === parsed.activePresetId)
        ? parsed.activePresetId!
        : presets[0].id;
      const history = Array.isArray(parsed.history) ? parsed.history : [];
      return { raiders, presets, activePresetId, history };
    }

    // Migrate cleanly from v1 storage only for default guild
    const rawV1 =
      guildId === DEFAULT_GUILD_ID ? localStorage.getItem(STORAGE_KEY_V1) : null;
    if (rawV1) {
      const parsed = JSON.parse(rawV1) as LegacySavedStateV1;
      const raiders = Array.isArray(parsed.raiders) ? parsed.raiders : [];
      const validIds = new Set(raiders.map((r) => r.id));
      const raidSize: RaidSize =
        parsed.raidSize === 10 || parsed.raidSize === 20 || parsed.raidSize === 40
          ? parsed.raidSize
          : 10;
      const groupCount =
        typeof parsed.groupCount === 'number' &&
        parsed.groupCount >= 1 &&
        parsed.groupCount <= 8
          ? parsed.groupCount
          : 2;
      const raidGroups = syncRaidGroups(
        Array.isArray(parsed.raidGroups) ? parsed.raidGroups : [],
        groupCount,
        raidSize,
        validIds,
      );
      const preset: RaidPreset = {
        id: fallbackPlanId,
        name: 'Main Raid',
        raidSize,
        groupCount,
        raidGroups,
      };
      return { raiders, presets: [preset], activePresetId: preset.id };
    }
  } catch {
    // Fallback to clean state
  }

  const defaultPreset = createRaidPreset('Main Raid', 10, 2, fallbackPlanId);
  return {
    raiders: [],
    presets: [defaultPreset],
    activePresetId: defaultPreset.id,
  };
}

function loadSavedOfficerAuth(guildId: string): SavedOfficerAuth | null {
  const key = getOfficerAuthKey(guildId);
  try {
    const raw = sessionStorage.getItem(key) ?? localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedOfficerAuth>;
    if (parsed.passcode) {
      return {
        officerName: parsed.officerName?.trim() || 'Officer',
        passcode: parsed.passcode,
      };
    }
  } catch {
    // ignore
  }
  return null;
}

function GuildPlannerWorkspace({
  guildId,
  onBackToGuilds,
}: {
  guildId: string;
  onBackToGuilds: () => void;
}) {
  const [guildProfile, setGuildProfile] = useState<GuildProfile>(() => {
    const localPrefs = loadGuildPrefs(guildId);
    return {
      id: guildId,
      name: guildId === DEFAULT_GUILD_ID ? '<Smilers>' : `<${guildId}>`,
      serverName: 'WoW: Forever',
      defaultPlanId: defaultPlanIdForGuild(guildId),
      hideDraftPublic: Boolean(localPrefs.hideDraftPublic),
      enableSoftres: localPrefs.enableSoftres !== false,
    };
  });
  const [guildNotFound, setGuildNotFound] = useState(false);

  const [initial] = useState<SavedStateV2>(() => loadInitialState(guildId));
  const [raiders, setRaiders] = useState<Raider[]>(initial.raiders);
  const [presets, setPresets] = useState<RaidPreset[]>(initial.presets);
  const [activePresetId, setActivePresetId] = useState<string>(initial.activePresetId);
  const [history, setHistory] = useState<RaidHistoryEntry[]>(initial.history ?? []);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [showSplitFairness, setShowSplitFairness] = useState(false);

  const activePreset = useMemo(
    () => presets.find((p) => p.id === activePresetId) ?? presets[0],
    [presets, activePresetId],
  );
  const raidSize = activePreset.raidSize;
  const groupCount = activePreset.groupCount;
  const raidGroups = activePreset.raidGroups;
  const benchIds = useMemo(() => activePreset.benchIds ?? [], [activePreset.benchIds]);
  const benchIdSet = useMemo(() => new Set(benchIds), [benchIds]);

  const [activeRaidId, setActiveRaidId] = useState<string>(
    activePreset.raidGroups[0]?.id ?? '',
  );
  const [selectedPoolRaiderId, setSelectedPoolRaiderId] = useState<string | null>(
    null,
  );
  const [wclCharacterParses, setWclCharacterParses] = useState<WclCharacterParse[]>([]);
  const [autoBalanceUseWcl, setAutoBalanceUseWcl] = useState(true);
  const [showDraftParses, setShowDraftParses] = useState<boolean>(() => {
    try {
      return localStorage.getItem('raidplanner_draft_show_parses_v1') !== '0';
    } catch {
      return true;
    }
  });
  const [activeTab, setActiveTab] = useState<'overview' | 'draft' | 'roster' | 'loot' | 'crafting' | 'logs' | 'help'>(() => {
    if (typeof window === 'undefined') return 'overview';
    const tab = (new URLSearchParams(window.location.search).get('tab') ?? '').toLowerCase();
    if (
      tab === 'sr' ||
      tab === 'softres' ||
      tab === 'loot' ||
      tab === 'history' ||
      tab === 'external'
    ) {
      return 'loot';
    }
    if (tab === 'crafting' || tab === 'recipes') return 'crafting';
    if (tab === 'roster' || tab === 'attendance' || tab === 'audit') return 'roster';
    if (tab === 'draft') return 'draft';
    if (tab === 'logs') return 'logs';
    if (tab === 'help' || tab === 'faq') return 'help';
    return 'overview';
  });

  // Persist active tab in URL query so refreshing returns to the same page
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    // Avoid altering query params mid-OAuth callback
    if (url.searchParams.has('code') || url.searchParams.has('error')) return;
    const currentTab = (url.searchParams.get('tab') ?? '').toLowerCase();

    if (activeTab === 'overview') {
      url.searchParams.delete('tab');
      url.searchParams.delete('week');
    } else if (activeTab === 'draft') {
      url.searchParams.set('tab', 'draft');
      url.searchParams.delete('week');
    } else if (activeTab === 'roster') {
      if (currentTab !== 'attendance' && currentTab !== 'audit') {
        url.searchParams.set('tab', 'roster');
      }
      url.searchParams.delete('week');
    } else if (activeTab === 'crafting') {
      url.searchParams.set('tab', 'crafting');
      url.searchParams.delete('week');
    } else if (activeTab === 'logs') {
      url.searchParams.set('tab', 'logs');
      url.searchParams.delete('week');
    } else if (activeTab === 'help') {
      url.searchParams.set('tab', 'help');
      url.searchParams.delete('week');
    } else if (
      currentTab !== 'sr' &&
      currentTab !== 'softres' &&
      currentTab !== 'loot' &&
      currentTab !== 'history' &&
      currentTab !== 'external'
    ) {
      url.searchParams.set('tab', 'sr');
    }

    const next = `${url.pathname}${url.search}${url.hash}`;
    const curr = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (next !== curr) {
      window.history.replaceState(null, '', next);
    }
  }, [activeTab]);
  const [, setDraggingPayload] = useState<DragPayload | null>(null);

  // Preset rename / create UI
  const [editingPresetName, setEditingPresetName] = useState(false);
  const [draftPresetName, setDraftPresetName] = useState('');
  const [postingAllDiscord, setPostingAllDiscord] = useState(false);
  const [postedAllDiscord, setPostedAllDiscord] = useState(false);
  const [hasDiscordWebhook, setHasDiscordWebhook] = useState(false);
  const [hasRaidHelperApiKey, setHasRaidHelperApiKey] = useState(false);
  const [hasWclCredentials, setHasWclCredentials] = useState(false);
  const [discordLinks, setDiscordLinks] = useState<DiscordUserLink[]>([]);
  const [showRaidHelperModal, setShowRaidHelperModal] = useState(false);
  const [showMoreDraftMenu, setShowMoreDraftMenu] = useState(false);
  const moreDraftMenuRef = useRef<HTMLDivElement | null>(null);
  const [isSiteAdmin, setIsSiteAdmin] = useState(false);
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [showGuildAuditLog, setShowGuildAuditLog] = useState(false);
  const [setupWizardState, setSetupWizardState] = useState<{
    open: boolean;
    step: SetupWizardStep;
  }>({ open: false, step: 1 });
  const [setupChecklistDismissed, setSetupChecklistDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(`raidplanner_setup_dismissed_v1:${guildId}`) === '1';
    } catch {
      return false;
    }
  });
  const [showTourModal, setShowTourModal] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const sp = new URLSearchParams(window.location.search);
    if (sp.has('code') || sp.has('error')) return false;
    try {
      return localStorage.getItem('raidplanner_tour_done_v1') !== '1';
    } catch {
      return false;
    }
  });
  const [hasSyncToken, setHasSyncToken] = useState(false);
  const [syncTokenCreatedAt, setSyncTokenCreatedAt] = useState<string | null>(null);
  const [syncTokenLastUsedAt, setSyncTokenLastUsedAt] = useState<string | null>(null);
  const [bnetAccountGroups, setBnetAccountGroups] = useState<BnetAccountGroup[]>([]);

  const [showImportExport, setShowImportExport] = useState(false);
  const [jsonInput, setJsonInput] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [copiedNotice, setCopiedNotice] = useState(false);

  // Supabase Cloud Sync & Officer Lock state
  const [savedAuth] = useState<SavedOfficerAuth | null>(() => loadSavedOfficerAuth(guildId));
  const [officerName, setOfficerName] = useState<string>(
    savedAuth?.officerName ?? 'Officer',
  );
  const [officerPasscode, setOfficerPasscode] = useState<string>(
    savedAuth?.passcode ?? '',
  );
  const [isUnlocked, setIsUnlocked] = useState<boolean>(false);
  const [initialOauthError] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const searchParams = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(
      window.location.hash.startsWith('#') ? window.location.hash.slice(1) : '',
    );
    const oauthErr =
      searchParams.get('error_description') ??
      hashParams.get('error_description') ??
      searchParams.get('error') ??
      hashParams.get('error');
    return oauthErr ? oauthErr.replace(/\+/g, ' ') : null;
  });
  const [showOfficerModal, setShowOfficerModal] = useState<boolean>(
    Boolean(initialOauthError),
  );
  const [syncStatus, setSyncStatus] = useState<
    'local' | 'connecting' | 'synced' | 'saving' | 'error'
  >(isSupabaseConfigured ? 'connecting' : 'local');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [altWarning, setAltWarning] = useState<string | null>(null);
  const altWarningTimerRef = useRef<number | null>(null);
  const [presence, setPresence] = useState<OnlinePresence>({
    total: 1,
    officers: 0,
    names: [],
  });

  // Optional Battle.net OAuth status (Phase 2 & 3 — seamless Hybrid / BNet-only unlock)
  const [bnetStatus, setBnetStatus] = useState<BnetGuildStatus | null>(null);
  const [bnetBusy, setBnetBusy] = useState<boolean>(false);
  const [bnetError, setBnetError] = useState<string | null>(initialOauthError);
  const [bnetEditPaused, setBnetEditPaused] = useState<boolean>(false);
  const bnetVerifyAttemptedRef = useRef<string | null>(null);

  const pendingWritesRef = useRef(0);
  const writeSeqRef = useRef(0);
  const remoteDebounceRef = useRef<number | null>(null);

  const effectiveAuthMode: AuthMode = guildProfile.authMode ?? 'passcode';
  const isBnetOfficerEligible =
    Boolean(bnetStatus?.is_officer) &&
    (effectiveAuthMode === 'hybrid' || effectiveAuthMode === 'bnet');
  const effectiveIsUnlocked =
    (effectiveAuthMode !== 'bnet' && isUnlocked) ||
    (isBnetOfficerEligible && !bnetEditPaused);
  const primaryBnetCharName = bnetStatus?.matching_characters?.[0]?.display_name;
  const effectiveOfficerName =
    isBnetOfficerEligible && !bnetEditPaused && primaryBnetCharName
      ? primaryBnetCharName
      : officerName;
  const canEdit = !isSupabaseConfigured || effectiveIsUnlocked;

  // Update browser tab title cleanly for the active guild
  useEffect(() => {
    document.title = `${guildProfile.name} — Raid Planner`;
  }, [guildProfile.name]);

  // Persist to localStorage as local cache / offline fallback (namespaced per guild)
  useEffect(() => {
    if (guildNotFound) return;
    const payload: SavedStateV2 = { raiders, presets, activePresetId, history };
    try {
      localStorage.setItem(getStorageKeyV2(guildId), JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
  }, [guildId, guildNotFound, raiders, presets, activePresetId, history]);

  const applyCloudGuild = useCallback(
    async (preserveError = false) => {
      if (!isSupabaseConfigured) return;
      const startSeq = writeSeqRef.current;
      try {
        const snap = await fetchCloudGuild(guildId);
        // Discard stale background sync if officer started a newer edit while fetching
        if (!preserveError && (pendingWritesRef.current > 0 || writeSeqRef.current !== startSeq)) {
          return;
        }
        if (!snap) {
          if (!preserveError) setSyncStatus('synced');
          return;
        }
        if (snap.notFound) {
          setGuildNotFound(true);
          setSyncStatus('synced');
          return;
        }
        setGuildNotFound(false);
        setGuildProfile(snap.guild);
        if (snap.presets.length === 0) {
          if (!preserveError) setSyncStatus('synced');
          return;
        }
        const validIds = new Set(snap.raiders.map((r) => r.id));
        const normalized = normalizePresets(
          snap.presets,
          validIds,
          snap.guild.defaultPlanId,
        );
        setRaiders(snap.raiders);
        setPresets(normalized);
        setHistory(snap.history ?? []);
        setActivePresetId((curr) =>
          normalized.some((p) => p.id === curr) ? curr : normalized[0].id,
        );
        if (!preserveError) {
          setSyncError(null);
          setSyncStatus('synced');
        }
        void rpcGetGuildBnetAccountGroups(guildId).then((groups) => {
          setBnetAccountGroups(groups);
        });
      } catch (err) {
        setSyncStatus('error');
        setSyncError(err instanceof Error ? err.message : 'Failed to load cloud plan');
      }
    },
    [guildId],
  );

  // Verify saved officer passcode & load initial cloud snapshot
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelled = false;
    const authStorageKey = getOfficerAuthKey(guildId);

    fetchCloudGuild(guildId)
      .then((snap) => {
        if (cancelled || !snap) return;
        if (snap.notFound) {
          setGuildNotFound(true);
          setSyncStatus('synced');
          return;
        }
        setGuildNotFound(false);
        setGuildProfile(snap.guild);
        if (snap.presets.length === 0) {
          setSyncStatus('synced');
          return;
        }
        const validIds = new Set(snap.raiders.map((r) => r.id));
        const normalized = normalizePresets(
          snap.presets,
          validIds,
          snap.guild.defaultPlanId,
        );
        setRaiders(snap.raiders);
        setPresets(normalized);
        setHistory(snap.history ?? []);
        setActivePresetId((curr) =>
          normalized.some((p) => p.id === curr) ? curr : normalized[0].id,
        );
        setSyncError(null);
        setSyncStatus('synced');
      })
      .catch((err) => {
        if (cancelled) return;
        setSyncStatus('error');
        setSyncError(err instanceof Error ? err.message : 'Failed to load cloud plan');
      });

    if (savedAuth?.passcode) {
      verifyOfficerPasscode(guildId, savedAuth.passcode)
        .then((ok) => {
          if (cancelled) return;
          if (ok) {
            setIsUnlocked(true);
          } else {
            sessionStorage.removeItem(authStorageKey);
            localStorage.removeItem(authStorageKey);
            setOfficerPasscode('');
            setIsUnlocked(false);
          }
        })
        .catch(() => {
          if (!cancelled) setIsUnlocked(false);
        });
    }

    void rpcHasDiscordWebhook(guildId).then((has) => {
      if (!cancelled) setHasDiscordWebhook(has);
    });
    void rpcHasRaidHelperApiKey(guildId).then((has) => {
      if (!cancelled) setHasRaidHelperApiKey(has);
    });
    void rpcHasWclCredentials(guildId).then((has) => {
      if (!cancelled) setHasWclCredentials(has);
    });
    void rpcGetDiscordUserLinks(guildId).then((links) => {
      if (!cancelled) setDiscordLinks(links);
    });
    void rpcGetGuildBnetAccountGroups(guildId).then((groups) => {
      if (!cancelled) setBnetAccountGroups(groups);
    });

    return () => {
      cancelled = true;
    };
  }, [guildId, savedAuth]);

  // Subscribe to Supabase Realtime + Presence
  useEffect(() => {
    if (!isSupabaseConfigured || guildNotFound) return;

    const unsubscribe = subscribeToCloudGuild(
      guildId,
      {
        name: effectiveIsUnlocked ? effectiveOfficerName : 'Raider (Read-Only)',
        isOfficer: effectiveIsUnlocked,
      },
      () => {
        if (pendingWritesRef.current > 0) return;
        if (remoteDebounceRef.current) {
          window.clearTimeout(remoteDebounceRef.current);
        }
        remoteDebounceRef.current = window.setTimeout(() => {
          if (pendingWritesRef.current === 0) {
            void applyCloudGuild();
          }
        }, 120);
      },
      (nextPresence) => setPresence(nextPresence),
      (status) => {
        if (status === 'SUBSCRIBED') {
          setSyncStatus((prev) => (prev === 'saving' ? prev : 'synced'));
        } else if (status === 'ERROR') {
          setSyncStatus('error');
        }
      },
    );

    return () => {
      if (remoteDebounceRef.current) {
        window.clearTimeout(remoteDebounceRef.current);
      }
      unsubscribe();
    };
  }, [applyCloudGuild, effectiveIsUnlocked, effectiveOfficerName, guildId, guildNotFound]);

  // Battle.net OAuth listener & initial status load (non-blocking / optional)
  const bnetMetaRef = useRef<{ region?: string | null; namespace?: string | null }>({});
  const isUnlockedRef = useRef<boolean>(isUnlocked);
  useEffect(() => {
    bnetMetaRef.current = {
      region: guildProfile.bnetRegion,
      namespace: guildProfile.bnetNamespace,
    };
  }, [guildProfile.bnetRegion, guildProfile.bnetNamespace]);
  useEffect(() => {
    isUnlockedRef.current = isUnlocked;
  }, [isUnlocked]);

  const refreshBnetStatus = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    try {
      const status = await rpcGetMyBnetGuildStatus(guildId);
      setBnetStatus(status);
      const topChar = status?.matching_characters?.[0]?.display_name;
      if (status?.is_officer && topChar && !isUnlockedRef.current) {
        setOfficerName(topChar);
      }
    } catch {
      // Keep UI unaffected if optional Phase 1 RPC isn't configured on an env
    }
  }, [guildId]);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const client = getSupabaseClient();
    if (!client) return;

    let active = true;

    // Clean any OAuth error params from the URL bar once captured
    if (initialOauthError && typeof window !== 'undefined') {
      const searchParams = new URLSearchParams(window.location.search);
      searchParams.delete('error');
      searchParams.delete('error_code');
      searchParams.delete('error_description');
      const nextQuery = searchParams.toString();
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}`,
      );
    }

    const verifyWithProviderToken = async (providerToken: string) => {
      if (bnetVerifyAttemptedRef.current === providerToken) return;
      bnetVerifyAttemptedRef.current = providerToken;
      cacheBnetProviderToken(providerToken);
      setBnetBusy(true);
      setBnetError(null);
      try {
        const res = await invokeBnetVerifyUser({
          providerToken,
          guildId,
          region: bnetMetaRef.current.region,
          namespace: bnetMetaRef.current.namespace,
        });
        if (active) {
          setBnetStatus(res);
          const topChar = res.matching_characters?.[0]?.display_name;
          if (res.is_officer && topChar) {
            setOfficerName((curr) => (curr === 'Officer' ? topChar : curr));
          }
        }
      } catch (err) {
        if (active) {
          setBnetError(
            err instanceof Error
              ? err.message
              : 'Could not verify Battle.net characters.',
          );
          setShowOfficerModal(true);
        }
      } finally {
        setBnetBusy(false);
      }
    };

    const { data: authSub } = client.auth.onAuthStateChange((event, session) => {
      if (session?.provider_token) {
        void verifyWithProviderToken(session.provider_token);
      } else if (event === 'SIGNED_OUT') {
        cacheBnetProviderToken(null);
        bnetVerifyAttemptedRef.current = null;
        if (active) {
          setBnetStatus(null);
          setBnetError(null);
        }
      } else if (session) {
        void refreshBnetStatus();
      }
    });

    void client.auth.getSession().then(({ data }) => {
      if (!active) return;
      if (data.session?.provider_token) {
        void verifyWithProviderToken(data.session.provider_token);
      } else if (data.session) {
        void refreshBnetStatus();
      }
    });

    return () => {
      active = false;
      authSub.subscription.unsubscribe();
    };
  }, [guildId, initialOauthError, refreshBnetStatus]);

  const handleBnetSignIn = useCallback(async () => {
    setBnetError(null);
    setBnetBusy(true);
    try {
      await signInWithBattleNet();
    } catch (err) {
      setBnetError(
        err instanceof Error
          ? err.message
          : 'Battle.net sign-in is not configured yet in Supabase Auth.',
      );
      setBnetBusy(false);
    }
  }, []);

  const handleBnetSignOut = useCallback(async () => {
    setBnetError(null);
    setBnetBusy(true);
    try {
      await signOutBattleNet();
      setBnetStatus(null);
      setBnetEditPaused(false);
      setHasSyncToken(false);
      setSyncTokenCreatedAt(null);
      setSyncTokenLastUsedAt(null);
    } catch (err) {
      setBnetError(err instanceof Error ? err.message : 'Failed to sign out.');
    } finally {
      setBnetBusy(false);
    }
  }, []);

  const handleBnetReverify = useCallback(async () => {
    setBnetError(null);
    const cachedToken = getCachedBnetProviderToken();
    if (!cachedToken) {
      // No live Battle.net OAuth token in session; re-initiate OAuth to fetch fresh one
      await handleBnetSignIn();
      return;
    }
    setBnetBusy(true);
    try {
      const res = await invokeBnetVerifyUser({
        providerToken: cachedToken,
        guildId,
        region: guildProfile.bnetRegion,
        namespace: guildProfile.bnetNamespace,
      });
      setBnetStatus(res);
    } catch (err) {
      setBnetError(
        err instanceof Error
          ? `${err.message} (Click Sign in with Battle.net if your session expired.)`
          : 'Could not re-verify Battle.net characters.',
      );
    } finally {
      setBnetBusy(false);
    }
  }, [guildId, guildProfile.bnetNamespace, guildProfile.bnetRegion, handleBnetSignIn]);

  const handleBnetSyncRoster = useCallback(
    async (options: {
      importToRoster: boolean;
      importRanks: number[];
      minLevel: number;
    }): Promise<BnetRosterSyncResult> => {
      const result = await invokeBnetSyncRoster({
        guildId,
        passcode: officerPasscode || undefined,
        importToRoster: options.importToRoster,
        planId: activePreset.id,
        importRanks: options.importRanks,
        minLevel: options.minLevel,
      });
      await Promise.all([applyCloudGuild(true), refreshBnetStatus()]);
      return result;
    },
    [activePreset.id, applyCloudGuild, guildId, officerPasscode, refreshBnetStatus],
  );

  const updateActivePreset = useCallback(
    (updater: (preset: RaidPreset) => RaidPreset) => {
      setPresets((prev) =>
        prev.map((p) => (p.id === activePreset.id ? updater(p) : p)),
      );
    },
    [activePreset.id],
  );

  const handleSaveBnetSettings = useCallback(
    async (options: {
      authMode?: AuthMode;
      officerRanks?: number[];
      importRanks?: number[];
      minLevel?: number;
      rankLabels?: Record<string, string>;
    }) => {
      await rpcUpdateGuildBnetSettings({
        guildId,
        passcode: officerPasscode || undefined,
        authMode: options.authMode,
        officerRanks: options.officerRanks,
        importRanks: options.importRanks,
        minLevel: options.minLevel,
        rankLabels: options.rankLabels,
      });
      await Promise.all([applyCloudGuild(true), refreshBnetStatus()]);
    },
    [applyCloudGuild, guildId, officerPasscode, refreshBnetStatus],
  );

  // Refresh personal Battle.net-tied desktop sync token status when BNet login changes
  const bnetLinkedKey = `${guildId}:${Boolean(bnetStatus?.linked)}:${Boolean(bnetStatus?.is_officer)}`;
  useEffect(() => {
    if (!isSupabaseConfigured || !bnetStatus?.linked) return;
    let cancelled = false;
    void rpcGetMyBnetSyncTokenStatus(guildId).then((info) => {
      if (cancelled) return;
      setHasSyncToken(info.configured);
      setSyncTokenCreatedAt(info.createdAt);
      setSyncTokenLastUsedAt(info.lastUsedAt);
    });
    return () => {
      cancelled = true;
    };
  }, [guildId, bnetLinkedKey, bnetStatus?.linked]);

  const handleGenerateSyncToken = useCallback(async (): Promise<string> => {
    const token = await rpcGenerateMyBnetSyncToken(guildId);
    setHasSyncToken(true);
    setSyncTokenCreatedAt(new Date().toISOString());
    setSyncTokenLastUsedAt(null);
    return token;
  }, [guildId]);

  const handleRevokeSyncToken = useCallback(async (): Promise<void> => {
    await rpcRevokeMyBnetSyncToken(guildId);
    setHasSyncToken(false);
    setSyncTokenCreatedAt(null);
    setSyncTokenLastUsedAt(null);
  }, [guildId]);

  const runCloudWrite = useCallback(
    async (
      fn: () => Promise<void>,
      options?: { keepLocalOnMissingSchema?: boolean },
    ) => {
      if (!isSupabaseConfigured || !effectiveIsUnlocked) return;
      if (!officerPasscode && !(isBnetOfficerEligible && !bnetEditPaused)) return;
      pendingWritesRef.current += 1;
      writeSeqRef.current += 1;
      setSyncStatus('saving');
      setSyncError(null);
      try {
        await fn();
        const nowIso = new Date().toISOString();
        setPresets((prev) =>
          prev.map((p) =>
            p.id === activePreset.id
              ? { ...p, updatedBy: effectiveOfficerName, updatedAt: nowIso }
              : p,
          ),
        );
        setSyncStatus('synced');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Cloud sync failed';
        const isMissingSchema =
          msg.includes('PGRST202') ||
          msg.includes('42703') ||
          msg.includes('save_softres_config') ||
          msg.includes('softres_config');

        if (options?.keepLocalOnMissingSchema && isMissingSchema) {
          setSyncError(
            'Run supabase/migrations/20261207160000_softres_loot.sql (or schema.sql) in Supabase SQL Editor to sync Soft-Reserves to cloud. Changes are kept locally for now.',
          );
          setSyncStatus('error');
          return;
        }

        setSyncError(msg);
        setSyncStatus('error');
        if (msg.toLowerCase().includes('invalid officer passcode')) {
          const authKey = getOfficerAuthKey(guildId);
          setIsUnlocked(false);
          setOfficerPasscode('');
          sessionStorage.removeItem(authKey);
          localStorage.removeItem(authKey);
          setShowOfficerModal(true);
        } else if (msg.toLowerCase().includes('battle.net officer verification required')) {
          setBnetEditPaused(true);
          setShowOfficerModal(true);
        } else {
          void applyCloudGuild(true);
        }
      } finally {
        pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1);
      }
    },
    [
      activePreset.id,
      applyCloudGuild,
      bnetEditPaused,
      effectiveIsUnlocked,
      effectiveOfficerName,
      guildId,
      isBnetOfficerEligible,
      officerPasscode,
    ],
  );

  const handleUnlockOfficer = async (
    name: string,
    passcode: string,
    remember: boolean,
  ): Promise<boolean> => {
    const ok = await verifyOfficerPasscode(guildId, passcode);
    if (!ok) return false;
    const authKey = getOfficerAuthKey(guildId);
    setOfficerName(name);
    setOfficerPasscode(passcode);
    setIsUnlocked(true);
    const payload = JSON.stringify({ officerName: name, passcode });
    sessionStorage.setItem(authKey, payload);
    if (remember) {
      localStorage.setItem(authKey, payload);
    } else {
      localStorage.removeItem(authKey);
    }
    return true;
  };

  const handleLockOfficer = () => {
    const authKey = getOfficerAuthKey(guildId);
    setIsUnlocked(false);
    setOfficerPasscode('');
    if (isBnetOfficerEligible) {
      setBnetEditPaused(true);
    }
    sessionStorage.removeItem(authKey);
    localStorage.removeItem(authKey);
  };

  const handleResumeBnetEditing = () => {
    setBnetEditPaused(false);
  };

  const handleChangeOfficerPasscode = async (
    currentPass: string,
    newPass: string,
  ) => {
    const ok = await changeOfficerPasscode(guildId, currentPass, newPass);
    if (ok) {
      const authKey = getOfficerAuthKey(guildId);
      setOfficerPasscode(newPass);
      const payload = JSON.stringify({ officerName, passcode: newPass });
      sessionStorage.setItem(authKey, payload);
      if (localStorage.getItem(authKey)) {
        localStorage.setItem(authKey, payload);
      }
    }
  };

  const handleUpdateGuildProfile = async (
    name: string,
    serverName: string,
    options?: { hideDraftPublic?: boolean; enableSoftres?: boolean },
  ) => {
    if (!canEdit) return;
    const nextHide = options?.hideDraftPublic ?? Boolean(guildProfile.hideDraftPublic);
    const nextSoftres = options?.enableSoftres ?? guildProfile.enableSoftres !== false;
    try {
      localStorage.setItem(
        getGuildPrefsKey(guildId),
        JSON.stringify({ hideDraftPublic: nextHide, enableSoftres: nextSoftres }),
      );
    } catch {
      // ignore
    }
    setGuildProfile((prev) => ({
      ...prev,
      name: name.trim() || prev.name,
      serverName: serverName.trim() || prev.serverName,
      hideDraftPublic: nextHide,
      enableSoftres: nextSoftres,
    }));
    await rpcUpdateGuildProfile(guildId, officerPasscode, name, serverName, {
      hideDraftPublic: nextHide,
      enableSoftres: nextSoftres,
    });
  };

  const handleToggleHideDraft = () => {
    if (!canEdit) return;
    const nextHide = !guildProfile.hideDraftPublic;
    void handleUpdateGuildProfile(guildProfile.name, guildProfile.serverName, {
      hideDraftPublic: nextHide,
    }).catch((err) => {
      setSyncError(
        err instanceof Error ? err.message : 'Failed to update draft visibility',
      );
    });
  };

  useEffect(() => {
    if (!showMoreDraftMenu) return;
    const onDocMouseDown = (e: MouseEvent) => {
      if (moreDraftMenuRef.current && !moreDraftMenuRef.current.contains(e.target as Node)) {
        setShowMoreDraftMenu(false);
      }
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, [showMoreDraftMenu]);

  const handleCloseTour = (markCompleted: boolean) => {
    setShowTourModal(false);
    if (markCompleted) {
      try {
        localStorage.setItem('raidplanner_tour_done_v1', '1');
      } catch {
        // ignore storage errors
      }
    }
  };

  // Check server-side site-admin allowlist (app_admins) for the owner's Battle.net account
  useEffect(() => {
    if (!bnetStatus?.linked) return;
    let cancelled = false;
    void rpcIsSiteAdmin()
      .then((ok) => {
        if (!cancelled) setIsSiteAdmin(ok);
      })
      .catch(() => {
        if (!cancelled) setIsSiteAdmin(false);
      });
    return () => {
      cancelled = true;
    };
  }, [bnetStatus?.linked]);

  const handleTourNavigate = (
    tab: TourTargetTab,
    subTab?: 'sr' | 'history' | 'attendance',
  ) => {
    if (tab === 'settings') {
      setShowOfficerModal(true);
      return;
    }
    if (tab === 'loot' && subTab) {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', subTab);
      window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
    }
    if (tab === 'roster' && subTab === 'attendance') {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', 'attendance');
      url.searchParams.delete('week');
      window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
    }
    setActiveTab(tab);
  };

  const handlePushLocalToCloud = async () => {
    await runCloudWrite(() =>
      rpcReplaceEntirePlan(
        guildId,
        activePreset.id,
        officerPasscode,
        officerName,
        raidSize,
        groupCount,
        raiders,
        raidGroups,
        benchIds,
      ),
    );
  };

  const raiderMap = useMemo(
    () => new Map(raiders.map((r) => [r.id, r])),
    [raiders],
  );

  const handleSaveDiscordWebhook = async (webhookUrl: string): Promise<boolean> => {
    const saved = await rpcSetDiscordWebhook(
      guildId,
      officerPasscode,
      webhookUrl,
    );
    setHasDiscordWebhook(saved);
    return saved;
  };

  const handleSaveRaidHelperApiKey = async (apiKey: string): Promise<boolean> => {
    const saved = await rpcSetRaidHelperApiKey(guildId, officerPasscode, apiKey);
    setHasRaidHelperApiKey(saved);
    return saved;
  };

  const handleSaveRaidHelperSettings = async (options: {
    serverId: string;
    channelId: string;
    autoSyncEnabled: boolean;
  }) => {
    await rpcUpdateRaidHelperSettings({
      guildId,
      passcode: officerPasscode,
      serverId: options.serverId,
      channelId: options.channelId,
      autoSyncEnabled: options.autoSyncEnabled,
    });
    await applyCloudGuild(true);
  };

  const handleSyncRaidHelperServer = async () => {
    const res = await invokeRaidHelperServerSync({
      guildId,
      passcode: officerPasscode || undefined,
    });
    await applyCloudGuild(true);
    return res;
  };

  const handleSaveWclCredentials = async (
    clientId: string,
    clientSecret: string,
  ): Promise<boolean> => {
    const saved = await rpcSetWclCredentials(
      guildId,
      officerPasscode,
      clientId,
      clientSecret,
    );
    setHasWclCredentials(saved);
    return saved;
  };

  const handleSaveWclSettings = async (options: {
    guildName: string;
    serverSlug: string;
    serverRegion: string;
    endpointHost: string;
    showParsesPublic: boolean;
    showConsumablesPublic: boolean;
    reportLimit?: number;
  }) => {
    await rpcUpdateWclSettings({
      guildId,
      passcode: officerPasscode,
      guildName: options.guildName,
      serverSlug: options.serverSlug,
      serverRegion: options.serverRegion,
      endpointHost: options.endpointHost,
      showParsesPublic: options.showParsesPublic,
      showConsumablesPublic: options.showConsumablesPublic,
      reportLimit: options.reportLimit,
    });
    await applyCloudGuild(true);
  };

  const handleSyncWclLatest = async () => {
    const res = await invokeWclSync({
      guildId,
      passcode: officerPasscode || undefined,
      syncAttendance: true,
    });
    await applyCloudGuild(true);
    return res;
  };

  const handleSyncRaidHelper = async (eventId: string) => {
    const targetPlanId = activePreset.id;
    const data = await invokeRaidHelperSync({
      guildId,
      planId: targetPlanId,
      eventId,
      passcode: officerPasscode || undefined,
    });
    updateActivePreset((p) => ({
      ...p,
      raidHelperEventId: data.eventId,
      raidHelperSignups: data,
    }));
  };

  const handleLinkDiscordUser = async (
    discordUserId: string,
    raiderId: string | null,
    discordName: string,
  ) => {
    await rpcSetDiscordUserLink(
      guildId,
      officerPasscode,
      discordUserId,
      raiderId,
      discordName,
    );
    const updated = await rpcGetDiscordUserLinks(guildId);
    setDiscordLinks(updated);
  };

  // Fetch WCL Best Perf. Avg for officers so Auto-Balance can distribute splits evenly
  useEffect(() => {
    if (!canEdit || !isSupabaseConfigured) return;
    let cancelled = false;
    void rpcGetWclReports(guildId, officerPasscode)
      .then((resp) => {
        if (!cancelled) {
          setWclCharacterParses(Array.isArray(resp.characterParses) ? resp.characterParses : []);
        }
      })
      .catch(() => {
        // Leave existing parses untouched on transient failure
      });
    return () => {
      cancelled = true;
    };
  }, [canEdit, guildId, officerPasscode]);

  const displayParseByRaiderId = useMemo(() => {
    const map = new Map<string, number>();
    if (!canEdit || wclCharacterParses.length === 0) return map;
    const slugify = (raw: string): string =>
      raw
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '-')
        .replace(/[^a-z0-9-]/g, '');
    const avgBySlug = new Map<string, number>();
    for (const cp of wclCharacterParses) {
      if (cp.bestPerfAvg === null || cp.bestPerfAvg <= 0) continue;
      const s = (cp.characterSlug || slugify(cp.characterName)).trim().toLowerCase();
      if (s) avgBySlug.set(s, cp.bestPerfAvg);
    }
    for (const r of raiders) {
      const avg = avgBySlug.get(slugify(r.name));
      if (typeof avg === 'number' && Number.isFinite(avg) && avg > 0) {
        map.set(r.id, avg);
      }
    }
    return map;
  }, [canEdit, raiders, wclCharacterParses]);

  const parseAvgByRaiderId = useMemo(() => {
    const map = new Map<string, number>();
    if (!canEdit || wclCharacterParses.length === 0) return map;
    const slugify = (raw: string): string =>
      raw
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '-')
        .replace(/[^a-z0-9-]/g, '');
    const avgBySlug = new Map<string, number>();
    for (const cp of wclCharacterParses) {
      if (cp.bestPerfAvg === null || cp.bestPerfAvg <= 0 || cp.bossKills < 3) continue;
      const s = (cp.characterSlug || slugify(cp.characterName)).trim().toLowerCase();
      if (s) avgBySlug.set(s, cp.bestPerfAvg);
    }
    for (const r of raiders) {
      const avg = avgBySlug.get(slugify(r.name));
      if (typeof avg === 'number' && Number.isFinite(avg) && avg > 0) {
        map.set(r.id, avg);
      }
    }
    return map;
  }, [canEdit, raiders, wclCharacterParses]);

  const signupStatusByRaiderId = useMemo(() => {
    const map = new Map<string, RaidHelperSignupStatus>();
    const signups = activePreset.raidHelperSignups?.signups;
    if (!signups || signups.length === 0) return map;
    const linkMap = new Map(discordLinks.map((l) => [l.discord_user_id, l.raider_id]));
    for (const s of signups) {
      const raiderId = linkMap.get(s.userId);
      if (raiderId) map.set(raiderId, s.status);
    }
    return map;
  }, [activePreset.raidHelperSignups, discordLinks]);

  const handleTestDiscordWebhook = async () => {
    await rpcPostDiscordWebhook(guildId, officerPasscode, {
      username: `${guildProfile.name} Raid Planner`,
      embeds: [
        {
          title: `${guildProfile.name} — Webhook Connected`,
          url: getGuildShareUrl(guildId),
          color: 0x23a559,
          description: `Discord rich embeds are ready for **${activePreset.name}** (${raidSize}-Man).`,
          footer: { text: `Tested by ${officerName}` },
          timestamp: new Date().toISOString(),
        },
      ],
    });
  };

  const presetSoftresConfig = activePreset.softresConfig;
  const softresConfig: SoftResConfig = useMemo(() => {
    const defaults = createDefaultSoftResConfig();
    if (!presetSoftresConfig) return defaults;
    return {
      ...defaults,
      ...presetSoftresConfig,
      lootRules: {
        ...defaults.lootRules,
        ...(presetSoftresConfig.lootRules ?? {}),
        hardReserves: Array.isArray(presetSoftresConfig.lootRules?.hardReserves)
          ? presetSoftresConfig.lootRules.hardReserves
          : defaults.lootRules.hardReserves,
      },
      externalLinks: Array.isArray(presetSoftresConfig.externalLinks)
        ? presetSoftresConfig.externalLinks
        : defaults.externalLinks,
      entries: Array.isArray(presetSoftresConfig.entries)
        ? presetSoftresConfig.entries
        : [],
    };
  }, [presetSoftresConfig]);

  const softresAnalysis = useMemo(
    () => computeSoftResAnalysis(softresConfig, raidGroups, raiderMap, 'all'),
    [softresConfig, raidGroups, raiderMap],
  );

  const handlePostAllDiscord = async () => {
    if (!canEdit || !isSupabaseConfigured) return;
    if (!hasDiscordWebhook) {
      setShowOfficerModal(true);
      return;
    }
    setPostingAllDiscord(true);
    setSyncError(null);
    try {
      const payloads = buildDiscordWebhookPayloads(
        activePreset.name,
        raidGroups,
        raiderMap,
        raidSize,
        benchIds,
        officerName,
        {
          guildName: guildProfile.name,
          ...(enableSoftres
            ? {
                softresUrl: softresConfig.softresUrl,
                raidUrls: softresConfig.raidUrls,
                locked: softresConfig.locked,
                cutoffNote: softresConfig.cutoffNote,
              }
            : {}),
        },
      );
      for (const payload of payloads) {
        await rpcPostDiscordWebhook(guildId, officerPasscode, payload);
      }
      setPostedAllDiscord(true);
      setTimeout(() => setPostedAllDiscord(false), 2500);
    } catch (err) {
      setSyncError(
        err instanceof Error ? err.message : 'Failed to post embed to Discord',
      );
    } finally {
      setPostingAllDiscord(false);
    }
  };

  const handlePostSingleRaidDiscord = async (raid: RaidGroup) => {
    if (!canEdit || !isSupabaseConfigured || !hasDiscordWebhook) return;
    setSyncError(null);
    try {
      const payload = buildSingleRaidWebhookPayload(
        raid,
        raiderMap,
        raidSize,
        officerName,
        raidGroups.length > 1 ? activePreset.name : undefined,
        {
          guildName: guildProfile.name,
          ...(enableSoftres
            ? {
                softresUrl:
                  softresConfig.raidUrls?.[raid.id] || softresConfig.softresUrl,
                locked: softresConfig.locked,
                cutoffNote: softresConfig.cutoffNote,
              }
            : {}),
        },
      );
      await rpcPostDiscordWebhook(guildId, officerPasscode, payload);
    } catch (err) {
      setSyncError(
        err instanceof Error ? err.message : 'Failed to post raid embed to Discord',
      );
      throw err;
    }
  };

  const handleUpdateSoftresConfig = (next: SoftResConfig) => {
    if (!canEdit) return;
    const targetPlanId = activePreset.id;
    updateActivePreset((p) => ({
      ...p,
      softresConfig: next,
    }));
    void runCloudWrite(
      () =>
        rpcSaveSoftresConfig(
          guildId,
          targetPlanId,
          officerPasscode,
          officerName,
          next,
        ),
      { keepLocalOnMissingSchema: true },
    );
  };

  const handlePingMissingSrDiscord = async (
    missingRaiders: Raider[],
    filterLabel: string,
    softresUrl?: string,
  ) => {
    if (!canEdit || !isSupabaseConfigured || !hasDiscordWebhook) return;
    setSyncError(null);
    try {
      const payload = buildMissingSrWebhookPayload(
        activePreset.name,
        filterLabel,
        missingRaiders,
        softresUrl,
        officerName,
        guildProfile.name,
      );
      await rpcPostDiscordWebhook(guildId, officerPasscode, payload);
    } catch (err) {
      setSyncError(
        err instanceof Error ? err.message : 'Failed to send SR reminder to Discord',
      );
      throw err;
    }
  };

  const effectiveActiveRaidId = raidGroups.some((g) => g.id === activeRaidId)
    ? activeRaidId
    : (raidGroups[0]?.id ?? '');

  const assignedRaiderToRaidName = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of raidGroups) {
      for (const id of g.slots) {
        if (id) map.set(id, g.name);
      }
    }
    return map;
  }, [raidGroups]);

  const nightAltConflicts = useMemo(
    () =>
      findAltConflicts(
        Array.from(assignedRaiderToRaidName.keys()),
        raiderMap,
      ),
    [assignedRaiderToRaidName, raiderMap],
  );

  const benchStats = useMemo(() => computeBenchStats(history), [history]);

  const totalSlots = raidSize * groupCount;
  const totalDrafted = assignedRaiderToRaidName.size;

  // Preset Management Handlers
  const handleCreatePreset = () => {
    if (!canEdit) return;
    const nextNum = presets.length + 1;
    const newPreset = createRaidPreset(`Raid Night ${nextNum}`, raidSize, groupCount);
    setPresets((prev) => [...prev, newPreset]);
    setActivePresetId(newPreset.id);
    setDraftPresetName(newPreset.name);
    setEditingPresetName(true);
    setSelectedPoolRaiderId(null);

    void runCloudWrite(() =>
      rpcCreateRaidPreset(guildId, officerPasscode, officerName, newPreset),
    );
  };

  const handleCommitPresetRename = () => {
    if (!canEdit) {
      setEditingPresetName(false);
      return;
    }
    const trimmed = draftPresetName.trim();
    if (trimmed && trimmed !== activePreset.name) {
      updateActivePreset((p) => ({ ...p, name: trimmed }));
      void runCloudWrite(() =>
        rpcRenameRaidPreset(
          guildId,
          officerPasscode,
          officerName,
          activePreset.id,
          trimmed,
        ),
      );
    }
    setEditingPresetName(false);
  };

  const handleDeletePreset = () => {
    if (!canEdit || presets.length <= 1 || activePreset.id === guildProfile.defaultPlanId) {
      return;
    }
    const deletingId = activePreset.id;
    const remaining = presets.filter((p) => p.id !== deletingId);
    setPresets(remaining);
    setActivePresetId(remaining[0].id);
    setSelectedPoolRaiderId(null);
    void runCloudWrite(() =>
      rpcDeleteRaidPreset(guildId, officerPasscode, deletingId),
    );
  };

  const handleChangeRaidSize = (nextSize: RaidSize) => {
    if (!canEdit || nextSize === raidSize) return;
    const validIds = new Set(raiders.map((r) => r.id));
    const nextGroups = syncRaidGroups(raidGroups, groupCount, nextSize, validIds);
    updateActivePreset((p) => ({
      ...p,
      raidSize: nextSize,
      raidGroups: nextGroups,
    }));
    void runCloudWrite(() =>
      rpcUpdatePlanConfig(
        guildId,
        activePreset.id,
        officerPasscode,
        officerName,
        nextSize,
        groupCount,
        nextGroups,
      ),
    );
  };

  const handleChangeGroupCount = (nextCount: number) => {
    if (!canEdit) return;
    const clamped = Math.max(1, Math.min(8, nextCount));
    if (clamped === groupCount) return;
    const validIds = new Set(raiders.map((r) => r.id));
    const nextGroups = syncRaidGroups(raidGroups, clamped, raidSize, validIds);
    updateActivePreset((p) => ({
      ...p,
      groupCount: clamped,
      raidGroups: nextGroups,
    }));
    void runCloudWrite(() =>
      rpcUpdatePlanConfig(
        guildId,
        activePreset.id,
        officerPasscode,
        officerName,
        raidSize,
        clamped,
        nextGroups,
      ),
    );
  };

  const handleAddRaider = (input: Omit<Raider, 'id'>) => {
    if (!canEdit) return;
    const next: Raider = { ...input, id: createId('raider') };
    setRaiders((prev) => [...prev, next]);
    void runCloudWrite(() =>
      rpcUpsertRaider(guildId, activePreset.id, officerPasscode, officerName, next),
    );
  };

  const handleAddBulkRaiders = (inputs: Omit<Raider, 'id'>[]) => {
    if (!canEdit) return;
    const created = inputs.map((r) => ({ ...r, id: createId('raider') }));
    if (created.length === 0) return;
    setRaiders((prev) => [...prev, ...created]);
    void runCloudWrite(() =>
      rpcUpsertRaidersBulk(
        guildId,
        activePreset.id,
        officerPasscode,
        officerName,
        created,
      ),
    );
  };

  const handleUpdateRaider = (
    raiderId: string,
    updates: Partial<
      Pick<
        Raider,
        | 'name'
        | 'alias'
        | 'classId'
        | 'specId'
        | 'flexSpecId'
        | 'flexInSizes'
        | 'onyAttuned'
        | 'isNonRaider'
        | 'mainId'
      >
    >,
  ) => {
    if (!canEdit) return;
    const target = raiders.find((r) => r.id === raiderId);
    if (!target) return;
    const updated = { ...target, ...updates };
    if (updated.mainId === raiderId) updated.mainId = undefined;
    setRaiders((prev) => prev.map((r) => (r.id === raiderId ? updated : r)));
    void runCloudWrite(() =>
      rpcUpsertRaider(
        guildId,
        activePreset.id,
        officerPasscode,
        officerName,
        updated,
      ),
    );
  };

  const handleSetMainForBnetGroup = (
    mainRaiderId: string,
    groupCharIds: number[],
  ) => {
    if (!canEdit) return;
    const charIdSet = new Set(groupCharIds);
    const affected: Raider[] = [];
    const nextRaiders = raiders.map((r) => {
      if (r.id === mainRaiderId) {
        if (!r.mainId) return r;
        const updated = { ...r, mainId: undefined };
        affected.push(updated);
        return updated;
      }
      if (r.bnetCharacterId !== undefined && charIdSet.has(r.bnetCharacterId)) {
        if (r.mainId === mainRaiderId) return r;
        const updated = { ...r, mainId: mainRaiderId };
        affected.push(updated);
        return updated;
      }
      return r;
    });
    if (affected.length === 0) return;
    setRaiders(nextRaiders);
    void runCloudWrite(() =>
      rpcUpsertRaidersBulk(
        guildId,
        activePreset.id,
        officerPasscode,
        effectiveOfficerName,
        affected,
      ),
    );
  };

  const handleToggleFlexForSize = (raiderId: string) => {
    if (!canEdit) return;
    const target = raiders.find((r) => r.id === raiderId);
    if (!target || !target.flexSpecId || target.flexSpecId === target.specId) {
      return;
    }
    const curr = target.flexInSizes ?? [];
    const nextSizes = curr.includes(raidSize)
      ? curr.filter((sz) => sz !== raidSize)
      : [...curr, raidSize];
    const updated: Raider = { ...target, flexInSizes: nextSizes };
    setRaiders((prev) => prev.map((r) => (r.id === raiderId ? updated : r)));
    void runCloudWrite(() =>
      rpcUpsertRaider(
        guildId,
        activePreset.id,
        officerPasscode,
        officerName,
        updated,
      ),
    );
  };

  const handleDeleteRaider = (raiderId: string) => {
    if (!canEdit) return;
    setRaiders((prev) =>
      prev
        .filter((r) => r.id !== raiderId)
        .map((r) => (r.mainId === raiderId ? { ...r, mainId: undefined } : r)),
    );
    setPresets((prev) =>
      prev.map((p) => ({
        ...p,
        raidGroups: p.raidGroups.map((g) => ({
          ...g,
          slots: g.slots.map((id) => (id === raiderId ? null : id)),
        })),
        benchIds: (p.benchIds ?? []).filter((id) => id !== raiderId),
      })),
    );
    if (selectedPoolRaiderId === raiderId) {
      setSelectedPoolRaiderId(null);
    }
    const nextActiveGroups = raidGroups.map((g) => ({
      ...g,
      slots: g.slots.map((id) => (id === raiderId ? null : id)),
    }));
    void runCloudWrite(() =>
      rpcDeleteRaider(
        guildId,
        activePreset.id,
        officerPasscode,
        officerName,
        raiderId,
        nextActiveGroups,
      ),
    );
  };

  const handleClearEntireRoster = () => {
    if (!canEdit) return;
    const clearedActiveGroups = raidGroups.map((g) => ({
      ...g,
      slots: Array<string | null>(raidSize).fill(null),
    }));
    setRaiders([]);
    setPresets((prev) =>
      prev.map((p) => ({
        ...p,
        raidGroups: p.raidGroups.map((g) => ({
          ...g,
          slots: Array<string | null>(p.raidSize).fill(null),
        })),
        benchIds: [],
      })),
    );
    setSelectedPoolRaiderId(null);
    void runCloudWrite(() =>
      rpcReplaceEntirePlan(
        guildId,
        activePreset.id,
        officerPasscode,
        officerName,
        raidSize,
        groupCount,
        [],
        clearedActiveGroups,
        [],
      ),
    );
  };

  const handleRenameRaid = (raidId: string, name: string) => {
    if (!canEdit) return;
    const nextGroups = raidGroups.map((g) => (g.id === raidId ? { ...g, name } : g));
    const idx = nextGroups.findIndex((g) => g.id === raidId);
    updateActivePreset((p) => ({ ...p, raidGroups: nextGroups }));
    if (idx !== -1) {
      void runCloudWrite(() =>
        rpcSaveRaidGroups(guildId, activePreset.id, officerPasscode, officerName, [
          { group: nextGroups[idx], position: idx },
        ]),
      );
    }
  };

  const handleClearRaid = (raidId: string) => {
    if (!canEdit) return;
    const nextGroups = raidGroups.map((g) =>
      g.id === raidId
        ? { ...g, slots: Array<string | null>(raidSize).fill(null) }
        : g,
    );
    const idx = nextGroups.findIndex((g) => g.id === raidId);
    updateActivePreset((p) => ({ ...p, raidGroups: nextGroups }));
    if (idx !== -1) {
      void runCloudWrite(() =>
        rpcSaveRaidGroups(guildId, activePreset.id, officerPasscode, officerName, [
          { group: nextGroups[idx], position: idx },
        ]),
      );
    }
  };

  const handleClearAllDrafts = () => {
    if (!canEdit) return;
    const nextGroups = raidGroups.map((g) => ({
      ...g,
      slots: Array<string | null>(raidSize).fill(null),
    }));
    updateActivePreset((p) => ({ ...p, raidGroups: nextGroups, benchIds: [] }));
    void runCloudWrite(() =>
      rpcSaveRaidDraft(
        guildId,
        activePreset.id,
        officerPasscode,
        officerName,
        nextGroups.map((group, position) => ({ group, position })),
        [],
      ),
    );
  };

  const handleAutoBalance = () => {
    if (!canEdit) return;
    const usingSignups = signupStatusByRaiderId.size > 0;
    const usingWcl = autoBalanceUseWcl && parseAvgByRaiderId.size > 0;
    const nextGroups = autoBalanceDraft(
      raiders,
      raidGroups,
      raidSize,
      benchIds,
      usingSignups ? signupStatusByRaiderId : undefined,
      {
        balanceByBuffs: true,
        balanceByParses: usingWcl,
        parseAvgByRaiderId: usingWcl ? parseAvgByRaiderId : undefined,
      },
    );
    updateActivePreset((p) => ({ ...p, raidGroups: nextGroups }));
    setSelectedPoolRaiderId(null);
    const modeLabel = usingWcl ? 'missing buffs & WCL Best Perf. Avg' : 'missing buffs';
    if (usingSignups) {
      let confirmed = 0;
      let late = 0;
      let tentative = 0;
      for (const st of signupStatusByRaiderId.values()) {
        if (st === 'confirmed') confirmed += 1;
        else if (st === 'late') late += 1;
        else if (st === 'tentative') tentative += 1;
      }
      showAltWarning(
        `Auto-Balanced by ${modeLabel} (${confirmed} confirmed, ${late} late, ${tentative} tentative — skipped absent, bench, & no-response).`,
      );
    } else {
      showAltWarning(`Auto-Balanced by ${modeLabel}.`);
    }
    void runCloudWrite(() =>
      rpcSaveRaidGroups(
        guildId,
        activePreset.id,
        officerPasscode,
        officerName,
        nextGroups.map((group, position) => ({ group, position })),
      ),
    );
  };

  const handleApplySwapHint = (raidId: string, hint: PartySwapHint) => {
    if (!canEdit) return;
    const idx = raidGroups.findIndex((g) => g.id === raidId);
    if (idx === -1) return;
    const nextGroups = raidGroups.map((g, gIdx) => {
      if (gIdx !== idx) return g;
      const nextSlots = [...g.slots];
      const temp = nextSlots[hint.slotAIndex] ?? null;
      nextSlots[hint.slotAIndex] = nextSlots[hint.slotBIndex] ?? null;
      nextSlots[hint.slotBIndex] = temp;
      return { ...g, slots: nextSlots };
    });
    updateActivePreset((p) => ({ ...p, raidGroups: nextGroups }));
    void runCloudWrite(() =>
      rpcSaveRaidGroups(guildId, activePreset.id, officerPasscode, officerName, [
        { group: nextGroups[idx], position: idx },
      ]),
    );
  };

  const handleLogCurrentNight = () => {
    if (!canEdit) return;
    const entry: RaidHistoryEntry = {
      id: createId('hist'),
      presetId: activePreset.id,
      presetName: activePreset.name,
      raidSize,
      raids: raidGroups.map((g) => ({
        name: g.name,
        raiderIds: g.slots.filter((id): id is string => Boolean(id)),
      })),
      benchIds: [...benchIds],
      loggedBy: officerName,
      loggedAt: new Date().toISOString(),
    };
    setHistory((prev) => [entry, ...prev]);
    void runCloudWrite(() =>
      rpcLogRaidHistory(guildId, officerPasscode, officerName, entry),
    );
  };

  const handleDeleteHistoryEntry = (entryId: string) => {
    if (!canEdit) return;
    setHistory((prev) => prev.filter((e) => e.id !== entryId));
    void runCloudWrite(() =>
      rpcDeleteRaidHistory(guildId, officerPasscode, entryId),
    );
  };

  const showAltWarning = useCallback((message: string) => {
    setAltWarning(message);
    if (altWarningTimerRef.current) {
      window.clearTimeout(altWarningTimerRef.current);
    }
    altWarningTimerRef.current = window.setTimeout(() => {
      setAltWarning(null);
      altWarningTimerRef.current = null;
    }, 4500);
  }, []);

  useEffect(() => {
    return () => {
      if (altWarningTimerRef.current) {
        window.clearTimeout(altWarningTimerRef.current);
      }
    };
  }, []);

  const bnetGroupByCharId = useMemo(() => {
    const map = new Map<number, string>();
    for (const grp of bnetAccountGroups) {
      for (const cid of grp.character_ids) {
        map.set(cid, grp.group_key);
      }
    }
    return map;
  }, [bnetAccountGroups]);

  const findSameAccountConflictInRaid = useCallback(
    (
      raiderId: string,
      group: RaidGroup,
      excludeSlotIndex?: number,
    ): Raider | null => {
      const candidate = raiderMap.get(raiderId);
      if (!candidate) return null;
      const candRoot = getCharacterRootId(raiderId, raiderMap);
      const candBnetKey =
        candidate.bnetCharacterId !== undefined
          ? bnetGroupByCharId.get(candidate.bnetCharacterId)
          : undefined;

      for (let i = 0; i < group.slots.length; i++) {
        if (excludeSlotIndex !== undefined && i === excludeSlotIndex) continue;
        const occupantId = group.slots[i];
        if (!occupantId || occupantId === raiderId) continue;
        const occupant = raiderMap.get(occupantId);
        if (!occupant) continue;

        if (getCharacterRootId(occupantId, raiderMap) === candRoot) {
          return occupant;
        }
        if (
          candBnetKey &&
          occupant.bnetCharacterId !== undefined &&
          bnetGroupByCharId.get(occupant.bnetCharacterId) === candBnetKey
        ) {
          return occupant;
        }
      }
      return null;
    },
    [bnetGroupByCharId, raiderMap],
  );

  const placeRaiderInSlot = (
    targetRaidId: string,
    targetSlotIndex: number,
    payload: DragPayload,
  ) => {
    if (!canEdit) return;
    const next = raidGroups.map((g) => ({ ...g, slots: [...g.slots] }));
    const targetGroupIdx = next.findIndex((g) => g.id === targetRaidId);
    if (targetGroupIdx === -1) return;
    const targetGroup = next[targetGroupIdx];
    const displacedRaiderId = targetGroup.slots[targetSlotIndex] ?? null;

    const movingRaider = raiderMap.get(payload.raiderId);
    const sameRaidConflict = findSameAccountConflictInRaid(
      payload.raiderId,
      targetGroup,
      targetSlotIndex,
    );
    if (sameRaidConflict) {
      showAltWarning(
        `Can't roster ${movingRaider?.name ?? 'this character'} into ${targetGroup.name} — ${sameRaidConflict.name} (same player) is already in ${targetGroup.name}.`,
      );
      return;
    }

    const changedIndices = new Set<number>([targetGroupIdx]);

    if (
      payload.type === 'slot' &&
      payload.sourceRaidId !== undefined &&
      payload.sourceSlotIndex !== undefined
    ) {
      const sourceGroupIdx = next.findIndex((g) => g.id === payload.sourceRaidId);
      if (sourceGroupIdx !== -1) {
        if (
          next[sourceGroupIdx].id === targetGroup.id &&
          payload.sourceSlotIndex === targetSlotIndex
        ) {
          return;
        }
        if (displacedRaiderId && next[sourceGroupIdx].id !== targetGroup.id) {
          const displaced = raiderMap.get(displacedRaiderId);
          const swapConflict = findSameAccountConflictInRaid(
            displacedRaiderId,
            next[sourceGroupIdx],
            payload.sourceSlotIndex,
          );
          if (swapConflict) {
            showAltWarning(
              `Can't swap ${displaced?.name ?? 'that character'} into ${next[sourceGroupIdx].name} — ${swapConflict.name} (same player) is already in ${next[sourceGroupIdx].name}.`,
            );
            return;
          }
        }
        next[sourceGroupIdx].slots[payload.sourceSlotIndex] = displacedRaiderId;
        changedIndices.add(sourceGroupIdx);
      }
    } else {
      next.forEach((g, idx) => {
        for (let i = 0; i < g.slots.length; i++) {
          if (g.slots[i] === payload.raiderId) {
            g.slots[i] = null;
            changedIndices.add(idx);
          }
        }
      });
    }

    targetGroup.slots[targetSlotIndex] = payload.raiderId;
    const benchChanged = benchIdSet.has(payload.raiderId);
    const nextBenchIds = benchChanged
      ? benchIds.filter((id) => id !== payload.raiderId)
      : benchIds;

    updateActivePreset((p) => ({
      ...p,
      raidGroups: next,
      benchIds: nextBenchIds,
    }));
    setSelectedPoolRaiderId(null);

    const changedGroups = Array.from(changedIndices).map((position) => ({
      group: next[position],
      position,
    }));
    void runCloudWrite(() =>
      benchChanged
        ? rpcSaveRaidDraft(
            guildId,
            activePreset.id,
            officerPasscode,
            officerName,
            changedGroups,
            nextBenchIds,
          )
        : rpcSaveRaidGroups(
            guildId,
            activePreset.id,
            officerPasscode,
            officerName,
            changedGroups,
          ),
    );
  };

  const handleClickEmptySlot = (targetRaidId: string, targetSlotIndex: number) => {
    if (!canEdit || !selectedPoolRaiderId) return;
    placeRaiderInSlot(targetRaidId, targetSlotIndex, {
      type: 'pool',
      raiderId: selectedPoolRaiderId,
    });
  };

  const handleQuickAssign = (raiderId: string) => {
    if (!canEdit) return;
    const next = raidGroups.map((g) => ({ ...g, slots: [...g.slots] }));
    const hasOpenSlot = (g: RaidGroup) => g.slots.some((s) => s === null);
    const activeIdx = next.findIndex(
      (g) => g.id === effectiveActiveRaidId && hasOpenSlot(g),
    );
    const activeConflict =
      activeIdx !== -1
        ? findSameAccountConflictInRaid(raiderId, next[activeIdx])
        : null;

    let fallbackIdx = -1;
    if (activeIdx !== -1 && !activeConflict) {
      fallbackIdx = activeIdx;
    } else {
      fallbackIdx = next.findIndex(
        (g) => hasOpenSlot(g) && !findSameAccountConflictInRaid(raiderId, g),
      );
    }

    if (fallbackIdx === -1) {
      const firstOpen = next.find((g) => hasOpenSlot(g));
      if (firstOpen) {
        const conflict = findSameAccountConflictInRaid(raiderId, firstOpen);
        if (conflict) {
          const moving = raiderMap.get(raiderId);
          showAltWarning(
            `Can't roster ${moving?.name ?? 'this character'} into ${firstOpen.name} — ${conflict.name} (same player) is already in ${firstOpen.name}.`,
          );
        }
      }
      return;
    }

    const emptySlot = next[fallbackIdx].slots.findIndex((s) => s === null);
    if (emptySlot === -1) return;

    const changedIndices = new Set<number>([fallbackIdx]);
    next.forEach((g, idx) => {
      for (let i = 0; i < g.slots.length; i++) {
        if (g.slots[i] === raiderId) {
          g.slots[i] = null;
          changedIndices.add(idx);
        }
      }
    });

    next[fallbackIdx].slots[emptySlot] = raiderId;
    const benchChanged = benchIdSet.has(raiderId);
    const nextBenchIds = benchChanged
      ? benchIds.filter((id) => id !== raiderId)
      : benchIds;

    updateActivePreset((p) => ({
      ...p,
      raidGroups: next,
      benchIds: nextBenchIds,
    }));
    if (selectedPoolRaiderId === raiderId) {
      setSelectedPoolRaiderId(null);
    }

    const changedGroups = Array.from(changedIndices).map((position) => ({
      group: next[position],
      position,
    }));
    void runCloudWrite(() =>
      benchChanged
        ? rpcSaveRaidDraft(
            guildId,
            activePreset.id,
            officerPasscode,
            officerName,
            changedGroups,
            nextBenchIds,
          )
        : rpcSaveRaidGroups(
            guildId,
            activePreset.id,
            officerPasscode,
            officerName,
            changedGroups,
          ),
    );
  };

  const handleRemoveFromSlot = (raidId: string, slotIndex: number) => {
    if (!canEdit) return;
    const nextGroups = raidGroups.map((g) =>
      g.id === raidId
        ? {
            ...g,
            slots: g.slots.map((id, idx) => (idx === slotIndex ? null : id)),
          }
        : g,
    );
    const idx = nextGroups.findIndex((g) => g.id === raidId);
    updateActivePreset((p) => ({ ...p, raidGroups: nextGroups }));
    if (idx !== -1) {
      void runCloudWrite(() =>
        rpcSaveRaidGroups(guildId, activePreset.id, officerPasscode, officerName, [
          { group: nextGroups[idx], position: idx },
        ]),
      );
    }
  };

  const handleDropOnBench = (payload: DragPayload) => {
    if (!canEdit) return;
    if (!raiderMap.has(payload.raiderId)) return;

    const nextGroups = raidGroups.map((g) => ({ ...g, slots: [...g.slots] }));
    const changedIndices = new Set<number>();

    nextGroups.forEach((g, idx) => {
      for (let i = 0; i < g.slots.length; i++) {
        if (g.slots[i] === payload.raiderId) {
          g.slots[i] = null;
          changedIndices.add(idx);
        }
      }
    });

    const alreadyBenched = benchIdSet.has(payload.raiderId);
    if (alreadyBenched && changedIndices.size === 0) return;

    const nextBenchIds = alreadyBenched
      ? benchIds
      : [...benchIds, payload.raiderId];

    updateActivePreset((p) => ({
      ...p,
      raidGroups: nextGroups,
      benchIds: nextBenchIds,
    }));
    if (selectedPoolRaiderId === payload.raiderId) {
      setSelectedPoolRaiderId(null);
    }

    const changedGroups = Array.from(changedIndices).map((position) => ({
      group: nextGroups[position],
      position,
    }));
    void runCloudWrite(() =>
      rpcSaveRaidDraft(
        guildId,
        activePreset.id,
        officerPasscode,
        officerName,
        changedGroups,
        nextBenchIds,
      ),
    );
  };

  const handleClickBench = () => {
    if (!canEdit || !selectedPoolRaiderId) return;
    handleDropOnBench({ type: 'pool', raiderId: selectedPoolRaiderId });
  };

  const handleRemoveFromBench = (raiderId: string) => {
    if (!canEdit || !benchIdSet.has(raiderId)) return;
    const nextBenchIds = benchIds.filter((id) => id !== raiderId);
    updateActivePreset((p) => ({ ...p, benchIds: nextBenchIds }));
    void runCloudWrite(() =>
      rpcSaveRaidDraft(
        guildId,
        activePreset.id,
        officerPasscode,
        officerName,
        [],
        nextBenchIds,
      ),
    );
  };

  const handleClearBench = () => {
    if (!canEdit || benchIds.length === 0) return;
    updateActivePreset((p) => ({ ...p, benchIds: [] }));
    void runCloudWrite(() =>
      rpcSaveRaidDraft(guildId, activePreset.id, officerPasscode, officerName, [], []),
    );
  };

  const handleDropToUnassign = (payload: DragPayload) => {
    if (!canEdit) return;
    if (
      payload.type === 'slot' &&
      payload.sourceRaidId !== undefined &&
      payload.sourceSlotIndex !== undefined
    ) {
      handleRemoveFromSlot(payload.sourceRaidId, payload.sourceSlotIndex);
    } else if (payload.type === 'bench') {
      handleRemoveFromBench(payload.raiderId);
    }
  };

  const openExportModal = () => {
    const data = { raiders, raidSize, groupCount, raidGroups, presets, activePresetId };
    setJsonInput(JSON.stringify(data, null, 2));
    setJsonError(null);
    setCopiedNotice(false);
    setShowImportExport(true);
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(jsonInput);
      setCopiedNotice(true);
      setTimeout(() => setCopiedNotice(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const handleImportJson = () => {
    if (!canEdit) return;
    try {
      const parsed = JSON.parse(jsonInput) as Partial<SavedStateV2 & LegacySavedStateV1>;
      if (!Array.isArray(parsed.raiders)) {
        setJsonError('JSON must include a "raiders" array.');
        return;
      }
      const validIds = new Set(parsed.raiders.map((r) => r.id));
      let nextGroups: RaidGroup[];
      let nextSize: RaidSize = raidSize;
      let nextCount = groupCount;
      let nextBenchIds: string[] = [];

      if (Array.isArray(parsed.presets) && parsed.presets.length > 0) {
        const normalized = normalizePresets(parsed.presets, validIds);
        setRaiders(parsed.raiders);
        setPresets(normalized);
        const nextActive = normalized.some((p) => p.id === parsed.activePresetId)
          ? normalized.find((p) => p.id === parsed.activePresetId)!
          : normalized[0];
        setActivePresetId(nextActive.id);
        nextSize = nextActive.raidSize;
        nextCount = nextActive.groupCount;
        nextGroups = nextActive.raidGroups;
        nextBenchIds = nextActive.benchIds ?? [];
      } else {
        nextSize =
          parsed.raidSize === 10 || parsed.raidSize === 20 || parsed.raidSize === 40
            ? parsed.raidSize
            : raidSize;
        nextCount =
          typeof parsed.groupCount === 'number' &&
          parsed.groupCount >= 1 &&
          parsed.groupCount <= 8
            ? parsed.groupCount
            : groupCount;
        nextGroups = syncRaidGroups(
          Array.isArray(parsed.raidGroups) ? parsed.raidGroups : [],
          nextCount,
          nextSize,
          validIds,
        );
        const draftedIds = new Set<string>();
        for (const g of nextGroups) {
          for (const id of g.slots) {
            if (id) draftedIds.add(id);
          }
        }
        nextBenchIds = syncBenchIds(undefined, validIds, draftedIds);
        setRaiders(parsed.raiders);
        updateActivePreset((p) => ({
          ...p,
          raidSize: nextSize,
          groupCount: nextCount,
          raidGroups: nextGroups,
          benchIds: nextBenchIds,
        }));
      }
      setShowImportExport(false);

      void runCloudWrite(() =>
        rpcReplaceEntirePlan(
          guildId,
          activePreset.id,
          officerPasscode,
          officerName,
          nextSize,
          nextCount,
          parsed.raiders!,
          nextGroups,
          nextBenchIds,
        ),
      );
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : 'Invalid JSON');
    }
  };

  const activeRaidName =
    raidGroups.find((g) => g.id === effectiveActiveRaidId)?.name ?? 'Raid 1';

  const hideDraftPublic = Boolean(guildProfile.hideDraftPublic);
  const lootMode =
    guildProfile.lootMode ??
    (guildProfile.enableSoftres === false ? 'history_only' : 'softres');
  const enableSoftres = lootMode === 'softres' || lootMode === 'softres_plus1';
  const lootTabLabel =
    lootMode === 'loot_council'
      ? 'Loot Council'
      : lootMode === 'ms_os_plus1'
        ? 'Loot & +1'
        : lootMode === 'history_only'
          ? 'Loot History'
          : 'Loot & Soft-Res';
  const draftHiddenForViewer = !canEdit && hideDraftPublic;
  const effectiveActiveTab = !canEdit && activeTab === 'logs' ? 'overview' : activeTab;

  const activeFlexCount = raiders.filter((r) => isFlexActive(r, raidSize)).length;

  if (guildNotFound) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#141517] p-6 text-[#f2f3f5]">
        <div className="w-full max-w-md rounded-lg border border-[#2d2f36] bg-[#1e1f22] p-6 text-center shadow-2xl">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[#2d2f36] bg-[#141517]">
            <GuildEmblem size={30} />
          </div>
          <h1 className="mt-4 text-base font-bold text-[#f2f3f5]">
            Guild Workspace Not Found
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-[#b5bac1]">
            No guild has been provisioned for slug{' '}
            <code className="rounded bg-[#141517] px-1.5 py-0.5 font-mono text-[#c9cdfb]">
              {guildId}
            </code>
            .
          </p>
          <p className="mt-2 text-[11px] text-[#949ba4]">
            Site admins can create this guild in Supabase SQL Editor with:
          </p>
          <pre className="mt-2 overflow-x-auto rounded border border-[#2d2f36] bg-[#141517] p-2.5 text-left font-mono text-[11px] text-[#c9cdfb]">
            {`SELECT public.provision_guild('${guildId}', '<Guild Name>', 'OfficerPass123!');`}
          </pre>
          <button
            type="button"
            onClick={onBackToGuilds}
            className="mt-5 inline-flex items-center justify-center gap-1.5 rounded bg-[#5865f2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4752c4]"
          >
            <ArrowLeft size={13} />
            Back to Guild Selector
          </button>
        </div>
      </div>
    );
  }

  return (
    <CharacterProfileProvider
      guildId={guildProfile.id}
      officerPasscode={officerPasscode}
      isSupabaseConfigured={isSupabaseConfigured}
      raiders={raiders}
      canEdit={canEdit}
    >
    <div className="flex min-h-screen flex-col bg-[#141517] text-[#f2f3f5]">
      {/* Top Command Bar */}
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-[#141517]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1720px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onBackToGuilds}
              className="inline-flex items-center gap-1 rounded border border-[#2d2f36] bg-[#141517] px-2 py-1 text-[11px] font-medium text-[#b5bac1] transition-colors hover:bg-[#25272d] hover:text-white"
              title="Switch guild"
            >
              <ArrowLeft size={12} />
              <span className="hidden sm:inline">Guilds</span>
            </button>
            <GuildEmblem
              size={34}
              logoUrl={guildProfile.logoUrl}
              alt={`${guildProfile.name} logo`}
              className="shrink-0"
            />
            <div className="flex items-baseline gap-2">
              <h1 className="text-base font-bold tracking-tight text-[#f2f3f5] sm:text-[17px]">
                {guildProfile.name}
              </h1>
              <span className="text-[11px] font-medium text-[#949ba4]">
                {guildProfile.serverName}
              </span>
            </div>
          </div>

          {/* Minimal Global Actions */}
          <div className="flex items-center gap-2">
            {isSiteAdmin && bnetStatus?.linked && (
              <button
                type="button"
                onClick={() => setShowAdminModal(true)}
                className="inline-flex items-center gap-1 rounded border border-amber-500/45 bg-amber-500/15 px-2.5 py-1.5 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-500/25 hover:text-white"
                title="Open Admin Support Mode (Guild Health & Settings)"
              >
                <ShieldAlert size={13} />
                <span className="hidden sm:inline">Admin</span>
              </button>
            )}

            {canEdit && (
              <button
                type="button"
                onClick={() => setShowGuildAuditLog(true)}
                className="inline-flex items-center gap-1 rounded border border-[#2d2f36] bg-[#141517] px-2.5 py-1.5 text-xs font-medium text-[#b5bac1] transition-colors hover:bg-[#25272d] hover:text-[#f2f3f5]"
                title="View Officer Audit Log"
              >
                <History size={13} className="text-purple-400" />
                <span className="hidden sm:inline">Audit Log</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveTab('help')}
              className={`inline-flex items-center gap-1 rounded border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                effectiveActiveTab === 'help'
                  ? 'border-[#5865f2] bg-[#5865f2]/20 text-white'
                  : 'border-[#2d2f36] bg-[#141517] text-[#b5bac1] hover:bg-[#25272d] hover:text-[#f2f3f5]'
              }`}
              title="Help Center, FAQ & What's New"
            >
              <HelpCircle size={13} className="text-[#5865f2]" />
              <span className="hidden sm:inline">Help</span>
            </button>

            <button
              type="button"
              onClick={() => setShowOfficerModal(true)}
              className="inline-flex items-center gap-1.5 rounded border border-[#2d2f36] bg-[#141517] px-2.5 py-1.5 text-xs font-medium text-[#b5bac1] transition-colors hover:bg-[#25272d] hover:text-[#f2f3f5]"
              title={
                !isSupabaseConfigured
                  ? 'Running in Local Mode — click to set up Supabase multi-officer sync'
                  : effectiveIsUnlocked
                    ? `Officer editing unlocked as ${effectiveOfficerName}`
                    : 'Read-only view — click to unlock Officer editing'
              }
            >
              {!isSupabaseConfigured ? (
                <>
                  <CloudOff size={13} className="text-[#949ba4]" />
                  <span>Local Mode</span>
                </>
              ) : effectiveIsUnlocked ? (
                <>
                  <span className="h-2 w-2 rounded-full bg-[#23a559]" />
                  <span>Officer · {effectiveOfficerName}</span>
                </>
              ) : (
                <>
                  <Lock size={12} className="text-[#f23f42]" />
                  <span>Read-Only · Unlock</span>
                </>
              )}
              {isSupabaseConfigured && (
                <span className="ml-0.5 inline-flex items-center gap-1 rounded bg-[#1e1f22] px-1.5 py-0.5 text-[10px] font-semibold text-[#dbdee1] tabular-nums">
                  <Cloud
                    size={10}
                    className={
                      syncStatus === 'error'
                        ? 'text-[#f23f42]'
                        : syncStatus === 'saving'
                          ? 'text-amber-400'
                          : 'text-[#23a559]'
                    }
                  />
                  {presence.total}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Clean Navigation Tabs Bar */}
        <div className="mx-auto flex max-w-[1720px] flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] px-3 sm:gap-4 sm:px-6">
          <div className="flex w-full items-center gap-3 overflow-x-auto sm:w-auto sm:gap-4">
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 py-2.5 text-xs font-semibold transition-colors ${
                effectiveActiveTab === 'overview'
                  ? 'border-[#5865f2] text-[#f2f3f5]'
                  : 'border-transparent text-[#949ba4] hover:text-[#f2f3f5]'
              }`}
            >
              <Home size={13} />
              Overview
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('draft')}
              className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 py-2.5 text-xs font-semibold transition-colors ${
                effectiveActiveTab === 'draft'
                  ? 'border-[#5865f2] text-[#f2f3f5]'
                  : 'border-transparent text-[#949ba4] hover:text-[#f2f3f5]'
              }`}
            >
              <LayoutGrid size={13} />
              Raid Draft
              <span className="rounded bg-[#141517] px-1.5 py-0.5 text-[10px] font-medium text-[#b5bac1] tabular-nums">
                {draftHiddenForViewer ? 'Hidden' : `${totalDrafted}/${totalSlots}`}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('roster')}
              className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 py-2.5 text-xs font-semibold transition-colors ${
                effectiveActiveTab === 'roster'
                  ? 'border-[#5865f2] text-[#f2f3f5]'
                  : 'border-transparent text-[#949ba4] hover:text-[#f2f3f5]'
              }`}
            >
              <Users size={13} />
              Guild Roster
              <span className="rounded bg-[#141517] px-1.5 py-0.5 text-[10px] font-medium text-[#b5bac1] tabular-nums">
                {raiders.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('loot')}
              className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 py-2.5 text-xs font-semibold transition-colors ${
                effectiveActiveTab === 'loot'
                  ? 'border-[#5865f2] text-[#f2f3f5]'
                  : 'border-transparent text-[#949ba4] hover:text-[#f2f3f5]'
              }`}
            >
              <Gavel size={13} />
              {lootTabLabel}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('crafting')}
              className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 py-2.5 text-xs font-semibold transition-colors ${
                effectiveActiveTab === 'crafting'
                  ? 'border-[#5865f2] text-[#f2f3f5]'
                  : 'border-transparent text-[#949ba4] hover:text-[#f2f3f5]'
              }`}
            >
              <Hammer size={13} />
              Crafting
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => setActiveTab('logs')}
                className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 py-2.5 text-xs font-semibold transition-colors ${
                  effectiveActiveTab === 'logs'
                    ? 'border-[#5865f2] text-[#f2f3f5]'
                    : 'border-transparent text-[#949ba4] hover:text-[#f2f3f5]'
                }`}
              >
                <ScrollText size={13} />
                Logs
                <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1 py-0 text-[9px] font-bold uppercase tracking-wide text-amber-200">
                  Beta
                </span>
              </button>
            )}
          </div>

          <div className="hidden items-center gap-2 py-1.5 sm:flex">
            {activePreset.updatedBy && isSupabaseConfigured && (
              <span className="text-[11px] text-[#949ba4]">
                Synced · Last edit by{' '}
                <strong className="text-[#dbdee1]">{activePreset.updatedBy}</strong>
              </span>
            )}
            {effectiveActiveTab === 'draft' && activeFlexCount > 0 && (
              <span className="inline-flex items-center rounded bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-300 tabular-nums">
                {activeFlexCount} Flex ({raidSize}m)
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Contextual Raid Draft Toolbar (shown ONLY on the Raid Draft tab) */}
      {effectiveActiveTab === 'draft' && (
        <div className="border-b border-[#2d2f36] bg-[#1a1b1f]">
          <div className="mx-auto flex max-w-[1720px] flex-wrap items-center justify-between gap-2.5 px-4 py-2 sm:px-6">
            {/* Left: Raid Night + Size + Split count */}
            <div className="flex flex-wrap items-center gap-2">
              {editingPresetName ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleCommitPresetRename();
                  }}
                  className="flex items-center gap-1"
                >
                  <input
                    type="text"
                    value={draftPresetName}
                    onChange={(e) => setDraftPresetName(e.target.value)}
                    onBlur={handleCommitPresetRename}
                    autoFocus
                    className="w-40 rounded border border-[#5865f2] bg-[#141517] px-2 py-1 text-xs font-semibold text-[#f2f3f5] outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded bg-[#5865f2] p-1 text-white hover:bg-[#4752c4]"
                  >
                    <Check size={12} />
                  </button>
                </form>
              ) : (
                <select
                  value={activePreset.id}
                  onChange={(e) => {
                    setActivePresetId(e.target.value);
                    setSelectedPoolRaiderId(null);
                  }}
                  className="rounded border border-[#2d2f36] bg-[#141517] px-2.5 py-1 text-xs font-medium text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                  title="Switch between saved raid night drafts"
                >
                  {presets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.groupCount}×{p.raidSize}m)
                    </option>
                  ))}
                </select>
              )}

              {canEdit && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setDraftPresetName(activePreset.name);
                      setEditingPresetName(true);
                    }}
                    className="rounded border border-[#2d2f36] bg-[#1e1f22] p-1.5 text-[#b5bac1] hover:bg-[#2c2e36] hover:text-[#f2f3f5]"
                    title="Rename current raid night"
                  >
                    <Edit3 size={12} />
                  </button>
                  <button
                    type="button"
                    onClick={handleCreatePreset}
                    className="inline-flex items-center gap-1 rounded border border-[#2d2f36] bg-[#1e1f22] px-2 py-1 text-[11px] font-medium text-[#dbdee1] hover:bg-[#2c2e36] hover:text-white"
                    title="Create a new raid night"
                  >
                    <Plus size={12} />
                    New
                  </button>
                  {presets.length > 1 && activePreset.id !== guildProfile.defaultPlanId && (
                    <button
                      type="button"
                      onClick={handleDeletePreset}
                      className="rounded border border-[#2d2f36] bg-[#1e1f22] p-1.5 text-[#b5bac1] hover:border-[#f23f42]/50 hover:text-[#fda4af]"
                      title="Delete this raid night"
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              )}

              <div className="hidden h-4 w-px bg-[#2d2f36] sm:block" />

              <div className="inline-flex items-center rounded border border-[#2d2f36] bg-[#141517] p-0.5">
                {([10, 20, 40] as RaidSize[]).map((size) => {
                  const meta = RAID_SIZE_META[size];
                  const active = raidSize === size;
                  return (
                    <button
                      key={size}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => handleChangeRaidSize(size)}
                      className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors disabled:cursor-default ${
                        active
                          ? 'bg-[#5865f2] font-semibold text-white'
                          : 'text-[#b5bac1] hover:text-[#f2f3f5]'
                      }`}
                      title={`${meta.label} (${meta.exampleRaid})`}
                    >
                      {size}m
                    </button>
                  );
                })}
              </div>

              <div className="inline-flex items-center overflow-hidden rounded border border-[#2d2f36] bg-[#141517]">
                <button
                  type="button"
                  onClick={() => handleChangeGroupCount(groupCount - 1)}
                  disabled={!canEdit || groupCount <= 1}
                  className="border-r border-[#2d2f36] px-1.5 py-1 text-xs text-[#b5bac1] hover:bg-[#25272d] hover:text-white disabled:opacity-35"
                  title="Remove raid split"
                >
                  <Minus size={11} />
                </button>
                <span className="min-w-[2rem] px-2 py-0.5 text-center text-xs font-semibold text-[#f2f3f5] tabular-nums">
                  {groupCount}
                </span>
                <button
                  type="button"
                  onClick={() => handleChangeGroupCount(groupCount + 1)}
                  disabled={!canEdit || groupCount >= 8}
                  className="border-l border-[#2d2f36] px-1.5 py-1 text-xs text-[#b5bac1] hover:bg-[#25272d] hover:text-white disabled:opacity-35"
                  title="Add raid split"
                >
                  <Plus size={11} />
                </button>
              </div>
            </div>

            {/* Right: Essential actions + tidy More menu */}
            <div className="flex flex-wrap items-center gap-1.5">
              {isSupabaseConfigured && (
                <button
                  type="button"
                  onClick={() => setShowRaidHelperModal(true)}
                  className="inline-flex items-center gap-1.5 rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-xs font-medium text-[#dbdee1] hover:bg-[#2c2e36] hover:text-white"
                  title="Sync Raid-Helper Discord signups"
                >
                  <CalendarPlus size={13} className="text-[#5865f2]" />
                  <span>Signups</span>
                  {activePreset.raidHelperSignups?.signups &&
                    activePreset.raidHelperSignups.signups.length > 0 && (
                      <span className="rounded bg-[#23a559]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#6ee7a0] tabular-nums">
                        {activePreset.raidHelperSignups.signups.filter(
                          (s) => s.status === 'confirmed' || s.status === 'late',
                        ).length}
                      </span>
                    )}
                </button>
              )}

              {canEdit && (
                <div className="inline-flex overflow-hidden rounded border border-[#2d2f36] bg-[#1e1f22]">
                  <button
                    type="button"
                    onClick={handleAutoBalance}
                    disabled={raiders.length === 0}
                    title={
                      autoBalanceUseWcl && parseAvgByRaiderId.size > 0
                        ? 'Balance splits by missing buffs and WCL Best Perf. Avg'
                        : 'Balance splits by missing raid buffs'
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#f2f3f5] hover:bg-[#2c2e36] disabled:opacity-40"
                  >
                    <Shuffle size={13} />
                    Auto-Balance
                  </button>
                  {parseAvgByRaiderId.size > 0 && (
                    <button
                      type="button"
                      onClick={() => setAutoBalanceUseWcl((v) => !v)}
                      title="Include WCL Best Perf. Avg when balancing within each role (on by default)"
                      className={`border-l border-[#2d2f36] px-2 py-1.5 text-[10px] font-semibold transition-colors ${
                        autoBalanceUseWcl
                          ? 'bg-[#5865f2]/20 text-[#c9cdfb] hover:bg-[#5865f2]/30'
                          : 'text-[#949ba4] hover:bg-[#2c2e36] hover:text-[#dbdee1]'
                      }`}
                    >
                      WCL {autoBalanceUseWcl ? '✓' : 'Off'}
                    </button>
                  )}
                </div>
              )}

              {canEdit && displayParseByRaiderId.size > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setShowDraftParses((prev) => {
                      const next = !prev;
                      try {
                        localStorage.setItem('raidplanner_draft_show_parses_v1', next ? '1' : '0');
                      } catch {
                        // ignore
                      }
                      return next;
                    });
                  }}
                  title="Show or hide Best Perf. Avg numbers on the draft (officers only — hide for clean Discord screenshots)"
                  className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    showDraftParses
                      ? 'border-[#5865f2]/50 bg-[#5865f2]/15 text-[#c9cdfb] hover:bg-[#5865f2]/25'
                      : 'border-[#2d2f36] bg-[#141517] text-[#949ba4] hover:bg-[#25272d] hover:text-[#dbdee1]'
                  }`}
                >
                  {showDraftParses ? <Eye size={13} /> : <EyeOff size={13} />}
                  <span className="hidden sm:inline">Parses</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowSplitFairness((v) => !v)}
                title="Toggle 10m Split A/B Rotation & Bench Fairness Tracker"
                className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  showSplitFairness
                    ? 'border-[#5865f2]/50 bg-[#5865f2]/15 text-[#c9cdfb] hover:bg-[#5865f2]/25'
                    : 'border-[#2d2f36] bg-[#141517] text-[#949ba4] hover:bg-[#25272d] hover:text-[#dbdee1]'
                }`}
              >
                <Scale size={13} />
                <span className="hidden sm:inline">Split Fairness</span>
              </button>

              {canEdit && isSupabaseConfigured && (
                <button
                  type="button"
                  onClick={handlePostAllDiscord}
                  disabled={postingAllDiscord || (hasDiscordWebhook && totalDrafted === 0)}
                  className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-40 ${
                    postedAllDiscord
                      ? 'bg-[#23a559] text-white'
                      : 'bg-[#5865f2] text-white hover:bg-[#4752c4]'
                  }`}
                >
                  {postedAllDiscord ? <Check size={13} /> : <Send size={13} />}
                  {postingAllDiscord
                    ? 'Posting...'
                    : postedAllDiscord
                      ? 'Posted!'
                      : hasDiscordWebhook
                        ? 'Post Discord'
                        : 'Setup Webhook'}
                </button>
              )}

              {/* Overflow menu for secondary & destructive actions */}
              <div className="relative" ref={moreDraftMenuRef}>
                <button
                  type="button"
                  onClick={() => setShowMoreDraftMenu((v) => !v)}
                  className="inline-flex items-center gap-1 rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-xs font-medium text-[#b5bac1] hover:bg-[#2c2e36] hover:text-white"
                >
                  <MoreHorizontal size={14} />
                  <span>More</span>
                  <ChevronDown size={11} />
                </button>

                {showMoreDraftMenu && (
                  <div className="absolute right-0 top-full z-40 mt-1.5 w-52 overflow-hidden rounded-lg border border-[#2d2f36] bg-[#1e1f22] py-1 text-xs shadow-2xl">
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowMoreDraftMenu(false);
                          handleToggleHideDraft();
                        }}
                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-[#dbdee1] hover:bg-[#2c2e36]"
                      >
                        {hideDraftPublic ? (
                          <Eye size={13} className="text-amber-300" />
                        ) : (
                          <EyeOff size={13} className="text-[#949ba4]" />
                        )}
                        {hideDraftPublic ? 'Show Draft to Raiders' : 'Hide Draft from Raiders'}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreDraftMenu(false);
                        setShowHistoryModal(true);
                      }}
                      className="flex w-full items-center justify-between px-3 py-2 text-left text-[#dbdee1] hover:bg-[#2c2e36]"
                    >
                      <span className="inline-flex items-center gap-2">
                        <History size={13} className="text-[#949ba4]" />
                        Raid History
                      </span>
                      {history.length > 0 && (
                        <span className="rounded bg-[#141517] px-1.5 py-0.5 text-[10px] tabular-nums text-[#b5bac1]">
                          {history.length}
                        </span>
                      )}
                    </button>

                    {!draftHiddenForViewer && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowMoreDraftMenu(false);
                          openExportModal();
                        }}
                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-[#dbdee1] hover:bg-[#2c2e36]"
                      >
                        <Download size={13} className="text-[#949ba4]" />
                        Import / Export JSON
                      </button>
                    )}

                    {canEdit && (
                      <>
                        <div className="my-1 border-t border-[#2d2f36]" />
                        <button
                          type="button"
                          disabled={totalDrafted === 0 && benchIds.length === 0}
                          onClick={() => {
                            setShowMoreDraftMenu(false);
                            handleClearAllDrafts();
                          }}
                          className="flex w-full items-center gap-2 px-3 py-2 text-left text-[#dbdee1] hover:bg-[#2c2e36] disabled:opacity-40"
                        >
                          <Eraser size={13} className="text-[#949ba4]" />
                          Clear Draft Slots
                        </button>
                        {raiders.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowMoreDraftMenu(false);
                              if (
                                window.confirm(
                                  'Delete ALL raiders from this guild roster? This cannot be undone.',
                                )
                              ) {
                                handleClearEntireRoster();
                              }
                            }}
                            className="flex w-full items-center gap-2 px-3 py-2 text-left text-[#fda4af] hover:bg-[#f23f42]/15"
                          >
                            <Trash2 size={13} />
                            Reset Entire Roster
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {altWarning && (
        <div
          role="alert"
          className="fixed left-1/2 top-4 z-50 flex max-w-[92vw] -translate-x-1/2 items-center gap-2.5 rounded-lg border border-amber-400/60 bg-[#1e1f22] px-4 py-2.5 text-xs font-medium text-amber-200 shadow-2xl shadow-black/60"
        >
          <ShieldAlert size={16} className="shrink-0 text-amber-400" />
          <span>{altWarning}</span>
          <button
            type="button"
            onClick={() => setAltWarning(null)}
            className="ml-1 shrink-0 rounded p-0.5 text-amber-200/80 hover:bg-amber-400/15 hover:text-amber-100"
            aria-label="Dismiss warning"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {syncError && (
        <div className="mx-auto mt-3 max-w-[1720px] px-4 sm:px-6">
          <div className="flex items-center justify-between rounded border border-[#f23f42]/45 bg-[#f23f42]/10 px-3.5 py-2 text-xs text-[#fda4af]">
            <span>Cloud sync notice: {syncError}</span>
            <button
              type="button"
              onClick={() => setSyncError(null)}
              className="rounded p-1 hover:bg-[#f23f42]/20"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {effectiveActiveTab === 'overview' ? (
        <div className="flex-1">
          <OverviewTab
            guildProfile={guildProfile}
            raiders={raiders}
            raidGroups={raidGroups}
            raidSize={raidSize}
            draftHiddenForViewer={draftHiddenForViewer}
            enableSoftres={enableSoftres}
            isSupabaseConfigured={isSupabaseConfigured}
            canEdit={canEdit}
            hasDiscordWebhook={hasDiscordWebhook}
            hasWclCredentials={hasWclCredentials}
            setupChecklistDismissed={setupChecklistDismissed}
            onOpenSetupWizard={(step) => setSetupWizardState({ open: true, step })}
            onDismissSetupChecklist={() => {
              setSetupChecklistDismissed(true);
              try {
                localStorage.setItem(`raidplanner_setup_dismissed_v1:${guildProfile.id}`, '1');
              } catch {
                // ignore
              }
            }}
            onGoToDraft={() => setActiveTab('draft')}
            onGoToRoster={() => setActiveTab('roster')}
            onGoToSoftRes={(weekId) => {
              const url = new URL(window.location.href);
              url.searchParams.set('tab', 'sr');
              if (weekId) url.searchParams.set('week', weekId);
              else url.searchParams.delete('week');
              window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
              setActiveTab('loot');
            }}
            onGoToLootHistory={() => {
              const url = new URL(window.location.href);
              url.searchParams.set('tab', 'history');
              url.searchParams.delete('week');
              window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
              setActiveTab('loot');
            }}
            onGoToAttendance={() => {
              const url = new URL(window.location.href);
              url.searchParams.set('tab', 'attendance');
              url.searchParams.delete('week');
              window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
              setActiveTab('roster');
            }}
            onGoToLogs={canEdit ? () => setActiveTab('logs') : undefined}
          />
        </div>
      ) : effectiveActiveTab === 'roster' ? (
        <div className="flex-1">
          <RosterOverviewTab
            guildId={guildProfile.id}
            officerPasscode={officerPasscode}
            isSupabaseConfigured={isSupabaseConfigured}
            raiders={raiders}
            raidSize={raidSize}
            readOnly={!canEdit}
            bnetRankLabels={guildProfile.bnetRankLabels}
            bnetAccountGroups={bnetAccountGroups}
            bnetStatus={bnetStatus}
            officerName={effectiveOfficerName}
            onAddRaider={handleAddRaider}
            onAddBulkRaiders={handleAddBulkRaiders}
            onUpdateRaider={handleUpdateRaider}
            onSetMainForBnetGroup={handleSetMainForBnetGroup}
            onDeleteRaider={handleDeleteRaider}
            onSwitchToDraft={() => setActiveTab('draft')}
          />
        </div>
      ) : effectiveActiveTab === 'crafting' ? (
        <div className="flex-1">
          <CraftingTab
            guildId={guildProfile.id}
            officerPasscode={officerPasscode}
            isSupabaseConfigured={isSupabaseConfigured}
            raiders={raiders}
            canEdit={canEdit}
            bnetStatus={bnetStatus}
          />
        </div>
      ) : effectiveActiveTab === 'help' ? (
        <div className="flex-1">
          <HelpCenterTab
            guildName={guildProfile.name}
            canEdit={canEdit}
            enableSoftres={enableSoftres}
            onLaunchTour={() => setShowTourModal(true)}
            onNavigateTab={(tab: HelpNavigateTab) => {
              if (tab === 'settings') {
                setShowOfficerModal(true);
                return;
              }
              setActiveTab(tab);
            }}
          />
        </div>
      ) : effectiveActiveTab === 'logs' ? (
        <div className="flex-1">
          <LogsPanel
            guildProfile={guildProfile}
            officerPasscode={officerPasscode}
            canEdit={canEdit}
            isSupabaseConfigured={isSupabaseConfigured}
            hasWclCredentials={hasWclCredentials}
            onGuildProfileUpdated={() => applyCloudGuild(true)}
          />
        </div>
      ) : effectiveActiveTab === 'loot' ? (
        <div className="flex-1">
          <LootSoftResTab
            guildId={guildProfile.id}
            guildName={guildProfile.name}
            guildProfile={guildProfile}
            officerName={effectiveOfficerName}
            officerPasscode={officerPasscode}
            bnetStatus={bnetStatus}
            onBnetSignIn={handleBnetSignIn}
            onGuildProfileUpdated={() => applyCloudGuild(true)}
            config={softresConfig}
            raidGroups={draftHiddenForViewer ? [] : raidGroups}
            raiderMap={raiderMap}
            canEdit={canEdit}
            hasDiscordWebhook={hasDiscordWebhook}
            isSupabaseConfigured={isSupabaseConfigured}
            onUpdateConfig={handleUpdateSoftresConfig}
            onPingMissingDiscord={handlePingMissingSrDiscord}
          />
        </div>
      ) : (
        <main className="mx-auto grid w-full max-w-[1720px] flex-1 grid-cols-1 gap-4 px-4 py-4 sm:px-6 lg:grid-cols-[320px_minmax(0,1fr)]">
          <RosterSidebar
            raiders={raiders.filter((r) => !r.isNonRaider)}
            raidSize={raidSize}
            readOnly={!canEdit}
            hideDraftAssignments={draftHiddenForViewer}
            assignedRaiderToRaidName={assignedRaiderToRaidName}
            benchedRaiderIds={benchIdSet}
            parseAvgByRaiderId={canEdit ? displayParseByRaiderId : undefined}
            showParses={canEdit && showDraftParses}
            benchStats={benchStats}
            altConflicts={nightAltConflicts}
            signupStatusByRaiderId={signupStatusByRaiderId}
            selectedPoolRaiderId={selectedPoolRaiderId}
            activeRaidName={activeRaidName}
            onSelectPoolRaider={setSelectedPoolRaiderId}
            onAddRaider={handleAddRaider}
            onAddBulkRaiders={handleAddBulkRaiders}
            onUpdateRaider={handleUpdateRaider}
            onDeleteRaider={handleDeleteRaider}
            onQuickAssign={handleQuickAssign}
            onDropToUnassign={handleDropToUnassign}
            onDragStartPool={(raiderId) =>
              setDraggingPayload({ type: 'pool', raiderId })
            }
            onDragEnd={() => setDraggingPayload(null)}
          />

          {/* Raid Splits Workspace */}
          <div className="space-y-3.5">
            {draftHiddenForViewer ? (
              <div className="flex flex-col items-center justify-center rounded-lg border border-[#2d2f36] bg-[#1e1f22] px-6 py-16 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-full border border-amber-500/40 bg-amber-500/15 text-amber-300">
                  <EyeOff size={22} />
                </div>
                <h2 className="mt-4 text-base font-bold text-[#f2f3f5]">
                  Raid Draft Hidden by Officers
                </h2>
                <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#b5bac1]">
                  {guildProfile.name} officers are currently finalizing tonight&apos;s raid
                  splits. Roster details remain visible while live raid assignments are locked
                  from view-only mode.
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowOfficerModal(true)}
                    className="inline-flex items-center gap-1.5 rounded bg-[#5865f2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4752c4]"
                  >
                    <Lock size={13} />
                    Unlock Officer Mode
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('roster')}
                    className="inline-flex items-center gap-1.5 rounded border border-[#2d2f36] bg-[#25272d] px-4 py-2 text-xs font-medium text-[#f2f3f5] hover:bg-[#2c2e36]"
                  >
                    <Users size={13} />
                    View Guild Roster
                  </button>
                </div>
              </div>
            ) : (
              <>
                {!canEdit && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#2d2f36] bg-[#1e1f22] px-3.5 py-2 text-xs text-[#dbdee1]">
                    <div className="flex items-center gap-2">
                      <Lock size={13} className="text-[#5865f2]" />
                      <span>
                        <strong>View-Only Mode:</strong> Raiders can view live splits and buffs.
                        Officers can unlock editing with the guild passcode.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowOfficerModal(true)}
                      className="rounded bg-[#5865f2] px-3 py-1 text-xs font-semibold text-white hover:bg-[#4752c4]"
                    >
                      Unlock Officer Mode
                    </button>
                  </div>
                )}

                {canEdit && raiders.length === 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#2d2f36] bg-[#1e1f22] px-3.5 py-2.5">
                    <div className="flex items-center gap-2 text-xs text-[#dbdee1]">
                      <ShieldAlert size={15} className="shrink-0 text-[#5865f2]" />
                      <span>
                        Add guild members in the <strong>Roster Pool</strong> on the left (or{' '}
                        <button
                          type="button"
                          onClick={() => setActiveTab('roster')}
                          className="font-semibold text-[#c9cdfb] underline hover:text-white"
                        >
                          Guild Roster
                        </button>
                        ), then drag them into{' '}
                        <strong>{raidGroups.map((g) => g.name).join(' & ')}</strong>.
                      </span>
                    </div>
                  </div>
                )}

                <BenchPanel
                  benchIds={benchIds}
                  raidSize={raidSize}
                  raiderMap={raiderMap}
                  benchStats={benchStats}
                  parseAvgByRaiderId={canEdit ? displayParseByRaiderId : undefined}
                  showParses={canEdit && showDraftParses}
                  selectedPoolRaiderId={selectedPoolRaiderId}
                  readOnly={!canEdit}
                  onDropOnBench={handleDropOnBench}
                  onClickBench={handleClickBench}
                  onRemoveFromBench={handleRemoveFromBench}
                  onClearBench={handleClearBench}
                  onDragStartBench={(raiderId) =>
                    setDraggingPayload({ type: 'bench', raiderId })
                  }
                  onDragEnd={() => setDraggingPayload(null)}
                />

                {showSplitFairness && (
                  <SplitFairnessPanel
                    raiders={raiders}
                    history={history}
                    activeRaidSize={raidSize}
                    assignedRaiderIds={new Set(assignedRaiderToRaidName.keys())}
                    benchedNowIds={benchIdSet}
                    onClose={() => setShowSplitFairness(false)}
                    onOpenHistory={() => setShowHistoryModal(true)}
                  />
                )}

                <div
                  className={`grid gap-4 ${
                    raidSize === 10 && groupCount >= 2
                      ? 'grid-cols-1 2xl:grid-cols-2'
                      : 'grid-cols-1'
                  }`}
                >
                  {raidGroups.map((raid) => (
                    <RaidGroupCard
                      key={raid.id}
                      raid={raid}
                      raidSize={raidSize}
                      raiderMap={raiderMap}
                      altConflicts={nightAltConflicts}
                      playerSrMap={enableSoftres ? softresAnalysis.playerSrMap : undefined}
                      parseAvgByRaiderId={canEdit ? displayParseByRaiderId : undefined}
                      showParses={canEdit && showDraftParses}
                      softresUrl={
                        enableSoftres
                          ? softresConfig.raidUrls?.[raid.id] || softresConfig.softresUrl
                          : undefined
                      }
                      isActiveTarget={raid.id === effectiveActiveRaidId}
                      selectedPoolRaiderId={selectedPoolRaiderId}
                      compactBuffs={raidSize === 10 && groupCount >= 2}
                      readOnly={!canEdit}
                      onSelectTarget={() => setActiveRaidId(raid.id)}
                      onRename={(name) => handleRenameRaid(raid.id, name)}
                      onClearRaid={() => handleClearRaid(raid.id)}
                      onDropOnSlot={placeRaiderInSlot}
                      onClickEmptySlot={handleClickEmptySlot}
                      onRemoveFromSlot={handleRemoveFromSlot}
                      onToggleFlexForSize={handleToggleFlexForSize}
                      onApplySwapHint={handleApplySwapHint}
                      onPostDiscord={
                        canEdit && isSupabaseConfigured && hasDiscordWebhook
                          ? handlePostSingleRaidDiscord
                          : undefined
                      }
                      onDragStartSlot={(sourceRaidId, sourceSlotIndex, raiderId) =>
                        setDraggingPayload({
                          type: 'slot',
                          raiderId,
                          sourceRaidId,
                          sourceSlotIndex,
                        })
                      }
                      onDragEnd={() => setDraggingPayload(null)}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
        </main>
      )}

      {/* Raid History & Bench Fairness Modal */}
      <RaidHistoryModal
        isOpen={showHistoryModal}
        canEdit={canEdit}
        activePresetName={activePreset.name}
        draftedCount={totalDrafted}
        benchCount={benchIds.length}
        raiders={raiders}
        raiderMap={raiderMap}
        history={history}
        onClose={() => setShowHistoryModal(false)}
        onLogCurrentNight={handleLogCurrentNight}
        onDeleteEntry={handleDeleteHistoryEntry}
      />

      <GuildSetupWizardModal
        key={`${guildProfile.id}-${setupWizardState.open ? setupWizardState.step : 'closed'}`}
        isOpen={setupWizardState.open}
        initialStep={setupWizardState.step}
        guildProfile={guildProfile}
        officerPasscode={officerPasscode}
        raiderCount={raiders.length}
        hasDiscordWebhook={hasDiscordWebhook}
        hasWclCredentials={hasWclCredentials}
        hasRaidHelperApiKey={hasRaidHelperApiKey}
        onClose={(markSeen) => {
          setSetupWizardState((prev) => ({ ...prev, open: false }));
          if (markSeen) {
            try {
              localStorage.setItem(`raidplanner_wizard_seen_v1:${guildProfile.id}`, '1');
            } catch {
              // ignore
            }
          }
        }}
        onUpdateGuildProfile={handleUpdateGuildProfile}
        onSaveDiscordWebhook={handleSaveDiscordWebhook}
        onTestDiscordWebhook={handleTestDiscordWebhook}
        onSyncBnetRoster={async () => {
          await handleBnetSyncRoster({
            importToRoster: true,
            importRanks: guildProfile.bnetImportRanks ?? [0, 1, 2, 3, 4],
            minLevel: guildProfile.bnetMinLevel ?? 1,
          });
        }}
        onRefreshGuild={() => applyCloudGuild(true)}
        onOpenSettingsModal={() => setShowOfficerModal(true)}
        onGoToRoster={() => setActiveTab('roster')}
      />

      {/* Officer Lock & Cloud Sync Modal */}
      <OfficerLockModal
        isOpen={showOfficerModal}
        isConfigured={isSupabaseConfigured}
        isUnlocked={effectiveIsUnlocked}
        guildId={guildProfile.id}
        guildName={guildProfile.name}
        guildServerName={guildProfile.serverName}
        guildLogoUrl={guildProfile.logoUrl}
        guildDiscordInviteUrl={guildProfile.discordInviteUrl}
        guildCraftDiscordChannelId={guildProfile.craftDiscordChannelId}
        guildAccentColor={guildProfile.accentColor}
        guildRaidSchedule={guildProfile.raidSchedule}
        guildRecruitmentStatus={guildProfile.recruitmentStatus}
        guildRecruitmentNote={guildProfile.recruitmentNote}
        officerPasscode={officerPasscode}
        onGuildLogoUpdated={() => applyCloudGuild(true)}
        hideDraftPublic={hideDraftPublic}
        enableSoftres={enableSoftres}
        lootMode={lootMode}
        officerName={effectiveOfficerName}
        presence={presence}
        syncStatus={syncStatus}
        lastUpdatedBy={activePreset.updatedBy ?? null}
        lastUpdatedAt={activePreset.updatedAt ?? null}
        syncError={syncError}
        localRaiderCount={raiders.length}
        hasDiscordWebhook={hasDiscordWebhook}
        hasRaidHelperApiKey={hasRaidHelperApiKey}
        raidHelperServerId={guildProfile.raidHelperServerId}
        raidHelperChannelId={guildProfile.raidHelperChannelId}
        raidHelperAutoSyncEnabled={guildProfile.raidHelperAutoSyncEnabled}
        raidHelperLastSyncedAt={guildProfile.raidHelperLastSyncedAt}
        hasWclCredentials={hasWclCredentials}
        wclGuildName={guildProfile.wclGuildName}
        wclServerSlug={guildProfile.wclServerSlug}
        wclServerRegion={guildProfile.wclServerRegion}
        wclEndpointHost={guildProfile.wclEndpointHost}
        wclShowParsesPublic={guildProfile.wclShowParsesPublic}
        wclShowConsumablesPublic={guildProfile.wclShowConsumablesPublic}
        wclReportLimit={guildProfile.wclReportLimit}
        wclLastSyncedAt={guildProfile.wclLastSyncedAt}
        hasSyncToken={hasSyncToken}
        syncTokenCreatedAt={syncTokenCreatedAt}
        syncTokenLastUsedAt={syncTokenLastUsedAt}
        authMode={effectiveAuthMode}
        isBnetOfficerEligible={isBnetOfficerEligible}
        bnetEditPaused={bnetEditPaused}
        bnetStatus={bnetStatus}
        bnetBusy={bnetBusy}
        bnetError={bnetError}
        bnetGuildSlug={guildProfile.bnetGuildSlug}
        bnetOfficerRanks={guildProfile.bnetOfficerRanks}
        bnetImportRanks={guildProfile.bnetImportRanks}
        bnetMinLevel={guildProfile.bnetMinLevel}
        bnetRankLabels={guildProfile.bnetRankLabels}
        bnetLastSyncedAt={guildProfile.bnetLastSyncedAt}
        onBnetSignIn={handleBnetSignIn}
        onBnetSignOut={handleBnetSignOut}
        onBnetReverify={handleBnetReverify}
        onBnetResumeEditing={handleResumeBnetEditing}
        onBnetSyncRoster={handleBnetSyncRoster}
        onSaveBnetSettings={handleSaveBnetSettings}
        onGenerateSyncToken={handleGenerateSyncToken}
        onRevokeSyncToken={handleRevokeSyncToken}
        onClose={() => setShowOfficerModal(false)}
        onUnlock={handleUnlockOfficer}
        onLock={handleLockOfficer}
        onChangePasscode={handleChangeOfficerPasscode}
        onUpdateGuildProfile={handleUpdateGuildProfile}
        onPushLocalToCloud={handlePushLocalToCloud}
        onSaveDiscordWebhook={handleSaveDiscordWebhook}
        onTestDiscordWebhook={handleTestDiscordWebhook}
        onSaveRaidHelperApiKey={handleSaveRaidHelperApiKey}
        onSaveRaidHelperSettings={handleSaveRaidHelperSettings}
        onSyncRaidHelperServer={handleSyncRaidHelperServer}
        onSaveWclCredentials={handleSaveWclCredentials}
        onSaveWclSettings={handleSaveWclSettings}
        onSyncWclLatest={handleSyncWclLatest}
      />

      <RaidHelperModal
        key={activePreset.id}
        isOpen={showRaidHelperModal}
        presetName={activePreset.name}
        canEdit={canEdit}
        eventId={activePreset.raidHelperEventId ?? null}
        eventData={activePreset.raidHelperSignups ?? null}
        raiders={raiders}
        discordLinks={discordLinks}
        hasApiKey={hasRaidHelperApiKey}
        onSync={handleSyncRaidHelper}
        onLinkDiscordUser={handleLinkDiscordUser}
        onClose={() => setShowRaidHelperModal(false)}
      />

      <OnboardingTourModal
        isOpen={showTourModal}
        guildName={guildProfile.name}
        canEdit={canEdit}
        onClose={handleCloseTour}
        onNavigate={handleTourNavigate}
      />

      {isSiteAdmin && bnetStatus?.linked && (
        <AdminSupportModal
          isOpen={showAdminModal}
          onClose={() => setShowAdminModal(false)}
        />
      )}

      {canEdit && (
        <GuildAuditLogModal
          isOpen={showGuildAuditLog}
          guildId={guildProfile.id}
          guildName={guildProfile.name}
          officerPasscode={officerPasscode}
          onClose={() => setShowGuildAuditLog(false)}
        />
      )}

      {/* Import / Export Modal */}
      {showImportExport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setShowImportExport(false)}
        >
          <div
            className="w-full max-w-xl rounded-lg border border-[#2d2f36] bg-[#1e1f22] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#2d2f36] pb-3">
              <h3 className="text-sm font-bold text-[#f2f3f5]">
                {canEdit ? 'Import / Export Raid Plan JSON' : 'Export Raid Plan JSON'}
              </h3>
              <button
                type="button"
                onClick={() => setShowImportExport(false)}
                className="rounded p-1 text-[#949ba4] hover:bg-[#25272d] hover:text-[#f2f3f5]"
              >
                <X size={16} />
              </button>
            </div>

            <textarea
              rows={12}
              readOnly={!canEdit}
              value={jsonInput}
              onChange={(e) => setJsonInput(e.target.value)}
              className="mt-3 w-full rounded border border-[#2d2f36] bg-[#141517] p-3 font-mono text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
            />

            {jsonError && (
              <p className="mt-2 text-xs text-[#fda4af]">{jsonError}</p>
            )}

            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleCopyJson}
                className="rounded border border-[#2d2f36] bg-[#25272d] px-3 py-1.5 text-xs font-medium text-[#f2f3f5] hover:bg-[#2c2e36]"
              >
                {copiedNotice ? 'Copied!' : 'Copy JSON'}
              </button>
              {canEdit && (
                <button
                  type="button"
                  onClick={handleImportJson}
                  className="inline-flex items-center gap-1.5 rounded bg-[#5865f2] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#4752c4]"
                >
                  <Upload size={13} />
                  Apply JSON
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      <footer className="mx-auto w-full max-w-[1720px] border-t border-[#2d2f36]/70 px-4 py-3 text-center text-[11px] text-[#949ba4] sm:px-6">
        <strong className="text-[#dbdee1]">{guildProfile.name}</strong> ·{' '}
        {guildProfile.serverName} · Guild Raid Planner
      </footer>
    </div>
    </CharacterProfileProvider>
  );
}

export function App() {
  const [routeGuildId, setRouteGuildId] = useState<string | null>(() =>
    resolveGuildIdFromLocation(),
  );

  useEffect(() => {
    const onPopState = () => {
      setRouteGuildId(resolveGuildIdFromLocation());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateToGuild = useCallback((slugInput: string) => {
    const canonical = canonicalizeGuildSlug(slugInput);
    if (!canonical) return;
    const routeSlug = getGuildRouteSlug(canonical);
    const nextPath = `/g/${encodeURIComponent(routeSlug)}`;
    if (window.location.pathname !== nextPath || window.location.search) {
      window.history.pushState(null, '', nextPath);
    }
    setRouteGuildId(canonical);
  }, []);

  const navigateHome = useCallback(() => {
    if (window.location.pathname !== '/' || window.location.search) {
      window.history.pushState(null, '', '/');
    }
    setRouteGuildId(null);
  }, []);

  if (!routeGuildId) {
    return <GuildSelectorLanding onSelectGuild={navigateToGuild} />;
  }

  return (
    <GuildPlannerWorkspace
      key={routeGuildId}
      guildId={routeGuildId}
      onBackToGuilds={navigateHome}
    />
  );
}

export default App;
