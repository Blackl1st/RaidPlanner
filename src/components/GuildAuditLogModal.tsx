import {
  Clock,
  FileText,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { rpcGetGuildAuditLog } from '../lib/communityApi';
import type { GuildAuditLogEntry } from '../types';

export interface GuildAuditLogModalProps {
  isOpen: boolean;
  guildId: string;
  guildName: string;
  officerPasscode: string;
  onClose: () => void;
}

type AuditFilter = 'all' | 'sr' | 'blp' | 'loot' | 'settings';

function getActionCategory(action: string): Exclude<AuditFilter, 'all'> {
  const key = action.toLowerCase();
  if (key.startsWith('sr_')) return 'sr';
  if (key.startsWith('blp_')) return 'blp';
  if (key.startsWith('loot_')) return 'loot';
  return 'settings';
}

function getStringDetail(
  details: Record<string, unknown>,
  keys: string[],
): string | null {
  for (const key of keys) {
    const val = details[key];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return null;
}

function formatAuditEntryMessage(entry: GuildAuditLogEntry): string {
  const actor = entry.actorName || 'Officer';
  const target = entry.targetName || '';
  const d = entry.details ?? {};

  switch (entry.action) {
    case 'sr_override': {
      const item =
        getStringDetail(d, ['item_name', 'itemName', 'item']) ?? 'an item';
      return `${actor} reserved ${item} for ${target || 'player'}`;
    }
    case 'sr_deleted': {
      const item =
        getStringDetail(d, ['item_name', 'itemName', 'item']) ?? 'an item';
      return `${actor} removed SR on ${item} for ${target || 'player'}`;
    }
    case 'blp_adjusted': {
      const fromVal = getStringDetail(d, [
        'old_bonus',
        'previous',
        'old_value',
        'from',
        'before',
      ]);
      const toVal = getStringDetail(d, [
        'new_bonus',
        'next',
        'new_value',
        'to',
        'after',
      ]);
      const reason = getStringDetail(d, ['reason', 'note']);
      const rangeText =
        fromVal !== null && toVal !== null
          ? `: ${fromVal} → ${toVal}`
          : toVal !== null
            ? `: ${toVal}`
            : '';
      return `${actor} adjusted BLP for ${target || 'player'}${rangeText}${
        reason ? ` (${reason})` : ''
      }`;
    }
    case 'loot_deleted': {
      const item =
        getStringDetail(d, ['item_name', 'itemName', 'item']) ?? 'loot item';
      const category = getStringDetail(d, ['category', 'loot_category']);
      return `${actor} removed loot ${item} from ${target || 'player'}${
        category ? ` (${category})` : ''
      }`;
    }
    case 'craft_webhook_updated': {
      return `${actor} updated craft Discord webhook`;
    }
    default: {
      const label = entry.action.replace(/_/g, ' ');
      return target ? `${actor} ${label} — ${target}` : `${actor} ${label}`;
    }
  }
}

function getCategoryBadge(category: Exclude<AuditFilter, 'all'>): {
  label: string;
  className: string;
} {
  switch (category) {
    case 'sr':
      return {
        label: 'Soft-Res',
        className: 'border-[#5865f2]/40 bg-[#5865f2]/15 text-[#c9cdfb]',
      };
    case 'blp':
      return {
        label: 'BLP',
        className: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
      };
    case 'loot':
      return {
        label: 'Loot',
        className: 'border-[#f23f42]/40 bg-[#f23f42]/15 text-[#fda4af]',
      };
    case 'settings':
      return {
        label: 'Settings',
        className: 'border-[#23a559]/40 bg-[#23a559]/15 text-[#6ee7a0]',
      };
  }
}

function formatTimestamp(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  return new Date(ms).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function GuildAuditLogModal({
  isOpen,
  guildId,
  guildName,
  officerPasscode,
  onClose,
}: GuildAuditLogModalProps) {
  const [filter, setFilter] = useState<AuditFilter>('all');
  const [refreshTick, setRefreshTick] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    entries: GuildAuditLogEntry[];
    error: string | null;
  } | null>(null);

  const requestKey = isOpen ? `${guildId}:${officerPasscode}:${refreshTick}` : '';

  useEffect(() => {
    if (!isOpen || !guildId) return;
    let cancelled = false;
    const keyAtStart = `${guildId}:${officerPasscode}:${refreshTick}`;

    rpcGetGuildAuditLog(guildId, officerPasscode, 100)
      .then((rows) => {
        if (cancelled) return;
        setResult({ key: keyAtStart, entries: rows, error: null });
      })
      .catch((err) => {
        if (cancelled) return;
        setResult({
          key: keyAtStart,
          entries: [],
          error:
            err instanceof Error
              ? err.message
              : 'Failed to load guild audit log.',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [guildId, isOpen, officerPasscode, refreshTick]);

  const loading = Boolean(isOpen && result?.key !== requestKey);
  const entries = useMemo(() => result?.entries ?? [], [result]);
  const error = result?.key === requestKey ? result.error : null;

  const filteredEntries = useMemo(() => {
    if (filter === 'all') return entries;
    return entries.filter((e) => getActionCategory(e.action) === filter);
  }, [entries, filter]);

  const counts = useMemo(() => {
    const c = { all: entries.length, sr: 0, blp: 0, loot: 0, settings: 0 };
    for (const e of entries) {
      c[getActionCategory(e.action)] += 1;
    }
    return c;
  }, [entries]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-3 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[calc(100vh-2rem)] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#3f4147] bg-[#2b2d31] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#3f4147] px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <h3 className="flex items-center gap-2 truncate text-sm font-bold text-[#f2f3f5]">
              <FileText size={16} className="shrink-0 text-[#5865f2]" />
              <span className="truncate">{guildName} · Audit Log</span>
            </h3>
            <p className="mt-0.5 text-[11px] text-[#949ba4]">
              Officer-only record of soft-reserve overrides, BLP edits, loot removals, and settings changes.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              disabled={loading}
              onClick={() => setRefreshTick((t) => t + 1)}
              className="inline-flex items-center gap-1 rounded border border-[#3f4147] bg-[#313338] px-2.5 py-1 text-[11px] font-medium text-[#dbdee1] hover:bg-[#383a40] hover:text-white disabled:opacity-50"
            >
              <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
              Refresh
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close audit log"
              className="rounded p-1.5 text-[#949ba4] hover:bg-[#313338] hover:text-[#f2f3f5]"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Filter Pills */}
        <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-[#3f4147] bg-[#1e1f22]/60 px-4 py-2.5 sm:px-5">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'sr', label: 'Soft-Res' },
              { id: 'blp', label: 'BLP' },
              { id: 'loot', label: 'Loot' },
              { id: 'settings', label: 'Settings' },
            ] as Array<{ id: AuditFilter; label: string }>
          ).map((pill) => {
            const active = filter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilter(pill.id)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  active
                    ? 'border-[#5865f2] bg-[#5865f2]/20 text-white'
                    : 'border-[#3f4147] bg-[#1e1f22] text-[#949ba4] hover:text-[#dbdee1]'
                }`}
              >
                <span>{pill.label}</span>
                <span className="rounded-full bg-black/25 px-1.5 text-[10px] tabular-nums">
                  {counts[pill.id]}
                </span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-[#949ba4]">
              <RefreshCw size={14} className="animate-spin text-[#5865f2]" />
              Loading audit log...
            </div>
          ) : error ? (
            <div className="flex items-start gap-2 rounded-lg border border-[#f23f42]/45 bg-[#f23f42]/10 px-3.5 py-3 text-xs text-[#fda4af]">
              <ShieldAlert size={15} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          ) : filteredEntries.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#3f4147] bg-[#1e1f22]/50 p-10 text-center text-xs text-[#949ba4]">
              No audit log entries found{filter !== 'all' ? ' for this category' : ''}.
            </div>
          ) : (
            <div className="divide-y divide-[#3f4147]/60 overflow-hidden rounded-xl border border-[#3f4147] bg-[#1e1f22]">
              {filteredEntries.map((entry) => {
                const cat = getActionCategory(entry.action);
                const badge = getCategoryBadge(cat);
                return (
                  <div
                    key={entry.id}
                    className="flex flex-col gap-1.5 px-3.5 py-2.5 hover:bg-[#2b2d31]/50 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
                  >
                    <div className="flex min-w-0 items-start gap-2.5 sm:items-center">
                      <span
                        className={`mt-0.5 shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold sm:mt-0 ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                      <span className="text-xs leading-snug text-[#f2f3f5]">
                        {formatAuditEntryMessage(entry)}
                      </span>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 pl-14 text-[11px] tabular-nums text-[#949ba4] sm:pl-0">
                      <Clock size={10} />
                      {formatTimestamp(entry.createdAt)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
