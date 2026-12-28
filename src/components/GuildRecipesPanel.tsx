import {
  ChevronDown,
  ChevronRight,
  Hammer,
  RefreshCw,
  Search,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { WOW_CLASSES } from '../data/wowForever';
import { getProfessionShortName } from '../lib/professionsApi';
import type { CharacterProfession, Raider, WowClassId } from '../types';

export interface GuildRecipesPanelProps {
  professions: CharacterProfession[];
  raiders: Raider[];
  canEdit: boolean;
  syncing: boolean;
  syncMessage: string | null;
  syncError: string | null;
  onSyncProfessions: () => void;
  onSelectRaider?: (raider: Raider) => void;
}

type ViewMode = 'recipe' | 'crafter';

const MAX_RECIPES_DISPLAYED = 180;

function toMatchKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

interface ProfessionTheme {
  dot: string;
  badge: string;
  bar: string;
  activeRow: string;
}

function getProfessionTheme(professionName: string): ProfessionTheme {
  const key = professionName.trim().toLowerCase();
  switch (key) {
    case 'alchemy':
      return {
        dot: '#34d399',
        badge: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
        bar: 'bg-emerald-500',
        activeRow: 'border-emerald-500/60 bg-emerald-500/12 text-white',
      };
    case 'blacksmithing':
      return {
        dot: '#fbbf24',
        badge: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
        bar: 'bg-amber-500',
        activeRow: 'border-amber-500/60 bg-amber-500/12 text-white',
      };
    case 'enchanting':
      return {
        dot: '#c084fc',
        badge: 'border-purple-500/30 bg-purple-500/10 text-purple-300',
        bar: 'bg-purple-500',
        activeRow: 'border-purple-500/60 bg-purple-500/12 text-white',
      };
    case 'engineering':
      return {
        dot: '#38bdf8',
        badge: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
        bar: 'bg-sky-500',
        activeRow: 'border-sky-500/60 bg-sky-500/12 text-white',
      };
    case 'leatherworking':
      return {
        dot: '#fb923c',
        badge: 'border-orange-500/30 bg-orange-500/10 text-orange-300',
        bar: 'bg-orange-500',
        activeRow: 'border-orange-500/60 bg-orange-500/12 text-white',
      };
    case 'tailoring':
      return {
        dot: '#818cf8',
        badge: 'border-indigo-500/30 bg-indigo-500/10 text-indigo-300',
        bar: 'bg-indigo-500',
        activeRow: 'border-indigo-500/60 bg-indigo-500/12 text-white',
      };
    case 'herbalism':
      return {
        dot: '#a3e635',
        badge: 'border-lime-500/30 bg-lime-500/10 text-lime-300',
        bar: 'bg-lime-500',
        activeRow: 'border-lime-500/60 bg-lime-500/12 text-white',
      };
    case 'mining':
      return {
        dot: '#cbd5e1',
        badge: 'border-slate-400/30 bg-slate-400/10 text-slate-300',
        bar: 'bg-slate-400',
        activeRow: 'border-slate-400/60 bg-slate-400/12 text-white',
      };
    case 'skinning':
      return {
        dot: '#eab308',
        badge: 'border-yellow-500/30 bg-yellow-500/10 text-yellow-300',
        bar: 'bg-yellow-500',
        activeRow: 'border-yellow-500/60 bg-yellow-500/12 text-white',
      };
    default:
      return {
        dot: '#949ba4',
        badge: 'border-[#3f4147] bg-[#1e1f22] text-[#b5bac1]',
        bar: 'bg-[#5865f2]',
        activeRow: 'border-[#5865f2]/60 bg-[#5865f2]/15 text-white',
      };
  }
}

function formatLastSynced(professions: CharacterProfession[]): string | null {
  let latest = 0;
  for (const p of professions) {
    if (!p.syncedAt) continue;
    const ms = Date.parse(p.syncedAt);
    if (!Number.isNaN(ms) && ms > latest) latest = ms;
  }
  if (!latest) return null;
  const d = new Date(latest);
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function getClassColor(classId: WowClassId | null | undefined): string {
  if (!classId) return '#dbdee1';
  return WOW_CLASSES[classId]?.color ?? '#dbdee1';
}

interface SidebarProfessionItem {
  name: string;
  isPrimary: boolean;
  crafterCount: number;
  recipeCount: number;
}

interface AggregatedRecipeCrafter {
  characterKey: string;
  characterName: string;
  characterSlug: string;
  skillPoints: number;
  maxSkillPoints: number;
  raider: Raider | null;
}

interface AggregatedRecipeRow {
  key: string;
  recipeId: number;
  recipeName: string;
  professionId: number;
  professionName: string;
  isPrimary: boolean;
  crafters: AggregatedRecipeCrafter[];
}

interface AggregatedCrafter {
  key: string;
  characterName: string;
  characterSlug: string;
  raider: Raider | null;
  professions: Array<{
    professionId: number;
    professionName: string;
    isPrimary: boolean;
    skillPoints: number;
    maxSkillPoints: number;
  }>;
  recipes: Array<{
    key: string;
    name: string;
    professionName: string;
    professionId: number;
  }>;
  highestSkill: number;
}

export function GuildRecipesPanel({
  professions,
  raiders,
  canEdit,
  syncing,
  syncMessage,
  syncError,
  onSyncProfessions,
  onSelectRaider,
}: GuildRecipesPanelProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('recipe');
  const [selectedProfession, setSelectedProfession] = useState<string>('all');
  const [expandedRecipeKey, setExpandedRecipeKey] = useState<string | null>(null);
  const [expandedCrafterKey, setExpandedCrafterKey] = useState<string | null>(null);

  const lastSyncedLabel = useMemo(() => formatLastSynced(professions), [professions]);

  const raiderLookup = useMemo(() => {
    const byBnetId = new Map<number, Raider>();
    const byKey = new Map<string, Raider>();
    for (const r of raiders) {
      if (r.bnetCharacterId && r.bnetCharacterId > 0) {
        byBnetId.set(r.bnetCharacterId, r);
      }
      const key = toMatchKey(r.name);
      if (key && !byKey.has(key)) {
        byKey.set(key, r);
      }
    }
    return {
      find(prof: CharacterProfession): Raider | null {
        if (prof.bnetCharacterId > 0) {
          const hit = byBnetId.get(prof.bnetCharacterId);
          if (hit) return hit;
        }
        const slugKey = toMatchKey(prof.characterSlug);
        if (slugKey) {
          const hit = byKey.get(slugKey);
          if (hit) return hit;
        }
        const nameKey = toMatchKey(prof.characterName);
        if (nameKey) {
          const hit = byKey.get(nameKey);
          if (hit) return hit;
        }
        return null;
      },
    };
  }, [raiders]);

  // Sidebar profession stats (grouped into Primary Crafting & Secondary)
  const sidebarGroups = useMemo(() => {
    const byProf = new Map<
      string,
      {
        name: string;
        isPrimary: boolean;
        crafters: Set<string>;
        recipes: Set<string>;
      }
    >();
    const allPrimaryRecipes = new Set<string>();
    const allPrimaryCrafters = new Set<string>();

    for (const p of professions) {
      const name = p.professionName;
      let entry = byProf.get(name);
      if (!entry) {
        entry = {
          name,
          isPrimary: p.isPrimary,
          crafters: new Set(),
          recipes: new Set(),
        };
        byProf.set(name, entry);
      } else if (p.isPrimary) {
        entry.isPrimary = true;
      }
      const charKey = p.characterSlug || toMatchKey(p.characterName);
      entry.crafters.add(charKey);
      for (const r of p.knownRecipes) {
        entry.recipes.add(r.name.toLowerCase());
      }
      if (p.isPrimary) {
        allPrimaryCrafters.add(charKey);
        for (const r of p.knownRecipes) {
          allPrimaryRecipes.add(`${p.professionId}:${r.name.toLowerCase()}`);
        }
      }
    }

    const allItems: SidebarProfessionItem[] = Array.from(byProf.values()).map((e) => ({
      name: e.name,
      isPrimary: e.isPrimary,
      crafterCount: e.crafters.size,
      recipeCount: e.recipes.size,
    }));

    return {
      primary: allItems
        .filter((i) => i.isPrimary)
        .sort((a, b) => a.name.localeCompare(b.name)),
      secondary: allItems
        .filter((i) => !i.isPrimary)
        .sort((a, b) => a.name.localeCompare(b.name)),
      allPrimaryCrafterCount: allPrimaryCrafters.size,
      allPrimaryRecipeCount: allPrimaryRecipes.size,
    };
  }, [professions]);

  const scopedProfessions = useMemo(() => {
    if (selectedProfession === 'all') {
      return professions.filter((p) => p.isPrimary);
    }
    return professions.filter((p) => p.professionName === selectedProfession);
  }, [professions, selectedProfession]);

  const recipeRows = useMemo<AggregatedRecipeRow[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    const map = new Map<string, AggregatedRecipeRow>();

    for (const p of scopedProfessions) {
      const raider = raiderLookup.find(p);
      const charKey = p.characterSlug || toMatchKey(p.characterName);
      const charMatches =
        q.length > 0 &&
        (p.characterName.toLowerCase().includes(q) ||
          (raider?.alias && raider.alias.toLowerCase().includes(q)));

      for (const recipe of p.knownRecipes) {
        if (q.length > 0) {
          const recipeMatches =
            recipe.name.toLowerCase().includes(q) ||
            p.professionName.toLowerCase().includes(q);
          if (!recipeMatches && !charMatches) continue;
        }
        const key = `${p.professionId}:${recipe.name.toLowerCase()}`;
        let row = map.get(key);
        if (!row) {
          row = {
            key,
            recipeId: recipe.id,
            recipeName: recipe.name,
            professionId: p.professionId,
            professionName: p.professionName,
            isPrimary: p.isPrimary,
            crafters: [],
          };
          map.set(key, row);
        }
        if (!row.crafters.some((c) => c.characterKey === charKey)) {
          row.crafters.push({
            characterKey: charKey,
            characterName: raider?.name ?? p.characterName,
            characterSlug: p.characterSlug,
            skillPoints: p.skillPoints,
            maxSkillPoints: p.maxSkillPoints,
            raider,
          });
        }
      }
    }

    const rows = Array.from(map.values());
    for (const row of rows) {
      row.crafters.sort(
        (a, b) =>
          b.skillPoints - a.skillPoints ||
          a.characterName.localeCompare(b.characterName),
      );
    }
    rows.sort(
      (a, b) =>
        b.crafters.length - a.crafters.length ||
        a.recipeName.localeCompare(b.recipeName),
    );
    return rows;
  }, [raiderLookup, scopedProfessions, searchQuery]);

  const crafterRows = useMemo<AggregatedCrafter[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    const map = new Map<string, AggregatedCrafter>();

    for (const p of scopedProfessions) {
      const raider = raiderLookup.find(p);
      const charKey = p.characterSlug || toMatchKey(p.characterName);
      const nameMatches =
        q.length > 0 &&
        (p.characterName.toLowerCase().includes(q) ||
          (raider?.alias && raider.alias.toLowerCase().includes(q)) ||
          p.professionName.toLowerCase().includes(q));

      const matchingRecipes = q
        ? p.knownRecipes.filter(
            (r) => nameMatches || r.name.toLowerCase().includes(q),
          )
        : p.knownRecipes;

      if (q && !nameMatches && matchingRecipes.length === 0) continue;

      let entry = map.get(charKey);
      if (!entry) {
        entry = {
          key: charKey,
          characterName: raider?.name ?? p.characterName,
          characterSlug: p.characterSlug,
          raider,
          professions: [],
          recipes: [],
          highestSkill: 0,
        };
        map.set(charKey, entry);
      }

      if (!entry.professions.some((ep) => ep.professionId === p.professionId)) {
        entry.professions.push({
          professionId: p.professionId,
          professionName: p.professionName,
          isPrimary: p.isPrimary,
          skillPoints: p.skillPoints,
          maxSkillPoints: p.maxSkillPoints,
        });
      }
      if (p.skillPoints > entry.highestSkill) {
        entry.highestSkill = p.skillPoints;
      }

      for (const r of matchingRecipes) {
        entry.recipes.push({
          key: `${p.professionId}:${r.id}:${r.name}`,
          name: r.name,
          professionName: p.professionName,
          professionId: p.professionId,
        });
      }
    }

    const list = Array.from(map.values());
    for (const c of list) {
      c.professions.sort((a, b) => a.professionName.localeCompare(b.professionName));
      c.recipes.sort((a, b) => a.name.localeCompare(b.name));
    }
    list.sort(
      (a, b) =>
        b.highestSkill - a.highestSkill ||
        b.recipes.length - a.recipes.length ||
        a.characterName.localeCompare(b.characterName),
    );
    return list;
  }, [raiderLookup, scopedProfessions, searchQuery]);

  const displayedRecipes = recipeRows.slice(0, MAX_RECIPES_DISPLAYED);
  const activeHeading =
    selectedProfession === 'all' ? 'All Primary Professions' : selectedProfession;
  const activeTheme =
    selectedProfession === 'all' ? null : getProfessionTheme(selectedProfession);

  const handleSelectProfession = (name: string) => {
    setSelectedProfession(name);
    setExpandedRecipeKey(null);
    setExpandedCrafterKey(null);
  };

  if (professions.length === 0) {
    return (
      <div className="space-y-3">
        {syncMessage && (
          <div className="rounded-lg border border-[#23a559]/40 bg-[#23a559]/10 px-3 py-2 text-xs text-[#6ee7a0]">
            {syncMessage}
          </div>
        )}
        {syncError && (
          <div className="rounded-lg border border-[#f23f42]/40 bg-[#f23f42]/10 px-3 py-2 text-xs text-[#fda4af]">
            {syncError}
          </div>
        )}
        <div className="rounded-xl border border-dashed border-[#3f4147] bg-[#2b2d31]/60 p-10 text-center">
          <Hammer size={28} className="mx-auto mb-2.5 text-[#5865f2]" />
          <p className="text-sm font-semibold text-[#f2f3f5]">
            No professions synced yet
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs text-[#949ba4]">
            Professions and known recipes sync automatically every hour from Battle.net.
            {canEdit ? ' You can also run a manual sync right now.' : ''}
          </p>
          {canEdit && (
            <button
              type="button"
              disabled={syncing}
              onClick={onSyncProfessions}
              className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-[#5865f2] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#4752c4] disabled:opacity-50"
            >
              <RefreshCw size={13} className={syncing ? 'animate-spin' : ''} />
              {syncing ? 'Syncing Professions...' : 'Sync Professions'}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {syncMessage && (
        <div className="rounded-lg border border-[#23a559]/40 bg-[#23a559]/10 px-3 py-2 text-xs text-[#6ee7a0]">
          {syncMessage}
        </div>
      )}
      {syncError && (
        <div className="rounded-lg border border-[#f23f42]/40 bg-[#f23f42]/10 px-3 py-2 text-xs text-[#fda4af]">
          {syncError}
        </div>
      )}

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        {/* Left Profession Sidebar (desktop vertical list, mobile horizontal scroll) */}
        <aside className="shrink-0 lg:w-64">
          <div className="rounded-xl border border-[#3f4147] bg-[#2b2d31] p-2.5">
            <div className="mb-1.5 hidden items-center justify-between px-2 pt-0.5 lg:flex">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#949ba4]">
                Professions
              </span>
              {lastSyncedLabel && (
                <span className="text-[10px] text-[#7c828d]">{lastSyncedLabel}</span>
              )}
            </div>

            <div className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-x-visible lg:pb-0">
              <button
                type="button"
                onClick={() => handleSelectProfession('all')}
                className={`flex shrink-0 items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors lg:w-full ${
                  selectedProfession === 'all'
                    ? 'border-[#5865f2]/60 bg-[#5865f2]/15 font-semibold text-white'
                    : 'border-transparent text-[#b5bac1] hover:bg-[#313338] hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[#5865f2]" />
                  <span className="truncate">All Primary</span>
                </span>
                <span className="shrink-0 rounded-full bg-black/25 px-1.5 py-0.5 text-[10px] tabular-nums text-[#b5bac1]">
                  {sidebarGroups.allPrimaryRecipeCount}
                </span>
              </button>

              {sidebarGroups.primary.length > 0 && (
                <>
                  <div className="hidden px-2 pt-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#7c828d] lg:block">
                    Primary Crafting
                  </div>
                  {sidebarGroups.primary.map((item) => {
                    const theme = getProfessionTheme(item.name);
                    const isActive = selectedProfession === item.name;
                    return (
                      <button
                        key={item.name}
                        type="button"
                        onClick={() => handleSelectProfession(item.name)}
                        className={`flex shrink-0 items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors lg:w-full ${
                          isActive
                            ? `${theme.activeRow} font-semibold`
                            : 'border-transparent text-[#b5bac1] hover:bg-[#313338] hover:text-white'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: theme.dot }}
                          />
                          <span className="truncate">{item.name}</span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1 text-[10px] tabular-nums text-[#949ba4]">
                          <span title={`${item.crafterCount} guild crafters`}>
                            {item.crafterCount}c
                          </span>
                          <span className="text-[#5a5e66]">·</span>
                          <span
                            className="rounded-full bg-black/25 px-1.5 py-0.5 text-[#dbdee1]"
                            title={`${item.recipeCount} unique recipes`}
                          >
                            {item.recipeCount}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </>
              )}

              {sidebarGroups.secondary.length > 0 && (
                <>
                  <div className="hidden px-2 pt-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#7c828d] lg:block">
                    Secondary
                  </div>
                  {sidebarGroups.secondary.map((item) => {
                    const theme = getProfessionTheme(item.name);
                    const isActive = selectedProfession === item.name;
                    return (
                      <button
                        key={item.name}
                        type="button"
                        onClick={() => handleSelectProfession(item.name)}
                        className={`flex shrink-0 items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors lg:w-full ${
                          isActive
                            ? `${theme.activeRow} font-semibold`
                            : 'border-transparent text-[#949ba4] hover:bg-[#313338] hover:text-white'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: theme.dot }}
                          />
                          <span className="truncate">{item.name}</span>
                        </span>
                        <span className="shrink-0 rounded-full bg-black/25 px-1.5 py-0.5 text-[10px] tabular-nums text-[#949ba4]">
                          {item.recipeCount}
                        </span>
                      </button>
                    );
                  })}
                </>
              )}
            </div>
          </div>
        </aside>

        {/* Main Right Workspace */}
        <section className="min-w-0 flex-1 space-y-3">
          {/* Header & Controls Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#3f4147] bg-[#2b2d31] px-4 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: activeTheme?.dot ?? '#5865f2' }}
              />
              <h3 className="truncate text-sm font-bold text-[#f2f3f5]">
                {activeHeading}
              </h3>
              <span className="shrink-0 rounded-full border border-[#3f4147] bg-[#1e1f22] px-2 py-0.5 text-[10px] font-medium tabular-nums text-[#b5bac1]">
                {viewMode === 'recipe'
                  ? `${recipeRows.length} recipes`
                  : `${crafterRows.length} crafters`}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[210px] flex-1 sm:w-64 sm:flex-none">
                <Search
                  size={13}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#949ba4]"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search recipe or crafter..."
                  className="w-full rounded-lg border border-[#3f4147] bg-[#1e1f22] py-1.5 pl-8 pr-7 text-xs text-[#f2f3f5] placeholder-[#7c828d] focus:border-[#5865f2] focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-[#949ba4] hover:text-white"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>

              <div className="inline-flex rounded-lg border border-[#3f4147] bg-[#1e1f22] p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setViewMode('recipe')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition-colors ${
                    viewMode === 'recipe'
                      ? 'bg-[#5865f2] text-white'
                      : 'text-[#949ba4] hover:text-white'
                  }`}
                >
                  <Hammer size={11} />
                  By Recipe
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('crafter')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition-colors ${
                    viewMode === 'crafter'
                      ? 'bg-[#5865f2] text-white'
                      : 'text-[#949ba4] hover:text-white'
                  }`}
                >
                  <Users size={11} />
                  By Crafter
                </button>
              </div>

              {canEdit && (
                <button
                  type="button"
                  disabled={syncing}
                  onClick={onSyncProfessions}
                  title="Refresh professions & known recipes from Battle.net"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#3f4147] bg-[#1e1f22] px-2.5 py-1.5 text-xs font-medium text-[#dbdee1] hover:border-[#5865f2]/60 hover:text-white disabled:opacity-50"
                >
                  <RefreshCw size={12} className={syncing ? 'animate-spin' : ''} />
                  {syncing ? 'Syncing...' : 'Sync'}
                </button>
              )}
            </div>
          </div>

          {/* BY RECIPE VIEW — clean expandable table (no cluttered name wall) */}
          {viewMode === 'recipe' ? (
            <div className="overflow-hidden rounded-xl border border-[#3f4147] bg-[#2b2d31]">
              {recipeRows.length === 0 ? (
                <div className="p-10 text-center text-xs text-[#949ba4]">
                  No recipes match your current search.
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-[#3f4147] bg-[#1e1f22] px-4 py-2 text-[10px] font-semibold uppercase tracking-wider text-[#949ba4]">
                    <span>Recipe / Pattern</span>
                    <span className="pr-5 text-right">Guild Crafters</span>
                  </div>

                  <div className="max-h-[640px] divide-y divide-[#3f4147]/50 overflow-y-auto">
                    {displayedRecipes.map((row) => {
                      const isExpanded = expandedRecipeKey === row.key;
                      const theme = getProfessionTheme(row.professionName);
                      const crafterCount = row.crafters.length;

                      return (
                        <div key={row.key}>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedRecipeKey(isExpanded ? null : row.key)
                            }
                            className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors ${
                              isExpanded
                                ? 'bg-[#313338]'
                                : 'hover:bg-[#313338]/70'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              {isExpanded ? (
                                <ChevronDown
                                  size={14}
                                  className="shrink-0 text-[#8ea1e1]"
                                />
                              ) : (
                                <ChevronRight
                                  size={14}
                                  className="shrink-0 text-[#7c828d]"
                                />
                              )}
                              <span className="truncate text-[13px] font-medium text-[#f2f3f5]">
                                {row.recipeName}
                              </span>
                              {selectedProfession === 'all' && (
                                <span
                                  className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-medium ${theme.badge}`}
                                >
                                  {getProfessionShortName(row.professionName)}
                                </span>
                              )}
                            </div>

                            <div className="flex shrink-0 items-center gap-2">
                              <span className="rounded-full border border-[#3f4147] bg-[#1e1f22] px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-[#dbdee1]">
                                {crafterCount}{' '}
                                {crafterCount === 1 ? 'crafter' : 'crafters'}
                              </span>
                            </div>
                          </button>

                          {isExpanded && (
                            <div className="border-t border-[#3f4147]/40 bg-[#1e1f22]/85 px-4 py-3 pl-10">
                              <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[#949ba4]">
                                Who can craft {row.recipeName}
                              </div>
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                                {row.crafters.map((crafter) => {
                                  const pct =
                                    crafter.maxSkillPoints > 0
                                      ? Math.min(
                                          100,
                                          Math.round(
                                            (crafter.skillPoints /
                                              crafter.maxSkillPoints) *
                                              100,
                                          ),
                                        )
                                      : 0;
                                  const clickable = Boolean(
                                    crafter.raider && onSelectRaider,
                                  );

                                  return (
                                    <button
                                      key={crafter.characterKey}
                                      type="button"
                                      disabled={!clickable}
                                      onClick={() => {
                                        if (crafter.raider && onSelectRaider) {
                                          onSelectRaider(crafter.raider);
                                        }
                                      }}
                                      className={`flex items-center justify-between gap-3 rounded-lg border border-[#3f4147] bg-[#2b2d31] px-3 py-2 text-left transition-colors ${
                                        clickable
                                          ? 'hover:border-[#5865f2]/60 hover:bg-[#313338]'
                                          : 'cursor-default'
                                      }`}
                                    >
                                      <div className="min-w-0 flex-1">
                                        <div
                                          className="truncate text-xs font-semibold"
                                          style={{
                                            color: getClassColor(
                                              crafter.raider?.classId,
                                            ),
                                          }}
                                        >
                                          {crafter.characterName}
                                        </div>
                                        <div className="mt-1 flex items-center gap-2">
                                          <div className="h-1 flex-1 overflow-hidden rounded-full bg-[#1e1f22]">
                                            <div
                                              className={`h-full rounded-full ${
                                                pct >= 100
                                                  ? 'bg-[#23a559]'
                                                  : theme.bar
                                              }`}
                                              style={{ width: `${pct}%` }}
                                            />
                                          </div>
                                          <span className="shrink-0 text-[10px] tabular-nums text-[#949ba4]">
                                            {crafter.skillPoints}/
                                            {crafter.maxSkillPoints}
                                          </span>
                                        </div>
                                      </div>
                                      {clickable && (
                                        <UserRound
                                          size={13}
                                          className="shrink-0 text-[#7c828d]"
                                        />
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {recipeRows.length > MAX_RECIPES_DISPLAYED && (
                    <div className="border-t border-[#3f4147] bg-[#1e1f22] px-4 py-2 text-center text-[11px] text-[#949ba4]">
                      Showing first {MAX_RECIPES_DISPLAYED} of{' '}
                      {recipeRows.length} recipes — use the search box or pick a
                      profession on the left to narrow results.
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            /* BY CRAFTER VIEW — clean accordion cards with aligned 2-col recipe list */
            <div className="space-y-2">
              {crafterRows.length === 0 ? (
                <div className="rounded-xl border border-[#3f4147] bg-[#2b2d31] p-10 text-center text-xs text-[#949ba4]">
                  No crafters match your current search.
                </div>
              ) : (
                crafterRows.map((crafter) => {
                  const isOpen =
                    expandedCrafterKey === crafter.key ||
                    searchQuery.trim().length > 0;
                  const clickable = Boolean(crafter.raider && onSelectRaider);

                  return (
                    <div
                      key={crafter.key}
                      className="overflow-hidden rounded-xl border border-[#3f4147] bg-[#2b2d31]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-[#313338]/70">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedCrafterKey(
                              expandedCrafterKey === crafter.key
                                ? null
                                : crafter.key,
                            )
                          }
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                        >
                          {isOpen ? (
                            <ChevronDown
                              size={14}
                              className="shrink-0 text-[#8ea1e1]"
                            />
                          ) : (
                            <ChevronRight
                              size={14}
                              className="shrink-0 text-[#7c828d]"
                            />
                          )}
                          <span
                            className="truncate text-sm font-bold"
                            style={{
                              color: getClassColor(crafter.raider?.classId),
                            }}
                          >
                            {crafter.characterName}
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {crafter.professions.map((ep) => {
                              const theme = getProfessionTheme(ep.professionName);
                              return (
                                <span
                                  key={ep.professionId}
                                  className={`rounded border px-2 py-0.5 text-[11px] font-medium tabular-nums ${theme.badge}`}
                                >
                                  {ep.professionName} {ep.skillPoints}/
                                  {ep.maxSkillPoints}
                                </span>
                              );
                            })}
                          </div>
                        </button>

                        <div className="flex shrink-0 items-center gap-2">
                          <span className="rounded-full bg-[#1e1f22] px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-[#b5bac1]">
                            {crafter.recipes.length} recipes
                          </span>
                          {clickable && (
                            <button
                              type="button"
                              onClick={() => {
                                if (crafter.raider && onSelectRaider) {
                                  onSelectRaider(crafter.raider);
                                }
                              }}
                              className="rounded-md border border-[#3f4147] bg-[#1e1f22] px-2 py-1 text-[11px] font-medium text-[#dbdee1] hover:border-[#5865f2]/60 hover:text-white"
                            >
                              Profile
                            </button>
                          )}
                        </div>
                      </div>

                      {isOpen && (
                        <div className="border-t border-[#3f4147] bg-[#1e1f22]">
                          {crafter.recipes.length === 0 ? (
                            <div className="px-4 py-5 text-center text-xs text-[#949ba4]">
                              No known recipes synced yet.
                            </div>
                          ) : (
                            <ul className="grid max-h-72 grid-cols-1 divide-y divide-[#3f4147]/35 overflow-y-auto sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-3">
                              {crafter.recipes.map((recipe, idx) => {
                                const theme = getProfessionTheme(
                                  recipe.professionName,
                                );
                                return (
                                  <li
                                    key={recipe.key}
                                    className={`flex items-center justify-between gap-2 px-4 py-1.5 text-xs text-[#dbdee1] hover:bg-[#2b2d31]/70 ${
                                      idx >= 3
                                        ? 'lg:border-t lg:border-[#3f4147]/35'
                                        : ''
                                    } ${
                                      idx >= 2
                                        ? 'sm:border-t sm:border-[#3f4147]/35'
                                        : ''
                                    }`}
                                  >
                                    <span className="flex min-w-0 items-center gap-2">
                                      <span
                                        className="h-1.5 w-1.5 shrink-0 rounded-full"
                                        style={{ backgroundColor: theme.dot }}
                                      />
                                      <span className="truncate">
                                        {recipe.name}
                                      </span>
                                    </span>
                                    {selectedProfession === 'all' && (
                                      <span className="shrink-0 text-[10px] text-[#7c828d]">
                                        {getProfessionShortName(
                                          recipe.professionName,
                                        )}
                                      </span>
                                    )}
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
