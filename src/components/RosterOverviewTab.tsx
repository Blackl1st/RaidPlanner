import {
  Check,
  Edit3,
  LayoutGrid,
  List,
  Search,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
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
  Raider,
  RaidGroup,
  RaidRole,
  RaidSize,
  WowClassId,
} from '../types';
import { parseBulkRaiders } from '../utils/raidHelpers';
import { RoleIcon } from './RoleIcon';

const RAID_SIZES: RaidSize[] = [10, 20, 40];

interface RosterOverviewTabProps {
  raiders: Raider[];
  raidGroups: RaidGroup[];
  raidSize: RaidSize;
  readOnly?: boolean;
  assignedRaiderToRaidId: Map<string, string>;
  onAddRaider: (raider: Omit<Raider, 'id'>) => void;
  onAddBulkRaiders: (raiders: Omit<Raider, 'id'>[]) => void;
  onUpdateRaider: (
    raiderId: string,
    updates: Partial<
      Pick<
        Raider,
        'name' | 'classId' | 'specId' | 'flexSpecId' | 'flexInSizes' | 'status' | 'onyAttuned'
      >
    >,
  ) => void;
  onDeleteRaider: (raiderId: string) => void;
  onAssignRaiderToRaid: (raiderId: string, targetRaidId: string | null) => void;
  onLoadSampleRoster: () => void;
  onSwitchToDraft: () => void;
}

type GroupMode = 'class' | 'role' | 'table';
type DraftFilter = 'all' | 'undrafted' | 'drafted';

