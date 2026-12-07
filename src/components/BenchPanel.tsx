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
import { RoleIcon } from './RoleIcon';

interface BenchPanelProps {
  benchIds: string[];
  raidSize: RaidSize;
  raiderMap: Map<string, Raider>;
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
      className={`rounded-2xl border bg-[#121722] px-4 py-3 shadow-xl transition-all ${
        isDragOver
          ? 'border-sky-400 bg-sky-500/10 ring-1 ring-sky-400/30'
          : canClickPlace
            ? 'cursor-pointer border-sky-500/50 hover:bg-sky-500/5'
            : 'border-slate-800'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-slate-200">
            <Armchair size={15} className="text-sky-400" />
            <h3 className="text-sm font-bold tracking-tight">Bench</h3>
          </div>
          <span className="rounded-md border border-slate-700/80 bg-slate-900 px-1.5 py-0.5 text-[11px] font-bold text-slate-300">
            {benchedRaiders.length}
          </span>
          <span className="text-[11px] text-slate-400">
            Standby players for this raid night (skipped by Auto-Balance)
          </span>
        </div>

        {!readOnly && benchedRaiders.length > 0 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClearBench();
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/80 px-2.5 py-1 text-[11px] font-medium text-slate-400 transition hover:border-rose-500/40 hover:text-rose-300"
            title="Return all benched players to the undrafted pool"
          >
            <Trash2 size={11} />
            Clear Bench
          </button>
        )}
      </div>

      <div className="mt-2.5">
        {benchedRaiders.length === 0 ? (
          <div
            className={`flex h-11 items-center justify-center rounded-xl border border-dashed px-3 text-center text-xs transition-colors ${
              isDragOver
                ? 'border-sky-400 bg-sky-500/15 text-sky-200'
                : canClickPlace
                  ? 'border-sky-400/70 bg-sky-500/10 text-sky-200'
                  : 'border-slate-800 bg-[#0d111a] text-slate-500'
            }`}
          >
            {isDragOver
              ? 'Drop raider here to move to Bench'
              : canClickPlace
                ? 'Click here to bench selected raider'
                : 'Drag players from the Roster Pool or a Raid Slot here to bench them'}
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {benchedRaiders.map((raider) => {
              const cls = WOW_CLASSES[raider.classId];
              const spec = getEffectiveSpecDef(raider, raidSize);
              const mainSpec = getSpecDef(raider.classId, raider.specId);
              const role = getRaiderRole(raider, raidSize);
              const flexingNow = isFlexActive(raider, raidSize);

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
                  style={{
                    backgroundColor: cls.bgTint,
                    borderColor: flexingNow ? 'rgba(245, 158, 11, 0.65)' : cls.borderTint,
                  }}
                  className={`group inline-flex h-8 items-center gap-1.5 rounded-lg border px-2 transition-all ${
                    readOnly
                      ? 'cursor-default'
                      : 'cursor-grab active:cursor-grabbing hover:brightness-110'
                  }`}
                  title={
                    flexingNow
                      ? `${raider.name} — Flexing ${spec.name} (Main: ${mainSpec.name})`
                      : `${raider.name} — ${spec.name} ${cls.name}`
                  }
                >
                  {!readOnly && (
                    <GripVertical
                      size={12}
                      className="shrink-0 text-slate-400/60 group-hover:text-slate-200"
                    />
                  )}
                  <RoleIcon role={role} size={13} />
                  <span
                    className="text-xs font-bold"
                    style={{ color: cls.color }}
                  >
                    {raider.name}
                  </span>
                  {flexingNow && (
                    <span className="rounded border border-amber-400/40 bg-amber-500/20 px-1 py-0.5 text-[8px] font-extrabold text-amber-200">
                      FLEX
                    </span>
                  )}
                  <span className="rounded bg-slate-950/60 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                    {spec.shortLabel}
                  </span>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveFromBench(raider.id);
                      }}
                      className="rounded p-0.5 text-slate-400 transition hover:bg-slate-950/70 hover:text-rose-300"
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
