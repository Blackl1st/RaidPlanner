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
import { useCallback, useEffect, useMemo, useState } from 'react';
import { WOW_CLASSES } from '../data/wowForever';
import { useCharacterProfile } from '../lib/characterProfileContext';
import {
  invokeWclAnalyzeReport,
  invokeWclSync,
  rpcGetWclReports,
  rpcUpdateWclSettings,
} from '../lib/supabaseSync';
import type {
  GuildProfile,
  WclReport,
  WclReportsResponse,
  WowClassId,
} from '../types';

interface LogsPanelProps {
  guildProfile: GuildProfile;
  officerPasscode: string;
  canEdit: boolean;
  isSupabaseConfigured: boolean;
  hasWclCredentials: boolean;
  onGuildProfileUpdated: () => void | Promise<void>;
}

const HEALER_SPECS = new Set(['holy', 'discipline', 'restoration', 'mistweaver', 'preservation']);

function formatDuration(sec: number): string {
  if (!sec || sec <= 0) return '—';
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const rem = sec % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
  return `${rem}s`;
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
  const [topMode, setTopMode] = useState<'reports' | 'overall'>('reports');
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [selectedBossFightId, setSelectedBossFightId] = useState<number | null>(null);
  const [selectedConsumeFightId, setSelectedConsumeFightId] = useState<number | null>(null);
  const [selectedAnalysisFightId, setSelectedAnalysisFightId] = useState<number | null>(null);
  const [missingConsumesOnly, setMissingConsumesOnly] = useState(false);
  const [reportTab, setReportTab] = useState<'boss' | 'consumables' | 'analysis'>('boss');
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
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load WarcraftLogs reports.');
    } finally {
      setLoading(false);
    }
  }, [guildProfile.id, isSupabaseConfigured, officerPasscode]);

  useEffect(() => {
    let active = true;
    if (!isSupabaseConfigured) return;
    rpcGetWclReports(guildProfile.id, officerPasscode)
      .then((resp) => {
        if (!active) return;
        setData(resp);
        setSelectedCode((curr) =>
          curr && resp.reports.some((r) => r.code === curr)
            ? curr
            : (resp.reports[0]?.code ?? null),
        );
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load WarcraftLogs reports.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [guildProfile.id, isSupabaseConfigured, officerPasscode]);

  const activeReport: WclReport | null =
    data.reports.find((r) => r.code === selectedCode) ?? data.reports[0] ?? null;

  const canSeeParses = canEdit || data.canSeeParses;
  const canSeeConsumables = canEdit || data.canSeeConsumables;

  const wipeSummaryByBoss = useMemo(() => {
    const map = new Map<string, { wipes: number; bestPct: number | null }>();
    if (!activeReport) return map;
    for (const f of activeReport.fights) {
      if (f.kill) continue;
      const key = f.name.trim().toLowerCase();
      const prev = map.get(key) ?? { wipes: 0, bestPct: null };
      prev.wipes += 1;
      if (f.bossPercentage !== null && (prev.bestPct === null || f.bossPercentage < prev.bestPct)) {
        prev.bestPct = f.bossPercentage;
      }
      map.set(key, prev);
    }
    return map;
  }, [activeReport]);

  const reportSyncLimit = Math.min(25, Math.max(1, Math.floor(guildProfile.wclReportLimit ?? 5)));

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
        limit: parsesOnly ? undefined : reportSyncLimit,
        parsesOnly,
      });
      await Promise.all([loadReports(), onGuildProfileUpdated()]);
      if (!parsesOnly) setReportUrlInput('');
      if (res.parse_errors && res.parse_errors.length > 0) {
        setError(`Some character parse lookups failed: ${res.parse_errors.join(' | ')}`);
      }
      const skippedReportsText =
        typeof res.skipped_reports === 'number' && res.skipped_reports > 0
          ? ` (${res.skipped_reports} unchanged skipped)`
          : '';
      const skippedParsesText =
        typeof res.skipped_parses === 'number' && res.skipped_parses > 0
          ? ` (${res.skipped_parses} fresh skipped)`
          : '';
      setNotice(
        parsesOnly
          ? `Refreshed ${res.character_parses_synced ?? 0} character parse${res.character_parses_synced === 1 ? '' : 's'}${skippedParsesText}.`
          : typeof res.total_found === 'number'
            ? `Synced ${res.synced_reports} of ${res.total_found} report${res.total_found === 1 ? '' : 's'}${skippedReportsText}${
                typeof res.character_parses_synced === 'number'
                  ? ` and ${res.character_parses_synced} parse${res.character_parses_synced === 1 ? '' : 's'}${skippedParsesText}`
                  : ''
              }.`
            : `Synced ${res.synced_reports} report${res.synced_reports === 1 ? '' : 's'}${
                typeof res.character_parses_synced === 'number'
                  ? ` and ${res.character_parses_synced} parse${res.character_parses_synced === 1 ? '' : 's'}${skippedParsesText}`
                  : ''
              }.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to sync WarcraftLogs.');
    } finally {
      setSyncing(false);
    }
  };

  const handleAnalyzeReport = async (
    code: string,
    force = false,
    fightId: number | null = null,
    fightLabel?: string,
  ) => {
    setError(null);
    setNotice(null);
    setAnalyzingCode(code);
    try {
      const res = await invokeWclAnalyzeReport({
        guildId: guildProfile.id,
        passcode: officerPasscode || undefined,
        reportCode: code,
        fightId,
        force,
      });
      setData((prev) => ({
        ...prev,
        reports: prev.reports.map((r) =>
          r.code === code ? { ...r, analysis: res.analysis } : r,
        ),
      }));
      const slice =
        fightId !== null ? res.analysis.byFight?.[String(fightId)] : res.analysis;
      setNotice(
        res.cached
          ? `Loaded cached ${fightLabel ? `${fightLabel} ` : ''}analysis (no WCL API call needed).`
          : fightLabel
            ? `Analyzed ${fightLabel} — cached for all officers.`
            : `Analyzed ${slice?.fightsAnalyzed ?? res.analysis.fightsAnalyzed} encounter${(slice?.fightsAnalyzed ?? res.analysis.fightsAnalyzed) === 1 ? '' : 's'} — cached for all officers.`,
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
        showParsesPublic:
          kind === 'parses' ? !guildProfile.wclShowParsesPublic : undefined,
        showConsumablesPublic:
          kind === 'consumables' ? !guildProfile.wclShowConsumablesPublic : undefined,
      });
      await Promise.all([onGuildProfileUpdated(), loadReports()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update visibility setting.');
    }
  };

  const overallParses = data.characterParses ?? [];

  return (
    <div className="mx-auto max-w-[1720px] space-y-4 p-3 sm:p-6">
      {/* Top Bar */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#2d2f36] bg-[#1e1f22] p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-lg border border-[#2d2f36] bg-[#141517] p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setTopMode('reports')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors ${
                topMode === 'reports'
                  ? 'bg-[#5865f2] text-white'
                  : 'text-[#949ba4] hover:text-white'
              }`}
            >
              <ScrollText size={13} />
              Reports ({data.reports.length})
            </button>
            {canSeeParses && (
              <button
                type="button"
                onClick={() => setTopMode('overall')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors ${
                  topMode === 'overall'
                    ? 'bg-[#5865f2] text-white'
                    : 'text-[#949ba4] hover:text-white'
                }`}
              >
                <Trophy size={13} />
                Overall Parses
              </button>
            )}
          </div>

          <span
            title="Logs is actively being improved — features and sync behavior may change."
            className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-200"
          >
            Beta
          </span>

          {guildProfile.wclLastSyncedAt && (
            <span className="hidden text-[11px] text-[#949ba4] md:inline">
              Last sync {new Date(guildProfile.wclLastSyncedAt).toLocaleString()}
            </span>
          )}
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={reportUrlInput}
              onChange={(e) => setReportUrlInput(e.target.value)}
              placeholder="Paste WCL report URL or code..."
              className="w-48 rounded-md border border-[#2d2f36] bg-[#141517] px-2.5 py-1.5 text-xs text-[#f2f3f5] placeholder-[#7c828d] focus:border-[#5865f2] focus:outline-none sm:w-56"
            />
            <button
              type="button"
              disabled={syncing || !hasWclCredentials}
              onClick={() => void handleSync(undefined, true)}
              title="Quickly refresh guild-wide Best Perf. Avg (DPS & healer HPS)"
              className="inline-flex items-center gap-1.5 rounded-md border border-[#5865f2]/45 bg-[#5865f2]/15 px-3 py-1.5 text-xs font-semibold text-[#c9cdfb] hover:bg-[#5865f2]/25 disabled:opacity-50"
            >
              <Trophy size={13} />
              Refresh Parses
            </button>
            <button
              type="button"
              disabled={syncing || !hasWclCredentials}
              onClick={() => void handleSync(reportUrlInput)}
              title={`Sync up to ${reportSyncLimit} recent guild report${reportSyncLimit === 1 ? '' : 's'} (adjustable in Settings → Integrations → WarcraftLogs)`}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#5865f2] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4752c4] disabled:opacity-50"
            >
              <RefreshCw size={13} className={syncing ? 'animate-spin' : ''} />
              {syncing ? 'Syncing...' : reportUrlInput.trim() ? 'Import Report' : 'Sync Latest'}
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

      {!loading && topMode === 'overall' && canSeeParses ? (
        /* GUILD-WIDE OVERALL PARSES (Best Perf. Avg) */
        <section className="rounded-xl border border-[#2d2f36] bg-[#1e1f22] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#f2f3f5]">
                Guild-Wide Best Perf. Avg
              </h3>
              <p className="text-[11px] text-[#949ba4]">
                Pulled across all logs from WarcraftLogs · DPS for Damage/Tanks, HPS for Healers.
              </p>
            </div>
            {canEdit && (
              <button
                type="button"
                onClick={() => void handleTogglePublic('parses')}
                className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] font-semibold ${
                  guildProfile.wclShowParsesPublic
                    ? 'border-[#23a559]/45 bg-[#23a559]/15 text-[#6ee7a0]'
                    : 'border-[#2d2f36] bg-[#141517] text-[#949ba4]'
                }`}
              >
                {guildProfile.wclShowParsesPublic ? <Eye size={12} /> : <EyeOff size={12} />}
                Parses: {guildProfile.wclShowParsesPublic ? 'Public' : 'Officers'}
              </button>
            )}
          </div>

          {overallParses.length === 0 ? (
            <p className="rounded-lg border border-dashed border-[#2d2f36] bg-[#141517] p-8 text-center text-xs text-[#949ba4]">
              Click <strong className="text-[#f2f3f5]">Refresh Parses</strong> above to pull each
              raider&apos;s Best Perf. Avg from WarcraftLogs.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-[#2d2f36] bg-[#141517]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#2d2f36] text-[10px] uppercase tracking-wider text-[#949ba4]">
                  <tr>
                    <th className="px-3 py-2">Character</th>
                    <th className="px-3 py-2">Zone</th>
                    <th className="px-3 py-2">Spec</th>
                    <th className="px-3 py-2 text-center">Metric</th>
                    <th className="px-3 py-2 text-right">Best Perf. Avg</th>
                    <th className="px-3 py-2 text-right">Median Avg</th>
                    <th className="px-3 py-2 text-right">Kills</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2d2f36]/60">
                  {overallParses.map((cp) => {
                    const isHealer = HEALER_SPECS.has((cp.spec ?? '').trim().toLowerCase());
                    return (
                      <tr key={`${cp.characterSlug}-${cp.zoneId ?? 'z'}`} className="hover:bg-[#1e1f22]/60">
                        <td className="px-3 py-2">
                          <a
                            href={cp.wclUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-semibold hover:underline"
                            style={{ color: getClassColor(cp.className) }}
                          >
                            {cp.characterName}
                            <ExternalLink size={10} className="opacity-60" />
                          </a>
                        </td>
                        <td className="px-3 py-2 text-[#b5bac1]">{cp.zoneName || '—'}</td>
                        <td className="px-3 py-2 text-[#b5bac1]">{cp.spec || '—'}</td>
                        <td className="px-3 py-2 text-center">
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[9px] font-bold ${
                              isHealer
                                ? 'border-[#23a559]/40 bg-[#23a559]/15 text-[#6ee7a0]'
                                : 'border-[#5865f2]/40 bg-[#5865f2]/15 text-[#c9cdfb]'
                            }`}
                          >
                            {isHealer ? 'HPS' : 'DPS'}
                          </span>
                        </td>
                        <td
                          className="px-3 py-2 text-right font-bold tabular-nums"
                          style={{ color: getParseColor(cp.bestPerfAvg) }}
                        >
                          {cp.bestPerfAvg !== null ? cp.bestPerfAvg.toFixed(1) : '—'}
                        </td>
                        <td
                          className="px-3 py-2 text-right font-semibold tabular-nums"
                          style={{ color: getParseColor(cp.medianPerfAvg) }}
                        >
                          {cp.medianPerfAvg !== null ? cp.medianPerfAvg.toFixed(1) : '—'}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-[#b5bac1]">
                          {cp.bossKills}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : loading ? (
        <div className="rounded-xl border border-[#2d2f36] bg-[#1e1f22] p-8 text-center text-xs text-[#949ba4]">
          Loading WarcraftLogs reports...
        </div>
      ) : data.reports.length === 0 ? (
        <div className="rounded-xl border border-[#2d2f36] bg-[#1e1f22] p-10 text-center text-xs text-[#949ba4]">
          No WarcraftLogs reports synced yet.{' '}
          {canEdit
            ? 'Configure your WCL Client ID & Secret in Settings & Sync → Integrations → WarcraftLogs, then click Sync Latest.'
            : 'Check back once an officer syncs your guild’s logs.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[290px_minmax(0,1fr)]">
          {/* Left: Report List */}
          <div className="max-h-[760px] space-y-2 overflow-y-auto pr-1">
            {data.reports.map((r) => {
              const isActive = activeReport?.code === r.code;
              return (
                <button
                  key={r.code}
                  type="button"
                  onClick={() => {
                    setSelectedCode(r.code);
                    setSelectedBossFightId(null);
                    setSelectedConsumeFightId(null);
                    setSelectedAnalysisFightId(null);
                  }}
                  className={`w-full rounded-xl border p-3 text-left transition-colors ${
                    isActive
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
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#b5bac1]">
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

          {/* Right: Focused Single-Report Card (3 tabs) */}
          {activeReport && (
            <div className="space-y-3 rounded-xl border border-[#2d2f36] bg-[#1e1f22] p-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#2d2f36] pb-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-[#f2f3f5]">{activeReport.title}</h3>
                    <a
                      href={`https://${activeReport.endpointHost}/reports/${activeReport.code}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded border border-[#2d2f36] bg-[#141517] px-2 py-0.5 text-[10px] font-medium text-[#b5bac1] hover:text-white"
                    >
                      View on WCL <ExternalLink size={10} />
                    </a>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#949ba4]">
                    {activeReport.zoneName || 'Raid'} ·{' '}
                    {new Date(activeReport.startTime).toLocaleString()} ·{' '}
                    {activeReport.actors.length} raiders · {activeReport.bossKills} kills /{' '}
                    {activeReport.bossWipes} wipes
                  </p>
                </div>

                {canEdit && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => void handleTogglePublic('parses')}
                      className={`inline-flex items-center gap-1 rounded border px-2 py-1 font-medium ${
                        guildProfile.wclShowParsesPublic
                          ? 'border-[#23a559]/45 bg-[#23a559]/15 text-[#6ee7a0]'
                          : 'border-[#2d2f36] bg-[#141517] text-[#949ba4]'
                      }`}
                    >
                      {guildProfile.wclShowParsesPublic ? <Eye size={11} /> : <EyeOff size={11} />}
                      Parses: {guildProfile.wclShowParsesPublic ? 'Public' : 'Officers'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleTogglePublic('consumables')}
                      className={`inline-flex items-center gap-1 rounded border px-2 py-1 font-medium ${
                        guildProfile.wclShowConsumablesPublic
                          ? 'border-[#23a559]/45 bg-[#23a559]/15 text-[#6ee7a0]'
                          : 'border-[#2d2f36] bg-[#141517] text-[#949ba4]'
                      }`}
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

              {/* 3 Focused Report Sub-Tabs */}
              <div className="flex flex-wrap gap-1.5 text-xs">
                {canSeeParses && (
                  <button
                    type="button"
                    onClick={() => setReportTab('boss')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold ${
                      reportTab === 'boss'
                        ? 'bg-[#5865f2] text-white'
                        : 'bg-[#141517] text-[#b5bac1] hover:text-white'
                    }`}
                  >
                    <Trophy size={13} />
                    Boss Parses
                  </button>
                )}
                {canSeeConsumables && (
                  <button
                    type="button"
                    onClick={() => setReportTab('consumables')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold ${
                      reportTab === 'consumables'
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
                    onClick={() => setReportTab('analysis')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold ${
                      reportTab === 'analysis'
                        ? 'bg-[#5865f2] text-white'
                        : 'bg-[#141517] text-[#b5bac1] hover:text-white'
                    }`}
                  >
                    <Sparkles size={13} />
                    Analysis
                    {activeReport.analysis &&
                      (Array.isArray(activeReport.analysis.deaths) ||
                        Object.keys(activeReport.analysis.byFight ?? {}).length > 0) && (
                        <span className="h-1.5 w-1.5 rounded-full bg-[#6ee7a0]" />
                      )}
                  </button>
                )}
              </div>

              {/* BOSS PARSES (per-boss DPS & healer HPS) */}
              {reportTab === 'boss' && canSeeParses && (() => {
                const bosses = activeReport.bossRankings ?? [];
                if (bosses.length === 0) {
                  return (
                    <div className="space-y-3">
                      <div className="rounded-lg border border-dashed border-[#2d2f36] bg-[#141517] p-5 text-center text-xs text-[#949ba4]">
                        Click <strong className="text-[#f2f3f5]">Sync Latest</strong> (or import
                        this report URL) to pull <strong className="text-[#f2f3f5]">per-boss parses &amp; healer HPS</strong> for this report.
                      </div>
                      {activeReport.rankings.length > 0 && (
                        <div className="overflow-x-auto rounded-lg border border-[#2d2f36] bg-[#141517]">
                          <table className="w-full text-left text-xs">
                            <thead className="border-b border-[#2d2f36] text-[10px] uppercase tracking-wider text-[#949ba4]">
                              <tr>
                                <th className="px-3 py-2">Player (Report Avg)</th>
                                <th className="px-3 py-2">Spec</th>
                                <th className="px-3 py-2 text-right">Best</th>
                                <th className="px-3 py-2 text-right">Median</th>
                                <th className="px-3 py-2 text-right">Output</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#2d2f36]/60">
                              {activeReport.rankings.map((p) => (
                                <tr key={p.name} className="hover:bg-[#1e1f22]/50">
                                  <td className="px-3 py-2">
                                    <button
                                      type="button"
                                      onClick={() => openCharacterProfile({ name: p.name })}
                                      className="font-semibold hover:underline"
                                      style={{ color: getClassColor(p.className) }}
                                    >
                                      {p.name}
                                    </button>
                                  </td>
                                  <td className="px-3 py-2 text-[#b5bac1]">{p.spec || '—'}</td>
                                  <td
                                    className="px-3 py-2 text-right font-bold tabular-nums"
                                    style={{ color: getParseColor(p.bestParse) }}
                                  >
                                    {p.bestParse ?? '—'}
                                  </td>
                                  <td
                                    className="px-3 py-2 text-right font-semibold tabular-nums"
                                    style={{ color: getParseColor(p.medianParse) }}
                                  >
                                    {p.medianParse ?? '—'}
                                  </td>
                                  <td className="px-3 py-2 text-right tabular-nums text-[#dbdee1]">
                                    {p.avgHps > 0 ? `${p.avgHps} HPS` : p.avgDps > 0 ? `${p.avgDps} DPS` : '—'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                }

                const chosenBoss =
                  bosses.find((b) => b.fightId === selectedBossFightId) ?? bosses[0];
                const wipeInfo = wipeSummaryByBoss.get(chosenBoss.bossName.trim().toLowerCase());

                return (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {bosses.map((b) => {
                        const isSelected = b.fightId === chosenBoss.fightId;
                        const w = wipeSummaryByBoss.get(b.bossName.trim().toLowerCase());
                        return (
                          <button
                            key={b.fightId}
                            type="button"
                            onClick={() => setSelectedBossFightId(b.fightId)}
                            className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                              isSelected
                                ? 'border-[#5865f2] bg-[#5865f2]/20 text-white'
                                : 'border-[#2d2f36] bg-[#141517] text-[#949ba4] hover:text-white'
                            }`}
                          >
                            {b.bossName}
                            {w && w.wipes > 0 && (
                              <span className="ml-1.5 text-[10px] text-[#fda4af]">{w.wipes}w</span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 text-[11px] text-[#949ba4]">
                      <span>
                        <strong className="text-[#f2f3f5]">{chosenBoss.bossName}</strong> · Kill ·{' '}
                        {formatDuration(chosenBoss.durationSec)} · {chosenBoss.players.length} players
                        {wipeInfo && wipeInfo.wipes > 0 && (
                          <span className="text-[#fda4af]">
                            {' '}
                            · {wipeInfo.wipes} wipe{wipeInfo.wipes === 1 ? '' : 's'}
                            {wipeInfo.bestPct !== null ? ` (best ${wipeInfo.bestPct}% left)` : ''}
                          </span>
                        )}
                      </span>
                      <span>DPS for Damage/Tanks · HPS for Healers</span>
                    </div>

                    <div className="overflow-x-auto rounded-lg border border-[#2d2f36] bg-[#141517]">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-[#2d2f36] text-[10px] uppercase tracking-wider text-[#949ba4]">
                          <tr>
                            <th className="px-3 py-2">Player</th>
                            <th className="px-3 py-2">Spec</th>
                            <th className="px-3 py-2 text-center">Parse</th>
                            <th className="px-3 py-2 text-right">Output</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#2d2f36]/60">
                          {chosenBoss.players.map((p) => (
                            <tr key={`${chosenBoss.fightId}-${p.name}`} className="hover:bg-[#1e1f22]/50">
                              <td className="px-3 py-2">
                                <button
                                  type="button"
                                  onClick={() => openCharacterProfile({ name: p.name })}
                                  className="font-semibold hover:underline"
                                  style={{ color: getClassColor(p.className) }}
                                >
                                  {p.name}
                                </button>
                              </td>
                              <td className="px-3 py-2 text-[#b5bac1]">{p.spec || '—'}</td>
                              <td
                                className="px-3 py-2 text-center font-bold tabular-nums"
                                style={{ color: getParseColor(p.parse) }}
                              >
                                {p.parse ?? '—'}
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums">
                                <span className="font-semibold text-[#f2f3f5]">
                                  {p.amount > 0 ? p.amount.toLocaleString() : '—'}
                                </span>{' '}
                                <span
                                  className={`text-[9px] font-bold uppercase ${
                                    p.metric === 'hps' ? 'text-[#6ee7a0]' : 'text-[#8ea1e1]'
                                  }`}
                                >
                                  {p.metric}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })()}

              {/* CONSUMABLES (Per-Boss, Per-Player Matrix) */}
              {reportTab === 'consumables' && canSeeConsumables && (() => {
                const fightEntries = (activeReport.consumables ?? []).filter(
                  (c): c is NonNullable<typeof c> =>
                    Boolean(c) && typeof c.fightId === 'number' && Array.isArray(c.players),
                );
                if (fightEntries.length === 0) {
                  return (
                    <div className="rounded-lg border border-dashed border-[#2d2f36] bg-[#141517] p-6 text-center text-xs text-[#949ba4]">
                      No per-boss consumable data yet — click{' '}
                      <strong className="text-[#f2f3f5]">Sync Latest</strong> to pull per-player
                      buff checks for every boss.
                    </div>
                  );
                }

                const chosenFight =
                  fightEntries.find((f) => f.fightId === selectedConsumeFightId) ?? fightEntries[0];
                const totalPlayers = chosenFight.players.length;
                const flaskCount = chosenFight.players.filter((p) => p.hasFlask).length;
                const elixirCount = chosenFight.players.filter((p) => p.hasElixir).length;
                const foodCount = chosenFight.players.filter((p) => p.hasFood).length;

                const rows = [...chosenFight.players]
                  .filter((p) =>
                    missingConsumesOnly ? !p.hasFood || (!p.hasFlask && !p.hasElixir) : true,
                  )
                  .sort((a, b) => a.name.localeCompare(b.name));

                return (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {fightEntries.map((f) => (
                          <button
                            key={f.fightId}
                            type="button"
                            onClick={() => setSelectedConsumeFightId(f.fightId)}
                            className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                              f.fightId === chosenFight.fightId
                                ? 'border-[#5865f2] bg-[#5865f2]/20 text-white'
                                : 'border-[#2d2f36] bg-[#141517] text-[#949ba4] hover:text-white'
                            }`}
                          >
                            {f.fightName}
                          </button>
                        ))}
                      </div>
                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-[#b5bac1]">
                        <input
                          type="checkbox"
                          checked={missingConsumesOnly}
                          onChange={(e) => setMissingConsumesOnly(e.target.checked)}
                          className="rounded border-[#2d2f36] bg-[#141517]"
                        />
                        Missing only
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#949ba4]">
                      <span>Flask <strong className="text-purple-300">{flaskCount}/{totalPlayers}</strong></span>
                      <span>·</span>
                      <span>Elixir <strong className="text-[#8ea1e1]">{elixirCount}/{totalPlayers}</strong></span>
                      <span>·</span>
                      <span>Well Fed <strong className="text-amber-300">{foodCount}/{totalPlayers}</strong></span>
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
                              <td className="px-3 py-2">
                                <button
                                  type="button"
                                  onClick={() => openCharacterProfile({ name: p.name })}
                                  className="font-semibold hover:underline"
                                  style={{ color: getClassColor(p.className) }}
                                >
                                  {p.name}
                                </button>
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
                              <td colSpan={4} className="px-4 py-6 text-center text-xs text-[#6ee7a0]">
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

              {/* TIER 1 ON-DEMAND REPORT ANALYSIS (ALL ENCOUNTERS + PER-BOSS / ATTEMPT) */}
              {reportTab === 'analysis' && canEdit && (() => {
                const wipeCounter = new Map<string, number>();
                const fightOptions = activeReport.fights.map((f) => {
                  let label = f.name;
                  if (!f.kill) {
                    const key = f.name.trim().toLowerCase();
                    const n = (wipeCounter.get(key) ?? 0) + 1;
                    wipeCounter.set(key, n);
                    const pct = f.bossPercentage !== null ? ` ${f.bossPercentage}%` : '';
                    label = `${f.name} · W${n}${pct}`;
                  }
                  return { fight: f, label };
                });

                const hasAllCached = Boolean(
                  activeReport.analysis && Array.isArray(activeReport.analysis.deaths),
                );
                const selectedFightOption =
                  selectedAnalysisFightId !== null
                    ? fightOptions.find((o) => o.fight.id === selectedAnalysisFightId) ?? null
                    : null;
                const currentSlice =
                  selectedAnalysisFightId === null
                    ? hasAllCached
                      ? activeReport.analysis!
                      : null
                    : (activeReport.analysis?.byFight?.[String(selectedAnalysisFightId)] ?? null);
                const targetLabel = selectedFightOption?.label ?? 'All Encounters';

                return (
                  <div className="space-y-3">
                    {/* Boss / Attempt Selector Pills */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedAnalysisFightId(null)}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          selectedAnalysisFightId === null
                            ? 'border-[#5865f2] bg-[#5865f2]/20 text-white'
                            : 'border-[#2d2f36] bg-[#141517] text-[#949ba4] hover:text-white'
                        }`}
                      >
                        {hasAllCached && (
                          <span className="h-1.5 w-1.5 rounded-full bg-[#6ee7a0]" title="Cached" />
                        )}
                        All Encounters
                      </button>
                      {fightOptions.map(({ fight, label }) => {
                        const isSelected = selectedAnalysisFightId === fight.id;
                        const isCached = Boolean(
                          activeReport.analysis?.byFight?.[String(fight.id)],
                        );
                        return (
                          <button
                            key={fight.id}
                            type="button"
                            onClick={() => setSelectedAnalysisFightId(fight.id)}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                              isSelected
                                ? 'border-[#5865f2] bg-[#5865f2]/20 text-white'
                                : fight.kill
                                  ? 'border-[#2d2f36] bg-[#141517] text-[#949ba4] hover:text-white'
                                  : 'border-[#f23f42]/30 bg-[#f23f42]/5 text-[#fda4af]/90 hover:border-[#f23f42]/55 hover:text-[#fda4af]'
                            }`}
                          >
                            {isCached && (
                              <span className="h-1.5 w-1.5 rounded-full bg-[#6ee7a0]" title="Cached" />
                            )}
                            {label}
                          </button>
                        );
                      })}
                    </div>

                    {!currentSlice ? (
                      <div className="rounded-xl border border-dashed border-[#2d2f36] bg-[#141517] p-8 text-center">
                        <Sparkles size={26} className="mx-auto mb-2 text-[#5865f2]" />
                        <h4 className="text-sm font-bold text-[#f2f3f5]">
                          Analyze {targetLabel}
                        </h4>
                        <p className="mx-auto mt-1 max-w-md text-xs text-[#949ba4]">
                          Pulls compact WCL summary tables (Deaths &amp; killing blows, Interrupts,
                          Dispels, Key Raid Debuffs, and survival/utility casts)
                          {selectedFightOption
                            ? ` for this single ${selectedFightOption.fight.kill ? 'kill' : 'wipe attempt'}.`
                            : ' across all boss encounters in this report.'}{' '}
                          Cached in Postgres so every officer views it instantly.
                        </p>
                        <button
                          type="button"
                          disabled={analyzingCode === activeReport.code || !hasWclCredentials}
                          onClick={() =>
                            void handleAnalyzeReport(
                              activeReport.code,
                              false,
                              selectedAnalysisFightId,
                              selectedFightOption?.label,
                            )
                          }
                          className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#5865f2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4752c4] disabled:opacity-50"
                        >
                          <RefreshCw
                            size={13}
                            className={analyzingCode === activeReport.code ? 'animate-spin' : ''}
                          />
                          {analyzingCode === activeReport.code
                            ? 'Analyzing...'
                            : `Analyze ${targetLabel}`}
                        </button>
                      </div>
                    ) : (
                      (() => {
                        const a = currentSlice;
                        return (
                          <div className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#2d2f36] bg-[#141517] px-3.5 py-2 text-[11px] text-[#949ba4]">
                              <span>
                                <strong className="text-[#f2f3f5]">{targetLabel}</strong> · Analyzed{' '}
                                <strong className="text-[#f2f3f5]">{a.fightsAnalyzed}</strong>{' '}
                                encounter{a.fightsAnalyzed === 1 ? '' : 's'} ·{' '}
                                <strong className="text-[#fda4af]">{a.totalDeaths}</strong> total
                                death{a.totalDeaths === 1 ? '' : 's'} ·{' '}
                                {new Date(a.analyzedAt).toLocaleString()}
                              </span>
                              <button
                                type="button"
                                disabled={analyzingCode === activeReport.code || !hasWclCredentials}
                                onClick={() =>
                                  void handleAnalyzeReport(
                                    activeReport.code,
                                    true,
                                    selectedAnalysisFightId,
                                    selectedFightOption?.label,
                                  )
                                }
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
                              {/* Deaths */}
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
                                        key={`${d.name}-${d.ability}-${d.fightName}`}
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
                                            {d.fightName && selectedAnalysisFightId === null
                                              ? ` · ${d.fightName}`
                                              : ''}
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
                );
              })()}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
