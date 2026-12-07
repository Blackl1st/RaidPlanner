import { Armchair, History, PlusCircle, Trash2, X } from 'lucide-react';
import { WOW_CLASSES } from '../data/wowForever';
import type { Raider, RaidHistoryEntry } from '../types';
import { computeBenchStats } from '../utils/raidHelpers';

interface RaidHistoryModalProps {
  isOpen: boolean;
  canEdit: boolean;
  activePresetName: string;
  draftedCount: number;
  benchCount: number;
  raiders: Raider[];
  raiderMap: Map<string, Raider>;
  history: RaidHistoryEntry[];
  onClose: () => void;
  onLogCurrentNight: () => void;
  onDeleteEntry: (entryId: string) => void;
}

function formatDateShort(iso: string | null): string {
  if (!iso) return 'Never';
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return 'Unknown';
  }
}

export function RaidHistoryModal({
  isOpen,
  canEdit,
  activePresetName,
  draftedCount,
  benchCount,
  raiders,
  raiderMap,
  history,
  onClose,
  onLogCurrentNight,
  onDeleteEntry,
}: RaidHistoryModalProps) {
  if (!isOpen) return null;

  const benchStats = computeBenchStats(history);
  const fairnessList = [...raiders].sort((a, b) => {
    const sa = benchStats.get(a.id);
    const sb = benchStats.get(b.id);
    return (
      (sb?.benchCount ?? 0) - (sa?.benchCount ?? 0) ||
      (sa?.raidCount ?? 0) - (sb?.raidCount ?? 0) ||
      a.name.localeCompare(b.name)
    );
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-[#3f4147] bg-[#2b2d31] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#3f4147] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <History size={17} className="text-[#5865f2]" />
            <div>
              <h3 className="text-sm font-bold text-[#f2f3f5]">
                Raid History &amp; Bench Rotation
              </h3>
              <p className="text-[11px] text-[#949ba4]">
                Track completed raid nights so officers rotate bench spots fairly.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {canEdit && (
              <button
                type="button"
                disabled={draftedCount === 0 && benchCount === 0}
                onClick={onLogCurrentNight}
                className="inline-flex items-center gap-1.5 rounded bg-[#5865f2] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#4752c4] disabled:opacity-40"
                title={`Log ${activePresetName} (${draftedCount} drafted, ${benchCount} benched)`}
              >
                <PlusCircle size={13} />
                Log &quot;{activePresetName}&quot; ({draftedCount} + {benchCount} Bench)
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded p-1 text-[#949ba4] hover:bg-[#313338] hover:text-[#f2f3f5]"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-5 lg:grid-cols-[1.1fr_1.4fr]">
          {/* Left: Fair Bench Rotation Leaderboard */}
          <div className="flex flex-col rounded-md border border-[#3f4147] bg-[#1e1f22] p-3">
            <div className="mb-2.5 flex items-center justify-between border-b border-[#3f4147] pb-2">
              <div className="flex items-center gap-1.5">
                <Armchair size={14} className="text-[#5865f2]" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#b5bac1]">
                  Bench Fairness ({raiders.length})
                </h4>
              </div>
              <span className="text-[11px] text-[#949ba4] tabular-nums">
                {history.length} night{history.length === 1 ? '' : 's'} logged
              </span>
            </div>

            {fairnessList.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#949ba4]">
                Add guild raiders to track bench rotation.
              </p>
            ) : (
              <div className="max-h-[52vh] space-y-1 overflow-y-auto pr-1">
                {fairnessList.map((r) => {
                  const cls = WOW_CLASSES[r.classId];
                  const st = benchStats.get(r.id);
                  const bCount = st?.benchCount ?? 0;
                  const rCount = st?.raidCount ?? 0;
                  const justBenched = st?.nightsSinceBench === 0;

                  return (
                    <div
                      key={r.id}
                      style={{ borderLeftColor: cls.color }}
                      className="flex items-center justify-between gap-2 rounded border border-[#3f4147]/80 border-l-4 bg-[#313338] px-2.5 py-1.5 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="truncate font-semibold"
                          style={{ color: cls.color }}
                        >
                          {r.name}
                        </span>
                        {justBenched && (
                          <span className="rounded bg-[#5865f2]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#c9cdfb]">
                            Last Night
                          </span>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-2 text-[11px] tabular-nums">
                        <span className="text-[#949ba4]">
                          Raid <strong className="text-[#23a559]">{rCount}×</strong>
                        </span>
                        <span className="text-[#949ba4]">
                          Bench <strong className="text-[#f2f3f5]">{bCount}×</strong>
                        </span>
                        <span className="hidden sm:inline text-[10px] text-[#7c828d]">
                          {formatDateShort(st?.lastBenchedAt ?? null)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: Logged Nights */}
          <div className="flex flex-col rounded-md border border-[#3f4147] bg-[#1e1f22] p-3">
            <div className="mb-2.5 flex items-center justify-between border-b border-[#3f4147] pb-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#b5bac1]">
                Completed Raid Nights
              </h4>
              <span className="text-[11px] text-[#949ba4] tabular-nums">
                Newest first
              </span>
            </div>

            {history.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center py-12 text-center text-xs text-[#949ba4]">
                <p>No raid nights logged yet.</p>
                <p className="mt-1 text-[#7c828d]">
                  Click <strong>Log &quot;{activePresetName}&quot;</strong> when your raid
                  starts to record attendance and bench rotation.
                </p>
              </div>
            ) : (
              <div className="max-h-[52vh] space-y-2.5 overflow-y-auto pr-1">
                {history.map((entry) => {
                  const totalDraftedInEntry = entry.raids.reduce(
                    (sum, rd) => sum + rd.raiderIds.length,
                    0,
                  );

                  return (
                    <div
                      key={entry.id}
                      className="rounded border border-[#3f4147] bg-[#2b2d31] p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3f4147] pb-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-[#f2f3f5]">
                              {entry.presetName}
                            </span>
                            <span className="rounded bg-[#1e1f22] px-1.5 py-0.5 text-[10px] font-medium text-[#b5bac1]">
                              {entry.raidSize}-Man
                            </span>
                            <span className="text-[11px] text-[#23a559] tabular-nums">
                              {totalDraftedInEntry} raided
                            </span>
                            {entry.benchIds.length > 0 && (
                              <span className="text-[11px] text-[#8ea1e1] tabular-nums">
                                · {entry.benchIds.length} benched
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[10px] text-[#949ba4]">
                            {new Date(entry.loggedAt).toLocaleString()} · Logged by{' '}
                            <strong className="text-[#dbdee1]">{entry.loggedBy}</strong>
                          </p>
                        </div>

                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => onDeleteEntry(entry.id)}
                            className="rounded p-1 text-[#949ba4] hover:bg-[#1e1f22] hover:text-[#f23f42]"
                            title="Delete history entry"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>

                      <div className="mt-2 space-y-1.5">
                        {entry.raids.map((rd, idx) => (
                          <div key={idx} className="flex flex-wrap items-center gap-1">
                            <span className="mr-1 font-semibold text-[#b5bac1]">
                              {rd.name}:
                            </span>
                            {rd.raiderIds.map((id) => {
                              const r = raiderMap.get(id);
                              if (!r) return null;
                              return (
                                <span
                                  key={id}
                                  className="rounded bg-[#1e1f22] px-1.5 py-0.5 text-[10px] font-medium"
                                  style={{ color: WOW_CLASSES[r.classId].color }}
                                >
                                  {r.name}
                                </span>
                              );
                            })}
                          </div>
                        ))}

                        {entry.benchIds.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1 pt-1">
                            <span className="mr-1 font-semibold text-[#8ea1e1]">
                              Bench:
                            </span>
                            {entry.benchIds.map((id) => {
                              const r = raiderMap.get(id);
                              if (!r) return null;
                              return (
                                <span
                                  key={id}
                                  className="rounded border border-[#5865f2]/40 bg-[#1e1f22] px-1.5 py-0.5 text-[10px] font-medium"
                                  style={{ color: WOW_CLASSES[r.classId].color }}
                                >
                                  {r.name}
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
