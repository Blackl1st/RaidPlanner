import {
  Check,
  CheckCircle2,
  Cloud,
  CloudOff,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  Send,
  ShieldCheck,
  Unlock,
  UploadCloud,
  Users,
  Webhook,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  rpcHasAbsenceDiscordWebhook,
  rpcHasCraftDiscordWebhook,
  rpcSetAbsenceDiscordWebhook,
  rpcSetCraftDiscordChannel,
  rpcSetCraftDiscordWebhook,
  rpcTestChannelDiscordWebhook,
  rpcUpdateGuildBranding,
} from '../lib/communityApi';
import {
  getGuildShareUrl,
  invokeFetchDiscordGuildIcon,
  type OnlinePresence,
} from '../lib/supabaseSync';
import { rpcSetGuildLootMode } from '../lib/lootModesApi';
import type {
  AuthMode,
  BnetGuildStatus,
  BnetRosterSyncResult,
  GuildLootMode,
} from '../types';

type ModalTab = 'account' | 'sync' | 'guild' | 'integrations';
type IntegrationsSubTab = 'discord' | 'raidhelper' | 'wcl' | 'gargul';

interface OfficerLockModalProps {
  isOpen: boolean;
  isConfigured: boolean;
  isUnlocked: boolean;
  guildId: string;
  guildName: string;
  guildServerName: string;
  guildLogoUrl?: string | null;
  guildDiscordInviteUrl?: string | null;
  guildCraftDiscordChannelId?: string | null;
  guildAccentColor?: string | null;
  guildRaidSchedule?: string | null;
  guildRecruitmentStatus?: 'open' | 'selective' | 'closed' | null;
  guildRecruitmentNote?: string | null;
  officerPasscode?: string;
  onGuildLogoUpdated?: () => Promise<void> | void;
  hideDraftPublic: boolean;
  enableSoftres: boolean;
  lootMode?: GuildLootMode;
  officerName: string;
  presence: OnlinePresence;
  syncStatus: 'local' | 'connecting' | 'synced' | 'saving' | 'error';
  lastUpdatedBy: string | null;
  lastUpdatedAt: string | null;
  syncError: string | null;
  localRaiderCount: number;
  hasDiscordWebhook: boolean;
  hasRaidHelperApiKey: boolean;
  raidHelperServerId?: string | null;
  raidHelperChannelId?: string | null;
  raidHelperAutoSyncEnabled?: boolean;
  raidHelperLastSyncedAt?: string | null;
  hasWclCredentials: boolean;
  wclGuildName?: string | null;
  wclServerSlug?: string | null;
  wclServerRegion?: string | null;
  wclEndpointHost?: string | null;
  wclShowParsesPublic?: boolean;
  wclShowConsumablesPublic?: boolean;
  wclReportLimit?: number;
  wclLastSyncedAt?: string | null;
  hasSyncToken: boolean;
  syncTokenCreatedAt: string | null;
  syncTokenLastUsedAt: string | null;
  authMode: AuthMode;
  isBnetOfficerEligible: boolean;
  bnetEditPaused: boolean;
  bnetStatus: BnetGuildStatus | null;
  bnetBusy: boolean;
  bnetError: string | null;
  bnetGuildSlug?: string | null;
  bnetOfficerRanks?: number[];
  bnetImportRanks?: number[];
  bnetMinLevel?: number;
  bnetRankLabels?: Record<string, string>;
  bnetLastSyncedAt?: string | null;
  onBnetSignIn: () => Promise<void>;
  onBnetSignOut: () => Promise<void>;
  onBnetReverify: () => Promise<void>;
  onBnetResumeEditing: () => void;
  onBnetSyncRoster: (options: {
    importToRoster: boolean;
    importRanks: number[];
    minLevel: number;
  }) => Promise<BnetRosterSyncResult>;
  onSaveBnetSettings: (options: {
    authMode?: AuthMode;
    officerRanks?: number[];
    importRanks?: number[];
    minLevel?: number;
    rankLabels?: Record<string, string>;
  }) => Promise<void>;
  onGenerateSyncToken: () => Promise<string>;
  onRevokeSyncToken: () => Promise<void>;
  onClose: () => void;
  onUnlock: (officerName: string, passcode: string, remember: boolean) => Promise<boolean>;
  onLock: () => void;
  onChangePasscode: (currentPasscode: string, newPasscode: string) => Promise<void>;
  onUpdateGuildProfile: (
    name: string,
    serverName: string,
    options?: { hideDraftPublic?: boolean; enableSoftres?: boolean },
  ) => Promise<void>;
  onPushLocalToCloud: () => Promise<void>;
  onSaveDiscordWebhook: (webhookUrl: string) => Promise<boolean>;
  onTestDiscordWebhook: () => Promise<void>;
  onSaveRaidHelperApiKey: (apiKey: string) => Promise<boolean>;
  onSaveRaidHelperSettings: (options: {
    serverId: string;
    channelId: string;
    autoSyncEnabled: boolean;
  }) => Promise<void>;
  onSyncRaidHelperServer: () => Promise<{
    created_drafts: number;
    updated_drafts: number;
    total_upcoming: number;
  }>;
  onSaveWclCredentials: (clientId: string, clientSecret: string) => Promise<boolean>;
  onSaveWclSettings: (options: {
    guildName: string;
    serverSlug: string;
    serverRegion: string;
    endpointHost: string;
    showParsesPublic: boolean;
    showConsumablesPublic: boolean;
    reportLimit?: number;
  }) => Promise<void>;
  onSyncWclLatest: () => Promise<{ synced_reports: number }>;
}

const DESKTOP_APP_DOWNLOAD_URL =
  'https://github.com/Blackl1st/RaidPlanner/releases/latest/download/RaidPlanner-Gargul-Sync-Setup.exe';
const COMPANION_RELEASES_URL =
  'https://github.com/Blackl1st/RaidPlanner/releases';
const ADDON_DOWNLOAD_URL =
  'https://github.com/Blackl1st/RaidPlanner/releases/latest/download/RaidPlannerSync.zip';
const DISCORD_BOT_INVITE_URL =
  'https://discord.com/oauth2/authorize?client_id=1587495371079159902&permissions=19456&scope=bot';

const ALL_RANKS = [0, 1, 2, 3, 4, 5, 6];

