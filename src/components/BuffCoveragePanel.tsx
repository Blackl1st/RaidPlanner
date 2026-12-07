import { AlertCircle, CheckCircle2, CircleDashed, Sparkles, Users } from 'lucide-react';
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
    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-100'
    : partial
      ? 'border-amber-500/45 bg-amber-500/10 text-amber-100'
      : 'border-slate-700/80 border-dashed bg-slate-900/50 text-slate-400';

  return (
    <div
      title={`${buff.name}: ${buff.description} (${buff.providerHint})`}
      className={`group relative flex flex-col justify-between rounded-lg border px-2.5 py-2 transition-colors ${statusClasses}`}
    >
      <div className="flex items-start justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          {covered ? (
            <CheckCircle2 size={14} className="shrink-0 text-emerald-400" />
          ) : partial ? (
            <AlertCircle size={14} className="shrink-0 text-amber-400" />
          ) : (
            <CircleDashed size={14} className="shrink-0 text-slate-500" />
          )}
          <span className="truncate text-xs font-semibold leading-tight">
            {buff.shortName}
          </span>
        </div>
        {requiredCount > 1 && (
          <span
            className={`shrink-0 rounded px-1 py-0.5 text-[10px] font-bold ${
              covered
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'bg-slate-800 text-slate-300'
            }`}
          >
            {providers.length}/{requiredCount}
          </span>
        )}
      </div>

      <div className="mt-1 flex flex-wrap items-center gap-1 text-[11px] leading-tight">
        {providers.length > 0 ? (
          providers.slice(0, 3).map((p) => (
            <span
              key={p.id}
              className="inline-flex items-center rounded px-1 py-0.5 font-medium"
              style={{
                color: WOW_CLASSES[p.classId].color,
                backgroundColor: 'rgba(15, 23, 42, 0.75)',
              }}
            >
              {p.name}
            </span>
          ))
        ) : (
          <span className="truncate text-[10px] text-slate-500">
            Needs {buff.providerHint}
          </span>
        )}
        {providers.length > 3 && (
          <span className="text-[10px] text-slate-400">+{providers.length - 3}</span>
        )}
      </div>
    </div>
  );
}

export function BuffCoveragePanel({ metrics, compact = false }: BuffCoveragePanelProps) {
  const totalCovered = metrics.buffs.filter((b) => b.covered).length;
  const totalBuffs = metrics.buffs.length;
  const pct = Math.round((totalCovered / totalBuffs) * 100);

  return (
    <div className="mt-4 rounded-xl border border-slate-800 bg-[#0d111a] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
        <div className="flex items-center gap-2">
          <Sparkles size={15} className="text-amber-400" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-200">
            Class & Spec Buff Coverage
          </h4>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <span className="text-slate-400">
            Raid Auras:{' '}
            <strong className="text-amber-300">
              {metrics.raidWideCovered}/{metrics.raidWideTotal}
            </strong>
          </span>
          <span className="text-slate-400">
            Core:{' '}
            <strong className="text-emerald-300">
              {metrics.coreCovered}/{metrics.coreTotal}
            </strong>
          </span>
          <div className="flex items-center gap-1.5">
            <div className="h-2 w-20 overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-500 to-emerald-400 transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="font-semibold text-slate-200">
              {totalCovered}/{totalBuffs}
            </span>
          </div>
        </div>
      </div>

      <div className={`mt-3 grid gap-3 ${compact ? 'grid-cols-1' : 'grid-cols-1 xl:grid-cols-2'}`}>
        {CATEGORY_LABELS.map((cat) => {
          const items = metrics.buffs.filter((b) => b.buff.category === cat.id);
          const catCovered = items.filter((i) => i.covered).length;
          return (
            <div key={cat.id} className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-300 flex items-center gap-1.5">
                  {cat.id === 'party_utility' && (
                    <Users size={12} className="text-sky-400" />
                  )}
                  {cat.title}
                </span>
                <span className="text-slate-500">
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
    </div>
  );
}
