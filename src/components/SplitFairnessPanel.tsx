import { Armchair, Scale, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { WOW_CLASSES } from '../data/wowForever';
import { useCharacterProfile } from '../lib/characterProfileContext';
import type { Raider, RaidHistoryEntry, RaidSize } from '../types';

interface SplitFairnessPanelProps {
  raiders: Raider[];
  history: RaidHistoryEntry[];
  activeRaidSize: RaidSize;
  assignedRaiderIds: Set<string>;
  benchedNowIds: Set<string>;
  onClose: () => void;
  onOpenHistory: () => void;
}

type CellKind = 'A' | 'B' | 'C' | 'bench' | 'none';

function getSplitBadge(kind: CellKind): { label: string; className: string } {
  if (kind === 'A') {
    return {
      label: 'A',
      className: 'border-[#5865f2]/50 bg-[#5865f2]/20 text-[#c9cdfb]',
    };
  }
  if (kind === 'B') {
    return {
      label: 'B',
      className: 'border-[#23a559]/50 bg-[#23a559]/20 text-[#6ee7a0]',
    };
  }
  if (kind === 'C') {
    return {
      label: 'C+',
      className: 'border-purple-500/50 bg-purple-500/20 text-purple-200',
    };
  }
  if (kind === 'bench') {
    return {
      label: 'Bch',
      className: 'border-amber-500/50 bg-amber-500/20 text-amber-200',
    };
  }
  return {
    label: '—',
    className: 'border-transparent bg-transparent text-[#5a5e66]',
  };
}

function shortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  } catch {
    return '—';
  }
}

