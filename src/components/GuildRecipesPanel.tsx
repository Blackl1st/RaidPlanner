import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Hammer,
  Inbox,
  Lock,
  Pin,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  UserRound,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { WOW_CLASSES } from '../data/wowForever';
import {
  invokeCraftDiscordPost,
  rpcSubmitCraftRequest,
  rpcUpdateCraftRequestStatus,
} from '../lib/communityApi';
import {
  fetchRecipeDetail,
  getProfessionShortName,
  type RecipeDetail,
} from '../lib/professionsApi';
import type {
  BnetGuildStatus,
  CharacterProfession,
  CraftRequest,
  CraftRequestStatus,
  DiscordUserLink,
  PinnedRecipe,
  Raider,
  WowClassId,
} from '../types';

export interface GuildRecipesPanelProps {
  professions: CharacterProfession[];
  raiders: Raider[];
  canEdit: boolean;
  syncing: boolean;
  syncMessage: string | null;
  syncError: string | null;
  onSyncProfessions: () => void;
  onSelectRaider?: (raider: Raider) => void;
  craftRequests?: CraftRequest[];
  discordLinks?: DiscordUserLink[];
  pinnedRecipes?: PinnedRecipe[];
  onTogglePin?: (recipe: PinnedRecipe) => void;
  bnetStatus?: BnetGuildStatus | null;
  guildId?: string;
  officerPasscode?: string;
  onCraftRequestsUpdated?: () => Promise<void> | void;
}

type ViewMode = 'recipe' | 'crafter';
type QueueFilter = 'active' | CraftRequestStatus;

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
        badge: 'border-[#2d2f36] bg-[#141517] text-[#b5bac1]',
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

