import {
  CalendarPlus,
  Check,
  Cloud,
  CloudOff,
  Copy,
  Download,
  Edit3,
  Eraser,
  LayoutGrid,
  Lock,
  Minus,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Swords,
  Trash2,
  Upload,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BenchPanel } from './components/BenchPanel';
import { OfficerLockModal } from './components/OfficerLockModal';
import { RaidGroupCard } from './components/RaidGroupCard';
import { RosterOverviewTab } from './components/RosterOverviewTab';
import { RosterSidebar } from './components/RosterSidebar';
import { isFlexActive, RAID_SIZE_META, SAMPLE_20_ROSTER } from './data/wowForever';
import {
  changeOfficerPasscode,
  DEFAULT_PLAN_ID,
  fetchCloudGuild,
  isSupabaseConfigured,
  type OnlinePresence,
  rpcCreateRaidPreset,
  rpcDeleteRaider,
  rpcDeleteRaidPreset,
  rpcRenameRaidPreset,
  rpcReplaceEntirePlan,
  rpcSaveRaidDraft,
  rpcSaveRaidGroups,
  rpcUpdatePlanConfig,
  rpcUpsertRaider,
  rpcUpsertRaidersBulk,
  subscribeToCloudGuild,
  verifyOfficerPasscode,
} from './lib/supabaseSync';
import type {
  DragPayload,
  Raider,
  RaidGroup,
  RaidPreset,
  RaidSize,
} from './types';
import {
  autoBalanceDraft,
  createId,
  createRaidPreset,
  formatAllRaidsDiscordMarkdown,
  syncBenchIds,
  syncRaidGroups,
} from './utils/raidHelpers';

const STORAGE_KEY_V2 = 'wow_forever_raid_planner_v2';
const STORAGE_KEY_V1 = 'wow_forever_raid_planner_v1';
const OFFICER_AUTH_KEY = 'wow_forever_officer_auth_v1';

interface SavedStateV2 {
  raiders: Raider[];
  presets: RaidPreset[];
  activePresetId: string;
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

function normalizePresets(rawPresets: RaidPreset[], validIds: Set<string>): RaidPreset[] {
  if (!Array.isArray(rawPresets) || rawPresets.length === 0) {
    return [createRaidPreset('Main Raid', 10, 2, 'default')];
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
      id: p.id || (idx === 0 ? 'default' : createId('plan')),
      name: p.name?.trim() || `Raid Night ${idx + 1}`,
      raidSize,
      groupCount,
      raidGroups,
      benchIds: syncBenchIds(p.benchIds, validIds, draftedIds),
    };
  });
}

function loadInitialState(): SavedStateV2 {
  try {
    const rawV2 = localStorage.getItem(STORAGE_KEY_V2);
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as Partial<SavedStateV2>;
      const raiders = Array.isArray(parsed.raiders) ? parsed.raiders : [];
      const validIds = new Set(raiders.map((r) => r.id));
      const presets = normalizePresets(parsed.presets ?? [], validIds);
      const activePresetId = presets.some((p) => p.id === parsed.activePresetId)
        ? parsed.activePresetId!
        : presets[0].id;
      return { raiders, presets, activePresetId };
    }

    // Migrate cleanly from v1 storage if present
    const rawV1 = localStorage.getItem(STORAGE_KEY_V1);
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
        id: 'default',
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

  const defaultPreset = createRaidPreset('Main Raid', 10, 2, 'default');
  return {
    raiders: [],
    presets: [defaultPreset],
    activePresetId: defaultPreset.id,
  };
}

