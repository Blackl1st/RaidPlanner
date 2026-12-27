import {
  ArrowLeft,
  ArrowRight,
  CalendarPlus,
  CheckCircle2,
  Download,
  Gavel,
  HelpCircle,
  Home,
  LayoutGrid,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { useState } from 'react';

export type TourRole = 'raider' | 'officer';
export type TourTargetTab = 'overview' | 'draft' | 'roster' | 'loot' | 'settings';

interface TourStep {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  points: string[];
  actionLabel?: string;
  targetTab?: TourTargetTab;
  actionSubTab?: 'sr' | 'history' | 'attendance';
}

interface OnboardingTourModalProps {
  isOpen: boolean;
  guildName: string;
  onClose: (markCompleted: boolean) => void;
  onNavigate: (tab: TourTargetTab, subTab?: 'sr' | 'history' | 'attendance') => void;
}

const RAIDER_STEPS: TourStep[] = [
  {
    title: 'Link Your Battle.net Account',
    subtitle: 'Step 1 of 4 · Takes 10 seconds',
    icon: <ShieldCheck size={20} className="text-[#0074e0]" />,
    points: [
      'Click "Read-Only · Unlock" in the top right and sign in with Battle.net.',
      'This automatically verifies which guild characters belong to your account.',
      'Your BattleTag stays private — only your character names are visible to the guild.',
    ],
    actionLabel: 'Open Sign-In',
    targetTab: 'settings',
  },
  {
    title: 'Check the Guild Overview',
    subtitle: 'Step 2 of 4 · Your weekly home page',
    icon: <Home size={20} className="text-[#5865f2]" />,
    points: [
      'See which raids are open this week, when SRs lock, and your live completion bar.',
      'Check the Highest BLP leaderboard, Attendance leaders, and latest loot drops.',
      'Refreshing the page always brings you right back to the exact tab you were viewing.',
    ],
    actionLabel: 'Go to Overview',
    targetTab: 'overview',
  },
  {
    title: 'Set Your Weekly Soft-Reserves',
    subtitle: 'Step 3 of 4 · Locks automatically at raid time',
    icon: <Gavel size={20} className="text-purple-400" />,
    points: [
      'Open Loot & Soft-Res → Weekly Soft-Res to pick your items for your Battle.net character.',
      'Last week’s reserves carry over automatically on Tuesday — except items you already won.',
      'Hard-reserved items cannot be selected, and SR picks lock automatically before raid.',
    ],
    actionLabel: 'Go to Soft-Reserves',
    targetTab: 'loot',
    actionSubTab: 'sr',
  },
  {
    title: 'Loot History, BLP & Attendance',
    subtitle: 'Step 4 of 4 · Transparent guild loot',
    icon: <Sparkles size={20} className="text-[#23a559]" />,
    points: [
      'Click any character name in Loot History or Guild Roster to view their items and BLP.',
      'Attend the week’s raid with 0 loot to earn +10 BLP (used on SR items). Winning an SR resets BLP to 0.',
      'Use the Attendance sub-tab to check synced boss-kill attendance snapshots.',
    ],
    actionLabel: 'View Loot History',
    targetTab: 'loot',
    actionSubTab: 'history',
  },
];

const OFFICER_STEPS: TourStep[] = [
  {
    title: 'Auth, Ranks & Hourly Auto-Sync',
    subtitle: 'Step 1 of 5 · Settings & Sync',
    icon: <ShieldCheck size={20} className="text-[#0074e0]" />,
    points: [
      'Open Settings & Sync in the top right — use Battle.net Only or Hybrid officer editing.',
      'Under Roster Sync, name your guild ranks (R0–R6) and click "All Ranks" to save them permanently.',
      'Once saved, your WoW: Forever guild roster automatically refreshes every 60 minutes.',
    ],
    actionLabel: 'Open Settings & Sync',
    targetTab: 'settings',
  },
  {
    title: 'Manage Roster, Alts & Non-Raiders',
    subtitle: 'Step 2 of 5 · Guild Roster tab',
    icon: <Users size={20} className="text-[#23a559]" />,
    points: [
      'Add player aliases (nicknames) so everyone is easy to find across Roster and Draft.',
      'Use "Set Main" on Battle.net-linked groups to auto-tag a player’s other characters as Alts.',
      'Mark socials/banks as Non-Raider to exclude them from Auto-Balance, Loot History, and SR pings.',
      'Click any character name to view their loot history and adjust BLP inline.',
    ],
    actionLabel: 'Go to Guild Roster',
    targetTab: 'roster',
  },
  {
    title: 'Draft Splits & Raid-Helper Signups',
    subtitle: 'Step 3 of 5 · Raid Draft tab',
    icon: <LayoutGrid size={20} className="text-[#5865f2]" />,
    points: [
      'Click "Signups" to paste a Raid-Helper event ID — match each Discord user once to remember forever.',
      'Drag raiders into 10/20/40-man splits or click Auto-Balance. Alts are blocked from joining their main’s raid.',
      'Rare tools (Hide Draft, History, Clear Draft, JSON, Reset Roster) live neatly inside the "More" menu.',
    ],
    actionLabel: 'Go to Raid Draft',
    targetTab: 'draft',
  },
  {
    title: 'Weekly Soft-Res & Automated Pings',
    subtitle: 'Step 4 of 5 · Loot & Soft-Res tab',
    icon: <Gavel size={20} className="text-purple-400" />,
    points: [
      'Toggle raids, max SRs, double-reserve, hard reserves, and hide-from-raiders per week.',
      'Tuesday rollover carries over SRs while skipping items a player has already won in Loot History.',
      'About 1 hour before lock time, Discord pings listing main raiders still missing any soft reserves (skips alts & non-raiders).',
    ],
    actionLabel: 'Go to Soft-Reserves',
    targetTab: 'loot',
    actionSubTab: 'sr',
  },
  {
    title: 'Desktop App, Addon & Discord',
    subtitle: 'Step 5 of 5 · Settings → Integrations',
    icon: <Download size={20} className="text-amber-400" />,
    points: [
      'Download the Windows Gargul Sync app and RaidPlannerSync.zip addon straight from Integrations.',
      'Each verified Battle.net officer generates their own personal sync token (auto-revoked if demoted).',
      'Add your Discord Webhook URL for raid embeds, Tuesday SR links, and 1-hour reminders.',
    ],
    actionLabel: 'Open Integrations',
    targetTab: 'settings',
  },
];

export function OnboardingTourModal({
  isOpen,
  guildName,
  onClose,
  onNavigate,
}: OnboardingTourModalProps) {
  const [role, setRole] = useState<TourRole | null>(null);
  const [stepIndex, setStepIndex] = useState(0);

  if (!isOpen) return null;

  const steps = role === 'officer' ? OFFICER_STEPS : RAIDER_STEPS;
  const currentStep = role ? steps[stepIndex] : null;
  const isLast = role !== null && stepIndex >= steps.length - 1;

  const handleClose = (markDone = true) => {
    setRole(null);
    setStepIndex(0);
    onClose(markDone);
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-black/80 p-3 backdrop-blur-sm sm:p-4"
      onClick={() => handleClose(true)}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-xl border border-[#3f4147] bg-[#2b2d31] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#3f4147] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <HelpCircle size={17} className="text-[#5865f2]" />
            <h3 className="text-sm font-bold text-[#f2f3f5]">
              {role === null
                ? `Welcome to ${guildName}`
                : role === 'officer'
                  ? 'Officer Quick-Start Guide'
                  : 'Raider Quick-Start Guide'}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => handleClose(true)}
            className="rounded p-1 text-[#949ba4] hover:bg-[#313338] hover:text-[#f2f3f5]"
            aria-label="Close guide"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5">
          {role === null ? (
            <div className="space-y-4">
              <p className="text-xs leading-relaxed text-[#b5bac1]">
                Pick your role for a quick walkthrough of everything you need (you can reopen this
                guide anytime from the <strong className="text-[#f2f3f5]">?</strong> button in the
                top bar).
              </p>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    setRole('raider');
                    setStepIndex(0);
                  }}
                  className="group flex flex-col items-start gap-2 rounded-xl border border-[#3f4147] bg-[#1e1f22] p-4 text-left transition-all hover:border-[#5865f2] hover:bg-[#5865f2]/10"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#5865f2]/15 text-[#8ea1e1] group-hover:bg-[#5865f2]/25">
                    <CalendarPlus size={20} />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-[#f2f3f5]">I&apos;m a Raider</div>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#949ba4]">
                      Link Battle.net, set your weekly soft-reserves, and check your BLP, loot
                      history, and attendance.
                    </p>
                  </div>
                  <span className="mt-auto inline-flex items-center gap-1 pt-1 text-[11px] font-semibold text-[#8ea1e1]">
                    4-step guide <ArrowRight size={12} />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setRole('officer');
                    setStepIndex(0);
                  }}
                  className="group flex flex-col items-start gap-2 rounded-xl border border-[#3f4147] bg-[#1e1f22] p-4 text-left transition-all hover:border-[#23a559] hover:bg-[#23a559]/10"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#23a559]/15 text-[#6ee7a0] group-hover:bg-[#23a559]/25">
                    <ShieldCheck size={20} />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-[#f2f3f5]">I&apos;m an Officer</div>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#949ba4]">
                      Sync the roster, draft splits with Raid-Helper, configure SR/BLP rules, and
                      set up the Gargul desktop app.
                    </p>
                  </div>
                  <span className="mt-auto inline-flex items-center gap-1 pt-1 text-[11px] font-semibold text-[#6ee7a0]">
                    5-step guide <ArrowRight size={12} />
                  </span>
                </button>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => handleClose(true)}
                  className="text-xs font-medium text-[#949ba4] hover:text-[#dbdee1]"
                >
                  Skip for now
                </button>
              </div>
            </div>
          ) : (
            currentStep && (
              <div className="space-y-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#3f4147] bg-[#1e1f22]">
                    {currentStep.icon}
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-[#949ba4]">
                      {currentStep.subtitle}
                    </div>
                    <h4 className="text-base font-bold text-[#f2f3f5]">{currentStep.title}</h4>
                  </div>
                </div>

                <ul className="space-y-2 rounded-lg border border-[#3f4147] bg-[#1e1f22] p-4 text-xs leading-relaxed text-[#dbdee1]">
                  {currentStep.points.map((pt, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-[#23a559]" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>

                {currentStep.targetTab && currentStep.actionLabel && (
                  <div>
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate(currentStep.targetTab!, currentStep.actionSubTab);
                        if (currentStep.targetTab === 'settings') {
                          handleClose(true);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#5865f2]/50 bg-[#5865f2]/15 px-3 py-1.5 text-xs font-semibold text-[#c9cdfb] hover:bg-[#5865f2]/25"
                    >
                      {currentStep.actionLabel}
                      <ArrowRight size={12} />
                    </button>
                  </div>
                )}

                {/* Progress dots + nav */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#3f4147] pt-3.5">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setRole(null);
                        setStepIndex(0);
                      }}
                      className="text-[11px] font-medium text-[#949ba4] hover:text-[#dbdee1]"
                    >
                      Switch role
                    </button>
                    <div className="flex items-center gap-1.5">
                      {steps.map((_, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setStepIndex(idx)}
                          aria-label={`Go to step ${idx + 1}`}
                          className={`h-1.5 rounded-full transition-all ${
                            idx === stepIndex
                              ? 'w-5 bg-[#5865f2]'
                              : 'w-1.5 bg-[#3f4147] hover:bg-[#6d7480]'
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={stepIndex === 0}
                      onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                      className="inline-flex items-center gap-1 rounded border border-[#3f4147] bg-[#313338] px-3 py-1.5 text-xs font-medium text-[#dbdee1] hover:bg-[#383a40] disabled:opacity-40"
                    >
                      <ArrowLeft size={12} />
                      Back
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (isLast) handleClose(true);
                        else setStepIndex((i) => Math.min(steps.length - 1, i + 1));
                      }}
                      className="inline-flex items-center gap-1 rounded bg-[#5865f2] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#4752c4]"
                    >
                      {isLast ? 'Finish' : 'Next'}
                      {!isLast && <ArrowRight size={12} />}
                    </button>
                  </div>
                </div>
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}
