import type { RaidAttendanceSnapshot, WowClassId } from '../types';

export type AttendanceSizeFilter = '20m' | '20m_plus' | 'all';

export interface RaidNightAttendee {
  bnet_character_id: number | null;
  character_name: string;
  character_slug: string;
  class_id: WowClassId | null;
  killCount: number;
}

export interface RaidNightEncounter {
  name: string;
  instanceName: string;
  recordedAt: string;
  memberCount: number;
}

export interface RaidNightAttendance {
  nightKey: string;
  label: string;
  dateIso: string;
  weekId: string | null;
  instanceNames: string[];
  bossCount: number;
  encounters: RaidNightEncounter[];
  memberCount: number;
  attendees: RaidNightAttendee[];
}

function normalizeSlug(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
}

/**
 * Shifts a UTC ISO timestamp by -8 hours so US evening raids (7 PM – 3 AM EST)
 * always fall on the same YYYY-MM-DD raid night regardless of browser timezone.
 */
export function getRaidNightKey(iso: string): string {
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return 'unknown';
  const shifted = new Date(ts - 8 * 60 * 60 * 1000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Formats a YYYY-MM-DD raid night key as e.g. "Tue, Dec 22" anchored at noon UTC
 * so it never shifts day across local timezones.
 */
export function formatRaidNightLabel(nightKey: string): string {
  if (!nightKey || nightKey === 'unknown') return 'Unknown Date';
  const d = new Date(`${nightKey}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return nightKey;
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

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

/**
 * Groups deduplicated kill snapshots into raid nights so each player counts
 * once per night if they attended >= 1 boss kill on that night.
 */
export function groupAttendanceByNight(
  snapshots: RaidAttendanceSnapshot[],
): RaidNightAttendance[] {
  const deduped = dedupeAttendanceSnapshots(snapshots);
  const byNight = new Map<string, RaidAttendanceSnapshot[]>();

  for (const snap of deduped) {
    const key = getRaidNightKey(snap.recordedAt);
    const list = byNight.get(key);
    if (list) {
      list.push(snap);
    } else {
      byNight.set(key, [snap]);
    }
  }

  const nights: RaidNightAttendance[] = [];
  for (const [nightKey, snaps] of byNight.entries()) {
    const chronological = [...snaps].sort(
      (a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime(),
    );

    let dateIso = chronological[chronological.length - 1]?.recordedAt ?? '';
    let weekId: string | null = null;
    const instanceSet = new Set<string>();
    const attendeeMap = new Map<string, RaidNightAttendee>();
    const encounters: RaidNightEncounter[] = [];

    for (const snap of chronological) {
      const snapTs = new Date(snap.recordedAt).getTime();
      const currTs = new Date(dateIso).getTime();
      if (Number.isFinite(snapTs) && (!Number.isFinite(currTs) || snapTs >= currTs)) {
        dateIso = snap.recordedAt;
      }
      if (snap.weekId) weekId = snap.weekId;
      if (snap.instanceName) instanceSet.add(snap.instanceName);

      encounters.push({
        name: snap.encounterName,
        instanceName: snap.instanceName,
        recordedAt: snap.recordedAt,
        memberCount: snap.memberCount,
      });

      const seenInKill = new Set<string>();
      for (const att of snap.attendees) {
        const slug = att.character_slug || normalizeSlug(att.character_name);
        if (!slug || seenInKill.has(slug)) continue;
        seenInKill.add(slug);

        const existing = attendeeMap.get(slug);
        if (existing) {
          existing.killCount += 1;
          if (existing.bnet_character_id === null && att.bnet_character_id !== null) {
            existing.bnet_character_id = att.bnet_character_id;
          }
          if (existing.class_id === null && att.class_id !== null) {
            existing.class_id = att.class_id;
          }
        } else {
          attendeeMap.set(slug, {
            bnet_character_id: att.bnet_character_id,
            character_name: att.character_name,
            character_slug: slug,
            class_id: att.class_id,
            killCount: 1,
          });
        }
      }
    }

    const attendees = Array.from(attendeeMap.values()).sort((a, b) =>
      a.character_name.localeCompare(b.character_name),
    );

    nights.push({
      nightKey,
      label: formatRaidNightLabel(nightKey),
      dateIso,
      weekId,
      instanceNames: Array.from(instanceSet).sort(),
      bossCount: encounters.length,
      encounters,
      memberCount: attendees.length,
      attendees,
    });
  }

  return nights.sort((a, b) => {
    if (a.nightKey === 'unknown' && b.nightKey !== 'unknown') return 1;
    if (b.nightKey === 'unknown' && a.nightKey !== 'unknown') return -1;
    return b.nightKey.localeCompare(a.nightKey);
  });
}
