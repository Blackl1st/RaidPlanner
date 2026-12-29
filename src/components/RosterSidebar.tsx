import {
  ChevronDown,
  ChevronUp,
  GripVertical,
  Plus,
  Search,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react';
import { useState } from 'react';
import {
  CLASS_LIST,
  getEffectiveSpecDef,
  getRaiderRole,
  getSpecDef,
  isFlexActive,
  ROLE_META,
  WOW_CLASSES,
} from '../data/wowForever';
import type {
  DragPayload,
  Raider,
  RaidHelperSignupStatus,
  RaidRole,
  RaidSize,
  WowClassId,
} from '../types';
import { parseBulkRaiders, type RaiderBenchStats } from '../utils/raidHelpers';
import { RoleIcon } from './RoleIcon';

const RAID_SIZES: RaidSize[] = [10, 20, 40];

function getParseColor(pct: number): string {
  if (pct >= 100) return '#e5cc80';
  if (pct >= 99) return '#e268a8';
  if (pct >= 95) return '#ff8000';
  if (pct >= 75) return '#a335ee';
  if (pct >= 50) return '#0070ff';
  if (pct >= 25) return '#1eff00';
  return '#9d9d9d';
}

interface RosterSidebarProps {
  raiders: Raider[];
  raidSize: RaidSize;
  readOnly?: boolean;
  hideDraftAssignments?: boolean;
  assignedRaiderToRaidName: Map<string, string>;
  benchedRaiderIds: Set<string>;
  benchStats?: Map<string, RaiderBenchStats>;
  altConflicts?: Map<string, Raider[]>;
  signupStatusByRaiderId?: Map<string, RaidHelperSignupStatus>;
  parseAvgByRaiderId?: Map<string, number>;
  showParses?: boolean;
  selectedPoolRaiderId: string | null;
  activeRaidName: string;
  onSelectPoolRaider: (raiderId: string | null) => void;
  onAddRaider: (raider: Omit<Raider, 'id'>) => void;
  onAddBulkRaiders: (raiders: Omit<Raider, 'id'>[]) => void;
  onUpdateRaider: (
    raiderId: string,
    updates: Partial<
      Pick<
        Raider,
        'name' | 'classId' | 'specId' | 'flexSpecId' | 'flexInSizes' | 'onyAttuned' | 'mainId'
      >
    >,
  ) => void;
  onDeleteRaider: (raiderId: string) => void;
  onQuickAssign: (raiderId: string) => void;
  onDropToUnassign: (payload: DragPayload) => void;
  onDragStartPool: (raiderId: string) => void;
  onDragEnd: () => void;
}

export function RosterSidebar({
  raiders,
  raidSize,
  readOnly = false,
  hideDraftAssignments = false,
  assignedRaiderToRaidName,
  benchedRaiderIds,
  benchStats,
  altConflicts,
  signupStatusByRaiderId,
  parseAvgByRaiderId,
  showParses = false,
  selectedPoolRaiderId,
  activeRaidName,
  onSelectPoolRaider,
  onAddRaider,
  onAddBulkRaiders,
  onUpdateRaider,
  onDeleteRaider,
  onQuickAssign,
  onDropToUnassign,
  onDragStartPool,
  onDragEnd,
}: RosterSidebarProps) {
  const [name, setName] = useState('');
  const [classId, setClassId] = useState<WowClassId>('warrior');
  const [specId, setSpecId] = useState<string>(WOW_CLASSES.warrior.specs[0].id);
  const [flexSpecId, setFlexSpecId] = useState<string>('');
  const [flexInSizes, setFlexInSizes] = useState<RaidSize[]>([]);
  const [newOnyAttuned, setNewOnyAttuned] = useState<boolean>(false);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<RaidRole | 'all'>('all');
  const [onyOnlyFilter, setOnyOnlyFilter] = useState<boolean>(false);
  const [signedUpOnlyFilter, setSignedUpOnlyFilter] = useState<boolean>(false);
  const [poolView, setPoolView] = useState<'undrafted' | 'all'>('undrafted');
  const [showAddForm, setShowAddForm] = useState<boolean>(raiders.length === 0);
  const [showBulk, setShowBulk] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [bulkErrors, setBulkErrors] = useState<string[]>([]);
  const [editingRaiderId, setEditingRaiderId] = useState<string | null>(null);
  const [isPoolDropHover, setIsPoolDropHover] = useState(false);

  const handleClassChange = (nextClass: WowClassId) => {
    setClassId(nextClass);
    setSpecId(WOW_CLASSES[nextClass].specs[0].id);
    setFlexSpecId('');
  };

  const toggleNewFlexSize = (sz: RaidSize) => {
    setFlexInSizes((prev) =>
      prev.includes(sz) ? prev.filter((s) => s !== sz) : [...prev, sz],
    );
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    onAddRaider({
      name: trimmed,
      classId,
      specId,
      onyAttuned: newOnyAttuned,
      ...(flexSpecId && flexSpecId !== specId
        ? { flexSpecId, flexInSizes }
        : {}),
    });
    setName('');
    setFlexSpecId('');
    setFlexInSizes([]);
    setNewOnyAttuned(false);
  };

  const handleBulkSubmit = () => {
    const { parsed, errors } = parseBulkRaiders(bulkText);
    setBulkErrors(errors);
    if (parsed.length > 0) {
      onAddBulkRaiders(parsed);
      if (errors.length === 0) {
        setBulkText('');
        setShowBulk(false);
      }
    }
  };

  const effectivePoolView = hideDraftAssignments ? 'all' : poolView;

  const undraftedCount = hideDraftAssignments
    ? raiders.length
    : raiders.filter(
        (r) => !assignedRaiderToRaidName.has(r.id) && !benchedRaiderIds.has(r.id),
      ).length;

  const filteredRaiders = raiders.filter((r) => {
    const isAssigned = !hideDraftAssignments && assignedRaiderToRaidName.has(r.id);
    const isBenched = !hideDraftAssignments && benchedRaiderIds.has(r.id);
    if (effectivePoolView === 'undrafted' && (isAssigned || isBenched)) return false;
    if (roleFilter !== 'all' && getRaiderRole(r, raidSize) !== roleFilter) return false;
    if (onyOnlyFilter && !r.onyAttuned) return false;
    if (signedUpOnlyFilter && signupStatusByRaiderId && signupStatusByRaiderId.size > 0) {
      const st = signupStatusByRaiderId.get(r.id);
      if (st !== 'confirmed' && st !== 'late') return false;
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      const cls = WOW_CLASSES[r.classId].name.toLowerCase();
      const spec = getEffectiveSpecDef(r, raidSize).name.toLowerCase();
      const mainSpec = getSpecDef(r.classId, r.specId).name.toLowerCase();
      return (
        r.name.toLowerCase().includes(q) ||
        (r.alias?.toLowerCase().includes(q) ?? false) ||
        cls.includes(q) ||
        spec.includes(q) ||
        mainSpec.includes(q)
      );
    }
    return true;
  });

  const roleCounts: Record<RaidRole, number> = {
    tank: raiders.filter((r) => getRaiderRole(r, raidSize) === 'tank').length,
    healer: raiders.filter((r) => getRaiderRole(r, raidSize) === 'healer').length,
    melee: raiders.filter((r) => getRaiderRole(r, raidSize) === 'melee').length,
    ranged: raiders.filter((r) => getRaiderRole(r, raidSize) === 'ranged').length,
  };

  return (
    <aside
      onDragOver={(e) => {
        e.preventDefault();
        setIsPoolDropHover(true);
      }}
      onDragLeave={() => setIsPoolDropHover(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsPoolDropHover(false);
        const raw = e.dataTransfer.getData('application/json');
        if (!raw) return;
        try {
          const payload = JSON.parse(raw) as DragPayload;
          if (payload.type === 'slot' || payload.type === 'bench') {
            onDropToUnassign(payload);
          }
        } catch {
          // ignore
        }
      }}
      className={`flex flex-col rounded-lg border bg-[#1e1f22] p-3 transition-colors lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] ${
        isPoolDropHover ? 'border-[#5865f2] bg-[#5865f2]/5' : 'border-[#2d2f36]'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[#2d2f36] pb-2.5">
        <div>
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#b5bac1]">
            Roster Pool
          </h2>
          <p className="text-[11px] text-[#949ba4] tabular-nums">
            {raiders.length} total ·{' '}
            {hideDraftAssignments ? (
              <span className="font-semibold text-amber-300">Draft hidden</span>
            ) : (
              <span className="font-semibold text-[#f2f3f5]">{undraftedCount} undrafted</span>
            )}
          </p>
        </div>
      </div>

      {/* Collapsible Add Raider Drawer */}
      {!readOnly && (
        <div className="mt-2.5">
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className={`flex w-full items-center justify-center gap-1.5 rounded border px-3 py-1.5 text-xs font-medium transition-colors ${
              showAddForm
                ? 'border-[#5865f2]/50 bg-[#5865f2]/15 text-[#c9cdfb]'
                : 'border-[#2d2f36] bg-[#25272d] text-[#f2f3f5] hover:bg-[#2c2e36]'
            }`}
          >
            <Plus size={14} className="text-[#5865f2]" />
            <span>Add Raider</span>
            {showAddForm ? (
              <ChevronUp size={13} className="ml-auto text-[#949ba4]" />
            ) : (
              <ChevronDown size={13} className="ml-auto text-[#949ba4]" />
            )}
          </button>

          {showAddForm && (
            <form
              onSubmit={handleCreate}
              className="mt-2 space-y-2 rounded border border-[#2d2f36] bg-[#141517] p-2.5"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#949ba4]">
                  New Character
                </span>
                <button
                  type="button"
                  onClick={() => setShowBulk((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#8ea1e1] hover:text-white"
                >
                  <Upload size={11} />
                  Bulk Paste
                  {showBulk ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                </button>
              </div>

              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Player name (e.g. Thrall)"
                className="w-full rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#f2f3f5] placeholder:text-[#7c828d] focus:border-[#5865f2] focus:outline-none"
              />

              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={classId}
                  onChange={(e) => handleClassChange(e.target.value as WowClassId)}
                  style={{ color: WOW_CLASSES[classId].color }}
                  className="rounded border border-[#2d2f36] bg-[#1e1f22] px-2 py-1.5 text-xs font-semibold focus:border-[#5865f2] focus:outline-none"
                >
                  {CLASS_LIST.map((cls) => (
                    <option key={cls.id} value={cls.id} style={{ color: cls.color, background: '#141517' }}>
                      {cls.name}
                    </option>
                  ))}
                </select>

                <select
                  value={specId}
                  onChange={(e) => {
                    setSpecId(e.target.value);
                    if (flexSpecId === e.target.value) setFlexSpecId('');
                  }}
                  className="rounded border border-[#2d2f36] bg-[#1e1f22] px-2 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                >
                  {WOW_CLASSES[classId].specs.map((spec) => (
                    <option key={spec.id} value={spec.id}>
                      {spec.name} ({ROLE_META[spec.role].short})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <select
                  value={flexSpecId}
                  onChange={(e) => setFlexSpecId(e.target.value)}
                  className="flex-1 rounded border border-[#2d2f36] bg-[#1e1f22] px-2 py-1 text-[11px] text-[#dbdee1] focus:border-[#5865f2] focus:outline-none"
                  title="Optional flex spec for specific raid sizes"
                >
                  <option value="">No Flex Spec</option>
                  {WOW_CLASSES[classId].specs
                    .filter((s) => s.id !== specId)
                    .map((spec) => (
                      <option key={spec.id} value={spec.id}>
                        Flex: {spec.name} ({ROLE_META[spec.role].short})
                      </option>
                    ))}
                </select>

                {flexSpecId && (
                  <div className="flex items-center gap-1">
                    {RAID_SIZES.map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => toggleNewFlexSize(sz)}
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                          flexInSizes.includes(sz)
                            ? 'border-[#5865f2] bg-[#5865f2]/20 text-[#c9cdfb]'
                            : 'border-[#2d2f36] bg-[#1e1f22] text-[#949ba4]'
                        }`}
                      >
                        {sz}m
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <label className="flex cursor-pointer items-center justify-between gap-2 rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-[11px] text-[#dbdee1] hover:border-[#4e5058]">
                <span>Onyxia Attuned (Drakefire Amulet)</span>
                <input
                  type="checkbox"
                  checked={newOnyAttuned}
                  onChange={(e) => setNewOnyAttuned(e.target.checked)}
                  className="rounded border-[#2d2f36] bg-[#141517]"
                />
              </label>

              <button
                type="submit"
                disabled={!name.trim()}
                className="flex w-full items-center justify-center gap-1.5 rounded bg-[#5865f2] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#4752c4] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <UserPlus size={13} />
                Add to Roster
              </button>

              {showBulk && (
                <div className="mt-2 space-y-2 border-t border-[#2d2f36] pt-2.5">
                  <p className="text-[11px] text-[#949ba4]">
                    Paste one player per line (
                    <code className="text-[#f2f3f5]">Name, Class, Spec, Ony</code>):
                  </p>
                  <textarea
                    rows={4}
                    value={bulkText}
                    onChange={(e) => setBulkText(e.target.value)}
                    placeholder={'Thorgar, Warrior, Protection, Ony\nMirabel, Priest, Holy\nAshwind - Enhancement Shaman'}
                    className="w-full rounded border border-[#2d2f36] bg-[#1e1f22] p-2 font-mono text-[11px] text-[#f2f3f5] placeholder:text-[#7c828d] focus:border-[#5865f2] focus:outline-none"
                  />
                  {bulkErrors.length > 0 && (
                    <div className="rounded border border-[#f23f42]/45 bg-[#f23f42]/10 p-2 text-[11px] text-[#fda4af]">
                      {bulkErrors.map((err, i) => (
                        <div key={i}>{err}</div>
                      ))}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={handleBulkSubmit}
                    className="w-full rounded border border-[#5865f2]/50 bg-[#5865f2]/15 py-1.5 text-xs font-semibold text-[#c9cdfb] hover:bg-[#5865f2]/25"
                  >
                    Import Lines
                  </button>
                </div>
              )}
            </form>
          )}
        </div>
      )}

      {/* Filters & View Switch */}
      <div className="mt-2.5 space-y-2">
        {!hideDraftAssignments && (
          <div className="grid grid-cols-2 rounded border border-[#2d2f36] bg-[#141517] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setPoolView('undrafted')}
              className={`rounded py-1 font-medium transition-colors tabular-nums ${
                effectivePoolView === 'undrafted'
                  ? 'bg-[#25272d] font-semibold text-[#f2f3f5]'
                  : 'text-[#949ba4] hover:text-[#f2f3f5]'
              }`}
            >
              Undrafted ({undraftedCount})
            </button>
            <button
              type="button"
              onClick={() => setPoolView('all')}
              className={`rounded py-1 font-medium transition-colors tabular-nums ${
                effectivePoolView === 'all'
                  ? 'bg-[#25272d] font-semibold text-[#f2f3f5]'
                  : 'text-[#949ba4] hover:text-[#f2f3f5]'
              }`}
            >
              Full Roster ({raiders.length})
            </button>
          </div>
        )}

        <div className="relative">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#949ba4]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search raider, class, spec..."
            className="w-full rounded border border-[#2d2f36] bg-[#141517] py-1.5 pl-8 pr-2.5 text-xs text-[#f2f3f5] placeholder:text-[#7c828d] focus:border-[#5865f2] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => setRoleFilter('all')}
            className={`rounded border px-2 py-0.5 text-[11px] font-medium tabular-nums transition-colors ${
              roleFilter === 'all'
                ? 'border-[#5865f2] bg-[#5865f2] font-semibold text-white'
                : 'border-[#2d2f36] bg-[#141517] text-[#b5bac1] hover:text-[#f2f3f5]'
            }`}
          >
            All ({raiders.length})
          </button>
          {(['tank', 'healer', 'melee', 'ranged'] as RaidRole[]).map((role) => (
            <button
              key={role}
              type="button"
              onClick={() => setRoleFilter(role)}
              className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium tabular-nums transition-colors ${
                roleFilter === role
                  ? 'border-[#5865f2] bg-[#5865f2] font-semibold text-white'
                  : 'border-[#2d2f36] bg-[#141517] text-[#b5bac1] hover:text-[#f2f3f5]'
              }`}
            >
              <RoleIcon role={role} size={11} />
              <span>{roleCounts[role]}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => setOnyOnlyFilter((v) => !v)}
            className={`ml-auto rounded border px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
              onyOnlyFilter
                ? 'border-[#5865f2] bg-[#5865f2] text-white'
                : 'border-[#2d2f36] bg-[#141517] text-[#b5bac1] hover:text-[#f2f3f5]'
            }`}
            title="Show only raiders attuned for Onyxia's Lair (Drakefire Amulet)"
          >
            Ony ✓
          </button>
          {signupStatusByRaiderId && signupStatusByRaiderId.size > 0 && (
            <button
              type="button"
              onClick={() => setSignedUpOnlyFilter((v) => !v)}
              className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                signedUpOnlyFilter
                  ? 'border-[#23a559] bg-[#23a559] text-white'
                  : 'border-[#2d2f36] bg-[#141517] text-[#6ee7a0] hover:text-white'
              }`}
              title="Show only raiders signed up (Confirmed / Late) in Raid-Helper"
            >
              In ✓
            </button>
          )}
        </div>
      </div>

      {/* Draggable Raider List */}
      <div className="mt-2.5 flex-1 space-y-1 overflow-y-auto pr-0.5 min-h-[220px]">
        {filteredRaiders.length === 0 ? (
          <div className="flex h-32 flex-col items-center justify-center rounded border border-dashed border-[#2d2f36] bg-[#141517] px-4 text-center text-xs text-[#949ba4]">
            {raiders.length === 0 ? (
              <>
                <p>Roster is empty.</p>
                <p className="mt-1 text-[#b5bac1]">
                  Click <strong>Add Raider</strong> above to get started.
                </p>
              </>
            ) : effectivePoolView === 'undrafted' && undraftedCount === 0 ? (
              <p className="font-medium text-[#23a559]">
                All {raiders.length} raiders are drafted or benched.
              </p>
            ) : (
              <p>No raiders match your current filters.</p>
            )}
          </div>
        ) : (
          filteredRaiders.map((raider) => {
            const cls = WOW_CLASSES[raider.classId];
            const spec = getEffectiveSpecDef(raider, raidSize);
            const role = getRaiderRole(raider, raidSize);
            const flexingNow = isFlexActive(raider, raidSize);
            const assignedRaidName = hideDraftAssignments
              ? undefined
              : assignedRaiderToRaidName.get(raider.id);
            const isBenched = !hideDraftAssignments && benchedRaiderIds.has(raider.id);
            const isAccountedFor = Boolean(assignedRaidName) || isBenched;
            const isSelected = selectedPoolRaiderId === raider.id;
            const isEditing = editingRaiderId === raider.id;
            const linkedMain = raider.mainId
              ? raiders.find((m) => m.id === raider.mainId)
              : undefined;
            const conflicts = hideDraftAssignments
              ? undefined
              : altConflicts?.get(raider.id);
            const bStats = benchStats?.get(raider.id);
            const rhStatus = signupStatusByRaiderId?.get(raider.id);

            return (
              <div
                key={raider.id}
                draggable={!readOnly}
                onDragStart={(e) => {
                  if (readOnly) return;
                  const payload: DragPayload = {
                    type: 'pool',
                    raiderId: raider.id,
                  };
                  e.dataTransfer.setData('application/json', JSON.stringify(payload));
                  e.dataTransfer.effectAllowed = 'move';
                  onDragStartPool(raider.id);
                }}
                onDragEnd={onDragEnd}
                onClick={() => {
                  if (!readOnly && !isAccountedFor) {
                    onSelectPoolRaider(isSelected ? null : raider.id);
                  }
                }}
                style={{
                  borderLeftColor: isSelected ? '#5865f2' : cls.color,
                }}
                className={`group rounded border border-[#2d2f36]/80 border-l-4 px-2.5 py-1.5 transition-colors ${
                  isSelected
                    ? 'bg-[#5865f2]/15 ring-1 ring-[#5865f2]'
                    : 'bg-[#25272d] hover:bg-[#2c2e36]'
                } ${
                  readOnly
                    ? 'cursor-default'
                    : isAccountedFor
                      ? 'opacity-70 cursor-grab'
                      : 'cursor-grab active:cursor-grabbing'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    {!readOnly && (
                      <GripVertical size={12} className="shrink-0 text-[#6d7480] group-hover:text-[#b5bac1]" />
                    )}
                    <RoleIcon role={role} size={13} />
                    <span
                      className="truncate text-xs font-semibold"
                      style={{ color: cls.color }}
                    >
                      {raider.name}
                    </span>
                    {raider.alias && (
                      <span
                        className="truncate text-[10px] font-medium text-[#949ba4]"
                        title={`Alias: ${raider.alias}`}
                      >
                        ({raider.alias})
                      </span>
                    )}
                    {rhStatus && (
                      <span
                        className={`shrink-0 rounded px-1 py-0.5 text-[9px] font-bold ${
                          rhStatus === 'confirmed'
                            ? 'bg-[#23a559]/20 text-[#6ee7a0]'
                            : rhStatus === 'late'
                              ? 'bg-amber-500/20 text-amber-300'
                              : rhStatus === 'tentative'
                                ? 'bg-[#5865f2]/20 text-[#c9cdfb]'
                                : rhStatus === 'bench'
                                  ? 'bg-[#141517] text-[#b5bac1]'
                                  : 'bg-[#f23f42]/20 text-[#fda4af]'
                        }`}
                        title={`Raid-Helper status: ${rhStatus}`}
                      >
                        {rhStatus === 'confirmed'
                          ? 'In'
                          : rhStatus === 'late'
                            ? 'Late'
                            : rhStatus === 'tentative'
                              ? 'Tent'
                              : rhStatus === 'bench'
                                ? 'Bench'
                                : 'Abs'}
                      </span>
                    )}
                    {linkedMain && (
                      <span
                        className="rounded bg-[#141517] px-1 py-0.5 text-[9px] font-medium text-[#949ba4]"
                        title={`Alt of ${linkedMain.name}`}
                      >
                        Alt
                      </span>
                    )}
                    {conflicts && conflicts.length > 0 && (
                      <span
                        className="rounded bg-amber-500/20 px-1 py-0.5 text-[9px] font-bold text-amber-300"
                        title={`Main/Alt conflict in this raid night (${conflicts.map((c) => c.name).join(', ')})`}
                      >
                        Alt!
                      </span>
                    )}
                    {bStats && bStats.benchCount > 0 && (
                      <span
                        className="rounded bg-[#141517] px-1 py-0.5 text-[9px] text-[#8ea1e1] tabular-nums"
                        title={`Benched ${bStats.benchCount}× in logged history`}
                      >
                        B:{bStats.benchCount}
                      </span>
                    )}
                    {raidSize === 40 && !raider.onyAttuned && (
                      <span
                        className="rounded bg-[#f23f42]/15 px-1 py-0.5 text-[9px] font-bold text-[#fda4af]"
                        title="Missing Drakefire Amulet (Onyxia attunement)"
                      >
                        No Ony
                      </span>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {showParses && parseAvgByRaiderId?.has(raider.id) && (
                      <span
                        className="rounded bg-[#141517] px-1.5 py-0.5 text-[10px] font-bold tabular-nums"
                        style={{ color: getParseColor(parseAvgByRaiderId.get(raider.id)!) }}
                        title="WCL Best Perf. Avg (officers only)"
                      >
                        {parseAvgByRaiderId.get(raider.id)!.toFixed(1)}
                      </span>
                    )}
                    {flexingNow && (
                      <span
                        className="rounded bg-amber-500/20 px-1 py-0.5 text-[9px] font-bold text-amber-300"
                        title={`Auto-flexing to ${spec.name} in ${raidSize}-Man`}
                      >
                        FLEX
                      </span>
                    )}
                    {readOnly ? (
                      <span className="rounded bg-[#141517] px-1.5 py-0.5 text-[10px] font-medium text-[#949ba4]">
                        {spec.shortLabel}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingRaiderId(isEditing ? null : raider.id);
                        }}
                        className="rounded bg-[#141517] px-1.5 py-0.5 text-[10px] font-medium text-[#b5bac1] hover:text-[#f2f3f5]"
                        title="Click to edit spec or flex role"
                      >
                        {spec.shortLabel}
                      </button>
                    )}

                    {assignedRaidName ? (
                      <span className="rounded bg-[#141517] px-1.5 py-0.5 text-[10px] font-medium text-[#23a559]">
                        {assignedRaidName}
                      </span>
                    ) : isBenched ? (
                      <span className="rounded bg-[#141517] px-1.5 py-0.5 text-[10px] font-semibold text-[#8ea1e1]">
                        Bench
                      </span>
                    ) : (
                      !readOnly && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onQuickAssign(raider.id);
                          }}
                          className="rounded bg-[#5865f2]/20 p-1 text-[#c9cdfb] hover:bg-[#5865f2] hover:text-white"
                          title={`Quick-add to ${activeRaidName}`}
                        >
                          <Plus size={12} />
                        </button>
                      )
                    )}

                    {!readOnly && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteRaider(raider.id);
                        }}
                        className="rounded p-1 text-[#949ba4] opacity-0 transition-colors hover:bg-[#141517] hover:text-[#f23f42] group-hover:opacity-100"
                        title="Delete raider from roster"
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                </div>

                {isEditing && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="mt-2 space-y-1.5 border-t border-[#2d2f36] pt-2"
                  >
                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        value={raider.classId}
                        onChange={(e) => {
                          const nextCls = e.target.value as WowClassId;
                          onUpdateRaider(raider.id, {
                            classId: nextCls,
                            specId: WOW_CLASSES[nextCls].specs[0].id,
                            flexSpecId: undefined,
                            flexInSizes: undefined,
                          });
                        }}
                        className="rounded border border-[#2d2f36] bg-[#141517] px-1.5 py-1 text-[11px] text-[#f2f3f5]"
                      >
                        {CLASS_LIST.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                      <select
                        value={raider.specId}
                        onChange={(e) => {
                          const nextMain = e.target.value;
                          onUpdateRaider(raider.id, {
                            specId: nextMain,
                            flexSpecId:
                              raider.flexSpecId === nextMain
                                ? undefined
                                : raider.flexSpecId,
                          });
                        }}
                        className="rounded border border-[#2d2f36] bg-[#141517] px-1.5 py-1 text-[11px] text-[#f2f3f5]"
                      >
                        {WOW_CLASSES[raider.classId].specs.map((s) => (
                          <option key={s.id} value={s.id}>
                            Main: {s.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <select
                        value={raider.flexSpecId ?? ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          onUpdateRaider(raider.id, {
                            flexSpecId: val || undefined,
                            flexInSizes: val ? raider.flexInSizes : undefined,
                          });
                        }}
                        className="flex-1 rounded border border-[#2d2f36] bg-[#141517] px-1.5 py-1 text-[11px] text-[#dbdee1]"
                      >
                        <option value="">No Flex Spec</option>
                        {WOW_CLASSES[raider.classId].specs
                          .filter((s) => s.id !== raider.specId)
                          .map((s) => (
                            <option key={s.id} value={s.id}>
                              Flex: {s.name}
                            </option>
                          ))}
                      </select>

                      {raider.flexSpecId && (
                        <div className="flex items-center gap-1">
                          {RAID_SIZES.map((sz) => {
                            const active = raider.flexInSizes?.includes(sz) ?? false;
                            return (
                              <button
                                key={sz}
                                type="button"
                                onClick={() => {
                                  const curr = raider.flexInSizes ?? [];
                                  const next = curr.includes(sz)
                                    ? curr.filter((x) => x !== sz)
                                    : [...curr, sz];
                                  onUpdateRaider(raider.id, { flexInSizes: next });
                                }}
                                className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                                  active
                                    ? 'border-[#5865f2] bg-[#5865f2]/20 text-[#c9cdfb]'
                                    : 'border-[#2d2f36] bg-[#141517] text-[#949ba4]'
                                }`}
                              >
                                {sz}m
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[#dbdee1]">
                        <input
                          type="checkbox"
                          checked={Boolean(raider.onyAttuned)}
                          onChange={(e) =>
                            onUpdateRaider(raider.id, { onyAttuned: e.target.checked })
                          }
                          className="rounded border-[#2d2f36] bg-[#141517]"
                        />
                        <span>Onyxia Attuned</span>
                      </label>

                      <select
                        value={raider.mainId ?? ''}
                        onChange={(e) =>
                          onUpdateRaider(raider.id, {
                            mainId: e.target.value || undefined,
                          })
                        }
                        className="rounded border border-[#2d2f36] bg-[#141517] px-1.5 py-0.5 text-[11px] text-[#dbdee1]"
                        title="Link this character as an alt of a main raider"
                      >
                        <option value="">Main Character</option>
                        {raiders
                          .filter((m) => m.id !== raider.id && !m.mainId)
                          .sort((a, b) => a.name.localeCompare(b.name))
                          .map((m) => (
                            <option key={m.id} value={m.id}>
                              Alt of: {m.name}
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <p className="mt-2 border-t border-[#2d2f36] pt-2 text-[11px] text-[#949ba4]">
        Drag raiders into slots or Bench, or click a raider then click any slot.
      </p>
    </aside>
  );
}
