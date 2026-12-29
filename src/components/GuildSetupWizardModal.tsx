import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  RefreshCw,
  Rocket,
  Send,
  Settings,
  Users,
  Webhook,
  X,
} from 'lucide-react';
import { useState } from 'react';
import {
  rpcSetCraftDiscordChannel,
  rpcUpdateGuildBranding,
} from '../lib/communityApi';
import { rpcSetGuildLootMode } from '../lib/lootModesApi';
import type { GuildLootMode, GuildProfile } from '../types';

export type SetupWizardStep = 1 | 2 | 3 | 4;

interface GuildSetupWizardModalProps {
  isOpen: boolean;
  initialStep?: SetupWizardStep;
  guildProfile: GuildProfile;
  officerPasscode: string;
  raiderCount: number;
  hasDiscordWebhook: boolean;
  hasWclCredentials: boolean;
  hasRaidHelperApiKey: boolean;
  onClose: (markSeen?: boolean) => void;
  onUpdateGuildProfile: (
    name: string,
    serverName: string,
    options?: { hideDraftPublic?: boolean; enableSoftres?: boolean },
  ) => Promise<void>;
  onSaveDiscordWebhook: (webhookUrl: string) => Promise<boolean>;
  onTestDiscordWebhook: () => Promise<void>;
  onSyncBnetRoster: () => Promise<void>;
  onRefreshGuild: () => Promise<void>;
  onOpenSettingsModal: () => void;
  onGoToRoster: () => void;
}

const LOOT_PRESETS: Array<{
  mode: GuildLootMode;
  label: string;
  desc: string;
}> = [
  {
    mode: 'softres_plus1',
    label: 'SR + BLP + MS>OS (+1)',
    desc: 'Soft-Reserves with BLP for reserved items, MS>OS (+1) for everything else.',
  },
  {
    mode: 'softres',
    label: 'Soft-Res + BLP',
    desc: 'Pure weekly Soft-Reserves with Bad-Luck Protection rollover.',
  },
  {
    mode: 'loot_council',
    label: 'Loot Council (RCLC)',
    desc: 'Fairness matrix, wishlists, officer votes & RCLootCouncil import.',
  },
  {
    mode: 'ms_os_plus1',
    label: 'MS > OS (+1)',
    desc: 'Simple raid-scoped +1 roll priority with manual overrides.',
  },
  {
    mode: 'history_only',
    label: 'History Only',
    desc: 'Just track awarded loot and the Fairness Matrix.',
  },
];

const ACCENT_SWATCHES = ['#5865f2', '#23a559', '#a855f7', '#f59e0b', '#0ea5e9', '#f43f5e'];
const DISCORD_BOT_INVITE_URL =
  'https://discord.com/oauth2/authorize?client_id=1587495371079159902&permissions=19456&scope=bot';
const DESKTOP_APP_DOWNLOAD_URL =
  'https://github.com/Blackl1st/RaidPlanner/releases/latest/download/RaidPlanner-Gargul-Sync-Setup.exe';

const STEP_META: Array<{ id: SetupWizardStep; label: string }> = [
  { id: 1, label: 'Guild & Loot' },
  { id: 2, label: 'Roster' },
  { id: 3, label: 'Discord' },
  { id: 4, label: 'Extras' },
];

