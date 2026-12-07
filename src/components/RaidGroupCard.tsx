import {
  AlertTriangle,
  Check,
  Copy,
  Edit3,
  GripVertical,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import {
  ATTENDANCE_META,
  getEffectiveSpecDef,
  getRaiderRole,
  getRaiderStatus,
  getSpecDef,
  isFlexActive,
  RAID_SIZE_META,
  WOW_CLASSES,
} from '../data/wowForever';
import type {
  AttendanceStatus,
  DragPayload,
  Raider,
  RaidGroup,
  RaidSize,
} from '../types';
import { evaluateRaidGroup, formatRaidDiscordMarkdown } from '../utils/raidHelpers';
import { BuffCoveragePanel } from './BuffCoveragePanel';
import { RoleIcon } from './RoleIcon';

interface RaidGroupCardProps {
  raid: RaidGroup;
  raidSize: RaidSize;
  raiderMap: Map<string, Raider>;
  attendance?: Record<string, AttendanceStatus>;
  nightTitle?: string;
  isActiveTarget: boolean;
  selectedPoolRaiderId: string | null;
  compactBuffs?: boolean;
  readOnly?: boolean;
  onSelectTarget: () => void;
  onRename: (name: string) => void;
  onClearRaid: () => void;
  onDropOnSlot: (targetRaidId: string, targetSlotIndex: number, payload: DragPayload) => void;
  onClickEmptySlot: (targetRaidId: string, targetSlotIndex: number) => void;
  onRemoveFromSlot: (raidId: string, slotIndex: number) => void;
  onToggleFlexForSize: (raiderId: string) => void;
  onDragStartSlot: (raidId: string, slotIndex: number, raiderId: string) => void;
  onDragEnd: () => void;
}

export function RaidGroupCard({
  raid,
  raidSize,
  raiderMap,
  attendance,
  nightTitle,
  isActiveTarget,
  selectedPoolRaiderId,
  compactBuffs = false,
  readOnly = false,
  onSelectTarget,
  onRename,
  onClearRaid,
  onDropOnSlot,
  onClickEmptySlot,
  onRemoveFromSlot,
  onToggleFlexForSize,
  onDragStartSlot,
  onDragEnd,
}: RaidGroupCardProps) {
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(raid.name);
  const [dragOverSlot, setDragOverSlot] = useState<number | null>(null);
  const [copiedDiscord, setCopiedDiscord] = useState(false);

  const metrics = evaluateRaidGroup(raid, raiderMap, raidSize);
  const sizeMeta = RAID_SIZE_META[raidSize];
  const partyCount = Math.ceil(raid.slots.length / 5);

  const unattunedMembers =
    raidSize === 40
      ? raid.slots
          .map((id) => (id ? raiderMap.get(id) : undefined))
          .filter((r): r is Raider => Boolean(r))
          .filter((r) => !r.onyAttuned)
      : [];

  const handleCopyDiscord = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const md = formatRaidDiscordMarkdown(
      raid,
      raiderMap,
      raidSize,
      attendance,
      nightTitle,
    );
    try {
      await navigator.clipboard.writeText(md);
      setCopiedDiscord(true);
      setTimeout(() => setCopiedDiscord(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const commitRename = () => {
    const trimmed = draftName.trim();
    if (trimmed) onRename(trimmed);
    else setDraftName(raid.name);
    setEditingName(false);
  };

  return (
    <section
      onClick={onSelectTarget}
      className={`rounded-2xl border bg-[#121722] p-4 shadow-xl transition-all ${
        isActiveTarget
          ? 'border-amber-500/50 ring-1 ring-amber-500/20'
          : 'border-slate-800 hover:border-slate-700'
      }`}
    >
      {/* Raid Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
        <div className="flex items-center gap-2.5">
          {editingName ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                commitRename();
              }}
              className="flex items-center gap-1.5"
              onClick={(e) => e.stopPropagation()}
            >
              <input
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onBlur={commitRename}
                autoFocus
                className="rounded-md border border-amber-500/60 bg-slate-900 px-2 py-1 text-sm font-bold text-slate-100 outline-none"
              />
              <button
                type="submit"
                className="rounded bg-amber-500/20 p-1 text-amber-300 hover:bg-amber-500/30"
                title="Save name"
              >
                <Check size={14} />
              </button>
            </form>
          ) : (
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold tracking-tight text-slate-100">
                {raid.name}
              </h3>
              {!readOnly && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setDraftName(raid.name);
                    setEditingName(true);
                  }}
                  className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-slate-200"
                  title="Rename raid group"
                >
                  <Edit3 size={13} />
                </button>
              )}
              {!readOnly && isActiveTarget && (
                <span className="rounded-full border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                  Active Target
                </span>
              )}
            </div>
          )}
        </div>

        {/* Role & Slot Counters */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-1 text-xs">
            <span className="flex items-center gap-1" title={`Recommended Tanks: ${sizeMeta.recommendedRoles.tank}`}>
              <RoleIcon role="tank" size={13} />
              <strong className="text-sky-300">{metrics.roles.tank}</strong>
              <span className="text-slate-500">/{sizeMeta.recommendedRoles.tank}</span>
            </span>
            <span className="text-slate-700">|</span>
            <span className="flex items-center gap-1" title={`Recommended Healers: ${sizeMeta.recommendedRoles.healer}`}>
              <RoleIcon role="healer" size={13} />
              <strong className="text-emerald-300">{metrics.roles.healer}</strong>
              <span className="text-slate-500">/{sizeMeta.recommendedRoles.healer}</span>
            </span>
            <span className="text-slate-700">|</span>
            <span className="flex items-center gap-1" title="Melee DPS">
              <RoleIcon role="melee" size={13} />
              <strong className="text-amber-300">{metrics.roles.melee}</strong>
            </span>
            <span className="flex items-center gap-1" title="Ranged DPS">
              <RoleIcon role="ranged" size={13} />
              <strong className="text-violet-300">{metrics.roles.ranged}</strong>
            </span>
            <span className="text-slate-600 text-[11px]">
              (DPS {metrics.roles.melee + metrics.roles.ranged}/{sizeMeta.recommendedRoles.dps})
            </span>
          </div>

          <span
            className={`rounded-lg border px-2.5 py-1 text-xs font-bold ${
              metrics.filledCount === metrics.capacity
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-slate-700 bg-slate-800/80 text-slate-200'
            }`}
          >
            {metrics.filledCount} / {metrics.capacity}
          </span>

          {unattunedMembers.length > 0 && (
            <span
              className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2 py-1 text-[11px] font-semibold text-rose-200"
              title={`Missing Drakefire Amulet: ${unattunedMembers.map((m) => m.name).join(', ')}`}
            >
              <AlertTriangle size={12} />
              {unattunedMembers.length} No Ony
            </span>
          )}

          <button
            type="button"
            onClick={handleCopyDiscord}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition ${
              copiedDiscord
                ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200'
                : 'border-slate-700/80 bg-slate-800/60 text-slate-300 hover:border-indigo-400/50 hover:bg-indigo-500/15 hover:text-indigo-200'
            }`}
            title="Copy this raid split as Discord Markdown"
          >
            {copiedDiscord ? <Check size={12} /> : <Copy size={12} />}
            {copiedDiscord ? 'Copied' : 'Discord'}
          </button>

          {!readOnly && metrics.filledCount > 0 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onClearRaid();
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-800/60 px-2 py-1 text-xs text-slate-300 hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300"
              title="Clear all raiders from this raid"
            >
              <Trash2 size={12} />
              Clear
            </button>
          )}
        </div>
      </div>

      {/* 5-Man Party Columns */}
      <div
        className={`mt-3.5 grid gap-2.5 ${
          partyCount <= 2
            ? 'grid-cols-1 md:grid-cols-2'
            : partyCount <= 4
              ? 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4'
              : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
        }`}
      >
        {Array.from({ length: partyCount }, (_, partyIdx) => {
          const pInfo = metrics.partyBuffs[partyIdx];
          return (
            <div
              key={partyIdx}
              className="rounded-xl border border-slate-800/90 bg-[#0d111a] p-2.5"
            >
              {/* Party Header + Party-Only Buffs */}
              <div className="mb-2 flex items-center justify-between gap-1 border-b border-slate-800/70 pb-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Party {partyIdx + 1}
                </span>
                <div className="flex items-center gap-1">
                  {pInfo.hasPaladinAura && (
                    <span
                      title="Party-only Paladin Aura covered"
                      className="rounded bg-pink-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-pink-300"
                    >
                      Aura
                    </span>
                  )}
                  {pInfo.hasBloodPact && (
                    <span
                      title="Party-only Warlock Blood Pact covered"
                      className="rounded bg-violet-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-violet-300"
                    >
                      Imp
                    </span>
                  )}
                  {pInfo.hasManaOrTremor && (
                    <span
                      title="Party-only Shaman Mana Spring / Tremor covered"
                      className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-sky-300"
                    >
                      Totem
                    </span>
                  )}
                  {pInfo.hasShadowBattery && (
                    <span
                      title="Shadow Priest mana/healing support in party"
                      className="rounded bg-slate-200/15 px-1.5 py-0.5 text-[9px] font-semibold text-slate-200"
                    >
                      VE
                    </span>
                  )}
                </div>
              </div>

              {/* 5 Slots */}
              <div className="space-y-1.5">
                {Array.from({ length: 5 }, (_, memberOffset) => {
                  const slotIdx = partyIdx * 5 + memberOffset;
                  if (slotIdx >= raid.slots.length) return null;

                  const raiderId = raid.slots[slotIdx];
                  const raider = raiderId ? raiderMap.get(raiderId) : undefined;
                  const isOver = dragOverSlot === slotIdx;

                  if (!raider) {
                    return (
                      <div
                        key={slotIdx}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          if (dragOverSlot !== slotIdx) setDragOverSlot(slotIdx);
                        }}
                        onDragLeave={() => {
                          if (dragOverSlot === slotIdx) setDragOverSlot(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          setDragOverSlot(null);
                          const raw = e.dataTransfer.getData('application/json');
                          if (!raw) return;
                          try {
                            const payload = JSON.parse(raw) as DragPayload;
                            onDropOnSlot(raid.id, slotIdx, payload);
                          } catch {
                            // Ignore malformed drag data
                          }
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onClickEmptySlot(raid.id, slotIdx);
                        }}
                        className={`flex h-9 items-center justify-between rounded-lg border border-dashed px-2.5 text-xs transition-all ${
                          isOver
                            ? 'border-amber-400 bg-amber-500/15 text-amber-200 scale-[1.01]'
                            : selectedPoolRaiderId
                              ? 'cursor-pointer border-amber-500/40 bg-amber-500/5 text-amber-300/80 hover:border-amber-400 hover:bg-amber-500/10'
                              : 'border-slate-800 bg-slate-900/35 text-slate-600'
                        }`}
                      >
                        <span>
                          {isOver
                            ? 'Drop raider here'
                            : selectedPoolRaiderId
                              ? 'Click to place selected'
                              : `Slot ${slotIdx + 1}`}
                        </span>
                      </div>
                    );
                  }

                  const cls = WOW_CLASSES[raider.classId];
                  const spec = getEffectiveSpecDef(raider, raidSize);
                  const mainSpec = getSpecDef(raider.classId, raider.specId);
                  const role = getRaiderRole(raider, raidSize);
                  const status = getRaiderStatus(raider, attendance);
                  const missingOnyIn40 = raidSize === 40 && !raider.onyAttuned;
                  const flexingNow = isFlexActive(raider, raidSize);
                  const hasFlexSpec = Boolean(
                    raider.flexSpecId && raider.flexSpecId !== raider.specId,
                  );

                  return (
                    <div
                      key={slotIdx}
                      draggable={!readOnly}
                      onDragStart={(e) => {
                        if (readOnly) return;
                        const payload: DragPayload = {
                          type: 'slot',
                          raiderId: raider.id,
                          sourceRaidId: raid.id,
                          sourceSlotIndex: slotIdx,
                        };
                        e.dataTransfer.setData('application/json', JSON.stringify(payload));
                        e.dataTransfer.effectAllowed = 'move';
                        onDragStartSlot(raid.id, slotIdx, raider.id);
                      }}
                      onDragEnd={() => {
                        setDragOverSlot(null);
                        onDragEnd();
                      }}
                      onDragOver={(e) => {
                        if (readOnly) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        if (dragOverSlot !== slotIdx) setDragOverSlot(slotIdx);
                      }}
                      onDragLeave={() => {
                        if (dragOverSlot === slotIdx) setDragOverSlot(null);
                      }}
                      onDrop={(e) => {
                        if (readOnly) return;
                        e.preventDefault();
                        setDragOverSlot(null);
                        const raw = e.dataTransfer.getData('application/json');
                        if (!raw) return;
                        try {
                          const payload = JSON.parse(raw) as DragPayload;
                          onDropOnSlot(raid.id, slotIdx, payload);
                        } catch {
                          // Ignore malformed drag data
                        }
                      }}
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        backgroundColor: isOver ? 'rgba(245, 158, 11, 0.2)' : cls.bgTint,
                        borderColor: isOver
                          ? '#fbbf24'
                          : flexingNow
                            ? 'rgba(245, 158, 11, 0.65)'
                            : cls.borderTint,
                      }}
                      className={`group flex h-9 items-center justify-between gap-1.5 rounded-lg border px-2 transition-all ${
                        readOnly
                          ? 'cursor-default'
                          : 'cursor-grab active:cursor-grabbing hover:brightness-110'
                      }`}
                      title={
                        flexingNow
                          ? `${raider.name} — Flexing ${spec.name} (Main: ${mainSpec.name})`
                          : hasFlexSpec
                            ? `${raider.name} — ${spec.name} (Flex: ${getSpecDef(raider.classId, raider.flexSpecId!).name})`
                            : `${raider.name} — ${spec.name} ${cls.name}`
                      }
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        {!readOnly && (
                          <GripVertical
                            size={12}
                            className="shrink-0 text-slate-400/60 group-hover:text-slate-200"
                          />
                        )}
                        <RoleIcon role={role} size={13} />
                        <span
                          className="truncate text-xs font-bold"
                          style={{ color: cls.color }}
                        >
                          {raider.name}
                        </span>
                        {status !== 'confirmed' && (
                          <span
                            className={`rounded border px-1 py-0.5 text-[8px] font-bold ${ATTENDANCE_META[status].badgeClass}`}
                            title={`Status: ${ATTENDANCE_META[status].label}`}
                          >
                            {ATTENDANCE_META[status].short}
                          </span>
                        )}
                        {missingOnyIn40 && (
                          <span
                            className="rounded border border-rose-500/40 bg-rose-500/15 px-1 py-0.5 text-[8px] font-bold text-rose-300"
                            title="Missing Drakefire Amulet (Onyxia attunement)"
                          >
                            No Ony
                          </span>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        {hasFlexSpec && !readOnly ? (
                          <button
                            type="button"
                            onClick={() => onToggleFlexForSize(raider.id)}
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold transition ${
                              flexingNow
                                ? 'border border-amber-400/50 bg-amber-500/25 text-amber-200 hover:bg-amber-500/35'
                                : 'bg-slate-950/60 text-slate-300 hover:bg-slate-900 hover:text-amber-200'
                            }`}
                            title={`Click to toggle between Main (${mainSpec.name}) and Flex (${getSpecDef(raider.classId, raider.flexSpecId!).name}) for ${raidSize}-Man`}
                          >
                            {spec.shortLabel}
                            {flexingNow ? ' · FLEX' : ''}
                          </button>
                        ) : (
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                              flexingNow
                                ? 'border border-amber-400/40 bg-amber-500/20 text-amber-200'
                                : 'bg-slate-950/60 text-slate-300'
                            }`}
                          >
                            {spec.shortLabel}
                            {flexingNow ? ' · FLEX' : ''}
                          </span>
                        )}
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() => onRemoveFromSlot(raid.id, slotIdx)}
                            className="rounded p-0.5 text-slate-400 opacity-60 transition hover:bg-slate-950/70 hover:text-rose-300 group-hover:opacity-100"
                            title="Return to pool"
                          >
                            <X size={12} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Live Per-Raid Class & Spec Buff Coverage */}
      <BuffCoveragePanel metrics={metrics} compact={compactBuffs} />
    </section>
  );
}
