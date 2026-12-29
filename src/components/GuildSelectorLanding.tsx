import {
  ArrowRight,
  Gavel,
  LayoutGrid,
  Search,
  Send,
  Shield,
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  canonicalizeGuildSlug,
  fetchAllGuilds,
  getGuildRouteSlug,
  isSupabaseConfigured,
} from '../lib/supabaseSync';
import type { GuildProfile } from '../types';
import { GuildEmblem } from './GuildEmblem';

interface GuildSelectorLandingProps {
  onSelectGuild: (guildSlug: string) => void;
}

export function GuildSelectorLanding({ onSelectGuild }: GuildSelectorLandingProps) {
  const [guilds, setGuilds] = useState<GuildProfile[]>([]);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [slugInput, setSlugInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    document.title = 'WoW: Forever — Guild Raid Planner';
    let cancelled = false;
    fetchAllGuilds()
      .then((rows) => {
        if (!cancelled) {
          setGuilds(rows);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = canonicalizeGuildSlug(slugInput);
    if (!cleaned) return;
    onSelectGuild(cleaned);
  };

  const filteredGuilds = guilds.filter((g) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      g.name.toLowerCase().includes(q) ||
      g.id.toLowerCase().includes(q) ||
      g.serverName.toLowerCase().includes(q)
    );
  });

  return (
    <div className="flex min-h-screen flex-col bg-[#1e1f22] text-[#f2f3f5]">
      {/* Header */}
      <header className="border-b border-[#3f4147] bg-[#2b2d31]">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <GuildEmblem size={34} className="shrink-0" />
            <div>
              <h1 className="text-base font-bold tracking-tight text-[#f2f3f5]">
                Guild Raid Planner
              </h1>
              <p className="text-[11px] font-medium text-[#949ba4]">
                WoW: Forever · Multi-Guild Split &amp; Loot Command Center
              </p>
            </div>
          </div>

          <span className="hidden rounded border border-[#3f4147] bg-[#1e1f22] px-2.5 py-1 text-[11px] font-medium text-[#b5bac1] sm:inline-flex">
            {isSupabaseConfigured ? 'Cloud Sync Active' : 'Local Mode'}
          </span>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6">
        {/* Hero + Quick Jump */}
        <section className="rounded-lg border border-[#3f4147] bg-[#2b2d31] p-6">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-xl">
              <div className="inline-flex items-center gap-1.5 rounded border border-[#5865f2]/40 bg-[#5865f2]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#c9cdfb]">
                <Shield size={12} />
                Select a Guild Workspace
              </div>
              <h2 className="mt-2.5 text-xl font-bold tracking-tight text-[#f2f3f5] sm:text-2xl">
                Choose your guild to manage splits, buffs &amp; soft-reserves
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-[#b5bac1]">
                Each guild has its own isolated roster, officer passcode, Discord webhook,
                bench history, and Softres.it / Gargul workspace at{' '}
                <code className="rounded bg-[#1e1f22] px-1.5 py-0.5 font-mono text-[11px] text-[#dbdee1]">
                  /g/&lt;guild&gt;
                </code>
                .
              </p>
            </div>

            <form
              onSubmit={handleJumpSubmit}
              className="flex w-full shrink-0 flex-col gap-2 rounded-md border border-[#3f4147] bg-[#1e1f22] p-3 lg:w-80"
            >
              <label className="text-[11px] font-semibold text-[#b5bac1]">
                Direct Guild Slug
              </label>
              <div className="flex items-center gap-2">
                <div className="flex h-8 min-w-0 flex-1 items-center rounded border border-[#3f4147] bg-[#2b2d31] px-2.5 text-xs focus-within:border-[#5865f2]">
                  <span className="mr-1.5 shrink-0 whitespace-nowrap font-mono text-[#7c828d] select-none">
                    /g/
                  </span>
                  <input
                    type="text"
                    value={slugInput}
                    onChange={(e) => setSlugInput(e.target.value)}
                    placeholder="smiler or mediocre"
                    className="min-w-0 flex-1 bg-transparent text-xs text-[#f2f3f5] placeholder-[#7c828d] outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!slugInput.trim()}
                  className="inline-flex h-8 shrink-0 items-center gap-1 rounded bg-[#5865f2] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#4752c4] disabled:opacity-40"
                >
                  Open
                  <ArrowRight size={13} />
                </button>
              </div>
            </form>
          </div>
        </section>

        {/* Provisioned Guilds Directory */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users size={15} className="text-[#5865f2]" />
              <h3 className="text-sm font-bold text-[#f2f3f5]">
                Provisioned Guilds
              </h3>
              <span className="rounded bg-[#2b2d31] px-2 py-0.5 text-[11px] font-semibold text-[#b5bac1] tabular-nums">
                {guilds.length}
              </span>
            </div>

            {guilds.length > 3 && (
              <div className="relative w-full sm:w-64">
                <Search
                  size={13}
                  className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[#949ba4]"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter guilds..."
                  className="w-full rounded border border-[#3f4147] bg-[#2b2d31] py-1.5 pr-3 pl-8 text-xs text-[#f2f3f5] placeholder-[#7c828d] focus:border-[#5865f2] focus:outline-none"
                />
              </div>
            )}
          </div>

          {loading ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1].map((idx) => (
                <div
                  key={idx}
                  className="h-28 animate-pulse rounded-lg border border-[#3f4147] bg-[#2b2d31]/60 p-4"
                />
              ))}
            </div>
          ) : filteredGuilds.length === 0 ? (
            <div className="rounded-lg border border-[#3f4147] bg-[#2b2d31] px-4 py-8 text-center text-xs text-[#949ba4]">
              No matching guilds found.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredGuilds.map((guild) => {
                const routeSlug = getGuildRouteSlug(guild.id);
                const accentHex = /^#[0-9a-fA-F]{6}$/.test(guild.accentColor ?? '')
                  ? (guild.accentColor as string)
                  : '#5865f2';
                return (
                  <button
                    key={guild.id}
                    type="button"
                    onClick={() => onSelectGuild(routeSlug)}
                    style={{ borderTopColor: accentHex }}
                    className="group flex flex-col justify-between rounded-lg border border-[#3f4147] border-t-2 bg-[#2b2d31] p-4 text-left transition-all hover:border-[#5865f2] hover:bg-[#313338]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <GuildEmblem
                          size={34}
                          logoUrl={guild.logoUrl}
                          alt={`${guild.name} logo`}
                          className="shrink-0"
                        />
                        <div>
                          <div className="text-sm font-bold text-[#f2f3f5] group-hover:text-white">
                            {guild.name}
                          </div>
                          <div className="text-[11px] text-[#949ba4]">
                            {guild.serverName}
                          </div>
                        </div>
                      </div>
                      <span className="rounded border border-[#3f4147] bg-[#1e1f22] px-1.5 py-0.5 font-mono text-[10px] text-[#b5bac1]">
                        /g/{routeSlug}
                      </span>
                    </div>

                    {(guild.raidSchedule || guild.recruitmentStatus) && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                        {guild.raidSchedule && (
                          <span className="rounded border border-[#3f4147]/80 bg-[#1e1f22] px-1.5 py-0.5 text-[#dbdee1]">
                            {guild.raidSchedule}
                          </span>
                        )}
                        {guild.recruitmentStatus && (
                          <span
                            className={`rounded border px-1.5 py-0.5 font-semibold uppercase ${
                              guild.recruitmentStatus === 'open'
                                ? 'border-[#23a559]/40 bg-[#23a559]/15 text-[#6ee7a0]'
                                : guild.recruitmentStatus === 'selective'
                                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                                  : 'border-[#3f4147] bg-[#1e1f22] text-[#949ba4]'
                            }`}
                          >
                            {guild.recruitmentStatus}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="mt-4 flex items-center justify-between border-t border-[#3f4147]/70 pt-2.5 text-xs">
                      <span className="text-[#949ba4]">Read-only &amp; Officer Lock</span>
                      <span className="inline-flex items-center gap-1 font-semibold text-[#c9cdfb] group-hover:text-white">
                        Open Planner
                        <ArrowRight size={13} />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Feature Overview */}
        <section className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="rounded-lg border border-[#3f4147] bg-[#2b2d31] p-4">
            <div className="flex items-center gap-2 text-xs font-bold text-[#f2f3f5]">
              <LayoutGrid size={14} className="text-[#5865f2]" />
              10 / 20 / 40m Splits &amp; Synergy
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#949ba4]">
              Auto-balance splits, check WoW: Forever raid &amp; party buffs, spot
              smart party swap hints, and track fair bench rotation.
            </p>
          </div>
          <div className="rounded-lg border border-[#3f4147] bg-[#2b2d31] p-4">
            <div className="flex items-center gap-2 text-xs font-bold text-[#f2f3f5]">
              <Gavel size={14} className="text-amber-300" />
              Softres.it &amp; Gargul Split Ready
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#949ba4]">
              Import Raid Series Gargul/CSV sheets, view Bad-Luck bonus rolls,
              spot missing SRs, and export per-split <code>/gl sr</code> strings.
            </p>
          </div>
          <div className="rounded-lg border border-[#3f4147] bg-[#2b2d31] p-4">
            <div className="flex items-center gap-2 text-xs font-bold text-[#f2f3f5]">
              <Send size={14} className="text-[#23a559]" />
              Direct Discord Webhook Embeds
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#949ba4]">
              Store guild webhooks privately server-side and post crisp
              multi-column raid lineups and Soft-Res links straight to Discord.
            </p>
          </div>
        </section>
      </main>

      <footer className="mx-auto w-full max-w-5xl border-t border-[#3f4147]/70 px-4 py-3 text-center text-[11px] text-[#949ba4] sm:px-6">
        WoW: Forever · Guild Raid Planner · Admin-provisioned multi-guild workspaces
      </footer>
    </div>
  );
}
