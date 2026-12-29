import { CheckCircle2, Circle, Rocket, X } from 'lucide-react';
import type { SetupWizardStep } from './GuildSetupWizardModal';

interface SetupChecklistCardProps {
  guildName: string;
  hasIdentity: boolean;
  hasRoster: boolean;
  hasDiscordWebhook: boolean;
  hasCraftBotChannel: boolean;
  hasWcl: boolean;
  onOpenWizard: (step: SetupWizardStep) => void;
  onDismiss: () => void;
}

export function SetupChecklistCard({
  guildName,
  hasIdentity,
  hasRoster,
  hasDiscordWebhook,
  hasCraftBotChannel,
  hasWcl,
  onOpenWizard,
  onDismiss,
}: SetupChecklistCardProps) {
  const items: Array<{
    id: string;
    label: string;
    done: boolean;
    step: SetupWizardStep;
    optional?: boolean;
  }> = [
    { id: 'identity', label: 'Raid schedule & loot mode', done: hasIdentity, step: 1 },
    { id: 'roster', label: 'Import guild roster', done: hasRoster, step: 2 },
    { id: 'discord', label: 'Main Discord webhook', done: hasDiscordWebhook, step: 3 },
    { id: 'bot', label: 'Craft Queue Discord bot', done: hasCraftBotChannel, step: 3, optional: true },
    { id: 'wcl', label: 'WarcraftLogs API', done: hasWcl, step: 4, optional: true },
  ];

  const completed = items.filter((i) => i.done).length;
  if (completed === items.length) return null;

  const pct = Math.round((completed / items.length) * 100);

  return (
    <section className="rounded-xl border border-[#5865f2]/40 bg-[#1e1f22] p-4 shadow-lg">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Rocket size={14} className="text-[#8ea1e1]" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#f2f3f5]">
              Setup Progress · {guildName}
            </h3>
            <span className="rounded-full bg-[#5865f2]/20 px-2 py-0.5 text-[10px] font-bold tabular-nums text-[#c9cdfb]">
              {completed} / {items.length}
            </span>
          </div>
          <p className="text-[11px] text-[#949ba4]">
            Officer-only checklist — click any item to finish setting up your guild.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const firstIncomplete = items.find((i) => !i.done)?.step ?? 1;
              onOpenWizard(firstIncomplete);
            }}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#5865f2] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#4752c4]"
          >
            <Rocket size={12} />
            Open Setup Wizard
          </button>
          <button
            type="button"
            onClick={onDismiss}
            className="rounded p-1 text-[#949ba4] hover:bg-[#2c2e36] hover:text-white"
            title="Dismiss setup checklist"
            aria-label="Dismiss setup checklist"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#141517]">
        <div
          className="h-full rounded-full bg-[#5865f2] transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onOpenWizard(item.step)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
              item.done
                ? 'border-[#23a559]/40 bg-[#23a559]/10 text-[#6ee7a0]'
                : 'border-[#2d2f36] bg-[#141517] text-[#dbdee1] hover:border-[#5865f2]/60 hover:text-white'
            }`}
          >
            {item.done ? (
              <CheckCircle2 size={12} />
            ) : (
              <Circle size={12} className="text-[#7c828d]" />
            )}
            <span>{item.label}</span>
            {item.optional && !item.done && (
              <span className="text-[10px] text-[#7c828d]">(optional)</span>
            )}
          </button>
        ))}
      </div>
    </section>
  );
}