export function SplitFairnessPanel({
  raiders,
  history,
  activeRaidSize,
  assignedRaiderIds,
  benchedNowIds,
  onClose,
  onOpenHistory,
}: SplitFairnessPanelProps) {
  const { openCharacterProfile } = useCharacterProfile();
  const has10mLogs = useMemo(() => history.some((h) => h.raidSize === 10), [history]);
  const [sizeFilter, setSizeFilter] = useState<'active' | '10' | 'all'>(() =>
    has10mLogs && activeRaidSize === 10 ? '10' : 'all',
  );
  const [onlyUnassigned, setOnlyUnassigned] = useState(false);

  const recentEntries = useMemo(() => {
    const filtered = history.filter((h) => {
      if (sizeFilter === '10') return h.raidSize === 10;
      if (sizeFilter === 'active') return h.raidSize === activeRaidSize;
      return true;
    });
    return [...filtered]
      .sort((a, b) => new Date(b.loggedAt).getTime() - new Date(a.loggedAt).getTime())
      .slice(0, 6);
  }, [activeRaidSize, history, sizeFilter]);

  const rows = useMemo(() => {
    const activeRaiders = raiders.filter((r) => !r.isNonRaider);
    const list = activeRaiders
      .filter((r) => (!onlyUnassigned ? true : !assignedRaiderIds.has(r.id)))
      .map((r) => {
        let countA = 0;
        let countB = 0;
        let countC = 0;
        let countBench = 0;

        const cells = recentEntries.map((entry) => {
          let kind: CellKind = 'none';
          let tooltip = 'Not logged';

          const splitIdx = entry.raids.findIndex((rg) => rg.raiderIds.includes(r.id));
          if (splitIdx === 0) {
            kind = 'A';
            countA += 1;
            tooltip = entry.raids[0]?.name || 'Split A';
          } else if (splitIdx === 1) {
            kind = 'B';
            countB += 1;
            tooltip = entry.raids[1]?.name || 'Split B';
          } else if (splitIdx >= 2) {
            kind = 'C';
            countC += 1;
            tooltip = entry.raids[splitIdx]?.name || `Split ${splitIdx + 1}`;
          } else if (entry.benchIds.includes(r.id)) {
            kind = 'bench';
            countBench += 1;
            tooltip = 'Benched';
          }

          return { entryId: entry.id, kind, tooltip };
        });

        const totalPlayed = countA + countB + countC;
        const draftedNow = assignedRaiderIds.has(r.id);
        const benchedNow = benchedNowIds.has(r.id);

        return {
          raider: r,
          countA,
          countB,
          countC,
          countBench,
          totalPlayed,
          cells,
          draftedNow,
          benchedNow,
        };
      });

    // Prioritize most-benched first, then fewest total plays
    return list.sort(
      (a, b) =>
        b.countBench - a.countBench ||
        a.totalPlayed - b.totalPlayed ||
        a.raider.name.localeCompare(b.raider.name),
    );
  }, [assignedRaiderIds, benchedNowIds, onlyUnassigned, raiders, recentEntries]);

  return (
    <section className="overflow-hidden rounded-xl border border-[#2d2f36] bg-[#1e1f22] shadow-lg">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2d2f36] bg-[#141517]/60 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <Scale size={14} className="text-[#8ea1e1]" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#f2f3f5]">
            Split A/B Rotation &amp; Bench Fairness
          </h3>
          <span className="rounded-full border border-[#2d2f36] bg-[#1e1f22] px-2 py-0.5 text-[10px] font-medium tabular-nums text-[#949ba4]">
            Last {recentEntries.length} logged night{recentEntries.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <div className="inline-flex rounded-md border border-[#2d2f36] bg-[#141517] p-0.5 font-semibold">
            {(
              [
                ['10', '10m'],
                ['active', `${activeRaidSize}m`],
                ['all', 'All'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSizeFilter(key)}
                className={`rounded px-2 py-0.5 transition-colors ${
                  sizeFilter === key
                    ? 'bg-[#5865f2] text-white'
                    : 'text-[#949ba4] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[#b5bac1]">
            <input
              type="checkbox"
              checked={onlyUnassigned}
              onChange={(e) => setOnlyUnassigned(e.target.checked)}
              className="accent-[#5865f2]"
            />
            Undrafted only
          </label>

          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#949ba4] hover:bg-[#2c2e36] hover:text-white"
            title="Hide Split Fairness panel"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {recentEntries.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-5 text-xs text-[#949ba4]">
          <span>
            No logged {sizeFilter === 'all' ? '' : `${sizeFilter === '10' ? '10' : activeRaidSize}m `}
            raid nights yet. After building a draft, click{' '}
            <strong className="text-[#f2f3f5]">History → Log</strong> to start tracking Split A/B
            &amp; Bench fairness.
          </span>
          <button
            type="button"
            onClick={onOpenHistory}
            className="rounded-md border border-[#5865f2]/45 bg-[#5865f2]/15 px-2.5 py-1 text-[11px] font-semibold text-[#c9cdfb] hover:bg-[#5865f2]/25"
          >
            Open History
          </button>
        </div>
      ) : (
        <div className="max-h-[280px] overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-[#2d2f36] bg-[#141517] text-[10px] uppercase tracking-wider text-[#949ba4]">
              <tr>
                <th className="px-3.5 py-2">Raider</th>
                <th className="px-2 py-2 text-center text-[#c9cdfb]">A</th>
                <th className="px-2 py-2 text-center text-[#6ee7a0]">B</th>
                <th className="px-2 py-2 text-center text-amber-300">
                  <span className="inline-flex items-center gap-0.5">
                    <Armchair size={10} /> Bch
                  </span>
                </th>
                {recentEntries.map((entry) => (
                  <th
                    key={entry.id}
                    className="px-2 py-2 text-center font-medium normal-case text-[#949ba4]"
                    title={`${entry.presetName} (${entry.raidSize}m)`}
                  >
                    {shortDate(entry.loggedAt)}
                  </th>
                ))}
                <th className="px-3 py-2 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2d2f36]/55">
              {rows.map((row) => {
                const clsColor = WOW_CLASSES[row.raider.classId]?.color ?? '#f2f3f5';
                const skewA = row.countA >= 2 && row.countB === 0;
                const skewB = row.countB >= 2 && row.countA === 0;
                return (
                  <tr key={row.raider.id} className="hover:bg-[#141517]/50">
                    <td className="px-3.5 py-1.5">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                            row.draftedNow
                              ? 'bg-[#23a559]'
                              : row.benchedNow
                                ? 'bg-amber-400'
                                : 'bg-[#3d4049]'
                          }`}
                          title={
                            row.draftedNow
                              ? 'Drafted in current plan'
                              : row.benchedNow
                                ? 'On bench in current plan'
                                : 'Not yet placed'
                          }
                        />
                        <button
                          type="button"
                          onClick={() => openCharacterProfile({ name: row.raider.name })}
                          className="truncate font-semibold hover:underline"
                          style={{ color: clsColor }}
                        >
                          {row.raider.name}
                        </button>
                      </div>
                    </td>
                    <td className="px-2 py-1.5 text-center tabular-nums text-[#c9cdfb]">
                      {row.countA}
                    </td>
                    <td className="px-2 py-1.5 text-center tabular-nums text-[#6ee7a0]">
                      {row.countB}
                    </td>
                    <td
                      className={`px-2 py-1.5 text-center font-bold tabular-nums ${
                        row.countBench > 0 ? 'text-amber-300' : 'text-[#5a5e66]'
                      }`}
                    >
                      {row.countBench}
                    </td>
                    {row.cells.map((cell) => {
                      const badge = getSplitBadge(cell.kind);
                      return (
                        <td key={cell.entryId} className="px-1.5 py-1.5 text-center">
                          <span
                            title={cell.tooltip}
                            className={`inline-block min-w-[28px] rounded border px-1 py-0 text-[10px] font-bold leading-4 ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </td>
                      );
                    })}
                    <td className="px-3 py-1.5 text-right whitespace-nowrap">
                      {row.countBench >= 1 && !row.draftedNow ? (
                        <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                          Rotate In
                        </span>
                      ) : skewA ? (
                        <span className="rounded-full border border-[#23a559]/35 bg-[#23a559]/10 px-2 py-0.5 text-[10px] font-semibold text-[#6ee7a0]">
                          Try Split B
                        </span>
                      ) : skewB ? (
                        <span className="rounded-full border border-[#5865f2]/35 bg-[#5865f2]/10 px-2 py-0.5 text-[10px] font-semibold text-[#c9cdfb]">
                          Try Split A
                        </span>
                      ) : (
                        <span className="text-[10px] text-[#7c828d]">
                          {row.draftedNow ? 'Drafted' : 'Even'}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
