import {
  ArrowRight,
  BookOpen,
  CalendarOff,
  ChevronDown,
  Gavel,
  Hammer,
  HelpCircle,
  History,
  LayoutGrid,
  Palette,
  PlayCircle,
  ScrollText,
  Search,
  Settings,
  Shield,
  Sparkles,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { LucideIcon } from 'lucide-react';

export type HelpNavigateTab =
  | 'overview'
  | 'draft'
  | 'roster'
  | 'loot'
  | 'crafting'
  | 'logs'
  | 'settings';

interface HelpCenterTabProps {
  guildName: string;
  canEdit: boolean;
  enableSoftres: boolean;
  onLaunchTour: () => void;
  onNavigateTab: (tab: HelpNavigateTab) => void;
}

type HelpSection = 'whats-new' | 'raider' | 'officer';

interface WhatsNewEntry {
  id: string;
  date: string;
  badge: 'New' | 'Updated' | 'Security';
  title: string;
  summary: string;
  highlights: string[];
  icon: LucideIcon;
  actionLabel?: string;
  actionTab?: HelpNavigateTab;
  officerOnly?: boolean;
}

interface FaqEntry {
  id: string;
  category: string;
  question: string;
  answer: string[];
  actionLabel?: string;
  actionTab?: HelpNavigateTab;
}

const WHATS_NEW_ENTRIES: WhatsNewEntry[] = [
  {
    id: 'help-center',
    date: 'Dec 29, 2026',
    badge: 'New',
    title: 'Help Center, FAQ & What’s New',
    summary:
      'A dedicated, searchable guide for both raiders and officers — plus a changelog highlighting recently shipped features.',
    highlights: [
      'Filter across What’s New, Raider FAQ, and Officer Guide instantly.',
      'Jump straight to any feature tab or relaunch the interactive Quick-Start Tour.',
    ],
    icon: BookOpen,
  },
  {
    id: 'craft-security',
    date: 'Dec 29, 2026',
    badge: 'Security',
    title: 'Guild-Member-Only Craft Requests',
    summary:
      'Submitting a craft request now requires a Battle.net-linked character verified on this guild’s active roster.',
    highlights: [
      'Enforced on both the UI and the database RPC so unauthenticated visitors cannot spam Discord pings.',
      'Craft request Discord embeds link directly to the new Crafting tab.',
    ],
    icon: Shield,
    actionLabel: 'Open Crafting',
    actionTab: 'crafting',
  },
  {
    id: 'wcl-per-boss-analysis',
    date: 'Dec 29, 2026',
    badge: 'New',
    title: 'Per-Boss & Per-Attempt Log Analysis',
    summary:
      'Drill into any individual boss kill or wipe attempt inside Logs → Analysis instead of only seeing the full-raid aggregate.',
    highlights: [
      'Pills for All Encounters plus every kill and wipe (with wipe count and boss % left).',
      'Green dot marks cached analyses stored in Postgres so officers never burn duplicate WCL API quota.',
      'Adjustable WCL report sync limit per guild (defaults to 5 recent reports).',
    ],
    icon: Sparkles,
    actionLabel: 'Open Logs',
    actionTab: 'logs',
    officerOnly: true,
  },
  {
    id: 'wcl-reorg',
    date: 'Dec 29, 2026',
    badge: 'Updated',
    title: 'Reorganized Logs & Per-Boss Healer HPS Parses',
    summary:
      'Streamlined the Logs view around what raiders and officers actually check: Boss Parses, Consumables, and Analysis.',
    highlights: [
      'Boss Parses now shows per-boss rankings with HPS automatically used for healers and DPS for tanks/damage.',
      'Overall Parses (Best Perf. Avg) moved to a clean top-level toggle next to Reports.',
      'Added a fast Refresh Parses button and clearer parse error reporting.',
    ],
    icon: ScrollText,
    actionLabel: 'Open Logs',
    actionTab: 'logs',
    officerOnly: true,
  },
  {
    id: 'obsidian-hyjal',
    date: 'Dec 29, 2026',
    badge: 'Updated',
    title: 'Obsidian Hyjal Theme & New Home Page',
    summary:
      'Site-wide visual refresh with a deeper Obsidian palette, custom RaidPlanner crest logo, frosted sticky header, and Hyjal hero landing screen.',
    highlights: [
      'Per-guild accent colors, raid schedule, and recruitment status appear on guild cards and Overview banners.',
      'Improved contrast and progress bar legibility across desktop and mobile.',
    ],
    icon: Palette,
    actionLabel: 'View Overview',
    actionTab: 'overview',
  },
  {
    id: 'absences-pins-drystreaks',
    date: 'Dec 29, 2026',
    badge: 'New',
    title: 'Planned Absences, Private Recipe Pins & SR Dry-Streaks',
    summary:
      'Three quality-of-life upgrades across attendance, crafting, and soft-reserve planning.',
    highlights: [
      'Planned Absences / Vacation calendar in Guild Roster → Attendance with its own optional Discord webhook.',
      'Private Pinned Recipes in Crafting — bookmark patterns only you see across sessions.',
      'By Boss SR contention view now shows each item’s last drop date and 2w/3w+ dry streaks.',
    ],
    icon: CalendarOff,
    actionLabel: 'Open Attendance',
    actionTab: 'roster',
  },
  {
    id: 'crafting-tab',
    date: 'Dec 28, 2026',
    badge: 'New',
    title: 'Dedicated Crafting Main Tab & Discord @Mentions',
    summary:
      'Promoted guild professions, known recipes, and the craft request queue out of Guild Roster into its own top-level Crafting tab.',
    highlights: [
      'Left sidebar lets you switch professions with one click.',
      'Expand or request any recipe to view exact material requirements and live Wowhead links.',
      'Request Craft can selectively @mention matched Discord crafters from Raid-Helper signups.',
    ],
    icon: Hammer,
    actionLabel: 'Open Crafting',
    actionTab: 'crafting',
  },
  {
    id: 'character-profiles',
    date: 'Dec 28, 2026',
    badge: 'Updated',
    title: 'Unified Clickable Character Profiles',
    summary:
      'Click any character name across Overview, Roster, Soft-Res, Crafting, Loot History, and Logs to open the same rich profile modal.',
    highlights: [
      'Shows portrait, BLP balance, counted Hyjal loot history, professions, and known recipes in one place.',
      'Parse Leaderboard names continue to link straight to WarcraftLogs.',
    ],
    icon: UserCheck,
    actionLabel: 'Open Roster',
    actionTab: 'roster',
  },
  {
    id: 'integrations-subtabs',
    date: 'Dec 28, 2026',
    badge: 'Updated',
    title: 'Organized Integrations & Webhook Tests',
    summary:
      'Split Settings → Integrations into four focused sub-tabs: Discord, Raid-Helper, WarcraftLogs, and Gargul & Addon.',
    highlights: [
      'Dedicated webhooks for Main Raid, Craft Requests, and Planned Absences.',
      'One-click Test Embed button for each Discord channel webhook.',
    ],
    icon: Settings,
    actionLabel: 'Open Settings',
    actionTab: 'settings',
    officerOnly: true,
  },
];

const RAIDER_FAQS: FaqEntry[] = [
  {
    id: 'bnet-login',
    category: 'Account',
    question: 'Why do I need to sign in with Battle.net?',
    answer: [
      'Battle.net OAuth verifies that you actually own the characters you update soft-reserves for, claim crafts on, submit planned absences for, or send craft requests with.',
      'Click the Battle.net sign-in button in the header or inside Soft-Res / Crafting. Once linked, your characters belonging to this guild automatically unlock.',
    ],
  },
  {
    id: 'sr-how',
    category: 'Soft-Reserves & BLP',
    question: 'How do Soft-Reserves and weekly rollover work?',
    answer: [
      'Open Loot & Soft-Res to pick items for the active week (usually Hyjal Summit). Officers can lock the list before raid time.',
      'At weekly rollover, a new week is automatically created and your previous week’s picks carry over — if you didn’t win an SR item, you don’t need to re-enter them unless you want to swap.',
      'Your character’s BLP (Bad-Luck Protection) bonus roll is displayed next to your name as +10, +20, etc. Winning an SR item resets your BLP back to 0; offspec loot does not block BLP accrual.',
    ],
    actionLabel: 'Open Loot & Soft-Res',
    actionTab: 'loot',
  },
  {
    id: 'sr-dry-streaks',
    category: 'Soft-Reserves & BLP',
    question: 'How do I see who else reserved an item or how long it’s been dry?',
    answer: [
      'Inside Loot & Soft-Res, switch the Submitted Reserves card from List to By Boss.',
      'Each boss lists its reserved items, everyone rolling on them (with BLP bonus badges), the last recorded drop date, and dry-streak tags like 2w or 3w+.',
    ],
    actionLabel: 'Open Loot & Soft-Res',
    actionTab: 'loot',
  },
  {
    id: 'loot-counted',
    category: 'Loot History',
    question: 'Why don’t items like Onyxia Hide Backpack show in character totals?',
    answer: [
      'Character profile loot totals and weekly BLP rollover only count Hyjal Summit loot (the raid the guild uses Soft-Res for). Non-SR / bonus items like Onyxia Hide Backpack and Unsullied Owl Statue are excluded from rollover counts.',
    ],
  },
  {
    id: 'craft-request',
    category: 'Crafting',
    question: 'Who can submit a Craft Request, and how do pings work?',
    answer: [
      'You must be signed in with Battle.net and have at least one active character in this guild’s roster to submit a craft request.',
      'When you request a pattern in the Crafting tab, you can mark whether your mats are ready, leave a note, and optionally ping matched crafters who know the recipe in the guild’s Craft Requests Discord channel.',
    ],
    actionLabel: 'Open Crafting',
    actionTab: 'crafting',
  },
  {
    id: 'craft-pins',
    category: 'Crafting',
    question: 'Are Pinned Recipes shared with the whole guild?',
    answer: [
      'No — pinned recipes are completely private to your own account so you can bookmark patterns you frequently craft or need to collect mats for without cluttering anyone else’s view.',
    ],
    actionLabel: 'Open Crafting',
    actionTab: 'crafting',
  },
  {
    id: 'absences',
    category: 'Attendance',
    question: 'How do I post a planned absence or vacation?',
    answer: [
      'Go to Guild Roster → Attendance and open the Planned Absences section. Choose your character, start/end dates, and an optional reason.',
      'If your guild has a Planned Absences Discord webhook configured, officers can have notices automatically posted to that separate channel.',
    ],
    actionLabel: 'Open Attendance',
    actionTab: 'roster',
  },
  {
    id: 'profiles-tooltips',
    category: 'Tips',
    question: 'Can I inspect other players’ professions, gear, and item tooltips?',
    answer: [
      'Yes! Click almost any character name across Overview, Guild Roster, Soft-Res, Crafting, or Logs to open the standardized Character Profile modal with their portrait, BLP, counted loot, professions, and known recipes.',
      'Expanding or requesting a recipe loads its exact material requirements and links to live Wowhead tooltips.',
    ],
  },
];

const OFFICER_GUIDES: FaqEntry[] = [
  {
    id: 'officer-unlock',
    category: 'Access & Security',
    question: 'How do I unlock Officer mode and track who changed what?',
    answer: [
      'Click the Officer Lock button in the top-right header and enter your guild’s officer passcode and your display name.',
      'Once unlocked, the Audit Log button appears in the header showing timestamped officer edits across settings, roster changes, BLP overrides, loot tweaks, and soft-reserves.',
    ],
    actionLabel: 'Open Settings',
    actionTab: 'settings',
  },
  {
    id: 'officer-sr',
    category: 'Soft-Res & Gargul',
    question: 'How do I manage SR weeks, reserve for someone else, or export to Gargul?',
    answer: [
      'Inside Loot & Soft-Res, officers can lock/unlock the active week, adjust individual character BLP with a reason note, and submit or remove soft-reserves on behalf of any raider (defaulting to your own main, with a note indicating which officer submitted it).',
      'Use the Gargul export button to pull the week’s soft-reserves straight into Gargul, then push awarded loot back via the desktop companion or WoW addon.',
    ],
    actionLabel: 'Open Loot & Soft-Res',
    actionTab: 'loot',
  },
  {
    id: 'officer-webhooks',
    category: 'Integrations',
    question: 'How are the three Discord webhooks separated?',
    answer: [
      'Open Settings & Sync → Integrations → Discord. You can configure three independent channel webhooks so posts never collide:',
      '• Main Raid Webhook — raid lineups, SR rollover notices, and missing SR pings.',
      '• Craft Requests Webhook — guild craft request embeds and @mention pings.',
      '• Planned Absences Webhook — vacation/absence posts (never falls back to the main webhook).',
      'Use each channel’s Test Embed button to verify delivery immediately.',
    ],
    actionLabel: 'Open Settings',
    actionTab: 'settings',
  },
  {
    id: 'officer-wcl-setup',
    category: 'WarcraftLogs',
    question: 'How do WCL report limits, Healer HPS parses, and Refresh Parses work?',
    answer: [
      'Each guild stores its own WCL v2 Client ID & Secret under Settings & Sync → Integrations → WarcraftLogs, keeping API limits isolated per guild.',
      'Sync Latest pulls up to your configured report limit (default 5 recent reports; adjustable between 1 and 25 if you have a higher WCL tier).',
      'Refresh Parses quickly updates guild-wide Best Perf. Avg in Overview & Logs without re-downloading full reports — automatically pulling HPS for healers (Holy, Discipline, Restoration) and DPS for everyone else.',
      'Toggle Parses and Consumables between Public and Officers directly inside the Logs view.',
    ],
    actionLabel: 'Open Logs',
    actionTab: 'logs',
  },
  {
    id: 'officer-wcl-analysis',
    category: 'WarcraftLogs',
    question: 'How does per-boss Tier 1 Log Analysis save API quota?',
    answer: [
      'Open any report in Logs and switch to Analysis. Choose All Encounters or click an individual kill or wipe attempt pill (e.g., Sonya Darkhallow · W1 18.5%).',
      'Each click runs compact WCL pre-aggregated summary tables (deaths, raid debuff uptimes, interrupts, dispels, and survival casts) — never raw event streams — and caches the result inside Postgres.',
      'Pills with a green dot are already cached and load instantly for every officer with zero additional WCL API calls. Click Re-analyze only if a log was re-uploaded or patched.',
    ],
    actionLabel: 'Open Logs',
    actionTab: 'logs',
  },
  {
    id: 'officer-drafts',
    category: 'Raid Drafts',
    question: 'How do Raid-Helper auto-drafts and party balancing work?',
    answer: [
      'Link your Raid-Helper server API key and channel ID in Settings & Sync → Integrations → Raid-Helper to auto-create drafts from upcoming Discord events every 30 minutes (or manually trigger Sync Upcoming Events Now).',
      'Inside Raid Draft, use Auto-Balance to build 10/20/40m splits factoring in buffs, role synergy, and optional WCL parses, then post formatted multi-column embeds straight to your Main Raid Discord channel.',
    ],
    actionLabel: 'Open Raid Draft',
    actionTab: 'draft',
  },
  {
    id: 'officer-branding',
    category: 'Guild Setup',
    question: 'How do I customize my guild’s logo, accent color, and schedule?',
    answer: [
      'Open Settings & Sync → Guild to set your accent color, raid schedule text, recruitment status/note, and Discord invite link (used to pull your Discord server icon for branding).',
      'Under Guild Roster → Gear & Enchant Audit, officers can also trigger Battle.net roster/gear syncs and spot missing enchants before raid night.',
    ],
    actionLabel: 'Open Settings',
    actionTab: 'settings',
  },
];

const BADGE_STYLES: Record<WhatsNewEntry['badge'], string> = {
  New: 'border-[#5865f2]/45 bg-[#5865f2]/15 text-[#c9cdfb]',
  Updated: 'border-[#23a559]/45 bg-[#23a559]/15 text-[#6ee7a0]',
  Security: 'border-amber-500/45 bg-amber-500/15 text-amber-200',
};

export function HelpCenterTab({
  guildName,
  canEdit,
  enableSoftres,
  onLaunchTour,
  onNavigateTab,
}: HelpCenterTabProps) {
  const [section, setSection] = useState<HelpSection>('whats-new');
  const [query, setQuery] = useState('');
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({});

  const normalizedQuery = query.trim().toLowerCase();

  const filteredWhatsNew = useMemo(() => {
    const visible = WHATS_NEW_ENTRIES.filter(
      (e) =>
        (!e.officerOnly || canEdit) &&
        (enableSoftres || e.actionTab !== 'loot'),
    );
    if (!normalizedQuery) return visible;
    return visible.filter((e) =>
      [e.title, e.summary, e.badge, e.date, ...e.highlights]
        .join(' ')
        .toLowerCase()
        .includes(normalizedQuery),
    );
  }, [canEdit, enableSoftres, normalizedQuery]);

  const filteredRaiderFaqs = useMemo(() => {
    const visible = RAIDER_FAQS.filter((f) => enableSoftres || f.actionTab !== 'loot');
    if (!normalizedQuery) return visible;
    return visible.filter((f) =>
      [f.category, f.question, ...f.answer]
        .join(' ')
        .toLowerCase()
        .includes(normalizedQuery),
    );
  }, [enableSoftres, normalizedQuery]);

  const filteredOfficerGuides = useMemo(() => {
    const visible = OFFICER_GUIDES.filter((f) => enableSoftres || f.actionTab !== 'loot');
    if (!normalizedQuery) return visible;
    return visible.filter((f) =>
      [f.category, f.question, ...f.answer]
        .join(' ')
        .toLowerCase()
        .includes(normalizedQuery),
    );
  }, [enableSoftres, normalizedQuery]);

  const toggleFaq = (id: string) => {
    setOpenIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const renderFaqList = (items: FaqEntry[], accentIcon: LucideIcon) => {
    const AccentIcon = accentIcon;
    if (items.length === 0) {
      return (
        <div className="rounded-xl border border-dashed border-[#2d2f36] bg-[#1e1f22] p-8 text-center text-xs text-[#949ba4]">
          No guides matched <strong className="text-[#f2f3f5]">&ldquo;{query}&rdquo;</strong>. Try
          clearing your search or checking another tab.
        </div>
      );
    }

    return (
      <div className="space-y-2.5">
        {items.map((item) => {
          const isOpen = Boolean(normalizedQuery) || Boolean(openIds[item.id]);
          return (
            <div
              key={item.id}
              className="overflow-hidden rounded-xl border border-[#2d2f36] bg-[#1e1f22] transition-colors hover:border-[#3f424d]"
            >
              <button
                type="button"
                onClick={() => toggleFaq(item.id)}
                className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#949ba4]">
                    <AccentIcon size={11} className="text-[#5865f2]" />
                    {item.category}
                  </div>
                  <div className="text-sm font-semibold text-[#f2f3f5]">{item.question}</div>
                </div>
                <ChevronDown
                  size={16}
                  className={`shrink-0 text-[#949ba4] transition-transform ${
                    isOpen ? 'rotate-180 text-[#f2f3f5]' : ''
                  }`}
                />
              </button>
              {isOpen && (
                <div className="space-y-2 border-t border-[#2d2f36]/80 bg-[#141517]/60 px-4 py-3.5 text-xs leading-relaxed text-[#b5bac1]">
                  {item.answer.map((line, i) => (
                    <p key={i}>{line}</p>
                  ))}
                  {item.actionLabel && item.actionTab && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab(item.actionTab!)}
                      className="mt-1 inline-flex items-center gap-1 rounded-md border border-[#5865f2]/40 bg-[#5865f2]/15 px-2.5 py-1 text-[11px] font-semibold text-[#c9cdfb] transition-colors hover:bg-[#5865f2]/25 hover:text-white"
                    >
                      {item.actionLabel}
                      <ArrowRight size={11} />
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-[1280px] space-y-5 p-3 sm:p-6">
      {/* Header Card */}
      <section className="rounded-xl border border-[#2d2f36] bg-[#1e1f22] p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#5865f2]/35 bg-[#5865f2]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#c9cdfb]">
              <HelpCircle size={12} />
              Help Center · {guildName}
            </div>
            <h2 className="text-xl font-bold tracking-tight text-[#f2f3f5] sm:text-2xl">
              Guides, FAQ &amp; What&apos;s New
            </h2>
            <p className="max-w-2xl text-xs leading-relaxed text-[#949ba4] sm:text-sm">
              Everything raiders and officers need to get the most out of Soft-Reserves, Crafting,
              Raid Drafts, Attendance, and WarcraftLogs — plus recent updates.
            </p>
          </div>

          <button
            type="button"
            onClick={onLaunchTour}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#5865f2] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#4752c4]"
          >
            <PlayCircle size={14} />
            Launch Quick-Start Tour
          </button>
        </div>

        {/* Search + Pill Switcher */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap rounded-lg border border-[#2d2f36] bg-[#141517] p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setSection('whats-new')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors ${
                section === 'whats-new'
                  ? 'bg-[#5865f2] text-white'
                  : 'text-[#949ba4] hover:text-white'
              }`}
            >
              <Sparkles size={13} />
              What&apos;s New
              <span className="rounded bg-black/25 px-1.5 py-0 text-[10px] tabular-nums">
                {filteredWhatsNew.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSection('raider')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors ${
                section === 'raider'
                  ? 'bg-[#5865f2] text-white'
                  : 'text-[#949ba4] hover:text-white'
              }`}
            >
              <Users size={13} />
              Raider FAQ
              <span className="rounded bg-black/25 px-1.5 py-0 text-[10px] tabular-nums">
                {filteredRaiderFaqs.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSection('officer')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors ${
                section === 'officer'
                  ? 'bg-[#5865f2] text-white'
                  : 'text-[#949ba4] hover:text-white'
              }`}
            >
              <Shield size={13} />
              Officer Guide
              <span className="rounded bg-black/25 px-1.5 py-0 text-[10px] tabular-nums">
                {filteredOfficerGuides.length}
              </span>
            </button>
          </div>

          <div className="relative w-full sm:w-72">
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#7c828d]"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search help, features, FAQ..."
              className="w-full rounded-lg border border-[#2d2f36] bg-[#141517] py-1.5 pl-9 pr-8 text-xs text-[#f2f3f5] placeholder-[#7c828d] focus:border-[#5865f2] focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#7c828d] hover:text-[#f2f3f5]"
                aria-label="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Quick Jump Strip */}
      <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {[
          {
            label: 'Raid Drafts',
            desc: 'Splits & Discord embeds',
            icon: LayoutGrid,
            tab: 'draft' as const,
            show: true,
          },
          {
            label: 'Loot & Soft-Res',
            desc: 'BLP, rollover & dry streaks',
            icon: Gavel,
            tab: 'loot' as const,
            show: enableSoftres,
          },
          {
            label: 'Crafting',
            desc: 'Recipes, pins & requests',
            icon: Hammer,
            tab: 'crafting' as const,
            show: true,
          },
          {
            label: canEdit ? 'Logs & Analysis' : 'Audit & Roster',
            desc: canEdit ? 'Boss parses & wipes' : 'Attendance & absences',
            icon: canEdit ? ScrollText : History,
            tab: canEdit ? ('logs' as const) : ('roster' as const),
            show: true,
          },
        ]
          .filter((c) => c.show)
          .map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.label}
                type="button"
                onClick={() => onNavigateTab(card.tab)}
                className="flex items-center gap-2.5 rounded-xl border border-[#2d2f36] bg-[#1e1f22] p-3 text-left transition-colors hover:border-[#5865f2]/60 hover:bg-[#25272d]"
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#2d2f36] bg-[#141517] text-[#8ea1e1]">
                  <Icon size={15} />
                </div>
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-[#f2f3f5]">{card.label}</div>
                  <div className="truncate text-[10px] text-[#949ba4]">{card.desc}</div>
                </div>
              </button>
            );
          })}
      </section>

      {/* Main Content */}
      {section === 'whats-new' && (
        <section className="space-y-3">
          {filteredWhatsNew.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#2d2f36] bg-[#1e1f22] p-8 text-center text-xs text-[#949ba4]">
              No updates matched <strong className="text-[#f2f3f5]">&ldquo;{query}&rdquo;</strong>.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {filteredWhatsNew.map((entry) => {
                const Icon = entry.icon;
                return (
                  <article
                    key={entry.id}
                    className="flex flex-col rounded-xl border border-[#2d2f36] bg-[#1e1f22] p-4 transition-colors hover:border-[#3f424d]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#2d2f36] bg-[#141517] text-[#c9cdfb]">
                          <Icon size={14} />
                        </div>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${BADGE_STYLES[entry.badge]}`}
                        >
                          {entry.badge}
                        </span>
                      </div>
                      <span className="shrink-0 text-[10px] text-[#949ba4]">{entry.date}</span>
                    </div>

                    <h3 className="mt-3 text-sm font-bold text-[#f2f3f5]">{entry.title}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-[#b5bac1]">{entry.summary}</p>

                    <ul className="mt-2.5 flex-1 space-y-1 text-[11px] leading-relaxed text-[#949ba4]">
                      {entry.highlights.map((h, i) => (
                        <li key={i} className="flex items-start gap-1.5">
                          <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[#5865f2]" />
                          <span>{h}</span>
                        </li>
                      ))}
                    </ul>

                    {entry.actionLabel && entry.actionTab && (
                      <div className="mt-3 pt-2 border-t border-[#2d2f36]/60">
                        <button
                          type="button"
                          onClick={() => onNavigateTab(entry.actionTab!)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#c9cdfb] hover:text-white"
                        >
                          {entry.actionLabel}
                          <ArrowRight size={11} />
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {section === 'raider' && renderFaqList(filteredRaiderFaqs, Users)}
      {section === 'officer' && renderFaqList(filteredOfficerGuides, Shield)}
    </div>
  );
}
