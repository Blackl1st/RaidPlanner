import { useEffect, useState } from 'react';
import {
  fetchCharacterAudits,
  fetchCraftRequests,
  fetchUserPinnedRecipes,
  toggleUserPinnedRecipe,
} from '../lib/communityApi';
import {
  fetchCharacterProfessions,
  invokeSyncGuildProfessions,
} from '../lib/professionsApi';
import {
  fetchBlpBalances,
  fetchLootAwards,
  rpcDeleteLootAward,
  rpcSetCharacterBlp,
} from '../lib/softresApi';
import { rpcGetDiscordUserLinks } from '../lib/supabaseSync';
import type {
  BlpBalance,
  BnetGuildStatus,
  CharacterAudit,
  CharacterProfession,
  CraftRequest,
  DiscordUserLink,
  LootAward,
  PinnedRecipe,
  Raider,
} from '../types';
import { isCountedLootAward } from '../utils/lootFilters';
import { CharacterProfileModal } from './CharacterProfileModal';
import { GuildRecipesPanel } from './GuildRecipesPanel';

function toSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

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
  const [professions, setProfessions] = useState<CharacterProfession[]>([]);
  const [craftRequests, setCraftRequests] = useState<CraftRequest[]>([]);
  const [discordLinks, setDiscordLinks] = useState<DiscordUserLink[]>([]);
  const [pinnedRecipes, setPinnedRecipes] = useState<PinnedRecipe[]>([]);
  const [syncingProfessions, setSyncingProfessions] = useState(false);
  const [profSyncMessage, setProfSyncMessage] = useState<string | null>(null);
  const [profSyncError, setProfSyncError] = useState<string | null>(null);

  // Lazy-loaded profile details when clicking a crafter name
  const [profileExtrasLoaded, setProfileExtrasLoaded] = useState(false);
  const [awards, setAwards] = useState<LootAward[]>([]);
  const [blpBalances, setBlpBalances] = useState<BlpBalance[]>([]);
  const [audits, setAudits] = useState<CharacterAudit[]>([]);
  const [selectedProfileRaider, setSelectedProfileRaider] = useState<Raider | null>(null);
  const [blpDraft, setBlpDraft] = useState('0');
  const [blpReasonDraft, setBlpReasonDraft] = useState('');
  const [savingBlp, setSavingBlp] = useState(false);
  const [deletingAwardId, setDeletingAwardId] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);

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
    return () => {
      cancelled = true;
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
      // revert on error and show why it failed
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

  const getProfessionsForRaider = (r: Raider): CharacterProfession[] => {
    const slug = toSlug(r.name);
    const hasCharId = r.bnetCharacterId !== undefined && Number(r.bnetCharacterId) > 0;
    return professions
      .filter((p) => {
        if (
          hasCharId &&
          p.bnetCharacterId > 0 &&
          Number(p.bnetCharacterId) === Number(r.bnetCharacterId)
        ) {
          return true;
        }
        const pSlug = p.characterSlug ? toSlug(p.characterSlug) : toSlug(p.characterName);
        return pSlug === slug;
      })
      .sort((a, b) => {
        if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
        return a.professionName.localeCompare(b.professionName);
      });
  };

  const getAwardsForRaider = (r: Raider, source: LootAward[] = awards): LootAward[] => {
    const slug = toSlug(r.name);
    return source
      .filter((a) => {
        if (!isCountedLootAward(a)) return false;
        if (
          r.bnetCharacterId !== undefined &&
          a.bnetCharacterId !== null &&
          Number(a.bnetCharacterId) === Number(r.bnetCharacterId)
        ) {
          return true;
        }
        const awardSlug = a.characterSlug ? toSlug(a.characterSlug) : toSlug(a.characterName);
        return awardSlug === slug;
      })
      .sort((a, b) => b.awardedAt.localeCompare(a.awardedAt));
  };

  const getBlpForRaider = (
    r: Raider,
    source: BlpBalance[] = blpBalances,
  ): BlpBalance | null => {
    const slug = toSlug(r.name);
    return (
      source.find((b) => {
        if (
          r.bnetCharacterId !== undefined &&
          Number(b.bnetCharacterId) === Number(r.bnetCharacterId)
        ) {
          return true;
        }
        const bSlug = b.characterSlug ? toSlug(b.characterSlug) : toSlug(b.characterName);
        return bSlug === slug;
      }) ?? null
    );
  };

  const getAuditForRaider = (r: Raider): CharacterAudit | null => {
    const slug = toSlug(r.name);
    const hasCharId = r.bnetCharacterId !== undefined && Number(r.bnetCharacterId) > 0;
    return (
      audits.find((a) => {
        if (
          hasCharId &&
          a.bnetCharacterId > 0 &&
          Number(a.bnetCharacterId) === Number(r.bnetCharacterId)
        ) {
          return true;
        }
        const aSlug = a.characterSlug ? toSlug(a.characterSlug) : toSlug(a.characterName);
        return aSlug === slug;
      }) ?? null
    );
  };

  const openCharacterProfile = (r: Raider) => {
    const blp = getBlpForRaider(r);
    setSelectedProfileRaider(r);
    setBlpDraft(String(blp?.bonusRoll ?? 0));
    setBlpReasonDraft('');
    setProfileError(null);
    setProfileSuccess(null);

    if (!profileExtrasLoaded && guildId && isSupabaseConfigured) {
      setProfileExtrasLoaded(true);
      void Promise.all([
        fetchLootAwards(guildId).catch(() => [] as LootAward[]),
        fetchBlpBalances(guildId).catch(() => [] as BlpBalance[]),
        fetchCharacterAudits(guildId).catch(() => [] as CharacterAudit[]),
      ]).then(([nextAwards, nextBlp, nextAudits]) => {
        setAwards(nextAwards);
        setBlpBalances(nextBlp);
        setAudits(nextAudits);
        const refreshedBlp = getBlpForRaider(r, nextBlp);
        setBlpDraft(String(refreshedBlp?.bonusRoll ?? 0));
      });
    }
  };

  const handleSaveProfileBlp = async () => {
    if (!guildId || !selectedProfileRaider) return;
    const profileBlp = getBlpForRaider(selectedProfileRaider);
    const charId = selectedProfileRaider.bnetCharacterId ?? profileBlp?.bnetCharacterId ?? 0;
    if (!charId) {
      setProfileError('Character needs a Battle.net ID before editing BLP.');
      return;
    }
    const numeric = Math.max(0, Math.round(Number(blpDraft) || 0));
    setSavingBlp(true);
    setProfileError(null);
    setProfileSuccess(null);
    try {
      await rpcSetCharacterBlp({
        guildId,
        passcode: officerPasscode,
        bnetCharacterId: charId,
        characterName: selectedProfileRaider.name,
        characterSlug: toSlug(selectedProfileRaider.name),
        bonusRoll: numeric,
        reason: blpReasonDraft.trim() || 'Manual officer adjustment',
      });
      const nextBlp = await fetchBlpBalances(guildId);
      setBlpBalances(nextBlp);
      setBlpReasonDraft('');
      setProfileSuccess(`Saved +${numeric} BLP for ${selectedProfileRaider.name}.`);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Failed to save BLP.');
    } finally {
      setSavingBlp(false);
    }
  };

  const handleDeleteProfileAward = async (award: LootAward) => {
    if (!guildId) return;
    if (!window.confirm(`Delete "${award.itemName}" from ${award.characterName}'s loot history?`)) {
      return;
    }
    setDeletingAwardId(award.id);
    setProfileError(null);
    setProfileSuccess(null);
    try {
      await rpcDeleteLootAward(guildId, officerPasscode, award.id);
      const nextAwards = await fetchLootAwards(guildId);
      setAwards(nextAwards);
      setProfileSuccess(`Removed ${award.itemName}.`);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Failed to delete loot award.');
    } finally {
      setDeletingAwardId(null);
    }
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
        onSelectRaider={openCharacterProfile}
        craftRequests={craftRequests}
        discordLinks={discordLinks}
        pinnedRecipes={pinnedRecipes}
        onTogglePin={handleTogglePin}
        bnetStatus={bnetStatus}
        guildId={guildId}
        officerPasscode={officerPasscode}
        onCraftRequestsUpdated={handleRefreshCraftRequests}
      />

      {selectedProfileRaider &&
        (() => {
          const profileAwards = getAwardsForRaider(selectedProfileRaider);
          const profileBlp = getBlpForRaider(selectedProfileRaider);
          return (
            <CharacterProfileModal
              character={{
                name: selectedProfileRaider.name,
                slug: toSlug(selectedProfileRaider.name),
                classId: selectedProfileRaider.classId,
                bnetCharacterId:
                  selectedProfileRaider.bnetCharacterId ??
                  profileBlp?.bnetCharacterId ??
                  null,
                bonusRoll: profileBlp?.bonusRoll ?? 0,
                blpReason: profileBlp?.lastReason ?? null,
                totalAwardsCount: profileAwards.length,
              }}
              awards={profileAwards}
              professions={getProfessionsForRaider(selectedProfileRaider)}
              avatarUrl={getAuditForRaider(selectedProfileRaider)?.avatarUrl ?? null}
              canEdit={canEdit}
              blpDraft={blpDraft}
              blpReasonDraft={blpReasonDraft}
              savingBlp={savingBlp}
              deletingAwardId={deletingAwardId}
              modalError={profileError}
              modalSuccess={profileSuccess}
              onBlpDraftChange={setBlpDraft}
              onBlpReasonDraftChange={setBlpReasonDraft}
              onSaveBlp={handleSaveProfileBlp}
              onDeleteAward={handleDeleteProfileAward}
              onClose={() => setSelectedProfileRaider(null)}
            />
          );
        })()}
    </div>
  );
}
