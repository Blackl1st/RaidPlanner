import {
  useCallback,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  CharacterProfileContext,
  type OpenCharacterProfileTarget,
} from '../lib/characterProfileContext';
import { fetchCharacterAudits } from '../lib/communityApi';
import { fetchCharacterProfessions } from '../lib/professionsApi';
import {
  fetchBlpBalances,
  fetchLootAwards,
  fetchSrWeeks,
  rpcDeleteLootAward,
  rpcSetCharacterBlp,
} from '../lib/softresApi';
import type {
  BlpBalance,
  CharacterAudit,
  CharacterProfession,
  LootAward,
  Raider,
  SrWeek,
} from '../types';
import { isCountedLootAward } from '../utils/lootFilters';
import { CharacterProfileModal } from './CharacterProfileModal';

function toSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

interface CharacterProfileProviderProps {
  guildId: string;
  officerPasscode?: string;
  isSupabaseConfigured: boolean;
  raiders: Raider[];
  canEdit: boolean;
  children: ReactNode;
}

export function CharacterProfileProvider({
  guildId,
  officerPasscode = '',
  isSupabaseConfigured,
  raiders,
  canEdit,
  children,
}: CharacterProfileProviderProps) {
  const [activeTarget, setActiveTarget] = useState<OpenCharacterProfileTarget | null>(null);
  const [awards, setAwards] = useState<LootAward[]>([]);
  const [weeks, setWeeks] = useState<SrWeek[]>([]);
  const [blpBalances, setBlpBalances] = useState<BlpBalance[]>([]);
  const [professions, setProfessions] = useState<CharacterProfession[]>([]);
  const [audits, setAudits] = useState<CharacterAudit[]>([]);
  const [blpDraft, setBlpDraft] = useState('0');
  const [blpReasonDraft, setBlpReasonDraft] = useState('');
  const [savingBlp, setSavingBlp] = useState(false);
  const [deletingAwardId, setDeletingAwardId] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [modalSuccess, setModalSuccess] = useState<string | null>(null);

  const loadedGuildRef = useRef<string | null>(null);
  const inFlightRef = useRef<Promise<void> | null>(null);

  const findRaiderForTarget = useCallback(
    (target: OpenCharacterProfileTarget): Raider | null => {
      const slug = toSlug(target.name);
      return (
        raiders.find((r) => {
          if (
            target.bnetCharacterId &&
            r.bnetCharacterId &&
            Number(r.bnetCharacterId) === Number(target.bnetCharacterId)
          ) {
            return true;
          }
          return toSlug(r.name) === slug;
        }) ?? null
      );
    },
    [raiders],
  );

  const findBlp = useCallback(
    (
      name: string,
      bnetCharacterId: number | null | undefined,
      source: BlpBalance[],
    ): BlpBalance | null => {
      const slug = toSlug(name);
      return (
        source.find((b) => {
          if (
            bnetCharacterId &&
            Number(b.bnetCharacterId) === Number(bnetCharacterId)
          ) {
            return true;
          }
          const bSlug = b.characterSlug ? toSlug(b.characterSlug) : toSlug(b.characterName);
          return bSlug === slug;
        }) ?? null
      );
    },
    [],
  );

  const loadGuildData = useCallback(
    async (force = false, targetForDraft?: OpenCharacterProfileTarget) => {
      if (!guildId || !isSupabaseConfigured) return;
      if (!force && loadedGuildRef.current === guildId) return;
      if (inFlightRef.current && !force) {
        await inFlightRef.current;
        return;
      }

      const promise = Promise.all([
        fetchLootAwards(guildId).catch(() => [] as LootAward[]),
        fetchSrWeeks(guildId).then((r) => r.weeks).catch(() => [] as SrWeek[]),
        fetchBlpBalances(guildId).catch(() => [] as BlpBalance[]),
        fetchCharacterProfessions(guildId).catch(() => [] as CharacterProfession[]),
        fetchCharacterAudits(guildId).catch(() => [] as CharacterAudit[]),
      ]).then(([nextAwards, nextWeeks, nextBlp, nextProfessions, nextAudits]) => {
        loadedGuildRef.current = guildId;
        setAwards(nextAwards);
        setWeeks(nextWeeks);
        setBlpBalances(nextBlp);
        setProfessions(nextProfessions);
        setAudits(nextAudits);
        if (targetForDraft) {
          const matched = findRaiderForTarget(targetForDraft);
          const blp = findBlp(
            matched?.name ?? targetForDraft.name,
            targetForDraft.bnetCharacterId ?? matched?.bnetCharacterId ?? null,
            nextBlp,
          );
          setBlpDraft(String(blp?.bonusRoll ?? 0));
        }
      });

      inFlightRef.current = promise;
      try {
        await promise;
      } finally {
        inFlightRef.current = null;
      }
    },
    [findBlp, findRaiderForTarget, guildId, isSupabaseConfigured],
  );

  const invalidateCharacterCache = useCallback(() => {
    loadedGuildRef.current = null;
  }, []);

  const openCharacterProfile = useCallback(
    (target: OpenCharacterProfileTarget) => {
      const matched = findRaiderForTarget(target);
      const charId = target.bnetCharacterId ?? matched?.bnetCharacterId ?? null;
      const cachedBlp = findBlp(matched?.name ?? target.name, charId, blpBalances);

      setActiveTarget(target);
      setBlpDraft(String(cachedBlp?.bonusRoll ?? 0));
      setBlpReasonDraft('');
      setModalError(null);
      setModalSuccess(null);

      void loadGuildData(loadedGuildRef.current !== guildId, target);
    },
    [blpBalances, findBlp, findRaiderForTarget, guildId, loadGuildData],
  );

  const handleClose = () => setActiveTarget(null);

  const handleSaveBlp = async () => {
    if (!guildId || !activeTarget) return;
    const matched = findRaiderForTarget(activeTarget);
    const displayName = matched?.name ?? activeTarget.name;
    const slug = toSlug(displayName);
    const existingBlp = findBlp(
      displayName,
      activeTarget.bnetCharacterId ?? matched?.bnetCharacterId ?? null,
      blpBalances,
    );
    const charId =
      activeTarget.bnetCharacterId ??
      matched?.bnetCharacterId ??
      existingBlp?.bnetCharacterId ??
      null;

    if (!charId) {
      setModalError('Character must be linked to Battle.net to adjust BLP.');
      return;
    }

    const parsed = Number(blpDraft);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setModalError('Enter a valid non-negative number for BLP.');
      return;
    }

    const rounded = Math.round(parsed);
    const reason = blpReasonDraft.trim() || 'Manual officer adjustment';
    setModalError(null);
    setModalSuccess(null);
    setSavingBlp(true);
    try {
      if (activeTarget.onSaveBlp) {
        await activeTarget.onSaveBlp({
          bnetCharacterId: charId,
          characterName: displayName,
          characterSlug: slug,
          bonusRoll: rounded,
          reason,
        });
      } else {
        await rpcSetCharacterBlp({
          guildId,
          passcode: officerPasscode,
          bnetCharacterId: charId,
          characterName: displayName,
          characterSlug: slug,
          bonusRoll: rounded,
          reason,
        });
      }
      const nextBlp = await fetchBlpBalances(guildId);
      setBlpBalances(nextBlp);
      setBlpReasonDraft('');
      setModalSuccess(`Saved +${rounded} BLP for ${displayName}.`);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to save BLP.');
    } finally {
      setSavingBlp(false);
    }
  };

  const handleDeleteAward = async (award: LootAward) => {
    if (!guildId || !activeTarget) return;
    if (!window.confirm(`Delete "${award.itemName}" from ${award.characterName}'s history?`)) {
      return;
    }
    setModalError(null);
    setModalSuccess(null);
    setDeletingAwardId(award.id);
    try {
      if (activeTarget.onDeleteAward) {
        await activeTarget.onDeleteAward(award);
      } else {
        await rpcDeleteLootAward(guildId, officerPasscode, award.id);
      }
      setAwards((prev) => prev.filter((a) => a.id !== award.id));
      setModalSuccess(`Removed "${award.itemName}".`);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to delete award.');
    } finally {
      setDeletingAwardId(null);
    }
  };

  let modalNode: ReactNode = null;
  if (activeTarget) {
    const matched = findRaiderForTarget(activeTarget);
    const displayName = matched?.name ?? activeTarget.name;
    const slug = toSlug(displayName);
    const charId =
      activeTarget.bnetCharacterId ?? matched?.bnetCharacterId ?? null;
    const profileBlp = findBlp(displayName, charId, blpBalances);
    const resolvedCharId = charId ?? profileBlp?.bnetCharacterId ?? null;
    const resolvedClassId =
      activeTarget.classId ?? matched?.classId ?? null;

    // Always apply the shared per-week enabled-raids + excluded-item rule identically everywhere
    const profileAwards = awards
      .filter((a) => {
        if (!isCountedLootAward(a, weeks)) return false;
        if (
          resolvedCharId !== null &&
          a.bnetCharacterId !== null &&
          Number(a.bnetCharacterId) === Number(resolvedCharId)
        ) {
          return true;
        }
        const awardSlug = a.characterSlug
          ? toSlug(a.characterSlug)
          : toSlug(a.characterName);
        return awardSlug === slug;
      })
      .sort((a, b) => b.awardedAt.localeCompare(a.awardedAt));

    const profileProfessions = professions
      .filter((p) => {
        if (
          resolvedCharId !== null &&
          p.bnetCharacterId > 0 &&
          Number(p.bnetCharacterId) === Number(resolvedCharId)
        ) {
          return true;
        }
        const pSlug = p.characterSlug
          ? toSlug(p.characterSlug)
          : toSlug(p.characterName);
        return pSlug === slug;
      })
      .sort((a, b) => {
        if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
        return a.professionName.localeCompare(b.professionName);
      });

    const profileAudit =
      audits.find((a) => {
        if (
          resolvedCharId !== null &&
          a.bnetCharacterId > 0 &&
          Number(a.bnetCharacterId) === Number(resolvedCharId)
        ) {
          return true;
        }
        const aSlug = a.characterSlug
          ? toSlug(a.characterSlug)
          : toSlug(a.characterName);
        return aSlug === slug;
      }) ?? null;

    modalNode = (
      <CharacterProfileModal
        character={{
          name: displayName,
          slug,
          classId: resolvedClassId,
          bnetCharacterId: resolvedCharId,
          bonusRoll: profileBlp?.bonusRoll ?? 0,
          blpReason: profileBlp?.lastReason ?? null,
          totalAwardsCount: profileAwards.length,
        }}
        awards={profileAwards}
        professions={profileProfessions}
        avatarUrl={profileAudit?.avatarUrl ?? null}
        canEdit={canEdit}
        blpDraft={blpDraft}
        blpReasonDraft={blpReasonDraft}
        savingBlp={savingBlp}
        deletingAwardId={deletingAwardId}
        modalError={modalError}
        modalSuccess={modalSuccess}
        onBlpDraftChange={setBlpDraft}
        onBlpReasonDraftChange={setBlpReasonDraft}
        onSaveBlp={() => void handleSaveBlp()}
        onDeleteAward={(award) => void handleDeleteAward(award)}
        onOpenLogLoot={
          activeTarget.onOpenLogLoot
            ? (name) => {
                const cb = activeTarget.onOpenLogLoot;
                setActiveTarget(null);
                cb?.(name);
              }
            : undefined
        }
        onClose={handleClose}
      />
    );
  }

  return (
    <CharacterProfileContext.Provider
      value={{ openCharacterProfile, invalidateCharacterCache }}
    >
      {children}
      {modalNode}
    </CharacterProfileContext.Provider>
  );
}
