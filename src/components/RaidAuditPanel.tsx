import {
  Award,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  ExternalLink,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { WOW_CLASSES } from '../data/wowForever';
import type {
  BlpBalance,
  CharacterAudit,
  EquippedItemSummary,
  Raider,
  WowClassId,
} from '../types';

export interface RaidAuditPanelProps {
  audits: CharacterAudit[];
  raiders: Raider[];
  blpBalances: BlpBalance[];
  canEdit: boolean;
  syncing: boolean;
  syncMessage: string | null;
  syncError: string | null;
  onSyncAudits: () => void;
  onSelectRaider?: (raider: Raider) => void;
}

type AuditFilter = 'all' | 'missing_enchants' | 'not_ony' | 'inactive_7d';
type AuditSort = 'name' | 'missing_enchants' | 'ilvl' | 'last_login';

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const MIN_MS = 60 * 1000;

const CORE_ENCHANT_SLOT_KEYS = new Set([
  'back',
  'cloak',
  'chest',
  'wrist',
  'wrists',
  'bracer',
  'bracers',
  'hands',
  'gloves',
  'feet',
  'boots',
  'main_hand',
  'main hand',
  'mainhand',
]);

function toMatchKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function getClassColor(classId: WowClassId | null | undefined): string {
  if (!classId) return '#f2f3f5';
  return WOW_CLASSES[classId]?.color ?? '#f2f3f5';
}

function getQualityColor(quality: string): string {
  switch (quality.trim().toUpperCase()) {
    case 'LEGENDARY':
      return '#ff8000';
    case 'EPIC':
      return '#a335ee';
    case 'RARE':
      return '#3b9eff';
    case 'UNCOMMON':
      return '#4ade80';
    case 'COMMON':
      return '#f2f3f5';
    case 'POOR':
      return '#949ba4';
    case 'HEIRLOOM':
    case 'ARTIFACT':
      return '#e6cc80';
    default:
      return '#dbdee1';
  }
}

function isCoreEnchantSlot(item: EquippedItemSummary, missingSet: Set<string>): boolean {
  const slotKey = item.slot.trim().toLowerCase();
  const labelKey = item.slotLabel.trim().toLowerCase();
  return (
    CORE_ENCHANT_SLOT_KEYS.has(slotKey) ||
    CORE_ENCHANT_SLOT_KEYS.has(labelKey) ||
    missingSet.has(slotKey) ||
    missingSet.has(labelKey)
  );
}

function formatSlotPill(raw: string): string {
  const key = raw.trim().toLowerCase().replace(/_/g, ' ');
  switch (key) {
    case 'back':
    case 'cloak':
      return 'Back';
    case 'chest':
      return 'Chest';
    case 'wrist':
    case 'wrists':
    case 'bracer':
    case 'bracers':
      return 'Wrist';
    case 'hands':
    case 'gloves':
      return 'Hands';
    case 'feet':
    case 'boots':
      return 'Feet';
    case 'main hand':
    case 'mainhand':
      return 'Main Hand';
    default:
      return raw
        .trim()
        .replace(/_/g, ' ')
        .replace(/\b\w/g, (ch) => ch.toUpperCase());
  }
}

function formatRelativeLogin(
  iso: string | null,
  nowMs: number,
): { label: string; ms: number | null; isInactive7d: boolean; isInactive14d: boolean } {
  if (!iso) {
    return { label: '—', ms: null, isInactive7d: false, isInactive14d: false };
  }
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) {
    return { label: '—', ms: null, isInactive7d: false, isInactive14d: false };
  }
  const diff = Math.max(0, nowMs - ms);
  if (diff < HOUR_MS) {
    const mins = Math.max(1, Math.floor(diff / MIN_MS));
    return { label: `${mins}m ago`, ms, isInactive7d: false, isInactive14d: false };
  }
  if (diff < DAY_MS) {
    const hrs = Math.floor(diff / HOUR_MS);
    return { label: `${hrs}h ago`, ms, isInactive7d: false, isInactive14d: false };
  }
  const days = Math.floor(diff / DAY_MS);
  return {
    label: `${days}d ago`,
    ms,
    isInactive7d: diff > 7 * DAY_MS,
    isInactive14d: diff > 14 * DAY_MS,
  };
}

