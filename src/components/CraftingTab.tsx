import { useEffect, useState } from 'react';
import {
  fetchCraftRequests,
  fetchUserPinnedRecipes,
  toggleUserPinnedRecipe,
} from '../lib/communityApi';
import {
  fetchCharacterProfessions,
  invokeSyncGuildProfessions,
} from '../lib/professionsApi';
import { rpcGetDiscordUserLinks, getSupabaseClient } from '../lib/supabaseSync';
import type {
  BnetGuildStatus,
  CharacterProfession,
  CraftRequest,
  DiscordUserLink,
  PinnedRecipe,
  Raider,
} from '../types';
import { useCharacterProfile } from '../lib/characterProfileContext';
import { GuildRecipesPanel } from './GuildRecipesPanel';

interface CraftingTabProps {
  guildId: string;
  officerPasscode?: string;
  isSupabaseConfigured: boolean;
  raiders: Raider[];
  canEdit: boolean;
  bnetStatus?: BnetGuildStatus | null;
}

export function CraftingTab({
  guildId,
  officerPasscode = '',
  isSupabaseConfigured,
  raiders,
  canEdit,
  bnetStatus = null,
}: CraftingTabProps) {
  const { openCharacterProfile } = useCharacterProfile();
  const [professions, setProfessions] = useState<CharacterProfession[]>([]);
  const [craftRequests, setCraftRequests] = useState<CraftRequest[]>([]);
  const [discordLinks, setDiscordLinks] = useState<DiscordUserLink[]>([]);
  const [pinnedRecipes, setPinnedRecipes] = useState<PinnedRecipe[]>([]);
  const [syncingProfessions, setSyncingProfessions] = useState(false);
  const [profSyncMessage, setProfSyncMessage] = useState<string | null>(null);
  const [profSyncError, setProfSyncError] = useState<string | null>(null);

  useEffect(() => {
    if (!guildId || !isSupabaseConfigured) return;
    let cancelled = false;
    void Promise.all([
      fetchCharacterProfessions(guildId).catch(() => [] as CharacterProfession[]),
      fetchCraftRequests(guildId).catch(() => [] as CraftRequest[]),
      rpcGetDiscordUserLinks(guildId).catch(() => [] as DiscordUserLink[]),
      fetchUserPinnedRecipes(guildId, Boolean(bnetStatus?.linked)).catch(
        () => [] as PinnedRecipe[],
      ),
    ]).then(([nextProfessions, nextCraftRequests, nextDiscordLinks, nextPins]) => {
      if (cancelled) return;
      setProfessions(nextProfessions);
      setCraftRequests(nextCraftRequests);
      setDiscordLinks(nextDiscordLinks);
      setPinnedRecipes(nextPins);
    });
    const client = getSupabaseClient();
    const channel = client
      ? client
          .channel(`craft-requests-${guildId}`)
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'craft_requests',
              filter: `guild_id=eq.${guildId}`,
            },
            () => {
              void fetchCraftRequests(guildId)
                .then((next) => {
                  if (!cancelled) setCraftRequests(next);
                })
                .catch(() => {});
            },
          )
          .subscribe()
      : null;

    return () => {
      cancelled = true;
      if (client && channel) void client.removeChannel(channel);
    };
  }, [guildId, isSupabaseConfigured, bnetStatus?.linked]);

  const handleTogglePin = async (recipe: PinnedRecipe) => {
    const currentlyPinned = pinnedRecipes.some((p) => p.recipeKey === recipe.recipeKey);
    const optimistic = currentlyPinned
      ? pinnedRecipes.filter((p) => p.recipeKey !== recipe.recipeKey)
      : [recipe, ...pinnedRecipes];
    setPinnedRecipes(optimistic);
    try {
      const updated = await toggleUserPinnedRecipe({
        guildId,
        signedIn: Boolean(bnetStatus?.linked),
        recipe,
        currentlyPinned,
        currentLocalPins: pinnedRecipes,
      });
      setPinnedRecipes(updated);
      setProfSyncError(null);
    } catch (err) {
      setPinnedRecipes(pinnedRecipes);
      setProfSyncError(
        err instanceof Error ? `Could not update pin: ${err.message}` : 'Could not update pin.',
      );
    }
  };

  const handleSyncProfessions = async () => {
    if (!guildId) return;
    setSyncingProfessions(true);
    setProfSyncMessage(null);
    setProfSyncError(null);
    try {
      const res = await invokeSyncGuildProfessions({
        guildId,
        passcode: officerPasscode,
      });
      const refreshed = await fetchCharacterProfessions(guildId).catch(
        () => [] as CharacterProfession[],
      );
      setProfessions(refreshed);
      setProfSyncMessage(
        `Synced ${res.professions_synced} profession${res.professions_synced === 1 ? '' : 's'} across ${res.characters_checked} character${res.characters_checked === 1 ? '' : 's'}.`,
      );
    } catch (err) {
      setProfSyncError(
        err instanceof Error ? err.message : 'Failed to sync guild professions.',
      );
    } finally {
      setSyncingProfessions(false);
    }
  };

  const handleRefreshCraftRequests = async () => {
    if (!guildId) return;
    const next = await fetchCraftRequests(guildId);
    setCraftRequests(next);
  };

  return (
    <div className="mx-auto max-w-[1720px] p-3 sm:p-6">
      <GuildRecipesPanel
        professions={professions}
        raiders={raiders}
        canEdit={canEdit}
        syncing={syncingProfessions}
        syncMessage={profSyncMessage}
        syncError={profSyncError}
        onSyncProfessions={handleSyncProfessions}
        onSelectRaider={(raider) =>
          openCharacterProfile({
            name: raider.name,
            bnetCharacterId: raider.bnetCharacterId ?? null,
            classId: raider.classId,
          })
        }
        craftRequests={craftRequests}
        discordLinks={discordLinks}
        pinnedRecipes={pinnedRecipes}
        onTogglePin={handleTogglePin}
        bnetStatus={bnetStatus}
        guildId={guildId}
        officerPasscode={officerPasscode}
        onCraftRequestsUpdated={handleRefreshCraftRequests}
      />
    </div>
  );
}
