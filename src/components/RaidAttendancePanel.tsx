import { CalendarCheck2, ChevronDown, ChevronRight, Search, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { WOW_CLASSES } from '../data/wowForever';
import type {
  RaidAttendanceSnapshot,
  Raider,
  SrWeek,
  WowClassId,
} from '../types';
import {
  type AttendanceSizeFilter,
  dedupeAttendanceSnapshots,
  groupAttendanceByNight,
  matchesAttendanceSizeFilter,
} from '../utils/raidAttendance';

interface RaidAttendancePanelProps {
  snapshots: RaidAttendanceSnapshot[];
  weeks: SrWeek[];
  raiders: Raider[];
}

function formatNightShortDate(nightKey: string): string {
  if (!nightKey || nightKey === 'unknown') return '—';
  const d = new Date(`${nightKey}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });
}

function normalizeSlug(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
}

export function RaidAttendancePanel({
  snapshots,
  weeks,
  raiders,
}: RaidAttendancePanelProps) {
  const [weekFilter, setWeekFilter] = useState<string>('all');
  const [sizeFilter, setSizeFilter] = useState<AttendanceSizeFilter>('20m');
  const [instanceFilter, setInstanceFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const uniqueSnapshots = useMemo(
    () => dedupeAttendanceSnapshots(snapshots),
    [snapshots],
  );

  const sizeFilteredSnapshots = useMemo(
    () => uniqueSnapshots.filter((s) => matchesAttendanceSizeFilter(s, sizeFilter)),
    [sizeFilter, uniqueSnapshots],
  );

  const sizeFilteredNights = useMemo(
    () => groupAttendanceByNight(sizeFilteredSnapshots),
    [sizeFilteredSnapshots],
  );

  const instanceOptions = useMemo(() => {
    const set = new Set<string>();
    for (const night of sizeFilteredNights) {
      for (const inst of night.instanceNames) {
        if (inst) set.add(inst);
      }
    }
    return Array.from(set).sort();
  }, [sizeFilteredNights]);

  const filteredNights = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sizeFilteredNights.filter((n) => {
      if (weekFilter !== 'all' && n.weekId !== weekFilter) return false;
      if (instanceFilter !== 'all' && !n.instanceNames.includes(instanceFilter)) {
        return false;
      }
      if (q) {
        const hitNight = n.label.toLowerCase().includes(q);
        const hitInstance = n.instanceNames.some((inst) =>
          inst.toLowerCase().includes(q),
        );
        const hitEncounter = n.encounters.some(
          (e) =>
            e.name.toLowerCase().includes(q) ||
            e.instanceName.toLowerCase().includes(q),
        );
        const hitPlayer = n.attendees.some((a) =>
          a.character_name.toLowerCase().includes(q),
        );
        if (!hitNight && !hitInstance && !hitEncounter && !hitPlayer) return false;
      }
      return true;
    });
  }, [instanceFilter, searchQuery, sizeFilteredNights, weekFilter]);

  const playerSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        slug: string;
        name: string;
        classId: WowClassId | null;
        nights: number;
        totalKills: number;
        instances: Set<string>;
        lastSeenNightKey: string | null;
      }
    >();

    // Seed roster members so 0-attendance raiders are visible too
    for (const r of raiders) {
      const slug = normalizeSlug(r.name);
      if (!slug) continue;
      map.set(slug, {
        slug,
        name: r.name,
        classId: r.classId,
        nights: 0,
        totalKills: 0,
        instances: new Set<string>(),
        lastSeenNightKey: null,
      });
    }

    for (const night of filteredNights) {
      for (const att of night.attendees) {
        const slug = att.character_slug || normalizeSlug(att.character_name);
        if (!slug) continue;
        const curr = map.get(slug) ?? {
          slug,
          name: att.character_name,
          classId: att.class_id,
          nights: 0,
          totalKills: 0,
          instances: new Set<string>(),
          lastSeenNightKey: null,
        };
        curr.nights += 1;
        curr.totalKills += att.killCount;
        for (const inst of night.instanceNames) {
          curr.instances.add(inst);
        }
        if (att.class_id && !curr.classId) curr.classId = att.class_id;
        if (
          night.nightKey !== 'unknown' &&
          (!curr.lastSeenNightKey || night.nightKey > curr.lastSeenNightKey)
        ) {
          curr.lastSeenNightKey = night.nightKey;
        }
        map.set(slug, curr);
      }
    }

    const q = searchQuery.trim().toLowerCase();
    return Array.from(map.values())
      .filter((p) => !q || p.name.toLowerCase().includes(q))
      .sort(
        (a, b) =>
          b.nights - a.nights ||
          b.totalKills - a.totalKills ||
          a.name.localeCompare(b.name),
      );
  }, [filteredNights, raiders, searchQuery]);

  const totalNights = filteredNights.length;
  const totalKills = filteredNights.reduce((sum, n) => sum + n.bossCount, 0);

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#3f4147] bg-[#2b2d31] p-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={sizeFilter}
            onChange={(e) => {
              setSizeFilter(e.target.value as AttendanceSizeFilter);
              setInstanceFilter('all');
            }}
            style={{ colorScheme: 'dark' }}
            className="rounded border border-[#3f4147] bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#f2f3f5]"
          >
            <option value="20m">20-Man Raids</option>
            <option value="20m_plus">20m+ (Excl. 10m)</option>
            <option value="all">All Sizes (incl. 10m)</option>
          </select>

          <select
            value={weekFilter}
            onChange={(e) => setWeekFilter(e.target.value)}
            style={{ colorScheme: 'dark' }}
            className="rounded border border-[#3f4147] bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#f2f3f5]"
          >
            <option value="all">All Raid Weeks</option>
            {weeks.map((w) => (
              <option key={w.id} value={w.id}>
                {w.label}
              </option>
            ))}
          </select>

          <select
            value={instanceFilter}
            onChange={(e) => setInstanceFilter(e.target.value)}
            style={{ colorScheme: 'dark' }}
            className="rounded border border-[#3f4147] bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#f2f3f5]"
          >
            <option value="all">All Instances</option>
            {instanceOptions.map((inst) => (
              <option key={inst} value={inst}>
                {inst}
              </option>
            ))}
          </select>

          <div className="relative min-w-[180px]">
            <Search
              size={13}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#949ba4]"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search raider, night, or boss..."
              className="w-full rounded border border-[#3f4147] bg-[#1e1f22] py-1.5 pl-8 pr-2.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex items-center gap-3 text-xs text-[#949ba4]">
          <span className="inline-flex items-center gap-1">
            <CalendarCheck2 size={13} className="text-[#23a559]" />
            <strong className="text-[#f2f3f5]">{totalNights}</strong>{' '}
            {sizeFilter === '20m' ? '20m ' : sizeFilter === '20m_plus' ? '20m+ ' : ''}
            raid night{totalNights === 1 ? '' : 's'}
            <span className="text-[#7c828d]">
              ({totalKills} kill{totalKills === 1 ? '' : 's'})
            </span>
          </span>
        </div>
      </div>

      {snapshots.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#3f4147] bg-[#2b2d31]/60 p-10 text-center text-xs text-[#949ba4]">
          <Users size={24} className="mx-auto mb-2 text-[#5865f2]" />
          <p className="font-semibold text-[#dbdee1]">No raid attendance recorded yet</p>
          <p className="mt-1">
            With the <strong>RaidPlanner Sync</strong> WoW addon enabled, every boss kill (or{' '}
            <code className="rounded bg-[#1e1f22] px-1 py-0.5 text-[#c9cdfb]">/rpsync attend</code>
            ) records your raid roster automatically and syncs via the desktop app on{' '}
            <code className="rounded bg-[#1e1f22] px-1 py-0.5 text-[#c9cdfb]">/reload</code> or
            logout.
          </p>
        </div>
      ) : sizeFilteredNights.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#3f4147] bg-[#2b2d31]/60 p-10 text-center text-xs text-[#949ba4]">
          <Users size={24} className="mx-auto mb-2 text-[#5865f2]" />
          <p className="font-semibold text-[#dbdee1]">
            No raid nights match this raid size filter
          </p>
          <p className="mt-1">
            Switch the size filter to <strong>All Sizes (incl. 10m)</strong> to view all{' '}
            {uniqueSnapshots.length} recorded snapshot{uniqueSnapshots.length === 1 ? '' : 's'}.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          {/* Player Attendance Summary */}
          <div className="overflow-hidden rounded-lg border border-[#3f4147] bg-[#2b2d31] xl:col-span-7">
            <div className="grid grid-cols-[minmax(140px,1.4fr)_80px_minmax(120px,1.6fr)_85px] items-center gap-2 border-b border-[#3f4147] bg-[#1e1f22] px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-[#949ba4]">
              <span>Character</span>
              <span>Nights</span>
              <span>Attendance %</span>
              <span className="text-right">Last Seen</span>
            </div>

            <div className="max-h-[560px] divide-y divide-[#3f4147]/50 overflow-y-auto">
              {playerSummary.map((p) => {
                const pct =
                  totalNights > 0 ? Math.round((p.nights / totalNights) * 100) : 0;
                const cls = p.classId ? WOW_CLASSES[p.classId] : undefined;
                return (
                  <div
                    key={p.slug}
                    className="grid grid-cols-[minmax(140px,1.4fr)_80px_minmax(120px,1.6fr)_85px] items-center gap-2 px-3 py-2 text-xs hover:bg-[#313338]"
                  >
                    <span
                      className="truncate font-semibold"
                      style={{ color: cls?.color ?? '#f2f3f5' }}
                    >
                      {p.name}
                    </span>
                    <span className="font-mono text-[#dbdee1]">
                      {p.nights} / {totalNights}
                    </span>
                    <div className="flex items-center gap-2">
                      <div className="h-2.5 flex-1 overflow-hidden rounded bg-[#1e1f22]">
                        <div
                          className={`h-full rounded ${
                            pct >= 80
                              ? 'bg-[#23a559]'
                              : pct >= 50
                                ? 'bg-amber-500'
                                : 'bg-[#5865f2]'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="w-9 text-right font-mono text-[11px] text-[#b5bac1]">
                        {pct}%
                      </span>
                    </div>
                    <span className="text-right text-[11px] text-[#949ba4]">
                      {p.lastSeenNightKey
                        ? formatNightShortDate(p.lastSeenNightKey)
                        : 'Never'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Raid Night Log */}
          <div className="space-y-2 rounded-lg border border-[#3f4147] bg-[#2b2d31] p-3 xl:col-span-5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#b5bac1]">
              Recorded Raid Nights
            </h3>
            <div className="max-h-[530px] space-y-1.5 overflow-y-auto pr-1">
              {filteredNights.map((night) => {
                const isOpen = expandedKey === night.nightKey;
                return (
                  <div
                    key={night.nightKey}
                    className="rounded border border-[#3f4147]/80 bg-[#1e1f22]/70"
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedKey(isOpen ? null : night.nightKey)}
                      className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left text-xs hover:bg-[#313338]"
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        {isOpen ? (
                          <ChevronDown size={13} className="shrink-0 text-[#949ba4]" />
                        ) : (
                          <ChevronRight size={13} className="shrink-0 text-[#949ba4]" />
                        )}
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-[#f2f3f5]">
                            {night.label}
                          </div>
                          <div className="text-[10px] text-[#949ba4]">
                            {night.instanceNames.join(', ') || 'Raid'} · {night.bossCount} kill
                            {night.bossCount === 1 ? '' : 's'}
                          </div>
                        </div>
                      </div>
                      <span className="shrink-0 rounded bg-[#2b2d31] px-2 py-0.5 text-[10px] font-semibold text-[#dbdee1]">
                        {night.memberCount} raiders
                      </span>
                    </button>

                    {isOpen && (
                      <div className="space-y-2 border-t border-[#3f4147]/60 px-2.5 py-2">
                        <div className="space-y-1">
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-[#949ba4]">
                            Boss Kills ({night.bossCount})
                          </div>
                          <div className="space-y-0.5">
                            {night.encounters.map((enc, idx) => (
                              <div
                                key={`${night.nightKey}-${enc.name}-${enc.recordedAt}-${idx}`}
                                className="flex items-center justify-between gap-2 rounded bg-[#2b2d31]/60 px-2 py-1 text-[10px]"
                              >
                                <span className="truncate text-[#dbdee1]">
                                  {enc.name}
                                  {night.instanceNames.length > 1 && enc.instanceName && (
                                    <span className="ml-1 text-[#7c828d]">
                                      ({enc.instanceName})
                                    </span>
                                  )}
                                </span>
                                <span className="shrink-0 text-[#949ba4]">
                                  {formatTime(enc.recordedAt)} · {enc.memberCount}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-1">
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-[#949ba4]">
                            Attendees ({night.memberCount})
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {night.attendees.map((a, idx) => {
                              const cls = a.class_id ? WOW_CLASSES[a.class_id] : undefined;
                              return (
                                <span
                                  key={`${night.nightKey}-${a.character_slug}-${idx}`}
                                  title={`${a.killCount}/${night.bossCount} kill${night.bossCount === 1 ? '' : 's'}`}
                                  className="rounded bg-[#2b2d31] px-2 py-0.5 text-[10px] font-medium"
                                  style={{ color: cls?.color ?? '#dbdee1' }}
                                >
                                  {a.character_name}
                                  {night.bossCount > 1 && (
                                    <span className="ml-1 text-[#7c828d]">
                                      {a.killCount}/{night.bossCount}
                                    </span>
                                  )}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
