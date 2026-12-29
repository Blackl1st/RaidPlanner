import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Gavel,
  Hammer,
  LayoutGrid,
  Network,
  Search,
  Sparkles,
  Users,
  Zap,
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
    document.title = 'Guild Raid Planner — WoW: Forever';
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
    <div className="flex min-h-screen flex-col bg-[#141517] text-[#f2f3f5]">
      {/* Minimal Glass Navbar */}
      <header className="sticky top-0 z-20 border-b border-white/[0.06] bg-[#141517]/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <GuildEmblem size={32} className="shrink-0" />
            <div className="flex items-baseline gap-2">
              <span className="text-[15px] font-bold tracking-tight text-white">
                Guild Raid Planner
              </span>
              <span className="hidden text-[11px] font-medium text-[#949ba4] sm:inline">
                WoW: Forever
              </span>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#23a559]/35 bg-[#23a559]/10 px-2.5 py-1 text-[11px] font-medium text-[#6ee7a0]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#23a559] shadow-[0_0_8px_#23a559]" />
            {isSupabaseConfigured ? 'Cloud Sync Active' : 'Local Mode'}
          </span>
        </div>
      </header>

      {/* Hybrid Hero: Option A Hyjal Art + Option B Floating Preview Cards */}
      <section className="relative overflow-hidden border-b border-white/[0.06]">
        {/* Full-bleed Hyjal War Room artwork */}
        <img
          src="/images/hero-hyjal.jpg"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-right opacity-55"
        />
        {/* Smooth readability gradients blending cleanly into #141517 */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#141517] via-[#141517]/85 to-[#141517]/35"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#141517] via-transparent to-[#141517]/60"
        />

        <div className="relative mx-auto grid max-w-6xl grid-cols-1 items-center gap-10 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-12 lg:py-24">
          {/* Left: Bold Headline & Frosted /g/ Quick Jump */}
          <div className="space-y-5">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-[11px] font-medium text-[#dbdee1] backdrop-blur-sm">
              <Zap size={12} className="text-[#06b6d4]" />
              WoW: Forever · Multi-Guild Command Center
            </div>

            <h1 className="text-3xl font-extrabold leading-[1.08] tracking-tight text-white sm:text-5xl">
              Plan splits, master soft-reserves, lead every raid.
            </h1>

            <p className="max-w-xl text-sm leading-relaxed text-[#b5bac1] sm:text-[15px]">
              Coordinate rosters, automate Tuesday soft-reserve rollovers with Bad Luck Protection,
              queue guild crafts, and sync Raid-Helper, Gargul &amp; WarcraftLogs from one unified
              war room.
            </p>

            {/* Frosted-Glass /g/ Quick-Jump Bar */}
            <form
              onSubmit={handleJumpSubmit}
              className="flex max-w-lg flex-col gap-2 rounded-xl border border-white/10 bg-[#1e1f22]/75 p-2 shadow-2xl backdrop-blur-md sm:flex-row sm:items-center"
            >
              <div className="flex h-10 min-w-0 flex-1 items-center rounded-lg border border-white/[0.08] bg-[#141517]/80 px-3 text-sm focus-within:border-[#5865f2]/80">
                <span className="mr-1.5 shrink-0 font-mono text-xs text-[#7c828d] select-none">
                  /g/
                </span>
                <input
                  type="text"
                  value={slugInput}
                  onChange={(e) => setSlugInput(e.target.value)}
                  placeholder="enter-guild-slug"
                  className="min-w-0 flex-1 bg-transparent text-xs text-white placeholder-[#7c828d] outline-none sm:text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={!slugInput.trim()}
                className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#5865f2] px-4 text-xs font-semibold text-white shadow-[0_0_24px_rgba(88,101,242,0.4)] transition-all hover:bg-[#4752c4] disabled:opacity-45 sm:text-sm"
              >
                Open Guild
                <ArrowRight size={14} />
              </button>
            </form>

            {/* Quick-select guild chips */}
            {guilds.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs">
                <span className="text-[#949ba4]">Quick select:</span>
                {guilds.slice(0, 4).map((g) => {
                  const routeSlug = getGuildRouteSlug(g.id);
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => onSelectGuild(routeSlug)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#1e1f22]/70 px-3 py-1 text-[11px] font-semibold text-[#dbdee1] backdrop-blur-sm transition-colors hover:border-[#5865f2]/70 hover:bg-[#2b2d31] hover:text-white"
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{
                          backgroundColor: /^#[0-9a-fA-F]{6}$/.test(g.accentColor ?? '')
                            ? (g.accentColor as string)
                            : '#5865f2',
                        }}
                      />
                      {g.name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: Option B Floating Glassmorphic Preview Cards */}
          <div className="hidden flex-col gap-3.5 lg:flex">
            {/* Card 1: Raid Draft & Buff Check */}
            <div className="rounded-xl border border-white/10 bg-[#1e1f22]/75 p-4 shadow-2xl backdrop-blur-md">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#23a559]/40 bg-[#23a559]/15 text-[#6ee7a0]">
                    <CheckCircle2 size={18} />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-white">
                      Raid Draft · Buff Check
                    </div>
                    <div className="text-[11px] text-[#949ba4]">
                      20/20 Ready · 100% Buffs · WCL Balanced
                    </div>
                  </div>
                </div>
                <span className="rounded-full border border-[#23a559]/35 bg-[#23a559]/15 px-2.5 py-0.5 text-[10px] font-semibold text-[#6ee7a0]">
                  Optimal
                </span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {[
                  ['Tanks', '2/2'],
                  ['Healers', '4/4'],
                  ['DPS', '14/14'],
                ].map(([label, val]) => (
                  <div
                    key={label}
                    className="flex items-center justify-between rounded-md border border-white/[0.06] bg-[#141517]/75 px-2.5 py-1.5 text-[11px]"
                  >
                    <span className="text-[#949ba4]">{label}</span>
                    <span className="font-bold tabular-nums text-white">{val}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Card 2: Weekly Soft-Res (slightly offset right) */}
            <div className="ml-8 rounded-xl border border-white/10 bg-[#1e1f22]/75 p-4 shadow-2xl backdrop-blur-md">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-purple-500/40 bg-purple-500/15 text-purple-300">
                    <Sparkles size={17} />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-white">
                      Weekly Soft-Res &amp; BLP
                    </div>
                    <div className="text-[11px] text-[#949ba4]">
                      Hyjal Summit · Auto Rollover · +20 BLP Top
                    </div>
                  </div>
                </div>
                <span className="rounded-full border border-[#5865f2]/40 bg-[#5865f2]/20 px-2.5 py-0.5 text-[10px] font-semibold text-[#c9cdfb]">
                  SR Open
                </span>
              </div>
            </div>

            {/* Card 3: Discord Craft Request */}
            <div className="ml-4 rounded-xl border border-white/10 bg-[#1e1f22]/75 p-4 shadow-2xl backdrop-blur-md">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#06b6d4]/40 bg-[#06b6d4]/15 text-[#67e8f9]">
                    <Hammer size={17} />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-white">
                      Discord Craft Request
                    </div>
                    <div className="text-[11px] text-[#949ba4]">
                      @mention · Crusader Enchant · Mats Ready
                    </div>
                  </div>
                </div>
                <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-amber-300">
                  Queued
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-12 px-4 py-10 sm:px-6 sm:py-12">
        {/* Active Guilds Directory */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Users size={16} className="text-[#5865f2]" />
              <h2 className="text-lg font-bold tracking-tight text-white">
                Active Guilds
              </h2>
              <span className="rounded-full border border-white/10 bg-[#1e1f22] px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-[#b5bac1]">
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
                  className="w-full rounded-lg border border-white/10 bg-[#1e1f22] py-1.5 pr-3 pl-8 text-xs text-white placeholder-[#7c828d] focus:border-[#5865f2] focus:outline-none"
                />
              </div>
            )}
          </div>

          {loading ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {[0, 1].map((idx) => (
                <div
                  key={idx}
                  className="h-36 animate-pulse rounded-xl border border-white/[0.06] bg-[#1e1f22]/70 p-5"
                />
              ))}
            </div>
          ) : filteredGuilds.length === 0 ? (
            <div className="rounded-xl border border-white/[0.06] bg-[#1e1f22] px-4 py-10 text-center text-xs text-[#949ba4]">
              No matching guilds found.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
                    className="group relative flex flex-col justify-between overflow-hidden rounded-xl border border-white/[0.08] border-t-2 bg-[#1e1f22]/90 p-5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-white/20 hover:bg-[#23252a] hover:shadow-[0_14px_34px_rgba(0,0,0,0.45)]"
                  >
                    {/* Subtle accent top glow */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-0 h-16 opacity-15 transition-opacity group-hover:opacity-25"
                      style={{
                        background: `linear-gradient(to bottom, ${accentHex}, transparent)`,
                      }}
                    />

                    <div className="relative flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3.5">
                        <GuildEmblem
                          size={44}
                          logoUrl={guild.logoUrl}
                          alt={`${guild.name} logo`}
                          className="shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="truncate text-base font-bold text-white">
                            {guild.name}
                          </div>
                          <div className="flex items-center gap-2 font-mono text-[11px] text-[#949ba4]">
                            <span>/g/{routeSlug}</span>
                            <span className="text-[#4e5058]">·</span>
                            <span className="font-sans">{guild.serverName}</span>
                          </div>
                        </div>
                      </div>
                      <ArrowUpRight
                        size={17}
                        className="shrink-0 text-[#7c828d] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-white"
                      />
                    </div>

                    <div className="relative mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        {guild.raidSchedule ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.08] bg-[#141517]/80 px-2.5 py-0.5 text-[#dbdee1]">
                            <Clock size={11} style={{ color: accentHex }} />
                            {guild.raidSchedule}
                          </span>
                        ) : (
                          <span className="rounded-full border border-white/[0.06] bg-[#141517]/60 px-2.5 py-0.5 text-[#949ba4]">
                            Read-only &amp; Officer Lock
                          </span>
                        )}
                        {guild.recruitmentStatus && (
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                              guild.recruitmentStatus === 'open'
                                ? 'border-[#23a559]/40 bg-[#23a559]/15 text-[#6ee7a0]'
                                : guild.recruitmentStatus === 'selective'
                                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                                  : 'border-white/10 bg-[#141517] text-[#949ba4]'
                            }`}
                          >
                            Recruiting: {guild.recruitmentStatus}
                          </span>
                        )}
                      </div>

                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#c9cdfb] group-hover:text-white">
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

        {/* 4-Column Feature Strip */}
        <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-white/[0.07] bg-[#1e1f22]/80 p-5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#5865f2]/35 bg-[#5865f2]/15 text-[#c9cdfb]">
              <LayoutGrid size={17} />
            </div>
            <h3 className="mt-3.5 text-sm font-bold text-white">
              10/20/40m Splits &amp; Buffs
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#949ba4]">
              Auto-balance splits by signups, missing raid buffs, and WarcraftLogs Best Perf. Avg
              with instant party swap hints.
            </p>
          </div>

          <div className="rounded-xl border border-white/[0.07] bg-[#1e1f22]/80 p-5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-purple-500/35 bg-purple-500/15 text-purple-300">
              <Gavel size={17} />
            </div>
            <h3 className="mt-3.5 text-sm font-bold text-white">
              Auto Soft-Res &amp; BLP
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#949ba4]">
              Automated Tuesday rollover, boss contention dry-streaks, Gargul import/export, and
              transparent Bad Luck Protection.
            </p>
          </div>

          <div className="rounded-xl border border-white/[0.07] bg-[#1e1f22]/80 p-5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#06b6d4]/35 bg-[#06b6d4]/15 text-[#67e8f9]">
              <Hammer size={17} />
            </div>
            <h3 className="mt-3.5 text-sm font-bold text-white">
              Crafting &amp; Request Queue
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#949ba4]">
              Searchable guild professions &amp; known recipes, private personal pins, and Discord
              craft requests with selective @pings.
            </p>
          </div>

          <div className="rounded-xl border border-white/[0.07] bg-[#1e1f22]/80 p-5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#23a559]/35 bg-[#23a559]/15 text-[#6ee7a0]">
              <Network size={17} />
            </div>
            <h3 className="mt-3.5 text-sm font-bold text-white">
              WCL, Raid-Helper &amp; Gargul
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#949ba4]">
              Hourly Battle.net roster &amp; enchant audits, Raid-Helper auto-drafts, planned
              absences, and separate Discord webhooks.
            </p>
          </div>
        </section>
      </main>

      {/* Minimal Footer */}
      <footer className="border-t border-white/[0.06] py-5">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 text-[11px] text-[#7c828d] sm:px-6">
          <span>Guild Raid Planner · WoW: Forever Command Center</span>
          <span>Battle.net OAuth · Cloud Sync · Multi-Guild Isolated</span>
        </div>
      </footer>
    </div>
  );
}
