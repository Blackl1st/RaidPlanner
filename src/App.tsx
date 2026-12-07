import {
  Download,
  Eraser,
  LayoutGrid,
  Minus,
  Plus,
  ShieldAlert,
  Sparkles,
  Swords,
  Trash2,
  Upload,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { RaidGroupCard } from './components/RaidGroupCard';
import { RosterOverviewTab } from './components/RosterOverviewTab';
import { RosterSidebar } from './components/RosterSidebar';
import { isFlexActive, RAID_SIZE_META, SAMPLE_20_ROSTER } from './data/wowForever';
import type { DragPayload, Raider, RaidGroup, RaidSize } from './types';
import {
  autoBalanceDraft,
  createEmptyRaidGroup,
  createId,
  syncRaidGroups,
} from './utils/raidHelpers';

const STORAGE_KEY = 'wow_forever_raid_planner_v1';

interface SavedState {
  raiders: Raider[];
  raidSize: RaidSize;
  groupCount: number;
  raidGroups: RaidGroup[];
}

function loadInitialState(): SavedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedState>;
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
      const raiders = Array.isArray(parsed.raiders) ? parsed.raiders : [];
      const validIds = new Set(raiders.map((r) => r.id));
      const raidGroups = syncRaidGroups(
        Array.isArray(parsed.raidGroups) ? parsed.raidGroups : [],
        groupCount,
        raidSize,
        validIds,
      );
      return { raiders, raidSize, groupCount, raidGroups };
    }
  } catch {
    // Fallback to clean state
  }
  return {
    raiders: [],
    raidSize: 10,
    groupCount: 2,
    raidGroups: [createEmptyRaidGroup(0, 10), createEmptyRaidGroup(1, 10)],
  };
}