function formatLastSynced(audits: CharacterAudit[]): string | null {
  let latest = 0;
  for (const a of audits) {
    if (!a.syncedAt) continue;
    const ms = Date.parse(a.syncedAt);
    if (!Number.isNaN(ms) && ms > latest) latest = ms;
  }
  if (!latest) return null;
  return new Date(latest).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

interface CharacterAvatarProps {
  name: string;
  avatarUrl: string | null;
  classId: WowClassId | null;
}

function CharacterAvatar({ name, avatarUrl, classId }: CharacterAvatarProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const classColor = getClassColor(classId);
  const initial = (name.trim().charAt(0) || '?').toUpperCase();

  if (avatarUrl && failedUrl !== avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        onError={() => setFailedUrl(avatarUrl)}
        className="h-8 w-8 shrink-0 rounded-lg border border-[#3f4147] bg-[#1e1f22] object-cover"
        loading="lazy"
      />
    );
  }

  return (
    <div
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#3f4147] bg-[#1e1f22] text-xs font-bold"
      style={{ color: classColor }}
      aria-hidden="true"
    >
      <span
        className="flex h-5 w-5 items-center justify-center rounded-full"
        style={{ backgroundColor: `${classColor}22` }}
      >
        {initial}
      </span>
    </div>
  );
}

interface EnrichedAuditRow {
  key: string;
  audit: CharacterAudit;
  raider: Raider | null;
  classId: WowClassId | null;
  className: string;
  onyAttuned: boolean;
  blp: number;
  login: {
    label: string;
    ms: number | null;
    isInactive7d: boolean;
    isInactive14d: boolean;
  };
}

