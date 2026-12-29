import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleDashed,
  Shield,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { WOW_CLASSES } from '../data/wowForever';
import type { BuffCategory } from '../types';
import type { BuffCoverageItem, RaidMetrics } from '../utils/raidHelpers';

interface BuffCoveragePanelProps {
  metrics: RaidMetrics;
  compact?: boolean;
}

const CATEGORY_LABELS: Array<{ id: BuffCategory; title: string; subtitle: string }> = [
  {
    id: 'raid_aura',
    title: 'WoW: Forever Raid-Wide Auras & Totems',
    subtitle: 'Applies to entire raid',
  },
  {
    id: 'core_stat',
    title: 'Core Stat Buffs & Blessings',
    subtitle: 'Baseline raid coverage',
  },
  {
    id: 'party_utility',
    title: '5-Man Party Utility',
    subtitle: 'Party-scoped / Mana battery',
  },
  {
    id: 'debuff',
    title: 'Raid Debuffs & Utility',
    subtitle: 'Armor shred, curses & brezzes',
  },
];

function BuffBadge({ item }: { item: BuffCoverageItem }) {
  const { buff, covered, partial, providers, requiredCount } = item;

  const statusClasses = covered
    ? 'border-[#23a559]/45 bg-[#23a559]/10 text-[#f2f3f5]'
    : partial
      ? 'border-amber-400/45 bg-amber-500/10 text-[#f2f3f5]'
      : 'border-[#2d2f36] border-dashed bg-[#1a1b1f] text-[#949ba4]';

  return (
    <div
      title={`${buff.name}: ${buff.description} (${buff.providerHint})`}
      className={`flex flex-col justify-between rounded-md border px-2.5 py-2 transition-colors ${statusClasses}`}
    >
      <div className="flex items-start justify-between gap-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          {covered ? (
            <CheckCircle2 size={14} className="shrink-0 text-[#23a559]" />
          ) : partial ? (
            <AlertCircle size={14} className="shrink-0 text-amber-400" />
          ) : (
            <CircleDashed size={14} className="shrink-0 text-[#6d7480]" />
          )}
          <span className="truncate text-xs font-semibold leading-tight">
            {buff.shortName}
          </span>
        </div>
        {requiredCount > 1 && (
          <span
            className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
              covered
                ? 'bg-[#23a559]/20 text-[#6ee7a0]'
                : 'bg-[#141517] text-[#b5bac1]'
            }`}
          >
            {providers.length}/{requiredCount}
          </span>
        )}
      </div>

      <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[11px] leading-tight">
        {providers.length > 0 ? (
          providers.slice(0, 3).map((p) => (
            <span
              key={p.id}
              className="inline-flex items-center rounded bg-[#141517] px-1.5 py-0.5 font-medium"
              style={{ color: WOW_CLASSES[p.classId].color }}
            >
              {p.name}
            </span>
          ))
        ) : (
          <span className="truncate text-[10px] text-[#7c828d]">
            Needs {buff.providerHint}
          </span>
        )}
        {providers.length > 3 && (
          <span className="text-[10px] text-[#949ba4]">+{providers.length - 3}</span>
        )}
      </div>
    </div>
  );
}

export function BuffCoveragePanel({ metrics, compact = false }: BuffCoveragePanelProps) {
  const [collapsed, setCollapsed] = useState(false);
  const totalCovered = metrics.buffs.filter((b) => b.covered).length;
  const totalBuffs = metrics.buffs.length;
  const pct = Math.round((totalCovered / totalBuffs) * 100);

  return (
    <div className="mt-3 rounded-md border border-[#2d2f36] bg-[#141517]">
      <button
        type="button"
        onClick={() => setCollapsed((v) => !v)}
        className="flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-[#1a1b1f]"
      >
        <div className="flex items-center gap-2">
          <Shield size={14} className="text-[#5865f2]" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#b5bac1]">
            Raid Buffs &amp; Debuffs
          </h4>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <span className="text-[#949ba4]">
            Raid Auras:{' '}
            <strong className="text-[#f2f3f5]">
              {metrics.raidWideCovered}/{metrics.raidWideTotal}
            </strong>
          </span>
          <span className="text-[#949ba4]">
            Core:{' '}
            <strong className="text-[#23a559]">
              {metrics.coreCovered}/{metrics.coreTotal}
            </strong>
          </span>
          <div className="flex items-center gap-1.5">
            <div className="h-1.5 w-20 overflow-hidden rounded-sm bg-[#25272d]">
              <div
                className={`h-full transition-all duration-300 ${
                  pct === 100 ? 'bg-[#23a559]' : 'bg-[#5865f2]'
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="font-semibold text-[#f2f3f5] tabular-nums">
              {totalCovered}/{totalBuffs}
            </span>
          </div>
          {collapsed ? (
            <ChevronDown size={14} className="text-[#949ba4]" />
          ) : (
            <ChevronUp size={14} className="text-[#949ba4]" />
          )}
        </div>
      </button>

      {!collapsed && (
        <div
          className={`grid gap-3 border-t border-[#2d2f36] p-3 ${
            compact ? 'grid-cols-1' : 'grid-cols-1 xl:grid-cols-2'
          }`}
        >
          {CATEGORY_LABELS.map((cat) => {
            const items = metrics.buffs.filter((b) => b.buff.category === cat.id);
            const catCovered = items.filter((i) => i.covered).length;
            return (
              <div key={cat.id} className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="flex items-center gap-1.5 font-semibold text-[#dbdee1]">
                    {cat.id === 'party_utility' && (
                      <Users size={12} className="text-[#5865f2]" />
                    )}
                    {cat.title}
                  </span>
                  <span className="text-[#949ba4] tabular-nums">
                    {catCovered}/{items.length} · {cat.subtitle}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {items.map((item) => (
                    <BuffBadge key={item.buff.id} item={item} />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