export function GuildSetupWizardModal({
  isOpen,
  initialStep = 1,
  guildProfile,
  officerPasscode,
  raiderCount,
  hasDiscordWebhook,
  hasWclCredentials,
  hasRaidHelperApiKey,
  onClose,
  onUpdateGuildProfile,
  onSaveDiscordWebhook,
  onTestDiscordWebhook,
  onSyncBnetRoster,
  onRefreshGuild,
  onOpenSettingsModal,
  onGoToRoster,
}: GuildSetupWizardModalProps) {
  const [step, setStep] = useState<SetupWizardStep>(initialStep);
  const [guildName, setGuildName] = useState(guildProfile.name);
  const [raidSchedule, setRaidSchedule] = useState(guildProfile.raidSchedule ?? '');
  const [accentColor, setAccentColor] = useState(guildProfile.accentColor || '#5865f2');
  const [lootMode, setLootMode] = useState<GuildLootMode>(
    guildProfile.lootMode ?? (guildProfile.enableSoftres === false ? 'history_only' : 'softres'),
  );
  const [webhookInput, setWebhookInput] = useState('');
  const [craftChannelInput, setCraftChannelInput] = useState(
    guildProfile.craftDiscordChannelId ?? '',
  );
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const progressPct = (step / 4) * 100;

  const handleSaveStep1 = async () => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await onUpdateGuildProfile(
        guildName.trim() || guildProfile.name,
        guildProfile.serverName || 'WoW: Forever',
        {
          enableSoftres: lootMode === 'softres' || lootMode === 'softres_plus1',
        },
      );
      await rpcUpdateGuildBranding({
        guildId: guildProfile.id,
        passcode: officerPasscode,
        accentColor,
        raidSchedule: raidSchedule.trim() || undefined,
      });
      await rpcSetGuildLootMode({
        guildId: guildProfile.id,
        passcode: officerPasscode,
        lootMode,
        plusOneResetMode: lootMode === 'softres_plus1' ? 'weekly' : undefined,
        plusOneOsCounts: false,
      });
      await onRefreshGuild();
      setStatusMsg('Saved guild identity & loot mode!');
      setStep(2);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save guild setup.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveWebhook = async () => {
    if (!webhookInput.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const ok = await onSaveDiscordWebhook(webhookInput.trim());
      if (ok) {
        setWebhookInput('');
        setStatusMsg('Main Discord webhook saved.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save webhook.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCraftChannel = async () => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await rpcSetCraftDiscordChannel(
        guildProfile.id,
        officerPasscode,
        craftChannelInput.trim(),
      );
      await onRefreshGuild();
      setStatusMsg(
        craftChannelInput.trim()
          ? 'Craft Channel ID saved — interactive Discord buttons enabled!'
          : 'Craft Channel ID cleared.',
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save Craft Channel ID.');
    } finally {
      setBusy(false);
    }
  };

  const handleSyncRoster = async () => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await onSyncBnetRoster();
      setStatusMsg('Battle.net roster sync finished!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Battle.net roster sync failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={() => onClose(true)}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#2d2f36] bg-[#1e1f22] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="border-b border-[#2d2f36] bg-[#141517] px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#5865f2]/40 bg-[#5865f2]/15 text-[#c9cdfb]">
                <Rocket size={16} />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[#f2f3f5]">
                  Quick Guild Setup · {guildProfile.name}
                </h2>
                <p className="text-[11px] text-[#949ba4]">
                  Get your guild raid-ready in under 2 minutes — skip anything you don&apos;t need yet.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onClose(true)}
              className="rounded p-1 text-[#949ba4] hover:bg-[#2c2e36] hover:text-white"
              aria-label="Close setup wizard"
            >
              <X size={16} />
            </button>
          </div>

          {/* Step Pills */}
          <div className="mt-4 flex flex-wrap items-center gap-1.5">
            {STEP_META.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setStatusMsg(null);
                  setStep(s.id);
                }}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  step === s.id
                    ? 'border-[#5865f2] bg-[#5865f2]/20 text-white'
                    : step > s.id
                      ? 'border-[#23a559]/40 bg-[#23a559]/10 text-[#6ee7a0]'
                      : 'border-[#2d2f36] bg-[#1e1f22] text-[#949ba4] hover:text-white'
                }`}
              >
                <span className="tabular-nums">{s.id}.</span>
                {s.label}
              </button>
            ))}
          </div>
          <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-[#2d2f36]">
            <div
              className="h-full rounded-full bg-[#5865f2] transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {errorMsg && (
            <div className="rounded-lg border border-[#f23f42]/45 bg-[#f23f42]/10 px-3 py-2 text-[#fda4af]">
              {errorMsg}
            </div>
          )}
          {statusMsg && (
            <div className="rounded-lg border border-[#23a559]/45 bg-[#23a559]/10 px-3 py-2 text-[#6ee7a0]">
              {statusMsg}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[#b5bac1]">Guild Name</span>
                  <input
                    type="text"
                    value={guildName}
                    onChange={(e) => setGuildName(e.target.value)}
                    className="w-full rounded-md border border-[#2d2f36] bg-[#141517] px-3 py-2 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[#b5bac1]">Raid Schedule</span>
                  <input
                    type="text"
                    value={raidSchedule}
                    onChange={(e) => setRaidSchedule(e.target.value)}
                    placeholder="e.g. Tue/Wed 8:00 PM EST"
                    className="w-full rounded-md border border-[#2d2f36] bg-[#141517] px-3 py-2 text-xs text-[#f2f3f5] placeholder-[#7c828d] focus:border-[#5865f2] focus:outline-none"
                  />
                </label>
              </div>

              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-[#b5bac1]">Accent Color</span>
                <div className="flex flex-wrap items-center gap-2">
                  {ACCENT_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setAccentColor(hex)}
                      className={`h-7 w-7 rounded-full border-2 transition-transform ${
                        accentColor === hex
                          ? 'scale-110 border-white'
                          : 'border-transparent hover:scale-105'
                      }`}
                      style={{ backgroundColor: hex }}
                      aria-label={`Select accent color ${hex}`}
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-[11px] font-semibold text-[#b5bac1]">
                  Pick Your Loot System (changeable anytime)
                </span>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {LOOT_PRESETS.map((preset) => {
                    const selected = lootMode === preset.mode;
                    return (
                      <button
                        key={preset.mode}
                        type="button"
                        onClick={() => setLootMode(preset.mode)}
                        className={`rounded-lg border p-3 text-left transition-colors ${
                          selected
                            ? 'border-[#5865f2] bg-[#5865f2]/15'
                            : 'border-[#2d2f36] bg-[#141517] hover:border-[#4e5058]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 font-bold text-[#f2f3f5]">
                          <span>{preset.label}</span>
                          {selected && <Check size={13} className="text-[#c9cdfb]" />}
                        </div>
                        <p className="mt-1 text-[11px] text-[#949ba4]">{preset.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#2d2f36] bg-[#141517] p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Users size={18} className="text-[#5865f2]" />
                    <div>
                      <div className="text-sm font-bold text-[#f2f3f5]">
                        {raiderCount > 0
                          ? `${raiderCount} raiders on roster`
                          : 'No raiders imported yet'}
                      </div>
                      <p className="text-[11px] text-[#949ba4]">
                        Pull your entire guild roster directly from Battle.net or add characters manually.
                      </p>
                    </div>
                  </div>
                  {raiderCount > 0 && <CheckCircle2 size={18} className="shrink-0 text-[#6ee7a0]" />}
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSyncRoster()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#5865f2] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#4752c4] disabled:opacity-50"
                  >
                    <RefreshCw size={13} className={busy ? 'animate-spin' : ''} />
                    {busy ? 'Syncing...' : 'Sync from Battle.net'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose(false);
                      onGoToRoster();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#2d2f36] bg-[#1e1f22] px-3.5 py-2 text-xs font-semibold text-[#dbdee1] hover:text-white"
                  >
                    Open Guild Roster
                  </button>
                </div>
              </div>
              <p className="text-[11px] text-[#949ba4]">
                Need to configure your Battle.net realm, guild slug, or officer rank IDs first?
                Open <button type="button" onClick={() => { onClose(false); onOpenSettingsModal(); }} className="font-semibold text-[#c9cdfb] hover:underline">Settings &amp; Sync → Roster Sync</button>.
              </p>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              {/* Main Raid Webhook */}
              <div className="space-y-2 rounded-xl border border-[#2d2f36] bg-[#141517] p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-[#f2f3f5]">
                    <Webhook size={14} className="text-[#5865f2]" />
                    Main Raid Discord Webhook
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      hasDiscordWebhook
                        ? 'bg-[#23a559]/15 text-[#6ee7a0]'
                        : 'bg-[#25272d] text-[#949ba4]'
                    }`}
                  >
                    {hasDiscordWebhook ? 'Configured' : 'Not set'}
                  </span>
                </div>
                <p className="text-[11px] text-[#949ba4]">
                  Used for raid lineups, SR rollover notices, and 1-hour-before-raid missing SR pings.
                </p>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="password"
                    value={webhookInput}
                    onChange={(e) => setWebhookInput(e.target.value)}
                    placeholder={
                      hasDiscordWebhook ? 'Paste new URL to replace...' : 'https://discord.com/api/webhooks/...'
                    }
                    className="min-w-[200px] flex-1 rounded-md border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#f2f3f5] placeholder-[#7c828d] focus:border-[#5865f2] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={busy || !webhookInput.trim()}
                    onClick={() => void handleSaveWebhook()}
                    className="rounded-md bg-[#5865f2] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4752c4] disabled:opacity-50"
                  >
                    Save
                  </button>
                  {hasDiscordWebhook && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onTestDiscordWebhook()}
                      className="inline-flex items-center gap-1 rounded-md border border-[#2d2f36] bg-[#1e1f22] px-3 py-1.5 text-xs font-semibold text-[#dbdee1] hover:text-white"
                    >
                      <Send size={11} /> Test
                    </button>
                  )}
                </div>
              </div>

              {/* Optional RaidPlanner Bot for Interactive Craft Buttons */}
              <div className="space-y-2 rounded-xl border border-[#2d2f36] bg-[#141517] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-[#f2f3f5]">
                    <Bot size={14} className="text-amber-300" />
                    Craft Queue Bot (Optional)
                  </div>
                  <a
                    href={DISCORD_BOT_INVITE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded border border-[#5865f2]/45 bg-[#5865f2]/15 px-2.5 py-1 text-[11px] font-semibold text-[#c9cdfb] hover:bg-[#5865f2]/25"
                  >
                    Invite Bot <ExternalLink size={10} />
                  </a>
                </div>
                <p className="text-[11px] text-[#949ba4]">
                  Invite the RaidPlanner bot, then paste your Craft channel ID for clickable Claim / Mark Done buttons.
                </p>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={craftChannelInput}
                    onChange={(e) => setCraftChannelInput(e.target.value)}
                    placeholder="Right-click craft channel → Copy Channel ID"
                    className="min-w-[200px] flex-1 rounded-md border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 font-mono text-xs text-[#f2f3f5] placeholder-[#7c828d] focus:border-[#5865f2] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSaveCraftChannel()}
                    className="rounded-md bg-[#5865f2] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4752c4] disabled:opacity-50"
                  >
                    Save
                  </button>
                </div>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="rounded-xl border border-[#2d2f36] bg-[#141517] p-3.5 space-y-1.5">
                <div className="flex items-center justify-between font-bold text-[#f2f3f5]">
                  <span>Raid-Helper Auto-Drafts</span>
                  <span className={hasRaidHelperApiKey ? 'text-[#6ee7a0]' : 'text-[#7c828d]'}>
                    {hasRaidHelperApiKey ? '✓ Linked' : 'Optional'}
                  </span>
                </div>
                <p className="text-[11px] text-[#949ba4]">
                  Automatically creates raid drafts every 30 min and powers signed-up-only SR reminders.
                </p>
                <button
                  type="button"
                  onClick={() => { onClose(true); onOpenSettingsModal(); }}
                  className="inline-flex items-center gap-1 pt-1 text-[11px] font-semibold text-[#c9cdfb] hover:text-white"
                >
                  <Settings size={11} /> Configure in Settings
                </button>
              </div>

              <div className="rounded-xl border border-[#2d2f36] bg-[#141517] p-3.5 space-y-1.5">
                <div className="flex items-center justify-between font-bold text-[#f2f3f5]">
                  <span>WarcraftLogs (Beta)</span>
                  <span className={hasWclCredentials ? 'text-[#6ee7a0]' : 'text-[#7c828d]'}>
                    {hasWclCredentials ? '✓ Linked' : 'Optional'}
                  </span>
                </div>
                <p className="text-[11px] text-[#949ba4]">
                  Syncs recent boss parses (DPS &amp; healer HPS), consumables, and per-attempt analysis.
                </p>
                <button
                  type="button"
                  onClick={() => { onClose(true); onOpenSettingsModal(); }}
                  className="inline-flex items-center gap-1 pt-1 text-[11px] font-semibold text-[#c9cdfb] hover:text-white"
                >
                  <Settings size={11} /> Configure in Settings
                </button>
              </div>

              <div className="rounded-xl border border-[#2d2f36] bg-[#141517] p-3.5 space-y-1.5 sm:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-[#f2f3f5]">Gargul Desktop Companion</div>
                    <p className="text-[11px] text-[#949ba4]">
                      Auto-syncs Soft-Reserves into Gargul and uploads awarded loot back to RaidPlanner. Auto-updates both app &amp; WoW addon.
                    </p>
                  </div>
                  <a
                    href={DESKTOP_APP_DOWNLOAD_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-[#23a559] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1d8e4b]"
                  >
                    <Download size={12} /> Windows App
                  </a>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#2d2f36] bg-[#141517] px-5 py-3">
          <button
            type="button"
            onClick={() => onClose(true)}
            className="text-xs font-medium text-[#949ba4] hover:text-[#f2f3f5]"
          >
            Skip for now
          </button>

          <div className="flex items-center gap-2">
            {step > 1 && (
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setStatusMsg(null);
                  setStep((step - 1) as SetupWizardStep);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-[#2d2f36] bg-[#1e1f22] px-3 py-1.5 text-xs font-semibold text-[#dbdee1] hover:text-white"
              >
                <ArrowLeft size={12} /> Back
              </button>
            )}

            {step === 1 ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSaveStep1()}
                className="inline-flex items-center gap-1 rounded-md bg-[#5865f2] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#4752c4] disabled:opacity-50"
              >
                {busy ? 'Saving...' : 'Save & Continue'}
                <ArrowRight size={12} />
              </button>
            ) : step < 4 ? (
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setStatusMsg(null);
                  setStep((step + 1) as SetupWizardStep);
                }}
                className="inline-flex items-center gap-1 rounded-md bg-[#5865f2] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#4752c4]"
              >
                Next <ArrowRight size={12} />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onClose(true)}
                className="inline-flex items-center gap-1 rounded-md bg-[#23a559] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1d8e4b]"
              >
                <Check size={12} /> Finish Setup
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
