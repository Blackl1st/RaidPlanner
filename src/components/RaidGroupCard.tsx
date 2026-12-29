import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  Edit3,
  ExternalLink,
  GripVertical,
  Lightbulb,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  getEffectiveSpecDef,
  getRaiderRole,
  getSpecDef,
  isFlexActive,
  RAID_SIZE_META,
  WOW_CLASSES,
} from '../data/wowForever';
import type {
  DragPayload,
  PartySwapHint,
  Raider,
  RaidGroup,
  RaidSize,
  SoftResEntry,
} from '../types';
import {
  computePartySwapHints,
  evaluateRaidGroup,
} from '../utils/raidHelpers';
import { BuffCoveragePanel } from './BuffCoveragePanel';
import { RoleIcon } from './RoleIcon';

function getParseColor(pct: number): string {
  if (pct >= 100) return '#e5cc80';
  if (pct >= 99) return '#e268a8';
  if (pct >= 95) return '#ff8000';
  if (pct >= 75) return '#a335ee';
  if (pct >= 50) return '#0070ff';
  if (pct >= 25) return '#1eff00';
  return '#9d9d9d';
}

interface RaidGroupCardProps {
  raid: RaidGroup;
  raidSize: RaidSize;
  raiderMap: Map<string, Raider>;
  altConflicts?: Map<string, Raider[]>;
  playerSrMap?: Map<string, SoftResEntry[]>;
  parseAvgByRaiderId?: Map<string, number>;
  showParses?: boolean;
  softresUrl?: string;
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
  onApplySwapHint?: (raidId: string, hint: PartySwapHint) => void;
  onPostDiscord?: (raid: RaidGroup) => Promise<void>;
  onDragStartSlot: (raidId: string, slotIndex: number, raiderId: string) => void;
  onDragEnd: () => void;
}

