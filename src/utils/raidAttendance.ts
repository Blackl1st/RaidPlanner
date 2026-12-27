import type { RaidAttendanceSnapshot } from '../types';

export type AttendanceSizeFilter = '20m' | '20m_plus' | 'all';

/**
 * Classifies whether an attendance snapshot is from a 20-man raid.
 * Excludes 10-man splits (<= 15 raiders or explicitly Barrow Deeps)
 * and oversized raids (> 25 raiders such as 30-40m Onyxia).
 */
export function is20ManAttendance(snap: RaidAttendanceSnapshot): boolean {
  if (snap.raidId === 'barrow-deeps') return false;
  if (snap.memberCount >= 16 && snap.memberCount <= 25) return true;
  if (snap.memberCount === 0 && snap.raidId === 'hyjal-summit') return true;
  return false;
}

export function matchesAttendanceSizeFilter(
  snap: RaidAttendanceSnapshot,
  filter: AttendanceSizeFilter,
): boolean {
  if (filter === 'all') return true;
  if (filter === '20m') return is20ManAttendance(snap);
  if (snap.raidId === 'barrow-deeps') return false;
  if (snap.memberCount > 0) return snap.memberCount >= 16;
  return true;
}

/**
 * Deduplicates near-identical kill snapshots (e.g. same boss uploaded from
 * two raiders' separate WarcraftLogs reports within 2 minutes).
 */
export function dedupeAttendanceSnapshots(
  snapshots: RaidAttendanceSnapshot[],
): RaidAttendanceSnapshot[] {
  const sorted = [...snapshots].sort(
    (a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime(),
  );
  const kept: RaidAttendanceSnapshot[] = [];
  for (const snap of sorted) {
    const enc = snap.encounterName.trim().toLowerCase();
    const ts = new Date(snap.recordedAt).getTime();
    const dupIdx = kept.findIndex((existing) => {
      if (existing.encounterName.trim().toLowerCase() !== enc) return false;
      const eTs = new Date(existing.recordedAt).getTime();
      return (
        Number.isFinite(ts) &&
        Number.isFinite(eTs) &&
        Math.abs(eTs - ts) <= 2 * 60 * 1000
      );
    });
    if (dupIdx === -1) {
      kept.push(snap);
    } else if (
      kept[dupIdx].raidId === 'onyxias-lair' &&
      snap.raidId === 'hyjal-summit'
    ) {
      kept[dupIdx] = snap;
    }
  }
  return kept;
}
