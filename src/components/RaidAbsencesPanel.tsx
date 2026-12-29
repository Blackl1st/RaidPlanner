import {
  CalendarOff,
  CalendarPlus,
  ChevronDown,
  ChevronUp,
  Send,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { WOW_CLASSES } from '../data/wowForever';
import {
  rpcDeleteRaidAbsence,
  rpcOfficerSubmitRaidAbsence,
  rpcSubmitRaidAbsence,
} from '../lib/communityApi';
import type { BnetGuildStatus, RaidAbsence, Raider } from '../types';

interface RaidAbsencesPanelProps {
  guildId: string;
  absences: RaidAbsence[];
  raiders: Raider[];
  bnetStatus?: BnetGuildStatus | null;
  canEdit: boolean;
  officerPasscode?: string;
  officerName?: string;
  onAbsencesChanged: () => Promise<void> | void;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDateRange(start: string, end: string): string {
  const fmt = (iso: string) => {
    const dt = new Date(`${iso}T12:00:00`);
    if (!Number.isFinite(dt.getTime())) return iso;
    return dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  };
  return start === end ? fmt(start) : `${fmt(start)} – ${fmt(end)}`;
}

function toSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

export function RaidAbsencesPanel({
  guildId,
  absences,
  raiders,
  bnetStatus = null,
  canEdit,
  officerPasscode = '',
  officerName = 'Officer',
  onAbsencesChanged,
}: RaidAbsencesPanelProps) {
  const todayIso = useMemo(() => getTodayIso(), []);
  const myChars = useMemo(() => bnetStatus?.matching_characters ?? [], [bnetStatus]);

  const sortedRaiders = useMemo(
    () =>
      [...raiders]
        .filter((r) => !r.isNonRaider)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [raiders],
  );

  const [showForm, setShowForm] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const [selectedCharKey, setSelectedCharKey] = useState<string>('');
  const [startDate, setStartDate] = useState(todayIso);
  const [endDate, setEndDate] = useState(todayIso);
  const [reason, setReason] = useState('');
  const [notifyDiscord, setNotifyDiscord] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const raiderBySlug = useMemo(() => {
    const map = new Map<string, Raider>();
    for (const r of raiders) {
      map.set(toSlug(r.name), r);
    }
    return map;
  }, [raiders]);

  const { upcoming, past } = useMemo(() => {
    const up: RaidAbsence[] = [];
    const old: RaidAbsence[] = [];
    for (const a of absences) {
      if (a.endDate >= todayIso) up.push(a);
      else old.push(a);
    }
    up.sort((a, b) => a.startDate.localeCompare(b.startDate));
    old.sort((a, b) => b.endDate.localeCompare(a.endDate));
    return { upcoming: up, past: old };
  }, [absences, todayIso]);

  const canAdd = Boolean(canEdit || bnetStatus?.linked);

  const openForm = () => {
    setError(null);
    setSuccess(null);
    if (!selectedCharKey) {
      if (myChars.length > 0) {
        setSelectedCharKey(`bnet:${myChars[0].bnet_character_id}`);
      } else if (canEdit && sortedRaiders.length > 0) {
        setSelectedCharKey(`raider:${sortedRaiders[0].id}`);
      }
    }
    setShowForm((prev) => !prev);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!startDate || !endDate || endDate < startDate) {
      setError('End date must be on or after the start date.');
      return;
    }

    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      if (canEdit && selectedCharKey.startsWith('raider:')) {
        const raiderId = selectedCharKey.slice('raider:'.length);
        const target = raiders.find((r) => r.id === raiderId);
        if (!target) throw new Error('Please choose a valid character.');
        await rpcOfficerSubmitRaidAbsence({
          guildId,
          passcode: officerPasscode,
          bnetCharacterId: target.bnetCharacterId ?? null,
          characterName: target.name,
          startDate,
          endDate,
          reason: reason.trim() || undefined,
          officerName,
          notifyDiscord,
        });
        setSuccess(`Logged planned absence for ${target.name}.`);
      } else {
        const charIdNum = selectedCharKey.startsWith('bnet:')
          ? Number(selectedCharKey.slice('bnet:'.length))
          : (myChars[0]?.bnet_character_id ?? null);
        const chosen = myChars.find((c) => c.bnet_character_id === charIdNum) ?? myChars[0];
        if (!chosen && canEdit) {
          throw new Error('Please choose a character from the dropdown.');
        }
        await rpcSubmitRaidAbsence({
          guildId,
          startDate,
          endDate,
          reason: reason.trim() || undefined,
          bnetCharacterId: chosen?.bnet_character_id ?? null,
          characterName: chosen?.display_name ?? bnetStatus?.battletag ?? undefined,
          notifyDiscord,
        });
        setSuccess('Your planned absence has been posted.');
      }

      setReason('');
      setStartDate(todayIso);
      setEndDate(todayIso);
      setShowForm(false);
      await onAbsencesChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post absence.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (absence: RaidAbsence) => {
    setDeletingId(absence.id);
    setError(null);
    setSuccess(null);
    try {
      await rpcDeleteRaidAbsence({
        guildId,
        passcode: officerPasscode,
        absenceId: absence.id,
      });
      setSuccess(`Removed absence for ${absence.characterName}.`);
      await onAbsencesChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove absence.');
    } finally {
      setDeletingId(null);
    }
  };

  const canDeleteRow = (absence: RaidAbsence): boolean => {
    if (canEdit) return true;
    return myChars.some(
      (c) =>
        (absence.bnetCharacterId !== null && c.bnet_character_id === absence.bnetCharacterId) ||
        toSlug(c.display_name) === toSlug(absence.characterName),
    );
  };

  const renderAbsenceRow = (absence: RaidAbsence) => {
    const matchedRaider =
      raiders.find(
        (r) =>
          absence.bnetCharacterId !== null &&
          r.bnetCharacterId !== undefined &&
          Number(r.bnetCharacterId) === Number(absence.bnetCharacterId),
      ) ?? raiderBySlug.get(toSlug(absence.characterSlug || absence.characterName));
    const classColor = matchedRaider
      ? WOW_CLASSES[matchedRaider.classId]?.color ?? '#f2f3f5'
      : '#f2f3f5';
    const isActiveNow = absence.startDate <= todayIso && absence.endDate >= todayIso;

    return (
      <div
        key={absence.id}
        className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-[#3f4147]/80 bg-[#1e1f22] px-3 py-2 text-xs"
      >
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold" style={{ color: classColor }}>
              {absence.characterName}
            </span>
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold tabular-nums ${
                isActiveNow
                  ? 'border-amber-500/45 bg-amber-500/15 text-amber-300'
                  : 'border-[#3f4147] bg-[#2b2d31] text-[#dbdee1]'
              }`}
            >
              {isActiveNow ? 'Out now · ' : ''}
              {formatDateRange(absence.startDate, absence.endDate)}
            </span>
            {absence.addedByOfficer && absence.createdByName && (
              <span className="inline-flex items-center gap-1 rounded border border-[#5865f2]/35 bg-[#5865f2]/10 px-1.5 py-0.5 text-[10px] text-[#c9cdfb]">
                <UserCheck size={10} />
                Added by {absence.createdByName}
              </span>
            )}
          </div>
          {absence.reason && (
            <p className="text-[11px] text-[#949ba4]">{absence.reason}</p>
          )}
        </div>

        {canDeleteRow(absence) && (
          <button
            type="button"
            disabled={deletingId === absence.id}
            onClick={() => void handleDelete(absence)}
            className="shrink-0 rounded p-1.5 text-[#949ba4] hover:bg-[#f23f42]/15 hover:text-[#fda4af] disabled:opacity-40"
            title="Remove planned absence"
            aria-label={`Remove absence for ${absence.characterName}`}
          >
            <Trash2 size={13} />
          </button>
        )}
      </div>
    );
  };

  return (
    <section className="rounded-xl border border-[#3f4147] bg-[#2b2d31] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <CalendarOff size={16} className="text-amber-400" />
          <div>
            <h3 className="text-sm font-bold text-[#f2f3f5]">
              Planned Absences &amp; Vacations
              {upcoming.length > 0 && (
                <span className="ml-2 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold tabular-nums text-amber-300">
                  {upcoming.length} upcoming
                </span>
              )}
            </h3>
            <p className="text-[11px] text-[#949ba4]">
              Let officers know ahead of time when you&apos;ll miss a raid night.
            </p>
          </div>
        </div>

        {canAdd ? (
          <button
            type="button"
            onClick={openForm}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#5865f2] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4752c4]"
          >
            <CalendarPlus size={13} />
            {showForm ? 'Close' : 'Log Absence'}
          </button>
        ) : (
          <span className="text-[11px] text-[#7c828d]">
            Sign in with Battle.net to log an absence
          </span>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-[#f23f42]/45 bg-[#f23f42]/10 px-3 py-2 text-xs text-[#fda4af]">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-lg border border-[#23a559]/45 bg-[#23a559]/10 px-3 py-2 text-xs text-[#6ee7a0]">
          {success}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="space-y-3 rounded-lg border border-[#3f4147] bg-[#1e1f22] p-3.5"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#b5bac1]">
                Character{canEdit ? ' (any member)' : ''}
              </label>
              <select
                value={selectedCharKey}
                onChange={(e) => setSelectedCharKey(e.target.value)}
                className="w-full rounded-lg border border-[#3f4147] bg-[#2b2d31] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
              >
                {myChars.length > 0 && (
                  <optgroup label="Your Characters">
                    {myChars.map((ch) => (
                      <option
                        key={`bnet:${ch.bnet_character_id}`}
                        value={`bnet:${ch.bnet_character_id}`}
                      >
                        {ch.display_name}
                      </option>
                    ))}
                  </optgroup>
                )}
                {canEdit && (
                  <optgroup label="Add on Behalf of Guild Member">
                    {sortedRaiders.map((r) => (
                      <option key={`raider:${r.id}`} value={`raider:${r.id}`}>
                        {r.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#b5bac1]">
                Start Date
              </label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => {
                  const v = e.target.value;
                  setStartDate(v);
                  if (endDate < v) setEndDate(v);
                }}
                className="w-full rounded-lg border border-[#3f4147] bg-[#2b2d31] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#b5bac1]">
                End Date
              </label>
              <input
                type="date"
                required
                min={startDate}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full rounded-lg border border-[#3f4147] bg-[#2b2d31] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <input
              type="text"
              maxLength={240}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Optional note (e.g. traveling, work shift, back Wednesday)"
              className="flex-1 rounded-lg border border-[#3f4147] bg-[#2b2d31] px-3 py-1.5 text-xs text-[#f2f3f5] placeholder-[#7c828d] focus:border-[#5865f2] focus:outline-none"
            />
            <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 text-[11px] text-[#dbdee1]">
              <input
                type="checkbox"
                checked={notifyDiscord}
                onChange={(e) => setNotifyDiscord(e.target.checked)}
                className="rounded border-[#3f4147] bg-[#2b2d31]"
              />
              <Send size={11} className="text-[#5865f2]" />
              Post to Discord
            </label>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg border border-[#3f4147] bg-[#2b2d31] px-3 py-1.5 text-xs font-medium text-[#dbdee1] hover:bg-[#383a40]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#23a559] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1e8e4c] disabled:opacity-50"
            >
              <CalendarPlus size={12} />
              {submitting ? 'Saving...' : 'Save Absence'}
            </button>
          </div>
        </form>
      )}

      {upcoming.length === 0 ? (
        <p className="rounded-lg border border-dashed border-[#3f4147] bg-[#1e1f22]/60 px-3 py-4 text-center text-xs text-[#949ba4]">
          No upcoming planned absences posted.
        </p>
      ) : (
        <div className="space-y-1.5">{upcoming.map(renderAbsenceRow)}</div>
      )}

      {past.length > 0 && (
        <div className="border-t border-[#3f4147]/60 pt-2">
          <button
            type="button"
            onClick={() => setShowPast((v) => !v)}
            className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#949ba4] hover:text-[#dbdee1]"
          >
            {showPast ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            {showPast ? 'Hide' : 'Show'} past absences ({past.length})
          </button>
          {showPast && (
            <div className="mt-2 space-y-1.5 opacity-75">
              {past.slice(0, 20).map(renderAbsenceRow)}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
