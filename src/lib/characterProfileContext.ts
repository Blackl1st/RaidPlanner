import { createContext, useContext } from 'react';
import type { LootAward, WowClassId } from '../types';

export interface OpenCharacterProfileTarget {
  name: string;
  bnetCharacterId?: number | null;
  classId?: WowClassId | null;
  onOpenLogLoot?: (charName: string) => void;
  onDeleteAward?: (award: LootAward) => Promise<void>;
  onSaveBlp?: (params: {
    bnetCharacterId: number;
    characterName: string;
    characterSlug: string;
    bonusRoll: number;
    reason: string;
  }) => Promise<void>;
}

export interface CharacterProfileContextValue {
  openCharacterProfile: (target: OpenCharacterProfileTarget) => void;
  invalidateCharacterCache: () => void;
}

export const CharacterProfileContext =
  createContext<CharacterProfileContextValue | null>(null);

export function useCharacterProfile(): CharacterProfileContextValue {
  const ctx = useContext(CharacterProfileContext);
  if (!ctx) {
    return {
      openCharacterProfile: () => {},
      invalidateCharacterCache: () => {},
    };
  }
  return ctx;
}
