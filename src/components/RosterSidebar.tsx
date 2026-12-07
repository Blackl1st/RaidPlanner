import {
  ChevronDown,
  ChevronUp,
  GripVertical,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react';
import { useState } from 'react';
import {
  ATTENDANCE_LIST,
  ATTENDANCE_META,
  CLASS_LIST,
  getEffectiveSpecDef,
  getRaiderRole,
  getRaiderStatus,
  getSpecDef,
  isFlexActive,
  ROLE_META,
  WOW_CLASSES,
} from '../data/wowForever';
import type {
  AttendanceStatus,
  DragPayload,
  Raider,
  RaidRole,
  RaidSize,
  WowClassId,
} from '../types';
import { parseBulkRaiders } from '../utils/raidHelpers';
import { RoleIcon } from './RoleIcon';

const RAID_SIZES: RaidSize[] = [10, 20, 40];

interface RosterSidebarProps {
  raiders: Raider[];
  raidSize: RaidSize;
  attendance?: Record<string, AttendanceStatus>;
  readOnly?: boolean;
  assignedRaiderToRaidName: Map<string, string>;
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
        'name' | 'classId' | 'specId' | 'flexSpecId' | 'flexInSizes' | 'onyAttuned'
      >
    >,
  ) => void;
  onUpdateAttendance: (raiderId: string, status: AttendanceStatus) => void;
  onDeleteRaider: (raiderId: string) => void;
  onQuickAssign: (raiderId: string) => void;
  onLoadSampleRoster: () => void;
  onDropToUnassign: (payload: DragPayload) => void;
  onDragStartPool: (raiderId: string) => void;
  onDragEnd: () => void;
}