export function RosterOverviewTab({
  raiders,
  raidGroups,
  raidSize,
  readOnly = false,
  assignedRaiderToRaidId,
  onAddRaider,
  onAddBulkRaiders,
  onUpdateRaider,
  onDeleteRaider,
  onAssignRaiderToRaid,
  onLoadSampleRoster,
  onSwitchToDraft,
}: RosterOverviewTabProps) {
  const [groupMode, setGroupMode] = useState<GroupMode>('class');
  const [draftFilter, setDraftFilter] = useState<DraftFilter>('all');
  const [statusFilter, setStatusFilter] = useState<AttendanceStatus | 'all'>('all');
  const [onyOnlyFilter, setOnyOnlyFilter] = useState<boolean>(false);
  const [search, setSearch] = useState('');

  // Quick Add state
  const [newName, setNewName] = useState('');
  const [newClassId, setNewClassId] = useState<WowClassId>('warrior');
  const [newSpecId, setNewSpecId] = useState<string>(WOW_CLASSES.warrior.specs[0].id);
  const [newFlexSpecId, setNewFlexSpecId] = useState<string>('');
  const [newFlexSizes, setNewFlexSizes] = useState<RaidSize[]>([10]);
  const [newStatus, setNewStatus] = useState<AttendanceStatus>('confirmed');
  const [newOnyAttuned, setNewOnyAttuned] = useState<boolean>(false);

  // Bulk Paste state
  const [showBulk, setShowBulk] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [bulkErrors, setBulkErrors] = useState<string[]>([]);

  // Inline Name Edit state
  const [editingNameId, setEditingNameId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');

  const raidNameById = new Map(raidGroups.map((g) => [g.id, g.name]));

  const handleClassChange = (nextClass: WowClassId) => {
    setNewClassId(nextClass);
    setNewSpecId(WOW_CLASSES[nextClass].specs[0].id);
    setNewFlexSpecId('');
  };

  const toggleNewFlexSize = (size: RaidSize) => {
    setNewFlexSizes((prev) =>
      prev.includes(size) ? prev.filter((s) => s !== size) : [...prev, size],
    );
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onAddRaider({
      name: trimmed,
      classId: newClassId,
      specId: newSpecId,
      status: newStatus,
      onyAttuned: newOnyAttuned,
      ...(newFlexSpecId && newFlexSpecId !== newSpecId
        ? { flexSpecId: newFlexSpecId, flexInSizes: newFlexSizes }
        : {}),
    });
    setNewName('');
    setNewFlexSpecId('');
    setNewFlexSizes([10]);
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

  const commitNameEdit = (raiderId: string) => {
    const trimmed = draftName.trim();
    if (trimmed) {
      onUpdateRaider(raiderId, { name: trimmed });
    }
    setEditingNameId(null);
  };

  const roleCounts: Record<RaidRole, number> = {
    tank: raiders.filter((r) => getRaiderRole(r, raidSize) === 'tank').length,
    healer: raiders.filter((r) => getRaiderRole(r, raidSize) === 'healer').length,
    melee: raiders.filter((r) => getRaiderRole(r, raidSize) === 'melee').length,
    ranged: raiders.filter((r) => getRaiderRole(r, raidSize) === 'ranged').length,
  };

  const flexingCount = raiders.filter((r) => isFlexActive(r, raidSize)).length;
  const confirmedCount = raiders.filter((r) => getRaiderStatus(r) === 'confirmed').length;
  const onyAttunedCount = raiders.filter((r) => Boolean(r.onyAttuned)).length;
  const draftedCount = raiders.filter((r) => assignedRaiderToRaidId.has(r.id)).length;
  const undraftedCount = raiders.length - draftedCount;

  const filteredRaiders = raiders.filter((r) => {
    const assignedRaidId = assignedRaiderToRaidId.get(r.id);
    if (draftFilter === 'drafted' && !assignedRaidId) return false;
    if (draftFilter === 'undrafted' && assignedRaidId) return false;
    if (statusFilter !== 'all' && getRaiderStatus(r) !== statusFilter) return false;
    if (onyOnlyFilter && !r.onyAttuned) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      const cls = WOW_CLASSES[r.classId].name.toLowerCase();
      const spec = getSpecDef(r.classId, r.specId).name.toLowerCase();
      const flexSpec = r.flexSpecId
        ? getSpecDef(r.classId, r.flexSpecId).name.toLowerCase()
        : '';
      return (
        r.name.toLowerCase().includes(q) ||
        cls.includes(q) ||
        spec.includes(q) ||
        flexSpec.includes(q)
      );
    }
    return true;
  });

  const toggleRaiderFlexSize = (raider: Raider, size: RaidSize) => {
    const current = raider.flexInSizes ?? [];
    const next = current.includes(size)
      ? current.filter((s) => s !== size)
      : [...current, size];
    onUpdateRaider(raider.id, { flexInSizes: next });
  };

  const renderRaiderRow = (raider: Raider, hideClassLabel = false) => {
    const cls = WOW_CLASSES[raider.classId];
    const role = getRaiderRole(raider, raidSize);
    const flexingNow = isFlexActive(raider, raidSize);
    const activeSpec = getEffectiveSpecDef(raider, raidSize);
    const assignedRaidId = assignedRaiderToRaidId.get(raider.id) ?? '';
    const isEditingName = editingNameId === raider.id;
    const flexOptions = cls.specs.filter((s) => s.id !== raider.specId);

    return (
      <div
        key={raider.id}
        style={{
          backgroundColor: cls.bgTint,
          borderColor: flexingNow ? 'rgba(245, 158, 11, 0.7)' : cls.borderTint,
        }}
        className="space-y-1.5 rounded-xl border px-3 py-2 transition hover:brightness-110"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Left: Role + Name + Active Flex Pill */}
          <div className="flex min-w-0 items-center gap-2">
            <RoleIcon role={role} size={14} />
            {isEditingName ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  commitNameEdit(raider.id);
                }}
                className="flex items-center gap-1"
              >
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  onBlur={() => commitNameEdit(raider.id)}
                  autoFocus
                  className="w-28 rounded border border-amber-500/60 bg-slate-900 px-1.5 py-0.5 text-xs font-bold text-slate-100 outline-none"
                />
                <button
                  type="submit"
                  className="rounded bg-amber-500/20 p-0.5 text-amber-300"
                >
                  <Check size={12} />
                </button>
              </form>
            ) : (
              <div className="flex min-w-0 items-center gap-1.5">
                <span
                  className="truncate text-sm font-bold"
                  style={{ color: cls.color }}
                >
                  {raider.name}
                </span>
                {!hideClassLabel && (
                  <span className="text-[11px] text-slate-400">({cls.name})</span>
                )}
                {flexingNow && (
                  <span
                    className="rounded border border-amber-400/40 bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-amber-200"
                    title={`Flexing to ${activeSpec.name} for ${raidSize}-Man raids`}
                  >
                    {raidSize}m → {activeSpec.shortLabel}
                  </span>
                )}
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingNameId(raider.id);
                      setDraftName(raider.name);
                    }}
                    className="rounded p-0.5 text-slate-500 hover:bg-slate-900/70 hover:text-slate-200"
                    title="Rename raider"
                  >
                    <Edit3 size={11} />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Right: Main Spec + Raid assignment + Delete */}
          <div className="flex items-center gap-1.5">
            <select
              disabled={readOnly}
              value={raider.specId}
              onChange={(e) => {
                const nextMain = e.target.value;
                onUpdateRaider(raider.id, {
                  specId: nextMain,
                  flexSpecId: raider.flexSpecId === nextMain ? undefined : raider.flexSpecId,
                });
              }}
              className="rounded-lg border border-slate-700/80 bg-slate-950/80 px-2 py-1 text-[11px] font-medium text-slate-200 focus:border-amber-500/60 focus:outline-none disabled:cursor-default disabled:opacity-80"
              title="Main specialization"
            >
              {cls.specs.map((s) => (
                <option key={s.id} value={s.id}>
                  Main: {s.name}
                </option>
              ))}
            </select>

            <select
              disabled={readOnly}
              value={assignedRaidId}
              onChange={(e) =>
                onAssignRaiderToRaid(
                  raider.id,
                  e.target.value ? e.target.value : null,
                )
              }
              className={`rounded-lg border px-2 py-1 text-[11px] font-semibold focus:outline-none disabled:cursor-default disabled:opacity-90 ${
                assignedRaidId
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                  : 'border-slate-700/80 bg-slate-950/80 text-slate-400'
              }`}
              title="Assign to raid group"
            >
              <option value="" className="bg-slate-900 text-slate-300">
                Undrafted
              </option>
              {raidGroups.map((g) => {
                const filled = g.slots.filter(Boolean).length;
                return (
                  <option key={g.id} value={g.id} className="bg-slate-900 text-slate-100">
                    {g.name} ({filled}/{g.slots.length})
                  </option>
                );
              })}
            </select>

            {!readOnly && (
              <button
                type="button"
                onClick={() => onDeleteRaider(raider.id)}
                className="rounded-lg p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300"
                title="Delete raider"
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>
        </div>

        {/* Flex Spec, Attendance & Onyxia Attunement Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-900/60 pt-1.5 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5">
            {(!readOnly || raider.flexSpecId) && (
              <>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Flex:
                </span>
                <select
                  disabled={readOnly}
                  value={raider.flexSpecId ?? ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    onUpdateRaider(raider.id, {
                      flexSpecId: val || undefined,
                      flexInSizes:
                        val && (!raider.flexInSizes || raider.flexInSizes.length === 0)
                          ? [10]
                          : val
                            ? raider.flexInSizes
                            : undefined,
                    });
                  }}
                  className="rounded border border-slate-800 bg-slate-950/70 px-1.5 py-0.5 text-[11px] text-slate-300 focus:border-amber-500/60 focus:outline-none disabled:cursor-default disabled:opacity-80"
                  title="Optional flex spec played in selected raid sizes"
                >
                  <option value="">No Flex</option>
                  {flexOptions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({ROLE_META[s.role].short})
                    </option>
                  ))}
                </select>
              </>
            )}

            {raider.flexSpecId && (
              <div className="flex items-center gap-1">
                {RAID_SIZES.map((sz) => {
                  const active = raider.flexInSizes?.includes(sz) ?? false;
                  return (
                    <button
                      key={sz}
                      type="button"
                      disabled={readOnly}
                      onClick={() => toggleRaiderFlexSize(raider, sz)}
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-bold transition disabled:cursor-default ${
                        active
                          ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                          : 'border-slate-800 bg-slate-950/60 text-slate-500 hover:text-slate-300'
                      }`}
                      title={`Automatically use flex spec in ${sz}-Man raids`}
                    >
                      {sz}m
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <select
              disabled={readOnly}
              value={getRaiderStatus(raider)}
              onChange={(e) =>
                onUpdateRaider(raider.id, {
                  status: e.target.value as AttendanceStatus,
                })
              }
              className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold focus:outline-none disabled:cursor-default ${ATTENDANCE_META[getRaiderStatus(raider)].badgeClass}`}
              title="Attendance / sign-up status"
            >
              {ATTENDANCE_LIST.map((st) => (
                <option key={st} value={st} className="bg-slate-900 text-slate-100">
                  {ATTENDANCE_META[st].label}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={readOnly}
              onClick={() =>
                onUpdateRaider(raider.id, { onyAttuned: !raider.onyAttuned })
              }
              className={`rounded border px-1.5 py-0.5 text-[10px] font-bold transition disabled:cursor-default ${
                raider.onyAttuned
                  ? 'border-amber-500/45 bg-amber-500/15 text-amber-200'
                  : 'border-slate-800 bg-slate-950/60 text-slate-500 hover:text-slate-300'
              }`}
              title="Drakefire Amulet (Onyxia's Lair 40-Man attunement)"
            >
              {raider.onyAttuned ? 'Ony ✓' : 'No Ony'}
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-[1720px] space-y-5 px-4 py-5 sm:px-6">
      {/* Top Overview Cards: Role Distribution & Class Counts */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.15fr_1.85fr]">
        {/* Role & Draft Summary */}
        <div className="rounded-2xl border border-slate-800 bg-[#121722] p-4 shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
            <div className="flex items-center gap-2">
              <Users size={16} className="text-amber-400" />
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-100">
                Guild Role Breakdown ({raidSize}-Man)
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {flexingCount > 0 && (
                <span className="rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-200">
                  {flexingCount} Flexing
                </span>
              )}
              <span className="rounded-md bg-sky-500/15 px-2 py-0.5 font-semibold text-sky-300">
                {confirmedCount} Confirmed
              </span>
              <span className="rounded-md bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-200">
                {onyAttunedCount}/{raiders.length} Ony
              </span>
              <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-300">
                {draftedCount} Drafted
              </span>
              <span className="rounded-md bg-slate-800 px-2 py-0.5 font-semibold text-slate-300">
                {undraftedCount} Undrafted
              </span>
            </div>
          </div>

          <div className="mt-3.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {(['tank', 'healer', 'melee', 'ranged'] as RaidRole[]).map((role) => {
              const count = roleCounts[role];
              const pct =
                raiders.length > 0 ? Math.round((count / raiders.length) * 100) : 0;
              return (
                <div
                  key={role}
                  className="rounded-xl border border-slate-800/90 bg-[#0d111a] p-3"
                >
                  <div className="flex items-center justify-between">
                    <RoleIcon role={role} size={15} showLabel />
                    <span className="text-[11px] text-slate-500">{pct}%</span>
                  </div>
                  <div className="mt-1.5 text-2xl font-extrabold text-slate-100">
                    {count}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Class Census Strip */}
        <div className="rounded-2xl border border-slate-800 bg-[#121722] p-4 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-100">
              Class Distribution ({raiders.length} Raiders)
            </h2>
            <button
              type="button"
              onClick={onSwitchToDraft}
              className="text-xs font-semibold text-amber-300 hover:text-amber-200"
            >
              Go to Raid Draft →
            </button>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-9">
            {CLASS_LIST.map((cls) => {
              const members = raiders.filter((r) => r.classId === cls.id);
              return (
                <div
                  key={cls.id}
                  style={{
                    borderColor:
                      members.length > 0 ? cls.borderTint : 'rgba(30, 41, 59, 0.9)',
                    backgroundColor:
                      members.length > 0 ? cls.bgTint : 'rgba(13, 17, 26, 0.7)',
                  }}
                  className="flex flex-col justify-between rounded-xl border px-2.5 py-2"
                >
                  <span
                    className="truncate text-[11px] font-bold"
                    style={{ color: members.length > 0 ? cls.color : '#64748b' }}
                  >
                    {cls.name}
                  </span>
                  <div className="mt-1 flex items-baseline justify-between">
                    <span className="text-xl font-extrabold text-slate-100">
                      {members.length}
                    </span>
                    {members.length > 0 && (
                      <span className="text-[10px] text-slate-400">
                        {members.filter((m) => assignedRaiderToRaidId.has(m.id)).length}/
                        {members.length} in
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Action & Filter Bar */}
      <div className="rounded-2xl border border-slate-800 bg-[#121722] p-4 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Quick Add Inline */}
          {readOnly ? (
            <div className="text-xs font-medium text-slate-400">
              Read-only guild roster view — unlock Officer Mode in the header to add or edit raiders.
            </div>
          ) : (
          <form
            onSubmit={handleAddSubmit}
            className="flex flex-wrap items-center gap-2"
          >
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="New raider name..."
              className="w-44 rounded-lg border border-slate-700 bg-[#090c12] px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-500/60 focus:outline-none"
            />
            <select
              value={newClassId}
              onChange={(e) => handleClassChange(e.target.value as WowClassId)}
              style={{ color: WOW_CLASSES[newClassId].color }}
              className="rounded-lg border border-slate-700 bg-[#090c12] px-2.5 py-1.5 text-xs font-semibold focus:border-amber-500/60 focus:outline-none"
            >
              {CLASS_LIST.map((cls) => (
                <option
                  key={cls.id}
                  value={cls.id}
                  style={{ color: cls.color, background: '#0f172a' }}
                >
                  {cls.name}
                </option>
              ))}
            </select>
            <select
              value={newSpecId}
              onChange={(e) => {
                setNewSpecId(e.target.value);
                if (newFlexSpecId === e.target.value) setNewFlexSpecId('');
              }}
              className="rounded-lg border border-slate-700 bg-[#090c12] px-2.5 py-1.5 text-xs text-slate-200 focus:border-amber-500/60 focus:outline-none"
            >
              {WOW_CLASSES[newClassId].specs.map((spec) => (
                <option key={spec.id} value={spec.id}>
                  Main: {spec.name}
                </option>
              ))}
            </select>
            <select
              value={newFlexSpecId}
              onChange={(e) => setNewFlexSpecId(e.target.value)}
              className="rounded-lg border border-slate-700 bg-[#090c12] px-2.5 py-1.5 text-xs text-slate-300 focus:border-amber-500/60 focus:outline-none"
              title="Optional Flex Spec"
            >
              <option value="">No Flex Spec</option>
              {WOW_CLASSES[newClassId].specs
                .filter((s) => s.id !== newSpecId)
                .map((spec) => (
                  <option key={spec.id} value={spec.id}>
                    Flex: {spec.name}
                  </option>
                ))}
            </select>
            {newFlexSpecId && (
              <div className="flex items-center gap-1 rounded-lg border border-slate-700/80 bg-[#090c12] px-2 py-1">
                <span className="text-[10px] text-slate-400">in:</span>
                {RAID_SIZES.map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => toggleNewFlexSize(sz)}
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      newFlexSizes.includes(sz)
                        ? 'bg-amber-500/25 text-amber-200'
                        : 'text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    {sz}m
                  </button>
                ))}
              </div>
            )}
            <select
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value as AttendanceStatus)}
              className="rounded-lg border border-slate-700 bg-[#090c12] px-2 py-1.5 text-xs text-slate-200 focus:border-amber-500/60 focus:outline-none"
              title="Attendance status"
            >
              {ATTENDANCE_LIST.map((st) => (
                <option key={st} value={st}>
                  {ATTENDANCE_META[st].label}
                </option>
              ))}
            </select>
            <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-[#090c12] px-2.5 py-1.5 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={newOnyAttuned}
                onChange={(e) => setNewOnyAttuned(e.target.checked)}
                className="rounded border-slate-700 bg-slate-950"
              />
              <span>Ony ✓</span>
            </label>
            <button
              type="submit"
              disabled={!newName.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
            >
              <UserPlus size={13} />
              Add Raider
            </button>

            <button
              type="button"
              onClick={() => setShowBulk((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs font-medium text-sky-300 hover:bg-slate-800"
            >
              <Upload size={12} />
              Bulk Paste
            </button>

            <button
              type="button"
              onClick={onLoadSampleRoster}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/20"
            >
              <Sparkles size={12} />
              Sample 20
            </button>
          </form>
          )}

          {/* Search, Draft Filter & View Mode */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                size={13}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search roster..."
                className="w-44 rounded-lg border border-slate-700 bg-[#090c12] py-1.5 pl-8 pr-2.5 text-xs text-slate-200 placeholder:text-slate-500 focus:border-slate-500 focus:outline-none"
              />
            </div>

            <div className="flex rounded-lg border border-slate-800 bg-[#090c12] p-0.5 text-xs">
              {(['all', 'undrafted', 'drafted'] as DraftFilter[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setDraftFilter(f)}
                  className={`rounded-md px-2.5 py-1 font-semibold capitalize transition ${
                    draftFilter === f
                      ? 'bg-slate-800 text-amber-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>

            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as AttendanceStatus | 'all')
              }
              className="rounded-lg border border-slate-800 bg-[#090c12] px-2.5 py-1.5 text-xs font-semibold text-slate-200 focus:outline-none"
            >
              <option value="all">All Statuses</option>
              {ATTENDANCE_LIST.map((st) => (
                <option key={st} value={st}>
                  {ATTENDANCE_META[st].label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setOnyOnlyFilter((v) => !v)}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                onyOnlyFilter
                  ? 'border-amber-500/50 bg-amber-500/20 text-amber-200'
                  : 'border-slate-800 bg-[#090c12] text-slate-400 hover:text-slate-200'
              }`}
              title="Filter to Onyxia attuned raiders"
            >
              Ony ✓
            </button>

            <div className="flex rounded-lg border border-slate-800 bg-[#090c12] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setGroupMode('class')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition ${
                  groupMode === 'class'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-slate-100'
                }`}
              >
                <LayoutGrid size={12} />
                By Class
              </button>
              <button
                type="button"
                onClick={() => setGroupMode('role')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition ${
                  groupMode === 'role'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-slate-100'
                }`}
              >
                <Users size={12} />
                By Role
              </button>
              <button
                type="button"
                onClick={() => setGroupMode('table')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition ${
                  groupMode === 'table'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-slate-100'
                }`}
              >
                <List size={12} />
                Table
              </button>
            </div>
          </div>
        </div>

        {showBulk && (
          <div className="mt-3 space-y-2 rounded-xl border border-slate-800 bg-[#0d111a] p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-300">
                Paste one raider per line (<code className="text-amber-300">Name, Class, Spec</code>):
              </span>
              <button
                type="button"
                onClick={() => setShowBulk(false)}
                className="text-slate-400 hover:text-slate-200"
              >
                <X size={14} />
              </button>
            </div>
            <textarea
              rows={4}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={'Thorgar, Warrior, Protection\nMirabel, Priest, Holy\nAshwind - Enhancement Shaman'}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2 font-mono text-xs text-slate-200 focus:border-amber-500/60 focus:outline-none"
            />
            {bulkErrors.length > 0 && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2 text-xs text-rose-300">
                {bulkErrors.map((err, i) => (
                  <div key={i}>{err}</div>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={handleBulkSubmit}
              className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-sky-400"
            >
              Import Raiders
            </button>
          </div>
        )}
      </div>

      {/* Main Guild Visualization */}
      {raiders.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-800 bg-[#121722]/60 py-16 text-center">
          <Users size={32} className="text-slate-600" />
          <p className="mt-3 text-sm font-semibold text-slate-300">
            No raiders in your guild roster yet.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Add raiders above, bulk-paste a list, or load the 20-player sample roster.
          </p>
          <button
            type="button"
            onClick={onLoadSampleRoster}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
          >
            <Sparkles size={14} />
            Load 20-Player Sample Roster
          </button>
        </div>
      ) : groupMode === 'class' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {CLASS_LIST.map((cls) => {
            const members = filteredRaiders
              .filter((r) => r.classId === cls.id)
              .sort((a, b) => a.name.localeCompare(b.name));

            return (
              <div
                key={cls.id}
                className="flex flex-col rounded-2xl border border-slate-800 bg-[#121722] p-4 shadow-lg"
              >
                <div className="mb-3 flex items-center justify-between border-b border-slate-800/80 pb-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: cls.color }}
                    />
                    <h3
                      className="text-sm font-extrabold tracking-wide"
                      style={{ color: cls.color }}
                    >
                      {cls.name}
                    </h3>
                  </div>
                  <span className="rounded-md bg-slate-900 px-2 py-0.5 text-xs font-bold text-slate-300">
                    {members.length}
                  </span>
                </div>

                {members.length === 0 ? (
                  <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-slate-800/80 py-6 text-xs text-slate-600">
                    No {cls.name}s matching filter
                  </div>
                ) : (
                  <div className="space-y-2">
                    {members.map((m) => renderRaiderRow(m, true))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : groupMode === 'role' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {(['tank', 'healer', 'melee', 'ranged'] as RaidRole[]).map((role) => {
            const meta = ROLE_META[role];
            const members = filteredRaiders
              .filter((r) => getRaiderRole(r, raidSize) === role)
              .sort(
                (a, b) =>
                  a.classId.localeCompare(b.classId) ||
                  a.name.localeCompare(b.name),
              );

            return (
              <div
                key={role}
                className="flex flex-col rounded-2xl border border-slate-800 bg-[#121722] p-4 shadow-lg"
              >
                <div className="mb-3 flex items-center justify-between border-b border-slate-800/80 pb-2">
                  <RoleIcon role={role} size={15} showLabel />
                  <span
                    className={`rounded-md border px-2 py-0.5 text-xs font-bold ${meta.badgeBg}`}
                  >
                    {members.length}
                  </span>
                </div>

                {members.length === 0 ? (
                  <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-slate-800/80 py-8 text-xs text-slate-600">
                    No {meta.label}s matching filter
                  </div>
                ) : (
                  <div className="space-y-2">
                    {members.map((m) => renderRaiderRow(m))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-[#121722] shadow-xl">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-[#0d111a] text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-3">Player</th>
                <th className="px-4 py-3">Class</th>
                <th className="px-4 py-3">Main Spec</th>
                <th className="px-4 py-3">Flex Spec &amp; Sizes</th>
                <th className="px-4 py-3">Role ({raidSize}m)</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Onyxia</th>
                <th className="px-4 py-3">Raid Assignment</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filteredRaiders
                .slice()
                .sort(
                  (a, b) =>
                    a.classId.localeCompare(b.classId) ||
                    a.name.localeCompare(b.name),
                )
                .map((raider) => {
                  const cls = WOW_CLASSES[raider.classId];
                  const role = getRaiderRole(raider, raidSize);
                  const flexingNow = isFlexActive(raider, raidSize);
                  const assignedRaidId = assignedRaiderToRaidId.get(raider.id) ?? '';
                  const assignedName = assignedRaidId
                    ? raidNameById.get(assignedRaidId)
                    : null;

                  return (
                    <tr key={raider.id} className="hover:bg-slate-800/30">
                      <td className="px-4 py-2.5 font-bold" style={{ color: cls.color }}>
                        <div className="flex items-center gap-1.5">
                          <span>{raider.name}</span>
                          {flexingNow && (
                            <span className="rounded border border-amber-400/40 bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-200">
                              FLEX
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-slate-300">{cls.name}</td>
                      <td className="px-4 py-2.5">
                        <select
                          disabled={readOnly}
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
                          className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200 disabled:cursor-default disabled:opacity-80"
                        >
                          {cls.specs.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <select
                            disabled={readOnly}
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
                            className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-300 disabled:cursor-default disabled:opacity-80"
                          >
                            <option value="">No Flex</option>
                            {cls.specs
                              .filter((s) => s.id !== raider.specId)
                              .map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.name}
                                </option>
                              ))}
                          </select>
                          {raider.flexSpecId &&
                            RAID_SIZES.map((sz) => {
                              const active = raider.flexInSizes?.includes(sz) ?? false;
                              return (
                                <button
                                  key={sz}
                                  type="button"
                                  disabled={readOnly}
                                  onClick={() => toggleRaiderFlexSize(raider, sz)}
                                  className={`rounded border px-1.5 py-0.5 text-[10px] font-bold disabled:cursor-default ${
                                    active
                                      ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                                      : 'border-slate-700 bg-slate-900 text-slate-500 hover:text-slate-300'
                                  }`}
                                >
                                  {sz}m
                                </button>
                              );
                            })}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <RoleIcon role={role} size={13} showLabel />
                      </td>
                      <td className="px-4 py-2.5">
                        <select
                          disabled={readOnly}
                          value={getRaiderStatus(raider)}
                          onChange={(e) =>
                            onUpdateRaider(raider.id, {
                              status: e.target.value as AttendanceStatus,
                            })
                          }
                          className={`rounded-md border px-2 py-1 text-xs font-semibold disabled:cursor-default ${ATTENDANCE_META[getRaiderStatus(raider)].badgeClass}`}
                        >
                          {ATTENDANCE_LIST.map((st) => (
                            <option
                              key={st}
                              value={st}
                              className="bg-slate-900 text-slate-100"
                            >
                              {ATTENDANCE_META[st].label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-2.5">
                        <button
                          type="button"
                          disabled={readOnly}
                          onClick={() =>
                            onUpdateRaider(raider.id, { onyAttuned: !raider.onyAttuned })
                          }
                          className={`rounded-md border px-2 py-1 text-xs font-bold disabled:cursor-default ${
                            raider.onyAttuned
                              ? 'border-amber-500/45 bg-amber-500/15 text-amber-200'
                              : 'border-slate-700 bg-slate-900 text-slate-500'
                          }`}
                        >
                          {raider.onyAttuned ? 'Ony ✓' : 'No Ony'}
                        </button>
                      </td>
                      <td className="px-4 py-2.5">
                        <select
                          disabled={readOnly}
                          value={assignedRaidId}
                          onChange={(e) =>
                            onAssignRaiderToRaid(
                              raider.id,
                              e.target.value ? e.target.value : null,
                            )
                          }
                          className={`rounded-md border px-2 py-1 text-xs font-semibold disabled:cursor-default disabled:opacity-90 ${
                            assignedName
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                              : 'border-slate-700 bg-slate-900 text-slate-400'
                          }`}
                        >
                          <option value="">Undrafted</option>
                          {raidGroups.map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() => onDeleteRaider(raider.id)}
                            className="rounded p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300"
                            title="Delete raider"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
