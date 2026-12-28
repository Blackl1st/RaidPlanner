import { Hammer, RefreshCw, Search, Users } from 'lucide-react';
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

const MAX_RECIPES_DISPLAYED = 150;
const INITIAL_CRAFTER_RECIPES = 12;

function toMatchKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function getProfessionBadgeStyle(professionName: string): string {
  const key = professionName.trim().toLowerCase();
  switch (key) {
    case 'alchemy':
      return 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300';
    case 'blacksmithing':
      return 'border-amber-500/35 bg-amber-500/12 text-amber-300';
    case 'enchanting':
      return 'border-purple-500/35 bg-purple-500/12 text-purple-300';
    case 'engineering':
      return 'border-sky-500/35 bg-sky-500/12 text-sky-300';
    case 'leatherworking':
      return 'border-orange-500/35 bg-orange-500/12 text-orange-300';
    case 'tailoring':
      return 'border-indigo-500/35 bg-indigo-500/12 text-indigo-300';
    case 'herbalism':
      return 'border-lime-500/35 bg-lime-500/12 text-lime-300';
    case 'mining':
      return 'border-slate-400/35 bg-slate-400/12 text-slate-300';
    case 'skinning':
      return 'border-yellow-600/35 bg-yellow-600/12 text-yellow-300';
    default:
      return 'border-[#3f4147] bg-[#1e1f22] text-[#b5bac1]';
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
  bnetCharacterId: number;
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
  totalRecipeCount: number;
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
  const [professionFilter, setProfessionFilter] = useState<string>('all');
  const [primaryOnly, setPrimaryOnly] = useState<boolean>(true);
  const [expandedCrafters, setExpandedCrafters] = useState<Record<string, boolean>>({});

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

  const professionOptions = useMemo(() => {
    const set = new Set<string>();
    for (const p of professions) {
      if (primaryOnly && !p.isPrimary) continue;
      if (p.professionName) set.add(p.professionName);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [primaryOnly, professions]);

  const effectiveProfessionFilter = useMemo(() => {
    if (professionFilter === 'all') return 'all';
    return professionOptions.includes(professionFilter) ? professionFilter : 'all';
  }, [professionFilter, professionOptions]);

  const filteredProfessions = useMemo(() => {
    return professions.filter((p) => {
      if (primaryOnly && !p.isPrimary) return false;
      if (
        effectiveProfessionFilter !== 'all' &&
        p.professionName !== effectiveProfessionFilter
      ) {
        return false;
      }
      return true;
    });
  }, [effectiveProfessionFilter, primaryOnly, professions]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const aggregatedRecipes = useMemo<AggregatedRecipeRow[]>(() => {
    const recipeMap = new Map<string, AggregatedRecipeRow & { crafterMap: Map<string, AggregatedRecipeCrafter> }>();

    for (const prof of filteredProfessions) {
      const raider = raiderLookup.find(prof);
      const characterKey =
        prof.bnetCharacterId > 0
          ? `id:${prof.bnetCharacterId}`
          : `slug:${toMatchKey(prof.characterSlug || prof.characterName)}`;

      const matchesCharacterOrProf =
        !normalizedQuery ||
        prof.characterName.toLowerCase().includes(normalizedQuery) ||
        prof.professionName.toLowerCase().includes(normalizedQuery) ||
        Boolean(raider?.alias && raider.alias.toLowerCase().includes(normalizedQuery));

      for (const recipe of prof.knownRecipes) {
        if (!recipe.name) continue;
        if (
          normalizedQuery &&
          !matchesCharacterOrProf &&
          !recipe.name.toLowerCase().includes(normalizedQuery)
        ) {
          continue;
        }

        const rKey = `${prof.professionId || prof.professionName.toLowerCase()}::${recipe.name.trim().toLowerCase()}`;
        let entry = recipeMap.get(rKey);
        if (!entry) {
          entry = {
            key: rKey,
            recipeId: recipe.id,
            recipeName: recipe.name,
            professionId: prof.professionId,
            professionName: prof.professionName,
            isPrimary: prof.isPrimary,
            crafters: [],
            crafterMap: new Map(),
          };
          recipeMap.set(rKey, entry);
        }

        const existing = entry.crafterMap.get(characterKey);
        if (!existing || prof.skillPoints > existing.skillPoints) {
          entry.crafterMap.set(characterKey, {
            characterKey,
            characterName: prof.characterName,
            characterSlug: prof.characterSlug,
            skillPoints: prof.skillPoints,
            maxSkillPoints: prof.maxSkillPoints,
            raider,
          });
        }
      }
    }

    const result: AggregatedRecipeRow[] = [];
    for (const entry of recipeMap.values()) {
      const crafters = Array.from(entry.crafterMap.values()).sort(
        (a, b) =>
          b.skillPoints - a.skillPoints ||
          a.characterName.localeCompare(b.characterName),
      );
      result.push({
        key: entry.key,
        recipeId: entry.recipeId,
        recipeName: entry.recipeName,
        professionId: entry.professionId,
        professionName: entry.professionName,
        isPrimary: entry.isPrimary,
        crafters,
      });
    }

    return result.sort(
      (a, b) =>
        b.crafters.length - a.crafters.length ||
        a.recipeName.localeCompare(b.recipeName),
    );
  }, [filteredProfessions, normalizedQuery, raiderLookup]);

  const displayedRecipes = useMemo(
    () => aggregatedRecipes.slice(0, MAX_RECIPES_DISPLAYED),
    [aggregatedRecipes],
  );

  const aggregatedCrafters = useMemo<AggregatedCrafter[]>(() => {
    const crafterMap = new Map<string, AggregatedCrafter & { seenRecipes: Set<string> }>();

    for (const prof of filteredProfessions) {
      const raider = raiderLookup.find(prof);
      const characterKey =
        prof.bnetCharacterId > 0
          ? `id:${prof.bnetCharacterId}`
          : `slug:${toMatchKey(prof.characterSlug || prof.characterName)}`;

      const matchesCharacterOrProf =
        !normalizedQuery ||
        prof.characterName.toLowerCase().includes(normalizedQuery) ||
        prof.professionName.toLowerCase().includes(normalizedQuery) ||
        Boolean(raider?.alias && raider.alias.toLowerCase().includes(normalizedQuery));

      const matchingRecipes = prof.knownRecipes.filter((r) => {
        if (!r.name) return false;
        if (!normalizedQuery || matchesCharacterOrProf) return true;
        return r.name.toLowerCase().includes(normalizedQuery);
      });

      if (normalizedQuery && !matchesCharacterOrProf && matchingRecipes.length === 0) {
        continue;
      }

      let crafter = crafterMap.get(characterKey);
      if (!crafter) {
        crafter = {
          key: characterKey,
          characterName: prof.characterName,
          characterSlug: prof.characterSlug,
          bnetCharacterId: prof.bnetCharacterId,
          raider,
          professions: [],
          recipes: [],
          totalRecipeCount: 0,
          seenRecipes: new Set(),
        };
        crafterMap.set(characterKey, crafter);
      }

      const existingProf = crafter.professions.find(
        (p) => p.professionId === prof.professionId,
      );
      if (!existingProf) {
        crafter.professions.push({
          professionId: prof.professionId,
          professionName: prof.professionName,
          isPrimary: prof.isPrimary,
          skillPoints: prof.skillPoints,
          maxSkillPoints: prof.maxSkillPoints,
        });
      }

      crafter.totalRecipeCount += matchingRecipes.length;

      for (const r of matchingRecipes) {
        const recKey = `${prof.professionId}::${r.name.trim().toLowerCase()}`;
        if (crafter.seenRecipes.has(recKey)) continue;
        crafter.seenRecipes.add(recKey);
        crafter.recipes.push({
          key: recKey,
          name: r.name,
          professionName: prof.professionName,
          professionId: prof.professionId,
        });
      }
    }

    return Array.from(crafterMap.values())
      .map((c) => {
        c.professions.sort((a, b) => {
          if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
          return a.professionName.localeCompare(b.professionName);
        });
        c.recipes.sort((a, b) => a.name.localeCompare(b.name));
        return {
          key: c.key,
          characterName: c.characterName,
          characterSlug: c.characterSlug,
          bnetCharacterId: c.bnetCharacterId,
          raider: c.raider,
          professions: c.professions,
          recipes: c.recipes,
          totalRecipeCount: c.recipes.length,
        };
      })
      .sort((a, b) => a.characterName.localeCompare(b.characterName));
  }, [filteredProfessions, normalizedQuery, raiderLookup]);

  const lastSyncedLabel = useMemo(() => formatLastSynced(professions), [professions]);

  const toggleExpandCrafter = (key: string) => {
    setExpandedCrafters((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  return (
    <div className="space-y-4">
      {/* Top Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#3f4147] bg-[#2b2d31] p-3">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          {/* Search Input */}
          <div className="relative min-w-[240px] flex-1 max-w-md">
            <Search
              size={13}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#949ba4]"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search recipe, pattern, or crafter... (e.g. Crusader, Flask of the Titans)"
              className="w-full rounded border border-[#3f4147] bg-[#1e1f22] py-1.5 pl-8 pr-2.5 text-xs text-[#f2f3f5] placeholder-[#949ba4] focus:border-[#5865f2] focus:outline-none"
            />
          </div>

          {/* View Toggle */}
          <div className="inline-flex overflow-hidden rounded border border-[#3f4147] bg-[#1e1f22] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('recipe')}
              className={`rounded-sm px-2.5 py-1 font-medium transition-colors ${
                viewMode === 'recipe'
                  ? 'bg-[#5865f2] text-white'
                  : 'text-[#b5bac1] hover:text-[#f2f3f5]'
              }`}
            >
              By Recipe
            </button>
            <button
              type="button"
              onClick={() => setViewMode('crafter')}
              className={`rounded-sm px-2.5 py-1 font-medium transition-colors ${
                viewMode === 'crafter'
                  ? 'bg-[#5865f2] text-white'
                  : 'text-[#b5bac1] hover:text-[#f2f3f5]'
              }`}
            >
              By Crafter
            </button>
          </div>

          {/* Profession Filter Dropdown */}
          <select
            value={effectiveProfessionFilter}
            onChange={(e) => setProfessionFilter(e.target.value)}
            style={{ colorScheme: 'dark' }}
            className="rounded border border-[#3f4147] bg-[#1e1f22] px-2.5 py-1.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
          >
            <option value="all">All Professions</option>
            {professionOptions.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>

          {/* Primary Only Toggle */}
          <button
            type="button"
            onClick={() => setPrimaryOnly((prev) => !prev)}
            className={`rounded border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              primaryOnly
                ? 'border-[#5865f2]/60 bg-[#5865f2]/20 text-[#c9cdfb]'
                : 'border-[#3f4147] bg-[#1e1f22] text-[#949ba4] hover:text-[#dbdee1]'
            }`}
          >
            Primary Only
          </button>
        </div>

        <div className="flex items-center gap-3">
          {professions.length > 0 && (
            <div className="hidden items-center gap-2 text-[11px] text-[#949ba4] sm:flex">
              <span>
                <strong className="text-[#f2f3f5]">{aggregatedRecipes.length}</strong>{' '}
                recipe{aggregatedRecipes.length === 1 ? '' : 's'} ·{' '}
                <strong className="text-[#f2f3f5]">{aggregatedCrafters.length}</strong>{' '}
                crafter{aggregatedCrafters.length === 1 ? '' : 's'}
              </span>
              {lastSyncedLabel && (
                <span className="text-[#7c828d]">· Synced {lastSyncedLabel}</span>
              )}
            </div>
          )}

          {canEdit && (
            <button
              type="button"
              disabled={syncing}
              onClick={onSyncProfessions}
              className="inline-flex items-center gap-1.5 rounded bg-[#5865f2] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#4752c4] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <RefreshCw size={13} className={syncing ? 'animate-spin' : ''} />
              {syncing ? 'Syncing...' : 'Sync Professions'}
            </button>
          )}
        </div>
      </div>

      {/* Feedback Banners */}
      {syncMessage && (
        <div className="rounded-md border border-[#23a559]/45 bg-[#23a559]/10 px-3 py-2 text-xs text-[#86efac]">
          {syncMessage}
        </div>
      )}
      {syncError && (
        <div className="rounded-md border border-[#f23f42]/45 bg-[#f23f42]/10 px-3 py-2 text-xs text-[#fda4af]">
          {syncError}
        </div>
      )}

      {/* Empty State: No professions synced yet */}
      {professions.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#3f4147] bg-[#2b2d31]/60 p-10 text-center text-xs text-[#949ba4]">
          <Hammer size={24} className="mx-auto mb-2 text-[#5865f2]" />
          <p className="font-semibold text-[#dbdee1]">No guild professions synced yet</p>
          <p className="mx-auto mt-1 max-w-md">
            Professions and known recipes sync automatically hourly with Battle.net.
            {canEdit
              ? ' As an officer, you can click Sync Professions above to pull guild crafting recipes right away.'
              : ' An officer can trigger a manual sync at any time to populate this list immediately.'}
          </p>
        </div>
      ) : viewMode === 'recipe' ? (
        /* By Recipe View */
        aggregatedRecipes.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#3f4147] bg-[#2b2d31]/60 p-10 text-center text-xs text-[#949ba4]">
            <Search size={22} className="mx-auto mb-2 text-[#7c828d]" />
            <p className="font-semibold text-[#dbdee1]">No matching recipes found</p>
            <p className="mt-1">
              Try clearing your search, changing the profession filter, or turning off{' '}
              <strong>Primary Only</strong> to include Cooking, Fishing, and First Aid.
            </p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-lg border border-[#3f4147] bg-[#2b2d31]">
            <div className="hidden grid-cols-[minmax(200px,1.4fr)_110px_80px_minmax(220px,2fr)] items-center gap-3 border-b border-[#3f4147] bg-[#1e1f22] px-3.5 py-2 text-[11px] font-semibold uppercase tracking-wide text-[#949ba4] md:grid">
              <span>Recipe</span>
              <span>Profession</span>
              <span className="text-center">Crafters</span>
              <span>Known By</span>
            </div>

            <div className="divide-y divide-[#3f4147]/60">
              {displayedRecipes.map((row) => (
                <div
                  key={row.key}
                  className="grid grid-cols-1 items-center gap-2 px-3.5 py-2.5 text-xs hover:bg-[#313338]/70 md:grid-cols-[minmax(200px,1.4fr)_110px_80px_minmax(220px,2fr)] md:gap-3"
                >
                  <div className="flex flex-wrap items-center gap-2 md:block">
                    <span className="font-semibold text-[#f2f3f5]">{row.recipeName}</span>
                    <span
                      title={row.professionName}
                      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold md:hidden ${getProfessionBadgeStyle(row.professionName)}`}
                    >
                      {getProfessionShortName(row.professionName)}
                    </span>
                  </div>

                  <div className="hidden md:flex">
                    <span
                      title={row.professionName}
                      className={`inline-flex items-center rounded border px-2 py-0.5 text-[10px] font-semibold ${getProfessionBadgeStyle(row.professionName)}`}
                    >
                      {getProfessionShortName(row.professionName)}
                    </span>
                  </div>

                  <div className="hidden items-center justify-center md:flex">
                    <span className="inline-flex min-w-[28px] items-center justify-center rounded-full border border-[#3f4147] bg-[#1e1f22] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[#dbdee1]">
                      {row.crafters.length}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {row.crafters.map((crafter) => {
                      const classColor = getClassColor(crafter.raider?.classId);
                      const isClickable = Boolean(crafter.raider && onSelectRaider);
                      if (isClickable && crafter.raider && onSelectRaider) {
                        const targetRaider = crafter.raider;
                        return (
                          <button
                            key={`${row.key}-${crafter.characterKey}`}
                            type="button"
                            onClick={() => onSelectRaider(targetRaider)}
                            className="inline-flex items-center gap-1 rounded border border-[#3f4147] bg-[#1e1f22] px-2 py-0.5 text-[11px] font-medium transition-colors hover:border-[#5865f2]/60 hover:bg-[#2b2d31]"
                            title={`View ${crafter.characterName} (${crafter.skillPoints}/${crafter.maxSkillPoints})`}
                          >
                            <span style={{ color: classColor }}>
                              {crafter.characterName}
                            </span>
                            <span className="text-[10px] tabular-nums text-[#7c828d]">
                              · {crafter.skillPoints}
                            </span>
                          </button>
                        );
                      }
                      return (
                        <span
                          key={`${row.key}-${crafter.characterKey}`}
                          className="inline-flex items-center gap-1 rounded border border-[#3f4147]/80 bg-[#1e1f22]/80 px-2 py-0.5 text-[11px] font-medium"
                          title={`${crafter.characterName} (${crafter.skillPoints}/${crafter.maxSkillPoints})`}
                        >
                          <span style={{ color: classColor }}>
                            {crafter.characterName}
                          </span>
                          <span className="text-[10px] tabular-nums text-[#7c828d]">
                            · {crafter.skillPoints}
                          </span>
                        </span>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {aggregatedRecipes.length > MAX_RECIPES_DISPLAYED && (
              <div className="border-t border-[#3f4147] bg-[#1e1f22] px-3.5 py-2 text-center text-[11px] text-[#949ba4]">
                Showing first {MAX_RECIPES_DISPLAYED} of {aggregatedRecipes.length}{' '}
                recipes — refine your search
              </div>
            )}
          </div>
        )
      ) : /* By Crafter View */
      aggregatedCrafters.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#3f4147] bg-[#2b2d31]/60 p-10 text-center text-xs text-[#949ba4]">
          <Users size={22} className="mx-auto mb-2 text-[#7c828d]" />
          <p className="font-semibold text-[#dbdee1]">No matching crafters found</p>
          <p className="mt-1">
            Try clearing your search, changing the profession filter, or turning off{' '}
            <strong>Primary Only</strong>.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {aggregatedCrafters.map((crafter) => {
            const classColor = getClassColor(crafter.raider?.classId);
            const isClickable = Boolean(crafter.raider && onSelectRaider);
            const isExpanded = Boolean(expandedCrafters[crafter.key]);
            const shouldLimit = !normalizedQuery && !isExpanded;
            const visibleRecipes = shouldLimit
              ? crafter.recipes.slice(0, INITIAL_CRAFTER_RECIPES)
              : crafter.recipes;
            const remainingCount = crafter.recipes.length - visibleRecipes.length;

            return (
              <div
                key={crafter.key}
                className="flex flex-col gap-2.5 rounded-lg border border-[#3f4147] bg-[#2b2d31] p-3.5"
              >
                {/* Crafter Header */}
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {isClickable && crafter.raider && onSelectRaider ? (
                      <button
                        type="button"
                        onClick={() => onSelectRaider(crafter.raider!)}
                        className="text-sm font-bold hover:underline"
                        style={{ color: classColor }}
                      >
                        {crafter.characterName}
                      </button>
                    ) : (
                      <span
                        className="text-sm font-bold"
                        style={{ color: classColor }}
                      >
                        {crafter.characterName}
                      </span>
                    )}
                    <span className="text-[11px] text-[#949ba4]">
                      {crafter.totalRecipeCount}{' '}
                      {normalizedQuery ? 'matching ' : ''}recipe
                      {crafter.totalRecipeCount === 1 ? '' : 's'}
                    </span>
                  </div>

                  {/* Profession Progress Pills */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {crafter.professions.map((p) => {
                      const pct =
                        p.maxSkillPoints > 0
                          ? Math.min(
                              100,
                              Math.round((p.skillPoints / p.maxSkillPoints) * 100),
                            )
                          : 0;
                      return (
                        <div
                          key={`${crafter.key}-${p.professionId}`}
                          className="flex items-center gap-1.5 rounded border border-[#3f4147] bg-[#1e1f22] px-2 py-0.5 text-[10px]"
                          title={`${p.professionName}: ${p.skillPoints}/${p.maxSkillPoints}`}
                        >
                          <span className="font-semibold text-[#dbdee1]">
                            {getProfessionShortName(p.professionName)}
                          </span>
                          <div className="h-1.5 w-10 overflow-hidden rounded-full bg-[#2b2d31]">
                            <div
                              className={`h-full rounded-full ${
                                pct >= 100 ? 'bg-[#23a559]' : 'bg-[#5865f2]'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="tabular-nums text-[#949ba4]">
                            {p.skillPoints}/{p.maxSkillPoints}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Recipe Tags */}
                {crafter.recipes.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {visibleRecipes.map((r) => (
                      <span
                        key={`${crafter.key}-${r.key}`}
                        title={r.professionName}
                        className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] ${getProfessionBadgeStyle(r.professionName)}`}
                      >
                        {r.name}
                      </span>
                    ))}
                    {remainingCount > 0 && (
                      <button
                        type="button"
                        onClick={() => toggleExpandCrafter(crafter.key)}
                        className="rounded border border-[#3f4147] bg-[#1e1f22] px-2 py-0.5 text-[10px] font-semibold text-[#b5bac1] hover:border-[#5865f2]/60 hover:text-[#f2f3f5]"
                      >
                        +{remainingCount} more
                      </button>
                    )}
                    {!normalizedQuery &&
                      isExpanded &&
                      crafter.recipes.length > INITIAL_CRAFTER_RECIPES && (
                        <button
                          type="button"
                          onClick={() => toggleExpandCrafter(crafter.key)}
                          className="rounded border border-[#3f4147] bg-[#1e1f22] px-2 py-0.5 text-[10px] font-semibold text-[#949ba4] hover:text-[#f2f3f5]"
                        >
                          Show less
                        </button>
                      )}
                  </div>
                ) : (
                  <p className="text-[11px] italic text-[#7c828d]">
                    No learned recipes synced for this profession.
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
