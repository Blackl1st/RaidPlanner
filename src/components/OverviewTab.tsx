import {
  AlertTriangle,
  Award,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FlaskConical,
  Gavel,
  LayoutGrid,
  Lock,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { FOREVER_RAID_LOOT_CATALOG } from '../data/foreverLootCatalog';
import { getRaiderRole, ROLE_META, WOW_CLASSES } from '../data/wowForever';
import {
  fetchBlpBalances,
  fetchLootAwards,
  fetchRaidAttendance,
  fetchSrWeekReserves,
  fetchSrWeeks,
} from '../lib/softresApi';
import { getGuildShareUrl, rpcGetWclReports } from '../lib/supabaseSync';
import type {
  BlpBalance,
  GuildProfile,
  LootAward,
  LootCategory,
  NativeSoftReserve,
  RaidAttendanceSnapshot,
  Raider,
  RaidGroup,
  RaidRole,
  RaidSize,
  SrWeek,
  WclCharacterParse,
  WclReport,
  WowClassId,
} from '../types';
import { isCountedLootAward } from '../utils/lootFilters';
import {
  dedupeAttendanceSnapshots,
  groupAttendanceByNight,
  is20ManAttendance,
} from '../utils/raidAttendance';
import { useCharacterProfile } from '../lib/characterProfileContext';
import { GuildEmblem } from './GuildEmblem';
import type { SetupWizardStep } from './GuildSetupWizardModal';
import { RoleIcon } from './RoleIcon';
import { SetupChecklistCard } from './SetupChecklistCard';

interface OverviewTabProps {
  guildProfile: GuildProfile;
  raiders: Raider[];
  raidGroups: RaidGroup[];
  raidSize: RaidSize;
  draftHiddenForViewer: boolean;
  enableSoftres: boolean;
  isSupabaseConfigured: boolean;
  canEdit?: boolean;
  hasDiscordWebhook?: boolean;
  hasWclCredentials?: boolean;
  setupChecklistDismissed?: boolean;
  onOpenSetupWizard?: (step: SetupWizardStep) => void;
  onDismissSetupChecklist?: () => void;
  onGoToDraft: () => void;
  onGoToRoster: () => void;
  onGoToSoftRes: (weekId?: string | null) => void;
  onGoToLootHistory: () => void;
  onGoToAttendance: () => void;
  onGoToLogs?: () => void;
}

const ROLE_BAR_COLOR: Record<RaidRole, string> = {
  tank: '#60a5fa',
  healer: '#4ade80',
  melee: '#f87171',
  ranged: '#c084fc',
};

const CAT_BADGE: Record<LootCategory, { label: string; className: string }> = {
  mainspec: {
    label: 'MS',
    className: 'border-[#22c55e]/40 bg-[#22c55e]/15 text-[#86efac]',
  },
  offspec: {
    label: 'OS',
    className: 'border-[#eab308]/40 bg-[#eab308]/15 text-[#fde047]',
  },
  soft_reserve: {
    label: 'SR',
    className: 'border-[#a855f7]/40 bg-[#a855f7]/15 text-[#d8b4fe]',
  },
};

function toSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function getRaidDisplayName(raidId: string): string {
  return (
    FOREVER_RAID_LOOT_CATALOG.find((r) => r.id === raidId)?.name ??
    raidId
      .split('-')
      .map((s) => (s ? s[0].toUpperCase() + s.slice(1) : ''))
      .join(' ')
  );
}

function formatRelativeTime(iso: string | null | undefined, nowMs: number): string {
  if (!iso) return '—';
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return '—';
  const diffSec = Math.round((nowMs - ts) / 1000);
  const abs = Math.abs(diffSec);
  const past = diffSec >= 0;

  if (abs < 60) return past ? 'Just now' : 'In <1m';
  const mins = Math.floor(abs / 60);
  if (mins < 60) return past ? `${mins}m ago` : `In ${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) {
    const remM = mins % 60;
    return past
      ? `${hrs}h ago`
      : remM > 0
        ? `In ${hrs}h ${remM}m`
        : `In ${hrs}h`;
  }
  const days = Math.floor(hrs / 24);
  const remH = hrs % 24;
  return past
    ? `${days}d ago`
    : remH > 0
      ? `In ${days}d ${remH}h`
      : `In ${days}d`;
}

function getWclParseColor(pct: number | null): string {
  if (pct === null) return '#949ba4';
  if (pct >= 100) return '#e268a8';
  if (pct >= 95) return '#ff8000';
  if (pct >= 75) return '#a335ee';
  if (pct >= 50) return '#0070dd';
  if (pct >= 25) return '#1eff00';
  return '#9d9d9d';
}

function getWclClassColor(className: string): string {
  const key = className.trim().toLowerCase() as WowClassId;
  return WOW_CLASSES[key]?.color ?? '#f2f3f5';
}

function getComplianceTone(pct: number): { bar: string; text: string; badge: string } {
  if (pct >= 90) {
    return {
      bar: '#23a559',
      text: 'text-[#6ee7a0]',
      badge: 'border-[#23a559]/40 bg-[#23a559]/15 text-[#6ee7a0]',
    };
  }
  if (pct >= 70) {
    return {
      bar: '#eab308',
      text: 'text-[#fde047]',
      badge: 'border-[#eab308]/40 bg-[#eab308]/15 text-[#fde047]',
    };
  }
  return {
    bar: '#f23f42',
    text: 'text-[#fda4af]',
    badge: 'border-[#f23f42]/40 bg-[#f23f42]/15 text-[#fda4af]',
  };
}

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function OverviewTab({
  guildProfile,
  raiders,
  raidGroups,
  raidSize,
  draftHiddenForViewer,
  enableSoftres,
  isSupabaseConfigured,
  canEdit = false,
  hasDiscordWebhook = false,
  hasWclCredentials = false,
  setupChecklistDismissed = false,
  onOpenSetupWizard,
  onDismissSetupChecklist,
  onGoToDraft,
  onGoToRoster,
  onGoToSoftRes,
  onGoToLootHistory,
  onGoToAttendance,
  onGoToLogs,
}: OverviewTabProps) {
  const { openCharacterProfile } = useCharacterProfile();
  const [weeks, setWeeks] = useState<SrWeek[]>([]);
  const [weekReserves, setWeekReserves] = useState<NativeSoftReserve[]>([]);
  const [blpBalances, setBlpBalances] = useState<BlpBalance[]>([]);
  const [awards, setAwards] = useState<LootAward[]>([]);
  const [attendance, setAttendance] = useState<RaidAttendanceSnapshot[]>([]);
  const [wclReports, setWclReports] = useState<WclReport[]>([]);
  const [wclCharacterParses, setWclCharacterParses] = useState<WclCharacterParse[]>([]);
  const [wclCanSeeParses, setWclCanSeeParses] = useState<boolean>(false);
  const [wclCanSeeConsumables, setWclCanSeeConsumables] = useState<boolean>(false);
  const [wclShowParsesPublic, setWclShowParsesPublic] = useState<boolean>(false);
  const [wclShowConsumablesPublic, setWclShowConsumablesPublic] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [copiedSrLink, setCopiedSrLink] = useState(false);
  const [nowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelled = false;
    void Promise.all([
      fetchSrWeeks(guildProfile.id).catch(() => ({ weeks: [] as SrWeek[], schemaMissing: false })),
      fetchBlpBalances(guildProfile.id).catch(() => [] as BlpBalance[]),
      fetchLootAwards(guildProfile.id).catch(() => [] as LootAward[]),
      fetchRaidAttendance(guildProfile.id).catch(() => [] as RaidAttendanceSnapshot[]),
      rpcGetWclReports(guildProfile.id).catch(() => ({
        isOfficer: false,
        showParsesPublic: false,
        showConsumablesPublic: false,
        canSeeParses: false,
        canSeeConsumables: false,
        reports: [] as WclReport[],
        characterParses: [] as WclCharacterParse[],
      })),
    ]).then(async ([weeksRes, nextBlp, nextAwards, nextAttendance, wclRes]) => {
      if (cancelled) return;
      setWeeks(weeksRes.weeks);
      setBlpBalances(nextBlp);
      setAwards(nextAwards);
      setAttendance(nextAttendance);
      setWclReports(wclRes.reports ?? []);
      setWclCharacterParses(wclRes.characterParses ?? []);
      setWclCanSeeParses(Boolean(wclRes.canSeeParses));
      setWclCanSeeConsumables(Boolean(wclRes.canSeeConsumables));
      setWclShowParsesPublic(Boolean(wclRes.showParsesPublic));
      setWclShowConsumablesPublic(Boolean(wclRes.showConsumablesPublic));
      const newestWeek = weeksRes.weeks[0] ?? null;
      if (newestWeek) {
        try {
          const resData = await fetchSrWeekReserves(guildProfile.id, newestWeek.id);
          if (!cancelled) setWeekReserves(resData.reserves);
        } catch {
          if (!cancelled) setWeekReserves([]);
        }
      } else {
        setWeekReserves([]);
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [guildProfile.id, isSupabaseConfigured]);

  const activeWeek = weeks[0] ?? null;

  const nonRaiderLookup = useMemo(() => {
    const slugs = new Set<string>();
    const bnetIds = new Set<number>();
    for (const r of raiders) {
      if (!r.isNonRaider) continue;
      const slug = toSlug(r.name);
      if (slug) slugs.add(slug);
      if (r.bnetCharacterId !== undefined) bnetIds.add(Number(r.bnetCharacterId));
    }
    return { slugs, bnetIds };
  }, [raiders]);

  const rosterStats = useMemo(() => {
    const active = raiders.filter((r) => !r.isNonRaider);
    const mains = active.filter((r) => !r.mainId);
    const alts = active.filter((r) => Boolean(r.mainId));
    const nonRaiders = raiders.filter((r) => Boolean(r.isNonRaider));
    const missingOny = active.filter((r) => !r.onyAttuned);
    const roleCounts: Record<RaidRole, number> = {
      tank: 0,
      healer: 0,
      melee: 0,
      ranged: 0,
    };
    for (const r of active) {
      roleCounts[getRaiderRole(r, raidSize)] += 1;
    }
    return { active, mains, alts, nonRaiders, missingOny, roleCounts };
  }, [raiders, raidSize]);

  const classBySlug = useMemo(() => {
    const map = new Map<string, WowClassId>();
    for (const r of raiders) {
      const slug = toSlug(r.name);
      if (slug) map.set(slug, r.classId);
    }
    return map;
  }, [raiders]);

  // SR completion for active week (main active raiders only — excludes non-raiders & alts)
  const srProgress = useMemo(() => {
    const targetMax = activeWeek?.maxReserves ?? 2;
    if (!activeWeek) {
      return {
        totalMains: rosterStats.mains.length,
        completeCount: 0,
        missing: [] as Array<{ raider: Raider; count: number }>,
        targetMax,
      };
    }

    const countsBySlug = new Map<string, number>();
    const countsByCharId = new Map<number, number>();
    for (const sr of weekReserves) {
      const s = toSlug(sr.characterSlug || sr.characterName);
      if (s) countsBySlug.set(s, (countsBySlug.get(s) ?? 0) + 1);
      if (sr.bnetCharacterId > 0) {
        countsByCharId.set(sr.bnetCharacterId, (countsByCharId.get(sr.bnetCharacterId) ?? 0) + 1);
      }
    }

    let completeCount = 0;
    const missing: Array<{ raider: Raider; count: number }> = [];
    for (const r of rosterStats.mains) {
      const byChar =
        r.bnetCharacterId !== undefined ? countsByCharId.get(Number(r.bnetCharacterId)) : undefined;
      const bySlug = countsBySlug.get(toSlug(r.name));
      const count = byChar ?? bySlug ?? 0;
      if (count >= targetMax) {
        completeCount += 1;
      } else {
        missing.push({ raider: r, count });
      }
    }
    missing.sort((a, b) => a.raider.name.localeCompare(b.raider.name));
    return {
      totalMains: rosterStats.mains.length,
      completeCount,
      missing,
      targetMax,
    };
  }, [activeWeek, rosterStats.mains, weekReserves]);

  const filteredAwards = useMemo(
    () =>
      awards.filter((a) => {
        if (!isCountedLootAward(a, weeks)) return false;
        if (
          a.bnetCharacterId !== null &&
          nonRaiderLookup.bnetIds.has(Number(a.bnetCharacterId))
        ) {
          return false;
        }
        return !nonRaiderLookup.slugs.has(toSlug(a.characterSlug || a.characterName));
      }),
    [awards, nonRaiderLookup, weeks],
  );

  const twentyManNights = useMemo(
    () =>
      groupAttendanceByNight(
        dedupeAttendanceSnapshots(attendance).filter(is20ManAttendance),
      ),
    [attendance],
  );

  const recentAwards = filteredAwards.slice(0, 8);
  const latestLootAt = filteredAwards[0]?.awardedAt ?? null;
  const latestAttendance = twentyManNights[0] ?? null;
  const latestLog = wclReports[0] ?? null;

  const parseLeaderboard = useMemo(() => {
    return wclCharacterParses
      .filter((entry) => {
        if (entry.bestPerfAvg === null || !Number.isFinite(entry.bestPerfAvg)) {
          return false;
        }
        const slug = toSlug(entry.characterSlug || entry.characterName);
        return !nonRaiderLookup.slugs.has(slug);
      })
      .sort(
        (a, b) =>
          (b.bestPerfAvg ?? -1) - (a.bestPerfAvg ?? -1) ||
          a.characterName.localeCompare(b.characterName),
      )
      .slice(0, 8);
  }, [nonRaiderLookup.slugs, wclCharacterParses]);

  const consumablesLeaderboard = useMemo(() => {
    const reportsWithConsumes = wclReports
      .filter((r) => (r.consumables ?? []).length > 0)
      .slice()
      .sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime());

    if (reportsWithConsumes.length === 0) {
      return { totalPulls: 0, usedFallbackAll: false, rows: [] };
    }

    const cutoffMs = nowMs - 28 * 24 * 60 * 60 * 1000;
    const recentReports = reportsWithConsumes.filter((r) => {
      const ts = new Date(r.startTime).getTime();
      return Number.isFinite(ts) && ts >= cutoffMs;
    });
    const usedFallbackAll = recentReports.length === 0;
    const pool = usedFallbackAll ? reportsWithConsumes : recentReports;

    // Deduplicate overlapping reports by keeping newest report's entry for each (fightName, playerCount)
    const fightOwnerReport = new Map<string, string>();
    const playerStats = new Map<
      string,
      {
        name: string;
        className: string;
        pulls: number;
        foodHits: number;
        flaskOrElixirHits: number;
        bothHits: number;
      }
    >();
    let totalPulls = 0;

    for (const report of pool) {
      for (const fight of report.consumables ?? []) {
        if (!fight || !Array.isArray(fight.players)) continue;
        const playerCount = fight.players.length;
        if (playerCount < 16 || playerCount > 25) continue;

        const key = `${fight.fightName.trim().toLowerCase()}::${playerCount}`;
        const owner = fightOwnerReport.get(key);
        if (!owner) {
          fightOwnerReport.set(key, report.code);
        } else if (owner !== report.code) {
          continue;
        }

        totalPulls += 1;
        for (const p of fight.players) {
          const slug = toSlug(p.name);
          if (!slug || nonRaiderLookup.slugs.has(slug)) continue;
          const hasFood = Boolean(p.hasFood);
          const hasFlaskOrElixir = Boolean(p.hasFlask || p.hasElixir);
          const hasBoth = hasFood && hasFlaskOrElixir;

          const existing = playerStats.get(slug);
          if (existing) {
            existing.pulls += 1;
            if (hasFood) existing.foodHits += 1;
            if (hasFlaskOrElixir) existing.flaskOrElixirHits += 1;
            if (hasBoth) existing.bothHits += 1;
          } else {
            playerStats.set(slug, {
              name: p.name,
              className: p.className,
              pulls: 1,
              foodHits: hasFood ? 1 : 0,
              flaskOrElixirHits: hasFlaskOrElixir ? 1 : 0,
              bothHits: hasBoth ? 1 : 0,
            });
          }
        }
      }
    }

    const rows = Array.from(playerStats.values())
      .map((s) => ({
        name: s.name,
        className: s.className,
        pulls: s.pulls,
        bothHits: s.bothHits,
        foodPct: Math.round((s.foodHits / s.pulls) * 100),
        flaskOrElixirPct: Math.round((s.flaskOrElixirHits / s.pulls) * 100),
        scorePct: Math.round((s.bothHits / s.pulls) * 100),
      }))
      .sort(
        (a, b) =>
          b.scorePct - a.scorePct || b.pulls - a.pulls || a.name.localeCompare(b.name),
      )
      .slice(0, 8);

    return { totalPulls, usedFallbackAll, rows };
  }, [nonRaiderLookup.slugs, nowMs, wclReports]);

  const showParseLeaderboard =
    wclCanSeeParses &&
    (wclCharacterParses.length > 0 || wclReports.some((r) => r.rankings.length > 0));
  const showConsumablesLeaderboard =
    wclCanSeeConsumables && wclReports.some((r) => (r.consumables ?? []).length > 0);

  const blpLeaderboard = useMemo(() => {
    const merged = new Map<string, { name: string; bonusRoll: number; classId: WowClassId | null }>();
    for (const b of blpBalances) {
      if (b.bonusRoll <= 0) continue;
      if (nonRaiderLookup.bnetIds.has(Number(b.bnetCharacterId))) continue;
      const slug = toSlug(b.characterSlug || b.characterName);
      if (nonRaiderLookup.slugs.has(slug)) continue;
      const prev = merged.get(slug);
      if (!prev || b.bonusRoll > prev.bonusRoll) {
        merged.set(slug, {
          name: b.characterName,
          bonusRoll: b.bonusRoll,
          classId: classBySlug.get(slug) ?? null,
        });
      }
    }
    return Array.from(merged.values()).sort(
      (a, b) => b.bonusRoll - a.bonusRoll || a.name.localeCompare(b.name),
    );
  }, [blpBalances, classBySlug, nonRaiderLookup]);

  const attendanceLeaders = useMemo(() => {
    const cutoffMs = nowMs - 28 * 24 * 60 * 60 * 1000;
    const recentNights = twentyManNights.filter((n) => {
      const ts = new Date(n.dateIso).getTime();
      return Number.isFinite(ts) && ts >= cutoffMs;
    });
    const pool = recentNights.length > 0 ? recentNights : twentyManNights;
    if (pool.length === 0) {
      return {
        totalNights: 0,
        leaders: [] as Array<{ name: string; count: number; pct: number; classId: WowClassId | null }>,
      };
    }

    const counts = new Map<string, { name: string; count: number; classId: WowClassId | null }>();
    for (const night of pool) {
      const seenInNight = new Set<string>();
      for (const att of night.attendees) {
        const slug = toSlug(att.character_slug || att.character_name);
        if (!slug || seenInNight.has(slug) || nonRaiderLookup.slugs.has(slug)) continue;
        seenInNight.add(slug);
        const existing = counts.get(slug);
        if (existing) {
          existing.count += 1;
        } else {
          counts.set(slug, {
            name: att.character_name,
            count: 1,
            classId: att.class_id ?? classBySlug.get(slug) ?? null,
          });
        }
      }
    }
    const leaders = Array.from(counts.values())
      .map((entry) => ({
        ...entry,
        pct: Math.round((entry.count / pool.length) * 100),
      }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 5);
    return { totalNights: pool.length, leaders };
  }, [classBySlug, nonRaiderLookup.slugs, nowMs, twentyManNights]);

  const hardReservesList = useMemo(() => {
    if (!activeWeek) return [];
    return (activeWeek.hardReservedItemIds ?? []).map((id) => {
      const meta = activeWeek.hardReserveMeta?.[String(id)];
      return {
        id,
        itemName: meta?.itemName || `Item #${id}`,
        recipient: meta?.recipient?.trim() || '',
      };
    });
  }, [activeWeek]);

  const splitSummaries = useMemo(() => {
    const byId = new Map(raiders.map((r) => [r.id, r]));
    return raidGroups.map((g) => {
      let tanks = 0;
      let healers = 0;
      let dps = 0;
      let filled = 0;
      for (const id of g.slots) {
        if (!id) continue;
        const r = byId.get(id);
        if (!r) continue;
        filled += 1;
        const role = getRaiderRole(r, raidSize);
        if (role === 'tank') tanks += 1;
        else if (role === 'healer') healers += 1;
        else dps += 1;
      }
      return {
        id: g.id,
        name: g.name,
        filled,
        total: g.slots.length,
        tanks,
        healers,
        dps,
      };
    });
  }, [raidGroups, raidSize, raiders]);

  const srPercent =
    srProgress.totalMains > 0
      ? Math.round((srProgress.completeCount / srProgress.totalMains) * 100)
      : 0;

  const activeWeekLink = activeWeek
    ? `${getGuildShareUrl(guildProfile.id)}?tab=sr&week=${activeWeek.id}`
    : `${getGuildShareUrl(guildProfile.id)}?tab=sr`;

  const accentHex = /^#[0-9a-fA-F]{6}$/.test(guildProfile.accentColor ?? '')
    ? (guildProfile.accentColor as string)
    : '#5865f2';

  return (
    <div className="mx-auto w-full max-w-[1720px] space-y-4 px-3 py-3 sm:px-6 sm:py-4">
      {canEdit &&
        !setupChecklistDismissed &&
        onOpenSetupWizard &&
        onDismissSetupChecklist && (
          <SetupChecklistCard
            guildName={guildProfile.name}
            hasIdentity={Boolean(guildProfile.raidSchedule?.trim())}
            hasRoster={raiders.length > 0}
            hasDiscordWebhook={hasDiscordWebhook}
            hasCraftBotChannel={Boolean(guildProfile.craftDiscordChannelId)}
            hasWcl={hasWclCredentials}
            onOpenWizard={onOpenSetupWizard}
            onDismiss={onDismissSetupChecklist}
          />
        )}

      {/* Top Hero Card */}
      <section
        className="relative overflow-hidden rounded-xl border border-[#2d2f36] border-t-2 bg-[#1e1f22] p-4 shadow-xl sm:p-5"
        style={{ borderTopColor: accentHex }}
      >
        <img
          src="/images/hero-hyjal.jpg"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-right opacity-20"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background: `linear-gradient(110deg, #141517 20%, rgba(20,21,23,0.82) 65%, rgba(20,21,23,0.55) 100%), radial-gradient(circle at 90% 15%, ${accentHex}2a, transparent 55%)`,
          }}
        />
        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3.5">
            <GuildEmblem size={52} logoUrl={guildProfile.logoUrl} alt={`${guildProfile.name} logo`} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold tracking-tight text-[#f2f3f5] sm:text-xl">
                  {guildProfile.name}
                </h2>
                <span className="rounded-full border border-[#2d2f36] bg-[#141517] px-2.5 py-0.5 text-[11px] font-medium text-[#b5bac1]">
                  {guildProfile.serverName}
                </span>
                {activeWeek && enableSoftres && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                      activeWeek.locked
                        ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                        : 'border-[#23a559]/40 bg-[#23a559]/15 text-[#6ee7a0]'
                    }`}
                  >
                    {activeWeek.locked ? <Lock size={10} /> : <Sparkles size={10} />}
                    {activeWeek.locked ? 'SR Locked' : 'SR Open'}
                  </span>
                )}
                {guildProfile.recruitmentStatus && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                      guildProfile.recruitmentStatus === 'open'
                        ? 'border-[#23a559]/40 bg-[#23a559]/15 text-[#6ee7a0]'
                        : guildProfile.recruitmentStatus === 'selective'
                          ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                          : 'border-[#2d2f36] bg-[#141517] text-[#949ba4]'
                    }`}
                    title={guildProfile.recruitmentNote ?? undefined}
                  >
                    Recruiting: {guildProfile.recruitmentStatus}
                  </span>
                )}
              </div>

              {(guildProfile.raidSchedule || guildProfile.recruitmentNote) && (
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[#b5bac1]">
                  {guildProfile.raidSchedule && (
                    <span className="inline-flex items-center gap-1">
                      <Clock size={11} style={{ color: accentHex }} />
                      {guildProfile.raidSchedule}
                    </span>
                  )}
                  {guildProfile.recruitmentNote && (
                    <span className="text-[#949ba4]">{guildProfile.recruitmentNote}</span>
                  )}
                </div>
              )}

              {activeWeek && enableSoftres ? (
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#b5bac1]">
                  <span className="inline-flex items-center gap-1 font-medium text-[#f2f3f5]">
                    <Calendar size={13} className="text-[#5865f2]" />
                    {activeWeek.label}
                  </span>
                  {activeWeek.enabledRaids.length > 0 && (
                    <span>
                      {activeWeek.enabledRaids.map(getRaidDisplayName).join(' + ')}
                    </span>
                  )}
                  {activeWeek.lockAt && !activeWeek.locked && (
                    <span className="inline-flex items-center gap-1 text-amber-300">
                      <Clock size={12} />
                      Locks {formatRelativeTime(activeWeek.lockAt, nowMs).toLowerCase()}
                    </span>
                  )}
                </div>
              ) : (
                <p className="mt-1 text-xs text-[#949ba4]">
                  Guild hub — roster readiness, loot history, and raid splits at a glance.
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {enableSoftres && (
              <>
                <button
                  type="button"
                  onClick={() => onGoToSoftRes(activeWeek?.id ?? null)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#5865f2] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#4752c4]"
                >
                  <Gavel size={14} />
                  {activeWeek?.locked ? 'View Soft Reserves' : 'Set Soft Reserves'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(activeWeekLink);
                      setCopiedSrLink(true);
                      window.setTimeout(() => setCopiedSrLink(false), 2000);
                    } catch {
                      // ignore clipboard errors
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#2d2f36] bg-[#25272d] px-3 py-2 text-xs font-medium text-[#dbdee1] hover:bg-[#2c2e36] hover:text-white"
                >
                  {copiedSrLink ? <Check size={13} className="text-[#6ee7a0]" /> : <Copy size={13} />}
                  {copiedSrLink ? 'Copied Link!' : 'Copy SR Link'}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onGoToDraft}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2d2f36] bg-[#25272d] px-3 py-2 text-xs font-medium text-[#dbdee1] hover:bg-[#2c2e36] hover:text-white"
            >
              <LayoutGrid size={13} />
              Open Raid Draft
            </button>
          </div>
        </div>

        {/* SR Completion Progress Bar */}
        {enableSoftres && activeWeek && (
          <div className="relative mt-4 border-t border-white/[0.08] pt-3.5">
            <div className="mb-1.5 flex items-center justify-between text-[11px]">
              <span className="font-medium text-[#b5bac1]">
                Weekly Soft-Reserve Completion (Main Raiders)
              </span>
              <span className="font-semibold tabular-nums text-[#f2f3f5]">
                {srProgress.completeCount} / {srProgress.totalMains} complete ({srPercent}%)
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full border border-white/[0.06] bg-[#141517]/90">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#5865f2] to-[#23a559] transition-all duration-300"
                style={{ width: `${srPercent}%` }}
              />
            </div>
          </div>
        )}
      </section>

      {/* Quick KPI Row */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button
          type="button"
          onClick={onGoToRoster}
          className="rounded-lg border border-[#2d2f36] bg-[#1e1f22] p-3.5 text-left transition-colors hover:border-[#5865f2]/60"
        >
          <div className="flex items-center justify-between text-[11px] font-medium text-[#949ba4]">
            <span>Active Raiders</span>
            <Users size={13} className="text-[#5865f2]" />
          </div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-[#f2f3f5]">
            {rosterStats.active.length}
          </div>
          <div className="mt-0.5 text-[11px] text-[#949ba4] tabular-nums">
            {rosterStats.mains.length} {rosterStats.mains.length === 1 ? 'main' : 'mains'} ·{' '}
            {rosterStats.alts.length} {rosterStats.alts.length === 1 ? 'alt' : 'alts'}
            {rosterStats.nonRaiders.length > 0 && (
              <span className="text-[#7c828d]">
                {' '}
                ({rosterStats.nonRaiders.length} non-raider
                {rosterStats.nonRaiders.length === 1 ? '' : 's'} excluded)
              </span>
            )}
          </div>
        </button>

        <button
          type="button"
          onClick={() => (enableSoftres ? onGoToSoftRes(activeWeek?.id ?? null) : onGoToRoster())}
          className="rounded-lg border border-[#2d2f36] bg-[#1e1f22] p-3.5 text-left transition-colors hover:border-[#5865f2]/60"
        >
          <div className="flex items-center justify-between text-[11px] font-medium text-[#949ba4]">
            <span>SR Status</span>
            <Gavel size={13} className="text-purple-400" />
          </div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-[#f2f3f5]">
            {!enableSoftres
              ? 'Off'
              : activeWeek
                ? activeWeek.locked
                  ? 'Locked'
                  : `${srProgress.missing.length} left`
                : 'No Week'}
          </div>
          <div className="mt-0.5 text-[11px] text-[#949ba4]">
            {!enableSoftres
              ? 'Soft-Res tab disabled'
              : activeWeek
                ? `${weekReserves.length} reserves · ${activeWeek.maxReserves} max/player`
                : 'Create a week in Loot & SR'}
          </div>
        </button>

        <button
          type="button"
          onClick={onGoToLootHistory}
          className="rounded-lg border border-[#2d2f36] bg-[#1e1f22] p-3.5 text-left transition-colors hover:border-[#5865f2]/60"
        >
          <div className="flex items-center justify-between text-[11px] font-medium text-[#949ba4]">
            <span>BLP Eligible</span>
            <Award size={13} className="text-purple-300" />
          </div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-[#f2f3f5]">
            {blpLeaderboard.length}
          </div>
          <div className="mt-0.5 text-[11px] text-[#949ba4]">
            {blpLeaderboard.length > 0
              ? `Top bonus: +${blpLeaderboard[0].bonusRoll} BLP`
              : 'Players with +10+ BLP'}
          </div>
        </button>

        <div className="rounded-lg border border-[#2d2f36] bg-[#1e1f22] p-3.5">
          <div className="flex items-center justify-between text-[11px] font-medium text-[#949ba4]">
            <span>Last Sync</span>
            <ShieldCheck size={13} className="text-[#23a559]" />
          </div>
          <div className="mt-1.5 text-lg font-bold text-[#f2f3f5]">
            {guildProfile.bnetLastSyncedAt
              ? formatRelativeTime(guildProfile.bnetLastSyncedAt, nowMs)
              : 'Not synced'}
          </div>
          <div className="mt-0.5 text-[11px] text-[#949ba4]">
            Loot: {latestLootAt ? formatRelativeTime(latestLootAt, nowMs) : 'None yet'}
          </div>
        </div>
      </section>

      {/* 2-Column Action & Activity Grid */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Left: Needs Attention */}
        <div className="space-y-3 rounded-lg border border-[#2d2f36] bg-[#1e1f22] p-4">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#b5bac1]">
              <AlertTriangle size={13} className="text-amber-400" />
              Needs Attention
            </h3>
          </div>

          {/* Missing SRs */}
          {enableSoftres && activeWeek && (
            <div className="rounded-lg border border-[#2d2f36] bg-[#141517] p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#f2f3f5]">
                  Main Raiders Missing SRs
                </span>
                <button
                  type="button"
                  onClick={() => onGoToSoftRes(activeWeek.id)}
                  className="text-[11px] font-medium text-[#8ea1e1] hover:underline"
                >
                  Open SR
                </button>
              </div>
              {srProgress.missing.length === 0 ? (
                <div className="mt-2 flex items-center gap-1.5 text-[11px] text-[#6ee7a0]">
                  <CheckCircle2 size={13} />
                  Every main raider has all {srProgress.targetMax} soft reserves set!
                </div>
              ) : (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {srProgress.missing.slice(0, 18).map(({ raider, count }) => (
                    <button
                      key={raider.id}
                      type="button"
                      onClick={() =>
                        openCharacterProfile({
                          name: raider.name,
                          bnetCharacterId: raider.bnetCharacterId ?? null,
                          classId: raider.classId,
                        })
                      }
                      className="rounded border border-[#2d2f36] bg-[#1e1f22] px-2 py-0.5 text-[11px] font-medium transition-colors hover:border-[#5865f2]/60 hover:underline"
                      style={{ color: WOW_CLASSES[raider.classId].color }}
                    >
                      {raider.name}{' '}
                      <span className="text-[#949ba4]">
                        ({count}/{srProgress.targetMax})
                      </span>
                    </button>
                  ))}
                  {srProgress.missing.length > 18 && (
                    <span className="rounded bg-[#1e1f22] px-2 py-0.5 text-[11px] text-[#949ba4]">
                      +{srProgress.missing.length - 18} more
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Hard Reserves */}
          {enableSoftres && activeWeek && (
            <div className="rounded-lg border border-[#2d2f36] bg-[#141517] p-3 text-xs">
              <div className="font-semibold text-[#f2f3f5]">
                Hard Reserved This Week ({hardReservesList.length})
              </div>
              {hardReservesList.length === 0 ? (
                <p className="mt-1 text-[11px] text-[#949ba4]">
                  No hard reserves set for {activeWeek.label}.
                </p>
              ) : (
                <div className="mt-2 space-y-1">
                  {hardReservesList.slice(0, 6).map((hr) => (
                    <div
                      key={hr.id}
                      className="flex items-center justify-between gap-2 text-[11px]"
                    >
                      <a
                        href={`https://www.wowhead.com/forever/item=${hr.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="truncate font-medium text-amber-300 hover:underline"
                      >
                        {hr.itemName}
                      </a>
                      {hr.recipient && (
                        <span className="shrink-0 text-[#949ba4]">{hr.recipient}</span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Onyxia Attunement Gaps */}
          <div className="rounded-lg border border-[#2d2f36] bg-[#141517] p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#f2f3f5]">
                Onyxia Attunement (40-Man)
              </span>
              <button
                type="button"
                onClick={onGoToRoster}
                className="text-[11px] font-medium text-[#8ea1e1] hover:underline"
              >
                Manage Roster
              </button>
            </div>
            <p className="mt-1 text-[11px] text-[#949ba4] tabular-nums">
              {rosterStats.active.length - rosterStats.missingOny.length} /{' '}
              {rosterStats.active.length} active raiders attuned
              {rosterStats.missingOny.length > 0
                ? ` · ${rosterStats.missingOny.length} remaining`
                : ' — ready for Onyxia!'}
            </p>
          </div>

          {/* Draft Split Summary (only when draft is public or officer) */}
          {!draftHiddenForViewer && splitSummaries.length > 0 && (
            <div className="rounded-lg border border-[#2d2f36] bg-[#141517] p-3 text-xs">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-semibold text-[#f2f3f5]">Current Raid Splits</span>
                <button
                  type="button"
                  onClick={onGoToDraft}
                  className="text-[11px] font-medium text-[#8ea1e1] hover:underline"
                >
                  Open Draft
                </button>
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {splitSummaries.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-[11px]"
                  >
                    <span className="font-semibold text-[#f2f3f5]">{s.name}</span>
                    <span className="tabular-nums text-[#b5bac1]">
                      {s.filled}/{s.total} · {s.tanks}T {s.healers}H {s.dps}D
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right: Recent Loot & Attendance Feed */}
        <div className="flex flex-col rounded-lg border border-[#2d2f36] bg-[#1e1f22] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#b5bac1]">
              <Gavel size={13} className="text-[#23a559]" />
              Recent Loot &amp; Attendance
            </h3>
            {enableSoftres && (
              <button
                type="button"
                onClick={onGoToLootHistory}
                className="text-[11px] font-medium text-[#8ea1e1] hover:underline"
              >
                Full Loot History
              </button>
            )}
          </div>

          {loading ? (
            <p className="py-6 text-center text-xs text-[#949ba4]">Loading recent activity...</p>
          ) : recentAwards.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#949ba4]">
              No loot awards recorded yet.
            </p>
          ) : (
            <div className="divide-y divide-[#2d2f36]/70 overflow-hidden rounded-lg border border-[#2d2f36] bg-[#141517]">
              {recentAwards.map((award) => {
                const badge = CAT_BADGE[award.category] ?? CAT_BADGE.mainspec;
                const clsColor =
                  (award.classId && WOW_CLASSES[award.classId]?.color) ||
                  (classBySlug.get(toSlug(award.characterName))
                    ? WOW_CLASSES[classBySlug.get(toSlug(award.characterName))!].color
                    : '#f2f3f5');
                return (
                  <div
                    key={award.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            openCharacterProfile({
                              name: award.characterName,
                              bnetCharacterId: award.bnetCharacterId ?? null,
                              classId: award.classId ?? null,
                            })
                          }
                          className="font-semibold hover:underline"
                          style={{ color: clsColor }}
                        >
                          {award.characterName}
                        </button>
                        <span
                          className={`rounded border px-1 py-0.5 text-[9px] font-bold ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                        {award.itemId ? (
                          <a
                            href={`https://www.wowhead.com/forever/item=${award.itemId}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-w-0 items-center gap-1 truncate text-[#dbdee1] hover:text-[#d8b4fe] hover:underline"
                          >
                            <span className="truncate">{award.itemName}</span>
                            <ExternalLink size={10} className="shrink-0 text-[#949ba4]" />
                          </a>
                        ) : (
                          <span className="truncate text-[#dbdee1]">{award.itemName}</span>
                        )}
                      </div>
                    </div>
                    <span className="shrink-0 text-[11px] tabular-nums text-[#949ba4]">
                      {formatShortDate(award.awardedAt)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {latestAttendance && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#2d2f36] bg-[#141517] px-3 py-2.5 text-xs">
              <div className="min-w-0">
                <div className="font-semibold text-[#f2f3f5]">
                  Latest Raid Night: {latestAttendance.label}
                </div>
                <div className="text-[11px] text-[#949ba4]">
                  {latestAttendance.instanceNames.join(', ') || 'Raid'} · {latestAttendance.memberCount} raiders ·{' '}
                  {latestAttendance.bossCount} kill{latestAttendance.bossCount === 1 ? '' : 's'}
                </div>
              </div>
              <button
                type="button"
                onClick={onGoToAttendance}
                className="shrink-0 text-[11px] font-medium text-[#8ea1e1] hover:underline"
              >
                View All
              </button>
            </div>
          )}

          {latestLog && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#2d2f36] bg-[#141517] px-3 py-2.5 text-xs">
              <div className="min-w-0">
                <div className="truncate font-semibold text-[#f2f3f5]">
                  Latest Log: {latestLog.title}
                </div>
                <div className="text-[11px] text-[#949ba4]">
                  {latestLog.zoneName || 'Raid'} ·{' '}
                  <span className="text-[#6ee7a0]">{latestLog.bossKills} kills</span>
                  {latestLog.bossWipes > 0 ? ` / ${latestLog.bossWipes} wipes` : ''} ·{' '}
                  {formatShortDate(latestLog.startTime)}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2.5">
                {onGoToLogs && (
                  <button
                    type="button"
                    onClick={onGoToLogs}
                    className="text-[11px] font-medium text-[#8ea1e1] hover:underline"
                  >
                    Logs Tab
                  </button>
                )}
                <a
                  href={`https://${latestLog.endpointHost}/reports/${latestLog.code}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#b5bac1] hover:text-white"
                >
                  WCL <ExternalLink size={10} />
                </a>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* WCL Leaderboards Row */}
      {(showParseLeaderboard || showConsumablesLeaderboard) && (
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {showParseLeaderboard && (
            <div className="rounded-lg border border-[#2d2f36] bg-[#1e1f22] p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#b5bac1]">
                    <Trophy size={13} className="text-[#ff8000]" />
                    Parse Leaderboard (Best Perf. Avg)
                  </h3>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                      wclShowParsesPublic
                        ? 'border-[#23a559]/40 bg-[#23a559]/15 text-[#6ee7a0]'
                        : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                    }`}
                  >
                    {wclShowParsesPublic ? 'Public' : 'Officers'}
                  </span>
                </div>
                {onGoToLogs && (
                  <button
                    type="button"
                    onClick={() => onGoToLogs?.()}
                    className="shrink-0 text-[11px] font-medium text-[#8ea1e1] hover:underline"
                  >
                    View All →
                  </button>
                )}
              </div>

              {wclCharacterParses.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[#2d2f36] bg-[#141517] px-3 py-5 text-center text-xs text-[#949ba4]">
                  Click <strong className="text-[#f2f3f5]">Sync Latest</strong> on the Logs tab to
                  pull WCL Best Perf. Avg.
                </div>
              ) : parseLeaderboard.length === 0 ? (
                <p className="py-4 text-center text-xs text-[#949ba4]">
                  No active raider parse averages available yet.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {parseLeaderboard.map((entry, idx) => {
                    const clsColor =
                      getWclClassColor(entry.className) !== '#f2f3f5'
                        ? getWclClassColor(entry.className)
                        : classBySlug.get(toSlug(entry.characterSlug || entry.characterName))
                          ? WOW_CLASSES[
                              classBySlug.get(toSlug(entry.characterSlug || entry.characterName))!
                            ].color
                          : '#f2f3f5';
                    return (
                      <div
                        key={`${entry.characterSlug || entry.characterName}-${entry.zoneId ?? 'z'}`}
                        className="flex items-center justify-between gap-2 rounded border border-[#2d2f36]/70 bg-[#141517] px-2.5 py-1.5 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="w-4 shrink-0 text-[10px] font-semibold tabular-nums text-[#7c828d]">
                            {idx + 1}.
                          </span>
                          {entry.wclUrl ? (
                            <a
                              href={entry.wclUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex min-w-0 items-center gap-1 truncate font-semibold hover:underline"
                              style={{ color: clsColor }}
                            >
                              <span className="truncate">{entry.characterName}</span>
                              <ExternalLink size={10} className="shrink-0 opacity-60" />
                            </a>
                          ) : (
                            <span className="truncate font-semibold" style={{ color: clsColor }}>
                              {entry.characterName}
                            </span>
                          )}
                          {entry.spec && (
                            <span className="hidden truncate text-[10px] text-[#949ba4] sm:inline">
                              {entry.spec}
                            </span>
                          )}
                        </div>
                        <span
                          className="shrink-0 text-xs font-bold tabular-nums"
                          style={{ color: getWclParseColor(entry.bestPerfAvg) }}
                        >
                          {entry.bestPerfAvg !== null ? entry.bestPerfAvg.toFixed(1) : '—'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {showConsumablesLeaderboard && (
            <div className="rounded-lg border border-[#2d2f36] bg-[#1e1f22] p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#b5bac1]">
                    <FlaskConical size={13} className="text-[#a855f7]" />
                    Consumables Leaderboard (20m)
                  </h3>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                      wclShowConsumablesPublic
                        ? 'border-[#23a559]/40 bg-[#23a559]/15 text-[#6ee7a0]'
                        : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                    }`}
                  >
                    {wclShowConsumablesPublic ? 'Public' : 'Officers'}
                  </span>
                </div>
                {onGoToLogs && (
                  <button
                    type="button"
                    onClick={() => onGoToLogs?.()}
                    className="shrink-0 text-[11px] font-medium text-[#8ea1e1] hover:underline"
                  >
                    View All →
                  </button>
                )}
              </div>

              {consumablesLeaderboard.rows.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[#2d2f36] bg-[#141517] px-3 py-5 text-center text-xs text-[#949ba4]">
                  No 20-man boss consumable checks recorded yet.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {consumablesLeaderboard.rows.map((entry, idx) => {
                    const tone = getComplianceTone(entry.scorePct);
                    const clsColor =
                      getWclClassColor(entry.className) !== '#f2f3f5'
                        ? getWclClassColor(entry.className)
                        : classBySlug.get(toSlug(entry.name))
                          ? WOW_CLASSES[classBySlug.get(toSlug(entry.name))!].color
                          : '#f2f3f5';
                    const tooltip = `${entry.bothHits}/${entry.pulls} pulls: Food ${entry.foodPct}% · Flask/Elixir ${entry.flaskOrElixirPct}%`;
                    return (
                      <div
                        key={entry.name}
                        title={tooltip}
                        className="flex items-center justify-between gap-2 rounded border border-[#2d2f36]/70 bg-[#141517] px-2.5 py-1.5 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="w-4 shrink-0 text-[10px] font-semibold tabular-nums text-[#7c828d]">
                            {idx + 1}.
                          </span>
                          <button
                            type="button"
                            onClick={() => openCharacterProfile({ name: entry.name })}
                            className="truncate font-semibold hover:underline"
                            style={{ color: clsColor }}
                          >
                            {entry.name}
                          </button>
                          <span className="shrink-0 text-[10px] tabular-nums text-[#7c828d]">
                            {entry.pulls}p
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <div className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-[#1e1f22] sm:block">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${entry.scorePct}%`,
                                backgroundColor: tone.bar,
                              }}
                            />
                          </div>
                          <span
                            className={`min-w-[44px] rounded-full border px-2 py-0.5 text-center text-[10px] font-bold tabular-nums ${tone.badge}`}
                          >
                            {entry.scorePct}%
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Bottom Spotlight Row */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {/* Highest BLP */}
        <div className="rounded-lg border border-[#2d2f36] bg-[#1e1f22] p-4">
          <h3 className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#b5bac1]">
            <Award size={13} className="text-purple-300" />
            Highest BLP
          </h3>
          {blpLeaderboard.length === 0 ? (
            <p className="text-xs text-[#949ba4]">No active BLP balances yet.</p>
          ) : (
            <div className="space-y-1.5">
              {blpLeaderboard.slice(0, 5).map((entry) => (
                <div
                  key={entry.name}
                  className="flex items-center justify-between rounded border border-[#2d2f36]/70 bg-[#141517] px-2.5 py-1.5 text-xs"
                >
                  <button
                    type="button"
                    onClick={() =>
                      openCharacterProfile({
                        name: entry.name,
                        classId: entry.classId ?? null,
                      })
                    }
                    className="truncate text-left font-semibold hover:underline"
                    style={{
                      color: entry.classId ? WOW_CLASSES[entry.classId].color : '#f2f3f5',
                    }}
                  >
                    {entry.name}
                  </button>
                  <span className="shrink-0 rounded-full border border-[#a855f7]/45 bg-[#a855f7]/15 px-2 py-0.5 text-[10px] font-bold tabular-nums text-[#d8b4fe]">
                    +{entry.bonusRoll}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Attendance Leaders */}
        <div className="rounded-lg border border-[#2d2f36] bg-[#1e1f22] p-4">
          <h3 className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#b5bac1]">
            <CheckCircle2 size={13} className="text-[#23a559]" />
            Attendance Leaders (20m)
          </h3>
          {attendanceLeaders.leaders.length === 0 ? (
            <p className="text-xs text-[#949ba4]">No raid nights recorded yet.</p>
          ) : (
            <div className="space-y-1.5">
              {attendanceLeaders.leaders.map((entry) => (
                <div
                  key={entry.name}
                  className="flex items-center justify-between rounded border border-[#2d2f36]/70 bg-[#141517] px-2.5 py-1.5 text-xs"
                >
                  <button
                    type="button"
                    onClick={() =>
                      openCharacterProfile({
                        name: entry.name,
                        classId: entry.classId ?? null,
                      })
                    }
                    className="truncate text-left font-semibold hover:underline"
                    style={{
                      color: entry.classId ? WOW_CLASSES[entry.classId].color : '#f2f3f5',
                    }}
                  >
                    {entry.name}
                  </button>
                  <span className="shrink-0 tabular-nums text-[11px] text-[#6ee7a0]">
                    {entry.count}/{attendanceLeaders.totalNights} ({entry.pct}%)
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Role Breakdown */}
        <div className="rounded-lg border border-[#2d2f36] bg-[#1e1f22] p-4">
          <h3 className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#b5bac1]">
            <Users size={13} className="text-[#5865f2]" />
            Roster Roles ({raidSize}m)
          </h3>
          <div className="space-y-2.5">
            {(['tank', 'healer', 'melee', 'ranged'] as RaidRole[]).map((role) => {
              const count = rosterStats.roleCounts[role];
              const pct =
                rosterStats.active.length > 0
                  ? Math.round((count / rosterStats.active.length) * 100)
                  : 0;
              return (
                <div key={role} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1.5 font-medium text-[#dbdee1]">
                      <RoleIcon role={role} size={13} />
                      {ROLE_META[role].label}
                    </span>
                    <span className="tabular-nums text-[11px] text-[#949ba4]">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#141517]">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: ROLE_BAR_COLOR[role],
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
