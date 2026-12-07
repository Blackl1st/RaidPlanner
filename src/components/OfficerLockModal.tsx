import {
  CheckCircle2,
  Cloud,
  CloudOff,
  KeyRound,
  Lock,
  ShieldCheck,
  Unlock,
  UploadCloud,
  Users,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { OnlinePresence } from '../lib/supabaseSync';

interface OfficerLockModalProps {
  isOpen: boolean;
  isConfigured: boolean;
  isUnlocked: boolean;
  officerName: string;
  presence: OnlinePresence;
  syncStatus: 'local' | 'connecting' | 'synced' | 'saving' | 'error';
  lastUpdatedBy: string | null;
  lastUpdatedAt: string | null;
  syncError: string | null;
  localRaiderCount: number;
  onClose: () => void;
  onUnlock: (officerName: string, passcode: string, remember: boolean) => Promise<boolean>;
  onLock: () => void;
  onChangePasscode: (currentPasscode: string, newPasscode: string) => Promise<void>;
  onPushLocalToCloud: () => Promise<void>;
}

export function OfficerLockModal({
  isOpen,
  isConfigured,
  isUnlocked,
  officerName,
  presence,
  syncStatus,
  lastUpdatedBy,
  lastUpdatedAt,
  syncError,
  localRaiderCount,
  onClose,
  onUnlock,
  onLock,
  onChangePasscode,
  onPushLocalToCloud,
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
        className="w-full max-w-lg rounded-2xl border border-slate-700 bg-[#121722] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            {isConfigured ? (
              isUnlocked ? (
                <ShieldCheck size={18} className="text-emerald-400" />
              ) : (
                <Lock size={18} className="text-amber-400" />
              )
            ) : (
              <CloudOff size={18} className="text-slate-400" />
            )}
            <h3 className="text-sm font-bold text-slate-100">
              {isConfigured
                ? 'Guild Cloud Sync & Officer Lock'
                : 'Cloud Sync Not Configured (Local Mode)'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X size={16} />
          </button>
        </div>

        {!isConfigured ? (
          <div className="mt-4 space-y-3 text-xs text-slate-300">
            <p className="text-slate-400">
              Currently running in local browser storage mode. To enable live multi-officer
              sync and read-only guild sharing via <strong>Supabase</strong>:
            </p>
            <ol className="list-decimal space-y-2 pl-5 text-slate-300">
              <li>
                Create a free project at{' '}
                <span className="font-semibold text-amber-300">supabase.com</span>.
              </li>
              <li>
                Open <strong>SQL Editor</strong> in Supabase and run{' '}
                <code className="rounded bg-slate-900 px-1.5 py-0.5 text-amber-200">
                  supabase/schema.sql
                </code>{' '}
                (remember to replace <code className="text-rose-300">'ChangeMe123!'</code> with
                your guild&apos;s officer passcode).
              </li>
              <li>
                Add these environment variables in <strong>Cloudflare Pages → Settings → Environment Variables</strong> (and{' '}
                <code className="text-slate-200">.env.local</code> for local dev):
                <pre className="mt-1.5 rounded-lg border border-slate-800 bg-[#090c12] p-2.5 font-mono text-[11px] text-sky-300">
                  {`VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co\nVITE_SUPABASE_ANON_KEY=your_anon_key`}
                </pre>
              </li>
              <li>Redeploy your Cloudflare Pages site.</li>
            </ol>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {/* Live Status Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0d111a] p-3 text-xs">
              <div className="flex items-center gap-2">
                <Cloud
                  size={15}
                  className={
                    syncStatus === 'error'
                      ? 'text-rose-400'
                      : syncStatus === 'saving'
                        ? 'text-amber-400'
                        : 'text-emerald-400'
                  }
                />
                <span className="font-semibold text-slate-200">
                  {syncStatus === 'connecting'
                    ? 'Connecting...'
                    : syncStatus === 'saving'
                      ? 'Saving change...'
                      : syncStatus === 'error'
                        ? 'Sync error'
                        : 'Live Realtime Connected'}
                </span>
              </div>

              <div className="flex items-center gap-2 text-slate-400">
                <Users size={13} className="text-sky-400" />
                <span>
                  <strong className="text-slate-200">{presence.total}</strong> online (
                  <strong className="text-amber-300">{presence.officers}</strong> officer
                  {presence.officers === 1 ? '' : 's'})
                </span>
              </div>
            </div>

            {lastUpdatedBy && (
              <p className="text-[11px] text-slate-400">
                Last saved by <strong className="text-slate-200">{lastUpdatedBy}</strong>
                {lastUpdatedAt
                  ? ` at ${new Date(lastUpdatedAt).toLocaleTimeString()}`
                  : ''}
              </p>
            )}

            {(syncError || authError) && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-300">
                {authError ?? syncError}
              </div>
            )}

            {passMessage && (
              <div className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-2.5 text-xs text-emerald-300">
                <CheckCircle2 size={14} />
                {passMessage}
              </div>
            )}

            {!isUnlocked ? (
              <form onSubmit={handleUnlockSubmit} className="space-y-3">
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-200">
                  You are in <strong>Read-Only Mode</strong>. Enter your officer name and guild
                  passcode to edit the roster and drag raid slots.
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                    Officer Name (shown to other officers)
                  </label>
                  <input
                    type="text"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    placeholder="e.g. Thorgar"
                    className="w-full rounded-lg border border-slate-700 bg-[#090c12] px-3 py-2 text-xs text-slate-100 focus:border-amber-500/60 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                    Officer Passcode
                  </label>
                  <input
                    type="password"
                    value={passcodeInput}
                    onChange={(e) => setPasscodeInput(e.target.value)}
                    placeholder="Enter guild officer passcode"
                    className="w-full rounded-lg border border-slate-700 bg-[#090c12] px-3 py-2 text-xs text-slate-100 focus:border-amber-500/60 focus:outline-none"
                  />
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-400">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                    className="rounded border-slate-700 bg-slate-900"
                  />
                  Remember on this browser
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-500 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                >
                  <Unlock size={14} />
                  {submitting ? 'Verifying...' : 'Unlock Officer Editing'}
                </button>
              </form>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3">
                  <div className="text-xs">
                    <div className="font-bold text-emerald-200">
                      Officer Editing Unlocked
                    </div>
                    <div className="text-emerald-300/80">
                      Signed in as <strong>{officerName}</strong>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onLock}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                  >
                    <Lock size={12} />
                    Lock (Read-Only)
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowChangePass((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                  >
                    <KeyRound size={13} />
                    Change Passcode
                  </button>

                  {localRaiderCount > 0 && (
                    <button
                      type="button"
                      disabled={pushing}
                      onClick={handlePushLocal}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-50"
                      title="Overwrite the cloud plan with your current screen state"
                    >
                      <UploadCloud size={13} />
                      {pushing ? 'Pushing...' : 'Push Current Plan to Cloud'}
                    </button>
                  )}
                </div>

                {showChangePass && (
                  <form
                    onSubmit={handlePasscodeChangeSubmit}
                    className="space-y-2 rounded-xl border border-slate-800 bg-[#0d111a] p-3"
                  >
                    <input
                      type="password"
                      value={currentPass}
                      onChange={(e) => setCurrentPass(e.target.value)}
                      placeholder="Current officer passcode"
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
                    />
                    <input
                      type="password"
                      value={newPass}
                      onChange={(e) => setNewPass(e.target.value)}
                      placeholder="New officer passcode (min 4 chars)"
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
                    />
                    <button
                      type="submit"
                      disabled={submitting}
                      className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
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
