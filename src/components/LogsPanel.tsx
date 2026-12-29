import {
  Activity,
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  FlaskConical,
  HeartPulse,
  Minus,
  RefreshCw,
  ScrollText,
  Shield,
  Skull,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { WOW_CLASSES } from '../data/wowForever';
import { useCharacterProfile } from '../lib/characterProfileContext';
import {
  invokeWclAnalyzeReport,
  invokeWclSync,
  rpcGetWclReports,
  rpcUpdateWclSettings,
} from '../lib/supabaseSync';
import type { GuildProfile, WclReport, WclReportsResponse, WowClassId } from '../types';

interface LogsPanelProps {
  guildProfile: GuildProfile;
  officerPasscode: string;
  canEdit: boolean;
  isSupabaseConfigured: boolean;
  hasWclCredentials: boolean;
  onGuildProfileUpdated: () => void | Promise<void>;
}

function formatDuration(sec: number): string {
  if (!sec || sec <= 0) return '—';
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

function getParseColor(pct: number | null): string {
  if (pct === null) return '#949ba4';
  if (pct === 100) return '#e5cc80';
  if (pct >= 99) return '#e268a8';
  if (pct >= 95) return '#ff8000';
  if (pct >= 75) return '#a335ee';
  if (pct >= 50) return '#0070ff';
  if (pct >= 25) return '#1eff00';
  return '#9d9d9d';
}

function getClassColor(className: string): string {
  const key = className.trim().toLowerCase() as WowClassId;
  return WOW_CLASSES[key]?.color ?? '#f2f3f5';
}

export function LogsPanel({
  guildProfile,
  officerPasscode,
  canEdit,
  isSupabaseConfigured,
  hasWclCredentials,
  onGuildProfileUpdated,
}: LogsPanelProps) {
  const { openCharacterProfile } = useCharacterProfile();
  const [data, setData] = useState<WclReportsResponse>({
    isOfficer: false,
    canSeeParses: false,
    canSeeConsumables: false,
    reports: [],
  });
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [selectedFightId, setSelectedFightId] = useState<number | null>(null);
  const [missingConsumesOnly, setMissingConsumesOnly] = useState(false);
  const [view, setView] = useState<'fights' | 'parses' | 'consumables' | 'analysis'>('fights');
  const [parsesMode, setParsesMode] = useState<'overall' | 'report'>('overall');
  const [reportUrlInput, setReportUrlInput] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [analyzingCode, setAnalyzingCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    try {
      const resp = await rpcGetWclReports(guildProfile.id, officerPasscode);
      setData(resp);
      setSelectedCode((curr) =>
        curr && resp.reports.some((r) => r.code === curr)
          ? curr
          : (resp.reports[0]?.code ?? null),
      );
    } catch {
      // ignore if migration not applied yet
    } finally {
      setLoading(false);
    }
  }, [guildProfile.id, isSupabaseConfigured, officerPasscode]);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelled = false;
    void rpcGetWclReports(guildProfile.id, officerPasscode)
      .then((resp) => {
        if (cancelled) return;
        setData(resp);
        setSelectedCode((curr) =>
          curr && resp.reports.some((r) => r.code === curr)
            ? curr
            : (resp.reports[0]?.code ?? null),
        );
      })
      .catch(() => {
        // ignore if migration not applied yet
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [guildProfile.id, isSupabaseConfigured, officerPasscode]);

  const activeReport: WclReport | null =
    data.reports.find((r) => r.code === selectedCode) ?? data.reports[0] ?? null;

  const canSeeParses = canEdit || data.canSeeParses;
  const canSeeConsumables = canEdit || data.canSeeConsumables;

  const handleSync = async (specificUrl?: string, parsesOnly = false) => {
    setError(null);
    setNotice(null);
    setSyncing(true);
    try {
      const res = await invokeWclSync({
        guildId: guildProfile.id,
        passcode: officerPasscode || undefined,
        reportUrl: parsesOnly ? undefined : specificUrl?.trim() || undefined,
        syncAttendance: !parsesOnly,
        limit: parsesOnly ? undefined : 20,
        parsesOnly,
      });
      await Promise.all([loadReports(), onGuildProfileUpdated()]);
      if (!parsesOnly) setReportUrlInput('');
      setNotice(
        parsesOnly
          ? `Refreshed ${res.character_parses_synced ?? 0} character parse${res.character_parses_synced === 1 ? '' : 's'} (DPS & healer HPS).`
          : typeof res.total_found === 'number'
            ? `Synced ${res.synced_reports} of ${res.total_found} report${res.total_found === 1 ? '' : 's'}${
                typeof res.character_parses_synced === 'number'
                  ? ` and ${res.character_parses_synced} parses`
                  : ''
              }.`
            : `Synced ${res.synced_reports} report${res.synced_reports === 1 ? '' : 's'}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to sync WarcraftLogs.');
    } finally {
      setSyncing(false);
    }
  };

  const handleAnalyzeReport = async (code: string, force = false) => {
    setError(null);
    setNotice(null);
    setAnalyzingCode(code);
    try {
      const res = await invokeWclAnalyzeReport({
        guildId: guildProfile.id,
        passcode: officerPasscode || undefined,
        reportCode: code,
        force,
      });
      setData((prev) => ({
        ...prev,
        reports: prev.reports.map((r) =>
          r.code === code ? { ...r, analysis: res.analysis } : r,
        ),
      }));
      setNotice(
        res.cached
          ? 'Loaded cached analysis (no WCL API call needed).'
          : `Analyzed ${res.analysis.fightsAnalyzed} encounter${res.analysis.fightsAnalyzed === 1 ? '' : 's'} — cached for all officers.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to analyze report.');
    } finally {
      setAnalyzingCode(null);
    }
  };

  const handleTogglePublic = async (kind: 'parses' | 'consumables') => {
    setError(null);
    try {
      await rpcUpdateWclSettings({
        guildId: guildProfile.id,
        passcode: officerPasscode,
        ...(kind === 'parses'
          ? { showParsesPublic: !guildProfile.wclShowParsesPublic }
          : { showConsumablesPublic: !guildProfile.wclShowConsumablesPublic }),
      });
      await Promise.all([onGuildProfileUpdated(), loadReports()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update visibility.');
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1720px] space-y-4 px-4 py-4 sm:px-6">
      {/* Header & Sync Controls */}
      <section className="flex flex-col gap-3 rounded-lg border border-[#2d2f36] bg-[#1e1f22] p-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-[#f2f3f5]">
            <ScrollText size={17} className="text-[#5865f2]" />
            WarcraftLogs Reports
          </h2>
          <p className="mt-0.5 text-xs text-[#949ba4]">
            Boss kills, backup attendance, parse rankings, and consumable checks.
            {guildProfile.wclLastSyncedAt
              ? ` · Last sync ${new Date(guildProfile.wclLastSyncedAt).toLocaleString()}`
              : ''}
          </p>
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={reportUrlInput}
              onChange={(e) => setReportUrlInput(e.target.value)}
              placeholder="Paste WCL report URL or code..."
              className="w-60 rounded-md border border-[#2d2f36] bg-[#141517] px-2.5 py-1.5 text-xs text-[#f2f3f5] placeholder-[#949ba4] focus:border-[#5865f2] focus:outline-none"
            />
            <button
              type="button"
              disabled={syncing || !hasWclCredentials}
              onClick={() => void handleSync(undefined, true)}
              title="Quickly refresh Best Perf. Avg (DPS & healer HPS) without re-downloading reports"
              className="inline-flex items-center gap-1.5 rounded-md border border-[#5865f2]/50 bg-[#5865f2]/15 px-3 py-1.5 text-xs font-semibold text-[#c9cdfb] hover:bg-[#5865f2]/25 disabled:opacity-50"
            >
              <Trophy size={13} />
              Refresh Parses
            </button>
            <button
              type="button"
              disabled={syncing || !hasWclCredentials}
              onClick={() => void handleSync(reportUrlInput)}
              title="Sync up to 20 recent guild reports"
              className="inline-flex items-center gap-1.5 rounded-md bg-[#5865f2] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4752c4] disabled:opacity-50"
            >
              <RefreshCw size={13} className={syncing ? 'animate-spin' : ''} />
              {syncing
                ? 'Syncing...'
                : reportUrlInput.trim()
                  ? 'Import Report'
                  : 'Sync Latest'}
            </button>
          </div>
        )}
      </section>

      {error && (
        <div className="rounded-lg border border-[#f23f42]/45 bg-[#f23f42]/10 px-3.5 py-2.5 text-xs text-[#fda4af]">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-[#23a559]/45 bg-[#23a559]/10 px-3.5 py-2.5 text-xs text-[#6ee7a0]">
          {notice}
        </div>
      )}

      {!hasWclCredentials && canEdit && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          Add your WarcraftLogs API Client ID &amp; Secret in{' '}
          <strong>Settings &amp; Sync → Integrations → WarcraftLogs</strong> to pull reports,
          backup attendance, parses, and consumable checks.
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border border-[#2d2f36] bg-[#1e1f22] p-10 text-center text-xs text-[#949ba4]">
          Loading WarcraftLogs reports...
        </div>
      ) : data.reports.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#2d2f36] bg-[#1e1f22] p-10 text-center text-xs text-[#949ba4]">
          No WarcraftLogs reports synced yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
          {/* Left: Report List */}
          <div className="space-y-2">
            {data.reports.map((r) => {
              const selected = activeReport?.code === r.code;
              return (
                <button
                  key={r.code}
                  type="button"
                  onClick={() => {
                    setSelectedCode(r.code);
                    setSelectedFightId(null);
                  }}
                  className={`w-full rounded-lg border p-3 text-left transition-colors ${
                    selected
                      ? 'border-[#5865f2] bg-[#5865f2]/15'
                      : 'border-[#2d2f36] bg-[#1e1f22] hover:bg-[#25272d]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="truncate text-xs font-bold text-[#f2f3f5]">{r.title}</span>
                    <span className="shrink-0 text-[10px] text-[#949ba4]">
                      {new Date(r.startTime).toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                      })}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#b5bac1]">
                    <span>{r.zoneName || 'Raid'}</span>
                    <span>·</span>
                    <span className="text-[#6ee7a0]">{r.bossKills} kills</span>
                    {r.bossWipes > 0 && (
                      <span className="text-[#fda4af]">{r.bossWipes} wipes</span>
                    )}
                    <span>·</span>
                    <span>{formatDuration(r.durationSec)}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right: Active Report Detail */}
          {activeReport && (
            <div className="space-y-3 rounded-lg border border-[#2d2f36] bg-[#1e1f22] p-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#2d2f36] pb-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-[#f2f3f5]">{activeReport.title}</h3>
                    <a
                      href={`https://${activeReport.endpointHost}/reports/${activeReport.code}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded border border-[#2d2f36] bg-[#141517] px-2 py-0.5 text-[11px] font-medium text-[#8ea1e1] hover:text-white"
                    >
                      View on WCL <ExternalLink size={10} />
                    </a>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#949ba4]">
                    {activeReport.zoneName || 'Raid'} ·{' '}
                    {new Date(activeReport.startTime).toLocaleString()} ·{' '}
                    {activeReport.actors.length} raiders · {activeReport.bossKills} kills /{' '}
                    {activeReport.bossWipes} wipes
                    {activeReport.attendanceSyncedCount > 0
                      ? ` · ${activeReport.attendanceSyncedCount} attendance snapshots synced`
                      : ''}
                  </p>
                </div>

                {/* Officer Visibility Toggles */}
                {canEdit && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => void handleTogglePublic('parses')}
                      className={`inline-flex items-center gap-1 rounded border px-2 py-1 font-medium ${
                        guildProfile.wclShowParsesPublic
                          ? 'border-[#23a559]/50 bg-[#23a559]/15 text-[#6ee7a0]'
                          : 'border-[#2d2f36] bg-[#141517] text-[#949ba4] hover:text-[#f2f3f5]'
                      }`}
                      title="Toggle whether non-officers can see Parse Rankings"
                    >
                      {guildProfile.wclShowParsesPublic ? <Eye size={11} /> : <EyeOff size={11} />}
                      Parses: {guildProfile.wclShowParsesPublic ? 'Public' : 'Officers'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleTogglePublic('consumables')}
                      className={`inline-flex items-center gap-1 rounded border px-2 py-1 font-medium ${
                        guildProfile.wclShowConsumablesPublic
                          ? 'border-[#23a559]/50 bg-[#23a559]/15 text-[#6ee7a0]'
                          : 'border-[#2d2f36] bg-[#141517] text-[#949ba4] hover:text-[#f2f3f5]'
                      }`}
                      title="Toggle whether non-officers can see Consumable Checks"
                    >
                      {guildProfile.wclShowConsumablesPublic ? (
                        <Eye size={11} />
                      ) : (
                        <EyeOff size={11} />
                      )}
                      Consumes: {guildProfile.wclShowConsumablesPublic ? 'Public' : 'Officers'}
                    </button>
                  </div>
                )}
              </div>

              {/* Sub-view switcher */}
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => setView('fights')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold ${
                    view === 'fights'
                      ? 'bg-[#5865f2] text-white'
                      : 'bg-[#141517] text-[#b5bac1] hover:text-white'
                  }`}
                >
                  <Activity size={13} />
                  Encounters ({activeReport.fights.length})
                </button>
                {canSeeParses && (
                  <button
                    type="button"
                    onClick={() => setView('parses')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold ${
                      view === 'parses'
                        ? 'bg-[#5865f2] text-white'
                        : 'bg-[#141517] text-[#b5bac1] hover:text-white'
                    }`}
                  >
                    <Trophy size={13} />
                    Parses &amp; DPS
                  </button>
                )}
                {canSeeConsumables && (
                  <button
                    type="button"
                    onClick={() => setView('consumables')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold ${
                      view === 'consumables'
                        ? 'bg-[#5865f2] text-white'
                        : 'bg-[#141517] text-[#b5bac1] hover:text-white'
                    }`}
                  >
                    <FlaskConical size={13} />
                    Consumables
                  </button>
                )}
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setView('analysis')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold ${
                      view === 'analysis'
                        ? 'bg-[#5865f2] text-white'
                        : 'bg-[#141517] text-[#b5bac1] hover:text-white'
                    }`}
                  >
                    <Sparkles size={13} />
                    Analysis
                    {activeReport.analysis && (
                      <span className="h-1.5 w-1.5 rounded-full bg-[#6ee7a0]" />
                    )}
                  </button>
                )}
              </div>

              {/* Encounters View */}
              {view === 'fights' && (
                <div className="divide-y divide-[#2d2f36]/70 overflow-hidden rounded-lg border border-[#2d2f36] bg-[#141517]">
                  {activeReport.fights.length === 0 ? (
                    <p className="p-6 text-center text-xs text-[#949ba4]">
                      No encounter pulls recorded in this report.
                    </p>
                  ) : (
                    activeReport.fights.map((f) => (
                      <div
                        key={f.id}
                        className="flex items-center justify-between gap-2 px-3.5 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              f.kill
                                ? 'bg-[#23a559]/20 text-[#6ee7a0]'
                                : 'bg-[#f23f42]/20 text-[#fda4af]'
                            }`}
                          >
                            {f.kill ? 'KILL' : 'WIPE'}
                          </span>
                          <span className="font-semibold text-[#f2f3f5]">{f.name}</span>
                          {!f.kill && f.bossPercentage !== null && (
                            <span className="text-[11px] text-[#949ba4]">
                              ({f.bossPercentage}% left)
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-3 text-[11px] tabular-nums text-[#b5bac1]">
                          <span>{f.friendlyPlayers.length} players</span>
                          <span>{formatDuration(f.durationSec)}</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* Parses & DPS Rankings View */}
              {view === 'parses' && canSeeParses && (() => {
                const overallParses = (data.characterParses ?? [])
                  .slice()
                  .sort(
                    (a, b) =>
                      (b.bestPerfAvg ?? -1) - (a.bestPerfAvg ?? -1) ||
                      a.characterName.localeCompare(b.characterName),
                  );
                return (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[#2d2f36] bg-[#141517] p-1 text-xs w-fit">
                      <button
                        type="button"
                        onClick={() => setParsesMode('overall')}
                        className={`rounded-md px-3 py-1 font-semibold transition-colors ${
                          parsesMode === 'overall'
                            ? 'bg-[#5865f2] text-white'
                            : 'text-[#b5bac1] hover:text-white'
                        }`}
                      >
                        Best Perf. Avg (WCL)
                      </button>
                      <button
                        type="button"
                        onClick={() => setParsesMode('report')}
                        className={`rounded-md px-3 py-1 font-semibold transition-colors ${
                          parsesMode === 'report'
                            ? 'bg-[#5865f2] text-white'
                            : 'text-[#b5bac1] hover:text-white'
                        }`}
                      >
                        This Report
                      </button>
                    </div>

                    {parsesMode === 'overall' ? (
                      <div className="overflow-x-auto rounded-lg border border-[#2d2f36] bg-[#141517]">
                        {overallParses.length === 0 ? (
                          <p className="p-6 text-center text-xs text-[#949ba4]">
                            Click <strong className="text-[#f2f3f5]">Sync Latest</strong> to pull
                            each raider&apos;s Best Perf. Avg from WarcraftLogs.
                          </p>
                        ) : (
                          <table className="w-full text-left text-xs">
                            <thead className="border-b border-[#2d2f36] text-[10px] uppercase tracking-wider text-[#949ba4]">
                              <tr>
                                <th className="px-3 py-2">Character</th>
                                <th className="px-3 py-2">Zone</th>
                                <th className="px-3 py-2">Spec</th>
                                <th className="px-3 py-2 text-right">Best Perf. Avg</th>
                                <th className="px-3 py-2 text-right">Median Avg</th>
                                <th className="px-3 py-2 text-right">Kills</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#2d2f36]/60">
                              {overallParses.map((p) => (
                                <tr
                                  key={`${p.characterSlug || p.characterName}-${p.zoneId ?? 'z'}-${p.spec}`}
                                  className="hover:bg-[#1e1f22]/50"
                                >
                                  <td className="px-3 py-2 font-semibold">
                                    {p.wclUrl ? (
                                      <a
                                        href={p.wclUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-center gap-1 hover:underline"
                                        style={{ color: getClassColor(p.className) }}
                                      >
                                        <span>{p.characterName}</span>
                                        <ExternalLink size={10} className="opacity-65" />
                                      </a>
                                    ) : (
                                      <span style={{ color: getClassColor(p.className) }}>
                                        {p.characterName}
                                      </span>
                                    )}
                                  </td>
                                  <td className="px-3 py-2 text-[#b5bac1]">{p.zoneName || '—'}</td>
                                  <td className="px-3 py-2 text-[#b5bac1]">{p.spec || '—'}</td>
                                  <td
                                    className="px-3 py-2 text-right font-bold tabular-nums"
                                    style={{ color: getParseColor(p.bestPerfAvg) }}
                                  >
                                    {p.bestPerfAvg !== null ? p.bestPerfAvg.toFixed(1) : '—'}
                                  </td>
                                  <td
                                    className="px-3 py-2 text-right font-semibold tabular-nums"
                                    style={{ color: getParseColor(p.medianPerfAvg) }}
                                  >
                                    {p.medianPerfAvg !== null ? p.medianPerfAvg.toFixed(1) : '—'}
                                  </td>
                                  <td className="px-3 py-2 text-right tabular-nums text-[#dbdee1]">
                                    {p.bossKills}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </div>
                    ) : (
                      <div className="overflow-x-auto rounded-lg border border-[#2d2f36] bg-[#141517]">
                        {activeReport.rankings.length === 0 ? (
                          <p className="p-6 text-center text-xs text-[#949ba4]">
                            No parse rankings available for this report yet.
                          </p>
                        ) : (
                          <table className="w-full text-left text-xs">
                            <thead className="border-b border-[#2d2f36] text-[10px] uppercase tracking-wider text-[#949ba4]">
                              <tr>
                                <th className="px-3 py-2">Character</th>
                                <th className="px-3 py-2">Spec</th>
                                <th className="px-3 py-2 text-right">Best Parse</th>
                                <th className="px-3 py-2 text-right">Median</th>
                                <th className="px-3 py-2 text-right">Avg DPS</th>
                                <th className="px-3 py-2 text-right">Avg HPS</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#2d2f36]/60">
                              {activeReport.rankings.map((p) => (
                                <tr key={`${p.name}-${p.spec}`} className="hover:bg-[#1e1f22]/50">
                                  <td
                                    className="px-3 py-2 font-semibold"
                                    style={{ color: getClassColor(p.className) }}
                                  >
                                    {p.name}
                                  </td>
                                  <td className="px-3 py-2 text-[#b5bac1]">{p.spec || p.role}</td>
                                  <td
                                    className="px-3 py-2 text-right font-bold tabular-nums"
                                    style={{ color: getParseColor(p.bestParse) }}
                                  >
                                    {p.bestParse !== null ? p.bestParse : '—'}
                                  </td>
                                  <td
                                    className="px-3 py-2 text-right font-semibold tabular-nums"
                                    style={{ color: getParseColor(p.medianParse) }}
                                  >
                                    {p.medianParse !== null ? p.medianParse : '—'}
                                  </td>
                                  <td className="px-3 py-2 text-right tabular-nums text-[#dbdee1]">
                                    {p.avgDps > 0 ? p.avgDps.toLocaleString() : '—'}
                                  </td>
                                  <td className="px-3 py-2 text-right tabular-nums text-[#6ee7a0]">
                                    {p.avgHps > 0 ? p.avgHps.toLocaleString() : '—'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Consumables View (Per-Boss, Per-Player Matrix) */}
              {view === 'consumables' && canSeeConsumables && (() => {
                const fightEntries = (activeReport.consumables ?? []).filter(
                  (c): c is NonNullable<typeof c> =>
                    Boolean(c) && typeof c.fightId === 'number' && Array.isArray(c.players),
                );
                if (fightEntries.length === 0) {
                  return (
                    <div className="rounded-lg border border-dashed border-[#2d2f36] bg-[#141517] p-6 text-center text-xs text-[#949ba4]">
                      No per-boss consumable data yet — click{' '}
                      <strong className="text-[#f2f3f5]">Sync Latest</strong> (or re-import this
                      report URL) to pull per-player buff checks for every boss.
                    </div>
                  );
                }

                const chosenFight =
                  fightEntries.find((f) => f.fightId === selectedFightId) ?? fightEntries[0];
                const totalPlayers = chosenFight.players.length;
                const flaskCount = chosenFight.players.filter((p) => p.hasFlask).length;
                const elixirCount = chosenFight.players.filter((p) => p.hasElixir).length;
                const foodCount = chosenFight.players.filter((p) => p.hasFood).length;
                const rows = missingConsumesOnly
                  ? chosenFight.players.filter(
                      (p) => !p.hasFood || (!p.hasFlask && !p.hasElixir),
                    )
                  : chosenFight.players;

                return (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#2d2f36] bg-[#141517] px-3 py-2.5 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="text-[11px] font-medium text-[#949ba4]">Boss:</label>
                          <select
                            value={chosenFight.fightId}
                            onChange={(e) => setSelectedFightId(Number(e.target.value))}
                            style={{ colorScheme: 'dark' }}
                            className="rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1 text-xs font-medium text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                          >
                            {fightEntries.map((fe, idx) => (
                              <option
                                key={fe.fightId}
                                value={fe.fightId}
                                className="bg-[#1e1f22] text-[#f2f3f5]"
                              >
                                {fe.fightName} ({fe.kill ? 'Kill' : 'Wipe'}) #{idx + 1}
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            onClick={() => setMissingConsumesOnly((v) => !v)}
                            className={`rounded border px-2 py-1 text-[11px] font-semibold transition-colors ${
                              missingConsumesOnly
                                ? 'border-amber-500/60 bg-amber-500/20 text-amber-200'
                                : 'border-[#2d2f36] bg-[#1e1f22] text-[#b5bac1] hover:text-white'
                            }`}
                          >
                            Missing Only
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-[11px] tabular-nums text-[#b5bac1]">
                          <span>
                            Flask <strong className="text-purple-300">{flaskCount}/{totalPlayers}</strong>
                          </span>
                          <span>·</span>
                          <span>
                            Elixir <strong className="text-[#8ea1e1]">{elixirCount}/{totalPlayers}</strong>
                          </span>
                          <span>·</span>
                          <span>
                            Well Fed <strong className="text-amber-300">{foodCount}/{totalPlayers}</strong>
                          </span>
                        </div>
                      </div>
                      <p className="px-1 text-[11px] text-[#949ba4]">
                        Hover an Elixir or Flask badge to see exact buffs detected at pull.
                      </p>
                    </div>

                    <div className="overflow-x-auto rounded-lg border border-[#2d2f36] bg-[#141517]">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-[#2d2f36] text-[10px] uppercase tracking-wider text-[#949ba4]">
                          <tr>
                            <th className="px-3 py-2">Player</th>
                            <th className="px-3 py-2 text-center">Flask</th>
                            <th className="px-3 py-2 text-center">Elixir</th>
                            <th className="px-3 py-2 text-center">Well Fed</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#2d2f36]/60">
                          {rows.map((p) => (
                            <tr key={p.name} className="hover:bg-[#1e1f22]/50">
                              <td
                                className="px-3 py-2 font-semibold"
                                style={{ color: getClassColor(p.className) }}
                              >
                                {p.name}
                              </td>
                              <td className="px-3 py-2 text-center">
                                {p.hasFlask ? (
                                  <span
                                    title={p.flaskNames.join(', ')}
                                    className="inline-flex items-center gap-1 rounded border border-purple-500/40 bg-purple-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-purple-200"
                                  >
                                    <Check size={10} /> Flask
                                  </span>
                                ) : (
                                  <Minus size={12} className="mx-auto text-[#5a5e66]" />
                                )}
                              </td>
                              <td className="px-3 py-2 text-center">
                                {p.hasElixir ? (
                                  <span
                                    title={p.elixirNames.join(', ')}
                                    className="inline-flex items-center gap-1 rounded border border-[#5865f2]/40 bg-[#5865f2]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#c9cdfb]"
                                  >
                                    <Check size={10} /> {p.elixirNames.length}
                                  </span>
                                ) : (
                                  <Minus size={12} className="mx-auto text-[#5a5e66]" />
                                )}
                              </td>
                              <td className="px-3 py-2 text-center">
                                {p.hasFood ? (
                                  <span
                                    title={p.foodNames.length > 0 ? p.foodNames.join(', ') : 'Well Fed'}
                                    className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200"
                                  >
                                    <Check size={10} /> Yes
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-semibold text-[#fda4af]">
                                    Missing
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                          {rows.length === 0 && (
                            <tr>
                              <td
                                colSpan={4}
                                className="px-4 py-6 text-center text-xs text-[#6ee7a0]"
                              >
                                Every player on this boss had Well Fed and Flask/Elixir active!
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })()}

          {/* Tier 1 On-Demand Report Analysis View */}
          {view === 'analysis' && canEdit && activeReport && (
            <div className="space-y-3">
              {!activeReport.analysis ? (
                <div className="rounded-xl border border-dashed border-[#2d2f36] bg-[#141517] p-8 text-center">
                  <Sparkles size={26} className="mx-auto mb-2 text-[#5865f2]" />
                  <h4 className="text-sm font-bold text-[#f2f3f5]">
                    Tier 1 Report Analysis
                  </h4>
                  <p className="mx-auto mt-1 max-w-md text-xs text-[#949ba4]">
                    Pulls compact boss-encounter summaries from WarcraftLogs (Deaths &amp; killing
                    blows, Interrupts, Dispels, Key Raid Debuffs, and Healthstone/Potion/CD usage).
                    Cached in the database so reopening is instant.
                  </p>
                  <button
                    type="button"
                    disabled={analyzingCode === activeReport.code || !hasWclCredentials}
                    onClick={() => void handleAnalyzeReport(activeReport.code)}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#5865f2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4752c4] disabled:opacity-50"
                  >
                    <RefreshCw
                      size={13}
                      className={analyzingCode === activeReport.code ? 'animate-spin' : ''}
                    />
                    {analyzingCode === activeReport.code ? 'Analyzing...' : 'Analyze Report'}
                  </button>
                </div>
              ) : (
                (() => {
                  const a = activeReport.analysis;
                  return (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#2d2f36] bg-[#141517] px-3.5 py-2 text-[11px] text-[#949ba4]">
                        <span>
                          Analyzed <strong className="text-[#f2f3f5]">{a.fightsAnalyzed}</strong>{' '}
                          encounter{a.fightsAnalyzed === 1 ? '' : 's'} ·{' '}
                          <strong className="text-[#fda4af]">{a.totalDeaths}</strong> total death
                          {a.totalDeaths === 1 ? '' : 's'} ·{' '}
                          {new Date(a.analyzedAt).toLocaleString()}
                        </span>
                        <button
                          type="button"
                          disabled={analyzingCode === activeReport.code || !hasWclCredentials}
                          onClick={() => void handleAnalyzeReport(activeReport.code, true)}
                          className="inline-flex items-center gap-1 rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1 text-[11px] font-medium text-[#dbdee1] hover:border-[#5865f2]/60 hover:text-white disabled:opacity-50"
                        >
                          <RefreshCw
                            size={11}
                            className={analyzingCode === activeReport.code ? 'animate-spin' : ''}
                          />
                          {analyzingCode === activeReport.code ? 'Analyzing...' : 'Re-analyze'}
                        </button>
                      </div>

                      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                        {/* Deaths Card */}
                        <div className="rounded-lg border border-[#2d2f36] bg-[#141517] p-3.5">
                          <h4 className="mb-2.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#b5bac1]">
                            <Skull size={13} className="text-[#fda4af]" />
                            Deaths &amp; Killing Blows ({a.totalDeaths})
                          </h4>
                          {a.deaths.length === 0 ? (
                            <p className="text-xs text-[#6ee7a0]">Zero encounter deaths recorded!</p>
                          ) : (
                            <div className="space-y-1.5">
                              {a.deaths.map((d) => (
                                <div
                                  key={d.name}
                                  className="flex items-center justify-between gap-2 rounded border border-[#2d2f36]/70 bg-[#1e1f22] px-2.5 py-1.5 text-xs"
                                >
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => openCharacterProfile({ name: d.name })}
                                        className="truncate font-semibold hover:underline"
                                        style={{ color: getClassColor(d.className) }}
                                      >
                                        {d.name}
                                      </button>
                                      {d.count > 1 && (
                                        <span className="rounded bg-[#f23f42]/20 px-1.5 py-0 text-[10px] font-bold text-[#fda4af] tabular-nums">
                                          {d.count}x
                                        </span>
                                      )}
                                    </div>
                                    <div className="truncate text-[10px] text-[#949ba4]">
                                      {d.ability}
                                      {d.fightName ? ` · ${d.fightName}` : ''}
                                    </div>
                                  </div>
                                  {d.damage > 0 && (
                                    <span className="shrink-0 text-[10px] tabular-nums text-[#fda4af]">
                                      {d.damage.toLocaleString()}
                                    </span>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Key Raid Debuff Uptimes */}
                        <div className="rounded-lg border border-[#2d2f36] bg-[#141517] p-3.5">
                          <h4 className="mb-2.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#b5bac1]">
                            <Shield size={13} className="text-amber-300" />
                            Key Raid Debuff Uptimes
                          </h4>
                          {a.debuffs.length === 0 ? (
                            <p className="text-xs text-[#949ba4]">
                              No tracked raid debuffs detected on bosses.
                            </p>
                          ) : (
                            <div className="space-y-2">
                              {a.debuffs.map((db) => {
                                const color =
                                  db.uptimePct >= 85
                                    ? '#23a559'
                                    : db.uptimePct >= 60
                                      ? '#f59e0b'
                                      : '#f23f42';
                                return (
                                  <div key={db.name} className="space-y-0.5 text-xs">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="truncate text-[#dbdee1]">{db.name}</span>
                                      <span
                                        className="shrink-0 font-bold tabular-nums"
                                        style={{ color }}
                                      >
                                        {db.uptimePct}%
                                      </span>
                                    </div>
                                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1e1f22]">
                                      <div
                                        className="h-full rounded-full"
                                        style={{
                                          width: `${db.uptimePct}%`,
                                          backgroundColor: color,
                                        }}
                                      />
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* Interrupts */}
                        <div className="rounded-lg border border-[#2d2f36] bg-[#141517] p-3.5">
                          <h4 className="mb-2.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#b5bac1]">
                            <Activity size={13} className="text-[#38bdf8]" />
                            Interrupts
                          </h4>
                          {a.interrupts.length === 0 ? (
                            <p className="text-xs text-[#949ba4]">No interrupts logged.</p>
                          ) : (
                            <div className="space-y-1">
                              {a.interrupts.map((u) => (
                                <div
                                  key={u.name}
                                  className="flex items-center justify-between gap-2 rounded border border-[#2d2f36]/60 bg-[#1e1f22] px-2.5 py-1.5 text-xs"
                                >
                                  <div className="min-w-0">
                                    <button
                                      type="button"
                                      onClick={() => openCharacterProfile({ name: u.name })}
                                      className="truncate font-semibold hover:underline"
                                      style={{ color: getClassColor(u.className) }}
                                    >
                                      {u.name}
                                    </button>
                                    {u.topAbility && (
                                      <span className="ml-1.5 text-[10px] text-[#949ba4]">
                                        {u.topAbility}
                                      </span>
                                    )}
                                  </div>
                                  <span className="shrink-0 font-bold tabular-nums text-[#38bdf8]">
                                    {u.total}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Dispels & Survival Casts */}
                        <div className="space-y-3">
                          <div className="rounded-lg border border-[#2d2f36] bg-[#141517] p-3.5">
                            <h4 className="mb-2.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#b5bac1]">
                              <Sparkles size={13} className="text-purple-300" />
                              Dispels
                            </h4>
                            {a.dispels.length === 0 ? (
                              <p className="text-xs text-[#949ba4]">No dispels logged.</p>
                            ) : (
                              <div className="space-y-1">
                                {a.dispels.map((u) => (
                                  <div
                                    key={u.name}
                                    className="flex items-center justify-between gap-2 rounded border border-[#2d2f36]/60 bg-[#1e1f22] px-2.5 py-1.5 text-xs"
                                  >
                                    <div className="min-w-0">
                                      <button
                                        type="button"
                                        onClick={() => openCharacterProfile({ name: u.name })}
                                        className="truncate font-semibold hover:underline"
                                        style={{ color: getClassColor(u.className) }}
                                      >
                                        {u.name}
                                      </button>
                                      {u.topAbility && (
                                        <span className="ml-1.5 text-[10px] text-[#949ba4]">
                                          {u.topAbility}
                                        </span>
                                      )}
                                    </div>
                                    <span className="shrink-0 font-bold tabular-nums text-purple-300">
                                      {u.total}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="rounded-lg border border-[#2d2f36] bg-[#141517] p-3.5">
                            <h4 className="mb-2.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#b5bac1]">
                              <HeartPulse size={13} className="text-[#6ee7a0]" />
                              Survival &amp; Utility Casts
                            </h4>
                            {a.survivalCasts.length === 0 ? (
                              <p className="text-xs text-[#949ba4]">
                                No Healthstone / Potion / Rebirth / CD casts logged.
                              </p>
                            ) : (
                              <div className="space-y-1">
                                {a.survivalCasts.map((u) => (
                                  <div
                                    key={u.name}
                                    className="flex items-center justify-between gap-2 rounded border border-[#2d2f36]/60 bg-[#1e1f22] px-2.5 py-1.5 text-xs"
                                  >
                                    <div className="min-w-0">
                                      <button
                                        type="button"
                                        onClick={() => openCharacterProfile({ name: u.name })}
                                        className="truncate font-semibold hover:underline"
                                        style={{ color: getClassColor(u.className) }}
                                      >
                                        {u.name}
                                      </button>
                                      {u.topAbility && (
                                        <span className="ml-1.5 text-[10px] text-[#949ba4]">
                                          {u.topAbility}
                                        </span>
                                      )}
                                    </div>
                                    <span className="shrink-0 font-bold tabular-nums text-[#6ee7a0]">
                                      {u.total}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()
              )}
            </div>
          )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
