import {
  Check,
  CheckCircle2,
  Cloud,
  CloudOff,
  Copy,
  Edit3,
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
import { useState } from 'react';
import { getGuildShareUrl, type OnlinePresence } from '../lib/supabaseSync';
import type { AuthMode, BnetGuildStatus, BnetRosterSyncResult } from '../types';

interface OfficerLockModalProps {
  isOpen: boolean;
  isConfigured: boolean;
  isUnlocked: boolean;
  guildId: string;
  guildName: string;
  guildServerName: string;
  hideDraftPublic: boolean;
  enableSoftres: boolean;
  officerName: string;
  presence: OnlinePresence;
  syncStatus: 'local' | 'connecting' | 'synced' | 'saving' | 'error';
  lastUpdatedBy: string | null;
  lastUpdatedAt: string | null;
  syncError: string | null;
  localRaiderCount: number;
  hasDiscordWebhook: boolean;
  hasSyncToken: boolean;
  syncTokenCreatedAt: string | null;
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
}

export function OfficerLockModal({
  isOpen,
  isConfigured,
  isUnlocked,
  guildId,
  guildName,
  guildServerName,
  hideDraftPublic,
  enableSoftres,
  officerName,
  presence,
  syncStatus,
  lastUpdatedBy,
  lastUpdatedAt,
  syncError,
  localRaiderCount,
  hasDiscordWebhook,
  hasSyncToken,
  syncTokenCreatedAt,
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
}: OfficerLockModalProps) {
  const [nameInput, setNameInput] = useState(officerName || '');
  const [passcodeInput, setPasscodeInput] = useState('');
  const [remember, setRemember] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Change passcode state
  const [showChangePass, setShowChangePass] = useState(false);
  const [currentPass, setCurrentPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [passMessage, setPassMessage] = useState<string | null>(null);
  const [pushing, setPushing] = useState(false);

  // Discord webhook state
  const [showWebhookForm, setShowWebhookForm] = useState(false);
  const [webhookInput, setWebhookInput] = useState('');
  const [savingWebhook, setSavingWebhook] = useState(false);
  const [testingWebhook, setTestingWebhook] = useState(false);

  // Guild profile / share link state
  const [copiedGuildUrl, setCopiedGuildUrl] = useState(false);
  const [showGuildProfileForm, setShowGuildProfileForm] = useState(false);
  const [guildNameInput, setGuildNameInput] = useState(guildName);
  const [guildServerInput, setGuildServerInput] = useState(guildServerName);
  const [guildHideDraftInput, setGuildHideDraftInput] = useState(hideDraftPublic);
  const [guildEnableSoftresInput, setGuildEnableSoftresInput] = useState(enableSoftres);
  const [savingGuildProfile, setSavingGuildProfile] = useState(false);

  // Battle.net roster sync & Phase 3 auth/rank settings state
  const [showBnetSyncForm, setShowBnetSyncForm] = useState(false);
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
  const [bnetSyncMessage, setBnetSyncMessage] = useState<string | null>(null);
  const [generatedSyncToken, setGeneratedSyncToken] = useState<string | null>(null);
  const [copiedSyncToken, setCopiedSyncToken] = useState(false);
  const [syncTokenBusy, setSyncTokenBusy] = useState(false);

  if (!isOpen) return null;

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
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
    setPassMessage(null);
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
      setPassMessage('Officer passcode updated.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not update passcode.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePushLocal = async () => {
    setAuthError(null);
    setPushing(true);
    try {
      await onPushLocalToCloud();
      setPassMessage('Local roster & raid splits pushed to Supabase.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed to push local plan.');
    } finally {
      setPushing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-lg border border-[#3f4147] bg-[#2b2d31] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#3f4147] pb-3">
          <div className="flex items-center gap-2">
            {isConfigured ? (
              isUnlocked ? (
                <ShieldCheck size={18} className="text-[#23a559]" />
              ) : (
                <Lock size={18} className="text-[#5865f2]" />
              )
            ) : (
              <CloudOff size={18} className="text-[#949ba4]" />
            )}
            <h3 className="text-sm font-bold text-[#f2f3f5]">
              {isConfigured
                ? 'Guild Cloud Sync & Officer Lock'
                : 'Cloud Sync Not Configured (Local Mode)'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#949ba4] hover:bg-[#313338] hover:text-[#f2f3f5]"
          >
            <X size={16} />
          </button>
        </div>

        {!isConfigured ? (
          <div className="mt-4 space-y-3 text-xs text-[#dbdee1]">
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
                <code className="rounded bg-[#1e1f22] px-1.5 py-0.5 text-[#f2f3f5]">
                  supabase/schema.sql
                </code>{' '}
                (remember to replace <code className="text-[#fda4af]">'ChangeMe123!'</code> with
                your guild&apos;s officer passcode).
              </li>
              <li>
                Add these environment variables in <strong>Cloudflare Workers → Settings → Variables</strong> (and{' '}
                <code className="text-[#f2f3f5]">.env.local</code> for local dev):
                <pre className="mt-1.5 rounded border border-[#3f4147] bg-[#1e1f22] p-2.5 font-mono text-[11px] text-[#c9cdfb]">
                  {`VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co\nVITE_SUPABASE_ANON_KEY=your_anon_key`}
                </pre>
              </li>
              <li>Redeploy your Cloudflare site.</li>
            </ol>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {/* Live Status Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#3f4147] bg-[#1e1f22] p-3 text-xs">
              <div className="flex items-center gap-2">
                <Cloud
                  size={15}
                  className={
                    syncStatus === 'error'
                      ? 'text-[#f23f42]'
                      : syncStatus === 'saving'
                        ? 'text-amber-400'
                        : 'text-[#23a559]'
                  }
                />
                <span className="font-semibold text-[#f2f3f5]">
                  {syncStatus === 'connecting'
                    ? 'Connecting...'
                    : syncStatus === 'saving'
                      ? 'Saving change...'
                      : syncStatus === 'error'
                        ? 'Sync error'
                        : 'Live Realtime Connected'}
                </span>
              </div>

              <div className="flex items-center gap-2 text-[#949ba4]">
                <Users size={13} className="text-[#5865f2]" />
                <span>
                  <strong className="text-[#f2f3f5]">{presence.total}</strong> online (
                  <strong className="text-[#23a559]">{presence.officers}</strong> officer
                  {presence.officers === 1 ? '' : 's'})
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 rounded border border-[#3f4147] bg-[#1e1f22] px-3 py-2 text-xs">
              <div className="min-w-0">
                <span className="font-semibold text-[#f2f3f5]">{guildName}</span>
                <span className="ml-2 font-mono text-[11px] text-[#949ba4]">
                  /{guildId}
                </span>
              </div>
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
                className="inline-flex shrink-0 items-center gap-1 rounded border border-[#3f4147] bg-[#313338] px-2.5 py-1 text-[11px] font-medium text-[#dbdee1] hover:bg-[#383a40] hover:text-white"
                title="Copy shareable guild link for your raiders & officers"
              >
                {copiedGuildUrl ? <Check size={12} className="text-[#6ee7a0]" /> : <Copy size={12} />}
                {copiedGuildUrl ? 'Copied Link!' : 'Copy Guild Link'}
              </button>
            </div>

            {lastUpdatedBy && (
              <p className="text-[11px] text-[#949ba4]">
                Last saved by <strong className="text-[#f2f3f5]">{lastUpdatedBy}</strong>
                {lastUpdatedAt
                  ? ` at ${new Date(lastUpdatedAt).toLocaleTimeString()}`
                  : ''}
              </p>
            )}

            {(syncError || authError) && (
              <div className="rounded border border-[#f23f42]/45 bg-[#f23f42]/10 p-2.5 text-xs text-[#fda4af]">
                {authError ?? syncError}
              </div>
            )}

            {passMessage && (
              <div className="flex items-center gap-1.5 rounded border border-[#23a559]/45 bg-[#23a559]/10 p-2.5 text-xs text-[#6ee7a0]">
                <CheckCircle2 size={14} />
                {passMessage}
              </div>
            )}

            {/* Optional Battle.net Account Verification (Phase 2 Beta — does not replace passcode yet) */}
            <div className="rounded border border-[#3f4147] bg-[#1e1f22] p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <ShieldCheck
                    size={14}
                    className={bnetStatus?.linked ? 'text-[#23a559]' : 'text-[#5865f2]'}
                  />
                  <span className="font-semibold text-[#f2f3f5]">
                    Battle.net Account
                  </span>
                  <span className="rounded bg-[#313338] px-1.5 py-0.5 text-[10px] font-medium text-[#949ba4]">
                    Optional Beta
                  </span>
                </div>

                {bnetStatus?.linked ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={bnetBusy}
                      onClick={() => void onBnetReverify()}
                      className="inline-flex items-center gap-1 rounded border border-[#3f4147] bg-[#313338] px-2 py-1 text-[11px] font-medium text-[#dbdee1] hover:bg-[#383a40] disabled:opacity-50"
                    >
                      <RefreshCw size={11} className={bnetBusy ? 'animate-spin' : ''} />
                      Re-verify
                    </button>
                    <button
                      type="button"
                      disabled={bnetBusy}
                      onClick={() => void onBnetSignOut()}
                      className="inline-flex items-center gap-1 rounded border border-[#3f4147] bg-[#313338] px-2 py-1 text-[11px] font-medium text-[#fda4af] hover:bg-[#383a40] disabled:opacity-50"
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
                    className="inline-flex items-center gap-1.5 rounded bg-[#0074e0] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#0062bd] disabled:opacity-50"
                  >
                    <ShieldCheck size={12} />
                    {bnetBusy ? 'Connecting...' : 'Sign in with Battle.net'}
                  </button>
                )}
              </div>

              {bnetError && (
                <p className="mt-2 text-[11px] text-[#fda4af]">{bnetError}</p>
              )}

              {bnetStatus?.linked ? (
                <div className="mt-2 space-y-1.5 text-[11px] text-[#b5bac1]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span>
                      Linked as <strong className="text-[#f2f3f5]">{bnetStatus.battletag}</strong>
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        bnetStatus.is_officer
                          ? 'bg-[#23a559]/20 text-[#6ee7a0]'
                          : 'bg-[#313338] text-[#949ba4]'
                      }`}
                    >
                      {bnetStatus.is_officer ? 'Verified Officer' : 'Verified Member'}
                    </span>
                  </div>
                  {bnetStatus.matching_characters.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {bnetStatus.matching_characters.map((ch) => (
                        <span
                          key={ch.bnet_character_id}
                          className="rounded border border-[#3f4147] bg-[#2b2d31] px-2 py-0.5 text-[10px] text-[#dbdee1]"
                        >
                          {ch.display_name} (Lv {ch.level} ·{' '}
                          {bnetRankLabels?.[String(ch.guild_rank)] ?? `Rank ${ch.guild_rank}`})
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-[#949ba4]">
                      No matching guild characters found in the latest Blizzard roster snapshot yet.
                    </p>
                  )}
                </div>
              ) : (
                <p className="mt-1.5 text-[11px] text-[#949ba4]">
                  Link Battle.net to verify your characters and rank. Officer passcode editing
                  continues working normally.
                </p>
              )}
            </div>

            {!isUnlocked ? (
              <div className="space-y-3">
                {isBnetOfficerEligible && bnetEditPaused && (
                  <button
                    type="button"
                    onClick={onBnetResumeEditing}
                    className="flex w-full items-center justify-center gap-1.5 rounded bg-[#23a559] py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1e8e4c]"
                  >
                    <ShieldCheck size={14} />
                    Resume Officer Editing ({bnetStatus?.matching_characters?.[0]?.display_name ?? 'Verified Officer'})
                  </button>
                )}

                {authMode === 'bnet' ? (
                  <div className="rounded border border-[#0074e0]/40 bg-[#0074e0]/10 p-3 text-xs text-[#dbdee1]">
                    Passcode editing is <strong>disabled</strong> for this guild. Sign in with
                    Battle.net above using a verified officer character to unlock editing.
                  </div>
                ) : (
                  <form onSubmit={handleUnlockSubmit} className="space-y-3">
                    <div className="rounded border border-[#5865f2]/40 bg-[#5865f2]/10 p-3 text-xs text-[#dbdee1]">
                      {authMode === 'hybrid' ? (
                        <>
                          You are in <strong>Read-Only Mode</strong>. Sign in with Battle.net as a
                          verified officer above, or enter the officer passcode below.
                        </>
                      ) : (
                        <>
                          You are in <strong>Read-Only Mode</strong>. Enter your officer name and
                          guild passcode to edit the roster and drag raid slots.
                        </>
                      )}
                    </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[#b5bac1]">
                    Officer Name (shown to other officers)
                  </label>
                  <input
                    type="text"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    placeholder="e.g. Thorgar"
                    className="w-full rounded border border-[#3f4147] bg-[#1e1f22] px-3 py-2 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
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
                    className="w-full rounded border border-[#3f4147] bg-[#1e1f22] px-3 py-2 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                  />
                </div>

                <label className="flex items-center gap-2 text-xs text-[#b5bac1]">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                    className="rounded border-[#3f4147] bg-[#1e1f22]"
                  />
                  Remember on this browser
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="flex w-full items-center justify-center gap-1.5 rounded bg-[#5865f2] py-2 text-xs font-semibold text-white transition-colors hover:bg-[#4752c4] disabled:opacity-50"
                >
                  <Unlock size={14} />
                  {submitting ? 'Verifying...' : 'Unlock Officer Editing'}
                </button>
              </form>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between rounded border border-[#23a559]/45 bg-[#23a559]/10 p-3">
                  <div className="text-xs">
                    <div className="flex items-center gap-2 font-bold text-[#6ee7a0]">
                      <span>Officer Editing Unlocked</span>
                      <span className="rounded bg-[#1e1f22] px-1.5 py-0.5 text-[10px] font-medium text-[#949ba4]">
                        {authMode === 'bnet'
                          ? 'Battle.net Only'
                          : authMode === 'hybrid'
                            ? 'Hybrid Mode'
                            : 'Passcode Mode'}
                      </span>
                    </div>
                    <div className="text-[#b5bac1]">
                      Signed in as <strong className="text-[#f2f3f5]">{officerName}</strong>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onLock}
                    className="inline-flex items-center gap-1.5 rounded border border-[#3f4147] bg-[#313338] px-3 py-1.5 text-xs font-semibold text-[#f2f3f5] hover:bg-[#383a40]"
                  >
                    <Lock size={12} />
                    Lock (Read-Only)
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {authMode !== 'bnet' && (
                    <button
                      type="button"
                      onClick={() => setShowChangePass((v) => !v)}
                      className="inline-flex items-center gap-1.5 rounded border border-[#3f4147] bg-[#313338] px-3 py-1.5 text-xs font-medium text-[#f2f3f5] hover:bg-[#383a40]"
                    >
                      <KeyRound size={13} />
                      Change Passcode
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowWebhookForm((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded border border-[#3f4147] bg-[#313338] px-3 py-1.5 text-xs font-medium text-[#f2f3f5] hover:bg-[#383a40]"
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        hasDiscordWebhook ? 'bg-[#23a559]' : 'bg-[#7c828d]'
                      }`}
                    />
                    <Webhook size={13} className="text-[#5865f2]" />
                    Discord Webhook
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setGuildNameInput(guildName);
                      setGuildServerInput(guildServerName);
                      setGuildHideDraftInput(hideDraftPublic);
                      setGuildEnableSoftresInput(enableSoftres);
                      setShowGuildProfileForm((v) => !v);
                    }}
                    className="inline-flex items-center gap-1.5 rounded border border-[#3f4147] bg-[#313338] px-3 py-1.5 text-xs font-medium text-[#f2f3f5] hover:bg-[#383a40]"
                  >
                    <Edit3 size={13} />
                    Guild Settings
                  </button>

                  {bnetGuildSlug && (
                    <button
                      type="button"
                      onClick={() => {
                        setAuthModeInput(authMode);
                        setOfficerRanksInput(
                          bnetOfficerRanks && bnetOfficerRanks.length > 0
                            ? bnetOfficerRanks
                            : [0, 1],
                        );
                        setRankLabelsInput({ ...(bnetRankLabels ?? {}) });
                        setSyncRanksInput(
                          bnetImportRanks && bnetImportRanks.length > 0
                            ? bnetImportRanks
                            : [0, 1, 3],
                        );
                        setSyncMinLevelInput(bnetMinLevel ?? 60);
                        setBnetSyncMessage(null);
                        setShowBnetSyncForm((v) => !v);
                      }}
                      className="inline-flex items-center gap-1.5 rounded border border-[#0074e0]/50 bg-[#0074e0]/15 px-3 py-1.5 text-xs font-medium text-[#8ecaff] hover:bg-[#0074e0]/25"
                    >
                      <RefreshCw size={13} />
                      Battle.net &amp; Ranks
                    </button>
                  )}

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
                </div>

                {showWebhookForm && (
                  <div className="space-y-2 rounded border border-[#3f4147] bg-[#1e1f22] p-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#f2f3f5]">
                        Discord Channel Webhook
                      </span>
                      <span
                        className={`text-[11px] font-medium ${
                          hasDiscordWebhook ? 'text-[#23a559]' : 'text-[#949ba4]'
                        }`}
                      >
                        {hasDiscordWebhook ? 'Saved privately on server' : 'Not configured'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#949ba4]">
                      In Discord: Channel Settings → Integrations → Webhooks → Copy URL.
                      Stored in <code className="text-[#dbdee1]">guild_secrets</code> (hidden from raiders).
                    </p>
                    <input
                      type="password"
                      value={webhookInput}
                      onChange={(e) => setWebhookInput(e.target.value)}
                      placeholder={
                        hasDiscordWebhook
                          ? 'Paste new URL to replace, or leave blank to clear'
                          : 'https://discord.com/api/webhooks/...'
                      }
                      className="w-full rounded border border-[#3f4147] bg-[#2b2d31] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={savingWebhook}
                        onClick={async () => {
                          setAuthError(null);
                          setPassMessage(null);
                          setSavingWebhook(true);
                          try {
                            const saved = await onSaveDiscordWebhook(webhookInput.trim());
                            setWebhookInput('');
                            setPassMessage(
                              saved
                                ? 'Discord webhook saved privately.'
                                : 'Discord webhook cleared.',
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
                        className="rounded bg-[#5865f2] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4752c4] disabled:opacity-50"
                      >
                        {savingWebhook
                          ? 'Saving...'
                          : webhookInput.trim()
                            ? 'Save Webhook'
                            : hasDiscordWebhook
                              ? 'Clear Webhook'
                              : 'Save Webhook'}
                      </button>

                      {hasDiscordWebhook && (
                        <button
                          type="button"
                          disabled={testingWebhook}
                          onClick={async () => {
                            setAuthError(null);
                            setPassMessage(null);
                            setTestingWebhook(true);
                            try {
                              await onTestDiscordWebhook();
                              setPassMessage('Test ping sent to your Discord channel!');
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
                          className="inline-flex items-center gap-1 rounded border border-[#3f4147] bg-[#313338] px-3 py-1.5 text-xs font-medium text-[#f2f3f5] hover:bg-[#383a40] disabled:opacity-50"
                        >
                          <Send size={12} />
                          {testingWebhook ? 'Sending...' : 'Send Test Embed'}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {showGuildProfileForm && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setAuthError(null);
                      setPassMessage(null);
                      setSavingGuildProfile(true);
                      try {
                        await onUpdateGuildProfile(
                          guildNameInput.trim() || guildName,
                          guildServerInput.trim() || guildServerName,
                          {
                            hideDraftPublic: guildHideDraftInput,
                            enableSoftres: guildEnableSoftresInput,
                          },
                        );
                        setShowGuildProfileForm(false);
                        setPassMessage('Guild settings updated.');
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
                    className="space-y-2.5 rounded border border-[#3f4147] bg-[#1e1f22] p-3 text-xs"
                  >
                    <div className="font-semibold text-[#f2f3f5]">
                      Guild Display &amp; Visibility Settings
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        type="text"
                        value={guildNameInput}
                        onChange={(e) => setGuildNameInput(e.target.value)}
                        placeholder="Guild name (e.g. <Smilers>)"
                        className="rounded border border-[#3f4147] bg-[#2b2d31] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                      />
                      <input
                        type="text"
                        value={guildServerInput}
                        onChange={(e) => setGuildServerInput(e.target.value)}
                        placeholder="Server (e.g. WoW: Forever)"
                        className="rounded border border-[#3f4147] bg-[#2b2d31] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1.5 pt-1">
                      <label className="flex cursor-pointer items-center gap-2 text-xs text-[#dbdee1]">
                        <input
                          type="checkbox"
                          checked={guildHideDraftInput}
                          onChange={(e) => setGuildHideDraftInput(e.target.checked)}
                          className="rounded border-[#3f4147] bg-[#2b2d31]"
                        />
                        <span>Hide Raid Draft splits &amp; bench from Read-Only viewers</span>
                      </label>
                      <label className="flex cursor-pointer items-center gap-2 text-xs text-[#dbdee1]">
                        <input
                          type="checkbox"
                          checked={guildEnableSoftresInput}
                          onChange={(e) => setGuildEnableSoftresInput(e.target.checked)}
                          className="rounded border-[#3f4147] bg-[#2b2d31]"
                        />
                        <span>Enable Loot &amp; Soft-Res tab</span>
                      </label>
                    </div>
                    <button
                      type="submit"
                      disabled={savingGuildProfile}
                      className="rounded bg-[#5865f2] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4752c4] disabled:opacity-50"
                    >
                      {savingGuildProfile ? 'Saving...' : 'Save Guild Settings'}
                    </button>
                  </form>
                )}

                {showBnetSyncForm && bnetGuildSlug && (
                  <div className="space-y-2.5 rounded border border-[#3f4147] bg-[#1e1f22] p-3 text-xs">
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
                      <div className="mb-1 text-[11px] text-[#b5bac1]">
                        Ranks to import into Raid Roster (Snapshot always saves all ranks):
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {[0, 1, 2, 3, 4, 5, 6].map((rank) => {
                          const checked = syncRanksInput.includes(rank);
                          const label = bnetRankLabels?.[String(rank)];
                          return (
                            <label
                              key={rank}
                              className={`flex cursor-pointer items-center gap-1 rounded border px-2 py-1 text-[11px] ${
                                checked
                                  ? 'border-[#5865f2] bg-[#5865f2]/15 text-[#f2f3f5]'
                                  : 'border-[#3f4147] bg-[#2b2d31] text-[#949ba4]'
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
                    <div className="flex items-center gap-2">
                      <label className="text-[11px] text-[#b5bac1]">Min Level:</label>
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
                        className="w-16 rounded border border-[#3f4147] bg-[#2b2d31] px-2 py-1 text-xs text-[#f2f3f5]"
                      />
                    </div>
                    {bnetSyncMessage && (
                      <div className="rounded border border-[#23a559]/40 bg-[#23a559]/10 p-2 text-[11px] text-[#6ee7a0]">
                        {bnetSyncMessage}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={syncingRoster}
                        onClick={async () => {
                          setAuthError(null);
                          setBnetSyncMessage(null);
                          setSyncingRoster(true);
                          try {
                            const res = await onBnetSyncRoster({
                              importToRoster: false,
                              importRanks: syncRanksInput,
                              minLevel: syncMinLevelInput,
                            });
                            setBnetSyncMessage(
                              `Snapshot synced: ${res.active_count} active members (${res.marked_departed} marked departed).`,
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
                        className="rounded border border-[#3f4147] bg-[#313338] px-3 py-1.5 text-xs font-medium text-[#f2f3f5] hover:bg-[#383a40] disabled:opacity-50"
                      >
                        {syncingRoster ? 'Syncing...' : 'Refresh Snapshot Only'}
                      </button>
                      <button
                        type="button"
                        disabled={syncingRoster || syncRanksInput.length === 0}
                        onClick={async () => {
                          setAuthError(null);
                          setBnetSyncMessage(null);
                          setSyncingRoster(true);
                          try {
                            const res = await onBnetSyncRoster({
                              importToRoster: true,
                              importRanks: syncRanksInput,
                              minLevel: syncMinLevelInput,
                            });
                            setBnetSyncMessage(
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

                    {/* Phase 3: Auth Mode, Officer Ranks & Editable Rank Labels */}
                    <div className="space-y-2.5 border-t border-[#3f4147] pt-3">
                      <div className="font-semibold text-[#f2f3f5]">
                        Officer Auth Mode &amp; Rank Labels
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] text-[#b5bac1]">
                          Editing Authentication Mode
                        </label>
                        <select
                          value={authModeInput}
                          onChange={(e) => setAuthModeInput(e.target.value as AuthMode)}
                          className="w-full rounded border border-[#3f4147] bg-[#2b2d31] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                        >
                          <option value="passcode">Passcode Only (classic)</option>
                          <option value="hybrid">Hybrid (Verified BNet Officer OR Passcode)</option>
                          <option value="bnet">Battle.net Only (disable passcode)</option>
                        </select>
                      </div>

                      <div>
                        <div className="mb-1 text-[11px] text-[#b5bac1]">
                          Officer Ranks (automatically unlock editing via Battle.net):
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {[0, 1, 2, 3, 4, 5, 6].map((rank) => {
                            const checked = officerRanksInput.includes(rank);
                            const label = rankLabelsInput[String(rank)]?.trim();
                            return (
                              <label
                                key={rank}
                                className={`flex cursor-pointer items-center gap-1 rounded border px-2 py-1 text-[11px] ${
                                  checked
                                    ? 'border-[#23a559] bg-[#23a559]/15 text-[#f2f3f5]'
                                    : 'border-[#3f4147] bg-[#2b2d31] text-[#949ba4]'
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

                      <div>
                        <div className="mb-1 text-[11px] text-[#b5bac1]">
                          Custom In-Game Rank Names (Blizzard API only returns numbers):
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                          {[0, 1, 2, 3, 4, 5, 6].map((rank) => (
                            <div key={rank} className="flex items-center gap-1">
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
                                className="min-w-0 flex-1 rounded border border-[#3f4147] bg-[#2b2d31] px-2 py-1 text-[11px] text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                              />
                            </div>
                          ))}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={savingBnetSettings}
                        onClick={async () => {
                          setAuthError(null);
                          setBnetSyncMessage(null);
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
                            setBnetSyncMessage(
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
                        className="rounded bg-[#23a559] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1e8e4c] disabled:opacity-50"
                      >
                        {savingBnetSettings ? 'Saving...' : 'Save Auth & Rank Settings'}
                      </button>
                    </div>

                    {/* Desktop Companion App Sync Token */}
                    <div className="space-y-2 border-t border-[#3f4147] pt-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#f2f3f5]">
                          Desktop App Sync Token (Gargul)
                        </span>
                        <span
                          className={`text-[10px] font-medium ${
                            hasSyncToken ? 'text-[#6ee7a0]' : 'text-[#949ba4]'
                          }`}
                        >
                          {hasSyncToken
                            ? `Active${syncTokenCreatedAt ? ` · created ${new Date(syncTokenCreatedAt).toLocaleDateString()}` : ''}`
                            : 'Not generated'}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#949ba4]">
                        Use this token in the Windows Gargul Sync companion app (stored SHA-256
                        hashed — generating a new one revokes the previous token).
                      </p>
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
                            setSyncTokenBusy(true);
                            try {
                              const tok = await onGenerateSyncToken();
                              setGeneratedSyncToken(tok);
                              setBnetSyncMessage(
                                'New Desktop Sync Token generated — copy it now (shown only once).',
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
                          className="rounded border border-[#5865f2]/50 bg-[#5865f2]/20 px-2.5 py-1.5 text-[11px] font-semibold text-[#c9cdfb] hover:bg-[#5865f2]/30 disabled:opacity-50"
                        >
                          {hasSyncToken ? 'Rotate Sync Token' : 'Generate Sync Token'}
                        </button>
                        {hasSyncToken && (
                          <button
                            type="button"
                            disabled={syncTokenBusy}
                            onClick={async () => {
                              if (!window.confirm('Revoke the current Desktop Sync Token?')) return;
                              setAuthError(null);
                              setSyncTokenBusy(true);
                              try {
                                await onRevokeSyncToken();
                                setGeneratedSyncToken(null);
                                setBnetSyncMessage('Desktop Sync Token revoked.');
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
                            className="rounded border border-[#f23f42]/45 bg-[#f23f42]/10 px-2.5 py-1.5 text-[11px] font-medium text-[#fda4af] hover:bg-[#f23f42]/20 disabled:opacity-50"
                          >
                            Revoke Token
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {showChangePass && authMode !== 'bnet' && (
                  <form
                    onSubmit={handlePasscodeChangeSubmit}
                    className="space-y-2 rounded border border-[#3f4147] bg-[#1e1f22] p-3"
                  >
                    <input
                      type="password"
                      value={currentPass}
                      onChange={(e) => setCurrentPass(e.target.value)}
                      placeholder="Current officer passcode"
                      className="w-full rounded border border-[#3f4147] bg-[#2b2d31] px-2.5 py-1.5 text-xs text-[#f2f3f5]"
                    />
                    <input
                      type="password"
                      value={newPass}
                      onChange={(e) => setNewPass(e.target.value)}
                      placeholder="New officer passcode (min 4 chars)"
                      className="w-full rounded border border-[#3f4147] bg-[#2b2d31] px-2.5 py-1.5 text-xs text-[#f2f3f5]"
                    />
                    <button
                      type="submit"
                      disabled={submitting}
                      className="rounded bg-[#5865f2] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4752c4]"
                    >
                      Update Passcode
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
