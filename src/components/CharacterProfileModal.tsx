import {
  Award,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Hammer,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  FOREVER_RAID_LOOT_CATALOG,
  normalizeSlotCategory,
} from '../data/foreverLootCatalog';
import { WOW_CLASSES } from '../data/wowForever';
import type {
  CharacterProfession,
  LootAward,
  LootCategory,
  WowClassId,
} from '../types';

export interface CharacterProfileModalData {
  name: string;
  slug: string;
  classId: WowClassId | null;
  bnetCharacterId: number | null;
  bonusRoll: number;
  blpReason: string | null;
  totalAwardsCount: number;
}

interface CharacterProfileModalProps {
  character: CharacterProfileModalData;
  avatarUrl?: string | null;
  awards: LootAward[];
  professions?: CharacterProfession[];
  canEdit: boolean;
  blpDraft: string;
  blpReasonDraft: string;
  savingBlp: boolean;
  deletingAwardId: string | null;
  modalError: string | null;
  modalSuccess: string | null;
  hasActiveFilters?: boolean;
  modalShowAllLoot?: boolean;
  onToggleShowAllLoot?: () => void;
  onBlpDraftChange: (value: string) => void;
  onBlpReasonDraftChange: (value: string) => void;
  onSaveBlp: () => void | Promise<void>;
  onDeleteAward: (award: LootAward) => void | Promise<void>;
  onOpenLogLoot?: (characterName: string) => void;
  onClose: () => void;
}

const CATEGORY_META: Record<
  LootCategory,
  {
    label: string;
    color: string;
    pillClass: string;
  }
> = {
  offspec: {
    label: 'Offspec',
    color: '#eab308',
    pillClass: 'border-[#eab308]/40 bg-[#eab308]/15 text-[#fde047]',
  },
  mainspec: {
    label: 'Mainspec',
    color: '#22c55e',
    pillClass: 'border-[#22c55e]/40 bg-[#22c55e]/15 text-[#86efac]',
  },
  soft_reserve: {
    label: 'Soft Reserve',
    color: '#a855f7',
    pillClass: 'border-[#a855f7]/40 bg-[#a855f7]/15 text-[#d8b4fe]',
  },
};

const CATEGORY_ORDER: LootCategory[] = ['offspec', 'mainspec', 'soft_reserve'];

function getClassColor(classId: WowClassId | null): string {
  if (!classId) return '#f2f3f5';
  return WOW_CLASSES[classId]?.color ?? '#f2f3f5';
}

function findInstanceName(raidId: string | undefined): string {
  if (!raidId) return '';
  return FOREVER_RAID_LOOT_CATALOG.find((r) => r.id === raidId)?.name ?? '';
}

function getSourceLabel(source: string): string {
  if (!source) return 'Manual';
  if (source === 'gargul_csv') return 'Gargul CSV';
  if (source === 'gargul_json') return 'Gargul JSON';
  if (source === 'manual') return 'Manual';
  return source;
}