export function RaidGroupCard({
  raid,
  raidSize,
  raiderMap,
  altConflicts,
  playerSrMap,
  parseAvgByRaiderId,
  showParses = false,
  softresUrl,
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
  onApplySwapHint,
  onPostDiscord,
  onDragStartSlot,
  onDragEnd,
}: RaidGroupCardProps) {
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(raid.name);
  const [dragOverSlot, setDragOverSlot] = useState<number | null>(null);
  const [postingDiscord, setPostingDiscord] = useState(false);
  const [postedDiscord, setPostedDiscord] = useState(false);

  const metrics = evaluateRaidGroup(raid, raiderMap, raidSize);
  const splitAvgParse = useMemo(() => {
    if (!showParses || !parseAvgByRaiderId || parseAvgByRaiderId.size === 0) return null;
    const vals: number[] = [];
    for (const id of raid.slots) {
      if (!id) continue;
      const v = parseAvgByRaiderId.get(id);
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) vals.push(v);
    }
    if (vals.length === 0) return null;
    return vals.reduce((a, b) => a + b, 0) / vals.length;
  }, [parseAvgByRaiderId, raid.slots, showParses]);
  const swapHints = useMemo(
    () => computePartySwapHints(raid, raiderMap, raidSize),
    [raid, raiderMap, raidSize],
  );
  const sizeMeta = RAID_SIZE_META[raidSize];
  const partyCount = Math.ceil(raid.slots.length / 5);

  const unattunedMembers =
    raidSize === 40
      ? raid.slots
          .map((id) => (id ? raiderMap.get(id) : undefined))
          .filter((r): r is Raider => Boolean(r))
          .filter((r) => !r.onyAttuned)
      : [];

  const handlePostDiscordClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!onPostDiscord || postingDiscord) return;
    setPostingDiscord(true);
    try {
      await onPostDiscord(raid);
      setPostedDiscord(true);
      setTimeout(() => setPostedDiscord(false), 2500);
    } catch {
      // Error surfaced cleanly via cloud sync banner
    } finally {
      setPostingDiscord(false);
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
      className={`rounded-lg border bg-[#1e1f22] p-3.5 transition-colors ${
        isActiveTarget
          ? 'border-[#5865f2]'
          : 'border-[#2d2f36] hover:border-[#4e5058]'
      }`}
    >
      {/* Raid Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#2d2f36] pb-2.5">
        <div className="flex items-center gap-2">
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
                className="rounded border border-[#5865f2] bg-[#141517] px-2 py-1 text-sm font-bold text-[#f2f3f5] outline-none"
              />
              <button
                type="submit"
                className="rounded bg-[#5865f2] p-1 text-white hover:bg-[#4752c4]"
                title="Save name"
              >
                <Check size={14} />
              </button>
            </form>
          ) : (
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold tracking-tight text-[#f2f3f5]">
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
                  className="rounded p-1 text-[#949ba4] hover:bg-[#25272d] hover:text-[#f2f3f5]"
                  title="Rename raid group"
                >
                  <Edit3 size={12} />
                </button>
              )}
              {!readOnly && isActiveTarget && (
                <span className="rounded bg-[#5865f2]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#c9cdfb]">
                  Active
                </span>
              )}
              {showParses && splitAvgParse !== null && (
                <span
                  className="rounded border border-[#2d2f36] bg-[#141517] px-1.5 py-0.5 text-[10px] font-bold tabular-nums"
                  style={{ color: getParseColor(splitAvgParse) }}
                  title="Average WCL Best Perf. Avg across drafted raiders (officers only)"
                >
                  Avg {splitAvgParse.toFixed(1)}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Role & Slot Counters */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-2 rounded border border-[#2d2f36] bg-[#141517] px-2 py-1 text-[11px] tabular-nums">
            <span className="flex items-center gap-1" title={`Recommended Tanks: ${sizeMeta.recommendedRoles.tank}`}>
              <RoleIcon role="tank" size={12} />
              <strong className="text-[#f2f3f5]">{metrics.roles.tank}</strong>
              <span className="text-[#7c828d]">/{sizeMeta.recommendedRoles.tank}</span>
            </span>
            <span className="text-[#2d2f36]">|</span>
            <span className="flex items-center gap-1" title={`Recommended Healers: ${sizeMeta.recommendedRoles.healer}`}>
              <RoleIcon role="healer" size={12} />
              <strong className="text-[#f2f3f5]">{metrics.roles.healer}</strong>
              <span className="text-[#7c828d]">/{sizeMeta.recommendedRoles.healer}</span>
            </span>
            <span className="text-[#2d2f36]">|</span>
            <span className="flex items-center gap-1" title="Melee DPS">
              <RoleIcon role="melee" size={12} />
              <strong className="text-[#f2f3f5]">{metrics.roles.melee}</strong>
            </span>
            <span className="flex items-center gap-1" title="Ranged DPS">
              <RoleIcon role="ranged" size={12} />
              <strong className="text-[#f2f3f5]">{metrics.roles.ranged}</strong>
            </span>
            <span className="hidden sm:inline text-[#949ba4]">
              (DPS {metrics.roles.melee + metrics.roles.ranged}/{sizeMeta.recommendedRoles.dps})
            </span>
          </div>

          <span
            className={`rounded border px-2 py-1 text-xs font-bold tabular-nums ${
              metrics.filledCount === metrics.capacity
                ? 'border-[#23a559]/45 bg-[#23a559]/12 text-[#23a559]'
                : 'border-[#2d2f36] bg-[#141517] text-[#f2f3f5]'
            }`}
          >
            {metrics.filledCount} / {metrics.capacity}
          </span>

          {unattunedMembers.length > 0 && (
            <span
              className="inline-flex items-center gap-1 rounded border border-[#f23f42]/45 bg-[#f23f42]/12 px-2 py-1 text-[11px] font-semibold text-[#fda4af]"
              title={`Missing Drakefire Amulet: ${unattunedMembers.map((m) => m.name).join(', ')}`}
            >
              <AlertTriangle size={12} />
              {unattunedMembers.length} No Ony
            </span>
          )}

          {softresUrl && (
            <a
              href={softresUrl}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1 rounded border border-[#2d2f36] bg-[#141517] px-2 py-1 text-[11px] font-medium text-[#c9cdfb] transition-colors hover:border-[#5865f2] hover:text-white"
              title="Open Softres.it sheet for this raid"
            >
              <ExternalLink size={11} />
              SR
            </a>
          )}

          {!readOnly && onPostDiscord && metrics.filledCount > 0 && (
            <button
              type="button"
              disabled={postingDiscord}
              onClick={handlePostDiscordClick}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                postedDiscord
                  ? 'bg-[#23a559] text-white'
                  : 'bg-[#5865f2] text-white hover:bg-[#4752c4]'
              }`}
              title="Post this raid split as a 3-column rich embed via Discord Webhook"
            >
              {postedDiscord ? <Check size={12} /> : <Send size={12} />}
              {postingDiscord ? 'Posting...' : postedDiscord ? 'Posted!' : 'Post'}
            </button>
          )}

          {!readOnly && metrics.filledCount > 0 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onClearRaid();
              }}
              className="inline-flex items-center gap-1 rounded border border-[#2d2f36] bg-[#25272d] px-2 py-1 text-[11px] font-medium text-[#b5bac1] transition-colors hover:border-[#f23f42]/50 hover:text-[#fda4af]"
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
        className={`mt-3 grid gap-2.5 ${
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
              className="overflow-hidden rounded-md border border-[#2d2f36] bg-[#141517]"
            >
              {/* Party Header + Party-Only Buffs */}
              <div className="flex items-center justify-between gap-1 border-b border-[#2d2f36] bg-[#1a1b1f] px-2.5 py-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#949ba4]">
                  Party {partyIdx + 1}
                </span>
                <div className="flex items-center gap-1">
                  {pInfo.hasPaladinAura && (
                    <span
                      title="Party-only Paladin Aura covered"
                      className="rounded bg-[#141517] px-1.5 py-0.5 text-[10px] font-medium text-[#F58CBA]"
                    >
                      Aura
                    </span>
                  )}
                  {pInfo.hasBloodPact && (
                    <span
                      title="Party-only Warlock Blood Pact covered"
                      className="rounded bg-[#141517] px-1.5 py-0.5 text-[10px] font-medium text-[#9482C9]"
                    >
                      Imp
                    </span>
                  )}
                  {pInfo.hasManaOrTremor && (
                    <span
                      title="Party-only Shaman Mana Spring / Tremor covered"
                      className="rounded bg-[#141517] px-1.5 py-0.5 text-[10px] font-medium text-[#0070DE]"
                    >
                      Totem
                    </span>
                  )}
                  {pInfo.hasShadowBattery && (
                    <span
                      title="Shadow Priest mana/healing support in party"
                      className="rounded bg-[#141517] px-1.5 py-0.5 text-[10px] font-medium text-[#f2f3f5]"
                    >
                      VE
                    </span>
                  )}
                </div>
              </div>

              {/* 5 Slots */}
              <div className="divide-y divide-[#141517]">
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
                        className={`flex h-9 items-center justify-between border-l-4 px-2.5 text-xs transition-colors ${
                          isOver
                            ? 'border-l-[#5865f2] bg-[#5865f2]/15 text-[#dbdee1]'
                            : selectedPoolRaiderId
                              ? 'cursor-pointer border-l-[#5865f2]/60 bg-[#1a1b1f] text-[#b5bac1] hover:bg-[#25272d]'
                              : 'border-l-transparent bg-[#1a1b1f] text-[#7c828d]'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="w-3 text-[11px] tabular-nums text-[#6d7480]">
                            {memberOffset + 1}
                          </span>
                          <span>
                            {isOver
                              ? 'Drop raider here'
                              : selectedPoolRaiderId
                                ? 'Click to assign selected'
                                : 'Empty slot'}
                          </span>
                        </div>
                      </div>
                    );
                  }

                  const cls = WOW_CLASSES[raider.classId];
                  const spec = getEffectiveSpecDef(raider, raidSize);
                  const mainSpec = getSpecDef(raider.classId, raider.specId);
                  const role = getRaiderRole(raider, raidSize);
                  const missingOnyIn40 = raidSize === 40 && !raider.onyAttuned;
                  const missingSr =
                    Boolean(playerSrMap && playerSrMap.size > 0) &&
                    (playerSrMap!.get(raider.name.trim().toLowerCase())?.length ?? 0) === 0;
                  const flexingNow = isFlexActive(raider, raidSize);
                  const hasFlexSpec = Boolean(
                    raider.flexSpecId && raider.flexSpecId !== raider.specId,
                  );
                  const conflicts = altConflicts?.get(raider.id);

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
                        borderLeftColor: isOver ? '#5865f2' : cls.color,
                      }}
                      className={`group flex h-9 items-center justify-between gap-1.5 border-l-4 px-2.5 transition-colors ${
                        isOver
                          ? 'bg-[#5865f2]/20'
                          : 'bg-[#25272d] hover:bg-[#2c2e36]'
                      } ${
                        readOnly
                          ? 'cursor-default'
                          : 'cursor-grab active:cursor-grabbing'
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
                        <span className="w-3 shrink-0 text-[11px] tabular-nums text-[#949ba4]">
                          {memberOffset + 1}
                        </span>
                        {!readOnly && (
                          <GripVertical
                            size={12}
                            className="shrink-0 text-[#6d7480] group-hover:text-[#b5bac1]"
                          />
                        )}
                        <RoleIcon role={role} size={13} />
                        <span
                          className="truncate text-xs font-semibold"
                          style={{ color: cls.color }}
                        >
                          {raider.name}
                        </span>
                        {conflicts && conflicts.length > 0 && (
                          <span
                            className="rounded bg-amber-500/20 px-1 py-0.5 text-[9px] font-bold text-amber-300"
                            title={`Alt conflict: also drafted as ${conflicts.map((c) => c.name).join(', ')}`}
                          >
                            Alt!
                          </span>
                        )}
                        {missingOnyIn40 && (
                          <span
                            className="rounded bg-[#f23f42]/15 px-1 py-0.5 text-[9px] font-bold text-[#fda4af]"
                            title="Missing Drakefire Amulet (Onyxia attunement)"
                          >
                            No Ony
                          </span>
                        )}
                        {missingSr && (
                          <span
                            className="rounded bg-amber-500/15 px-1 py-0.5 text-[9px] font-semibold text-amber-300"
                            title="No Soft-Reserves found on synced Softres.it sheet"
                          >
                            No SR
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
                        {hasFlexSpec && !readOnly ? (
                          <button
                            type="button"
                            onClick={() => onToggleFlexForSize(raider.id)}
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                              flexingNow
                                ? 'bg-amber-500/20 text-amber-300 hover:bg-amber-500/30'
                                : 'bg-[#141517] text-[#949ba4] hover:text-[#f2f3f5]'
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
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-[#141517] text-[#949ba4]'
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
                            className="rounded p-0.5 text-[#949ba4] opacity-55 transition-colors hover:bg-[#141517] hover:text-[#f23f42] group-hover:opacity-100"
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

      {/* Smart Party Synergy / Swap Hints */}
      {swapHints.length > 0 && (
        <div className="mt-3 rounded-md border border-[#5865f2]/40 bg-[#5865f2]/10 px-3 py-2">
          <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#c9cdfb]">
            <Lightbulb size={13} className="text-[#8ea1e1]" />
            <span>Party Synergy Hints</span>
          </div>
          <div className="space-y-1.5">
            {swapHints.map((hint) => {
              const raiderA = raiderMap.get(hint.raiderAId);
              const raiderB = raiderMap.get(hint.raiderBId);
              if (!raiderA || !raiderB) return null;
              return (
                <div
                  key={hint.id}
                  className="flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-1.5 text-[#dbdee1]">
                    <span>Swap</span>
                    <strong style={{ color: WOW_CLASSES[raiderA.classId].color }}>
                      {raiderA.name}
                    </strong>
                    <span className="text-[11px] text-[#949ba4]">
                      (P{hint.partyAIndex + 1})
                    </span>
                    <ArrowLeftRight size={12} className="text-[#8ea1e1]" />
                    <strong style={{ color: WOW_CLASSES[raiderB.classId].color }}>
                      {raiderB.name}
                    </strong>
                    <span className="text-[11px] text-[#949ba4]">
                      (P{hint.partyBIndex + 1})
                    </span>
                    <span className="text-[11px] text-[#949ba4]">
                      — {hint.reason}
                    </span>
                  </div>

                  {!readOnly && onApplySwapHint && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onApplySwapHint(raid.id, hint);
                      }}
                      className="rounded bg-[#5865f2] px-2 py-0.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#4752c4]"
                    >
                      Apply Swap
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Live Per-Raid Class & Spec Buff Coverage */}
      <BuffCoveragePanel metrics={metrics} compact={compactBuffs} />
    </section>
  );
}
