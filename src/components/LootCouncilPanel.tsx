import {
  Check,
  Copy,
  Gavel,
  Plus,
  Search,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { WOW_CLASSES } from '../data/wowForever';
import { useCharacterProfile } from '../lib/characterProfileContext';
import {
  fetchLcWishlists,
  rpcDeleteLcWishlist,
  rpcGetLcVotes,
  rpcImportRclcAwards,
  rpcSetLcVote,
  rpcUpsertLcWishlist,
} from '../lib/lootModesApi';
import { fetchRaidAttendance } from '../lib/softresApi';
import type {
  BnetGuildStatus,
  LcVoteEntry,
  LcWishlistEntry,
  LootAward,
  RaidAttendanceSnapshot,
  Raider,
  WowClassId,
} from '../types';
import {
  isExcludedLootItem,
  LOOT_RAID_OPTIONS,
  matchesSelectedRaids,
} from '../utils/lootFilters';
import { formatRclcWishlistNotes, parseRclcInput, type ParsedRclcAward } from '../utils/rclcParser';

interface LootCouncilPanelProps {
  guildId: string;
  officerName: string;
  officerPasscode: string;
  canEdit: boolean;
  bnetStatus: BnetGuildStatus | null;
  raiders: Raider[];
  awards: LootAward[];
  onRefreshAwards: () => Promise<void>;
  fairnessOnly?: boolean;
  defaultRaidFilter?: string;
}

function getClassColor(classId: WowClassId | null | undefined): string {
  if (!classId) return '#f2f3f5';
  return WOW_CLASSES[classId]?.color ?? '#f2f3f5';
}

function toSlug(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function LootCouncilPanel({
  guildId,
  officerName,
  officerPasscode,
  canEdit,
  bnetStatus,
  raiders,
  awards,
  onRefreshAwards,
  fairnessOnly = false,
  defaultRaidFilter = 'all',
}: LootCouncilPanelProps) {
  const { openCharacterProfile } = useCharacterProfile();
  const [nowMs] = useState(() => Date.now());
  const [subView, setSubView] = useState<'matrix' | 'wishlists'>('matrix');
  const [raidFilter, setRaidFilter] = useState<string>(defaultRaidFilter);
  const [wishlists, setWishlists] = useState<LcWishlistEntry[]>([]);
  const [votes, setVotes] = useState<LcVoteEntry[]>([]);
  const [attendance, setAttendance] = useState<RaidAttendanceSnapshot[]>([]);
  const [sortBy, setSortBy] = useState<'items30' | 'drought' | 'items60' | 'name'>('items30');
  const [search, setSearch] = useState('');
  const [selectedItemKey, setSelectedItemKey] = useState<string | null>(null);
  const [copiedNotes, setCopiedNotes] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Add wishlist form
  const [wlCharName, setWlCharName] = useState('');
  const [wlItemName, setWlItemName] = useState('');
  const [wlBossName, setWlBossName] = useState('');
  const [wlPriority, setWlPriority] = useState(1);
  const [wlNote, setWlNote] = useState('');
  const [savingWl, setSavingWl] = useState(false);

  // RCLC import modal
  const [showRclcModal, setShowRclcModal] = useState(false);
  const [rclcText, setRclcText] = useState('');
  const [rclcPreview, setRclcPreview] = useState<ParsedRclcAward[] | null>(null);
  const [importingRclc, setImportingRclc] = useState(false);

  const loadData = useCallback(async () => {
    const wl = await fetchLcWishlists(guildId);
    setWishlists(wl);
    if (canEdit) {
      const vt = await rpcGetLcVotes(guildId, officerPasscode);
      setVotes(vt);
    } else {
      setVotes([]);
    }
  }, [canEdit, guildId, officerPasscode]);

  useEffect(() => {
    let active = true;
    void fetchRaidAttendance(guildId).then((att) => {
      if (active) setAttendance(att);
    });
    if (fairnessOnly) {
      return () => {
        active = false;
      };
    }
    void fetchLcWishlists(guildId).then((wl) => {
      if (active) setWishlists(wl);
    });
    if (canEdit) {
      void rpcGetLcVotes(guildId, officerPasscode).then((vt) => {
        if (active) setVotes(vt);
      });
    }
    return () => {
      active = false;
    };
  }, [canEdit, fairnessOnly, guildId, officerPasscode]);

  const linkedChars = useMemo(
    () => (bnetStatus?.linked ? bnetStatus.matching_characters ?? [] : []),
    [bnetStatus],
  );
  const defaultWlChar = linkedChars[0]?.display_name ?? raiders[0]?.name ?? '';
  const effectiveWlChar = wlCharName || defaultWlChar;

  const matrixRows = useMemo(() => {
    const d30 = nowMs - 30 * 86400 * 1000;
    const d60 = nowMs - 60 * 86400 * 1000;

    const bySlug = new Map<
      string,
      {
        name: string;
        slug: string;
        classId: WowClassId | null;
        roleLabel: string;
        items30: number;
        items60: number;
        tierCount: number;
        lastAwardMs: number;
        lastItem: string;
        lastRclc: string | null;
        wlCount: number;
        killsAttended: number;
        raidDates: Set<string>;
        firstAttendedMs: number;
      }
    >();

    for (const r of raiders) {
      if (r.isNonRaider) continue;
      const slug = toSlug(r.name);
      if (!slug) continue;
      bySlug.set(slug, {
        name: r.name,
        slug,
        classId: r.classId,
        roleLabel: (r.specId || r.classId).replace(/_/g, ' '),
        items30: 0,
        items60: 0,
        tierCount: 0,
        lastAwardMs: 0,
        lastItem: '',
        lastRclc: null,
        wlCount: 0,
        killsAttended: 0,
        raidDates: new Set<string>(),
        firstAttendedMs: 0,
      });
    }

    // Populate raid attendance counts matching the selected raidFilter
    for (const snap of attendance) {
      const snapRaid = (snap.raidId || '').trim().toLowerCase();
      const snapInst = (snap.instanceName || '').trim().toLowerCase();
      const inferredRaid =
        snapRaid === 'hyjal-summit' || snapRaid === 'barrow-deeps' || snapRaid === 'onyxias-lair'
          ? snapRaid
          : snapInst.includes('hyjal')
            ? 'hyjal-summit'
            : snapInst.includes('barrow')
              ? 'barrow-deeps'
              : snapInst.includes('onyxia')
                ? 'onyxias-lair'
                : '';
      if (raidFilter !== 'all' && inferredRaid !== raidFilter) continue;

      const ts = new Date(snap.recordedAt).getTime();
      const dayKey = snap.recordedAt.slice(0, 10);
      for (const m of snap.attendees ?? []) {
        const slug = toSlug(m.character_slug || m.character_name || '');
        if (!slug) continue;
        const rec = bySlug.get(slug);
        if (!rec) continue;
        rec.killsAttended += 1;
        if (dayKey) rec.raidDates.add(dayKey);
        if (ts > 0 && (rec.firstAttendedMs === 0 || ts < rec.firstAttendedMs)) {
          rec.firstAttendedMs = ts;
        }
      }
    }

    const filteredAwards =
      raidFilter === 'all'
        ? awards.filter((a) => !isExcludedLootItem(a.itemName, a.itemId))
        : awards.filter(
            (a) =>
              !isExcludedLootItem(a.itemName, a.itemId) &&
              matchesSelectedRaids(a, [raidFilter]),
          );

    for (const a of filteredAwards) {
      if (a.category === 'offspec') continue;
      const slug = a.characterSlug || toSlug(a.characterName);
      if (!slug) continue;
      let rec = bySlug.get(slug);
      if (!rec) {
        rec = {
          name: a.characterName,
          slug,
          classId: a.classId,
          roleLabel: a.classId ?? 'Raider',
          items30: 0,
          items60: 0,
          tierCount: 0,
          lastAwardMs: 0,
          lastItem: '',
          lastRclc: null,
          wlCount: 0,
          killsAttended: 0,
          raidDates: new Set<string>(),
          firstAttendedMs: 0,
        };
        bySlug.set(slug, rec);
      }
      const ts = new Date(a.awardedAt).getTime();
      if (ts >= d30) rec.items30 += 1;
      if (ts >= d60) rec.items60 += 1;
      if (
        a.slot.toLowerCase() === 'token' ||
        a.itemName.toLowerCase().includes('corrupted ') ||
        a.itemName.toLowerCase().includes('tier')
      ) {
        rec.tierCount += 1;
      }
      if (ts > rec.lastAwardMs) {
        rec.lastAwardMs = ts;
        rec.lastItem = a.itemName;
        rec.lastRclc = a.rclcResponse ?? null;
      }
    }

    for (const w of wishlists) {
      const rec = bySlug.get(w.characterSlug);
      if (rec) rec.wlCount += 1;
    }

    const q = search.trim().toLowerCase();
    const list = Array.from(bySlug.values())
      .map((r) => ({ ...r, raidsAttended: r.raidDates.size }))
      .filter(
        (r) => !q || r.name.toLowerCase().includes(q) || r.lastItem.toLowerCase().includes(q),
      );

    return list.sort((a, b) => {
      if (sortBy === 'items30') {
        return (
          a.items30 - b.items30 ||
          b.raidsAttended - a.raidsAttended ||
          a.lastAwardMs - b.lastAwardMs
        );
      }
      if (sortBy === 'items60') {
        return (
          a.items60 - b.items60 ||
          b.raidsAttended - a.raidsAttended ||
          a.lastAwardMs - b.lastAwardMs
        );
      }
      if (sortBy === 'drought') {
        // Active zero-drop attendees rank first (oldest attendance first), then oldest last drop, then non-attendees
        const aRank = a.lastAwardMs === 0 ? (a.killsAttended > 0 ? 0 : 2) : 1;
        const bRank = b.lastAwardMs === 0 ? (b.killsAttended > 0 ? 0 : 2) : 1;
        if (aRank !== bRank) return aRank - bRank;
        if (aRank === 0) {
          return a.firstAttendedMs - b.firstAttendedMs || b.raidsAttended - a.raidsAttended;
        }
        return a.lastAwardMs - b.lastAwardMs || a.items30 - b.items30;
      }
      return a.name.localeCompare(b.name);
    });
  }, [attendance, awards, nowMs, raidFilter, raiders, search, sortBy, wishlists]);

  const contestedItems = useMemo(() => {
    const map = new Map<
      string,
      { itemKey: string; itemName: string; bossName: string; candidates: LcWishlistEntry[] }
    >();
    for (const w of wishlists) {
      const key = w.itemName.trim().toLowerCase();
      const rec = map.get(key) ?? {
        itemKey: key,
        itemName: w.itemName,
        bossName: w.bossName,
        candidates: [],
      };
      rec.candidates.push(w);
      map.set(key, rec);
    }
    return Array.from(map.values()).sort(
      (a, b) => b.candidates.length - a.candidates.length || a.itemName.localeCompare(b.itemName),
    );
  }, [wishlists]);

  const activeItem =
    contestedItems.find((i) => i.itemKey === selectedItemKey) ?? contestedItems[0] ?? null;

  const avg30d = useMemo(() => {
    if (matrixRows.length === 0) return '0.0';
    return (
      matrixRows.reduce((acc, r) => acc + r.items30, 0) / matrixRows.length
    ).toFixed(1);
  }, [matrixRows]);

  const longestDrought = useMemo(() => {
    // Prioritize active attendees who have received ZERO drops for the selected raid filter!
    const zeroDropAttendees = matrixRows.filter(
      (r) => r.lastAwardMs === 0 && r.killsAttended > 0,
    );
    if (zeroDropAttendees.length > 0) {
      const sorted = [...zeroDropAttendees].sort(
        (a, b) =>
          (a.firstAttendedMs || nowMs) - (b.firstAttendedMs || nowMs) ||
          b.raidsAttended - a.raidsAttended ||
          b.killsAttended - a.killsAttended,
      );
      const top = sorted[0];
      const days =
        top.firstAttendedMs > 0
          ? Math.max(0, Math.floor((nowMs - top.firstAttendedMs) / 86400000))
          : 0;
      const more = zeroDropAttendees.length - 1;
      return {
        label: days > 0 ? `${days}d · 0 drops` : `${top.raidsAttended} raid${top.raidsAttended === 1 ? '' : 's'} · 0 drops`,
        sub: `${top.name}${more > 0 ? ` +${more} more` : ''}`,
      };
    }

    const withLoot = matrixRows.filter((r) => r.lastAwardMs > 0);
    if (withLoot.length === 0) return null;
    const oldest = withLoot.reduce((min, r) => (r.lastAwardMs < min.lastAwardMs ? r : min));
    const days = Math.max(0, Math.floor((nowMs - oldest.lastAwardMs) / 86400000));
    return { label: `${days} days`, sub: oldest.name };
  }, [matrixRows, nowMs]);

  const handleSaveWishlist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wlItemName.trim()) return;
    setError(null);
    setNotice(null);
    setSavingWl(true);
    try {
      const matched = linkedChars.find(
        (c) => c.display_name.toLowerCase() === effectiveWlChar.toLowerCase(),
      );
      await rpcUpsertLcWishlist({
        guildId,
        passcode: officerPasscode,
        characterName: effectiveWlChar,
        bnetCharacterId: matched?.bnet_character_id ?? null,
        itemName: wlItemName.trim(),
        bossName: wlBossName.trim(),
        priorityRank: wlPriority,
        note: wlNote.trim(),
      });
      setWlItemName('');
      setWlBossName('');
      setWlNote('');
      await loadData();
      setNotice(`Saved "${wlItemName.trim()}" to ${effectiveWlChar}'s wishlist.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save wishlist item.');
    } finally {
      setSavingWl(false);
    }
  };

  const handleVote = async (
    itemKey: string,
    itemName: string,
    bossName: string,
    candidateName: string,
    value: 'up' | 'down',
  ) => {
    if (!canEdit) return;
    setError(null);
    const existing = votes.find(
      (v) =>
        v.itemKey === itemKey &&
        v.candidateSlug === toSlug(candidateName) &&
        v.voterName.toLowerCase() === (officerName || 'Officer').toLowerCase(),
    );
    const nextVal = existing?.voteValue === value ? 'clear' : value;
    try {
      await rpcSetLcVote({
        guildId,
        passcode: officerPasscode,
        itemKey,
        itemName,
        bossName,
        candidateName,
        voterName: officerName || 'Officer',
        voteValue: nextVal,
      });
      const updated = await rpcGetLcVotes(guildId, officerPasscode);
      setVotes(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record vote.');
    }
  };

  const handleCopyRclcNotes = async () => {
    const text = formatRclcWishlistNotes(wishlists);
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedNotes(true);
      setTimeout(() => setCopiedNotes(false), 2000);
    } catch {
      // ignore
    }
  };

  const handlePreviewRclc = () => {
    setError(null);
    try {
      const parsed = parseRclcInput(rclcText);
      if (parsed.length === 0) {
        setError('No valid rows detected. Paste CSV, TSV, or JSON from RCLootCouncil.');
        return;
      }
      setRclcPreview(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not parse RCLootCouncil export.');
    }
  };

  const handleCommitRclc = async () => {
    if (!rclcPreview || rclcPreview.length === 0) return;
    setImportingRclc(true);
    setError(null);
    try {
      const inserted = await rpcImportRclcAwards(guildId, officerPasscode, rclcPreview);
      setShowRclcModal(false);
      setRclcText('');
      setRclcPreview(null);
      await onRefreshAwards();
      setNotice(`Imported ${inserted} new RCLootCouncil award${inserted === 1 ? '' : 's'} (duplicates skipped).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import RCLootCouncil history.');
    } finally {
      setImportingRclc(false);
    }
  };

  const canManageWishlist = canEdit || linkedChars.length > 0;

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#2d2f36] bg-[#1e1f22] p-3">
        {fairnessOnly ? (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="mr-1 font-semibold text-[#949ba4]">Raid:</span>
            {[{ id: 'all', label: 'All Raids' }, ...LOOT_RAID_OPTIONS].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRaidFilter(opt.id)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  raidFilter === opt.id
                    ? 'border-[#5865f2] bg-[#5865f2]/20 text-white'
                    : 'border-[#2d2f36] bg-[#141517] text-[#949ba4] hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        ) : (
          <div className="inline-flex rounded-lg border border-[#2d2f36] bg-[#141517] p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setSubView('matrix')}
              className={`rounded-md px-3 py-1.5 transition-colors ${
                subView === 'matrix'
                  ? 'bg-[#5865f2] text-white'
                  : 'text-[#949ba4] hover:text-white'
              }`}
            >
              Fairness Matrix
            </button>
            <button
              type="button"
              onClick={() => setSubView('wishlists')}
              className={`rounded-md px-3 py-1.5 transition-colors ${
                subView === 'wishlists'
                  ? 'bg-[#5865f2] text-white'
                  : 'text-[#949ba4] hover:text-white'
              }`}
            >
              Wishlists ({wishlists.length})
            </button>
          </div>
        )}

        {!fairnessOnly && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full border border-[#23a559]/40 bg-[#23a559]/10 px-2.5 py-1 text-[11px] font-semibold text-[#6ee7a0]">
              RCLootCouncil Ready
            </span>
            {wishlists.length > 0 && (
              <button
                type="button"
                onClick={() => void handleCopyRclcNotes()}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#2d2f36] bg-[#141517] px-3 py-1.5 font-semibold text-[#dbdee1] hover:border-[#5865f2]/60 hover:text-white"
              >
                {copiedNotes ? <Check size={13} className="text-[#6ee7a0]" /> : <Copy size={13} />}
                {copiedNotes ? 'Copied!' : 'Export Wishlist Notes'}
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  setRclcPreview(null);
                  setError(null);
                  setShowRclcModal(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#5865f2] px-3 py-1.5 font-semibold text-white hover:bg-[#4752c4]"
              >
                <Upload size={13} />
                Import RCLC Export
              </button>
            )}
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-[#f23f42]/45 bg-[#f23f42]/10 px-3.5 py-2 text-xs text-[#fda4af]">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-[#23a559]/45 bg-[#23a559]/10 px-3.5 py-2 text-xs text-[#6ee7a0]">
          {notice}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-[#2d2f36] bg-[#1e1f22] p-3.5">
          <div className="text-[11px] text-[#949ba4]">Active Window</div>
          <div className="mt-1 text-lg font-bold text-[#f2f3f5]">Last 30d / 60d</div>
          <div className="text-[11px] text-[#949ba4]">{matrixRows.length} tracked raiders</div>
        </div>
        <div className="rounded-xl border border-[#2d2f36] bg-[#1e1f22] p-3.5">
          <div className="text-[11px] text-[#949ba4]">Avg Items / Raider</div>
          <div className="mt-1 text-lg font-bold tabular-nums text-[#f2f3f5]">{avg30d}</div>
          <div className="text-[11px] text-[#949ba4]">Mainspec &amp; LC awards (30d)</div>
        </div>
        <div className="rounded-xl border border-[#2d2f36] bg-[#1e1f22] p-3.5">
          <div className="text-[11px] text-[#949ba4]">Longest Drought</div>
          <div className="mt-1 text-lg font-bold text-amber-300">
            {longestDrought ? longestDrought.label : '—'}
          </div>
          <div className="truncate text-[11px] text-[#949ba4]">
            {longestDrought ? longestDrought.sub : 'No awards yet'}
          </div>
        </div>
        <div className="rounded-xl border border-[#2d2f36] bg-[#1e1f22] p-3.5">
          <div className="text-[11px] text-[#949ba4]">
            {fairnessOnly ? 'Total (60d)' : 'Wishlist Items'}
          </div>
          <div className="mt-1 text-lg font-bold text-[#c9cdfb] tabular-nums">
            {fairnessOnly
              ? matrixRows.reduce((sum, r) => sum + r.items60, 0)
              : wishlists.length}
          </div>
          <div className="text-[11px] text-[#949ba4]">
            {fairnessOnly
              ? 'Counted non-OS drops'
              : `${contestedItems.filter((i) => i.candidates.length > 1).length} contested`}
          </div>
        </div>
      </div>

      {fairnessOnly || subView === 'matrix' ? (
        <div
          className={
            fairnessOnly
              ? 'grid grid-cols-1 gap-4'
              : 'grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_350px]'
          }
        >
          {/* Left: Fairness Matrix */}
          <div className="overflow-hidden rounded-xl border border-[#2d2f36] bg-[#1e1f22]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2d2f36] px-4 py-3">
              <div className="relative w-full sm:w-56">
                <Search
                  size={13}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#7c828d]"
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter player or item..."
                  className="w-full rounded-md border border-[#2d2f36] bg-[#141517] py-1.5 pl-8 pr-2.5 text-xs text-[#f2f3f5] placeholder-[#7c828d] focus:border-[#5865f2] focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1 text-[11px]">
                {(
                  [
                    ['items30', 'Sort: 30d'],
                    ['items60', 'Sort: 60d'],
                    ['drought', 'Sort: Drought'],
                    ['name', 'Sort: Name'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSortBy(key)}
                    className={`rounded border px-2 py-1 font-semibold transition-colors ${
                      sortBy === key
                        ? 'border-[#5865f2] bg-[#5865f2]/20 text-white'
                        : 'border-[#2d2f36] bg-[#141517] text-[#949ba4] hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#2d2f36] bg-[#141517] text-[10px] uppercase tracking-wider text-[#949ba4]">
                  <tr>
                    <th className="px-4 py-2.5">Character</th>
                    <th className="px-3 py-2.5 text-center">30d</th>
                    <th className="px-3 py-2.5 text-center">60d</th>
                    <th className="px-3 py-2.5 text-center">Tier</th>
                    <th className="px-3 py-2.5">Last Item</th>
                    {!fairnessOnly && <th className="px-3 py-2.5">RCLC</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2d2f36]/60">
                  {matrixRows.map((row) => {
                    const daysAgo =
                      row.lastAwardMs > 0
                        ? Math.max(0, Math.floor((nowMs - row.lastAwardMs) / 86400000))
                        : null;
                    return (
                      <tr key={row.slug} className="hover:bg-[#141517]/50">
                        <td className="px-4 py-2.5">
                          <button
                            type="button"
                            onClick={() => openCharacterProfile({ name: row.name })}
                            className="font-semibold hover:underline"
                            style={{ color: getClassColor(row.classId) }}
                          >
                            {row.name}
                          </button>
                          <div className="text-[10px] capitalize text-[#949ba4]">
                            {row.roleLabel}
                            {row.wlCount > 0 ? ` · ${row.wlCount} WL` : ''}
                          </div>
                        </td>
                        <td
                          className={`px-3 py-2.5 text-center font-bold tabular-nums ${
                            row.items30 === 0 ? 'text-amber-300' : 'text-[#f2f3f5]'
                          }`}
                        >
                          {row.items30}
                        </td>
                        <td className="px-3 py-2.5 text-center tabular-nums text-[#b5bac1]">
                          {row.items60}
                        </td>
                        <td className="px-3 py-2.5 text-center tabular-nums text-[#dbdee1]">
                          {row.tierCount}
                        </td>
                        <td className="max-w-[220px] truncate px-3 py-2.5 text-[#b5bac1]">
                          {row.lastItem ? (
                            <span>
                              <span className="text-[#949ba4]">{daysAgo}d · </span>
                              {row.lastItem}
                            </span>
                          ) : row.killsAttended > 0 ? (
                            <span className="font-medium text-amber-300/90">
                              0 drops ({row.raidsAttended} raid{row.raidsAttended === 1 ? '' : 's'})
                            </span>
                          ) : (
                            <span className="text-[#7c828d]">No attendance yet</span>
                          )}
                        </td>
                        {!fairnessOnly && (
                          <td className="px-3 py-2.5">
                            {row.lastRclc ? (
                              <span className="rounded-full border border-[#5865f2]/40 bg-[#5865f2]/15 px-2 py-0.5 text-[10px] font-semibold text-[#c9cdfb]">
                                {row.lastRclc}
                              </span>
                            ) : (
                              <span className="text-[#7c828d]">—</span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                  {matrixRows.length === 0 && (
                    <tr>
                      <td colSpan={fairnessOnly ? 5 : 6} className="px-4 py-8 text-center text-xs text-[#949ba4]">
                        No raiders or loot awards recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right: Contested Wishlist Votes */}
          {!fairnessOnly && (
          <aside className="space-y-3 rounded-xl border border-[#2d2f36] bg-[#1e1f22] p-4">
            <div className="border-b border-[#2d2f36] pb-3">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#c9cdfb]">
                <Gavel size={12} />
                Wishlist Votes {canEdit ? '(Officers)' : ''}
              </div>
              <h3 className="mt-1 text-sm font-bold text-[#f2f3f5]">
                {activeItem ? activeItem.itemName : 'No wishlist items yet'}
              </h3>
              {activeItem?.bossName && (
                <p className="text-[11px] text-[#949ba4]">{activeItem.bossName}</p>
              )}
            </div>

            {contestedItems.length > 1 && (
              <select
                value={activeItem?.itemKey ?? ''}
                onChange={(e) => setSelectedItemKey(e.target.value)}
                className="w-full rounded-md border border-[#2d2f36] bg-[#141517] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
              >
                {contestedItems.map((ci) => (
                  <option key={ci.itemKey} value={ci.itemKey}>
                    {ci.itemName} ({ci.candidates.length})
                  </option>
                ))}
              </select>
            )}

            {!activeItem ? (
              <p className="rounded-lg border border-dashed border-[#2d2f36] bg-[#141517] p-5 text-center text-xs text-[#949ba4]">
                Switch to <strong className="text-[#f2f3f5]">Wishlists</strong> to add priority
                upgrades so officers can compare candidates here.
              </p>
            ) : (
              <div className="space-y-2">
                {activeItem.candidates.map((cand) => {
                  const candVotes = votes.filter(
                    (v) =>
                      v.itemKey === activeItem.itemKey &&
                      v.candidateSlug === cand.characterSlug,
                  );
                  const upCount = candVotes.filter((v) => v.voteValue === 'up').length;
                  const downCount = candVotes.filter((v) => v.voteValue === 'down').length;
                  const myVote = candVotes.find(
                    (v) => v.voterName.toLowerCase() === (officerName || 'Officer').toLowerCase(),
                  )?.voteValue;

                  const stats = matrixRows.find((r) => r.slug === cand.characterSlug);
                  return (
                    <div
                      key={cand.id}
                      className="rounded-lg border border-[#2d2f36] bg-[#141517] p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => openCharacterProfile({ name: cand.characterName })}
                            className="truncate text-xs font-bold text-[#f2f3f5] hover:underline"
                          >
                            {cand.characterName}
                          </button>
                          <span className="ml-1.5 rounded bg-[#5865f2]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#c9cdfb]">
                            #{cand.priorityRank}
                          </span>
                        </div>
                        {canEdit && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                void handleVote(
                                  activeItem.itemKey,
                                  activeItem.itemName,
                                  activeItem.bossName,
                                  cand.characterName,
                                  'up',
                                )
                              }
                              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                                myVote === 'up'
                                  ? 'border-[#23a559] bg-[#23a559]/25 text-[#6ee7a0]'
                                  : 'border-[#2d2f36] bg-[#1e1f22] text-[#949ba4] hover:text-white'
                              }`}
                            >
                              <ThumbsUp size={10} /> {upCount}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleVote(
                                  activeItem.itemKey,
                                  activeItem.itemName,
                                  activeItem.bossName,
                                  cand.characterName,
                                  'down',
                                )
                              }
                              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                                myVote === 'down'
                                  ? 'border-[#f23f42] bg-[#f23f42]/25 text-[#fda4af]'
                                  : 'border-[#2d2f36] bg-[#1e1f22] text-[#949ba4] hover:text-white'
                              }`}
                            >
                              <ThumbsDown size={10} /> {downCount}
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-x-3 text-[11px] text-[#949ba4]">
                        <span>
                          30d: <strong className="text-[#f2f3f5]">{stats?.items30 ?? 0}</strong>
                        </span>
                        <span>
                          Tier: <strong className="text-[#f2f3f5]">{stats?.tierCount ?? 0}</strong>
                        </span>
                        {cand.note && <span className="truncate text-[#b5bac1]">{cand.note}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </aside>
          )}
        </div>
      ) : (
        /* WISHLISTS VIEW */
        <div className="space-y-4">
          {canManageWishlist && (
            <form
              onSubmit={(e) => void handleSaveWishlist(e)}
              className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#2d2f36] bg-[#1e1f22] p-4 sm:grid-cols-6"
            >
              <select
                value={effectiveWlChar}
                onChange={(e) => setWlCharName(e.target.value)}
                className="rounded-md border border-[#2d2f36] bg-[#141517] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
              >
                {(canEdit
                  ? raiders.filter((r) => !r.isNonRaider).map((r) => r.name)
                  : linkedChars.map((c) => c.display_name)
                ).map((charName) => (
                  <option key={charName} value={charName}>
                    {charName}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                value={wlItemName}
                onChange={(e) => setWlItemName(e.target.value)}
                placeholder="Item name..."
                className="rounded-md border border-[#2d2f36] bg-[#141517] px-2.5 py-1.5 text-xs text-[#f2f3f5] placeholder-[#7c828d] focus:border-[#5865f2] focus:outline-none sm:col-span-2"
              />
              <input
                type="text"
                value={wlBossName}
                onChange={(e) => setWlBossName(e.target.value)}
                placeholder="Boss (optional)"
                className="rounded-md border border-[#2d2f36] bg-[#141517] px-2.5 py-1.5 text-xs text-[#f2f3f5] placeholder-[#7c828d] focus:border-[#5865f2] focus:outline-none"
              />
              <select
                value={wlPriority}
                onChange={(e) => setWlPriority(Number(e.target.value))}
                className="rounded-md border border-[#2d2f36] bg-[#141517] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    Priority #{n}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={savingWl}
                className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#5865f2] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4752c4] disabled:opacity-50"
              >
                <Plus size={13} />
                Add Wishlist
              </button>
              <input
                type="text"
                value={wlNote}
                onChange={(e) => setWlNote(e.target.value)}
                placeholder="Optional note (e.g. 'BiS over dungeon blue', '2pc bonus')..."
                className="rounded-md border border-[#2d2f36] bg-[#141517] px-2.5 py-1.5 text-xs text-[#f2f3f5] placeholder-[#7c828d] focus:border-[#5865f2] focus:outline-none sm:col-span-6"
              />
            </form>
          )}

          <div className="overflow-hidden rounded-xl border border-[#2d2f36] bg-[#1e1f22]">
            {wishlists.length === 0 ? (
              <p className="p-8 text-center text-xs text-[#949ba4]">
                No wishlist items added yet.
              </p>
            ) : (
              <div className="divide-y divide-[#2d2f36]/60">
                {wishlists.map((w) => {
                  const canDelete =
                    canEdit ||
                    linkedChars.some(
                      (c) => c.display_name.toLowerCase() === w.characterName.toLowerCase(),
                    );
                  return (
                    <div
                      key={w.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs hover:bg-[#141517]/50"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-[#5865f2]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#c9cdfb]">
                            #{w.priorityRank}
                          </span>
                          <button
                            type="button"
                            onClick={() => openCharacterProfile({ name: w.characterName })}
                            className="font-bold text-[#f2f3f5] hover:underline"
                          >
                            {w.characterName}
                          </button>
                          <span className="text-[#949ba4]">→</span>
                          <span className="font-semibold text-[#dbdee1]">{w.itemName}</span>
                          {w.bossName && (
                            <span className="text-[11px] text-[#949ba4]">· {w.bossName}</span>
                          )}
                        </div>
                        {w.note && <div className="text-[11px] text-[#949ba4]">{w.note}</div>}
                      </div>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={async () => {
                            await rpcDeleteLcWishlist(guildId, w.id, officerPasscode);
                            await loadData();
                          }}
                          className="rounded p-1 text-[#949ba4] hover:bg-[#f23f42]/15 hover:text-[#fda4af]"
                          title="Remove wishlist item"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* RCLC Import Modal */}
      {showRclcModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-2xl space-y-4 rounded-xl border border-[#2d2f36] bg-[#1e1f22] p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#f2f3f5]">Import RCLootCouncil History</h3>
                <p className="text-xs text-[#949ba4]">
                  Paste a CSV, TSV, or JSON export from RCLootCouncil → Loot History. Awards are
                  deduped automatically and preserve response tags &amp; notes.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRclcModal(false)}
                className="rounded p-1 text-[#949ba4] hover:bg-[#2c2e36] hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            <textarea
              value={rclcText}
              onChange={(e) => {
                setRclcText(e.target.value);
                setRclcPreview(null);
              }}
              rows={8}
              placeholder="player,date,time,item,itemID,response,boss,instance,note&#10;Cornelius,12/22/2026,21:14,Prism of Duality,12345,BiS,Anara Chillwind,Hyjal Summit,Huge upgrade"
              className="w-full rounded-lg border border-[#2d2f36] bg-[#141517] p-3 font-mono text-xs text-[#f2f3f5] placeholder-[#7c828d] focus:border-[#5865f2] focus:outline-none"
            />

            {rclcPreview && (
              <div className="max-h-40 overflow-y-auto rounded-lg border border-[#23a559]/40 bg-[#23a559]/10 p-3 text-xs text-[#6ee7a0]">
                Parsed <strong>{rclcPreview.length}</strong> awards. Sample:{' '}
                {rclcPreview
                  .slice(0, 3)
                  .map((a) => `${a.characterName} → ${a.itemName} (${a.rclcResponse ?? a.category})`)
                  .join(' · ')}
              </div>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowRclcModal(false)}
                className="rounded-md border border-[#2d2f36] bg-[#141517] px-3 py-1.5 text-xs font-semibold text-[#b5bac1] hover:text-white"
              >
                Cancel
              </button>
              {!rclcPreview ? (
                <button
                  type="button"
                  disabled={!rclcText.trim()}
                  onClick={handlePreviewRclc}
                  className="rounded-md bg-[#5865f2] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#4752c4] disabled:opacity-50"
                >
                  Preview Import
                </button>
              ) : (
                <button
                  type="button"
                  disabled={importingRclc}
                  onClick={() => void handleCommitRclc()}
                  className="rounded-md bg-[#23a559] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1d8e4b] disabled:opacity-50"
                >
                  {importingRclc ? 'Importing...' : `Import ${rclcPreview.length} Awards`}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