function formatFullDate(iso: string | null | undefined): string {
  if (!iso) return 'Unknown date';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Unknown date';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function CharacterProfileModal({
  character,
  avatarUrl,
  awards,
  professions,
  canEdit,
  blpDraft,
  blpReasonDraft,
  savingBlp,
  deletingAwardId,
  modalError,
  modalSuccess,
  hasActiveFilters = false,
  modalShowAllLoot = false,
  onToggleShowAllLoot,
  onBlpDraftChange,
  onBlpReasonDraftChange,
  onSaveBlp,
  onDeleteAward,
  onOpenLogLoot,
  onClose,
}: CharacterProfileModalProps) {
  const [expandedProfessionId, setExpandedProfessionId] = useState<number | null>(
    null,
  );
  const [recipeSearch, setRecipeSearch] = useState('');
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);

  const sortedProfessions = useMemo(() => {
    if (!professions || professions.length === 0) return [];
    return [...professions].sort((a, b) => {
      if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
      return a.professionName.localeCompare(b.professionName);
    });
  }, [professions]);

  const expandedProfession = useMemo(() => {
    if (expandedProfessionId === null) return null;
    return (
      sortedProfessions.find((p) => p.professionId === expandedProfessionId) ??
      null
    );
  }, [expandedProfessionId, sortedProfessions]);

  const filteredExpandedRecipes = useMemo(() => {
    if (!expandedProfession) return [];
    const q = recipeSearch.trim().toLowerCase();
    const list = [...expandedProfession.knownRecipes].sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    if (!q) return list;
    return list.filter((r) => r.name.toLowerCase().includes(q));
  }, [expandedProfession, recipeSearch]);

  const handleToggleProfession = (professionId: number) => {
    setRecipeSearch('');
    setExpandedProfessionId((prev) =>
      prev === professionId ? null : professionId,
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#3f4147] bg-[#313338] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#3f4147] bg-[#2b2d31] px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            {avatarUrl && failedAvatarUrl !== avatarUrl && (
              <img
                src={avatarUrl}
                alt={character.name}
                onError={() => setFailedAvatarUrl(avatarUrl)}
                className="h-12 w-12 shrink-0 rounded-lg border border-[#3f4147] bg-[#1e1f22] object-cover"
              />
            )}
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3
                  className="text-lg font-bold"
                  style={{ color: getClassColor(character.classId) }}
                >
                  {character.name}
                </h3>
                {character.classId && (
                  <span className="text-xs font-medium text-[#949ba4]">
                    {WOW_CLASSES[character.classId].name}
                  </span>
                )}
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                    character.bonusRoll > 0
                      ? 'border-[#a855f7]/45 bg-[#a855f7]/15 text-[#d8b4fe]'
                      : 'border-[#3f4147] bg-[#1e1f22] text-[#b5bac1]'
                  }`}
                >
                  <Award size={11} />+{character.bonusRoll} BLP
                </span>
              </div>
              {character.blpReason && (
                <p className="text-[11px] text-[#949ba4]">
                  Last BLP note: {character.blpReason}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {canEdit && onOpenLogLoot && (
              <button
                type="button"
                onClick={() => onOpenLogLoot(character.name)}
                className="inline-flex items-center gap-1 rounded-md bg-[#5865f2] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#4752c4]"
              >
                <Plus size={12} />
                Log Loot
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1 text-[#949ba4] hover:bg-[#3f4147] hover:text-[#f2f3f5]"
              aria-label="Close modal"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Category Breakdown */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-lg border border-[#3f4147] bg-[#2b2d31] px-3 py-2">
              <div className="text-[11px] text-[#949ba4]">Total</div>
              <div className="text-lg font-bold tabular-nums text-[#f2f3f5]">
                {awards.length}
              </div>
            </div>
            {CATEGORY_ORDER.map((cat) => {
              const meta = CATEGORY_META[cat];
              const count = awards.filter((a) => a.category === cat).length;
              return (
                <div
                  key={cat}
                  className="rounded-lg border border-[#3f4147] bg-[#2b2d31] px-3 py-2"
                >
                  <div className="flex items-center gap-1.5 text-[11px] text-[#b5bac1]">
                    <span
                      className="h-2 w-2 rounded-xs"
                      style={{ backgroundColor: meta.color }}
                    />
                    {meta.label}
                  </div>
                  <div className="text-lg font-bold tabular-nums text-[#f2f3f5]">
                    {count}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Officer Inline BLP Adjuster */}
          {canEdit && (
            <div className="rounded-lg border border-[#3f4147] bg-[#1e1f22] p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#f2f3f5]">
                  Adjust Bonus Roll (BLP)
                </span>
                {!character.bnetCharacterId && (
                  <span className="text-[11px] text-[#eab308]">
                    Requires Battle.net linked character
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={blpDraft}
                  disabled={!character.bnetCharacterId || savingBlp}
                  onChange={(e) => onBlpDraftChange(e.target.value)}
                  className="w-24 rounded-md border border-[#3f4147] bg-[#2b2d31] px-2.5 py-1.5 text-xs tabular-nums text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none disabled:opacity-50"
                  placeholder="0"
                />
                <input
                  type="text"
                  value={blpReasonDraft}
                  disabled={!character.bnetCharacterId || savingBlp}
                  onChange={(e) => onBlpReasonDraftChange(e.target.value)}
                  className="min-w-[160px] flex-1 rounded-md border border-[#3f4147] bg-[#2b2d31] px-2.5 py-1.5 text-xs text-[#f2f3f5] placeholder-[#949ba4] focus:border-[#5865f2] focus:outline-none disabled:opacity-50"
                  placeholder="Reason (optional)"
                />
                <button
                  type="button"
                  disabled={!character.bnetCharacterId || savingBlp}
                  onClick={() => void onSaveBlp()}
                  className="rounded-md bg-purple-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-purple-500 disabled:opacity-50"
                >
                  {savingBlp ? 'Saving...' : 'Save BLP'}
                </button>
              </div>
            </div>
          )}

          {modalError && (
            <div className="rounded-md border border-[#f23f42]/45 bg-[#f23f42]/10 px-3 py-2 text-xs text-[#fda4af]">
              {modalError}
            </div>
          )}
          {modalSuccess && (
            <div className="rounded-md border border-[#22c55e]/40 bg-[#22c55e]/10 px-3 py-2 text-xs text-[#86efac]">
              {modalSuccess}
            </div>
          )}

          {/* Professions & Known Recipes */}
          {sortedProfessions.length > 0 && (
            <div className="space-y-2 rounded-lg border border-[#3f4147] bg-[#2b2d31]/80 p-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#949ba4]">
                  <Hammer size={12} />
                  Professions &amp; Known Recipes
                </h4>
                <span className="text-[10px] text-[#7c828d]">
                  Click a profession to search recipes
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {sortedProfessions.map((prof) => {
                  const pct =
                    prof.maxSkillPoints > 0
                      ? Math.min(
                          100,
                          Math.round(
                            (prof.skillPoints / prof.maxSkillPoints) * 100,
                          ),
                        )
                      : 0;
                  const isOpen =
                    expandedProfession?.professionId === prof.professionId;
                  const recipeCount = prof.knownRecipes.length;

                  return (
                    <button
                      key={prof.professionId}
                      type="button"
                      onClick={() => handleToggleProfession(prof.professionId)}
                      className={`flex flex-col gap-1.5 rounded-md border px-2.5 py-2 text-left transition-colors ${
                        isOpen
                          ? 'border-[#5865f2] bg-[#1e1f22]'
                          : 'border-[#3f4147] bg-[#1e1f22]/75 hover:border-[#5865f2]/60 hover:bg-[#1e1f22]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate text-xs font-semibold text-[#f2f3f5]">
                            {prof.professionName}
                          </span>
                          {!prof.isPrimary && (
                            <span className="shrink-0 rounded bg-[#2b2d31] px-1 py-0.5 text-[9px] font-medium uppercase tracking-wide text-[#949ba4]">
                              2nd
                            </span>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="rounded-full border border-[#3f4147] bg-[#2b2d31] px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-[#b5bac1]">
                            {recipeCount}{' '}
                            {recipeCount === 1 ? 'recipe' : 'recipes'}
                          </span>
                          {isOpen ? (
                            <ChevronUp size={13} className="text-[#949ba4]" />
                          ) : (
                            <ChevronDown size={13} className="text-[#949ba4]" />
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#2b2d31]">
                          <div
                            className={`h-full rounded-full ${
                              pct >= 100 ? 'bg-[#23a559]' : 'bg-[#5865f2]'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="text-[10px] font-medium tabular-nums text-[#949ba4]">
                          {prof.skillPoints} / {prof.maxSkillPoints}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {expandedProfession && (
                <div className="overflow-hidden rounded-lg border border-[#3f4147] bg-[#1e1f22]">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3f4147] bg-[#232428] px-3 py-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{
                          backgroundColor: expandedProfession.isPrimary
                            ? '#5865f2'
                            : '#949ba4',
                        }}
                      />
                      <span className="text-xs font-semibold text-[#f2f3f5]">
                        {expandedProfession.professionName}
                      </span>
                      <span className="rounded-full bg-[#313338] px-2 py-0.5 text-[10px] font-medium tabular-nums text-[#b5bac1]">
                        {filteredExpandedRecipes.length}
                        {recipeSearch.trim()
                          ? ` / ${expandedProfession.knownRecipes.length}`
                          : ''}
                      </span>
                    </div>
                    <div className="relative min-w-[160px] max-w-[230px] flex-1">
                      <Search
                        size={12}
                        className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#949ba4]"
                      />
                      <input
                        type="text"
                        value={recipeSearch}
                        onChange={(e) => setRecipeSearch(e.target.value)}
                        placeholder={`Filter ${expandedProfession.knownRecipes.length} recipes...`}
                        className="w-full rounded-md border border-[#3f4147] bg-[#1e1f22] py-1 pl-7 pr-6 text-[11px] text-[#f2f3f5] placeholder-[#7c828d] focus:border-[#5865f2] focus:outline-none"
                      />
                      {recipeSearch && (
                        <button
                          type="button"
                          onClick={() => setRecipeSearch('')}
                          aria-label="Clear recipe filter"
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-[#949ba4] hover:text-white"
                        >
                          <X size={11} />
                        </button>
                      )}
                    </div>
                  </div>

                  {filteredExpandedRecipes.length === 0 ? (
                    <div className="py-6 text-center text-xs text-[#949ba4]">
                      {expandedProfession.knownRecipes.length === 0
                        ? 'No known recipes synced for this profession yet.'
                        : 'No recipes match your filter.'}
                    </div>
                  ) : (
                    <div className="max-h-56 overflow-y-auto">
                      <ul className="grid grid-cols-1 divide-y divide-[#3f4147]/35 sm:grid-cols-2 sm:divide-y-0">
                        {filteredExpandedRecipes.map((recipe, idx) => (
                          <li
                            key={`${expandedProfession.professionId}-${recipe.id}-${recipe.name}`}
                            className={`flex items-center gap-2.5 px-3 py-1.5 text-xs text-[#dbdee1] transition-colors hover:bg-[#2b2d31]/80 ${
                              idx >= 2 ? 'sm:border-t sm:border-[#3f4147]/35' : ''
                            } ${
                              idx % 2 === 1 ? 'sm:border-l sm:border-[#3f4147]/35' : ''
                            }`}
                          >
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#5865f2]/65" />
                            <span className="truncate">{recipe.name}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Chronological Item History */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-[#949ba4]">
                Awarded Items ({awards.length})
              </h4>
              {hasActiveFilters && onToggleShowAllLoot && (
                <button
                  type="button"
                  onClick={onToggleShowAllLoot}
                  className="text-[11px] font-medium text-[#949ba4] underline-offset-2 hover:text-[#f2f3f5] hover:underline"
                >
                  {modalShowAllLoot
                    ? 'Show active filter only'
                    : `Show all loot (${character.totalAwardsCount})`}
                </button>
              )}
            </div>

            {awards.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#3f4147] bg-[#2b2d31]/50 px-4 py-8 text-center text-xs text-[#949ba4]">
                No loot awarded
                {hasActiveFilters && !modalShowAllLoot
                  ? ' matching active filters'
                  : ''}{' '}
                yet.
              </div>
            ) : (
              <div className="divide-y divide-[#3f4147]/70 overflow-hidden rounded-lg border border-[#3f4147] bg-[#2b2d31]">
                {awards.map((award) => {
                  const catMeta =
                    CATEGORY_META[award.category] ?? CATEGORY_META.mainspec;
                  const inst =
                    award.instanceName?.trim() || findInstanceName(award.raidId);
                  return (
                    <div
                      key={award.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs hover:bg-[#313338]/70"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          {award.itemId ? (
                            <a
                              href={`https://www.wowhead.com/forever/item=${award.itemId}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-semibold text-[#f2f3f5] hover:text-[#d8b4fe] hover:underline"
                            >
                              {award.itemName}
                              <ExternalLink size={11} className="text-[#949ba4]" />
                            </a>
                          ) : (
                            <span className="font-semibold text-[#f2f3f5]">
                              {award.itemName}
                            </span>
                          )}
                          <span
                            className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold ${catMeta.pillClass}`}
                          >
                            {catMeta.label}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#949ba4]">
                          {award.bossName && <span>{award.bossName}</span>}
                          {award.bossName && inst && <span>·</span>}
                          {inst && <span>{inst}</span>}
                          {(award.bossName || inst) && <span>·</span>}
                          <span>{normalizeSlotCategory(award.slot)}</span>
                          {award.source && award.source !== 'manual' && (
                            <>
                              <span>·</span>
                              <span className="text-[#b5bac1]">
                                {getSourceLabel(award.source)}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="tabular-nums text-[11px] text-[#b5bac1]">
                          {formatFullDate(award.awardedAt)}
                        </span>
                        {canEdit && (
                          <button
                            type="button"
                            disabled={deletingAwardId === award.id}
                            onClick={() => void onDeleteAward(award)}
                            className="rounded p-1 text-[#949ba4] hover:bg-[#f23f42]/15 hover:text-[#fda4af] disabled:opacity-40"
                            title="Delete award"
                            aria-label={`Delete ${award.itemName}`}
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