export function RaidAuditPanel({
  audits,
  raiders,
  blpBalances,
  canEdit,
  syncing,
  syncMessage,
  syncError,
  onSyncAudits,
  onSelectRaider,
}: RaidAuditPanelProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<AuditFilter>('all');
  const [sortBy, setSortBy] = useState<AuditSort>('name');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [nowMs] = useState(() => Date.now());

  const lastSyncedLabel = useMemo(() => formatLastSynced(audits), [audits]);

  const enrichedRows = useMemo<EnrichedAuditRow[]>(() => {
    const raiderByBnetId = new Map<number, Raider>();
    const raiderByKey = new Map<string, Raider>();
    for (const r of raiders) {
      if (r.bnetCharacterId && r.bnetCharacterId > 0) {
        raiderByBnetId.set(r.bnetCharacterId, r);
      }
      const key = toMatchKey(r.name);
      if (key && !raiderByKey.has(key)) raiderByKey.set(key, r);
    }

    const blpByBnetId = new Map<number, number>();
    const blpByKey = new Map<string, number>();
    for (const b of blpBalances) {
      if (b.bnetCharacterId > 0) blpByBnetId.set(b.bnetCharacterId, b.bonusRoll);
      const slugKey = toMatchKey(b.characterSlug);
      const nameKey = toMatchKey(b.characterName);
      if (slugKey && !blpByKey.has(slugKey)) blpByKey.set(slugKey, b.bonusRoll);
      if (nameKey && !blpByKey.has(nameKey)) blpByKey.set(nameKey, b.bonusRoll);
    }

    return audits.map((audit) => {
      const slugKey = toMatchKey(audit.characterSlug);
      const nameKey = toMatchKey(audit.characterName);
      const raider =
        (audit.bnetCharacterId > 0 ? raiderByBnetId.get(audit.bnetCharacterId) : undefined) ??
        (slugKey ? raiderByKey.get(slugKey) : undefined) ??
        (nameKey ? raiderByKey.get(nameKey) : undefined) ??
        null;

      const blp =
        (audit.bnetCharacterId > 0 ? blpByBnetId.get(audit.bnetCharacterId) : undefined) ??
        (slugKey ? blpByKey.get(slugKey) : undefined) ??
        (nameKey ? blpByKey.get(nameKey) : undefined) ??
        0;

      const classId = raider?.classId ?? null;
      const className = classId ? WOW_CLASSES[classId].name : '';

      return {
        key: `${audit.bnetCharacterId || 0}:${audit.characterSlug || nameKey}`,
        audit,
        raider,
        classId,
        className,
        onyAttuned: Boolean(raider?.onyAttuned),
        blp,
        login: formatRelativeLogin(audit.lastLoginAt, nowMs),
      };
    });
  }, [audits, blpBalances, nowMs, raiders]);

  const summary = useMemo(() => {
    let fullyEnchanted = 0;
    let missingEnchants = 0;
    let onyAttuned = 0;
    let inactive7d = 0;

    for (const row of enrichedRows) {
      if (row.audit.missingEnchants.length === 0) {
        fullyEnchanted += 1;
      } else {
        missingEnchants += 1;
      }
      if (row.onyAttuned) onyAttuned += 1;
      if (row.login.isInactive7d) inactive7d += 1;
    }

    return {
      total: enrichedRows.length,
      fullyEnchanted,
      missingEnchants,
      onyAttuned,
      notOnyAttuned: enrichedRows.length - onyAttuned,
      inactive7d,
    };
  }, [enrichedRows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = enrichedRows.filter((row) => {
      if (activeFilter === 'missing_enchants' && row.audit.missingEnchants.length === 0) {
        return false;
      }
      if (activeFilter === 'not_ony' && row.onyAttuned) {
        return false;
      }
      if (activeFilter === 'inactive_7d' && !row.login.isInactive7d) {
        return false;
      }
      if (q) {
        const hit =
          row.audit.characterName.toLowerCase().includes(q) ||
          (row.raider?.alias?.toLowerCase().includes(q) ?? false) ||
          row.className.toLowerCase().includes(q) ||
          row.audit.raceName.toLowerCase().includes(q) ||
          row.audit.missingEnchants.some((slot) =>
            formatSlotPill(slot).toLowerCase().includes(q),
          );
        if (!hit) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case 'missing_enchants':
          return (
            b.audit.missingEnchants.length - a.audit.missingEnchants.length ||
            a.audit.characterName.localeCompare(b.audit.characterName)
          );
        case 'ilvl': {
          const aVal = a.audit.averageItemLevel ?? -1;
          const bVal = b.audit.averageItemLevel ?? -1;
          return bVal - aVal || a.audit.characterName.localeCompare(b.audit.characterName);
        }
        case 'last_login': {
          // Oldest / most inactive first when sorting by last login (null last)
          const aMs = a.login.ms ?? Number.MAX_SAFE_INTEGER;
          const bMs = b.login.ms ?? Number.MAX_SAFE_INTEGER;
          return aMs - bMs || a.audit.characterName.localeCompare(b.audit.characterName);
        }
        case 'name':
        default:
          return a.audit.characterName.localeCompare(b.audit.characterName);
      }
    });
  }, [activeFilter, enrichedRows, searchQuery, sortBy]);

  if (audits.length === 0) {
    return (
      <div className="space-y-3">
        {syncMessage && (
          <div className="rounded-lg border border-[#23a559]/40 bg-[#23a559]/10 px-3 py-2 text-xs text-[#6ee7a0]">
            {syncMessage}
          </div>
        )}
        {syncError && (
          <div className="rounded-lg border border-[#f23f42]/40 bg-[#f23f42]/10 px-3 py-2 text-xs text-[#fda4af]">
            {syncError}
          </div>
        )}
        <div className="rounded-xl border border-dashed border-[#3f4147] bg-[#2b2d31]/60 p-10 text-center">
          <Shield size={28} className="mx-auto mb-2.5 text-[#5865f2]" />
          <p className="text-sm font-semibold text-[#f2f3f5]">
            No raid readiness audits synced yet
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs text-[#949ba4]">
            Gear audits, enchant checks, item levels, last login timestamps, and in-game portraits
            sync automatically from Battle.net.
            {canEdit ? ' Click Sync Audit below to pull them right away.' : ''}
          </p>
          {canEdit && (
            <button
              type="button"
              disabled={syncing}
              onClick={onSyncAudits}
              className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-[#5865f2] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#4752c4] disabled:opacity-50"
            >
              <RefreshCw size={13} className={syncing ? 'animate-spin' : ''} />
              {syncing ? 'Syncing Audit...' : 'Sync Audit'}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Top Summary Strip + Officer Sync */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-stretch">
        <div className="grid flex-1 grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl border border-[#3f4147] bg-[#2b2d31] px-3.5 py-2.5">
            <div className="flex items-center justify-between gap-2 text-[11px] text-[#949ba4]">
              <span>Audited</span>
              {lastSyncedLabel && (
                <span className="truncate text-[10px] text-[#7c828d]">{lastSyncedLabel}</span>
              )}
            </div>
            <div className="mt-0.5 text-xl font-bold tabular-nums text-[#f2f3f5]">
              {summary.total}
            </div>
          </div>

          <div className="rounded-xl border border-[#23a559]/35 bg-[#23a559]/10 px-3.5 py-2.5">
            <div className="flex items-center gap-1.5 text-[11px] text-[#86efac]">
              <Sparkles size={12} />
              Fully Enchanted
            </div>
            <div className="mt-0.5 text-xl font-bold tabular-nums text-[#6ee7a0]">
              {summary.fullyEnchanted}
            </div>
          </div>

          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5">
            <div className="flex items-center gap-1.5 text-[11px] text-amber-200">
              <ShieldAlert size={12} />
              Missing Enchants
            </div>
            <div className="mt-0.5 text-xl font-bold tabular-nums text-amber-300">
              {summary.missingEnchants}
            </div>
          </div>

          <div className="rounded-xl border border-[#3f4147] bg-[#2b2d31] px-3.5 py-2.5">
            <div className="flex items-center gap-1.5 text-[11px] text-[#949ba4]">
              <Shield size={12} className="text-sky-400" />
              Ony Attuned
            </div>
            <div className="mt-0.5 text-xl font-bold tabular-nums text-[#f2f3f5]">
              {summary.onyAttuned}
              <span className="ml-1 text-xs font-medium text-[#7c828d]">
                / {summary.total}
              </span>
            </div>
          </div>
        </div>

        {canEdit && (
          <div className="flex items-center lg:justify-end">
            <button
              type="button"
              disabled={syncing}
              onClick={onSyncAudits}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#5865f2] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#4752c4] disabled:opacity-50 lg:h-full lg:w-auto lg:min-w-[132px]"
            >
              <RefreshCw size={13} className={syncing ? 'animate-spin' : ''} />
              {syncing ? 'Syncing...' : 'Sync Audit'}
            </button>
          </div>
        )}
      </div>

      {/* Feedback Banners */}
      {syncMessage && (
        <div className="rounded-lg border border-[#23a559]/40 bg-[#23a559]/10 px-3 py-2 text-xs text-[#6ee7a0]">
          {syncMessage}
        </div>
      )}
      {syncError && (
        <div className="rounded-lg border border-[#f23f42]/40 bg-[#f23f42]/10 px-3 py-2 text-xs text-[#fda4af]">
          {syncError}
        </div>
      )}

      {/* Search, Filter Pills & Sort Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[#3f4147] bg-[#2b2d31] p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1 sm:w-60 sm:flex-none">
            <Search
              size={13}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#949ba4]"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search character, class, slot..."
              className="w-full rounded-lg border border-[#3f4147] bg-[#1e1f22] py-1.5 pl-8 pr-7 text-xs text-[#f2f3f5] placeholder-[#7c828d] focus:border-[#5865f2] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-[#949ba4] hover:text-white"
              >
                <X size={12} />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { id: 'all', label: 'All', count: summary.total },
                {
                  id: 'missing_enchants',
                  label: 'Missing Enchants',
                  count: summary.missingEnchants,
                },
                { id: 'not_ony', label: 'Not Ony Attuned', count: summary.notOnyAttuned },
                { id: 'inactive_7d', label: 'Inactive 7d+', count: summary.inactive7d },
              ] as Array<{ id: AuditFilter; label: string; count: number }>
            ).map((pill) => {
              const isActive = activeFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setActiveFilter(pill.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    isActive
                      ? 'border-[#5865f2] bg-[#5865f2]/20 text-white'
                      : 'border-[#3f4147] bg-[#1e1f22] text-[#b5bac1] hover:border-[#5865f2]/50 hover:text-white'
                  }`}
                >
                  <span>{pill.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.25 text-[10px] tabular-nums ${
                      isActive ? 'bg-[#5865f2]/35 text-white' : 'bg-[#2b2d31] text-[#949ba4]'
                    }`}
                  >
                    {pill.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="text-[11px] text-[#949ba4]">Sort</span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as AuditSort)}
            style={{ colorScheme: 'dark' }}
            className="rounded-lg border border-[#3f4147] bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
          >
            <option value="name">Name</option>
            <option value="missing_enchants">Missing Enchants</option>
            <option value="ilvl">Avg iLvl</option>
            <option value="last_login">Last Login</option>
          </select>
        </div>
      </div>

      {/* Audit Table */}
      <div className="overflow-hidden rounded-xl border border-[#3f4147] bg-[#2b2d31]">
        {filteredRows.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#949ba4]">
            No characters match your current search or filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[760px]">
              {/* Header */}
              <div className="grid grid-cols-[minmax(200px,1.5fr)_72px_minmax(220px,2fr)_56px_100px_68px] items-center gap-3 border-b border-[#3f4147] bg-[#1e1f22] px-4 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-[#949ba4]">
                <span>Character</span>
                <span className="text-right">iLvl</span>
                <span>Enchants</span>
                <span className="text-center">Ony</span>
                <span className="text-right">Last Login</span>
                <span className="text-right">BLP</span>
              </div>

              {/* Rows */}
              <div className="divide-y divide-[#3f4147]/50">
                {filteredRows.map((row) => {
                  const isExpanded = expandedKey === row.key;
                  const classColor = getClassColor(row.classId);
                  const missingList = row.audit.missingEnchants;
                  const missingSet = new Set(
                    missingList.map((s) => s.trim().toLowerCase()),
                  );
                  const clickableName = Boolean(row.raider && onSelectRaider);

                  return (
                    <div key={row.key}>
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => setExpandedKey(isExpanded ? null : row.key)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setExpandedKey(isExpanded ? null : row.key);
                          }
                        }}
                        className={`grid cursor-pointer grid-cols-[minmax(200px,1.5fr)_72px_minmax(220px,2fr)_56px_100px_68px] items-center gap-3 px-4 py-2.5 text-xs transition-colors ${
                          isExpanded ? 'bg-[#313338]' : 'hover:bg-[#313338]/70'
                        }`}
                      >
                        {/* Character */}
                        <div className="flex min-w-0 items-center gap-2.5">
                          {isExpanded ? (
                            <ChevronDown size={14} className="shrink-0 text-[#8ea1e1]" />
                          ) : (
                            <ChevronRight size={14} className="shrink-0 text-[#7c828d]" />
                          )}
                          <CharacterAvatar
                            name={row.audit.characterName}
                            avatarUrl={row.audit.avatarUrl}
                            classId={row.classId}
                          />
                          <div className="min-w-0">
                            {clickableName ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (row.raider && onSelectRaider) {
                                    onSelectRaider(row.raider);
                                  }
                                }}
                                className="truncate font-semibold hover:underline"
                                style={{ color: classColor }}
                              >
                                {row.audit.characterName}
                              </button>
                            ) : (
                              <span
                                className="block truncate font-semibold"
                                style={{ color: classColor }}
                              >
                                {row.audit.characterName}
                              </span>
                            )}
                            <div className="truncate text-[10px] text-[#949ba4]">
                              {[row.audit.raceName, row.className]
                                .filter(Boolean)
                                .join(' ')}
                              {row.raider?.alias ? ` · ${row.raider.alias}` : ''}
                            </div>
                          </div>
                        </div>

                        {/* Avg iLvl */}
                        <div className="text-right font-mono text-xs font-semibold tabular-nums text-[#f2f3f5]">
                          {row.audit.averageItemLevel !== null
                            ? row.audit.averageItemLevel.toFixed(1)
                            : '—'}
                        </div>

                        {/* Enchants */}
                        <div className="flex flex-wrap items-center gap-1">
                          {missingList.length === 0 ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-[#23a559]/40 bg-[#23a559]/15 px-2 py-0.5 text-[11px] font-semibold text-[#6ee7a0]">
                              <Check size={11} />
                              All Enchants
                            </span>
                          ) : (
                            missingList.map((slot) => (
                              <span
                                key={`${row.key}-${slot}`}
                                className="inline-flex items-center rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200"
                              >
                                {formatSlotPill(slot)}
                              </span>
                            ))
                          )}
                        </div>

                        {/* Ony */}
                        <div className="flex justify-center">
                          {row.onyAttuned ? (
                            <span
                              className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-[#23a559]/45 bg-[#23a559]/15 text-[#6ee7a0]"
                              title="Onyxia Attuned"
                            >
                              <Check size={11} />
                            </span>
                          ) : (
                            <span
                              className="text-xs font-medium text-[#7c828d]"
                              title="Not Onyxia Attuned"
                            >
                              —
                            </span>
                          )}
                        </div>

                        {/* Last Login */}
                        <div
                          className={`flex items-center justify-end gap-1 tabular-nums text-[11px] font-medium ${
                            row.login.isInactive14d
                              ? 'text-[#fda4af]'
                              : row.login.isInactive7d
                                ? 'text-amber-300'
                                : 'text-[#b5bac1]'
                          }`}
                          title={
                            row.audit.lastLoginAt
                              ? new Date(row.audit.lastLoginAt).toLocaleString()
                              : 'Unknown'
                          }
                        >
                          {row.login.isInactive7d && <Clock size={11} />}
                          <span>{row.login.label}</span>
                        </div>

                        {/* BLP */}
                        <div className="flex justify-end">
                          {row.blp > 0 ? (
                            <span className="inline-flex items-center gap-0.5 rounded-full border border-purple-500/45 bg-purple-500/20 px-2 py-0.5 text-[10px] font-bold tabular-nums text-purple-200">
                              <Award size={10} />+{row.blp}
                            </span>
                          ) : (
                            <span className="text-[11px] text-[#5a5e66]">—</span>
                          )}
                        </div>
                      </div>

                      {/* Expanded Equipped Gear Summary */}
                      {isExpanded && (
                        <div className="border-t border-[#3f4147]/50 bg-[#1e1f22]/90 px-4 py-3.5 sm:pl-12">
                          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#949ba4]">
                              Equipped Gear — {row.audit.characterName}
                            </span>
                            <span className="text-[10px] text-[#7c828d]">
                              {row.audit.equippedSummary.length} slot
                              {row.audit.equippedSummary.length === 1 ? '' : 's'} synced
                            </span>
                          </div>

                          {row.audit.equippedSummary.length === 0 ? (
                            <div className="rounded-lg border border-dashed border-[#3f4147] bg-[#2b2d31]/50 px-4 py-5 text-center text-xs text-[#949ba4]">
                              No equipped gear details were returned for this character.
                            </div>
                          ) : (
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                              {row.audit.equippedSummary.map((item, idx) => {
                                const coreSlot = isCoreEnchantSlot(item, missingSet);
                                const qualityColor = getQualityColor(item.quality);

                                return (
                                  <div
                                    key={`${row.key}-${item.slot}-${idx}`}
                                    className="flex flex-col gap-1 rounded-lg border border-[#3f4147]/80 bg-[#2b2d31] px-3 py-2 text-xs"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-[10px] font-semibold uppercase tracking-wide text-[#949ba4]">
                                        {item.slotLabel || formatSlotPill(item.slot)}
                                      </span>
                                      <span className="font-mono text-[10px] tabular-nums text-[#b5bac1]">
                                        {item.itemLevel !== null ? `iLvl ${item.itemLevel}` : '—'}
                                      </span>
                                    </div>

                                    {item.itemId ? (
                                      <a
                                        href={`https://www.wowhead.com/forever/item=${item.itemId}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={(e) => e.stopPropagation()}
                                        className="inline-flex min-w-0 items-center gap-1 font-semibold hover:underline"
                                        style={{ color: qualityColor }}
                                      >
                                        <span className="truncate">{item.name}</span>
                                        <ExternalLink
                                          size={10}
                                          className="shrink-0 text-[#949ba4]"
                                        />
                                      </a>
                                    ) : (
                                      <span
                                        className="truncate font-semibold"
                                        style={{ color: qualityColor }}
                                      >
                                        {item.name}
                                      </span>
                                    )}

                                    {item.enchanted ? (
                                      <span className="truncate text-[10px] font-medium text-[#6ee7a0]">
                                        {item.enchantText || 'Enchanted'}
                                      </span>
                                    ) : coreSlot ? (
                                      <span className="inline-flex w-fit items-center rounded border border-[#f23f42]/45 bg-[#f23f42]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#fda4af]">
                                        Missing Enchant
                                      </span>
                                    ) : (
                                      <span className="text-[10px] text-[#5a5e66]">
                                        No enchant required
                                      </span>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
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
    </div>
  );
}