export function App() {
  const [initial] = useState<SavedState>(() => loadInitialState());
  const [raiders, setRaiders] = useState<Raider[]>(initial.raiders);
  const [raidSize, setRaidSize] = useState<RaidSize>(initial.raidSize);
  const [groupCount, setGroupCount] = useState<number>(initial.groupCount);
  const [raidGroups, setRaidGroups] = useState<RaidGroup[]>(initial.raidGroups);

  const [activeRaidId, setActiveRaidId] = useState<string>(
    initial.raidGroups[0]?.id ?? '',
  );
  const [selectedPoolRaiderId, setSelectedPoolRaiderId] = useState<string | null>(
    null,
  );
  const [activeTab, setActiveTab] = useState<'draft' | 'roster'>('draft');
  const [, setDraggingPayload] = useState<DragPayload | null>(null);

  const [showImportExport, setShowImportExport] = useState(false);
  const [jsonInput, setJsonInput] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [copiedNotice, setCopiedNotice] = useState(false);

  // Persist to localStorage
  useEffect(() => {
    const payload: SavedState = { raiders, raidSize, groupCount, raidGroups };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
  }, [raiders, raidSize, groupCount, raidGroups]);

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

  const assignedRaiderToRaidId = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of raidGroups) {
      for (const id of g.slots) {
        if (id) map.set(id, g.id);
      }
    }
    return map;
  }, [raidGroups]);

  const totalSlots = raidSize * groupCount;
  const totalDrafted = assignedRaiderToRaidName.size;

  const handleChangeRaidSize = (nextSize: RaidSize) => {
    if (nextSize === raidSize) return;
    setRaidSize(nextSize);
    const validIds = new Set(raiders.map((r) => r.id));
    setRaidGroups((prev) => syncRaidGroups(prev, groupCount, nextSize, validIds));
  };

  const handleChangeGroupCount = (nextCount: number) => {
    const clamped = Math.max(1, Math.min(8, nextCount));
    if (clamped === groupCount) return;
    setGroupCount(clamped);
    const validIds = new Set(raiders.map((r) => r.id));
    setRaidGroups((prev) => syncRaidGroups(prev, clamped, raidSize, validIds));
  };

  const handleAddRaider = (input: Omit<Raider, 'id'>) => {
    const next: Raider = { ...input, id: createId('raider') };
    setRaiders((prev) => [...prev, next]);
  };

  const handleAddBulkRaiders = (inputs: Omit<Raider, 'id'>[]) => {
    const created = inputs.map((r) => ({ ...r, id: createId('raider') }));
    setRaiders((prev) => [...prev, ...created]);
  };

  const handleLoadSampleRoster = () => {
    const existingNames = new Set(raiders.map((r) => r.name.toLowerCase()));
    const fresh = SAMPLE_20_ROSTER.filter(
      (s) => !existingNames.has(s.name.toLowerCase()),
    ).map((s) => ({ ...s, id: createId('raider') }));
    if (fresh.length > 0) {
      setRaiders((prev) => [...prev, ...fresh]);
    }
  };

  const handleUpdateRaider = (
    raiderId: string,
    updates: Partial<
      Pick<Raider, 'name' | 'classId' | 'specId' | 'flexSpecId' | 'flexInSizes'>
    >,
  ) => {
    setRaiders((prev) =>
      prev.map((r) => (r.id === raiderId ? { ...r, ...updates } : r)),
    );
  };

  const handleToggleFlexForSize = (raiderId: string) => {
    setRaiders((prev) =>
      prev.map((r) => {
        if (r.id !== raiderId || !r.flexSpecId || r.flexSpecId === r.specId) {
          return r;
        }
        const curr = r.flexInSizes ?? [];
        const next = curr.includes(raidSize)
          ? curr.filter((sz) => sz !== raidSize)
          : [...curr, raidSize];
        return { ...r, flexInSizes: next };
      }),
    );
  };

  const handleAssignRaiderToRaid = (raiderId: string, targetRaidId: string | null) => {
    setRaidGroups((prev) => {
      const next = prev.map((g) => ({
        ...g,
        slots: g.slots.map((id) => (id === raiderId ? null : id)),
      }));
      if (!targetRaidId) return next;
      const target = next.find((g) => g.id === targetRaidId);
      if (!target) return prev;
      const emptyIdx = target.slots.findIndex((s) => s === null);
      if (emptyIdx === -1) return prev;
      target.slots[emptyIdx] = raiderId;
      return next;
    });
  };

  const handleDeleteRaider = (raiderId: string) => {
    setRaiders((prev) => prev.filter((r) => r.id !== raiderId));
    setRaidGroups((prev) =>
      prev.map((g) => ({
        ...g,
        slots: g.slots.map((id) => (id === raiderId ? null : id)),
      })),
    );
    if (selectedPoolRaiderId === raiderId) {
      setSelectedPoolRaiderId(null);
    }
  };

  const handleClearEntireRoster = () => {
    setRaiders([]);
    setRaidGroups((prev) =>
      prev.map((g) => ({ ...g, slots: Array<string | null>(raidSize).fill(null) })),
    );
    setSelectedPoolRaiderId(null);
  };

  const handleRenameRaid = (raidId: string, name: string) => {
    setRaidGroups((prev) =>
      prev.map((g) => (g.id === raidId ? { ...g, name } : g)),
    );
  };

  const handleClearRaid = (raidId: string) => {
    setRaidGroups((prev) =>
      prev.map((g) =>
        g.id === raidId
          ? { ...g, slots: Array<string | null>(raidSize).fill(null) }
          : g,
      ),
    );
  };

  const handleClearAllDrafts = () => {
    setRaidGroups((prev) =>
      prev.map((g) => ({ ...g, slots: Array<string | null>(raidSize).fill(null) })),
    );
  };

  const handleAutoBalance = () => {
    setRaidGroups((prev) => autoBalanceDraft(raiders, prev, raidSize));
    setSelectedPoolRaiderId(null);
  };

  const placeRaiderInSlot = (
    targetRaidId: string,
    targetSlotIndex: number,
    payload: DragPayload,
  ) => {
    setRaidGroups((prev) => {
      const next = prev.map((g) => ({ ...g, slots: [...g.slots] }));
      const targetGroup = next.find((g) => g.id === targetRaidId);
      if (!targetGroup) return prev;

      const displacedRaiderId = targetGroup.slots[targetSlotIndex] ?? null;

      // Remove raider from any existing slot first
      if (
        payload.type === 'slot' &&
        payload.sourceRaidId !== undefined &&
        payload.sourceSlotIndex !== undefined
      ) {
        const sourceGroup = next.find((g) => g.id === payload.sourceRaidId);
        if (sourceGroup) {
          // If dropping onto exact same slot, do nothing
          if (
            sourceGroup.id === targetGroup.id &&
            payload.sourceSlotIndex === targetSlotIndex
          ) {
            return prev;
          }
          // Swap displaced raider into source slot
          sourceGroup.slots[payload.sourceSlotIndex] = displacedRaiderId;
        }
      } else {
        // From pool: ensure raider isn't already sitting in another slot
        for (const g of next) {
          for (let i = 0; i < g.slots.length; i++) {
            if (g.slots[i] === payload.raiderId) {
              g.slots[i] = null;
            }
          }
        }
      }

      targetGroup.slots[targetSlotIndex] = payload.raiderId;
      return next;
    });
    setSelectedPoolRaiderId(null);
  };

  const handleClickEmptySlot = (targetRaidId: string, targetSlotIndex: number) => {
    if (!selectedPoolRaiderId) return;
    placeRaiderInSlot(targetRaidId, targetSlotIndex, {
      type: 'pool',
      raiderId: selectedPoolRaiderId,
    });
  };

  const handleQuickAssign = (raiderId: string) => {
    setRaidGroups((prev) => {
      const next = prev.map((g) => ({ ...g, slots: [...g.slots] }));
      const target =
        next.find((g) => g.id === effectiveActiveRaidId && g.slots.some((s) => s === null)) ??
        next.find((g) => g.slots.some((s) => s === null));
      if (!target) return prev;
      const emptyIdx = target.slots.findIndex((s) => s === null);
      if (emptyIdx === -1) return prev;

      // Clear any previous placement
      for (const g of next) {
        for (let i = 0; i < g.slots.length; i++) {
          if (g.slots[i] === raiderId) g.slots[i] = null;
        }
      }
      target.slots[emptyIdx] = raiderId;
      return next;
    });
    if (selectedPoolRaiderId === raiderId) {
      setSelectedPoolRaiderId(null);
    }
  };

  const handleRemoveFromSlot = (raidId: string, slotIndex: number) => {
    setRaidGroups((prev) =>
      prev.map((g) =>
        g.id === raidId
          ? {
              ...g,
              slots: g.slots.map((id, idx) => (idx === slotIndex ? null : id)),
            }
          : g,
      ),
    );
  };

  const handleDropToUnassign = (payload: DragPayload) => {
    if (
      payload.type === 'slot' &&
      payload.sourceRaidId !== undefined &&
      payload.sourceSlotIndex !== undefined
    ) {
      handleRemoveFromSlot(payload.sourceRaidId, payload.sourceSlotIndex);
    }
  };

  const openExportModal = () => {
    const data: SavedState = { raiders, raidSize, groupCount, raidGroups };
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
    try {
      const parsed = JSON.parse(jsonInput) as Partial<SavedState>;
      if (!Array.isArray(parsed.raiders)) {
        setJsonError('JSON must include a "raiders" array.');
        return;
      }
      const nextSize: RaidSize =
        parsed.raidSize === 10 || parsed.raidSize === 20 || parsed.raidSize === 40
          ? parsed.raidSize
          : raidSize;
      const nextCount =
        typeof parsed.groupCount === 'number' &&
        parsed.groupCount >= 1 &&
        parsed.groupCount <= 8
          ? parsed.groupCount
          : groupCount;
      const validIds = new Set(parsed.raiders.map((r) => r.id));
      const nextGroups = syncRaidGroups(
        Array.isArray(parsed.raidGroups) ? parsed.raidGroups : [],
        nextCount,
        nextSize,
        validIds,
      );
      setRaiders(parsed.raiders);
      setRaidSize(nextSize);
      setGroupCount(nextCount);
      setRaidGroups(nextGroups);
      setShowImportExport(false);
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
            {/* Raid Size Selector */}
            <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-[#090c12] p-1">
              {([10, 20, 40] as RaidSize[]).map((size) => {
                const meta = RAID_SIZE_META[size];
                const active = raidSize === size;
                return (
                  <button
                    key={size}
                    type="button"
                    onClick={() => handleChangeRaidSize(size)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      active
                        ? 'bg-amber-500 text-slate-950 shadow'
                        : 'text-slate-300 hover:bg-slate-800/70 hover:text-slate-100'
                    }`}
                    title={`${meta.label} (${meta.exampleRaid}) — ${meta.parties} parties of 5`}
                  >
                    {size}-Man
                  </button>
                );
              })}
            </div>

            {/* Number of Raid Groups */}
            <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#090c12] px-3 py-1.5">
              <span className="text-xs font-medium text-slate-400">Raids:</span>
              <button
                type="button"
                onClick={() => handleChangeGroupCount(groupCount - 1)}
                disabled={groupCount <= 1}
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
                disabled={groupCount >= 8}
                className="rounded-md border border-slate-700 bg-slate-800/80 p-1 text-slate-200 hover:bg-slate-700 disabled:opacity-35"
                title="Add raid group"
              >
                <Plus size={12} />
              </button>
            </div>

            {/* Capacity Summary Pill */}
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

          {/* Global Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleAutoBalance}
              disabled={raiders.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-40"
              title="Automatically distribute raiders across raid groups balancing tanks, healers, and buffs"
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

            <button
              type="button"
              onClick={openExportModal}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
              title="Import or export roster and raid splits as JSON"
            >
              <Download size={13} />
              JSON
            </button>

            {raiders.length > 0 && (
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

        {/* Navigation Tabs */}
        <div className="mx-auto flex max-w-[1720px] items-center gap-2 border-t border-slate-800/70 px-4 pt-2 sm:px-6">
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

          {activeFlexCount > 0 && (
            <span className="ml-auto mb-1 hidden sm:inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
              {activeFlexCount} Flex Role{activeFlexCount === 1 ? '' : 's'} Active for{' '}
              {raidSize}-Man
            </span>
          )}
        </div>
      </header>

      {activeTab === 'roster' ? (
        <RosterOverviewTab
          raiders={raiders}
          raidGroups={raidGroups}
          raidSize={raidSize}
          assignedRaiderToRaidId={assignedRaiderToRaidId}
          onAddRaider={handleAddRaider}
          onAddBulkRaiders={handleAddBulkRaiders}
          onUpdateRaider={handleUpdateRaider}
          onDeleteRaider={handleDeleteRaider}
          onAssignRaiderToRaid={handleAssignRaiderToRaid}
          onLoadSampleRoster={handleLoadSampleRoster}
          onSwitchToDraft={() => setActiveTab('draft')}
        />
      ) : (
        <main className="mx-auto grid max-w-[1720px] grid-cols-1 gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[360px_minmax(0,1fr)]">
        <RosterSidebar
          raiders={raiders}
          raidSize={raidSize}
          assignedRaiderToRaidName={assignedRaiderToRaidName}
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
          {raiders.length === 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-gradient-to-r from-amber-500/10 via-[#121722] to-[#121722] px-4 py-3">
              <div className="flex items-center gap-2.5 text-xs text-slate-300">
                <ShieldAlert size={16} className="shrink-0 text-amber-400" />
                <span>
                  Add your raiders in the <strong>Roster Pool</strong> on the left, then drag them into{' '}
                  <strong>{raidGroups.map((g) => g.name).join(' & ')}</strong> to track live class buffs per raid.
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
                isActiveTarget={raid.id === effectiveActiveRaidId}
                selectedPoolRaiderId={selectedPoolRaiderId}
                compactBuffs={raidSize === 10 && groupCount >= 2}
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
                Import / Export Raid Plan JSON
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
              <button
                type="button"
                onClick={handleImportJson}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
              >
                <Upload size={13} />
                Apply JSON
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