function formatShortTimestamp(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return '';
  return new Date(ms).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function getRequestStatusMeta(status: CraftRequestStatus): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'open':
      return {
        label: 'Open',
        className: 'border-[#5865f2]/40 bg-[#5865f2]/15 text-[#c9cdfb]',
      };
    case 'claimed':
      return {
        label: 'Claimed',
        className: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
      };
    case 'completed':
      return {
        label: 'Completed',
        className: 'border-[#23a559]/40 bg-[#23a559]/15 text-[#6ee7a0]',
      };
    case 'cancelled':
      return {
        label: 'Cancelled',
        className: 'border-[#2d2f36] bg-[#141517] text-[#949ba4]',
      };
  }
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
  craftRequests = [],
  discordLinks = [],
  pinnedRecipes = [],
  onTogglePin,
  bnetStatus = null,
  guildId,
  officerPasscode = '',
  onCraftRequestsUpdated,
}: GuildRecipesPanelProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('recipe');
  const [selectedProfession, setSelectedProfession] = useState<string>('all');
  const [expandedRecipeKey, setExpandedRecipeKey] = useState<string | null>(null);
  const [expandedCrafterKey, setExpandedCrafterKey] = useState<string | null>(null);

  // Craft request modal state
  const [requestModalRecipe, setRequestModalRecipe] =
    useState<AggregatedRecipeRow | null>(null);
  const [reqMatsReady, setReqMatsReady] = useState(true);
  const [reqNote, setReqNote] = useState('');
  const [reqCharId, setReqCharId] = useState<string>('');
  const [selectedMentionIds, setSelectedMentionIds] = useState<string[]>([]);
  const [reqSubmitting, setReqSubmitting] = useState(false);
  const [reqError, setReqError] = useState<string | null>(null);

  // Craft queue state
  const [queueFilter, setQueueFilter] = useState<QueueFilter>('active');
  const [queueBusyId, setQueueBusyId] = useState<string | null>(null);
  const [queueMessage, setQueueMessage] = useState<string | null>(null);

  // On-demand Blizzard recipe detail cache (reagents / mats + crafted item ID)
  const [recipeDetails, setRecipeDetails] = useState<Record<number, RecipeDetail | null>>({});
  const [loadingRecipeIds, setLoadingRecipeIds] = useState<Record<number, boolean>>({});

  const ensureRecipeDetail = (recipeId: number) => {
    if (!Number.isInteger(recipeId) || recipeId <= 0) return;
    if (recipeId in recipeDetails || loadingRecipeIds[recipeId]) return;
    setLoadingRecipeIds((prev) => ({ ...prev, [recipeId]: true }));
    void fetchRecipeDetail(recipeId)
      .then((detail) => {
        setRecipeDetails((prev) => ({ ...prev, [recipeId]: detail }));
      })
      .finally(() => {
        setLoadingRecipeIds((prev) => ({ ...prev, [recipeId]: false }));
      });
  };
  const [queueError, setQueueError] = useState<string | null>(null);

  const lastSyncedLabel = useMemo(() => formatLastSynced(professions), [professions]);

  const activeRequestCount = useMemo(
    () =>
      craftRequests.filter(
        (r) => r.status === 'open' || r.status === 'claimed',
      ).length,
    [craftRequests],
  );

  const queueCounts = useMemo(() => {
    const counts = {
      active: 0,
      open: 0,
      claimed: 0,
      completed: 0,
      cancelled: 0,
    };
    for (const r of craftRequests) {
      counts[r.status] += 1;
      if (r.status === 'open' || r.status === 'claimed') {
        counts.active += 1;
      }
    }
    return counts;
  }, [craftRequests]);

  const filteredQueueRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return craftRequests.filter((r) => {
      if (queueFilter === 'active') {
        if (r.status !== 'open' && r.status !== 'claimed') return false;
      } else if (r.status !== queueFilter) {
        return false;
      }
      if (
        selectedProfession !== 'all' &&
        r.professionName.toLowerCase() !== selectedProfession.toLowerCase()
      ) {
        return false;
      }
      if (q) {
        return (
          r.recipeName.toLowerCase().includes(q) ||
          r.professionName.toLowerCase().includes(q) ||
          r.requesterName.toLowerCase().includes(q) ||
          (r.note?.toLowerCase().includes(q) ?? false) ||
          (r.claimedByName?.toLowerCase().includes(q) ?? false)
        );
      }
      return true;
    });
  }, [craftRequests, queueFilter, searchQuery, selectedProfession]);

  const discordLinkLookup = useMemo(() => {
    const byRaiderId = new Map<string, DiscordUserLink>();
    for (const link of discordLinks) {
      if (link.raider_id && link.discord_user_id) {
        byRaiderId.set(link.raider_id, link);
      }
    }
    const byRootId = new Map<string, DiscordUserLink>();
    for (const r of raiders) {
      const rootId = r.mainId || r.id;
      const direct = byRaiderId.get(r.id);
      if (direct && (!byRootId.has(rootId) || r.id === rootId)) {
        byRootId.set(rootId, direct);
      }
    }
    return (raider: Raider | null): DiscordUserLink | null => {
      if (!raider) return null;
      return (
        byRaiderId.get(raider.id) ??
        (raider.mainId ? byRaiderId.get(raider.mainId) : undefined) ??
        byRootId.get(raider.mainId || raider.id) ??
        null
      );
    };
  }, [discordLinks, raiders]);

  const modalCrafterMentions = useMemo(() => {
    if (!requestModalRecipe) {
      return {
        linked: [] as Array<{
          discordUserId: string;
          discordName: string | null;
          characterNames: string[];
          classId: WowClassId | null;
        }>,
        unlinked: [] as Array<{
          characterKey: string;
          characterName: string;
          classId: WowClassId | null;
        }>,
      };
    }

    const linkedByDiscordId = new Map<
      string,
      {
        discordUserId: string;
        discordName: string | null;
        characterNames: string[];
        classId: WowClassId | null;
      }
    >();
    const unlinked: Array<{
      characterKey: string;
      characterName: string;
      classId: WowClassId | null;
    }> = [];

    for (const crafter of requestModalRecipe.crafters) {
      const link = discordLinkLookup(crafter.raider);
      if (link && /^\d{5,32}$/.test(link.discord_user_id)) {
        const existing = linkedByDiscordId.get(link.discord_user_id);
        if (existing) {
          if (!existing.characterNames.includes(crafter.characterName)) {
            existing.characterNames.push(crafter.characterName);
          }
        } else {
          linkedByDiscordId.set(link.discord_user_id, {
            discordUserId: link.discord_user_id,
            discordName: link.discord_name ?? null,
            characterNames: [crafter.characterName],
            classId: crafter.raider?.classId ?? null,
          });
        }
      } else {
        unlinked.push({
          characterKey: crafter.characterKey,
          characterName: crafter.characterName,
          classId: crafter.raider?.classId ?? null,
        });
      }
    }

    return {
      linked: Array.from(linkedByDiscordId.values()),
      unlinked,
    };
  }, [requestModalRecipe, discordLinkLookup]);

  const bnetChars = bnetStatus?.matching_characters ?? [];
  const defaultBnetChar = bnetChars[0] ?? null;

  const openRequestModal = (row: AggregatedRecipeRow) => {
    setRequestModalRecipe(row);
    if (row.recipeId > 0) ensureRecipeDetail(row.recipeId);
    setReqMatsReady(true);
    setReqNote('');
    setReqError(null);
    setReqCharId(
      defaultBnetChar ? String(defaultBnetChar.bnet_character_id) : '',
    );

    const uniqueLinkedIds = new Set<string>();
    for (const crafter of row.crafters) {
      const link = discordLinkLookup(crafter.raider);
      if (link && /^\d{5,32}$/.test(link.discord_user_id)) {
        uniqueLinkedIds.add(link.discord_user_id);
      }
    }
    setSelectedMentionIds(
      uniqueLinkedIds.size > 0 && uniqueLinkedIds.size <= 3
        ? Array.from(uniqueLinkedIds)
        : [],
    );
  };

  const toggleMentionId = (discordUserId: string) => {
    setSelectedMentionIds((prev) =>
      prev.includes(discordUserId)
        ? prev.filter((id) => id !== discordUserId)
        : prev.length >= 10
          ? prev
          : [...prev, discordUserId],
    );
  };

  const closeRequestModal = () => {
    if (reqSubmitting) return;
    setRequestModalRecipe(null);
    setSelectedMentionIds([]);
    setReqError(null);
  };

  const handleSubmitCraftRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!guildId || !requestModalRecipe || !bnetStatus?.linked || bnetChars.length === 0) return;

    const chosenChar =
      bnetChars.find((c) => String(c.bnet_character_id) === reqCharId) ??
      defaultBnetChar;

    setReqSubmitting(true);
    setReqError(null);
    setQueueMessage(null);
    setQueueError(null);

    try {
      const newRequestId = await rpcSubmitCraftRequest({
        guildId,
        recipeId:
          requestModalRecipe.recipeId > 0
            ? requestModalRecipe.recipeId
            : null,
        recipeName: requestModalRecipe.recipeName,
        professionName: requestModalRecipe.professionName,
        matsReady: reqMatsReady,
        note: reqNote.trim() || undefined,
        requesterBnetCharId: chosenChar?.bnet_character_id ?? null,
        requesterName:
          chosenChar?.display_name ?? bnetStatus.battletag ?? undefined,
        mentionDiscordIds:
          selectedMentionIds.length > 0 ? selectedMentionIds : undefined,
      });
      if (newRequestId) {
        void invokeCraftDiscordPost({
          action: 'post',
          requestId: newRequestId,
          mentionDiscordIds:
            selectedMentionIds.length > 0 ? selectedMentionIds : undefined,
        });
      }
      await onCraftRequestsUpdated?.();
      setQueueMessage(
        `Craft request submitted for ${requestModalRecipe.recipeName}.`,
      );
      setRequestModalRecipe(null);
      setSelectedMentionIds([]);
      setReqNote('');
    } catch (err) {
      setReqError(
        err instanceof Error
          ? err.message
          : 'Failed to submit craft request.',
      );
    } finally {
      setReqSubmitting(false);
    }
  };

  const handleUpdateRequestStatus = async (
    request: CraftRequest,
    status: CraftRequestStatus,
  ) => {
    if (!guildId) return;
    setQueueBusyId(request.id);
    setQueueError(null);
    setQueueMessage(null);
    try {
      await rpcUpdateCraftRequestStatus({
        guildId,
        passcode: officerPasscode,
        requestId: request.id,
        status,
        actorName:
          defaultBnetChar?.display_name ?? bnetStatus?.battletag ?? undefined,
      });
      void invokeCraftDiscordPost({
        action: 'sync_message',
        requestId: request.id,
      });
      await onCraftRequestsUpdated?.();
    } catch (err) {
      setQueueError(
        err instanceof Error
          ? err.message
          : 'Failed to update craft request status.',
      );
    } finally {
      setQueueBusyId(null);
    }
  };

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
  const pinnedKeySet = useMemo(
    () => new Set(pinnedRecipes.map((p) => p.recipeKey)),
    [pinnedRecipes],
  );
  const allRecipeByKey = useMemo(() => {
    const map = new Map<string, AggregatedRecipeRow>();
    for (const p of professions) {
      const raider = raiderLookup.find(p);
      const charKey = p.characterSlug || toMatchKey(p.characterName);
      for (const recipe of p.knownRecipes) {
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
    return map;
  }, [professions, raiderLookup]);
  const activeHeading =
    selectedProfession === 'all' ? 'All Primary Professions' : selectedProfession;
  const activeTheme =
    selectedProfession === 'all' ? null : getProfessionTheme(selectedProfession);

  const handleSelectProfession = (name: string) => {
    setSelectedProfession(name);
    setExpandedRecipeKey(null);
    setExpandedCrafterKey(null);
  };

  if (professions.length === 0 && craftRequests.length === 0) {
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
        <div className="rounded-xl border border-dashed border-[#2d2f36] bg-[#1e1f22]/60 p-10 text-center">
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
      {queueMessage && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-[#23a559]/40 bg-[#23a559]/10 px-3 py-2 text-xs text-[#6ee7a0]">
          <span>{queueMessage}</span>
          <button
            type="button"
            onClick={() => setQueueMessage(null)}
            aria-label="Dismiss notification"
            className="rounded p-0.5 text-[#6ee7a0]/80 hover:text-white"
          >
            <X size={12} />
          </button>
        </div>
      )}
      {queueError && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-[#f23f42]/40 bg-[#f23f42]/10 px-3 py-2 text-xs text-[#fda4af]">
          <span>{queueError}</span>
          <button
            type="button"
            onClick={() => setQueueError(null)}
            aria-label="Dismiss error"
            className="rounded p-0.5 text-[#fda4af]/80 hover:text-white"
          >
            <X size={12} />
          </button>
        </div>
      )}

      <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-4 lg:flex-row lg:items-start">
        {/* Left Profession Sidebar (desktop vertical list, mobile horizontal scroll) */}
        <aside className="shrink-0 lg:w-56">
          <div className="rounded-xl border border-[#2d2f36] bg-[#1e1f22] p-2.5">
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
                    : 'border-transparent text-[#b5bac1] hover:bg-[#25272d] hover:text-white'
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
                            : 'border-transparent text-[#b5bac1] hover:bg-[#25272d] hover:text-white'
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
                            : 'border-transparent text-[#949ba4] hover:bg-[#25272d] hover:text-white'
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
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#2d2f36] bg-[#1e1f22] px-4 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: activeTheme?.dot ?? '#5865f2' }}
              />
              <h3 className="truncate text-sm font-bold text-[#f2f3f5]">
                {activeHeading}
              </h3>
              <span className="shrink-0 rounded-full border border-[#2d2f36] bg-[#141517] px-2 py-0.5 text-[10px] font-medium tabular-nums text-[#b5bac1]">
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
                  className="w-full rounded-lg border border-[#2d2f36] bg-[#141517] py-1.5 pl-8 pr-7 text-xs text-[#f2f3f5] placeholder-[#7c828d] focus:border-[#5865f2] focus:outline-none"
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

              <div className="inline-flex rounded-lg border border-[#2d2f36] bg-[#141517] p-0.5 text-[11px] font-semibold">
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
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#2d2f36] bg-[#141517] px-2.5 py-1.5 text-xs font-medium text-[#dbdee1] hover:border-[#5865f2]/60 hover:text-white disabled:opacity-50"
                >
                  <RefreshCw size={12} className={syncing ? 'animate-spin' : ''} />
                  {syncing ? 'Syncing...' : 'Sync'}
                </button>
              )}
            </div>
          </div>

          {/* PRIVATE PINNED RECIPES STRIP */}
          {viewMode === 'recipe' && onTogglePin && pinnedRecipes.length > 0 && (
            <div className="rounded-xl border border-amber-500/30 bg-[#1e1f22] p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  <Pin size={12} />
                  My Pinned Crafts
                  <span className="rounded-full bg-amber-500/20 px-1.5 py-0 text-[10px] font-bold tabular-nums">
                    {pinnedRecipes.length}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] text-[#949ba4]">
                  <Lock size={10} />
                  {bnetStatus?.linked ? 'Only visible to you · Synced' : 'Only visible to you · This device'}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 xl:grid-cols-3">
                {pinnedRecipes.map((pin) => {
                  const row = allRecipeByKey.get(pin.recipeKey) ?? {
                    key: pin.recipeKey,
                    recipeId: 0,
                    recipeName: pin.recipeName,
                    professionId: 0,
                    professionName: pin.professionName,
                    isPrimary: true,
                    crafters: [],
                  };
                  const theme = getProfessionTheme(pin.professionName);
                  return (
                    <div
                      key={pin.recipeKey}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#2d2f36] bg-[#141517] px-2.5 py-1.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold text-[#f2f3f5]">
                          {pin.recipeName}
                        </div>
                        <div className="flex items-center gap-1.5 text-[10px] text-[#949ba4]">
                          <span className={`rounded border px-1 py-0 ${theme.badge}`}>
                            {getProfessionShortName(pin.professionName)}
                          </span>
                          <span className="tabular-nums">
                            {row.crafters.length} crafter{row.crafters.length === 1 ? '' : 's'}
                          </span>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={!guildId}
                          onClick={() => openRequestModal(row)}
                          className="rounded-md border border-amber-500/45 bg-amber-500/15 px-2 py-1 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-40"
                          title={`Request ${pin.recipeName}`}
                        >
                          Request
                        </button>
                        <button
                          type="button"
                          onClick={() => onTogglePin(pin)}
                          className="rounded p-1 text-[#949ba4] hover:bg-[#25272d] hover:text-white"
                          title="Unpin recipe"
                          aria-label={`Unpin ${pin.recipeName}`}
                        >
                          <X size={12} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* BY RECIPE VIEW — clean expandable table (no cluttered name wall) */}
          {viewMode === 'recipe' ? (
            <div className="overflow-hidden rounded-xl border border-[#2d2f36] bg-[#1e1f22]">
              {recipeRows.length === 0 ? (
                <div className="p-10 text-center text-xs text-[#949ba4]">
                  No recipes match your current search.
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-[#2d2f36] bg-[#141517] px-4 py-2 text-[10px] font-semibold uppercase tracking-wider text-[#949ba4]">
                    <span>Recipe / Pattern</span>
                    <span className="pr-5 text-right">Guild Crafters</span>
                  </div>

                  <div className="max-h-[640px] divide-y divide-[#2d2f36]/50 overflow-y-auto">
                    {displayedRecipes.map((row) => {
                      const isExpanded = expandedRecipeKey === row.key;
                      const theme = getProfessionTheme(row.professionName);
                      const crafterCount = row.crafters.length;

                      return (
                        <div key={row.key}>
                          <div
                            className={`flex w-full items-center justify-between gap-2 px-4 py-2 transition-colors ${
                              isExpanded
                                ? 'bg-[#25272d]'
                                : 'hover:bg-[#25272d]/70'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                const nextKey = isExpanded ? null : row.key;
                                setExpandedRecipeKey(nextKey);
                                if (nextKey && row.recipeId > 0) {
                                  ensureRecipeDetail(row.recipeId);
                                }
                              }}
                              className="flex min-w-0 flex-1 items-center gap-2.5 py-0.5 text-left"
                            >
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
                            </button>

                            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                              {onTogglePin && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onTogglePin({
                                      recipeKey: row.key,
                                      recipeName: row.recipeName,
                                      professionName: row.professionName,
                                    });
                                  }}
                                  className={`rounded-md border p-1 transition-colors ${
                                    pinnedKeySet.has(row.key)
                                      ? 'border-amber-500/55 bg-amber-500/20 text-amber-300'
                                      : 'border-transparent text-[#7c828d] hover:border-[#2d2f36] hover:bg-[#141517] hover:text-[#dbdee1]'
                                  }`}
                                  title={
                                    pinnedKeySet.has(row.key)
                                      ? 'Unpin from your private favorites'
                                      : 'Pin to your private favorites'
                                  }
                                  aria-label={
                                    pinnedKeySet.has(row.key)
                                      ? `Unpin ${row.recipeName}`
                                      : `Pin ${row.recipeName}`
                                  }
                                >
                                  <Pin size={12} />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openRequestModal(row);
                                }}
                                disabled={!guildId}
                                className="inline-flex items-center gap-1 rounded-md border border-amber-500/45 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300 transition-colors hover:border-amber-400/70 hover:bg-amber-500/20 hover:text-amber-200 disabled:cursor-not-allowed disabled:opacity-40"
                                title={`Request ${row.recipeName} from guild crafters`}
                              >
                                <Sparkles size={10} />
                                <span className="hidden sm:inline">Request Craft</span>
                                <span className="sm:hidden">Request</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const nextKey = isExpanded ? null : row.key;
                                  setExpandedRecipeKey(nextKey);
                                  if (nextKey && row.recipeId > 0) {
                                    ensureRecipeDetail(row.recipeId);
                                  }
                                }}
                                className="rounded-full border border-[#2d2f36] bg-[#141517] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[#dbdee1] hover:border-[#5865f2]/60 sm:px-2.5"
                              >
                                {crafterCount}{' '}
                                <span className="hidden sm:inline">
                                  {crafterCount === 1 ? 'crafter' : 'crafters'}
                                </span>
                              </button>
                            </div>
                          </div>

                          {isExpanded && (() => {
                            const detail = row.recipeId > 0 ? recipeDetails[row.recipeId] : undefined;
                            const isLoadingDetail =
                              row.recipeId > 0 && Boolean(loadingRecipeIds[row.recipeId]);
                            return (
                            <div className="space-y-3 border-t border-[#2d2f36]/40 bg-[#141517]/85 px-4 py-3 pl-10">
                              {/* Materials Required (cached from Blizzard Recipe API) */}
                              {row.recipeId > 0 && (
                                <div className="rounded-lg border border-[#2d2f36] bg-[#1e1f22] px-3 py-2">
                                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#949ba4]">
                                      Materials Required
                                    </span>
                                    {detail?.craftedItemId && (
                                      <a
                                        href={`https://www.wowhead.com/forever/item=${detail.craftedItemId}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-[10px] font-semibold text-[#8ea1e1] hover:text-white hover:underline"
                                      >
                                        View item on Wowhead ↗
                                      </a>
                                    )}
                                  </div>
                                  {isLoadingDetail ? (
                                    <div className="text-[11px] text-[#7c828d]">
                                      Loading reagents...
                                    </div>
                                  ) : detail && detail.reagents.length > 0 ? (
                                    <div className="flex flex-wrap gap-1.5">
                                      {detail.reagents.map((r) =>
                                        r.itemId ? (
                                          <a
                                            key={`${row.recipeId}-${r.itemId}-${r.name}`}
                                            href={`https://www.wowhead.com/forever/item=${r.itemId}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 rounded-md border border-[#2d2f36] bg-[#141517] px-2 py-0.5 text-[11px] text-[#dbdee1] hover:border-[#5865f2]/60 hover:text-white"
                                          >
                                            <span className="font-bold tabular-nums text-amber-300">
                                              {r.quantity}×
                                            </span>
                                            <span>{r.name}</span>
                                          </a>
                                        ) : (
                                          <span
                                            key={`${row.recipeId}-${r.name}`}
                                            className="inline-flex items-center gap-1 rounded-md border border-[#2d2f36] bg-[#141517] px-2 py-0.5 text-[11px] text-[#dbdee1]"
                                          >
                                            <span className="font-bold tabular-nums text-amber-300">
                                              {r.quantity}×
                                            </span>
                                            <span>{r.name}</span>
                                          </span>
                                        ),
                                      )}
                                    </div>
                                  ) : (
                                    <div className="text-[11px] text-[#7c828d]">
                                      No reagent data returned by Blizzard API.
                                    </div>
                                  )}
                                </div>
                              )}

                              <div>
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
                                      className={`flex items-center justify-between gap-3 rounded-lg border border-[#2d2f36] bg-[#1e1f22] px-3 py-2 text-left transition-colors ${
                                        clickable
                                          ? 'hover:border-[#5865f2]/60 hover:bg-[#25272d]'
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
                                          <div className="h-1 flex-1 overflow-hidden rounded-full bg-[#141517]">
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
                            </div>
                            );
                          })()}
                        </div>
                      );
                    })}
                  </div>

                  {recipeRows.length > MAX_RECIPES_DISPLAYED && (
                    <div className="border-t border-[#2d2f36] bg-[#141517] px-4 py-2 text-center text-[11px] text-[#949ba4]">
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
                <div className="rounded-xl border border-[#2d2f36] bg-[#1e1f22] p-10 text-center text-xs text-[#949ba4]">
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
                      className="overflow-hidden rounded-xl border border-[#2d2f36] bg-[#1e1f22]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-[#25272d]/70">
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
                          <span className="rounded-full bg-[#141517] px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-[#b5bac1]">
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
                              className="rounded-md border border-[#2d2f36] bg-[#141517] px-2 py-1 text-[11px] font-medium text-[#dbdee1] hover:border-[#5865f2]/60 hover:text-white"
                            >
                              Profile
                            </button>
                          )}
                        </div>
                      </div>

                      {isOpen && (
                        <div className="border-t border-[#2d2f36] bg-[#141517]">
                          {crafter.recipes.length === 0 ? (
                            <div className="px-4 py-5 text-center text-xs text-[#949ba4]">
                              No known recipes synced yet.
                            </div>
                          ) : (
                            <ul className="grid max-h-72 grid-cols-1 divide-y divide-[#2d2f36]/35 overflow-y-auto sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-3">
                              {crafter.recipes.map((recipe, idx) => {
                                const theme = getProfessionTheme(
                                  recipe.professionName,
                                );
                                return (
                                  <li
                                    key={recipe.key}
                                    className={`flex items-center justify-between gap-2 px-4 py-1.5 text-xs text-[#dbdee1] hover:bg-[#1e1f22]/70 ${
                                      idx >= 3
                                        ? 'lg:border-t lg:border-[#2d2f36]/35'
                                        : ''
                                    } ${
                                      idx >= 2
                                        ? 'sm:border-t sm:border-[#2d2f36]/35'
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

        {/* Right: Prominent, Compact Sticky Craft Queue */}
        <aside className="order-first w-full shrink-0 xl:order-last xl:sticky xl:top-24 xl:w-[320px]">
          <div className="overflow-hidden rounded-xl border border-amber-500/40 bg-[#1e1f22] shadow-lg">
            {/* Queue Header */}
            <div className="flex items-center justify-between gap-2 border-b border-[#2d2f36] bg-amber-500/10 px-3 py-2">
              <div className="flex items-center gap-2">
                <Inbox size={13} className="text-amber-300" />
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#f2f3f5]">
                  Craft Queue
                </span>
                <span
                  className={`rounded-full px-1.5 py-0 text-[10px] font-bold tabular-nums leading-4 ${
                    activeRequestCount > 0
                      ? 'bg-amber-400 text-[#141517]'
                      : 'bg-[#2d2f36] text-[#949ba4]'
                  }`}
                >
                  {activeRequestCount}
                </span>
              </div>
              {onCraftRequestsUpdated && (
                <button
                  type="button"
                  onClick={() => void onCraftRequestsUpdated()}
                  title="Refresh craft queue"
                  className="rounded p-1 text-[#b5bac1] hover:bg-[#2c2e36] hover:text-white"
                >
                  <RefreshCw size={11} />
                </button>
              )}
            </div>

            {/* Compact Filter Row */}
            <div className="flex flex-wrap items-center gap-1 border-b border-[#2d2f36] bg-[#141517]/60 px-2 py-1.5">
              {(
                [
                  { id: 'active', label: 'Active', count: queueCounts.active },
                  { id: 'open', label: 'Open', count: queueCounts.open },
                  { id: 'claimed', label: 'Claimed', count: queueCounts.claimed },
                  { id: 'completed', label: 'Done', count: queueCounts.completed },
                ] as Array<{ id: QueueFilter; label: string; count: number }>
              ).map((pill) => {
                const active = queueFilter === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setQueueFilter(pill.id)}
                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10.5px] font-semibold transition-colors ${
                      active
                        ? 'bg-[#5865f2] text-white'
                        : 'text-[#949ba4] hover:bg-[#25272d] hover:text-[#dbdee1]'
                    }`}
                  >
                    <span>{pill.label}</span>
                    <span className="tabular-nums opacity-75">{pill.count}</span>
                  </button>
                );
              })}
            </div>

            {/* Compact Queue List */}
            <div className="max-h-[300px] overflow-y-auto p-2 space-y-1.5 xl:max-h-[calc(100vh-12.5rem)]">
              {filteredQueueRequests.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[#2d2f36] bg-[#141517]/50 px-3 py-6 text-center">
                  <p className="text-xs font-semibold text-[#dbdee1]">
                    No {queueFilter === 'active' ? 'active' : queueFilter} requests
                  </p>
                  <p className="mt-0.5 text-[10.5px] text-[#949ba4]">
                    Click Request Craft on any recipe to add one.
                  </p>
                </div>
              ) : (
                filteredQueueRequests.map((req) => {
                  const theme = getProfessionTheme(req.professionName);
                  const statusMeta = getRequestStatusMeta(req.status);
                  const isBusy = queueBusyId === req.id;

                  return (
                    <div
                      key={req.id}
                      className="rounded-lg border border-[#2d2f36] bg-[#141517] p-2.5 space-y-1.5 transition-colors hover:border-[#4e5058]"
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="min-w-0 truncate text-xs font-bold text-[#f2f3f5]">
                          {req.recipeName}
                        </span>
                        <span
                          className={`shrink-0 rounded-full border px-1.5 py-0 text-[9.5px] font-semibold leading-4 ${statusMeta.className}`}
                        >
                          {statusMeta.label}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[10.5px] text-[#949ba4]">
                        <span className="font-medium text-[#dbdee1]">{req.requesterName}</span>
                        <span>·</span>
                        <span className={`rounded border px-1 py-0 text-[9.5px] leading-3.5 ${theme.badge}`}>
                          {getProfessionShortName(req.professionName)}
                        </span>
                        <span
                          className={`rounded border px-1 py-0 text-[9.5px] font-medium leading-3.5 ${
                            req.matsReady
                              ? 'border-[#23a559]/40 bg-[#23a559]/10 text-[#6ee7a0]'
                              : 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                          }`}
                        >
                          {req.matsReady ? 'Mats' : 'Gathering'}
                        </span>
                        <span className="ml-auto inline-flex items-center gap-0.5 text-[10px] text-[#7c828d]">
                          <Clock size={9} />
                          {formatShortTimestamp(req.createdAt)}
                        </span>
                      </div>

                      {req.claimedByName && req.status === 'claimed' && (
                        <div className="text-[10.5px] text-amber-300/90">
                          Claimed by <strong className="font-semibold">{req.claimedByName}</strong>
                        </div>
                      )}

                      {req.note && (
                        <p className="truncate rounded border border-[#2d2f36]/60 bg-[#1e1f22] px-2 py-1 text-[10.5px] text-[#b5bac1]" title={req.note}>
                          {req.note}
                        </p>
                      )}

                      {guildId && (
                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          {req.status === 'open' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleUpdateRequestStatus(req, 'claimed')}
                              className="inline-flex items-center gap-1 rounded border border-amber-500/45 bg-amber-500/15 px-2 py-0.5 text-[10.5px] font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
                            >
                              <Hammer size={10} />
                              Claim
                            </button>
                          )}
                          {(req.status === 'open' || req.status === 'claimed') && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleUpdateRequestStatus(req, 'completed')}
                              className="inline-flex items-center gap-1 rounded border border-[#23a559]/45 bg-[#23a559]/15 px-2 py-0.5 text-[10.5px] font-semibold text-[#6ee7a0] hover:bg-[#23a559]/25 disabled:opacity-50"
                            >
                              <CheckCircle2 size={10} />
                              Done
                            </button>
                          )}
                          {req.status !== 'open' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleUpdateRequestStatus(req, 'open')}
                              className="inline-flex items-center gap-1 rounded border border-[#2d2f36] bg-[#1e1f22] px-2 py-0.5 text-[10.5px] font-medium text-[#dbdee1] hover:border-[#5865f2]/60 hover:text-white disabled:opacity-50"
                            >
                              <RotateCcw size={10} />
                              Reopen
                            </button>
                          )}
                          {(req.status === 'open' || req.status === 'claimed') &&
                            (canEdit ||
                              bnetChars.some(
                                (c) =>
                                  c.display_name.toLowerCase() ===
                                  req.requesterName.toLowerCase(),
                              )) && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleUpdateRequestStatus(req, 'cancelled')}
                                className="ml-auto inline-flex items-center gap-1 rounded border border-[#2d2f36] bg-[#1e1f22] px-1.5 py-0.5 text-[10.5px] font-medium text-[#fda4af] hover:border-[#f23f42]/50 hover:bg-[#f23f42]/10 disabled:opacity-50"
                                title="Cancel request (requester or officer only)"
                              >
                                <XCircle size={10} />
                              </button>
                            )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Craft Request Modal */}
      {requestModalRecipe && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={closeRequestModal}
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-xl border border-[#2d2f36] bg-[#1e1f22] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-[#2d2f36] px-4 py-3">
              <div className="min-w-0">
                <h3 className="flex items-center gap-2 text-sm font-bold text-[#f2f3f5]">
                  <Sparkles size={15} className="shrink-0 text-amber-300" />
                  <span className="truncate">Request Craft</span>
                </h3>
              </div>
              <button
                type="button"
                onClick={closeRequestModal}
                aria-label="Close request modal"
                className="rounded p-1 text-[#949ba4] hover:bg-[#25272d] hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSubmitCraftRequest} className="space-y-4 p-4">
              <div className="rounded-lg border border-[#2d2f36] bg-[#141517] px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-bold text-[#f2f3f5]">
                    {requestModalRecipe.recipeName}
                  </span>
                  <span
                    className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                      getProfessionTheme(requestModalRecipe.professionName).badge
                    }`}
                  >
                    {requestModalRecipe.professionName}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-[#949ba4]">
                  {requestModalRecipe.crafters.length}{' '}
                  {requestModalRecipe.crafters.length === 1
                    ? 'guild crafter knows'
                    : 'guild crafters know'}{' '}
                  this pattern.
                </p>
                {requestModalRecipe.recipeId > 0 && (() => {
                  const detail = recipeDetails[requestModalRecipe.recipeId];
                  const loading = Boolean(loadingRecipeIds[requestModalRecipe.recipeId]);
                  if (loading) {
                    return (
                      <div className="mt-2 border-t border-[#2d2f36]/70 pt-2 text-[11px] text-[#7c828d]">
                        Loading material requirements...
                      </div>
                    );
                  }
                  if (!detail || detail.reagents.length === 0) return null;
                  return (
                    <div className="mt-2 space-y-1 border-t border-[#2d2f36]/70 pt-2">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#949ba4]">
                        Materials Required
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {detail.reagents.map((r) => (
                          <span
                            key={`modal-${r.itemId ?? r.name}-${r.name}`}
                            className="inline-flex items-center gap-1 rounded border border-[#2d2f36] bg-[#1e1f22] px-1.5 py-0.5 text-[10.5px] text-[#dbdee1]"
                          >
                            <span className="font-bold tabular-nums text-amber-300">
                              {r.quantity}×
                            </span>
                            <span>{r.name}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </div>

              {!bnetStatus?.linked ? (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-3 text-xs text-amber-200">
                  Please sign in with Battle.net (via Settings &amp; Sync) to submit a guild craft request so crafters know who to message in-game.
                </div>
              ) : bnetChars.length === 0 ? (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-3 text-xs text-amber-200">
                  Only verified members of this guild can submit craft requests. None of your linked Battle.net characters were found in this guild&apos;s active roster.
                </div>
              ) : (
                <>
                  {bnetChars.length > 0 && (
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#b5bac1]">
                        Character
                      </label>
                      <select
                        value={reqCharId}
                        onChange={(e) => setReqCharId(e.target.value)}
                        className="w-full rounded-lg border border-[#2d2f36] bg-[#141517] px-3 py-2 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                      >
                        {bnetChars.map((ch) => (
                          <option
                            key={ch.bnet_character_id}
                            value={String(ch.bnet_character_id)}
                          >
                            {ch.display_name} (Lv {ch.level})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-[#2d2f36] bg-[#141517] px-3 py-2.5 text-xs text-[#dbdee1]">
                    <input
                      type="checkbox"
                      checked={reqMatsReady}
                      onChange={(e) => setReqMatsReady(e.target.checked)}
                      className="rounded border-[#2d2f36] bg-[#1e1f22]"
                    />
                    <span>
                      <strong className="text-[#f2f3f5]">Materials Ready</strong>{' '}
                      <span className="text-[#949ba4]">
                        — I have the mats in my bags
                      </span>
                    </span>
                  </label>

                  {requestModalRecipe.crafters.length > 0 && (
                    <div className="rounded-lg border border-[#2d2f36] bg-[#141517] px-3 py-2.5">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[#b5bac1]">
                          Ping Crafters in Discord
                        </span>
                        {modalCrafterMentions.linked.length > 1 && (
                          <div className="flex items-center gap-2 text-[10px] font-medium">
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedMentionIds(
                                  modalCrafterMentions.linked
                                    .slice(0, 10)
                                    .map((c) => c.discordUserId),
                                )
                              }
                              className="text-[#8ea1e1] hover:text-white"
                            >
                              All
                            </button>
                            <span className="text-[#4e5058]">·</span>
                            <button
                              type="button"
                              onClick={() => setSelectedMentionIds([])}
                              className="text-[#949ba4] hover:text-white"
                            >
                              None
                            </button>
                          </div>
                        )}
                      </div>

                      {modalCrafterMentions.linked.length === 0 ? (
                        <p className="text-[11px] text-[#7c828d]">
                          No matching crafters have a linked Discord account yet.
                        </p>
                      ) : (
                        <div className="max-h-36 space-y-1.5 overflow-y-auto pr-0.5">
                          {modalCrafterMentions.linked.map((crafter) => {
                            const checked = selectedMentionIds.includes(
                              crafter.discordUserId,
                            );
                            const classColor = crafter.classId
                              ? WOW_CLASSES[crafter.classId]?.color ?? '#f2f3f5'
                              : '#f2f3f5';
                            return (
                              <label
                                key={crafter.discordUserId}
                                className="flex cursor-pointer items-center justify-between gap-2 rounded-md border border-[#2d2f36]/70 bg-[#1e1f22] px-2.5 py-1.5 text-xs hover:border-[#5865f2]/50"
                              >
                                <span className="flex min-w-0 items-center gap-2">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() =>
                                      toggleMentionId(crafter.discordUserId)
                                    }
                                    className="rounded border-[#2d2f36] bg-[#141517]"
                                  />
                                  <span
                                    className="truncate font-semibold"
                                    style={{ color: classColor }}
                                  >
                                    {crafter.characterNames.join(', ')}
                                  </span>
                                </span>
                                {crafter.discordName && (
                                  <span className="shrink-0 truncate text-[10px] text-[#949ba4]">
                                    @{crafter.discordName}
                                  </span>
                                )}
                              </label>
                            );
                          })}
                        </div>
                      )}

                      {modalCrafterMentions.unlinked.length > 0 && (
                        <div className="mt-2 border-t border-[#2d2f36]/60 pt-1.5 text-[10px] text-[#7c828d]">
                          {modalCrafterMentions.unlinked
                            .map((c) => c.characterName)
                            .join(', ')}{' '}
                          (no Discord link)
                        </div>
                      )}

                      {modalCrafterMentions.linked.length > 3 &&
                        selectedMentionIds.length === 0 && (
                          <p className="mt-1.5 text-[10px] text-[#7c828d]">
                            Unchecked by default when more than 3 crafters know this recipe.
                          </p>
                        )}
                    </div>
                  )}

                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#b5bac1]">
                      Note <span className="font-normal text-[#7c828d]">(optional)</span>
                    </label>
                    <textarea
                      rows={2}
                      maxLength={280}
                      value={reqNote}
                      onChange={(e) => setReqNote(e.target.value)}
                      placeholder="Will tip, online after 7pm"
                      className="w-full resize-none rounded-lg border border-[#2d2f36] bg-[#141517] px-3 py-2 text-xs text-[#f2f3f5] placeholder-[#7c828d] focus:border-[#5865f2] focus:outline-none"
                    />
                  </div>
                </>
              )}

              {reqError && (
                <div className="rounded-lg border border-[#f23f42]/45 bg-[#f23f42]/10 px-3 py-2 text-xs text-[#fda4af]">
                  {reqError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={closeRequestModal}
                  disabled={reqSubmitting}
                  className="rounded-lg border border-[#2d2f36] bg-[#25272d] px-3 py-1.5 text-xs font-medium text-[#dbdee1] hover:bg-[#2c2e36] disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!bnetStatus?.linked || bnetChars.length === 0 || reqSubmitting || !guildId}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#5865f2] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#4752c4] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Sparkles size={12} />
                  {reqSubmitting ? 'Submitting...' : 'Submit Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
