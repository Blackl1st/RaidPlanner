import { Armchair, GripVertical, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import {
  getEffectiveSpecDef,
  getRaiderRole,
  getSpecDef,
  isFlexActive,
  WOW_CLASSES,
} from '../data/wowForever';
import type { DragPayload, Raider, RaidSize } from '../types';
import type { RaiderBenchStats } from '../utils/raidHelpers';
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

interface BenchPanelProps {
  benchIds: string[];
  raidSize: RaidSize;
  raiderMap: Map<string, Raider>;
  benchStats?: Map<string, RaiderBenchStats>;
  parseAvgByRaiderId?: Map<string, number>;
  showParses?: boolean;
  selectedPoolRaiderId: string | null;
  readOnly?: boolean;
  onDropOnBench: (payload: DragPayload) => void;
  onClickBench: () => void;
  onRemoveFromBench: (raiderId: string) => void;
  onClearBench: () => void;
  onDragStartBench: (raiderId: string) => void;
  onDragEnd: () => void;
}

export function BenchPanel({
  benchIds,
  raidSize,
  raiderMap,
  benchStats,
  parseAvgByRaiderId,
  showParses = false,
  selectedPoolRaiderId,
  readOnly = false,
  onDropOnBench,
  onClickBench,
  onRemoveFromBench,
  onClearBench,
  onDragStartBench,
  onDragEnd,
}: BenchPanelProps) {
  const [isDragOver, setIsDragOver] = useState(false);

  const benchedRaiders = benchIds
    .map((id) => raiderMap.get(id))
    .filter((r): r is Raider => Boolean(r));

  const canClickPlace = !readOnly && Boolean(selectedPoolRaiderId);

  return (
    <section
      onDragOver={(e) => {
        if (readOnly) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (!isDragOver) setIsDragOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsDragOver(false);
        }
      }}
      onDrop={(e) => {
        if (readOnly) return;
        e.preventDefault();
        setIsDragOver(false);
        const raw = e.dataTransfer.getData('application/json');
        if (!raw) return;
        try {
          const payload = JSON.parse(raw) as DragPayload;
          onDropOnBench(payload);
        } catch {
          // Ignore malformed drag data
        }
      }}
      onClick={() => {
        if (canClickPlace) onClickBench();
      }}
      className={`rounded-lg border bg-[#1e1f22] px-3.5 py-2.5 transition-colors ${
        isDragOver
          ? 'border-[#5865f2] bg-[#5865f2]/10'
          : canClickPlace
            ? 'cursor-pointer border-[#5865f2]/70 hover:bg-[#25272d]'
            : 'border-[#2d2f36]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-[#f2f3f5]">
            <Armchair size={14} className="text-[#5865f2]" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#b5bac1]">
              Bench
            </h3>
          </div>
          <span className="rounded bg-[#141517] px-1.5 py-0.5 text-[11px] font-bold text-[#f2f3f5] tabular-nums">
            {benchedRaiders.length}
          </span>
          <span className="text-[11px] text-[#949ba4]">
            Standby for this raid night (skipped by Auto-Balance)
          </span>
        </div>

        {!readOnly && benchedRaiders.length > 0 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClearBench();
            }}
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-[#949ba4] transition-colors hover:bg-[#25272d] hover:text-[#f2f3f5]"
            title="Return all benched players to the undrafted pool"
          >
            <Trash2 size={11} />
            Clear Bench
          </button>
        )}
      </div>

      <div className="mt-2">
        {benchedRaiders.length === 0 ? (
          <div
            className={`flex h-9 items-center justify-center rounded border border-dashed px-3 text-center text-xs transition-colors ${
              isDragOver
                ? 'border-[#5865f2] bg-[#5865f2]/15 text-[#dbdee1]'
                : canClickPlace
                  ? 'border-[#5865f2]/70 bg-[#5865f2]/10 text-[#dbdee1]'
                  : 'border-[#2d2f36] bg-[#141517] text-[#949ba4]'
            }`}
          >
            {isDragOver
              ? 'Drop raider here to move to Bench'
              : canClickPlace
                ? 'Click here to bench selected raider'
                : 'Drag players from the Roster Pool or any Raid Slot here to bench them'}
          </div>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {benchedRaiders.map((raider) => {
              const cls = WOW_CLASSES[raider.classId];
              const spec = getEffectiveSpecDef(raider, raidSize);
              const mainSpec = getSpecDef(raider.classId, raider.specId);
              const role = getRaiderRole(raider, raidSize);
              const flexingNow = isFlexActive(raider, raidSize);
              const bCount = benchStats?.get(raider.id)?.benchCount ?? 0;

              return (
                <div
                  key={raider.id}
                  draggable={!readOnly}
                  onDragStart={(e) => {
                    if (readOnly) return;
                    e.stopPropagation();
                    const payload: DragPayload = {
                      type: 'bench',
                      raiderId: raider.id,
                    };
                    e.dataTransfer.setData('application/json', JSON.stringify(payload));
                    e.dataTransfer.effectAllowed = 'move';
                    onDragStartBench(raider.id);
                  }}
                  onDragEnd={onDragEnd}
                  onClick={(e) => e.stopPropagation()}
                  style={{ borderLeftColor: cls.color }}
                  className={`group inline-flex h-8 items-center gap-1.5 rounded border border-[#2d2f36] border-l-4 bg-[#25272d] px-2 transition-colors ${
                    readOnly
                      ? 'cursor-default'
                      : 'cursor-grab hover:bg-[#2c2e36] active:cursor-grabbing'
                  }`}
                  title={
                    (flexingNow
                      ? `${raider.name} — Flexing ${spec.name} (Main: ${mainSpec.name})`
                      : `${raider.name} — ${spec.name} ${cls.name}`) +
                    (bCount > 0 ? ` · Benched ${bCount}× previously` : '')
                  }
                >
                  {!readOnly && (
                    <GripVertical
                      size={12}
                      className="shrink-0 text-[#6d7480] group-hover:text-[#b5bac1]"
                    />
                  )}
                  <RoleIcon role={role} size={13} />
                  <span
                    className="text-xs font-semibold"
                    style={{ color: cls.color }}
                  >
                    {raider.name}
                  </span>
                  {bCount > 0 && (
                    <span className="rounded bg-[#141517] px-1 py-0.5 text-[9px] font-semibold text-[#8ea1e1] tabular-nums">
                      {bCount}×
                    </span>
                  )}
                  {flexingNow && (
                    <span className="rounded bg-[#141517] px-1 py-0.5 text-[9px] font-bold text-amber-300">
                      FLEX
                    </span>
                  )}
                  <span className="rounded bg-[#141517] px-1.5 py-0.5 text-[10px] font-medium text-[#949ba4]">
                    {spec.shortLabel}
                  </span>
                  {showParses && parseAvgByRaiderId?.has(raider.id) && (
                    <span
                      className="rounded bg-[#141517] px-1.5 py-0.5 text-[10px] font-bold tabular-nums"
                      style={{ color: getParseColor(parseAvgByRaiderId.get(raider.id)!) }}
                      title="WCL Best Perf. Avg (officers only)"
                    >
                      {parseAvgByRaiderId.get(raider.id)!.toFixed(1)}
                    </span>
                  )}
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveFromBench(raider.id);
                      }}
                      className="rounded p-0.5 text-[#949ba4] transition-colors hover:bg-[#141517] hover:text-[#f23f42]"
                      title="Remove from bench"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
