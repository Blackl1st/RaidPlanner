import { getSupabaseClient } from './supabaseSync';
import type { CharacterProfession, KnownRecipe } from '../types';

interface DbProfessionRow {
  guild_id: string;
  bnet_character_id: number | null;
  character_slug: string;
  character_name: string;
  profession_id: number;
  profession_name: string;
  is_primary: boolean;
  skill_points: number;
  max_skill_points: number;
  known_recipes: unknown;
  synced_at: string;
}

export async function fetchCharacterProfessions(
  guildId: string,
): Promise<CharacterProfession[]> {
  const client = getSupabaseClient();
  if (!client) return [];

  const { data, error } = await client
    .from('bnet_character_professions')
    .select(
      'guild_id, bnet_character_id, character_slug, character_name, profession_id, profession_name, is_primary, skill_points, max_skill_points, known_recipes, synced_at',
    )
    .eq('guild_id', guildId)
    .order('character_name', { ascending: true });

  if (error) return [];

  return ((data ?? []) as DbProfessionRow[]).map((row) => {
    const rawRecipes = Array.isArray(row.known_recipes) ? row.known_recipes : [];
    const knownRecipes: KnownRecipe[] = rawRecipes
      .filter(
        (r): r is { id?: unknown; name?: unknown } =>
          Boolean(r) && typeof r === 'object',
      )
      .map((r) => ({
        id: Number(r.id ?? 0),
        name: String(r.name ?? '').trim(),
      }))
      .filter((r) => r.name.length > 0);

    return {
      guildId: row.guild_id,
      bnetCharacterId: Number(row.bnet_character_id ?? 0),
      characterSlug: row.character_slug,
      characterName: row.character_name,
      professionId: Number(row.profession_id),
      professionName: row.profession_name,
      isPrimary: Boolean(row.is_primary),
      skillPoints: Number(row.skill_points ?? 0),
      maxSkillPoints: Number(row.max_skill_points ?? 0),
      knownRecipes,
      syncedAt: row.synced_at,
    };
  });
}

const PROFESSION_SHORT_MAP: Record<string, string> = {
  alchemy: 'Alch',
  blacksmithing: 'BS',
  enchanting: 'Ench',
  engineering: 'Eng',
  herbalism: 'Herb',
  leatherworking: 'LW',
  mining: 'Mine',
  skinning: 'Skin',
  tailoring: 'Tail',
  cooking: 'Cook',
  'first aid': 'FA',
  fishing: 'Fish',
};

export function getProfessionShortName(name: string): string {
  const key = name.trim().toLowerCase();
  return PROFESSION_SHORT_MAP[key] ?? name.slice(0, 4);
}

export async function invokeSyncGuildProfessions(params: {
  guildId: string;
  passcode?: string;
}): Promise<{ professions_synced: number; characters_checked: number }> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');
  const { data, error } = await client.functions.invoke('bnet-sync-roster', {
    body: {
      guild_id: params.guildId,
      passcode: params.passcode || undefined,
      sync_professions_only: true,
    },
  });
  if (error) {
    throw new Error(error.message || 'Failed to sync guild professions.');
  }
  if (data && typeof data === 'object' && 'error' in data && (data as { error?: string }).error) {
    throw new Error(String((data as { error: string }).error));
  }
  return data as { professions_synced: number; characters_checked: number };
}

export interface RecipeReagent {
  itemId: number | null;
  name: string;
  quantity: number;
}

export interface RecipeDetail {
  recipeId: number;
  namespace: string;
  name: string;
  craftedItemId: number | null;
  craftedItemName: string | null;
  craftedQuantity: number | null;
  description: string | null;
  reagents: RecipeReagent[];
  fetchedAt: string;
}

const recipeDetailMemCache = new Map<number, RecipeDetail | null>();
const recipeDetailInFlight = new Map<number, Promise<RecipeDetail | null>>();

export async function fetchRecipeDetail(recipeId: number): Promise<RecipeDetail | null> {
  if (!Number.isInteger(recipeId) || recipeId <= 0) return null;
  if (recipeDetailMemCache.has(recipeId)) {
    return recipeDetailMemCache.get(recipeId) ?? null;
  }
  const existing = recipeDetailInFlight.get(recipeId);
  if (existing) return existing;

  const client = getSupabaseClient();
  if (!client) return null;

  const promise = (async (): Promise<RecipeDetail | null> => {
    try {
      const { data, error } = await client.functions.invoke('bnet-recipe-detail', {
        body: { recipe_id: recipeId, region: 'us' },
      });
      if (error || !data || typeof data !== 'object' || !('detail' in data)) {
        recipeDetailMemCache.set(recipeId, null);
        return null;
      }
      const detail = (data as { detail: RecipeDetail }).detail;
      recipeDetailMemCache.set(recipeId, detail);
      return detail;
    } catch {
      return null;
    } finally {
      recipeDetailInFlight.delete(recipeId);
    }
  })();

  recipeDetailInFlight.set(recipeId, promise);
  return promise;
}
