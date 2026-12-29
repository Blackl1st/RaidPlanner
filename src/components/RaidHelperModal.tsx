import { Calendar, CheckCircle2, Link2, RefreshCw, Search, Unlink, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { WOW_CLASSES } from '../data/wowForever';
import type {
  DiscordUserLink,
  Raider,
  RaidHelperEventData,
  RaidHelperSignupStatus,
} from '../types';

interface RaidHelperModalProps {
  isOpen: boolean;
  presetName: string;
  canEdit: boolean;
  eventId: string | null;
  eventData: RaidHelperEventData | null;
  raiders: Raider[];
  discordLinks: DiscordUserLink[];
  hasApiKey: boolean;
  onSync: (eventId: string) => Promise<void>;
  onLinkDiscordUser: (
    discordUserId: string,
    raiderId: string | null,
    discordName: string,
  ) => Promise<void>;
  onClose: () => void;
}

const STATUS_META: Record<
  RaidHelperSignupStatus,
  { label: string; className: string; order: number }
> = {
  confirmed: {
    label: 'Confirmed',
    className: 'border-[#23a559]/40 bg-[#23a559]/15 text-[#6ee7a0]',
    order: 0,
  },
  late: {
    label: 'Late',
    className: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    order: 1,
  },
  tentative: {
    label: 'Tentative',
    className: 'border-[#5865f2]/45 bg-[#5865f2]/15 text-[#c9cdfb]',
    order: 2,
  },
  bench: {
    label: 'Bench',
    className: 'border-[#2d2f36] bg-[#25272d] text-[#b5bac1]',
    order: 3,
  },
  absent: {
    label: 'Absent',
    className: 'border-[#f23f42]/45 bg-[#f23f42]/15 text-[#fda4af]',
    order: 4,
  },
};

export function RaidHelperModal({
  isOpen,
  presetName,
  canEdit,
  eventId,
  eventData,
  raiders,
  discordLinks,
  hasApiKey,
  onSync,
  onLinkDiscordUser,
  onClose,
}: RaidHelperModalProps) {
  const [eventInput, setEventInput] = useState(eventId ?? '');
  const [syncing, setSyncing] = useState(false);
  const [savingUserId, setSavingUserId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<'all' | 'unmatched' | RaidHelperSignupStatus>('all');
  const [search, setSearch] = useState('');

  const linkByDiscordId = useMemo(
    () => new Map(discordLinks.map((l) => [l.discord_user_id, l.raider_id])),
    [discordLinks],
  );
  const raiderById = useMemo(() => new Map(raiders.map((r) => [r.id, r])), [raiders]);
  const sortedRaiders = useMemo(
    () => [...raiders].sort((a, b) => a.name.localeCompare(b.name)),
    [raiders],
  );

  const signups = useMemo(() => eventData?.signups ?? [], [eventData]);

  const counts = useMemo(() => {
    const c = {
      confirmed: 0,
      late: 0,
      tentative: 0,
      bench: 0,
      absent: 0,
      unmatched: 0,
    };
    for (const s of signups) {
      c[s.status] += 1;
      if (!linkByDiscordId.has(s.userId)) c.unmatched += 1;
    }
    return c;
  }, [signups, linkByDiscordId]);

  const filteredSignups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...signups]
      .filter((s) => {
        const matchedId = linkByDiscordId.get(s.userId);
        const matchedRaider = matchedId ? raiderById.get(matchedId) : undefined;
        if (filterMode === 'unmatched' && matchedRaider) return false;
        if (
          filterMode !== 'all' &&
          filterMode !== 'unmatched' &&
          s.status !== filterMode
        ) {
          return false;
        }
        if (q) {
          return (
            s.name.toLowerCase().includes(q) ||
            s.specName.toLowerCase().includes(q) ||
            s.className.toLowerCase().includes(q) ||
            (matchedRaider?.name.toLowerCase().includes(q) ?? false)
          );
        }
        return true;
      })
      .sort((a, b) => {
        const aUnmatched = linkByDiscordId.has(a.userId) ? 1 : 0;
        const bUnmatched = linkByDiscordId.has(b.userId) ? 1 : 0;
        if (aUnmatched !== bUnmatched) return aUnmatched - bUnmatched;
        return (
          STATUS_META[a.status].order - STATUS_META[b.status].order ||
          a.name.localeCompare(b.name)
        );
      });
  }, [signups, filterMode, search, linkByDiscordId, raiderById]);

  if (!isOpen) return null;

  const handleSync = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = eventInput.trim() || eventId || '';
    if (!target) {
      setError('Paste a Raid-Helper Event ID or URL (Discord message ID).');
      return;
    }
    setError(null);
    setSyncing(true);
    try {
      await onSync(target);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to sync Raid-Helper signups.');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-3 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[calc(100vh-1.5rem)] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[#2d2f36] bg-[#1e1f22] shadow-2xl sm:max-h-[calc(100vh-2rem)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#2d2f36] px-5 py-3.5">
          <div className="min-w-0">
            <h3 className="flex items-center gap-2 text-sm font-bold text-[#f2f3f5]">
              <Calendar size={16} className="text-[#5865f2]" />
              Raid-Helper Signups · {presetName}
            </h3>
            <p className="mt-0.5 text-[11px] text-[#949ba4]">
              Match each Discord user once — saved permanently by Discord ID for future raids.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#949ba4] hover:bg-[#25272d] hover:text-[#f2f3f5]"
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {canEdit && (
            <form onSubmit={(e) => void handleSync(e)} className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={eventInput}
                  onChange={(e) => setEventInput(e.target.value)}
                  placeholder="Paste Raid-Helper Event ID or URL (Discord message ID)"
                  className="min-w-[220px] flex-1 rounded-md border border-[#2d2f36] bg-[#141517] px-3 py-2 text-xs text-[#f2f3f5] placeholder-[#949ba4] focus:border-[#5865f2] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={syncing}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#5865f2] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#4752c4] disabled:opacity-50"
                >
                  <RefreshCw size={13} className={syncing ? 'animate-spin' : ''} />
                  {syncing ? 'Syncing...' : eventData ? 'Re-sync' : 'Sync Signups'}
                </button>
              </div>
              {!hasApiKey && (
                <p className="text-[11px] text-[#949ba4]">
                  Optional: If your server requires an API key, add it in{' '}
                  <strong>Settings &amp; Sync → Integrations → Raid-Helper</strong>.
                </p>
              )}
            </form>
          )}

          {error && (
            <div className="rounded-lg border border-[#f23f42]/45 bg-[#f23f42]/10 px-3 py-2 text-xs text-[#fda4af]">
              {error}
            </div>
          )}

          {eventData && (
            <>
              {/* Event summary & filter pills */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#2d2f36] bg-[#141517] px-3.5 py-2.5 text-xs">
                <div className="min-w-0">
                  <div className="truncate font-semibold text-[#f2f3f5]">
                    {eventData.title}
                  </div>
                  <div className="text-[11px] text-[#949ba4]">
                    {eventData.startTime
                      ? `${new Date(eventData.startTime).toLocaleString()} · `
                      : ''}
                    Synced {new Date(eventData.syncedAt).toLocaleTimeString()}
                  </div>
                </div>
                <span className="rounded-full bg-[#1e1f22] px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-[#dbdee1]">
                  {signups.length} total signups
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setFilterMode('all')}
                  className={`rounded-full border px-2.5 py-1 font-medium ${
                    filterMode === 'all'
                      ? 'border-[#5865f2] bg-[#5865f2]/20 text-[#f2f3f5]'
                      : 'border-[#2d2f36] bg-[#141517] text-[#949ba4] hover:text-[#dbdee1]'
                  }`}
                >
                  All ({signups.length})
                </button>
                {counts.unmatched > 0 && (
                  <button
                    type="button"
                    onClick={() => setFilterMode('unmatched')}
                    className={`rounded-full border px-2.5 py-1 font-semibold ${
                      filterMode === 'unmatched'
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                    }`}
                  >
                    Unmatched ({counts.unmatched})
                  </button>
                )}
                {(['confirmed', 'late', 'tentative', 'bench', 'absent'] as RaidHelperSignupStatus[]).map(
                  (st) =>
                    counts[st] > 0 && (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setFilterMode(st)}
                        className={`rounded-full border px-2.5 py-1 font-medium ${
                          filterMode === st
                            ? STATUS_META[st].className
                            : 'border-[#2d2f36] bg-[#141517] text-[#949ba4] hover:text-[#dbdee1]'
                        }`}
                      >
                        {STATUS_META[st].label} ({counts[st]})
                      </button>
                    ),
                )}
              </div>

              <div className="relative">
                <Search
                  size={13}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#949ba4]"
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter by Discord name, spec, or matched character..."
                  className="w-full rounded-md border border-[#2d2f36] bg-[#141517] py-1.5 pl-8 pr-3 text-xs text-[#f2f3f5] placeholder-[#949ba4] focus:border-[#5865f2] focus:outline-none"
                />
              </div>

              {/* Signups & One-Time Matching List */}
              <div className="divide-y divide-[#2d2f36]/70 overflow-hidden rounded-lg border border-[#2d2f36] bg-[#141517]">
                {filteredSignups.length === 0 ? (
                  <p className="px-4 py-8 text-center text-xs text-[#949ba4]">
                    No signups match this filter.
                  </p>
                ) : (
                  filteredSignups.map((s) => {
                    const matchedId = linkByDiscordId.get(s.userId) ?? '';
                    const matchedRaider = matchedId ? raiderById.get(matchedId) : undefined;
                    const stMeta = STATUS_META[s.status];
                    const busy = savingUserId === s.userId;

                    return (
                      <div
                        key={s.userId}
                        className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-xs hover:bg-[#1e1f22]/50"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <span
                            className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${stMeta.className}`}
                          >
                            {stMeta.label}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="truncate font-semibold text-[#f2f3f5]">
                                {s.name}
                              </span>
                              {s.specName &&
                                s.status !== 'absent' &&
                                s.status !== 'bench' &&
                                s.status !== 'tentative' && (
                                  <span className="text-[11px] text-[#949ba4]">
                                    {s.specName} {s.className}
                                  </span>
                                )}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {matchedRaider && (
                            <span
                              className="inline-flex items-center gap-1 text-[11px] font-semibold"
                              style={{ color: WOW_CLASSES[matchedRaider.classId].color }}
                            >
                              <CheckCircle2 size={12} className="text-[#23a559]" />
                              {matchedRaider.name}
                            </span>
                          )}

                          {canEdit ? (
                            <div className="flex items-center gap-1">
                              <select
                                value={matchedRaider ? matchedRaider.id : ''}
                                disabled={busy}
                                onChange={async (e) => {
                                  const nextId = e.target.value || null;
                                  setError(null);
                                  setSavingUserId(s.userId);
                                  try {
                                    await onLinkDiscordUser(s.userId, nextId, s.name);
                                  } catch (err) {
                                    setError(
                                      err instanceof Error
                                        ? err.message
                                        : 'Failed to save Discord match.',
                                    );
                                  } finally {
                                    setSavingUserId(null);
                                  }
                                }}
                                style={{ colorScheme: 'dark' }}
                                className={`w-44 rounded border bg-[#1e1f22] px-2 py-1 text-[11px] text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none disabled:opacity-50 ${
                                  matchedRaider ? 'border-[#2d2f36]' : 'border-amber-500/60'
                                }`}
                              >
                                <option value="" className="bg-[#1e1f22] text-[#b5bac1]">
                                  {matchedRaider ? '— Unlink —' : 'Match character...'}
                                </option>
                                {sortedRaiders.map((r) => (
                                  <option
                                    key={r.id}
                                    value={r.id}
                                    className="bg-[#1e1f22] text-[#f2f3f5]"
                                  >
                                    {r.name}
                                    {r.alias ? ` (${r.alias})` : ''}
                                  </option>
                                ))}
                              </select>
                              {matchedRaider && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={async () => {
                                    setSavingUserId(s.userId);
                                    try {
                                      await onLinkDiscordUser(s.userId, null, s.name);
                                    } finally {
                                      setSavingUserId(null);
                                    }
                                  }}
                                  className="rounded p-1 text-[#949ba4] hover:bg-[#25272d] hover:text-[#fda4af]"
                                  title="Unlink Discord user"
                                >
                                  <Unlink size={12} />
                                </button>
                              )}
                            </div>
                          ) : (
                            !matchedRaider && (
                              <span className="inline-flex items-center gap-1 text-[11px] text-[#949ba4]">
                                <Link2 size={11} /> Unmatched
                              </span>
                            )
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
