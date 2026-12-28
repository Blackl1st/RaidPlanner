import {
  Activity,
  AlertTriangle,
  Check,
  ExternalLink,
  RefreshCw,
  Save,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  type AdminAuditEntry,
  type AdminCronStatus,
  type AdminGuildHealth,
  rpcAdminGetGuildsHealth,
  rpcAdminUpdateGuildSettings,
} from '../lib/adminApi';

interface AdminSupportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

function formatTime(iso: string | null): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function StatusDot({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
        ok
          ? 'border-[#23a559]/40 bg-[#23a559]/15 text-[#6ee7a0]'
          : 'border-[#3f4147] bg-[#1e1f22] text-[#949ba4]'
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${ok ? 'bg-[#23a559]' : 'bg-[#6d7480]'}`}
      />
      {label}
    </span>
  );
}

export function AdminSupportModal({ isOpen, onClose }: AdminSupportModalProps) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [guilds, setGuilds] = useState<AdminGuildHealth[]>([]);
  const [crons, setCrons] = useState<AdminCronStatus[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditEntry[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [draft, setDraft] = useState<AdminGuildHealth | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    void rpcAdminGetGuildsHealth()
      .then((res) => {
        if (cancelled) return;
        setGuilds(res.guilds);
        setCrons(res.crons);
        setAuditLogs(res.auditLogs);
        setError(null);
        const pick =
          res.guilds.find((g) => g.id === selectedId) ?? res.guilds[0] ?? null;
        if (pick) {
          setSelectedId(pick.id);
          setDraft({ ...pick });
        }
        setLoading(false);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load guild health.');
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, refreshTick, selectedId]);

  if (!isOpen) return null;

  const activeGuild = guilds.find((g) => g.id === selectedId) ?? null;

  const handleSelectGuild = (guild: AdminGuildHealth) => {
    setSelectedId(guild.id);
    setDraft({ ...guild });
    setNotice(null);
    setError(null);
  };

  const handleSave = async () => {
    if (!draft || !activeGuild) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await rpcAdminUpdateGuildSettings(draft.id, {
        name: draft.name,
        serverName: draft.serverName,
        authMode: draft.authMode,
        enableSoftres: draft.enableSoftres,
        bnetRegion: draft.bnetRegion,
        bnetNamespace: draft.bnetNamespace,
        bnetGuildSlug: draft.bnetGuildSlug,
        bnetOfficerRanks: draft.bnetOfficerRanks,
        bnetMinLevel: draft.bnetMinLevel,
        raidHelperServerId: draft.raidHelperServerId,
        raidHelperChannelId: draft.raidHelperChannelId,
        raidHelperAutoSync: draft.raidHelperAutoSync,
        wclGuildName: draft.wclGuildName,
        wclServerSlug: draft.wclServerSlug,
        wclServerRegion: draft.wclServerRegion,
        wclEndpointHost: draft.wclEndpointHost,
        wclShowParsesPublic: draft.wclShowParsesPublic,
        wclShowConsumablesPublic: draft.wclShowConsumablesPublic,
        srAutoCreateEnabled: draft.srAutoCreateEnabled,
        srCarryOverEnabled: draft.srCarryOverEnabled,
        srDiscordRoleId: draft.srDiscordRoleId,
        srDefaultLockDay: draft.srDefaultLockDay,
        srDefaultLockTime: draft.srDefaultLockTime,
      });
      setNotice(`Saved settings for ${draft.name} (logged to audit log).`);
      setRefreshTick((t) => t + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save guild settings.');
    } finally {
      setSaving(false);
    }
  };

  const guildRoute = (id: string) => (id === 'smilers' ? '/g/smiler' : `/g/${id}`);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[calc(100vh-2rem)] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-amber-500/40 bg-[#2b2d31] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Loud Amber Admin Support Banner */}
        <div className="flex items-center justify-between gap-3 border-b border-amber-500/40 bg-amber-500/15 px-5 py-3">
          <div className="flex items-center gap-2.5">
            <ShieldAlert size={18} className="shrink-0 text-amber-300" />
            <div>
              <h2 className="text-sm font-bold text-amber-100">
                Admin Support Mode — Guild Health &amp; Settings
              </h2>
              <p className="text-[11px] text-amber-200/80">
                Settings &amp; diagnostics only · No secrets exposed · No SR or loot editing ·
                Changes are audit-logged
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setRefreshTick((t) => t + 1);
              }}
              className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-[#1e1f22]/70 px-2.5 py-1 text-xs font-medium text-amber-100 hover:bg-[#1e1f22]"
            >
              <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
              Refresh
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded p-1 text-amber-200 hover:bg-black/25 hover:text-white"
              aria-label="Close admin panel"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {error && (
            <div className="flex items-center gap-2 rounded-lg border border-[#f23f42]/40 bg-[#f23f42]/10 px-3 py-2 text-[#fda4af]">
              <AlertTriangle size={14} />
              <span>{error}</span>
            </div>
          )}
          {notice && (
            <div className="flex items-center gap-2 rounded-lg border border-[#23a559]/40 bg-[#23a559]/10 px-3 py-2 text-[#6ee7a0]">
              <Check size={14} />
              <span>{notice}</span>
            </div>
          )}

          {/* Guild Health Cards */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {guilds.map((g) => {
              const selected = g.id === selectedId;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => handleSelectGuild(g)}
                  className={`flex flex-col gap-2 rounded-xl border p-3.5 text-left transition-colors ${
                    selected
                      ? 'border-amber-400/70 bg-[#1e1f22]'
                      : 'border-[#3f4147] bg-[#1e1f22]/60 hover:border-[#5865f2]/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-[#f2f3f5]">{g.name}</div>
                      <div className="text-[11px] text-[#949ba4]">
                        id: <code>{g.id}</code> · slug:{' '}
                        <code>{g.bnetGuildSlug || '(not set)'}</code>
                      </div>
                    </div>
                    <a
                      href={guildRoute(g.id)}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 rounded border border-[#3f4147] bg-[#2b2d31] px-2 py-1 text-[10px] font-medium text-[#c9cdfb] hover:border-[#5865f2]"
                    >
                      Open <ExternalLink size={10} />
                    </a>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <StatusDot ok={g.hasDiscordWebhook} label="Discord" />
                    <StatusDot ok={g.hasRaidHelperKey} label="Raid-Helper" />
                    <StatusDot ok={g.hasWclCredentials} label="WCL" />
                    <StatusDot ok={Boolean(g.bnetGuildSlug)} label="BNet Slug" />
                  </div>

                  <div className="grid grid-cols-3 gap-2 border-t border-[#3f4147]/60 pt-2 text-[10px] text-[#b5bac1] tabular-nums">
                    <div>
                      <div className="text-[#7c828d]">Roster</div>
                      <strong className="text-[#f2f3f5]">
                        {g.activeRaiders} / {g.rosterTotal}
                      </strong>
                    </div>
                    <div>
                      <div className="text-[#7c828d]">Professions</div>
                      <strong className="text-[#f2f3f5]">{g.professionsCount}</strong>
                    </div>
                    <div>
                      <div className="text-[#7c828d]">WCL / Att.</div>
                      <strong className="text-[#f2f3f5]">
                        {g.wclReportsCount} / {g.attendanceCount}
                      </strong>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-[#949ba4]">
                    <span>Last BNet Sync: {formatTime(g.bnetLastSyncedAt)}</span>
                    <span>
                      SR: {g.latestSrWeekLabel ?? 'None'}
                      {g.latestSrWeekLocked ? ' (Locked)' : ''}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Settings Editor */}
          {draft && activeGuild && (
            <div className="space-y-4 rounded-xl border border-[#3f4147] bg-[#1e1f22] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3f4147] pb-2.5">
                <div>
                  <h3 className="text-sm font-bold text-[#f2f3f5]">
                    Editing Settings: <span className="text-amber-300">{activeGuild.name}</span>
                  </h3>
                  <p className="text-[11px] text-[#949ba4]">
                    Changes apply immediately to <code>{activeGuild.id}</code> (no secrets shown).
                  </p>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-3 py-1.5 text-xs font-semibold text-black hover:bg-amber-400 disabled:opacity-50"
                >
                  <Save size={13} />
                  {saving ? 'Saving...' : 'Save Settings'}
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {/* General & Battle.net */}
                <div className="space-y-2.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#949ba4]">
                    General &amp; Battle.net Roster
                  </div>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-[#b5bac1]">Display Name</span>
                    <input
                      type="text"
                      value={draft.name}
                      onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                      className="w-full rounded border border-[#3f4147] bg-[#2b2d31] px-2.5 py-1.5 text-xs text-[#f2f3f5]"
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block space-y-1">
                      <span className="text-[11px] text-[#b5bac1]">BNet Guild Slug</span>
                      <input
                        type="text"
                        value={draft.bnetGuildSlug}
                        onChange={(e) => setDraft({ ...draft, bnetGuildSlug: e.target.value })}
                        placeholder="e.g. mediocre-forever"
                        className="w-full rounded border border-[#3f4147] bg-[#2b2d31] px-2.5 py-1.5 text-xs text-[#f2f3f5]"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] text-[#b5bac1]">Auth Mode</span>
                      <select
                        value={draft.authMode}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            authMode: e.target.value as AdminGuildHealth['authMode'],
                          })
                        }
                        style={{ colorScheme: 'dark' }}
                        className="w-full rounded border border-[#3f4147] bg-[#2b2d31] px-2.5 py-1.5 text-xs text-[#f2f3f5]"
                      >
                        <option value="bnet_only">Battle.net Only</option>
                        <option value="hybrid">Hybrid</option>
                        <option value="passcode">Passcode</option>
                      </select>
                    </label>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <label className="block space-y-1">
                      <span className="text-[11px] text-[#b5bac1]">Region</span>
                      <input
                        type="text"
                        value={draft.bnetRegion}
                        onChange={(e) => setDraft({ ...draft, bnetRegion: e.target.value })}
                        className="w-full rounded border border-[#3f4147] bg-[#2b2d31] px-2 py-1.5 text-xs text-[#f2f3f5]"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] text-[#b5bac1]">Officer Ranks</span>
                      <input
                        type="text"
                        value={draft.bnetOfficerRanks.join(',')}
                        onChange={(e) => {
                          const nums = e.target.value
                            .split(',')
                            .map((s) => Number(s.trim()))
                            .filter((n) => Number.isFinite(n) && n >= 0 && n <= 10)
                            .map((n) => Math.floor(n));
                          setDraft({ ...draft, bnetOfficerRanks: nums });
                        }}
                        placeholder="0,1"
                        className="w-full rounded border border-[#3f4147] bg-[#2b2d31] px-2 py-1.5 text-xs text-[#f2f3f5]"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] text-[#b5bac1]">Min Level</span>
                      <input
                        type="number"
                        min={1}
                        max={80}
                        value={draft.bnetMinLevel}
                        onChange={(e) =>
                          setDraft({ ...draft, bnetMinLevel: Number(e.target.value) })
                        }
                        className="w-full rounded border border-[#3f4147] bg-[#2b2d31] px-2 py-1.5 text-xs text-[#f2f3f5]"
                      />
                    </label>
                  </div>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-[#b5bac1]">BNet Namespace</span>
                    <input
                      type="text"
                      value={draft.bnetNamespace}
                      onChange={(e) => setDraft({ ...draft, bnetNamespace: e.target.value })}
                      className="w-full rounded border border-[#3f4147] bg-[#2b2d31] px-2.5 py-1.5 text-xs text-[#f2f3f5]"
                    />
                  </label>
                </div>

                {/* Integrations & SR Automation */}
                <div className="space-y-2.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#949ba4]">
                    Raid-Helper &amp; WarcraftLogs
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block space-y-1">
                      <span className="text-[11px] text-[#b5bac1]">Raid-Helper Server ID</span>
                      <input
                        type="text"
                        value={draft.raidHelperServerId}
                        onChange={(e) =>
                          setDraft({ ...draft, raidHelperServerId: e.target.value })
                        }
                        className="w-full rounded border border-[#3f4147] bg-[#2b2d31] px-2 py-1.5 text-xs text-[#f2f3f5]"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] text-[#b5bac1]">Signup Channel ID</span>
                      <input
                        type="text"
                        value={draft.raidHelperChannelId}
                        onChange={(e) =>
                          setDraft({ ...draft, raidHelperChannelId: e.target.value })
                        }
                        className="w-full rounded border border-[#3f4147] bg-[#2b2d31] px-2 py-1.5 text-xs text-[#f2f3f5]"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block space-y-1">
                      <span className="text-[11px] text-[#b5bac1]">WCL Guild Name</span>
                      <input
                        type="text"
                        value={draft.wclGuildName}
                        onChange={(e) => setDraft({ ...draft, wclGuildName: e.target.value })}
                        className="w-full rounded border border-[#3f4147] bg-[#2b2d31] px-2 py-1.5 text-xs text-[#f2f3f5]"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] text-[#b5bac1]">WCL Server Slug</span>
                      <input
                        type="text"
                        value={draft.wclServerSlug}
                        onChange={(e) => setDraft({ ...draft, wclServerSlug: e.target.value })}
                        className="w-full rounded border border-[#3f4147] bg-[#2b2d31] px-2 py-1.5 text-xs text-[#f2f3f5]"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block space-y-1">
                      <span className="text-[11px] text-[#b5bac1]">WCL Host</span>
                      <input
                        type="text"
                        value={draft.wclEndpointHost}
                        onChange={(e) => setDraft({ ...draft, wclEndpointHost: e.target.value })}
                        className="w-full rounded border border-[#3f4147] bg-[#2b2d31] px-2 py-1.5 text-xs text-[#f2f3f5]"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] text-[#b5bac1]">SR Discord Role ID</span>
                      <input
                        type="text"
                        value={draft.srDiscordRoleId}
                        onChange={(e) => setDraft({ ...draft, srDiscordRoleId: e.target.value })}
                        className="w-full rounded border border-[#3f4147] bg-[#2b2d31] px-2 py-1.5 text-xs text-[#f2f3f5]"
                      />
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-3 pt-1 text-[11px] text-[#dbdee1]">
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={draft.enableSoftres}
                        onChange={(e) =>
                          setDraft({ ...draft, enableSoftres: e.target.checked })
                        }
                      />
                      Enable Soft-Res
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={draft.raidHelperAutoSync}
                        onChange={(e) =>
                          setDraft({ ...draft, raidHelperAutoSync: e.target.checked })
                        }
                      />
                      RH Auto-Sync
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={draft.srAutoCreateEnabled}
                        onChange={(e) =>
                          setDraft({ ...draft, srAutoCreateEnabled: e.target.checked })
                        }
                      />
                      Auto SR Week
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={draft.wclShowParsesPublic}
                        onChange={(e) =>
                          setDraft({ ...draft, wclShowParsesPublic: e.target.checked })
                        }
                      />
                      Public Parses
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={draft.wclShowConsumablesPublic}
                        onChange={(e) =>
                          setDraft({ ...draft, wclShowConsumablesPublic: e.target.checked })
                        }
                      />
                      Public Consumes
                    </label>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Cron Health & Audit Log */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-[#3f4147] bg-[#1e1f22] p-3.5">
              <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#949ba4]">
                <Activity size={12} className="text-[#23a559]" />
                Scheduled Jobs
              </div>
              <div className="space-y-1.5">
                {crons.map((c) => (
                  <div
                    key={c.jobname}
                    className="flex items-center justify-between gap-2 text-[11px]"
                  >
                    <span className="truncate font-mono text-[#dbdee1]">{c.jobname}</span>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        c.lastStatus === 'succeeded'
                          ? 'bg-[#23a559]/15 text-[#6ee7a0]'
                          : 'bg-amber-500/15 text-amber-200'
                      }`}
                    >
                      {c.lastStatus ?? (c.active ? 'active' : 'paused')} · {formatTime(c.lastRunAt)}
                    </span>
                  </div>
                ))}
                {crons.length === 0 && (
                  <div className="text-[11px] text-[#7c828d]">No cron status reported.</div>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-[#3f4147] bg-[#1e1f22] p-3.5">
              <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#949ba4]">
                Recent Admin Audit Log
              </div>
              <div className="space-y-1.5">
                {auditLogs.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between gap-2 text-[11px]"
                  >
                    <span className="truncate text-[#dbdee1]">
                      <code>{a.targetGuildId}</code> · {(a.details?.fields ?? []).join(', ')}
                    </span>
                    <span className="shrink-0 text-[10px] text-[#7c828d]">
                      {formatTime(a.createdAt)}
                    </span>
                  </div>
                ))}
                {auditLogs.length === 0 && (
                  <div className="text-[11px] text-[#7c828d]">No admin changes logged yet.</div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