export function OfficerLockModal({
  isOpen,
  isConfigured,
  isUnlocked,
  guildId,
  guildName,
  guildServerName,
  guildLogoUrl,
  guildDiscordInviteUrl,
  guildCraftDiscordChannelId,
  guildAccentColor,
  guildRaidSchedule,
  guildRecruitmentStatus,
  guildRecruitmentNote,
  officerPasscode,
  onGuildLogoUpdated,
  hideDraftPublic,
  enableSoftres,
  lootMode = 'softres',
  officerName,
  presence,
  syncStatus,
  lastUpdatedBy,
  lastUpdatedAt,
  syncError,
  localRaiderCount,
  hasDiscordWebhook,
  hasRaidHelperApiKey,
  raidHelperServerId,
  raidHelperChannelId,
  raidHelperAutoSyncEnabled,
  raidHelperLastSyncedAt,
  hasWclCredentials,
  wclGuildName,
  wclServerSlug,
  wclServerRegion,
  wclEndpointHost,
  wclShowParsesPublic,
  wclShowConsumablesPublic,
  wclReportLimit,
  wclLastSyncedAt,
  hasSyncToken,
  syncTokenCreatedAt,
  syncTokenLastUsedAt,
  authMode,
  isBnetOfficerEligible,
  bnetEditPaused,
  bnetStatus,
  bnetBusy,
  bnetError,
  bnetGuildSlug,
  bnetOfficerRanks,
  bnetImportRanks,
  bnetMinLevel,
  bnetRankLabels,
  bnetLastSyncedAt,
  onBnetSignIn,
  onBnetSignOut,
  onBnetReverify,
  onBnetResumeEditing,
  onBnetSyncRoster,
  onSaveBnetSettings,
  onGenerateSyncToken,
  onRevokeSyncToken,
  onClose,
  onUnlock,
  onLock,
  onChangePasscode,
  onUpdateGuildProfile,
  onPushLocalToCloud,
  onSaveDiscordWebhook,
  onTestDiscordWebhook,
  onSaveRaidHelperApiKey,
  onSaveRaidHelperSettings,
  onSyncRaidHelperServer,
  onSaveWclCredentials,
  onSaveWclSettings,
  onSyncWclLatest,
}: OfficerLockModalProps) {
  const [activeTab, setActiveTab] = useState<ModalTab>('account');
  const [integrationsSubTab, setIntegrationsSubTab] = useState<IntegrationsSubTab>('discord');
  const [nameInput, setNameInput] = useState(officerName || '');
  const [passcodeInput, setPasscodeInput] = useState('');
  const [remember, setRemember] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Change passcode state
  const [showChangePass, setShowChangePass] = useState(false);
  const [currentPass, setCurrentPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [pushing, setPushing] = useState(false);

  // Guild logo (from Discord invite link) state
  const [discordInviteInput, setDiscordInviteInput] = useState(guildDiscordInviteUrl ?? '');
  const [fetchingGuildLogo, setFetchingGuildLogo] = useState(false);

  // Discord webhook state
  const [webhookInput, setWebhookInput] = useState('');
  const [savingWebhook, setSavingWebhook] = useState(false);
  const [testingWebhook, setTestingWebhook] = useState(false);

  // Craft Requests Discord webhook state
  const [craftWebhookInput, setCraftWebhookInput] = useState('');
  const [craftChannelInput, setCraftChannelInput] = useState(guildCraftDiscordChannelId ?? '');
  const [savingCraftChannel, setSavingCraftChannel] = useState(false);
  const [savingCraftWebhook, setSavingCraftWebhook] = useState(false);
  const [testingCraftWebhook, setTestingCraftWebhook] = useState(false);
  const [craftWebhookStatus, setCraftWebhookStatus] = useState<{
    guildId: string;
    configured: boolean;
  } | null>(null);

  // Planned Absences Discord webhook state
  const [absenceWebhookInput, setAbsenceWebhookInput] = useState('');
  const [savingAbsenceWebhook, setSavingAbsenceWebhook] = useState(false);
  const [testingAbsenceWebhook, setTestingAbsenceWebhook] = useState(false);
  const [absenceWebhookStatus, setAbsenceWebhookStatus] = useState<{
    guildId: string;
    configured: boolean;
  } | null>(null);

  useEffect(() => {
    if (!isOpen || !isUnlocked || activeTab !== 'integrations' || !guildId) {
      return;
    }
    let cancelled = false;
    rpcHasCraftDiscordWebhook(guildId)
      .then((configured) => {
        if (!cancelled) {
          setCraftWebhookStatus({ guildId, configured });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCraftWebhookStatus({ guildId, configured: false });
        }
      });
    rpcHasAbsenceDiscordWebhook(guildId)
      .then((configured) => {
        if (!cancelled) {
          setAbsenceWebhookStatus({ guildId, configured });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAbsenceWebhookStatus({ guildId, configured: false });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, guildId, isOpen, isUnlocked]);

  const hasCraftDiscordWebhook =
    craftWebhookStatus?.guildId === guildId
      ? craftWebhookStatus.configured
      : null;

  const hasAbsenceDiscordWebhook =
    absenceWebhookStatus?.guildId === guildId
      ? absenceWebhookStatus.configured
      : null;

  // Raid-Helper API key & auto-event sync state
  const [raidHelperKeyInput, setRaidHelperKeyInput] = useState('');
  const [savingRaidHelperKey, setSavingRaidHelperKey] = useState(false);
  const [rhServerIdInput, setRhServerIdInput] = useState(raidHelperServerId ?? '');
  const [rhChannelIdInput, setRhChannelIdInput] = useState(raidHelperChannelId ?? '');
  const [rhAutoSyncInput, setRhAutoSyncInput] = useState(Boolean(raidHelperAutoSyncEnabled));
  const [savingRhSettings, setSavingRhSettings] = useState(false);
  const [syncingRhServer, setSyncingRhServer] = useState(false);

  // WarcraftLogs API state
  const [wclClientIdInput, setWclClientIdInput] = useState('');
  const [wclClientSecretInput, setWclClientSecretInput] = useState('');
  const [savingWclCreds, setSavingWclCreds] = useState(false);
  const [wclGuildInput, setWclGuildInput] = useState(wclGuildName ?? '');
  const [wclServerInput, setWclServerInput] = useState(wclServerSlug ?? '');
  const [wclRegionInput, setWclRegionInput] = useState(wclServerRegion ?? 'us');
  const [wclHostInput, setWclHostInput] = useState(
    wclEndpointHost ?? 'forever.warcraftlogs.com',
  );
  const [wclParsesPublicInput, setWclParsesPublicInput] = useState(
    Boolean(wclShowParsesPublic),
  );
  const [wclConsumablesPublicInput, setWclConsumablesPublicInput] = useState(
    Boolean(wclShowConsumablesPublic),
  );
  const [wclReportLimitInput, setWclReportLimitInput] = useState<number>(
    wclReportLimit ?? 5,
  );
  const [savingWclSettings, setSavingWclSettings] = useState(false);
  const [syncingWcl, setSyncingWcl] = useState(false);

  // Guild profile / share link state
  const [copiedGuildUrl, setCopiedGuildUrl] = useState(false);
  const [guildNameInput, setGuildNameInput] = useState(guildName);
  const [guildServerInput, setGuildServerInput] = useState(guildServerName);
  const [guildHideDraftInput, setGuildHideDraftInput] = useState(hideDraftPublic);
  const [guildLootModeInput, setGuildLootModeInput] = useState<GuildLootMode>(
    lootMode ?? (enableSoftres ? 'softres' : 'history_only'),
  );
  const [savingGuildProfile, setSavingGuildProfile] = useState(false);

  // Per-guild accent color, raid schedule & recruitment badge (#10)
  const [accentColorInput, setAccentColorInput] = useState(guildAccentColor || '#5865f2');
  const [raidScheduleInput, setRaidScheduleInput] = useState(guildRaidSchedule || '');
  const [recruitmentStatusInput, setRecruitmentStatusInput] = useState<'open' | 'selective' | 'closed' | ''>(
    guildRecruitmentStatus || '',
  );
  const [recruitmentNoteInput, setRecruitmentNoteInput] = useState(guildRecruitmentNote || '');
  const [savingBranding, setSavingBranding] = useState(false);

  // Battle.net roster sync & Phase 3 auth/rank settings state
  const [authModeInput, setAuthModeInput] = useState<AuthMode>(authMode);
  const [officerRanksInput, setOfficerRanksInput] = useState<number[]>(
    bnetOfficerRanks && bnetOfficerRanks.length > 0 ? bnetOfficerRanks : [0, 1],
  );
  const [rankLabelsInput, setRankLabelsInput] = useState<Record<string, string>>(
    bnetRankLabels ?? {},
  );
  const [syncRanksInput, setSyncRanksInput] = useState<number[]>(
    bnetImportRanks && bnetImportRanks.length > 0 ? bnetImportRanks : [0, 1, 3],
  );
  const [syncMinLevelInput, setSyncMinLevelInput] = useState<number>(bnetMinLevel ?? 60);
  const [syncingRoster, setSyncingRoster] = useState(false);
  const [savingBnetSettings, setSavingBnetSettings] = useState(false);

  // Desktop Companion sync token state
  const [generatedSyncToken, setGeneratedSyncToken] = useState<string | null>(null);
  const [copiedSyncToken, setCopiedSyncToken] = useState(false);
  const [syncTokenBusy, setSyncTokenBusy] = useState(false);

  if (!isOpen) return null;

  const selectTab = (tab: ModalTab) => {
    setActiveTab(tab);
    setAuthError(null);
    setStatusMessage(null);
    if (tab === 'guild') {
      setGuildNameInput(guildName);
      setGuildServerInput(guildServerName);
      setGuildHideDraftInput(hideDraftPublic);
      setGuildLootModeInput(lootMode ?? (enableSoftres ? 'softres' : 'history_only'));
      setCraftChannelInput(guildCraftDiscordChannelId ?? '');
      setAccentColorInput(guildAccentColor || '#5865f2');
      setRaidScheduleInput(guildRaidSchedule || '');
      setRecruitmentStatusInput(guildRecruitmentStatus || '');
      setRecruitmentNoteInput(guildRecruitmentNote || '');
    } else if (tab === 'sync') {
      setAuthModeInput(authMode);
      setOfficerRanksInput(
        bnetOfficerRanks && bnetOfficerRanks.length > 0 ? bnetOfficerRanks : [0, 1],
      );
      setRankLabelsInput({ ...(bnetRankLabels ?? {}) });
      setSyncRanksInput(
        bnetImportRanks && bnetImportRanks.length > 0 ? bnetImportRanks : [0, 1, 3],
      );
      setSyncMinLevelInput(bnetMinLevel ?? 60);
    } else if (tab === 'integrations') {
      setRhServerIdInput(raidHelperServerId ?? '');
      setRhChannelIdInput(raidHelperChannelId ?? '');
      setRhAutoSyncInput(Boolean(raidHelperAutoSyncEnabled));
      setWclGuildInput(wclGuildName ?? guildName.replace(/[<>]/g, ''));
      setWclServerInput(wclServerSlug ?? '');
      setWclRegionInput(wclServerRegion ?? 'us');
      setWclHostInput(wclEndpointHost ?? 'forever.warcraftlogs.com');
      setWclParsesPublicInput(Boolean(wclShowParsesPublic));
      setWclConsumablesPublicInput(Boolean(wclShowConsumablesPublic));
      setWclReportLimitInput(wclReportLimit ?? 5);
    }
  };

  const effectiveTab: ModalTab =
    activeTab === 'sync' && !bnetGuildSlug ? 'account' : activeTab;

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setStatusMessage(null);
    const trimmedName = nameInput.trim() || 'Officer';
    if (!passcodeInput) {
      setAuthError('Please enter the officer passcode.');
      return;
    }
    setSubmitting(true);
    try {
      const ok = await onUnlock(trimmedName, passcodeInput, remember);
      if (ok) {
        setPasscodeInput('');
      } else {
        setAuthError('Invalid officer passcode.');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed to verify passcode.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasscodeChangeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);
    setAuthError(null);
    if (newPass.trim().length < 4) {
      setAuthError('New passcode must be at least 4 characters.');
      return;
    }
    setSubmitting(true);
    try {
      await onChangePasscode(currentPass, newPass.trim());
      setCurrentPass('');
      setNewPass('');
      setShowChangePass(false);
      setStatusMessage('Officer passcode updated.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not update passcode.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePushLocal = async () => {
    setAuthError(null);
    setStatusMessage(null);
    setPushing(true);
    try {
      await onPushLocalToCloud();
      setStatusMessage('Current roster & raid splits pushed to Supabase.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed to push local plan.');
    } finally {
      setPushing(false);
    }
  };

  const authModeLabel =
    authMode === 'bnet'
      ? 'Battle.net Only'
      : authMode === 'hybrid'
        ? 'Hybrid'
        : 'Passcode';

  const statusColor =
    syncStatus === 'error'
      ? 'text-[#f23f42]'
      : syncStatus === 'saving'
        ? 'text-amber-400'
        : 'text-[#23a559]';

  const statusLabel =
    syncStatus === 'connecting'
      ? 'Connecting...'
      : syncStatus === 'saving'
        ? 'Saving...'
        : syncStatus === 'error'
          ? 'Sync error'
          : 'Live';

  const tabs: Array<{ id: ModalTab; label: string; icon: React.ReactNode }> = [
    { id: 'account', label: 'Account', icon: <ShieldCheck size={13} /> },
    ...(bnetGuildSlug
      ? [{ id: 'sync' as const, label: 'Roster Sync', icon: <RefreshCw size={13} /> }]
      : []),
    { id: 'guild', label: 'Guild', icon: <Edit3 size={13} /> },
    { id: 'integrations', label: 'Integrations', icon: <Webhook size={13} /> },
  ];

  const bnetAccountCard = (
    <div className="rounded-lg border border-[#2d2f36] bg-[#141517] p-3.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck
            size={15}
            className={bnetStatus?.linked ? 'text-[#23a559]' : 'text-[#5865f2]'}
          />
          <span className="font-semibold text-[#f2f3f5]">Battle.net Account</span>
          {bnetStatus?.linked && (
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                bnetStatus.is_officer
                  ? 'bg-[#23a559]/15 text-[#6ee7a0]'
                  : 'bg-[#25272d] text-[#949ba4]'
              }`}
            >
              {bnetStatus.is_officer ? 'Verified Officer' : 'Member'}
            </span>
          )}
        </div>

        {bnetStatus?.linked ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={bnetBusy}
              onClick={() => void onBnetReverify()}
              className="inline-flex items-center gap-1 rounded border border-[#2d2f36] bg-[#1e1f22] px-2 py-1 text-[11px] font-medium text-[#dbdee1] hover:bg-[#2c2e36] disabled:opacity-50"
            >
              <RefreshCw size={11} className={bnetBusy ? 'animate-spin' : ''} />
              Re-verify
            </button>
            <button
              type="button"
              disabled={bnetBusy}
              onClick={() => void onBnetSignOut()}
              className="inline-flex items-center gap-1 rounded border border-[#2d2f36] bg-[#1e1f22] px-2 py-1 text-[11px] font-medium text-[#fda4af] hover:bg-[#2c2e36] disabled:opacity-50"
            >
              <LogOut size={11} />
              Sign out
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={bnetBusy}
            onClick={() => void onBnetSignIn()}
            className="inline-flex items-center gap-1.5 rounded bg-[#0074e0] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#0062bd] disabled:opacity-50"
          >
            <ShieldCheck size={12} />
            {bnetBusy ? 'Connecting...' : 'Sign in with Battle.net'}
          </button>
        )}
      </div>

      {bnetError && <p className="mt-2 text-[11px] text-[#fda4af]">{bnetError}</p>}

      {bnetStatus?.linked ? (
        <div className="mt-2.5 space-y-2 text-[11px] text-[#b5bac1]">
          <div>
            Linked as <strong className="text-[#f2f3f5]">{bnetStatus.battletag}</strong>
          </div>
          {bnetStatus.matching_characters.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {bnetStatus.matching_characters.map((ch) => (
                <span
                  key={ch.bnet_character_id}
                  className="rounded border border-[#2d2f36] bg-[#1e1f22] px-2 py-0.5 text-[10px] text-[#dbdee1]"
                >
                  {ch.display_name} · Lv {ch.level} ·{' '}
                  {bnetRankLabels?.[String(ch.guild_rank)] ?? `R${ch.guild_rank}`}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-[#949ba4]">
              No matching guild characters found in the latest roster snapshot yet.
            </p>
          )}
        </div>
      ) : (
        <p className="mt-1.5 text-[11px] text-[#949ba4]">
          Sign in with Battle.net to verify your guild characters and rank.
        </p>
      )}
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-3 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        className={`flex max-h-[calc(100vh-1.5rem)] w-full flex-col overflow-hidden rounded-xl border border-[#2d2f36] bg-[#1e1f22] shadow-2xl sm:max-h-[calc(100vh-2rem)] ${
          isConfigured && isUnlocked ? 'max-w-2xl' : 'max-w-md'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Fixed Header */}
        <div className="shrink-0 border-b border-[#2d2f36] px-4 py-3 sm:px-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                {isConfigured ? (
                  isUnlocked ? (
                    <ShieldCheck size={17} className="shrink-0 text-[#23a559]" />
                  ) : (
                    <Lock size={17} className="shrink-0 text-[#5865f2]" />
                  )
                ) : (
                  <CloudOff size={17} className="shrink-0 text-[#949ba4]" />
                )}
                <h3 className="truncate text-sm font-bold text-[#f2f3f5]">
                  {isConfigured
                    ? `${guildName} · Settings & Sync`
                    : 'Cloud Sync Not Configured'}
                </h3>
              </div>

              {isConfigured && (
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#949ba4]">
                  <span className="inline-flex items-center gap-1">
                    <Cloud size={12} className={statusColor} />
                    <span className="font-medium text-[#dbdee1]">{statusLabel}</span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Users size={12} className="text-[#5865f2]" />
                    <strong className="text-[#f2f3f5]">{presence.total}</strong> online (
                    <strong className="text-[#23a559]">{presence.officers}</strong> officer
                    {presence.officers === 1 ? '' : 's'})
                  </span>
                  {lastUpdatedBy && (
                    <span className="hidden truncate sm:inline">
                      Saved by <strong className="text-[#dbdee1]">{lastUpdatedBy}</strong>
                      {lastUpdatedAt
                        ? ` · ${new Date(lastUpdatedAt).toLocaleTimeString([], {
                            hour: 'numeric',
                            minute: '2-digit',
                          })}`
                        : ''}
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {isConfigured && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(getGuildShareUrl(guildId));
                      setCopiedGuildUrl(true);
                      setTimeout(() => setCopiedGuildUrl(false), 2000);
                    } catch {
                      // ignore
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded border border-[#2d2f36] bg-[#25272d] px-2.5 py-1 text-[11px] font-medium text-[#dbdee1] hover:bg-[#2c2e36] hover:text-white"
                  title="Copy shareable guild link"
                >
                  {copiedGuildUrl ? (
                    <Check size={12} className="text-[#6ee7a0]" />
                  ) : (
                    <Copy size={12} />
                  )}
                  <span className="hidden sm:inline">
                    {copiedGuildUrl ? 'Copied!' : 'Copy Link'}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="rounded p-1.5 text-[#949ba4] hover:bg-[#25272d] hover:text-[#f2f3f5]"
                aria-label="Close settings"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Tab Bar (Unlocked only) */}
          {isConfigured && isUnlocked && (
            <div className="-mb-3 mt-3 flex gap-1 overflow-x-auto">
              {tabs.map((tab) => {
                const active = effectiveTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => selectTab(tab.id)}
                    className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition-colors ${
                      active
                        ? 'border-[#5865f2] text-[#f2f3f5]'
                        : 'border-transparent text-[#949ba4] hover:text-[#dbdee1]'
                    }`}
                  >
                    {tab.icon}
                    {tab.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Scrollable Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          {!isConfigured ? (
            <div className="space-y-3 text-xs text-[#dbdee1]">
              <p className="text-[#949ba4]">
                Currently running in local browser storage mode. To enable live multi-officer
                sync and read-only guild sharing via <strong>Supabase</strong>:
              </p>
              <ol className="list-decimal space-y-2 pl-5 text-[#dbdee1]">
                <li>
                  Create a free project at{' '}
                  <span className="font-semibold text-[#5865f2]">supabase.com</span>.
                </li>
                <li>
                  Open <strong>SQL Editor</strong> in Supabase and run{' '}
                  <code className="rounded bg-[#141517] px-1.5 py-0.5 text-[#f2f3f5]">
                    supabase/schema.sql
                  </code>{' '}
                  (remember to replace <code className="text-[#fda4af]">'ChangeMe123!'</code>{' '}
                  with your guild&apos;s officer passcode).
                </li>
                <li>
                  Add these environment variables in{' '}
                  <strong>Cloudflare Workers → Settings → Variables</strong> (and{' '}
                  <code className="text-[#f2f3f5]">.env.local</code> for local dev):
                  <pre className="mt-1.5 overflow-x-auto rounded border border-[#2d2f36] bg-[#141517] p-2.5 font-mono text-[11px] text-[#c9cdfb]">
                    {`VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co\nVITE_SUPABASE_ANON_KEY=your_anon_key`}
                  </pre>
                </li>
                <li>Redeploy your Cloudflare site.</li>
              </ol>
            </div>
          ) : (
            <div className="space-y-4">
              {(syncError || authError) && (
                <div className="rounded-lg border border-[#f23f42]/45 bg-[#f23f42]/10 px-3 py-2.5 text-xs text-[#fda4af]">
                  {authError ?? syncError}
                </div>
              )}

              {statusMessage && (
                <div className="flex items-center gap-2 rounded-lg border border-[#23a559]/45 bg-[#23a559]/10 px-3 py-2.5 text-xs text-[#6ee7a0]">
                  <CheckCircle2 size={14} className="shrink-0" />
                  <span>{statusMessage}</span>
                </div>
              )}

              {!isUnlocked ? (
                <div className="space-y-3.5">
                  {bnetAccountCard}

                  {isBnetOfficerEligible && bnetEditPaused && (
                    <button
                      type="button"
                      onClick={onBnetResumeEditing}
                      className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#23a559] py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1e8e4c]"
                    >
                      <ShieldCheck size={14} />
                      Resume Officer Editing (
                      {bnetStatus?.matching_characters?.[0]?.display_name ?? 'Verified Officer'})
                    </button>
                  )}

                  {authMode === 'bnet' ? (
                    <div className="rounded-lg border border-[#0074e0]/40 bg-[#0074e0]/10 p-3 text-xs text-[#dbdee1]">
                      Passcode editing is <strong>disabled</strong> for this guild. Sign in with
                      Battle.net above using a verified officer character to unlock editing.
                    </div>
                  ) : (
                    <form onSubmit={handleUnlockSubmit} className="space-y-3">
                      <p className="text-[11px] text-[#949ba4]">
                        {authMode === 'hybrid'
                          ? 'In Read-Only Mode. Sign in with Battle.net above, or enter the officer passcode:'
                          : 'In Read-Only Mode. Enter your officer name and passcode to unlock editing:'}
                      </p>

                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-[#b5bac1]">
                          Officer Name
                        </label>
                        <input
                          type="text"
                          value={nameInput}
                          onChange={(e) => setNameInput(e.target.value)}
                          placeholder="e.g. Thorgar"
                          className="w-full rounded border border-[#2d2f36] bg-[#141517] px-3 py-2 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-[#b5bac1]">
                          Officer Passcode
                        </label>
                        <input
                          type="password"
                          value={passcodeInput}
                          onChange={(e) => setPasscodeInput(e.target.value)}
                          placeholder="Enter guild officer passcode"
                          className="w-full rounded border border-[#2d2f36] bg-[#141517] px-3 py-2 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                        />
                      </div>

                      <label className="flex items-center gap-2 text-xs text-[#b5bac1]">
                        <input
                          type="checkbox"
                          checked={remember}
                          onChange={(e) => setRemember(e.target.checked)}
                          className="rounded border-[#2d2f36] bg-[#141517]"
                        />
                        Remember on this browser
                      </label>

                      <button
                        type="submit"
                        disabled={submitting}
                        className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#5865f2] py-2 text-xs font-semibold text-white transition-colors hover:bg-[#4752c4] disabled:opacity-50"
                      >
                        <Unlock size={14} />
                        {submitting ? 'Verifying...' : 'Unlock Officer Editing'}
                      </button>
                    </form>
                  )}
                </div>
              ) : effectiveTab === 'account' ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#23a559]/45 bg-[#23a559]/10 p-3.5">
                    <div className="text-xs">
                      <div className="flex items-center gap-2 font-bold text-[#6ee7a0]">
                        <span>Officer Editing Unlocked</span>
                        <span className="rounded bg-[#141517] px-1.5 py-0.5 text-[10px] font-medium text-[#949ba4]">
                          {authModeLabel}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[#b5bac1]">
                        Signed in as <strong className="text-[#f2f3f5]">{officerName}</strong>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onLock}
                      className="inline-flex items-center gap-1.5 rounded border border-[#2d2f36] bg-[#25272d] px-3 py-1.5 text-xs font-semibold text-[#f2f3f5] hover:bg-[#2c2e36]"
                    >
                      <Lock size={12} />
                      Lock (Read-Only)
                    </button>
                  </div>

                  {bnetAccountCard}

                  <div className="flex flex-wrap items-center gap-2 border-t border-[#2d2f36] pt-3">
                    {localRaiderCount > 0 && (
                      <button
                        type="button"
                        disabled={pushing}
                        onClick={handlePushLocal}
                        className="inline-flex items-center gap-1.5 rounded border border-[#5865f2]/50 bg-[#5865f2]/15 px-3 py-1.5 text-xs font-semibold text-[#c9cdfb] hover:bg-[#5865f2]/25 disabled:opacity-50"
                        title="Overwrite the cloud plan with your current screen state"
                      >
                        <UploadCloud size={13} />
                        {pushing ? 'Pushing...' : 'Push Current Plan to Cloud'}
                      </button>
                    )}

                    {authMode !== 'bnet' && (
                      <button
                        type="button"
                        onClick={() => setShowChangePass((v) => !v)}
                        className="inline-flex items-center gap-1.5 rounded border border-[#2d2f36] bg-[#25272d] px-3 py-1.5 text-xs font-medium text-[#f2f3f5] hover:bg-[#2c2e36]"
                      >
                        <KeyRound size={13} />
                        Change Officer Passcode
                      </button>
                    )}
                  </div>

                  {showChangePass && authMode !== 'bnet' && (
                    <form
                      onSubmit={handlePasscodeChangeSubmit}
                      className="grid grid-cols-1 gap-2 rounded-lg border border-[#2d2f36] bg-[#141517] p-3 sm:grid-cols-2"
                    >
                      <input
                        type="password"
                        value={currentPass}
                        onChange={(e) => setCurrentPass(e.target.value)}
                        placeholder="Current passcode"
                        className="rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                      />
                      <input
                        type="password"
                        value={newPass}
                        onChange={(e) => setNewPass(e.target.value)}
                        placeholder="New passcode (min 4 chars)"
                        className="rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                      />
                      <div className="sm:col-span-2">
                        <button
                          type="submit"
                          disabled={submitting}
                          className="rounded bg-[#5865f2] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4752c4] disabled:opacity-50"
                        >
                          Update Passcode
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              ) : effectiveTab === 'sync' && bnetGuildSlug ? (
                <div className="space-y-4 text-xs">
                  {/* Blizzard Roster Sync */}
                  <div className="space-y-3 rounded-lg border border-[#2d2f36] bg-[#141517] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[#f2f3f5]">
                        Blizzard Roster Sync ({bnetGuildSlug})
                      </span>
                      {bnetLastSyncedAt && (
                        <span className="text-[11px] text-[#949ba4]">
                          Last sync: {new Date(bnetLastSyncedAt).toLocaleString()}
                        </span>
                      )}
                    </div>

                    <div>
                      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#b5bac1]">
                        <span>Ranks to import (saved automatically · auto-syncs every 60 min):</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSyncRanksInput([...ALL_RANKS])}
                            className="rounded border border-[#2d2f36] bg-[#1e1f22] px-2 py-0.5 text-[10px] font-medium text-[#dbdee1] hover:bg-[#2c2e36]"
                          >
                            All Ranks
                          </button>
                          <button
                            type="button"
                            onClick={() => setSyncRanksInput([])}
                            className="rounded border border-[#2d2f36] bg-[#1e1f22] px-2 py-0.5 text-[10px] font-medium text-[#949ba4] hover:bg-[#2c2e36] hover:text-[#dbdee1]"
                          >
                            Clear
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {ALL_RANKS.map((rank) => {
                          const checked = syncRanksInput.includes(rank);
                          const label = bnetRankLabels?.[String(rank)];
                          return (
                            <label
                              key={rank}
                              className={`flex cursor-pointer items-center gap-1.5 rounded border px-2 py-1 text-[11px] transition-colors ${
                                checked
                                  ? 'border-[#5865f2] bg-[#5865f2]/15 text-[#f2f3f5]'
                                  : 'border-[#2d2f36] bg-[#1e1f22] text-[#949ba4] hover:text-[#dbdee1]'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setSyncRanksInput((curr) =>
                                    curr.includes(rank)
                                      ? curr.filter((r) => r !== rank)
                                      : [...curr, rank].sort((a, b) => a - b),
                                  )
                                }
                                className="h-3 w-3"
                              />
                              <span>
                                R{rank}
                                {label ? ` ${label}` : ''}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="flex items-center gap-2">
                        <label className="text-[11px] text-[#b5bac1]">Min Level</label>
                        <input
                          type="number"
                          min={1}
                          max={60}
                          value={syncMinLevelInput}
                          onChange={(e) =>
                            setSyncMinLevelInput(
                              Math.min(60, Math.max(1, Number(e.target.value) || 60)),
                            )
                          }
                          className="w-16 rounded border border-[#2d2f36] bg-[#1e1f22] px-2 py-1 text-xs text-[#f2f3f5]"
                        />
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={syncingRoster}
                          onClick={async () => {
                            setAuthError(null);
                            setStatusMessage(null);
                            setSyncingRoster(true);
                            try {
                              const res = await onBnetSyncRoster({
                                importToRoster: false,
                                importRanks: syncRanksInput,
                                minLevel: syncMinLevelInput,
                              });
                              setStatusMessage(
                                `Snapshot synced: ${res.active_count} active members (${res.marked_departed} departed).`,
                              );
                            } catch (err) {
                              setAuthError(
                                err instanceof Error
                                  ? err.message
                                  : 'Failed to sync Blizzard roster snapshot.',
                              );
                            } finally {
                              setSyncingRoster(false);
                            }
                          }}
                          className="rounded border border-[#2d2f36] bg-[#25272d] px-3 py-1.5 text-xs font-medium text-[#f2f3f5] hover:bg-[#2c2e36] disabled:opacity-50"
                        >
                          {syncingRoster ? 'Syncing...' : 'Refresh Snapshot'}
                        </button>
                        <button
                          type="button"
                          disabled={syncingRoster || syncRanksInput.length === 0}
                          onClick={async () => {
                            setAuthError(null);
                            setStatusMessage(null);
                            setSyncingRoster(true);
                            try {
                              const res = await onBnetSyncRoster({
                                importToRoster: true,
                                importRanks: syncRanksInput,
                                minLevel: syncMinLevelInput,
                              });
                              setStatusMessage(
                                `Synced ${res.active_count} members · ${res.imported_count} new imported · ${res.linked_existing_count} existing linked.`,
                              );
                            } catch (err) {
                              setAuthError(
                                err instanceof Error
                                  ? err.message
                                  : 'Failed to import Blizzard roster.',
                              );
                            } finally {
                              setSyncingRoster(false);
                            }
                          }}
                          className="rounded bg-[#0074e0] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0062bd] disabled:opacity-50"
                        >
                          {syncingRoster ? 'Importing...' : 'Sync & Import to Roster'}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Officer Auth Mode & Rank Labels */}
                  <div className="space-y-3 rounded-lg border border-[#2d2f36] bg-[#141517] p-3.5">
                    <div className="font-semibold text-[#f2f3f5]">
                      Officer Auth Mode &amp; Rank Labels
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-[220px_minmax(0,1fr)]">
                      <div>
                        <label className="mb-1 block text-[11px] text-[#b5bac1]">
                          Editing Authentication Mode
                        </label>
                        <select
                          value={authModeInput}
                          onChange={(e) => setAuthModeInput(e.target.value as AuthMode)}
                          className="w-full rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                        >
                          <option value="passcode">Passcode Only</option>
                          <option value="hybrid">Hybrid (BNet OR Passcode)</option>
                          <option value="bnet">Battle.net Only</option>
                        </select>
                      </div>

                      <div>
                        <div className="mb-1 text-[11px] text-[#b5bac1]">
                          Officer Ranks (auto-unlock via Battle.net)
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {ALL_RANKS.map((rank) => {
                            const checked = officerRanksInput.includes(rank);
                            const label = rankLabelsInput[String(rank)]?.trim();
                            return (
                              <label
                                key={rank}
                                className={`flex cursor-pointer items-center gap-1 rounded border px-2 py-1 text-[11px] transition-colors ${
                                  checked
                                    ? 'border-[#23a559] bg-[#23a559]/15 text-[#f2f3f5]'
                                    : 'border-[#2d2f36] bg-[#1e1f22] text-[#949ba4] hover:text-[#dbdee1]'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setOfficerRanksInput((curr) =>
                                      curr.includes(rank)
                                        ? curr.filter((r) => r !== rank)
                                        : [...curr, rank].sort((a, b) => a - b),
                                    )
                                  }
                                  className="h-3 w-3"
                                />
                                <span>
                                  R{rank}
                                  {label ? ` ${label}` : ''}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    <div>
                      <div className="mb-1.5 text-[11px] text-[#b5bac1]">
                        Custom Rank Names (Blizzard API only returns numbers)
                      </div>
                      <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 sm:grid-cols-3 md:grid-cols-4">
                        {ALL_RANKS.map((rank) => (
                          <div key={rank} className="flex items-center gap-1.5">
                            <span className="w-6 shrink-0 text-[10px] font-semibold text-[#949ba4]">
                              R{rank}
                            </span>
                            <input
                              type="text"
                              value={rankLabelsInput[String(rank)] ?? ''}
                              onChange={(e) =>
                                setRankLabelsInput((curr) => ({
                                  ...curr,
                                  [String(rank)]: e.target.value,
                                }))
                              }
                              placeholder={`Rank ${rank}`}
                              className="min-w-0 flex-1 rounded border border-[#2d2f36] bg-[#1e1f22] px-2 py-1 text-[11px] text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                            />
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="pt-1">
                      <button
                        type="button"
                        disabled={savingBnetSettings}
                        onClick={async () => {
                          setAuthError(null);
                          setStatusMessage(null);
                          setSavingBnetSettings(true);
                          try {
                            const cleanedLabels: Record<string, string> = {};
                            for (const [k, v] of Object.entries(rankLabelsInput)) {
                              if (v.trim()) cleanedLabels[k] = v.trim();
                            }
                            await onSaveBnetSettings({
                              authMode: authModeInput,
                              officerRanks: officerRanksInput,
                              importRanks: syncRanksInput,
                              minLevel: syncMinLevelInput,
                              rankLabels: cleanedLabels,
                            });
                            setStatusMessage(
                              `Saved! Auth mode: ${
                                authModeInput === 'bnet'
                                  ? 'Battle.net Only'
                                  : authModeInput === 'hybrid'
                                    ? 'Hybrid'
                                    : 'Passcode Only'
                              }.`,
                            );
                          } catch (err) {
                            setAuthError(
                              err instanceof Error
                                ? err.message
                                : 'Failed to save Battle.net settings.',
                            );
                          } finally {
                            setSavingBnetSettings(false);
                          }
                        }}
                        className="rounded bg-[#23a559] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1e8e4c] disabled:opacity-50"
                      >
                        {savingBnetSettings ? 'Saving...' : 'Save Auth & Rank Settings'}
                      </button>
                    </div>
                  </div>
                </div>
              ) : effectiveTab === 'guild' ? (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setAuthError(null);
                    setStatusMessage(null);
                    setSavingGuildProfile(true);
                    try {
                      await onUpdateGuildProfile(
                        guildNameInput.trim() || guildName,
                        guildServerInput.trim() || guildServerName,
                        {
                          hideDraftPublic: guildHideDraftInput,
                          enableSoftres:
                            guildLootModeInput === 'softres' ||
                            guildLootModeInput === 'softres_plus1',
                        },
                      );
                      await rpcSetGuildLootMode({
                        guildId,
                        passcode: officerPasscode ?? '',
                        lootMode: guildLootModeInput,
                      });
                      if (onGuildLogoUpdated) await onGuildLogoUpdated();
                      setStatusMessage('Guild settings updated.');
                    } catch (err) {
                      setAuthError(
                        err instanceof Error
                          ? err.message
                          : 'Failed to update guild settings.',
                      );
                    } finally {
                      setSavingGuildProfile(false);
                    }
                  }}
                  className="space-y-4 rounded-lg border border-[#2d2f36] bg-[#141517] p-4 text-xs"
                >
                  <div>
                    <div className="font-semibold text-[#f2f3f5]">
                      Guild Display &amp; Visibility
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#949ba4]">
                      URL slug: <code className="text-[#dbdee1]">/{guildId}</code>
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[#b5bac1]">
                        Guild Name
                      </label>
                      <input
                        type="text"
                        value={guildNameInput}
                        onChange={(e) => setGuildNameInput(e.target.value)}
                        placeholder="e.g. <Smilers>"
                        className="w-full rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[#b5bac1]">
                        Server / Edition
                      </label>
                      <input
                        type="text"
                        value={guildServerInput}
                        onChange={(e) => setGuildServerInput(e.target.value)}
                        placeholder="e.g. WoW: Forever"
                        className="w-full rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="space-y-2 border-t border-[#2d2f36] pt-3">
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-[#dbdee1]">
                      <input
                        type="checkbox"
                        checked={guildHideDraftInput}
                        onChange={(e) => setGuildHideDraftInput(e.target.checked)}
                        className="rounded border-[#2d2f36] bg-[#1e1f22]"
                      />
                      <span>Hide Raid Draft splits &amp; bench from Read-Only viewers</span>
                    </label>
                    <div className="pt-2">
                      <label className="mb-1.5 block text-[11px] font-medium text-[#b5bac1]">
                        Guild Loot System Mode
                      </label>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(
                          [
                            ['softres_plus1', 'SR + BLP + MS>OS (+1)'],
                            ['softres', 'Soft-Res + BLP Only'],
                            ['loot_council', 'Loot Council (RCLC)'],
                            ['ms_os_plus1', 'MS > OS (+1) Only'],
                            ['history_only', 'History Only'],
                          ] as const
                        ).map(([modeKey, label]) => (
                          <button
                            key={modeKey}
                            type="button"
                            onClick={() => setGuildLootModeInput(modeKey)}
                            className={`rounded-md border px-2.5 py-1.5 text-left text-[11px] font-semibold transition-colors ${
                              guildLootModeInput === modeKey
                                ? 'border-[#5865f2] bg-[#5865f2]/20 text-white'
                                : 'border-[#2d2f36] bg-[#1e1f22] text-[#949ba4] hover:text-white'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <p className="mt-1 text-[10px] text-[#949ba4]">
                        Loot History stays accessible in every mode — switching never deletes data.
                      </p>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={savingGuildProfile}
                    className="rounded bg-[#5865f2] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#4752c4] disabled:opacity-50"
                  >
                    {savingGuildProfile ? 'Saving...' : 'Save Guild Settings'}
                  </button>

                  {/* Guild Branding (Discord Server Icon from Invite Link) */}
                  <div className="space-y-2.5 border-t border-[#2d2f36] pt-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-[#f2f3f5]">
                          Guild Logo (Discord Invite Link)
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#949ba4]">
                          Paste a permanent Discord invite link (e.g.{' '}
                          <code className="text-[#dbdee1]">https://discord.gg/abc123</code>) to
                          automatically pull your server&apos;s icon.
                        </p>
                      </div>
                      {guildLogoUrl && (
                        <img
                          src={guildLogoUrl}
                          alt={`${guildName} icon`}
                          className="h-10 w-10 shrink-0 rounded-lg border border-[#f7cf73]/40 bg-[#1e1f22] object-cover"
                        />
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={discordInviteInput}
                        onChange={(e) => setDiscordInviteInput(e.target.value)}
                        placeholder="https://discord.gg/..."
                        className="min-w-[200px] flex-1 rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={fetchingGuildLogo || !discordInviteInput.trim()}
                        onClick={async () => {
                          setAuthError(null);
                          setStatusMessage(null);
                          setFetchingGuildLogo(true);
                          try {
                            const res = await invokeFetchDiscordGuildIcon({
                              guildId,
                              passcode: officerPasscode,
                              inviteUrl: discordInviteInput.trim(),
                            });
                            await onGuildLogoUpdated?.();
                            setStatusMessage(
                              `Updated guild logo from Discord server${
                                res.discord_guild_name ? ` "${res.discord_guild_name}"` : ''
                              }!`,
                            );
                          } catch (err) {
                            setAuthError(
                              err instanceof Error
                                ? err.message
                                : 'Failed to fetch Discord server icon.',
                            );
                          } finally {
                            setFetchingGuildLogo(false);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 rounded bg-[#23a559] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1e8e4c] disabled:opacity-50"
                      >
                        <RefreshCw size={12} className={fetchingGuildLogo ? 'animate-spin' : ''} />
                        {fetchingGuildLogo ? 'Fetching...' : 'Fetch Icon'}
                      </button>
                      {guildLogoUrl && (
                        <button
                          type="button"
                          disabled={fetchingGuildLogo}
                          onClick={async () => {
                            setAuthError(null);
                            setStatusMessage(null);
                            setFetchingGuildLogo(true);
                            try {
                              await invokeFetchDiscordGuildIcon({
                                guildId,
                                passcode: officerPasscode,
                                clear: true,
                              });
                              setDiscordInviteInput('');
                              await onGuildLogoUpdated?.();
                              setStatusMessage('Reverted to default guild crest.');
                            } catch (err) {
                              setAuthError(
                                err instanceof Error ? err.message : 'Failed to clear guild logo.',
                              );
                            } finally {
                              setFetchingGuildLogo(false);
                            }
                          }}
                          className="rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-xs font-medium text-[#dbdee1] hover:border-[#f23f42]/60 hover:text-[#fda4af] disabled:opacity-50"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Theme Accent, Raid Schedule & Recruitment Card */}
                  <div className="space-y-3 border-t border-[#2d2f36] pt-3">
                    <div>
                      <div className="font-semibold text-[#f2f3f5]">
                        Accent Color &amp; Raid Schedule
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#949ba4]">
                        Shown on your guild&apos;s Overview banner and the <code className="text-[#dbdee1]">/</code> guild selector card.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {['#5865f2', '#23a559', '#f59e0b', '#ef4444', '#a855f7', '#06b6d4'].map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => setAccentColorInput(hex)}
                          aria-label={`Select accent ${hex}`}
                          className={`h-6 w-6 rounded-full border-2 transition-transform hover:scale-110 ${
                            accentColorInput.toLowerCase() === hex
                              ? 'border-white scale-110'
                              : 'border-transparent'
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                      <input
                        type="color"
                        value={/^#[0-9a-fA-F]{6}$/.test(accentColorInput) ? accentColorInput : '#5865f2'}
                        onChange={(e) => setAccentColorInput(e.target.value)}
                        className="h-7 w-9 cursor-pointer rounded border border-[#2d2f36] bg-[#1e1f22]"
                        aria-label="Custom accent color"
                      />
                      <span className="font-mono text-[11px] text-[#949ba4]">
                        {accentColorInput}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-[#b5bac1]">
                          Raid Schedule
                        </label>
                        <input
                          type="text"
                          maxLength={120}
                          value={raidScheduleInput}
                          onChange={(e) => setRaidScheduleInput(e.target.value)}
                          placeholder="Tue / Wed · 8:00–11:00 PM EST"
                          className="w-full rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#f2f3f5] placeholder-[#7c828d] focus:border-[#5865f2] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-[#b5bac1]">
                          Recruitment Status
                        </label>
                        <select
                          value={recruitmentStatusInput}
                          onChange={(e) =>
                            setRecruitmentStatusInput(
                              e.target.value as 'open' | 'selective' | 'closed' | '',
                            )
                          }
                          className="w-full rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                        >
                          <option value="">Hidden</option>
                          <option value="open">Open</option>
                          <option value="selective">Selective</option>
                          <option value="closed">Closed</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[#b5bac1]">
                        Recruitment Note <span className="text-[#7c828d]">(optional)</span>
                      </label>
                      <input
                        type="text"
                        maxLength={160}
                        value={recruitmentNoteInput}
                        onChange={(e) => setRecruitmentNoteInput(e.target.value)}
                        placeholder="e.g. Looking for Resto Shaman & Balance Druid"
                        className="w-full rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#f2f3f5] placeholder-[#7c828d] focus:border-[#5865f2] focus:outline-none"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={savingBranding}
                      onClick={async () => {
                        setAuthError(null);
                        setStatusMessage(null);
                        setSavingBranding(true);
                        try {
                          await rpcUpdateGuildBranding({
                            guildId,
                            passcode: officerPasscode ?? '',
                            accentColor: accentColorInput,
                            raidSchedule: raidScheduleInput,
                            recruitmentStatus: recruitmentStatusInput,
                            recruitmentNote: recruitmentNoteInput,
                          });
                          await onGuildLogoUpdated?.();
                          setStatusMessage('Saved guild theme & schedule.');
                        } catch (err) {
                          setAuthError(
                            err instanceof Error ? err.message : 'Failed to save branding.',
                          );
                        } finally {
                          setSavingBranding(false);
                        }
                      }}
                      className="rounded bg-[#5865f2] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4752c4] disabled:opacity-50"
                    >
                      {savingBranding ? 'Saving...' : 'Save Theme & Schedule'}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="space-y-3 text-xs">
                  {/* Integrations Sub-Tab Strip */}
                  <div className="flex w-full flex-wrap gap-1 rounded-lg border border-[#2d2f36] bg-[#141517] p-1">
                    {(
                      [
                        {
                          id: 'discord' as const,
                          label: 'Discord',
                          badge: `${
                            (hasDiscordWebhook ? 1 : 0) +
                            (hasCraftDiscordWebhook ? 1 : 0) +
                            (hasAbsenceDiscordWebhook ? 1 : 0)
                          }/3`,
                          configured:
                            hasDiscordWebhook ||
                            Boolean(hasCraftDiscordWebhook) ||
                            Boolean(hasAbsenceDiscordWebhook),
                        },
                        {
                          id: 'raidhelper' as const,
                          label: 'Raid-Helper',
                          dot: hasRaidHelperApiKey,
                        },
                        {
                          id: 'wcl' as const,
                          label: 'WarcraftLogs',
                          dot: hasWclCredentials,
                        },
                        {
                          id: 'gargul' as const,
                          label: 'Gargul & Addon',
                          dot: hasSyncToken,
                        },
                      ]
                    ).map((sub) => {
                      const active = integrationsSubTab === sub.id;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => {
                            setIntegrationsSubTab(sub.id);
                            setAuthError(null);
                            setStatusMessage(null);
                          }}
                          className={`flex min-w-[96px] flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                            active
                              ? 'bg-[#5865f2] text-white'
                              : 'text-[#b5bac1] hover:bg-[#1e1f22] hover:text-white'
                          }`}
                        >
                          {sub.dot !== undefined && (
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                active
                                  ? sub.dot
                                    ? 'bg-white'
                                    : 'bg-white/40'
                                  : sub.dot
                                    ? 'bg-[#23a559]'
                                    : 'bg-[#4e5058]'
                              }`}
                            />
                          )}
                          <span>{sub.label}</span>
                          {sub.badge && (
                            <span
                              className={`rounded-full px-1.5 text-[9px] font-bold tabular-nums leading-4 ${
                                active
                                  ? 'bg-black/25 text-white'
                                  : sub.configured
                                    ? 'bg-[#23a559]/20 text-[#6ee7a0]'
                                    : 'bg-[#25272d] text-[#949ba4]'
                              }`}
                            >
                              {sub.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* DISCORD SUB-TAB: Unified Compact Webhooks Card */}
                  {integrationsSubTab === 'discord' && (
                    <div className="divide-y divide-[#2d2f36]/70 rounded-lg border border-[#2d2f36] bg-[#141517]">
                      {/* Row 1: Main Raid & SR Webhook */}
                      <div className="space-y-2 p-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-semibold text-[#f2f3f5]">
                              <span className="h-2 w-2 shrink-0 rounded-full bg-[#5865f2]" />
                              Main Raid &amp; SR Webhook
                            </div>
                            <p className="mt-0.5 text-[10px] text-[#949ba4]">
                              Raid drafts, Tuesday SR rollover &amp; 1h reminders. Stored privately on the server.
                            </p>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                              hasDiscordWebhook
                                ? 'bg-[#23a559]/15 text-[#6ee7a0]'
                                : 'bg-[#25272d] text-[#949ba4]'
                            }`}
                          >
                            {hasDiscordWebhook ? 'Configured' : 'Not set'}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <input
                            type="password"
                            value={webhookInput}
                            onChange={(e) => setWebhookInput(e.target.value)}
                            placeholder={
                              hasDiscordWebhook
                                ? 'Paste new URL to replace...'
                                : 'https://discord.com/api/webhooks/...'
                            }
                            className="min-w-[180px] flex-1 rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-[11px] text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={savingWebhook || !webhookInput.trim()}
                            onClick={async () => {
                              setAuthError(null);
                              setStatusMessage(null);
                              setSavingWebhook(true);
                              try {
                                const saved = await onSaveDiscordWebhook(webhookInput.trim());
                                setWebhookInput('');
                                setStatusMessage(
                                  saved
                                    ? 'Main Discord webhook saved privately.'
                                    : 'Main Discord webhook cleared.',
                                );
                              } catch (err) {
                                setAuthError(
                                  err instanceof Error
                                    ? err.message
                                    : 'Failed to save Discord webhook.',
                                );
                              } finally {
                                setSavingWebhook(false);
                              }
                            }}
                            className="rounded bg-[#5865f2] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#4752c4] disabled:opacity-50"
                          >
                            {savingWebhook ? 'Saving...' : 'Save'}
                          </button>
                          {hasDiscordWebhook && (
                            <>
                              <button
                                type="button"
                                disabled={testingWebhook}
                                onClick={async () => {
                                  setAuthError(null);
                                  setStatusMessage(null);
                                  setTestingWebhook(true);
                                  try {
                                    await onTestDiscordWebhook();
                                    setStatusMessage('Test embed sent to main Discord channel!');
                                  } catch (err) {
                                    setAuthError(
                                      err instanceof Error
                                        ? err.message
                                        : 'Failed to send test ping.',
                                    );
                                  } finally {
                                    setTestingWebhook(false);
                                  }
                                }}
                                className="inline-flex items-center gap-1 rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-[11px] font-medium text-[#f2f3f5] hover:bg-[#2c2e36] disabled:opacity-50"
                              >
                                <Send size={11} />
                                {testingWebhook ? 'Sending...' : 'Test'}
                              </button>
                              <button
                                type="button"
                                disabled={savingWebhook}
                                onClick={async () => {
                                  setAuthError(null);
                                  setStatusMessage(null);
                                  setSavingWebhook(true);
                                  try {
                                    await onSaveDiscordWebhook('');
                                    setWebhookInput('');
                                    setStatusMessage('Main Discord webhook cleared.');
                                  } catch (err) {
                                    setAuthError(
                                      err instanceof Error
                                        ? err.message
                                        : 'Failed to clear Discord webhook.',
                                    );
                                  } finally {
                                    setSavingWebhook(false);
                                  }
                                }}
                                className="rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-[11px] font-medium text-[#fda4af] hover:bg-[#2c2e36] disabled:opacity-50"
                              >
                                Clear
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Row 2: Craft Requests Webhook */}
                      <div className="space-y-2 p-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-semibold text-[#f2f3f5]">
                              <span className="h-2 w-2 shrink-0 rounded-full bg-amber-400" />
                              Craft Requests Webhook
                            </div>
                            <p className="mt-0.5 text-[10px] text-[#949ba4]">
                              New guild craft requests &amp; selective @mention crafter pings.
                            </p>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                              hasCraftDiscordWebhook
                                ? 'bg-[#23a559]/15 text-[#6ee7a0]'
                                : 'bg-[#25272d] text-[#949ba4]'
                            }`}
                          >
                            {hasCraftDiscordWebhook === null
                              ? 'Checking...'
                              : hasCraftDiscordWebhook
                                ? 'Configured'
                                : 'Not set'}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <input
                            type="password"
                            value={craftWebhookInput}
                            onChange={(e) => setCraftWebhookInput(e.target.value)}
                            placeholder={
                              hasCraftDiscordWebhook
                                ? 'Paste new URL to replace...'
                                : 'https://discord.com/api/webhooks/...'
                            }
                            className="min-w-[180px] flex-1 rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-[11px] text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={savingCraftWebhook || !craftWebhookInput.trim()}
                            onClick={async () => {
                              setAuthError(null);
                              setStatusMessage(null);
                              setSavingCraftWebhook(true);
                              try {
                                const saved = await rpcSetCraftDiscordWebhook(
                                  guildId,
                                  officerPasscode ?? '',
                                  craftWebhookInput.trim(),
                                );
                                setCraftWebhookInput('');
                                setCraftWebhookStatus({ guildId, configured: saved });
                                setStatusMessage(
                                  saved
                                    ? 'Craft Requests Discord webhook saved privately.'
                                    : 'Craft Requests Discord webhook cleared.',
                                );
                              } catch (err) {
                                setAuthError(
                                  err instanceof Error
                                    ? err.message
                                    : 'Failed to save craft Discord webhook.',
                                );
                              } finally {
                                setSavingCraftWebhook(false);
                              }
                            }}
                            className="rounded bg-[#5865f2] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#4752c4] disabled:opacity-50"
                          >
                            {savingCraftWebhook ? 'Saving...' : 'Save'}
                          </button>
                          {hasCraftDiscordWebhook && (
                            <>
                              <button
                                type="button"
                                disabled={testingCraftWebhook}
                                onClick={async () => {
                                  setAuthError(null);
                                  setStatusMessage(null);
                                  setTestingCraftWebhook(true);
                                  try {
                                    await rpcTestChannelDiscordWebhook(
                                      guildId,
                                      officerPasscode ?? '',
                                      'craft',
                                    );
                                    setStatusMessage('Test embed sent to Craft Requests channel!');
                                  } catch (err) {
                                    setAuthError(
                                      err instanceof Error
                                        ? err.message
                                        : 'Failed to test craft webhook.',
                                    );
                                  } finally {
                                    setTestingCraftWebhook(false);
                                  }
                                }}
                                className="inline-flex items-center gap-1 rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-[11px] font-medium text-[#f2f3f5] hover:bg-[#2c2e36] disabled:opacity-50"
                              >
                                <Send size={11} />
                                {testingCraftWebhook ? 'Sending...' : 'Test'}
                              </button>
                              <button
                                type="button"
                                disabled={savingCraftWebhook}
                                onClick={async () => {
                                  setAuthError(null);
                                  setStatusMessage(null);
                                  setSavingCraftWebhook(true);
                                  try {
                                    await rpcSetCraftDiscordWebhook(
                                      guildId,
                                      officerPasscode ?? '',
                                      '',
                                    );
                                    setCraftWebhookInput('');
                                    setCraftWebhookStatus({ guildId, configured: false });
                                    setStatusMessage('Craft Requests Discord webhook cleared.');
                                  } catch (err) {
                                    setAuthError(
                                      err instanceof Error
                                        ? err.message
                                        : 'Failed to clear craft Discord webhook.',
                                    );
                                  } finally {
                                    setSavingCraftWebhook(false);
                                  }
                                }}
                                className="rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-[11px] font-medium text-[#fda4af] hover:bg-[#2c2e36] disabled:opacity-50"
                              >
                                Clear
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Row 2b: Interactive Discord Bot Channel ID (Claim / Done / Reopen buttons) */}
                      <div className="space-y-2 border-t border-[#2d2f36]/60 bg-[#18191d] p-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-semibold text-[#f2f3f5]">
                              <span className="h-2 w-2 shrink-0 rounded-full bg-[#5865f2]" />
                              Craft Channel ID (Interactive Buttons)
                            </div>
                            <p className="mt-0.5 text-[10px] text-[#949ba4]">
                              Posts Claim / Mark Done / Reopen buttons via the RaidPlanner bot (Cancel stays web-only). Replaces the plain webhook above when set.
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <a
                              href={DISCORD_BOT_INVITE_URL}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded border border-[#5865f2]/45 bg-[#5865f2]/15 px-2 py-0.5 text-[10px] font-semibold text-[#c9cdfb] hover:bg-[#5865f2]/25 hover:text-white"
                            >
                              Invite Bot
                              <ExternalLink size={10} />
                            </a>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                                guildCraftDiscordChannelId
                                  ? 'bg-[#23a559]/15 text-[#6ee7a0]'
                                  : 'bg-[#25272d] text-[#949ba4]'
                              }`}
                            >
                              {guildCraftDiscordChannelId ? 'Active' : 'Optional'}
                            </span>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <input
                            type="text"
                            value={craftChannelInput}
                            onChange={(e) => setCraftChannelInput(e.target.value)}
                            placeholder="Right-click channel → Copy Channel ID"
                            className="min-w-[180px] flex-1 rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-[11px] font-mono text-[#f2f3f5] placeholder-[#7c828d] focus:border-[#5865f2] focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={savingCraftChannel}
                            onClick={async () => {
                              setSavingCraftChannel(true);
                              setAuthError(null);
                              setStatusMessage(null);
                              try {
                                await rpcSetCraftDiscordChannel(
                                  guildId,
                                  officerPasscode ?? '',
                                  craftChannelInput.trim(),
                                );
                                if (onGuildLogoUpdated) await onGuildLogoUpdated();
                                setStatusMessage(
                                  craftChannelInput.trim()
                                    ? 'Craft Channel ID saved — new requests will post interactive buttons.'
                                    : 'Craft Channel ID cleared (falling back to webhook).',
                                );
                              } catch (err) {
                                setAuthError(
                                  err instanceof Error
                                    ? err.message
                                    : 'Failed to save Craft Channel ID.',
                                );
                              } finally {
                                setSavingCraftChannel(false);
                              }
                            }}
                            className="rounded bg-[#5865f2] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#4752c4] disabled:opacity-50"
                          >
                            {savingCraftChannel ? 'Saving...' : 'Save'}
                          </button>
                        </div>
                      </div>

                      {/* Row 3: Planned Absences Webhook */}
                      <div className="space-y-2 p-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-semibold text-[#f2f3f5]">
                              <span className="h-2 w-2 shrink-0 rounded-full bg-sky-400" />
                              Planned Absences Webhook
                            </div>
                            <p className="mt-0.5 text-[10px] text-[#949ba4]">
                              Vacation &amp; absence notices (separate from your main raid webhook).
                            </p>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                              hasAbsenceDiscordWebhook
                                ? 'bg-[#23a559]/15 text-[#6ee7a0]'
                                : 'bg-[#25272d] text-[#949ba4]'
                            }`}
                          >
                            {hasAbsenceDiscordWebhook === null
                              ? 'Checking...'
                              : hasAbsenceDiscordWebhook
                                ? 'Configured'
                                : 'Not set'}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <input
                            type="password"
                            value={absenceWebhookInput}
                            onChange={(e) => setAbsenceWebhookInput(e.target.value)}
                            placeholder={
                              hasAbsenceDiscordWebhook
                                ? 'Paste new URL to replace...'
                                : 'https://discord.com/api/webhooks/...'
                            }
                            className="min-w-[180px] flex-1 rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-[11px] text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={savingAbsenceWebhook || !absenceWebhookInput.trim()}
                            onClick={async () => {
                              setAuthError(null);
                              setStatusMessage(null);
                              setSavingAbsenceWebhook(true);
                              try {
                                const saved = await rpcSetAbsenceDiscordWebhook(
                                  guildId,
                                  officerPasscode ?? '',
                                  absenceWebhookInput.trim(),
                                );
                                setAbsenceWebhookInput('');
                                setAbsenceWebhookStatus({ guildId, configured: saved });
                                setStatusMessage(
                                  saved
                                    ? 'Planned Absences Discord webhook saved privately.'
                                    : 'Planned Absences Discord webhook cleared.',
                                );
                              } catch (err) {
                                setAuthError(
                                  err instanceof Error
                                    ? err.message
                                    : 'Failed to save absence Discord webhook.',
                                );
                              } finally {
                                setSavingAbsenceWebhook(false);
                              }
                            }}
                            className="rounded bg-[#5865f2] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#4752c4] disabled:opacity-50"
                          >
                            {savingAbsenceWebhook ? 'Saving...' : 'Save'}
                          </button>
                          {hasAbsenceDiscordWebhook && (
                            <>
                              <button
                                type="button"
                                disabled={testingAbsenceWebhook}
                                onClick={async () => {
                                  setAuthError(null);
                                  setStatusMessage(null);
                                  setTestingAbsenceWebhook(true);
                                  try {
                                    await rpcTestChannelDiscordWebhook(
                                      guildId,
                                      officerPasscode ?? '',
                                      'absence',
                                    );
                                    setStatusMessage('Test embed sent to Planned Absences channel!');
                                  } catch (err) {
                                    setAuthError(
                                      err instanceof Error
                                        ? err.message
                                        : 'Failed to test absence webhook.',
                                    );
                                  } finally {
                                    setTestingAbsenceWebhook(false);
                                  }
                                }}
                                className="inline-flex items-center gap-1 rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-[11px] font-medium text-[#f2f3f5] hover:bg-[#2c2e36] disabled:opacity-50"
                              >
                                <Send size={11} />
                                {testingAbsenceWebhook ? 'Sending...' : 'Test'}
                              </button>
                              <button
                                type="button"
                                disabled={savingAbsenceWebhook}
                                onClick={async () => {
                                  setAuthError(null);
                                  setStatusMessage(null);
                                  setSavingAbsenceWebhook(true);
                                  try {
                                    await rpcSetAbsenceDiscordWebhook(
                                      guildId,
                                      officerPasscode ?? '',
                                      '',
                                    );
                                    setAbsenceWebhookInput('');
                                    setAbsenceWebhookStatus({ guildId, configured: false });
                                    setStatusMessage('Planned Absences Discord webhook cleared.');
                                  } catch (err) {
                                    setAuthError(
                                      err instanceof Error
                                        ? err.message
                                        : 'Failed to clear absence Discord webhook.',
                                    );
                                  } finally {
                                    setSavingAbsenceWebhook(false);
                                  }
                                }}
                                className="rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-[11px] font-medium text-[#fda4af] hover:bg-[#2c2e36] disabled:opacity-50"
                              >
                                Clear
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* RAID-HELPER SUB-TAB */}
                  {integrationsSubTab === 'raidhelper' && (
                  <>
                  {/* Raid-Helper Discord Bot & Auto-Draft Sync */}
                  <div className="space-y-3 rounded-lg border border-[#2d2f36] bg-[#141517] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-[#f2f3f5]">
                          Raid-Helper Events &amp; Auto-Drafts
                        </span>
                        {raidHelperLastSyncedAt && (
                          <div className="mt-0.5 text-[10px] text-[#949ba4]">
                            Last sync: {new Date(raidHelperLastSyncedAt).toLocaleString()}
                          </div>
                        )}
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          hasRaidHelperApiKey
                            ? 'bg-[#23a559]/15 text-[#6ee7a0]'
                            : 'bg-[#25272d] text-[#949ba4]'
                        }`}
                      >
                        {hasRaidHelperApiKey ? 'API Key Saved' : 'No API Key'}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-[11px] text-[#b5bac1]">
                        Server API Key (run <code className="text-[#dbdee1]">/apikey</code> in your
                        Discord server — admin only)
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <input
                          type="password"
                          value={raidHelperKeyInput}
                          onChange={(e) => setRaidHelperKeyInput(e.target.value)}
                          placeholder={
                            hasRaidHelperApiKey
                              ? 'Paste new key to replace, or leave blank to clear'
                              : 'Paste Raid-Helper API key'
                          }
                          className="min-w-[180px] flex-1 rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={savingRaidHelperKey}
                          onClick={async () => {
                            setAuthError(null);
                            setStatusMessage(null);
                            setSavingRaidHelperKey(true);
                            try {
                              const saved = await onSaveRaidHelperApiKey(
                                raidHelperKeyInput.trim(),
                              );
                              setRaidHelperKeyInput('');
                              setStatusMessage(
                                saved
                                  ? 'Raid-Helper API key saved privately.'
                                  : 'Raid-Helper API key cleared.',
                              );
                            } catch (err) {
                              setAuthError(
                                err instanceof Error
                                  ? err.message
                                  : 'Failed to save Raid-Helper API key.',
                              );
                            } finally {
                              setSavingRaidHelperKey(false);
                            }
                          }}
                          className="shrink-0 rounded bg-[#5865f2] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4752c4] disabled:opacity-50"
                        >
                          {savingRaidHelperKey
                            ? 'Saving...'
                            : raidHelperKeyInput.trim()
                              ? 'Save Key'
                              : hasRaidHelperApiKey
                                ? 'Clear Key'
                                : 'Save Key'}
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2.5 border-t border-[#2d2f36] pt-3">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-[11px] text-[#b5bac1]">
                            Discord Server ID
                          </label>
                          <input
                            type="text"
                            value={rhServerIdInput}
                            onChange={(e) => setRhServerIdInput(e.target.value)}
                            placeholder="Right-click server → Copy ID"
                            className="w-full rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] text-[#b5bac1]">
                            Signup Channel ID (optional)
                          </label>
                          <input
                            type="text"
                            value={rhChannelIdInput}
                            onChange={(e) => setRhChannelIdInput(e.target.value)}
                            placeholder="Filter to one channel"
                            className="w-full rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                          />
                        </div>
                      </div>

                      <label className="flex cursor-pointer items-center gap-2 text-xs text-[#dbdee1]">
                        <input
                          type="checkbox"
                          checked={rhAutoSyncInput}
                          onChange={(e) => setRhAutoSyncInput(e.target.checked)}
                          className="rounded border-[#2d2f36] bg-[#1e1f22]"
                        />
                        <span>
                          Automatically create drafts for upcoming events every 30 min
                        </span>
                      </label>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={savingRhSettings}
                          onClick={async () => {
                            setAuthError(null);
                            setStatusMessage(null);
                            setSavingRhSettings(true);
                            try {
                              await onSaveRaidHelperSettings({
                                serverId: rhServerIdInput.trim(),
                                channelId: rhChannelIdInput.trim(),
                                autoSyncEnabled: rhAutoSyncInput,
                              });
                              setStatusMessage('Raid-Helper auto-sync settings saved.');
                            } catch (err) {
                              setAuthError(
                                err instanceof Error
                                  ? err.message
                                  : 'Failed to save Raid-Helper settings.',
                              );
                            } finally {
                              setSavingRhSettings(false);
                            }
                          }}
                          className="rounded bg-[#23a559] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1e8e4c] disabled:opacity-50"
                        >
                          {savingRhSettings ? 'Saving...' : 'Save Auto-Sync Settings'}
                        </button>

                        <button
                          type="button"
                          disabled={syncingRhServer || !rhServerIdInput.trim()}
                          onClick={async () => {
                            setAuthError(null);
                            setStatusMessage(null);
                            setSyncingRhServer(true);
                            try {
                              const res = await onSyncRaidHelperServer();
                              setStatusMessage(
                                `Synced ${res.total_upcoming} upcoming events · ${res.created_drafts} new draft${res.created_drafts === 1 ? '' : 's'} created · ${res.updated_drafts} updated.`,
                              );
                            } catch (err) {
                              setAuthError(
                                err instanceof Error
                                  ? err.message
                                  : 'Failed to sync upcoming events.',
                              );
                            } finally {
                              setSyncingRhServer(false);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 rounded border border-[#5865f2]/50 bg-[#5865f2]/20 px-3 py-1.5 text-xs font-semibold text-[#c9cdfb] hover:bg-[#5865f2]/30 disabled:opacity-50"
                        >
                          <RefreshCw size={12} className={syncingRhServer ? 'animate-spin' : ''} />
                          {syncingRhServer ? 'Syncing...' : 'Sync Upcoming Events Now'}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* WarcraftLogs v2 API Integration */}
                  </>
                  )}
                  {integrationsSubTab === 'wcl' && (
                  <div className="space-y-3 rounded-lg border border-[#2d2f36] bg-[#141517] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-[#f2f3f5]">
                          WarcraftLogs API (Reports, Parses, Consumables)
                        </span>
                        {wclLastSyncedAt && (
                          <div className="mt-0.5 text-[10px] text-[#949ba4]">
                            Last sync: {new Date(wclLastSyncedAt).toLocaleString()}
                          </div>
                        )}
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          hasWclCredentials
                            ? 'bg-[#23a559]/15 text-[#6ee7a0]'
                            : 'bg-[#25272d] text-[#949ba4]'
                        }`}
                      >
                        {hasWclCredentials ? 'Credentials Saved' : 'Not set'}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <p className="text-[11px] text-[#949ba4]">
                        Create a v2 API client at{' '}
                        <code className="text-[#dbdee1]">warcraftlogs.com/api/clients</code>.
                        Stored privately on the server.
                      </p>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <input
                          type="text"
                          value={wclClientIdInput}
                          onChange={(e) => setWclClientIdInput(e.target.value)}
                          placeholder={
                            hasWclCredentials ? 'New Client ID (blank to clear)' : 'WCL Client ID'
                          }
                          className="rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                        />
                        <input
                          type="password"
                          value={wclClientSecretInput}
                          onChange={(e) => setWclClientSecretInput(e.target.value)}
                          placeholder={
                            hasWclCredentials
                              ? 'New Client Secret (blank to clear)'
                              : 'WCL Client Secret'
                          }
                          className="rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={savingWclCreds}
                        onClick={async () => {
                          setAuthError(null);
                          setStatusMessage(null);
                          setSavingWclCreds(true);
                          try {
                            const saved = await onSaveWclCredentials(
                              wclClientIdInput.trim(),
                              wclClientSecretInput.trim(),
                            );
                            setWclClientIdInput('');
                            setWclClientSecretInput('');
                            setStatusMessage(
                              saved
                                ? 'WarcraftLogs API credentials saved privately.'
                                : 'WarcraftLogs API credentials cleared.',
                            );
                          } catch (err) {
                            setAuthError(
                              err instanceof Error
                                ? err.message
                                : 'Failed to save WCL credentials.',
                            );
                          } finally {
                            setSavingWclCreds(false);
                          }
                        }}
                        className="rounded bg-[#5865f2] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4752c4] disabled:opacity-50"
                      >
                        {savingWclCreds
                          ? 'Saving...'
                          : wclClientIdInput.trim() || wclClientSecretInput.trim()
                            ? 'Save WCL Credentials'
                            : hasWclCredentials
                              ? 'Clear Credentials'
                              : 'Save WCL Credentials'}
                      </button>
                    </div>

                    <div className="space-y-2.5 border-t border-[#2d2f36] pt-3">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-[11px] text-[#b5bac1]">
                            WCL Guild Name
                          </label>
                          <input
                            type="text"
                            value={wclGuildInput}
                            onChange={(e) => setWclGuildInput(e.target.value)}
                            placeholder="e.g. Smilers"
                            className="w-full rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] text-[#b5bac1]">
                            WCL Server Slug
                          </label>
                          <input
                            type="text"
                            value={wclServerInput}
                            onChange={(e) => setWclServerInput(e.target.value)}
                            placeholder="e.g. forever or server-slug"
                            className="w-full rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] text-[#b5bac1]">Region</label>
                          <select
                            value={wclRegionInput}
                            onChange={(e) => setWclRegionInput(e.target.value)}
                            style={{ colorScheme: 'dark' }}
                            className="w-full rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                          >
                            <option value="us">US</option>
                            <option value="eu">EU</option>
                            <option value="kr">KR</option>
                            <option value="tw">TW</option>
                          </select>
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] text-[#b5bac1]">
                            WCL API Host
                          </label>
                          <select
                            value={wclHostInput}
                            onChange={(e) => setWclHostInput(e.target.value)}
                            style={{ colorScheme: 'dark' }}
                            className="w-full rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                          >
                            <option value="forever.warcraftlogs.com">forever.warcraftlogs.com</option>
                            <option value="classic.warcraftlogs.com">classic.warcraftlogs.com</option>
                            <option value="fresh.warcraftlogs.com">fresh.warcraftlogs.com</option>
                            <option value="www.warcraftlogs.com">www.warcraftlogs.com</option>
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="mb-1 flex items-center justify-between text-[11px] text-[#b5bac1]">
                          <span>Reports per Sync</span>
                          <span className="text-[10px] text-[#7c828d]">Default 5 · Max 25</span>
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={25}
                          value={wclReportLimitInput}
                          onChange={(e) =>
                            setWclReportLimitInput(
                              Math.min(25, Math.max(1, Number(e.target.value) || 5)),
                            )
                          }
                          className="w-28 rounded border border-[#2d2f36] bg-[#1e1f22] px-2.5 py-1.5 text-xs tabular-nums text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                        />
                        <p className="mt-0.5 text-[10px] text-[#7c828d]">
                          Keep at 5 to conserve free WCL API points; raise if you have a higher tier.
                        </p>
                      </div>

                      <div className="space-y-1.5 pt-1">
                        <label className="flex cursor-pointer items-center gap-2 text-xs text-[#dbdee1]">
                          <input
                            type="checkbox"
                            checked={wclParsesPublicInput}
                            onChange={(e) => setWclParsesPublicInput(e.target.checked)}
                            className="rounded border-[#2d2f36] bg-[#1e1f22]"
                          />
                          <span>Show Parse Rankings / DPS Leaderboard to raiders</span>
                        </label>
                        <label className="flex cursor-pointer items-center gap-2 text-xs text-[#dbdee1]">
                          <input
                            type="checkbox"
                            checked={wclConsumablesPublicInput}
                            onChange={(e) => setWclConsumablesPublicInput(e.target.checked)}
                            className="rounded border-[#2d2f36] bg-[#1e1f22]"
                          />
                          <span>Show Consumable / Buff Checks to raiders</span>
                        </label>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={savingWclSettings}
                          onClick={async () => {
                            setAuthError(null);
                            setStatusMessage(null);
                            setSavingWclSettings(true);
                            try {
                              await onSaveWclSettings({
                                guildName: wclGuildInput.trim(),
                                serverSlug: wclServerInput.trim(),
                                serverRegion: wclRegionInput,
                                endpointHost: wclHostInput,
                                showParsesPublic: wclParsesPublicInput,
                                showConsumablesPublic: wclConsumablesPublicInput,
                                reportLimit: wclReportLimitInput,
                              });
                              setStatusMessage('WarcraftLogs settings saved.');
                            } catch (err) {
                              setAuthError(
                                err instanceof Error
                                  ? err.message
                                  : 'Failed to save WCL settings.',
                              );
                            } finally {
                              setSavingWclSettings(false);
                            }
                          }}
                          className="rounded bg-[#23a559] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1e8e4c] disabled:opacity-50"
                        >
                          {savingWclSettings ? 'Saving...' : 'Save WCL Settings'}
                        </button>

                        <button
                          type="button"
                          disabled={syncingWcl || !hasWclCredentials}
                          onClick={async () => {
                            setAuthError(null);
                            setStatusMessage(null);
                            setSyncingWcl(true);
                            try {
                              const res = await onSyncWclLatest();
                              setStatusMessage(
                                `Synced ${res.synced_reports} WarcraftLogs report${res.synced_reports === 1 ? '' : 's'}.`,
                              );
                            } catch (err) {
                              setAuthError(
                                err instanceof Error ? err.message : 'Failed to sync WCL reports.',
                              );
                            } finally {
                              setSyncingWcl(false);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 rounded border border-[#5865f2]/50 bg-[#5865f2]/20 px-3 py-1.5 text-xs font-semibold text-[#c9cdfb] hover:bg-[#5865f2]/30 disabled:opacity-50"
                        >
                          <RefreshCw size={12} className={syncingWcl ? 'animate-spin' : ''} />
                          {syncingWcl ? 'Syncing...' : 'Sync Latest Reports'}
                        </button>
                      </div>
                    </div>
                  </div>
                  )}

                  {/* Desktop Companion App Sync Token (Per Verified Battle.net Officer) */}
                  {integrationsSubTab === 'gargul' && (
                  <div className="space-y-3">
                  {/* Companion Downloads */}
                  <div className="space-y-2.5 rounded-lg border border-[#2d2f36] bg-[#141517] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Download size={14} className="text-[#23a559]" />
                        <span className="font-semibold text-[#f2f3f5]">
                          Companion Downloads
                        </span>
                      </div>
                      <a
                        href={COMPANION_RELEASES_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#949ba4] hover:text-[#dbdee1]"
                      >
                        Releases
                        <ExternalLink size={11} />
                      </a>
                    </div>

                    <a
                      href={DESKTOP_APP_DOWNLOAD_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-2 rounded-md border border-[#5865f2]/45 bg-[#5865f2]/15 px-3.5 py-2.5 text-left transition-colors hover:bg-[#5865f2]/25"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-[#f2f3f5]">
                          Download Desktop App (Windows)
                        </div>
                        <div className="truncate text-[10px] text-[#c9cdfb]">
                          RaidPlanner Gargul Sync (.exe) · Auto-updates app &amp; WoW addon
                        </div>
                      </div>
                      <Download size={15} className="shrink-0 text-[#c9cdfb]" />
                    </a>

                    <p className="text-[11px] text-[#949ba4]">
                      The desktop app automatically installs and updates the{' '}
                      <code className="text-[#dbdee1]">RaidPlannerSync</code> addon. Paste your
                      personal sync token below into the app.{' '}
                      <a
                        href={ADDON_DOWNLOAD_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-[#8ea1e1] underline-offset-2 hover:underline"
                      >
                        Manual addon zip
                      </a>
                    </p>
                  </div>

                  <div className="space-y-2.5 rounded-lg border border-[#2d2f36] bg-[#141517] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-[#f2f3f5]">
                          Desktop App Sync Token (Gargul)
                        </span>
                        {bnetStatus?.linked && bnetStatus.battletag && (
                          <div className="mt-0.5 text-[11px] text-[#949ba4]">
                            Personal token tied to{' '}
                            <strong className="text-[#dbdee1]">{bnetStatus.battletag}</strong>
                          </div>
                        )}
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          !bnetStatus?.linked || !bnetStatus.is_officer
                            ? 'bg-[#25272d] text-[#949ba4]'
                            : hasSyncToken
                              ? 'bg-[#23a559]/15 text-[#6ee7a0]'
                              : 'bg-[#25272d] text-[#949ba4]'
                        }`}
                      >
                        {!bnetStatus?.linked
                          ? 'Sign in required'
                          : !bnetStatus.is_officer
                            ? 'Officers only'
                            : hasSyncToken
                              ? `Active${
                                  syncTokenCreatedAt
                                    ? ` · ${new Date(syncTokenCreatedAt).toLocaleDateString()}`
                                    : ''
                                }`
                              : 'Not generated'}
                      </span>
                    </div>

                    <p className="text-[11px] text-[#949ba4]">
                      Each verified Battle.net officer generates their own personal token for the
                      Windows Gargul Sync app (stored SHA-256 hashed). Rotating or revoking your
                      token never affects other officers, and access is revoked automatically if
                      your rank drops below Officer.
                    </p>

                    {!bnetStatus?.linked ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#2d2f36] bg-[#1e1f22] p-2.5 text-[11px] text-[#b5bac1]">
                        <span>
                          Sign in with a verified Battle.net officer account to generate your own
                          sync token.
                        </span>
                        <button
                          type="button"
                          disabled={bnetBusy}
                          onClick={() => void onBnetSignIn()}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded bg-[#0074e0] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#0062bd] disabled:opacity-50"
                        >
                          <ShieldCheck size={12} />
                          {bnetBusy ? 'Connecting...' : 'Sign in with Battle.net'}
                        </button>
                      </div>
                    ) : !bnetStatus.is_officer ? (
                      <div className="rounded border border-[#2d2f36] bg-[#1e1f22] p-2.5 text-[11px] text-[#fda4af]">
                        Only verified Battle.net officers can generate or manage a Desktop Sync
                        Token.
                      </div>
                    ) : (
                      <>
                        {hasSyncToken && syncTokenLastUsedAt && (
                          <div className="text-[11px] text-[#949ba4]">
                            Last used:{' '}
                            <span className="text-[#dbdee1]">
                              {new Date(syncTokenLastUsedAt).toLocaleString()}
                            </span>
                          </div>
                        )}
                        {generatedSyncToken && (
                          <div className="flex items-center gap-2 rounded border border-[#23a559]/45 bg-[#23a559]/10 p-2">
                            <code className="min-w-0 flex-1 truncate text-[11px] text-[#6ee7a0]">
                              {generatedSyncToken}
                            </code>
                            <button
                              type="button"
                              onClick={async () => {
                                await navigator.clipboard.writeText(generatedSyncToken);
                                setCopiedSyncToken(true);
                                setTimeout(() => setCopiedSyncToken(false), 2000);
                              }}
                              className="inline-flex shrink-0 items-center gap-1 rounded bg-[#23a559] px-2 py-1 text-[10px] font-semibold text-white hover:bg-[#1e8e4c]"
                            >
                              {copiedSyncToken ? <Check size={11} /> : <Copy size={11} />}
                              {copiedSyncToken ? 'Copied!' : 'Copy'}
                            </button>
                          </div>
                        )}
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={syncTokenBusy}
                            onClick={async () => {
                              setAuthError(null);
                              setStatusMessage(null);
                              setSyncTokenBusy(true);
                              try {
                                const tok = await onGenerateSyncToken();
                                setGeneratedSyncToken(tok);
                                setStatusMessage(
                                  'Your personal Desktop Sync Token was generated — copy it now (shown only once).',
                                );
                              } catch (err) {
                                setAuthError(
                                  err instanceof Error
                                    ? err.message
                                    : 'Failed to generate sync token.',
                                );
                              } finally {
                                setSyncTokenBusy(false);
                              }
                            }}
                            className="rounded border border-[#5865f2]/50 bg-[#5865f2]/20 px-3 py-1.5 text-xs font-semibold text-[#c9cdfb] hover:bg-[#5865f2]/30 disabled:opacity-50"
                          >
                            {hasSyncToken ? 'Rotate My Token' : 'Generate My Sync Token'}
                          </button>
                          {hasSyncToken && (
                            <button
                              type="button"
                              disabled={syncTokenBusy}
                              onClick={async () => {
                                if (!window.confirm('Revoke your personal Desktop Sync Token?')) {
                                  return;
                                }
                                setAuthError(null);
                                setStatusMessage(null);
                                setSyncTokenBusy(true);
                                try {
                                  await onRevokeSyncToken();
                                  setGeneratedSyncToken(null);
                                  setStatusMessage('Your personal Desktop Sync Token was revoked.');
                                } catch (err) {
                                  setAuthError(
                                    err instanceof Error
                                      ? err.message
                                      : 'Failed to revoke sync token.',
                                  );
                                } finally {
                                  setSyncTokenBusy(false);
                                }
                              }}
                              className="rounded border border-[#f23f42]/45 bg-[#f23f42]/10 px-3 py-1.5 text-xs font-medium text-[#fda4af] hover:bg-[#f23f42]/20 disabled:opacity-50"
                            >
                              Revoke My Token
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                  </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
