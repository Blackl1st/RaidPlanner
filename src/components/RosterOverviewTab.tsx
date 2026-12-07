import {
  Check,
  Edit3,
  LayoutGrid,
  List,
  Search,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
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
import type { Raider, RaidRole, RaidSize, WowClassId } from '../types';
import { parseBulkRaiders } from '../utils/raidHelpers';
import { RoleIcon } from './RoleIcon';

const RAID_SIZES: RaidSize[] = [10, 20, 40];

interface RosterOverviewTabProps {
  raiders: Raider[];
  raidSize: RaidSize;
  readOnly?: boolean;
  onAddRaider: (raider: Omit<Raider, 'id'>) => void;
  onAddBulkRaiders: (raiders: Omit<Raider, 'id'>[]) => void;
  onUpdateRaider: (
    raiderId: string,
    updates: Partial<
      Pick<Raider, 'name' | 'classId' | 'specId' | 'flexSpecId' | 'flexInSizes' | 'onyAttuned' | 'mainId'>
    >,
  ) => void;
  onDeleteRaider: (raiderId: string) => void;
  onLoadSampleRoster: () => void;
  onSwitchToDraft: () => void;
}

type GroupMode = 'class' | 'role' | 'table';

export function RosterOverviewTab({
  raiders,
  raidSize,
  readOnly = false,
  onAddRaider,
  onAddBulkRaiders,
  onUpdateRaider,
  onDeleteRaider,
  onLoadSampleRoster,
  onSwitchToDraft,
}: RosterOverviewTabProps) {
  const [groupMode, setGroupMode] = useState<GroupMode>('class');
  const [onyOnlyFilter, setOnyOnlyFilter] = useState<boolean>(false);
  const [search, setSearch] = useState('');

  // Quick Add state
  const [newName, setNewName] = useState('');
  const [newClassId, setNewClassId] = useState<WowClassId>('warrior');
  const [newSpecId, setNewSpecId] = useState<string>(WOW_CLASSES.warrior.specs[0].id);
  const [newFlexSpecId, setNewFlexSpecId] = useState<string>('');
  const [newFlexSizes, setNewFlexSizes] = useState<RaidSize[]>([10]);
  const [newOnyAttuned, setNewOnyAttuned] = useState<boolean>(false);

  // Bulk Paste state
  const [showBulk, setShowBulk] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [bulkErrors, setBulkErrors] = useState<string[]>([]);

  // Inline Name Edit state
  const [editingNameId, setEditingNameId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');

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
      onyAttuned: newOnyAttuned,
      ...(newFlexSpecId && newFlexSpecId !== newSpecId
        ? { flexSpecId: newFlexSpecId, flexInSizes: newFlexSizes }
        : {}),
    });
    setNewName('');
    setNewFlexSpecId('');
    setNewFlexSizes([10]);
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
  const onyAttunedCount = raiders.filter((r) => Boolean(r.onyAttuned)).length;

  const filteredRaiders = raiders.filter((r) => {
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
    const isEditingName = editingNameId === raider.id;
    const flexOptions = cls.specs.filter((s) => s.id !== raider.specId);
    const linkedMain = raider.mainId
      ? raiders.find((m) => m.id === raider.mainId)
      : undefined;
    const altCount = raiders.filter((a) => a.mainId === raider.id).length;

    return (
      <div
        key={raider.id}
        style={{
          borderLeftColor: flexingNow ? '#f59e0b' : cls.color,
        }}
        className="space-y-1.5 rounded border border-[#3f4147] border-l-4 bg-[#313338] px-3 py-2 transition-colors hover:bg-[#383a40]"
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
                  className="w-28 rounded border border-[#5865f2] bg-[#1e1f22] px-1.5 py-0.5 text-xs font-bold text-[#f2f3f5] outline-none"
                />
                <button
                  type="submit"
                  className="rounded bg-[#5865f2] p-0.5 text-white"
                >
                  <Check size={12} />
                </button>
              </form>
            ) : (
              <div className="flex min-w-0 items-center gap-1.5">
                <span
                  className="truncate text-sm font-semibold"
                  style={{ color: cls.color }}
                >
                  {raider.name}
                </span>
                {!hideClassLabel && (
                  <span className="text-[11px] text-[#949ba4]">({cls.name})</span>
                )}
                {linkedMain && (
                  <span className="rounded bg-[#1e1f22] px-1.5 py-0.5 text-[10px] font-medium text-[#8ea1e1]">
                    Alt of {linkedMain.name}
                  </span>
                )}
                {altCount > 0 && !linkedMain && (
                  <span className="rounded bg-[#1e1f22] px-1.5 py-0.5 text-[10px] font-medium text-[#949ba4]">
                    {altCount} Alt{altCount === 1 ? '' : 's'}
                  </span>
                )}
                {flexingNow && (
                  <span
                    className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-amber-300"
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
                    className="rounded p-0.5 text-[#949ba4] hover:bg-[#1e1f22] hover:text-[#f2f3f5]"
                    title="Rename raider"
                  >
                    <Edit3 size={11} />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Right: Main Spec + Onyxia + Delete */}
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
              className="rounded border border-[#3f4147] bg-[#1e1f22] px-2 py-1 text-[11px] font-medium text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none disabled:cursor-default disabled:opacity-80"
              title="Main specialization"
            >
              {cls.specs.map((s) => (
                <option key={s.id} value={s.id}>
                  Main: {s.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={readOnly}
              onClick={() =>
                onUpdateRaider(raider.id, { onyAttuned: !raider.onyAttuned })
              }
              className={`rounded border px-2 py-1 text-[11px] font-semibold transition-colors disabled:cursor-default ${
                raider.onyAttuned
                  ? 'border-[#23a559]/45 bg-[#23a559]/12 text-[#6ee7a0]'
                  : 'border-[#3f4147] bg-[#1e1f22] text-[#949ba4] hover:text-[#f2f3f5]'
              }`}
              title="Drakefire Amulet (Onyxia's Lair attunement)"
            >
              {raider.onyAttuned ? 'Ony ✓' : 'No Ony'}
            </button>

            {!readOnly && (
              <button
                type="button"
                onClick={() => onDeleteRaider(raider.id)}
                className="rounded p-1 text-[#949ba4] hover:bg-[#1e1f22] hover:text-[#f23f42]"
                title="Delete raider"
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>
        </div>

        {/* Flex Spec & Size Triggers Row */}
        {(!readOnly || raider.flexSpecId) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#3f4147]/70 pt-1.5 text-[11px]">
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#949ba4]">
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
                className="rounded border border-[#3f4147] bg-[#1e1f22] px-1.5 py-0.5 text-[11px] text-[#dbdee1] focus:border-[#5865f2] focus:outline-none disabled:cursor-default disabled:opacity-80"
                title="Optional flex spec played in selected raid sizes"
              >
                <option value="">No Flex</option>
                {flexOptions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({ROLE_META[s.role].short})
                  </option>
                ))}
              </select>
            </div>

            {raider.flexSpecId && (
              <div className="flex items-center gap-1">
                <span className="text-[10px] text-[#949ba4]">Play in:</span>
                {RAID_SIZES.map((sz) => {
                  const active = raider.flexInSizes?.includes(sz) ?? false;
                  return (
                    <button
                      key={sz}
                      type="button"
                      disabled={readOnly}
                      onClick={() => toggleRaiderFlexSize(raider, sz)}
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-bold transition-colors disabled:cursor-default ${
                        active
                          ? 'border-[#5865f2] bg-[#5865f2]/20 text-[#c9cdfb]'
                          : 'border-[#3f4147] bg-[#1e1f22] text-[#949ba4] hover:text-[#f2f3f5]'
                      }`}
                      title={`Automatically use flex spec in ${sz}-Man raids`}
                    >
                      {sz}m
                    </button>
                  );
                })}
              </div>
            )}

            {!readOnly && (
              <select
                value={raider.mainId ?? ''}
                onChange={(e) =>
                  onUpdateRaider(raider.id, {
                    mainId: e.target.value || undefined,
                  })
                }
                className="ml-auto rounded border border-[#3f4147] bg-[#1e1f22] px-1.5 py-0.5 text-[10px] text-[#b5bac1] focus:border-[#5865f2] focus:outline-none"
                title="Link this character as an alt of a Main raider"
              >
                <option value="">Main Char</option>
                {raiders
                  .filter((m) => m.id !== raider.id && !m.mainId)
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      Alt of: {m.name}
                    </option>
                  ))}
              </select>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-[1720px] space-y-4 px-4 py-4 sm:px-6">
      {/* Top Overview Cards: Role Distribution & Class Counts */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.15fr_1.85fr]">
        {/* Role & Readiness Summary */}
        <div className="rounded-lg border border-[#3f4147] bg-[#2b2d31] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3f4147] pb-2">
            <div className="flex items-center gap-2">
              <Users size={15} className="text-[#5865f2]" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#b5bac1]">
                Role Breakdown ({raidSize}-Man)
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {flexingCount > 0 && (
                <span className="rounded bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-300">
                  {flexingCount} Flexing
                </span>
              )}
              <span className="rounded bg-[#1e1f22] px-2 py-0.5 font-semibold text-[#23a559] tabular-nums">
                {onyAttunedCount}/{raiders.length} Ony Attuned
              </span>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(['tank', 'healer', 'melee', 'ranged'] as RaidRole[]).map((role) => {
              const count = roleCounts[role];
              const pct =
                raiders.length > 0 ? Math.round((count / raiders.length) * 100) : 0;
              return (
                <div
                  key={role}
                  className="rounded-md border border-[#3f4147] bg-[#1e1f22] p-2.5"
                >
                  <div className="flex items-center justify-between">
                    <RoleIcon role={role} size={14} showLabel />
                    <span className="text-[11px] text-[#949ba4] tabular-nums">{pct}%</span>
                  </div>
                  <div className="mt-1 text-xl font-bold text-[#f2f3f5] tabular-nums">
                    {count}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Class Census Strip */}
        <div className="rounded-lg border border-[#3f4147] bg-[#2b2d31] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3f4147] pb-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#b5bac1]">
              Class Distribution ({raiders.length} Raiders)
            </h2>
            <button
              type="button"
              onClick={onSwitchToDraft}
              className="text-xs font-semibold text-[#8ea1e1] hover:text-white"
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
                    borderLeftColor: members.length > 0 ? cls.color : '#3f4147',
                  }}
                  className="flex flex-col justify-between rounded-md border border-[#3f4147] border-l-4 bg-[#1e1f22] px-2.5 py-2"
                >
                  <span
                    className="truncate text-[11px] font-semibold"
                    style={{ color: members.length > 0 ? cls.color : '#7c828d' }}
                  >
                    {cls.name}
                  </span>
                  <div className="mt-1 flex items-baseline justify-between tabular-nums">
                    <span className="text-lg font-bold text-[#f2f3f5]">
                      {members.length}
                    </span>
                    {members.length > 0 && (
                      <span className="text-[10px] text-[#949ba4]">
                        {members.filter((m) => m.onyAttuned).length} ony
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
      <div className="rounded-lg border border-[#3f4147] bg-[#2b2d31] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Quick Add Inline */}
          {readOnly ? (
            <div className="text-xs font-medium text-[#949ba4]">
              Read-only guild roster — unlock Officer Mode in the header to add or edit characters.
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
                className="w-44 rounded border border-[#3f4147] bg-[#1e1f22] px-3 py-1.5 text-xs text-[#f2f3f5] placeholder:text-[#7c828d] focus:border-[#5865f2] focus:outline-none"
              />
              <select
                value={newClassId}
                onChange={(e) => handleClassChange(e.target.value as WowClassId)}
                style={{ color: WOW_CLASSES[newClassId].color }}
                className="rounded border border-[#3f4147] bg-[#1e1f22] px-2.5 py-1.5 text-xs font-semibold focus:border-[#5865f2] focus:outline-none"
              >
                {CLASS_LIST.map((cls) => (
                  <option
                    key={cls.id}
                    value={cls.id}
                    style={{ color: cls.color, background: '#1e1f22' }}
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
                className="rounded border border-[#3f4147] bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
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
                className="rounded border border-[#3f4147] bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#dbdee1] focus:border-[#5865f2] focus:outline-none"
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
                <div className="flex items-center gap-1 rounded border border-[#3f4147] bg-[#1e1f22] px-2 py-1">
                  <span className="text-[10px] text-[#949ba4]">in:</span>
                  {RAID_SIZES.map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => toggleNewFlexSize(sz)}
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        newFlexSizes.includes(sz)
                          ? 'bg-[#5865f2]/25 text-[#c9cdfb]'
                          : 'text-[#949ba4] hover:text-[#f2f3f5]'
                      }`}
                    >
                      {sz}m
                    </button>
                  ))}
                </div>
              )}
              <label className="flex cursor-pointer items-center gap-1.5 rounded border border-[#3f4147] bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#dbdee1]">
                <input
                  type="checkbox"
                  checked={newOnyAttuned}
                  onChange={(e) => setNewOnyAttuned(e.target.checked)}
                  className="rounded border-[#3f4147] bg-[#1e1f22]"
                />
                <span>Ony ✓</span>
              </label>
              <button
                type="submit"
                disabled={!newName.trim()}
                className="inline-flex items-center gap-1.5 rounded bg-[#5865f2] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4752c4] disabled:opacity-40"
              >
                <UserPlus size={13} />
                Add Raider
              </button>

              <button
                type="button"
                onClick={() => setShowBulk((v) => !v)}
                className="inline-flex items-center gap-1 rounded border border-[#3f4147] bg-[#313338] px-2.5 py-1.5 text-xs font-medium text-[#dbdee1] hover:bg-[#383a40]"
              >
                <Upload size={12} />
                Bulk Paste
              </button>

              <button
                type="button"
                onClick={onLoadSampleRoster}
                className="inline-flex items-center gap-1 rounded border border-[#3f4147] bg-[#313338] px-2.5 py-1.5 text-xs font-medium text-[#b5bac1] hover:bg-[#383a40] hover:text-[#f2f3f5]"
              >
                <Users size={12} />
                Sample 20
              </button>
            </form>
          )}

          {/* Search, Onyxia Filter & View Mode */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                size={13}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#949ba4]"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search roster..."
                className="w-44 rounded border border-[#3f4147] bg-[#1e1f22] py-1.5 pl-8 pr-2.5 text-xs text-[#f2f3f5] placeholder:text-[#7c828d] focus:border-[#5865f2] focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => setOnyOnlyFilter((v) => !v)}
              className={`rounded border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                onyOnlyFilter
                  ? 'border-[#5865f2] bg-[#5865f2] text-white'
                  : 'border-[#3f4147] bg-[#1e1f22] text-[#b5bac1] hover:text-[#f2f3f5]'
              }`}
              title="Filter to Onyxia attuned raiders"
            >
              Ony ✓
            </button>

            <div className="flex rounded border border-[#3f4147] bg-[#1e1f22] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setGroupMode('class')}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium transition-colors ${
                  groupMode === 'class'
                    ? 'bg-[#5865f2] font-semibold text-white'
                    : 'text-[#b5bac1] hover:text-[#f2f3f5]'
                }`}
              >
                <LayoutGrid size={12} />
                By Class
              </button>
              <button
                type="button"
                onClick={() => setGroupMode('role')}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium transition-colors ${
                  groupMode === 'role'
                    ? 'bg-[#5865f2] font-semibold text-white'
                    : 'text-[#b5bac1] hover:text-[#f2f3f5]'
                }`}
              >
                <Users size={12} />
                By Role
              </button>
              <button
                type="button"
                onClick={() => setGroupMode('table')}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium transition-colors ${
                  groupMode === 'table'
                    ? 'bg-[#5865f2] font-semibold text-white'
                    : 'text-[#b5bac1] hover:text-[#f2f3f5]'
                }`}
              >
                <List size={12} />
                Table
              </button>
            </div>
          </div>
        </div>

        {showBulk && !readOnly && (
          <div className="mt-3 space-y-2 rounded border border-[#3f4147] bg-[#1e1f22] p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[#dbdee1]">
                Paste one raider per line (<code className="text-[#8ea1e1]">Name, Class, Spec, Ony</code>):
              </span>
              <button
                type="button"
                onClick={() => setShowBulk(false)}
                className="text-[#949ba4] hover:text-[#f2f3f5]"
              >
                <X size={14} />
              </button>
            </div>
            <textarea
              rows={4}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={'Thorgar, Warrior, Protection, Ony\nMirabel, Priest, Holy\nAshwind - Enhancement Shaman'}
              className="w-full rounded border border-[#3f4147] bg-[#2b2d31] p-2 font-mono text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
            />
            {bulkErrors.length > 0 && (
              <div className="rounded border border-[#f23f42]/45 bg-[#f23f42]/10 p-2 text-xs text-[#fda4af]">
                {bulkErrors.map((err, i) => (
                  <div key={i}>{err}</div>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={handleBulkSubmit}
              className="rounded bg-[#5865f2] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4752c4]"
            >
              Import Raiders
            </button>
          </div>
        )}
      </div>

      {/* Main Guild Visualization */}
      {raiders.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#3f4147] bg-[#2b2d31] py-16 text-center">
          <Users size={32} className="text-[#7c828d]" />
          <p className="mt-3 text-sm font-semibold text-[#f2f3f5]">
            No raiders in your guild roster yet.
          </p>
          <p className="mt-1 text-xs text-[#949ba4]">
            Add raiders above, bulk-paste a list, or load the 20-player sample roster.
          </p>
          {!readOnly && (
            <button
              type="button"
              onClick={onLoadSampleRoster}
              className="mt-4 inline-flex items-center gap-1.5 rounded bg-[#5865f2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4752c4]"
            >
              <Users size={14} />
              Load Sample 20 Roster
            </button>
          )}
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
                className="flex flex-col rounded-lg border border-[#3f4147] bg-[#2b2d31] p-3.5"
              >
                <div className="mb-2.5 flex items-center justify-between border-b border-[#3f4147] pb-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-sm"
                      style={{ backgroundColor: cls.color }}
                    />
                    <h3
                      className="text-sm font-bold tracking-tight"
                      style={{ color: cls.color }}
                    >
                      {cls.name}
                    </h3>
                  </div>
                  <span className="rounded bg-[#1e1f22] px-2 py-0.5 text-xs font-bold text-[#dbdee1] tabular-nums">
                    {members.length}
                  </span>
                </div>

                {members.length === 0 ? (
                  <div className="flex flex-1 items-center justify-center rounded border border-dashed border-[#3f4147] bg-[#1e1f22] py-6 text-xs text-[#7c828d]">
                    No {cls.name}s matching filter
                  </div>
                ) : (
                  <div className="space-y-1.5">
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
                className="flex flex-col rounded-lg border border-[#3f4147] bg-[#2b2d31] p-3.5"
              >
                <div className="mb-2.5 flex items-center justify-between border-b border-[#3f4147] pb-2">
                  <RoleIcon role={role} size={15} showLabel />
                  <span className="rounded bg-[#1e1f22] px-2 py-0.5 text-xs font-bold text-[#dbdee1] tabular-nums">
                    {members.length}
                  </span>
                </div>

                {members.length === 0 ? (
                  <div className="flex flex-1 items-center justify-center rounded border border-dashed border-[#3f4147] bg-[#1e1f22] py-8 text-xs text-[#7c828d]">
                    No {meta.label}s matching filter
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {members.map((m) => renderRaiderRow(m))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[#3f4147] bg-[#2b2d31]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#3f4147] bg-[#1e1f22] text-[11px] uppercase tracking-wider text-[#949ba4]">
              <tr>
                <th className="px-4 py-2.5">Player</th>
                <th className="px-4 py-2.5">Class</th>
                <th className="px-4 py-2.5">Main / Alt</th>
                <th className="px-4 py-2.5">Main Spec</th>
                <th className="px-4 py-2.5">Flex Spec &amp; Sizes</th>
                <th className="px-4 py-2.5">Role ({raidSize}m)</th>
                <th className="px-4 py-2.5">Onyxia</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#3f4147]/60">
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

                  return (
                    <tr key={raider.id} className="hover:bg-[#313338]">
                      <td
                        className="border-l-4 px-4 py-2 font-semibold"
                        style={{ color: cls.color, borderLeftColor: cls.color }}
                      >
                        <div className="flex items-center gap-1.5">
                          <span>{raider.name}</span>
                          {flexingNow && (
                            <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                              FLEX
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2 text-[#b5bac1]">{cls.name}</td>
                      <td className="px-4 py-2">
                        <select
                          disabled={readOnly}
                          value={raider.mainId ?? ''}
                          onChange={(e) =>
                            onUpdateRaider(raider.id, {
                              mainId: e.target.value || undefined,
                            })
                          }
                          className="rounded border border-[#3f4147] bg-[#1e1f22] px-2 py-1 text-xs text-[#dbdee1] disabled:cursor-default disabled:opacity-80"
                        >
                          <option value="">Main</option>
                          {raiders
                            .filter((m) => m.id !== raider.id && !m.mainId)
                            .sort((a, b) => a.name.localeCompare(b.name))
                            .map((m) => (
                              <option key={m.id} value={m.id}>
                                Alt of {m.name}
                              </option>
                            ))}
                        </select>
                      </td>
                      <td className="px-4 py-2">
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
                          className="rounded border border-[#3f4147] bg-[#1e1f22] px-2 py-1 text-xs text-[#f2f3f5] disabled:cursor-default disabled:opacity-80"
                        >
                          {cls.specs.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-2">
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
                            className="rounded border border-[#3f4147] bg-[#1e1f22] px-2 py-1 text-xs text-[#dbdee1] disabled:cursor-default disabled:opacity-80"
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
                                      ? 'border-[#5865f2] bg-[#5865f2]/20 text-[#c9cdfb]'
                                      : 'border-[#3f4147] bg-[#1e1f22] text-[#949ba4] hover:text-[#f2f3f5]'
                                  }`}
                                >
                                  {sz}m
                                </button>
                              );
                            })}
                        </div>
                      </td>
                      <td className="px-4 py-2">
                        <RoleIcon role={role} size={13} showLabel />
                      </td>
                      <td className="px-4 py-2">
                        <button
                          type="button"
                          disabled={readOnly}
                          onClick={() =>
                            onUpdateRaider(raider.id, { onyAttuned: !raider.onyAttuned })
                          }
                          className={`rounded border px-2 py-1 text-xs font-semibold disabled:cursor-default ${
                            raider.onyAttuned
                              ? 'border-[#23a559]/45 bg-[#23a559]/12 text-[#6ee7a0]'
                              : 'border-[#3f4147] bg-[#1e1f22] text-[#949ba4]'
                          }`}
                        >
                          {raider.onyAttuned ? 'Ony ✓' : 'No Ony'}
                        </button>
                      </td>
                      <td className="px-4 py-2 text-right">
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() => onDeleteRaider(raider.id)}
                            className="rounded p-1 text-[#949ba4] hover:bg-[#1e1f22] hover:text-[#f23f42]"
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