export function RosterSidebar({
  raiders,
  raidSize,
  attendance,
  readOnly = false,
  assignedRaiderToRaidName,
  selectedPoolRaiderId,
  activeRaidName,
  onSelectPoolRaider,
  onAddRaider,
  onAddBulkRaiders,
  onUpdateRaider,
  onUpdateAttendance,
  onDeleteRaider,
  onQuickAssign,
  onLoadSampleRoster,
  onDropToUnassign,
  onDragStartPool,
  onDragEnd,
}: RosterSidebarProps) {
  const [name, setName] = useState('');
  const [classId, setClassId] = useState<WowClassId>('warrior');
  const [specId, setSpecId] = useState<string>(WOW_CLASSES.warrior.specs[0].id);
  const [flexSpecId, setFlexSpecId] = useState<string>('');
  const [flexInSizes, setFlexInSizes] = useState<RaidSize[]>([10]);
  const [newStatus, setNewStatus] = useState<AttendanceStatus>('confirmed');
  const [newOnyAttuned, setNewOnyAttuned] = useState<boolean>(false);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<RaidRole | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<AttendanceStatus | 'all'>('all');
  const [onyOnlyFilter, setOnyOnlyFilter] = useState<boolean>(false);
  const [poolView, setPoolView] = useState<'undrafted' | 'all'>('undrafted');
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
      status: newStatus,
      onyAttuned: newOnyAttuned,
      ...(flexSpecId && flexSpecId !== specId
        ? { flexSpecId, flexInSizes }
        : {}),
    });
    setName('');
    setFlexSpecId('');
    setFlexInSizes([10]);
    setNewStatus('confirmed');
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

  const undraftedCount = raiders.filter((r) => !assignedRaiderToRaidName.has(r.id)).length;

  const filteredRaiders = raiders.filter((r) => {
    const isAssigned = assignedRaiderToRaidName.has(r.id);
    if (poolView === 'undrafted' && isAssigned) return false;
    if (roleFilter !== 'all' && getRaiderRole(r, raidSize) !== roleFilter) return false;
    if (statusFilter !== 'all' && getRaiderStatus(r, attendance) !== statusFilter)
      return false;
    if (onyOnlyFilter && !r.onyAttuned) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      const cls = WOW_CLASSES[r.classId].name.toLowerCase();
      const spec = getEffectiveSpecDef(r, raidSize).name.toLowerCase();
      const mainSpec = getSpecDef(r.classId, r.specId).name.toLowerCase();
      return (
        r.name.toLowerCase().includes(q) ||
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
          if (payload.type === 'slot') {
            onDropToUnassign(payload);
          }
        } catch {
          // ignore
        }
      }}
      className={`flex flex-col rounded-2xl border bg-[#121722] p-4 shadow-xl transition-colors lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] ${
        isPoolDropHover ? 'border-amber-400 bg-amber-500/5' : 'border-slate-800'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-100">
            Raider Roster Pool
          </h2>
          <p className="text-xs text-slate-400">
            {raiders.length} total ·{' '}
            <span className="text-amber-300 font-semibold">{undraftedCount} undrafted</span>
          </p>
        </div>

        {!readOnly && (
          <button
            type="button"
            onClick={onLoadSampleRoster}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/20"
            title="Load a sample 20-player guild roster"
          >
            <Sparkles size={12} />
            Sample 20
          </button>
        )}
      </div>

      {/* Add Raider Form */}
      {!readOnly && (
      <form onSubmit={handleCreate} className="mt-3 space-y-2 rounded-xl border border-slate-800 bg-[#0d111a] p-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Add Raider
          </span>
          <button
            type="button"
            onClick={() => setShowBulk((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-400 hover:text-sky-300"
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
          className="w-full rounded-lg border border-slate-700/90 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-500/60 focus:outline-none"
        />

        <div className="grid grid-cols-2 gap-2">
          <select
            value={classId}
            onChange={(e) => handleClassChange(e.target.value as WowClassId)}
            style={{ color: WOW_CLASSES[classId].color }}
            className="rounded-lg border border-slate-700/90 bg-slate-900 px-2 py-1.5 text-xs font-semibold focus:border-amber-500/60 focus:outline-none"
          >
            {CLASS_LIST.map((cls) => (
              <option key={cls.id} value={cls.id} style={{ color: cls.color, background: '#0f172a' }}>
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
            className="rounded-lg border border-slate-700/90 bg-slate-900 px-2 py-1.5 text-xs text-slate-200 focus:border-amber-500/60 focus:outline-none"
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
            className="flex-1 rounded-lg border border-slate-800 bg-slate-900/80 px-2 py-1 text-[11px] text-slate-300 focus:border-amber-500/60 focus:outline-none"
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
                      ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                      : 'border-slate-800 bg-slate-900 text-slate-500'
                  }`}
                >
                  {sz}m
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 text-[11px]">
          <select
            value={newStatus}
            onChange={(e) => setNewStatus(e.target.value as AttendanceStatus)}
            className="rounded-lg border border-slate-800 bg-slate-900/80 px-2 py-1 text-[11px] text-slate-300 focus:border-amber-500/60 focus:outline-none"
            title="Sign-up status"
          >
            {ATTENDANCE_LIST.map((st) => (
              <option key={st} value={st}>
                {ATTENDANCE_META[st].label}
              </option>
            ))}
          </select>

          <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/80 px-2 py-1 text-[11px] text-slate-300 hover:border-slate-700">
            <input
              type="checkbox"
              checked={newOnyAttuned}
              onChange={(e) => setNewOnyAttuned(e.target.checked)}
              className="rounded border-slate-700 bg-slate-950"
            />
            <span>Ony Attuned</span>
          </label>
        </div>

        <button
          type="submit"
          disabled={!name.trim()}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <UserPlus size={13} />
          Add to Roster
        </button>

        {showBulk && (
          <div className="mt-2 space-y-2 border-t border-slate-800 pt-2.5">
            <p className="text-[11px] text-slate-400">
              Paste one player per line (
              <code className="text-slate-300">Name, Class, Spec, Status, Ony</code>):
            </p>
            <textarea
              rows={4}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={'Thorgar, Warrior, Protection, Confirmed, Ony\nMirabel, Priest, Holy, Tentative\nAshwind - Enhancement Shaman'}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 p-2 font-mono text-[11px] text-slate-200 placeholder:text-slate-600 focus:border-amber-500/60 focus:outline-none"
            />
            {bulkErrors.length > 0 && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2 text-[11px] text-rose-300">
                {bulkErrors.map((err, i) => (
                  <div key={i}>{err}</div>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={handleBulkSubmit}
              className="w-full rounded-lg border border-sky-500/40 bg-sky-500/15 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
            >
              Import Lines
            </button>
          </div>
        )}
      </form>
      )}

      {/* Filters & View Switch */}
      <div className="mt-3 space-y-2">
        <div className="flex rounded-lg border border-slate-800 bg-[#0d111a] p-1 text-xs">
          <button
            type="button"
            onClick={() => setPoolView('undrafted')}
            className={`flex-1 rounded-md py-1 font-semibold transition ${
              poolView === 'undrafted'
                ? 'bg-slate-800 text-amber-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Undrafted ({undraftedCount})
          </button>
          <button
            type="button"
            onClick={() => setPoolView('all')}
            className={`flex-1 rounded-md py-1 font-semibold transition ${
              poolView === 'all'
                ? 'bg-slate-800 text-amber-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Full Roster ({raiders.length})
          </button>
        </div>

        <div className="relative">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by name, class, or spec..."
            className="w-full rounded-lg border border-slate-800 bg-[#0d111a] py-1.5 pl-8 pr-2.5 text-xs text-slate-200 placeholder:text-slate-500 focus:border-slate-600 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => setRoleFilter('all')}
            className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
              roleFilter === 'all'
                ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200'
            }`}
          >
            All ({raiders.length})
          </button>
          {(['tank', 'healer', 'melee', 'ranged'] as RaidRole[]).map((role) => (
            <button
              key={role}
              type="button"
              onClick={() => setRoleFilter(role)}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                roleFilter === role
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                  : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200'
              }`}
            >
              <RoleIcon role={role} size={11} />
              <span>{roleCounts[role]}</span>
            </button>
          ))}
        </div>

        {/* Attendance & Attunement Filters */}
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${
              statusFilter === 'all'
                ? 'border-sky-500/50 bg-sky-500/15 text-sky-200'
                : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200'
            }`}
          >
            Any Status
          </button>
          {ATTENDANCE_LIST.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(statusFilter === st ? 'all' : st)}
              className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${
                statusFilter === st
                  ? ATTENDANCE_META[st].badgeClass
                  : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200'
              }`}
            >
              {ATTENDANCE_META[st].short}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setOnyOnlyFilter((v) => !v)}
            className={`ml-auto rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${
              onyOnlyFilter
                ? 'border-amber-500/50 bg-amber-500/20 text-amber-200'
                : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200'
            }`}
            title="Show only raiders attuned for Onyxia's Lair (Drakefire Amulet)"
          >
            Ony ✓
          </button>
        </div>
      </div>

      {/* Draggable Raider List */}
      <div className="mt-3 flex-1 space-y-1.5 overflow-y-auto pr-1 min-h-[220px]">
        {filteredRaiders.length === 0 ? (
          <div className="flex h-32 flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 px-4 text-center text-xs text-slate-500">
            {raiders.length === 0 ? (
              <>
                <p>Your roster is empty.</p>
                <p className="mt-1 text-slate-400">
                  Add raiders above or click <strong>Sample 20</strong> to try drafting!
                </p>
              </>
            ) : poolView === 'undrafted' && undraftedCount === 0 ? (
              <p className="text-emerald-400 font-medium">
                All {raiders.length} raiders have been drafted into raid slots!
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
            const status = getRaiderStatus(raider, attendance);
            const nextStatus =
              ATTENDANCE_LIST[(ATTENDANCE_LIST.indexOf(status) + 1) % ATTENDANCE_LIST.length];
            const flexingNow = isFlexActive(raider, raidSize);
            const assignedRaidName = assignedRaiderToRaidName.get(raider.id);
            const isSelected = selectedPoolRaiderId === raider.id;
            const isEditing = editingRaiderId === raider.id;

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
                  if (!readOnly && !assignedRaidName) {
                    onSelectPoolRaider(isSelected ? null : raider.id);
                  }
                }}
                style={{
                  backgroundColor: cls.bgTint,
                  borderColor: isSelected ? '#fbbf24' : cls.borderTint,
                }}
                className={`group rounded-lg border px-2.5 py-2 transition-all ${
                  readOnly
                    ? 'cursor-default'
                    : assignedRaidName
                      ? 'opacity-65 cursor-grab'
                      : 'cursor-grab hover:brightness-110 active:cursor-grabbing'
                } ${isSelected ? 'ring-1 ring-amber-400' : ''}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    {!readOnly && (
                      <GripVertical size={13} className="shrink-0 text-slate-400/70" />
                    )}
                    <RoleIcon role={role} size={13} />
                    <span
                      className="truncate text-xs font-bold"
                      style={{ color: cls.color }}
                    >
                      {raider.name}
                    </span>
                    {!readOnly ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateAttendance(raider.id, nextStatus);
                        }}
                        className={`rounded border px-1 py-0.5 text-[9px] font-bold transition ${
                          status === 'confirmed'
                            ? 'border-slate-800 bg-slate-950/60 text-slate-400 opacity-70 hover:opacity-100 hover:text-emerald-300'
                            : ATTENDANCE_META[status].badgeClass
                        }`}
                        title={`This night's status: ${ATTENDANCE_META[status].label} (click to cycle)`}
                      >
                        {ATTENDANCE_META[status].short}
                      </button>
                    ) : (
                      status !== 'confirmed' && (
                        <span
                          className={`rounded border px-1 py-0.5 text-[9px] font-bold ${ATTENDANCE_META[status].badgeClass}`}
                          title={`Status: ${ATTENDANCE_META[status].label}`}
                        >
                          {ATTENDANCE_META[status].short}
                        </span>
                      )
                    )}
                    {raidSize === 40 && !raider.onyAttuned && (
                      <span
                        className="rounded border border-rose-500/40 bg-rose-500/15 px-1 py-0.5 text-[9px] font-bold text-rose-300"
                        title="Missing Drakefire Amulet (Onyxia attunement)"
                      >
                        No Ony
                      </span>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {flexingNow && (
                      <span
                        className="rounded border border-amber-400/40 bg-amber-500/20 px-1 py-0.5 text-[9px] font-extrabold text-amber-200"
                        title={`Auto-flexing to ${spec.name} in ${raidSize}-Man`}
                      >
                        FLEX
                      </span>
                    )}
                    {readOnly ? (
                      <span className="rounded bg-slate-950/60 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                        {spec.name}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingRaiderId(isEditing ? null : raider.id);
                        }}
                        className="rounded bg-slate-950/60 px-1.5 py-0.5 text-[10px] font-medium text-slate-300 hover:bg-slate-900 hover:text-amber-200"
                        title="Click to edit spec or flex role"
                      >
                        {spec.name}
                      </button>
                    )}

                    {!assignedRaidName ? (
                      !readOnly && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onQuickAssign(raider.id);
                          }}
                          className="rounded bg-amber-500/20 p-1 text-amber-300 hover:bg-amber-500/35"
                          title={`Quick-add to ${activeRaidName}`}
                        >
                          <Plus size={12} />
                        </button>
                      )
                    ) : (
                      <span className="rounded bg-slate-950/75 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                        {assignedRaidName}
                      </span>
                    )}

                    {!readOnly && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteRaider(raider.id);
                        }}
                        className="rounded p-1 text-slate-400 opacity-0 transition hover:bg-slate-950/70 hover:text-rose-300 group-hover:opacity-100"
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
                    className="mt-2 space-y-1.5 border-t border-slate-800/80 pt-2"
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
                        className="rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-[11px] text-slate-200"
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
                        className="rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-[11px] text-slate-200"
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
                            flexInSizes:
                              val &&
                              (!raider.flexInSizes || raider.flexInSizes.length === 0)
                                ? [10]
                                : val
                                  ? raider.flexInSizes
                                  : undefined,
                          });
                        }}
                        className="flex-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-[11px] text-slate-300"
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
                                    ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                                    : 'border-slate-700 bg-slate-900 text-slate-500'
                                }`}
                              >
                                {sz}m
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <select
                        value={status}
                        onChange={(e) =>
                          onUpdateAttendance(
                            raider.id,
                            e.target.value as AttendanceStatus,
                          )
                        }
                        className="rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-[11px] text-slate-200"
                        title="Attendance status for this raid night"
                      >
                        {ATTENDANCE_LIST.map((st) => (
                          <option key={st} value={st}>
                            {ATTENDANCE_META[st].label}
                          </option>
                        ))}
                      </select>

                      <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-300">
                        <input
                          type="checkbox"
                          checked={Boolean(raider.onyAttuned)}
                          onChange={(e) =>
                            onUpdateRaider(raider.id, { onyAttuned: e.target.checked })
                          }
                          className="rounded border-slate-700 bg-slate-950"
                        />
                        <span>Onyxia Attuned</span>
                      </label>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <p className="mt-2.5 border-t border-slate-800/80 pt-2 text-[11px] text-slate-500">
        Tip: Drag raiders into slots, drag between raids to swap, or click a raider then click an empty slot.
      </p>
    </aside>
  );
}