function loadSavedOfficerAuth(): SavedOfficerAuth | null {
  try {
    const raw =
      sessionStorage.getItem(OFFICER_AUTH_KEY) ??
      localStorage.getItem(OFFICER_AUTH_KEY);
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

export function App() {
  const [initial] = useState<SavedStateV2>(() => loadInitialState());
  const [raiders, setRaiders] = useState<Raider[]>(initial.raiders);
  const [presets, setPresets] = useState<RaidPreset[]>(initial.presets);
  const [activePresetId, setActivePresetId] = useState<string>(initial.activePresetId);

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
  const [activeTab, setActiveTab] = useState<'draft' | 'roster'>('draft');
  const [, setDraggingPayload] = useState<DragPayload | null>(null);

  // Preset rename / create UI
  const [editingPresetName, setEditingPresetName] = useState(false);
  const [draftPresetName, setDraftPresetName] = useState('');
  const [copiedAllDiscord, setCopiedAllDiscord] = useState(false);

  const [showImportExport, setShowImportExport] = useState(false);
  const [jsonInput, setJsonInput] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [copiedNotice, setCopiedNotice] = useState(false);

  // Supabase Cloud Sync & Officer Lock state
  const [savedAuth] = useState<SavedOfficerAuth | null>(() => loadSavedOfficerAuth());
  const [officerName, setOfficerName] = useState<string>(
    savedAuth?.officerName ?? 'Officer',
  );
  const [officerPasscode, setOfficerPasscode] = useState<string>(
    savedAuth?.passcode ?? '',
  );
  const [isUnlocked, setIsUnlocked] = useState<boolean>(false);
  const [showOfficerModal, setShowOfficerModal] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<
    'local' | 'connecting' | 'synced' | 'saving' | 'error'
  >(isSupabaseConfigured ? 'connecting' : 'local');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [presence, setPresence] = useState<OnlinePresence>({
    total: 1,
    officers: 0,
    names: [],
  });

  const pendingWritesRef = useRef(0);
  const remoteDebounceRef = useRef<number | null>(null);

  const canEdit = !isSupabaseConfigured || isUnlocked;

  // Persist to localStorage as local cache / offline fallback
  useEffect(() => {
    const payload: SavedStateV2 = { raiders, presets, activePresetId };
    try {
      localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
  }, [raiders, presets, activePresetId]);

  const applyCloudGuild = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    try {
      const snap = await fetchCloudGuild();
      if (!snap || snap.presets.length === 0) {
        setSyncStatus('synced');
        return;
      }
      const validIds = new Set(snap.raiders.map((r) => r.id));
      const normalized = normalizePresets(snap.presets, validIds);
      setRaiders(snap.raiders);
      setPresets(normalized);
      setActivePresetId((curr) =>
        normalized.some((p) => p.id === curr) ? curr : normalized[0].id,
      );
      setSyncError(null);
      setSyncStatus('synced');
    } catch (err) {
      setSyncStatus('error');
      setSyncError(err instanceof Error ? err.message : 'Failed to load cloud plan');
    }
  }, []);

  // Verify saved officer passcode & load initial cloud snapshot
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelled = false;

    fetchCloudGuild()
      .then((snap) => {
        if (cancelled) return;
        if (!snap || snap.presets.length === 0) {
          setSyncStatus('synced');
          return;
        }
        const validIds = new Set(snap.raiders.map((r) => r.id));
        const normalized = normalizePresets(snap.presets, validIds);
        setRaiders(snap.raiders);
        setPresets(normalized);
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
      verifyOfficerPasscode(DEFAULT_PLAN_ID, savedAuth.passcode)
        .then((ok) => {
          if (cancelled) return;
          if (ok) {
            setIsUnlocked(true);
          } else {
            sessionStorage.removeItem(OFFICER_AUTH_KEY);
            localStorage.removeItem(OFFICER_AUTH_KEY);
            setOfficerPasscode('');
            setIsUnlocked(false);
          }
        })
        .catch(() => {
          if (!cancelled) setIsUnlocked(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [savedAuth]);

  // Subscribe to Supabase Realtime + Presence
  useEffect(() => {
    if (!isSupabaseConfigured) return;

    const unsubscribe = subscribeToCloudGuild(
      {
        name: isUnlocked ? officerName : 'Raider (Read-Only)',
        isOfficer: isUnlocked,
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
  }, [applyCloudGuild, isUnlocked, officerName]);

  const updateActivePreset = useCallback(
    (updater: (preset: RaidPreset) => RaidPreset) => {
      setPresets((prev) =>
        prev.map((p) => (p.id === activePreset.id ? updater(p) : p)),
      );
    },
    [activePreset.id],
  );

  const runCloudWrite = useCallback(
    async (fn: () => Promise<void>) => {
      if (!isSupabaseConfigured || !isUnlocked || !officerPasscode) return;
      pendingWritesRef.current += 1;
      setSyncStatus('saving');
      setSyncError(null);
      try {
        await fn();
        const nowIso = new Date().toISOString();
        setPresets((prev) =>
          prev.map((p) =>
            p.id === activePreset.id
              ? { ...p, updatedBy: officerName, updatedAt: nowIso }
              : p,
          ),
        );
        setSyncStatus('synced');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Cloud sync failed';
        setSyncError(msg);
        setSyncStatus('error');
        if (msg.toLowerCase().includes('passcode')) {
          setIsUnlocked(false);
          setOfficerPasscode('');
          sessionStorage.removeItem(OFFICER_AUTH_KEY);
          localStorage.removeItem(OFFICER_AUTH_KEY);
          setShowOfficerModal(true);
        } else {
          void applyCloudGuild();
        }
      } finally {
        pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1);
      }
    },
    [activePreset.id, applyCloudGuild, isUnlocked, officerName, officerPasscode],
  );

  const handleUnlockOfficer = async (
    name: string,
    passcode: string,
    remember: boolean,
  ): Promise<boolean> => {
    const ok = await verifyOfficerPasscode(DEFAULT_PLAN_ID, passcode);
    if (!ok) return false;
    setOfficerName(name);
    setOfficerPasscode(passcode);
    setIsUnlocked(true);
    const payload = JSON.stringify({ officerName: name, passcode });
    sessionStorage.setItem(OFFICER_AUTH_KEY, payload);
    if (remember) {
      localStorage.setItem(OFFICER_AUTH_KEY, payload);
    } else {
      localStorage.removeItem(OFFICER_AUTH_KEY);
    }
    return true;
  };

  const handleLockOfficer = () => {
    setIsUnlocked(false);
    setOfficerPasscode('');
    sessionStorage.removeItem(OFFICER_AUTH_KEY);
    localStorage.removeItem(OFFICER_AUTH_KEY);
  };

  const handleChangeOfficerPasscode = async (
    currentPass: string,
    newPass: string,
  ) => {
    const ok = await changeOfficerPasscode(DEFAULT_PLAN_ID, currentPass, newPass);
    if (ok) {
      setOfficerPasscode(newPass);
      const payload = JSON.stringify({ officerName, passcode: newPass });
      sessionStorage.setItem(OFFICER_AUTH_KEY, payload);
      if (localStorage.getItem(OFFICER_AUTH_KEY)) {
        localStorage.setItem(OFFICER_AUTH_KEY, payload);
      }
    }
  };

  const handlePushLocalToCloud = async () => {
    await runCloudWrite(() =>
      rpcReplaceEntirePlan(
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

  const effectiveActiveRaidId = raidGroups.some((g) => g.id === activeRaidId)
    ? activeRaidId
    : (raidGroups[0]?.id ?? '');

  const raiderMap = useMemo(
    () => new Map(raiders.map((r) => [r.id, r])),
    [raiders],
  );

  const assignedRaiderToRaidName = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of raidGroups) {
      for (const id of g.slots) {
        if (id) map.set(id, g.name);
      }
    }
    return map;
  }, [raidGroups]);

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
      rpcCreateRaidPreset(officerPasscode, officerName, newPreset),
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
        rpcRenameRaidPreset(officerPasscode, officerName, activePreset.id, trimmed),
      );
    }
    setEditingPresetName(false);
  };

  const handleDeletePreset = () => {
    if (!canEdit || presets.length <= 1 || activePreset.id === 'default') return;
    const deletingId = activePreset.id;
    const remaining = presets.filter((p) => p.id !== deletingId);
    setPresets(remaining);
    setActivePresetId(remaining[0].id);
    setSelectedPoolRaiderId(null);
    void runCloudWrite(() => rpcDeleteRaidPreset(officerPasscode, deletingId));
  };

  const handleCopyAllDiscord = async () => {
    const md = formatAllRaidsDiscordMarkdown(
      activePreset.name,
      raidGroups,
      raiderMap,
      raidSize,
      benchIds,
    );
    try {
      await navigator.clipboard.writeText(md);
      setCopiedAllDiscord(true);
      setTimeout(() => setCopiedAllDiscord(false), 2000);
    } catch {
      // ignore clipboard errors
    }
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
      rpcUpsertRaider(activePreset.id, officerPasscode, officerName, next),
    );
  };

  const handleAddBulkRaiders = (inputs: Omit<Raider, 'id'>[]) => {
    if (!canEdit) return;
    const created = inputs.map((r) => ({ ...r, id: createId('raider') }));
    if (created.length === 0) return;
    setRaiders((prev) => [...prev, ...created]);
    void runCloudWrite(() =>
      rpcUpsertRaidersBulk(activePreset.id, officerPasscode, officerName, created),
    );
  };

  const handleLoadSampleRoster = () => {
    if (!canEdit) return;
    const existingNames = new Set(raiders.map((r) => r.name.toLowerCase()));
    const fresh = SAMPLE_20_ROSTER.filter(
      (s) => !existingNames.has(s.name.toLowerCase()),
    ).map((s) => ({ ...s, id: createId('raider') }));
    if (fresh.length > 0) {
      setRaiders((prev) => [...prev, ...fresh]);
      void runCloudWrite(() =>
        rpcUpsertRaidersBulk(activePreset.id, officerPasscode, officerName, fresh),
      );
    }
  };

  const handleUpdateRaider = (
    raiderId: string,
    updates: Partial<
      Pick<
        Raider,
        'name' | 'classId' | 'specId' | 'flexSpecId' | 'flexInSizes' | 'onyAttuned'
      >
    >,
  ) => {
    if (!canEdit) return;
    const target = raiders.find((r) => r.id === raiderId);
    if (!target) return;
    const updated = { ...target, ...updates };
    setRaiders((prev) => prev.map((r) => (r.id === raiderId ? updated : r)));
    void runCloudWrite(() =>
      rpcUpsertRaider(activePreset.id, officerPasscode, officerName, updated),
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
      rpcUpsertRaider(activePreset.id, officerPasscode, officerName, updated),
    );
  };

  const handleDeleteRaider = (raiderId: string) => {
    if (!canEdit) return;
    setRaiders((prev) => prev.filter((r) => r.id !== raiderId));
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
        rpcSaveRaidGroups(activePreset.id, officerPasscode, officerName, [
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
        rpcSaveRaidGroups(activePreset.id, officerPasscode, officerName, [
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
    const nextGroups = autoBalanceDraft(
      raiders,
      raidGroups,
      raidSize,
      benchIds,
    );
    updateActivePreset((p) => ({ ...p, raidGroups: nextGroups }));
    setSelectedPoolRaiderId(null);
    void runCloudWrite(() =>
      rpcSaveRaidGroups(
        activePreset.id,
        officerPasscode,
        officerName,
        nextGroups.map((group, position) => ({ group, position })),
      ),
    );
  };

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
            activePreset.id,
            officerPasscode,
            officerName,
            changedGroups,
            nextBenchIds,
          )
        : rpcSaveRaidGroups(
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
    const targetIdx = next.findIndex(
      (g) => g.id === effectiveActiveRaidId && g.slots.some((s) => s === null),
    );
    const fallbackIdx =
      targetIdx !== -1
        ? targetIdx
        : next.findIndex((g) => g.slots.some((s) => s === null));
    if (fallbackIdx === -1) return;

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
            activePreset.id,
            officerPasscode,
            officerName,
            changedGroups,
            nextBenchIds,
          )
        : rpcSaveRaidGroups(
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
        rpcSaveRaidGroups(activePreset.id, officerPasscode, officerName, [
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
      rpcSaveRaidDraft(activePreset.id, officerPasscode, officerName, [], []),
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

  const activeFlexCount = raiders.filter((r) => isFlexActive(r, raidSize)).length;

  return (
    <div className="min-h-screen bg-[#090c12] text-slate-100">
      {/* Top Command Bar */}
      <header className="border-b border-slate-800/90 bg-[#0d111a]/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1720px] flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/40 bg-gradient-to-br from-amber-500/20 to-amber-700/10 text-amber-300 shadow-inner">
              <Swords size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-extrabold tracking-tight text-slate-100">
                  WoW: Forever
                </h1>
                <span className="rounded-full border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                  Raid Planner
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Level 60 Classic+ • Split Drafting &amp; Live Class Buff Matrix
              </p>
            </div>
          </div>

          {/* Raid Size + Group Split Controls */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-[#090c12] p-1">
              {([10, 20, 40] as RaidSize[]).map((size) => {
                const meta = RAID_SIZE_META[size];
                const active = raidSize === size;
                return (
                  <button
                    key={size}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => handleChangeRaidSize(size)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition disabled:cursor-default ${
                      active
                        ? 'bg-amber-500 text-slate-950 shadow'
                        : 'text-slate-300 hover:bg-slate-800/70 hover:text-slate-100 disabled:hover:bg-transparent'
                    }`}
                    title={`${meta.label} (${meta.exampleRaid}) — ${meta.parties} parties of 5`}
                  >
                    {size}-Man
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#090c12] px-3 py-1.5">
              <span className="text-xs font-medium text-slate-400">Raids:</span>
              <button
                type="button"
                onClick={() => handleChangeGroupCount(groupCount - 1)}
                disabled={!canEdit || groupCount <= 1}
                className="rounded-md border border-slate-700 bg-slate-800/80 p-1 text-slate-200 hover:bg-slate-700 disabled:opacity-35"
                title="Remove raid group"
              >
                <Minus size={12} />
              </button>
              <span className="min-w-[1.5rem] text-center text-sm font-extrabold text-amber-300">
                {groupCount}
              </span>
              <button
                type="button"
                onClick={() => handleChangeGroupCount(groupCount + 1)}
                disabled={!canEdit || groupCount >= 8}
                className="rounded-md border border-slate-700 bg-slate-800/80 p-1 text-slate-200 hover:bg-slate-700 disabled:opacity-35"
                title="Add raid group"
              >
                <Plus size={12} />
              </button>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#090c12] px-3 py-1.5 text-xs">
              <span className="font-bold text-slate-200">
                ({groupCount}) × {raidSize}-Man
              </span>
              <span className="mx-1.5 text-slate-600">•</span>
              <span
                className={`font-semibold ${
                  totalDrafted === totalSlots
                    ? 'text-emerald-300'
                    : 'text-amber-300'
                }`}
              >
                {totalDrafted} / {totalSlots} Filled
              </span>
            </div>
          </div>

          {/* Global Actions & Officer Lock */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowOfficerModal(true)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                !isSupabaseConfigured
                  ? 'border-slate-700 bg-slate-800/70 text-slate-300 hover:bg-slate-700'
                  : isUnlocked
                    ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                    : 'border-amber-500/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
              }`}
              title={
                !isSupabaseConfigured
                  ? 'Running in Local Mode — click to set up Supabase multi-officer sync'
                  : isUnlocked
                    ? `Officer editing unlocked as ${officerName}`
                    : 'Read-only view — click to unlock Officer editing'
              }
            >
              {!isSupabaseConfigured ? (
                <>
                  <CloudOff size={13} />
                  Local Mode
                </>
              ) : isUnlocked ? (
                <>
                  <ShieldCheck size={13} className="text-emerald-300" />
                  Officer: {officerName}
                </>
              ) : (
                <>
                  <Lock size={13} className="text-amber-300" />
                  Read-Only • Unlock
                </>
              )}
              {isSupabaseConfigured && (
                <span className="ml-1 inline-flex items-center gap-1 rounded-full bg-slate-950/60 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">
                  <Cloud
                    size={10}
                    className={
                      syncStatus === 'error'
                        ? 'text-rose-400'
                        : syncStatus === 'saving'
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                    }
                  />
                  {presence.total}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={handleCopyAllDiscord}
              disabled={totalDrafted === 0}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-40 ${
                copiedAllDiscord
                  ? 'border-emerald-500/45 bg-emerald-500/20 text-emerald-200'
                  : 'border-indigo-500/40 bg-indigo-500/15 text-indigo-200 hover:bg-indigo-500/25'
              }`}
              title="Copy all raids in this night as formatted Discord Markdown"
            >
              {copiedAllDiscord ? <Check size={13} /> : <Copy size={13} />}
              {copiedAllDiscord ? 'Copied Discord!' : 'Copy Discord'}
            </button>

            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={handleAutoBalance}
                  disabled={raiders.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-40"
                  title="Distribute Confirmed & Tentative raiders across splits balancing roles and buffs"
                >
                  <Wand2 size={13} />
                  Auto-Balance
                </button>

                <button
                  type="button"
                  onClick={handleClearAllDrafts}
                  disabled={totalDrafted === 0}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700 disabled:opacity-40"
                  title="Unassign all drafted raiders back to the pool"
                >
                  <Eraser size={13} />
                  Clear Drafts
                </button>
              </>
            )}

            <button
              type="button"
              onClick={openExportModal}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
              title="View, export, or import raid plan JSON"
            >
              <Download size={13} />
              JSON
            </button>

            {canEdit && raiders.length > 0 && (
              <button
                type="button"
                onClick={handleClearEntireRoster}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20"
                title="Delete all raiders from roster"
              >
                <Trash2 size={13} />
                Reset Roster
              </button>
            )}
          </div>
        </div>

        {/* Navigation Tabs + Raid Night Presets Bar */}
        <div className="mx-auto flex max-w-[1720px] flex-wrap items-center gap-3 border-t border-slate-800/70 px-4 pt-2 sm:px-6">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('draft')}
              className={`inline-flex items-center gap-2 border-b-2 px-3 py-2 text-xs font-bold transition ${
                activeTab === 'draft'
                  ? 'border-amber-400 text-amber-300'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <LayoutGrid size={14} />
              Raid Draft
              <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">
                {totalDrafted}/{totalSlots}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('roster')}
              className={`inline-flex items-center gap-2 border-b-2 px-3 py-2 text-xs font-bold transition ${
                activeTab === 'roster'
                  ? 'border-amber-400 text-amber-300'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Users size={14} />
              Guild Roster
              <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">
                {raiders.length}
              </span>
            </button>
          </div>

          {/* Raid Night Preset Switcher */}
          <div className="flex flex-wrap items-center gap-1.5 border-l border-slate-800 pl-3 pb-1.5">
            <span className="text-[11px] font-semibold text-slate-400">
              Raid Night:
            </span>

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
                  className="w-44 rounded-lg border border-amber-500/60 bg-slate-900 px-2 py-1 text-xs font-semibold text-slate-100 outline-none"
                />
                <button
                  type="submit"
                  className="rounded bg-amber-500/20 p-1 text-amber-300 hover:bg-amber-500/30"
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
                className="rounded-lg border border-slate-700 bg-[#090c12] px-2.5 py-1 text-xs font-semibold text-slate-100 focus:border-amber-500/60 focus:outline-none"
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
              <>
                <button
                  type="button"
                  onClick={() => {
                    setDraftPresetName(activePreset.name);
                    setEditingPresetName(true);
                  }}
                  className="rounded-lg border border-slate-800 bg-slate-900/80 p-1.5 text-slate-400 hover:text-slate-100"
                  title="Rename current raid night"
                >
                  <Edit3 size={12} />
                </button>
                <button
                  type="button"
                  onClick={handleCreatePreset}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/70 px-2 py-1 text-[11px] font-semibold text-amber-200 hover:bg-slate-700"
                  title="Create a new raid night preset sharing your guild roster"
                >
                  <CalendarPlus size={12} />
                  New Night
                </button>
                {presets.length > 1 && activePreset.id !== 'default' && (
                  <button
                    type="button"
                    onClick={handleDeletePreset}
                    className="rounded-lg border border-slate-800 bg-slate-900/80 p-1.5 text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
                    title="Delete this raid night preset"
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </>
            )}
          </div>

          <div className="ml-auto mb-1.5 flex flex-wrap items-center gap-2">
            {activePreset.updatedBy && isSupabaseConfigured && (
              <span className="hidden md:inline text-[11px] text-slate-400">
                Synced • Last edit by{' '}
                <strong className="text-slate-200">{activePreset.updatedBy}</strong>
              </span>
            )}
            {activeFlexCount > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
                {activeFlexCount} Flex Role{activeFlexCount === 1 ? '' : 's'} Active for{' '}
                {raidSize}-Man
              </span>
            )}
          </div>
        </div>
      </header>

      {syncError && (
        <div className="mx-auto mt-3 max-w-[1720px] px-4 sm:px-6">
          <div className="flex items-center justify-between rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-xs text-rose-200">
            <span>Cloud sync notice: {syncError}</span>
            <button
              type="button"
              onClick={() => setSyncError(null)}
              className="rounded p-1 hover:bg-rose-500/20"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {activeTab === 'roster' ? (
        <RosterOverviewTab
          raiders={raiders}
          raidSize={raidSize}
          readOnly={!canEdit}
          onAddRaider={handleAddRaider}
          onAddBulkRaiders={handleAddBulkRaiders}
          onUpdateRaider={handleUpdateRaider}
          onDeleteRaider={handleDeleteRaider}
          onLoadSampleRoster={handleLoadSampleRoster}
          onSwitchToDraft={() => setActiveTab('draft')}
        />
      ) : (
        <main className="mx-auto grid max-w-[1720px] grid-cols-1 gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[360px_minmax(0,1fr)]">
          <RosterSidebar
            raiders={raiders}
            raidSize={raidSize}
            readOnly={!canEdit}
            assignedRaiderToRaidName={assignedRaiderToRaidName}
            benchedRaiderIds={benchIdSet}
            selectedPoolRaiderId={selectedPoolRaiderId}
            activeRaidName={activeRaidName}
            onSelectPoolRaider={setSelectedPoolRaiderId}
            onAddRaider={handleAddRaider}
            onAddBulkRaiders={handleAddBulkRaiders}
            onUpdateRaider={handleUpdateRaider}
            onDeleteRaider={handleDeleteRaider}
            onQuickAssign={handleQuickAssign}
            onLoadSampleRoster={handleLoadSampleRoster}
            onDropToUnassign={handleDropToUnassign}
            onDragStartPool={(raiderId) =>
              setDraggingPayload({ type: 'pool', raiderId })
            }
            onDragEnd={() => setDraggingPayload(null)}
          />

          {/* Raid Splits Workspace */}
          <div className="space-y-4">
            {!canEdit && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-100">
                <div className="flex items-center gap-2">
                  <Lock size={14} className="text-amber-300" />
                  <span>
                    <strong>Read-Only View:</strong> Raiders can view live splits and buff
                    coverage. Officers can unlock editing with the guild passcode.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowOfficerModal(true)}
                  className="rounded-lg bg-amber-500 px-3 py-1 text-xs font-bold text-slate-950 hover:bg-amber-400"
                >
                  Unlock Officer Mode
                </button>
              </div>
            )}

            {canEdit && raiders.length === 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-gradient-to-r from-amber-500/10 via-[#121722] to-[#121722] px-4 py-3">
                <div className="flex items-center gap-2.5 text-xs text-slate-300">
                  <ShieldAlert size={16} className="shrink-0 text-amber-400" />
                  <span>
                    Add your raiders in the <strong>Roster Pool</strong> on the left, then
                    drag them into{' '}
                    <strong>{raidGroups.map((g) => g.name).join(' & ')}</strong> to track
                    live class buffs per raid.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleLoadSampleRoster}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
                >
                  <Sparkles size={13} />
                  Load 20-Player Sample Roster
                </button>
              </div>
            )}

            <BenchPanel
              benchIds={benchIds}
              raidSize={raidSize}
              raiderMap={raiderMap}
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

            <div
              className={`grid gap-5 ${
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
                  nightTitle={raidGroups.length > 1 ? activePreset.name : undefined}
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
          </div>
        </main>
      )}

      {/* Officer Lock & Cloud Sync Modal */}
      <OfficerLockModal
        isOpen={showOfficerModal}
        isConfigured={isSupabaseConfigured}
        isUnlocked={isUnlocked}
        officerName={officerName}
        presence={presence}
        syncStatus={syncStatus}
        lastUpdatedBy={activePreset.updatedBy ?? null}
        lastUpdatedAt={activePreset.updatedAt ?? null}
        syncError={syncError}
        localRaiderCount={raiders.length}
        onClose={() => setShowOfficerModal(false)}
        onUnlock={handleUnlockOfficer}
        onLock={handleLockOfficer}
        onChangePasscode={handleChangeOfficerPasscode}
        onPushLocalToCloud={handlePushLocalToCloud}
      />

      {/* Import / Export Modal */}
      {showImportExport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setShowImportExport(false)}
        >
          <div
            className="w-full max-w-xl rounded-2xl border border-slate-700 bg-[#121722] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-slate-100">
                {canEdit ? 'Import / Export Raid Plan JSON' : 'Export Raid Plan JSON'}
              </h3>
              <button
                type="button"
                onClick={() => setShowImportExport(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              >
                <X size={16} />
              </button>
            </div>

            <textarea
              rows={12}
              readOnly={!canEdit}
              value={jsonInput}
              onChange={(e) => setJsonInput(e.target.value)}
              className="mt-3 w-full rounded-xl border border-slate-700 bg-[#090c12] p-3 font-mono text-xs text-slate-200 focus:border-amber-500/60 focus:outline-none"
            />

            {jsonError && (
              <p className="mt-2 text-xs text-rose-400">{jsonError}</p>
            )}

            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleCopyJson}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
              >
                {copiedNotice ? 'Copied!' : 'Copy JSON'}
              </button>
              {canEdit && (
                <button
                  type="button"
                  onClick={handleImportJson}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
                >
                  <Upload size={13} />
                  Apply JSON
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
