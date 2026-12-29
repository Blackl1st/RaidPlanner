import {
  ArrowUpDown,
  Check,
  Crown,
  Edit3,
  Eye,
  EyeOff,
  Link2,
  Search,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  CLASS_LIST,
  getEffectiveSpecDef,
  getRaiderRole,
  isFlexActive,
  ROLE_META,
  WOW_CLASSES,
} from '../data/wowForever';
import {
  fetchCharacterAudits,
  fetchCraftRequests,
  invokeSyncGuildAudits,
} from '../lib/communityApi';
import {
  fetchCharacterProfessions,
  getProfessionShortName,
  invokeSyncGuildProfessions,
} from '../lib/professionsApi';
import {
  fetchBlpBalances,
  fetchLootAwards,
  fetchRaidAttendance,
  fetchSrWeeks,
  rpcDeleteLootAward,
  rpcSetCharacterBlp,
} from '../lib/softresApi';
import { rpcGetDiscordUserLinks } from '../lib/supabaseSync';
import type {
  BlpBalance,
  BnetAccountGroup,
  BnetGuildStatus,
  CharacterAudit,
  CharacterProfession,
  CraftRequest,
  DiscordUserLink,
  LootAward,
  RaidAttendanceSnapshot,
  Raider,
  RaidRole,
  RaidSize,
  SrWeek,
  WowClassId,
} from '../types';
import { isCountedLootAward } from '../utils/lootFilters';
import {
  dedupeAttendanceSnapshots,
  groupAttendanceByNight,
  is20ManAttendance,
} from '../utils/raidAttendance';
import { parseBulkRaiders } from '../utils/raidHelpers';
import { CharacterProfileModal } from './CharacterProfileModal';
import { GuildRecipesPanel } from './GuildRecipesPanel';
import { RaidAttendancePanel } from './RaidAttendancePanel';
import { RaidAuditPanel } from './RaidAuditPanel';
import { RoleIcon } from './RoleIcon';

const RAID_SIZES: RaidSize[] = [10, 20, 40];

function toSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

type SortKey = 'name' | 'class' | 'role' | 'rank' | 'status';
type StatusFilter = 'raiders' | 'nonraiders' | 'all';

interface RosterOverviewTabProps {
  guildId?: string;
  officerPasscode?: string;
  isSupabaseConfigured?: boolean;
  raiders: Raider[];
  raidSize: RaidSize;
  readOnly?: boolean;
  bnetRankLabels?: Record<string, string>;
  bnetAccountGroups?: BnetAccountGroup[];
  bnetStatus?: BnetGuildStatus | null;
  onAddRaider: (raider: Omit<Raider, 'id'>) => void;
  onAddBulkRaiders: (raiders: Omit<Raider, 'id'>[]) => void;
  onUpdateRaider: (
    raiderId: string,
    updates: Partial<
      Pick<
        Raider,
        | 'name'
        | 'alias'
        | 'classId'
        | 'specId'
        | 'flexSpecId'
        | 'flexInSizes'
        | 'onyAttuned'
        | 'isNonRaider'
        | 'mainId'
      >
    >,
  ) => void;
  onSetMainForBnetGroup?: (mainRaiderId: string, groupCharIds: number[]) => void;
  onDeleteRaider: (raiderId: string) => void;
  onSwitchToDraft: () => void;
}

const ROLE_ORDER: Record<RaidRole, number> = {
  tank: 0,
  healer: 1,
  melee: 2,
  ranged: 3,
};

export function RosterOverviewTab({
  guildId,
  officerPasscode = '',
  isSupabaseConfigured = false,
  raiders,
  raidSize,
  readOnly = false,
  bnetRankLabels,
  bnetAccountGroups = [],
  bnetStatus = null,
  onAddRaider,
  onAddBulkRaiders,
  onUpdateRaider,
  onSetMainForBnetGroup,
  onDeleteRaider,
  onSwitchToDraft,
}: RosterOverviewTabProps) {
  const [subTab, setSubTab] = useState<'members' | 'attendance' | 'recipes' | 'audit'>(() => {
    if (typeof window === 'undefined') return 'members';
    const tab = (new URLSearchParams(window.location.search).get('tab') ?? '').toLowerCase();
    if (tab === 'attendance') return 'attendance';
    if (tab === 'recipes') return 'recipes';
    if (tab === 'audit') return 'audit';
    return 'members';
  });
  const [search, setSearch] = useState('');
  const [awards, setAwards] = useState<LootAward[]>([]);
  const [blpBalances, setBlpBalances] = useState<BlpBalance[]>([]);
  const [attendanceSnapshots, setAttendanceSnapshots] = useState<RaidAttendanceSnapshot[]>([]);
  const [srWeeks, setSrWeeks] = useState<SrWeek[]>([]);
  const [professions, setProfessions] = useState<CharacterProfession[]>([]);
  const [audits, setAudits] = useState<CharacterAudit[]>([]);
  const [craftRequests, setCraftRequests] = useState<CraftRequest[]>([]);
  const [discordLinks, setDiscordLinks] = useState<DiscordUserLink[]>([]);
  const [syncingProfessions, setSyncingProfessions] = useState(false);
  const [profSyncMessage, setProfSyncMessage] = useState<string | null>(null);
  const [profSyncError, setProfSyncError] = useState<string | null>(null);
  const [syncingAudits, setSyncingAudits] = useState(false);
  const [auditSyncMessage, setAuditSyncMessage] = useState<string | null>(null);
  const [auditSyncError, setAuditSyncError] = useState<string | null>(null);
  const [selectedProfileRaider, setSelectedProfileRaider] = useState<Raider | null>(null);
  const [blpDraft, setBlpDraft] = useState('0');
  const [blpReasonDraft, setBlpReasonDraft] = useState('');
  const [savingBlp, setSavingBlp] = useState(false);
  const [deletingAwardId, setDeletingAwardId] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (url.searchParams.has('code') || url.searchParams.has('error')) return;
    url.searchParams.set(
      'tab',
      subTab === 'attendance'
        ? 'attendance'
        : subTab === 'recipes'
          ? 'recipes'
          : subTab === 'audit'
            ? 'audit'
            : 'roster',
    );
    url.searchParams.delete('week');
    const next = `${url.pathname}${url.search}${url.hash}`;
    const curr = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (next !== curr) {
      window.history.replaceState(null, '', next);
    }
  }, [subTab]);

  useEffect(() => {
    if (!guildId || !isSupabaseConfigured) return;
    let cancelled = false;
    void Promise.all([
      fetchLootAwards(guildId),
      fetchBlpBalances(guildId),
      fetchRaidAttendance(guildId),
      fetchSrWeeks(guildId).catch(() => ({ weeks: [] as SrWeek[], schemaMissing: false })),
      fetchCharacterProfessions(guildId).catch(() => [] as CharacterProfession[]),
      fetchCharacterAudits(guildId).catch(() => [] as CharacterAudit[]),
      fetchCraftRequests(guildId).catch(() => [] as CraftRequest[]),
      rpcGetDiscordUserLinks(guildId).catch(() => [] as DiscordUserLink[]),
    ])
      .then(
        ([
          nextAwards,
          nextBlp,
          nextAttendance,
          nextWeeks,
          nextProfessions,
          nextAudits,
          nextCraftRequests,
          nextDiscordLinks,
        ]) => {
          if (cancelled) return;
          setAwards(nextAwards);
          setBlpBalances(nextBlp);
          setAttendanceSnapshots(nextAttendance);
          setSrWeeks(nextWeeks.weeks);
          setProfessions(nextProfessions);
          setAudits(nextAudits);
          setCraftRequests(nextCraftRequests);
          setDiscordLinks(nextDiscordLinks);
        },
      )
      .catch(() => {
        // Silently degrade if loot/BLP/attendance tables aren't configured yet
      });
    return () => {
      cancelled = true;
    };
  }, [guildId, isSupabaseConfigured]);

  const twentyManAttendanceCount = useMemo(
    () =>
      groupAttendanceByNight(
        dedupeAttendanceSnapshots(attendanceSnapshots).filter(is20ManAttendance),
      ).length,
    [attendanceSnapshots],
  );

  const uniqueRecipeCount = useMemo(() => {
    const keys = new Set<string>();
    for (const p of professions) {
      for (const r of p.knownRecipes) {
        keys.add(r.id > 0 ? `id:${r.id}` : `name:${r.name.trim().toLowerCase()}`);
      }
    }
    return keys.size;
  }, [professions]);

  const availableProfessions = useMemo(() => {
    const names = new Set<string>();
    for (const p of professions) {
      if (p.isPrimary && p.professionName.trim()) {
        names.add(p.professionName.trim());
      }
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [professions]);

  const getAuditForRaider = (r: Raider): CharacterAudit | null => {
    const slug = toSlug(r.name);
    const hasCharId = r.bnetCharacterId !== undefined && Number(r.bnetCharacterId) > 0;
    return (
      audits.find((a) => {
        if (hasCharId && a.bnetCharacterId > 0 && Number(a.bnetCharacterId) === Number(r.bnetCharacterId)) {
          return true;
        }
        const aSlug = a.characterSlug ? toSlug(a.characterSlug) : toSlug(a.characterName);
        return aSlug === slug;
      }) ?? null
    );
  };

  const handleSyncAudits = async () => {
    if (!guildId) return;
    setSyncingAudits(true);
    setAuditSyncError(null);
    setAuditSyncMessage(null);
    try {
      const res = await invokeSyncGuildAudits({ guildId, passcode: officerPasscode });
      const refreshed = await fetchCharacterAudits(guildId);
      setAudits(refreshed);
      setAuditSyncMessage(
        `Synced ${res.audits_synced} character audit${res.audits_synced === 1 ? '' : 's'} (${res.characters_checked} checked).`,
      );
    } catch (err) {
      setAuditSyncError(err instanceof Error ? err.message : 'Failed to sync audits.');
    } finally {
      setSyncingAudits(false);
    }
  };

  const handleRefreshCraftRequests = async () => {
    if (!guildId) return;
    const next = await fetchCraftRequests(guildId);
    setCraftRequests(next);
  };

  const missingEnchantCount = useMemo(
    () => audits.filter((a) => a.missingEnchants.length > 0).length,
    [audits],
  );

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

  const professionsByRaiderId = useMemo(() => {
    const map = new Map<string, CharacterProfession[]>();
    const byCharId = new Map<number, CharacterProfession[]>();
    const bySlug = new Map<string, CharacterProfession[]>();
    for (const p of professions) {
      if (p.bnetCharacterId > 0) {
        const list = byCharId.get(Number(p.bnetCharacterId)) ?? [];
        list.push(p);
        byCharId.set(Number(p.bnetCharacterId), list);
      }
      const pSlug = p.characterSlug ? toSlug(p.characterSlug) : toSlug(p.characterName);
      if (pSlug) {
        const list = bySlug.get(pSlug) ?? [];
        list.push(p);
        bySlug.set(pSlug, list);
      }
    }
    for (const r of raiders) {
      const matched = new Map<number, CharacterProfession>();
      const hasCharId = r.bnetCharacterId !== undefined && Number(r.bnetCharacterId) > 0;
      if (hasCharId) {
        for (const p of byCharId.get(Number(r.bnetCharacterId)) ?? []) {
          matched.set(p.professionId, p);
        }
      }
      const rSlug = toSlug(r.name);
      if (rSlug) {
        for (const p of bySlug.get(rSlug) ?? []) {
          if (!matched.has(p.professionId)) matched.set(p.professionId, p);
        }
      }
      const sorted = Array.from(matched.values()).sort((a, b) => {
        if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
        return a.professionName.localeCompare(b.professionName);
      });
      if (sorted.length > 0) map.set(r.id, sorted);
    }
    return map;
  }, [professions, raiders]);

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

  const getAwardsForRaider = (r: Raider): LootAward[] => {
    const slug = toSlug(r.name);
    return awards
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

  const getBlpForRaider = (r: Raider): BlpBalance | null => {
    const slug = toSlug(r.name);
    return (
      blpBalances.find((b) => {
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

  const openCharacterProfile = (r: Raider) => {
    const blp = getBlpForRaider(r);
    setSelectedProfileRaider(r);
    setBlpDraft(String(blp?.bonusRoll ?? 0));
    setBlpReasonDraft('');
    setProfileError(null);
    setProfileSuccess(null);
  };

  const handleSaveProfileBlp = async () => {
    if (!selectedProfileRaider || !guildId) return;
    const blp = getBlpForRaider(selectedProfileRaider);
    const charId = selectedProfileRaider.bnetCharacterId ?? blp?.bnetCharacterId ?? null;
    if (!charId) {
      setProfileError('Character must be linked to Battle.net to adjust BLP.');
      return;
    }
    const parsed = Number(blpDraft);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setProfileError('Enter a valid non-negative number for BLP.');
      return;
    }
    setProfileError(null);
    setProfileSuccess(null);
    setSavingBlp(true);
    try {
      const slug = toSlug(selectedProfileRaider.name);
      await rpcSetCharacterBlp({
        guildId,
        passcode: officerPasscode,
        bnetCharacterId: charId,
        characterName: selectedProfileRaider.name,
        characterSlug: slug,
        bonusRoll: Math.round(parsed),
        reason: blpReasonDraft.trim() || 'Manual officer adjustment',
      });
      const refreshed = await fetchBlpBalances(guildId);
      setBlpBalances(refreshed);
      setBlpReasonDraft('');
      setProfileSuccess(`Saved +${Math.round(parsed)} BLP.`);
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
    setProfileError(null);
    setProfileSuccess(null);
    setDeletingAwardId(award.id);
    try {
      await rpcDeleteLootAward(guildId, officerPasscode, award.id);
      setAwards((prev) => prev.filter((a) => a.id !== award.id));
      setProfileSuccess(`Removed "${award.itemName}".`);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Failed to delete award.');
    } finally {
      setDeletingAwardId(null);
    }
  };
  const [roleFilter, setRoleFilter] = useState<RaidRole | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [professionFilter, setProfessionFilter] = useState<string>('all');
  const [onyOnlyFilter, setOnyOnlyFilter] = useState<boolean>(false);
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  // Quick Add state
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newAlias, setNewAlias] = useState('');
  const [newClassId, setNewClassId] = useState<WowClassId>('warrior');
  const [newSpecId, setNewSpecId] = useState<string>(WOW_CLASSES.warrior.specs[0].id);
  const [newFlexSpecId, setNewFlexSpecId] = useState<string>('');
  const [newFlexSizes, setNewFlexSizes] = useState<RaidSize[]>([]);
  const [newOnyAttuned, setNewOnyAttuned] = useState<boolean>(false);
  const [newIsNonRaider, setNewIsNonRaider] = useState<boolean>(false);

  // Bulk Paste state
  const [showBulk, setShowBulk] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [bulkErrors, setBulkErrors] = useState<string[]>([]);

  // Inline Name & Alias Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftAlias, setDraftAlias] = useState('');

  const raiderById = useMemo(() => {
    const map = new Map<string, Raider>();
    for (const r of raiders) map.set(r.id, r);
    return map;
  }, [raiders]);

  // Map bnet_character_id -> shared Battle.net account group
  const bnetGroupByCharId = useMemo(() => {
    const map = new Map<number, BnetAccountGroup>();
    for (const g of bnetAccountGroups) {
      for (const cid of g.character_ids) {
        map.set(cid, g);
      }
    }
    return map;
  }, [bnetAccountGroups]);

  // Counts for header stats
  const counts = useMemo(() => {
    let activeRaiders = 0;
    let nonRaiders = 0;
    let ony = 0;
    let alts = 0;
    for (const r of raiders) {
      if (r.isNonRaider) nonRaiders += 1;
      else activeRaiders += 1;
      if (r.onyAttuned) ony += 1;
      if (r.mainId) alts += 1;
    }
    return { total: raiders.length, activeRaiders, nonRaiders, ony, alts };
  }, [raiders]);

  const altsCountByMainId = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of raiders) {
      if (r.mainId) {
        map.set(r.mainId, (map.get(r.mainId) ?? 0) + 1);
      }
    }
    return map;
  }, [raiders]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const filteredRaiders = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = raiders.filter((r) => {
      if (statusFilter === 'raiders' && r.isNonRaider) return false;
      if (statusFilter === 'nonraiders' && !r.isNonRaider) return false;
      if (onyOnlyFilter && !r.onyAttuned) return false;
      const role = getRaiderRole(r, raidSize);
      if (roleFilter !== 'all' && role !== roleFilter) return false;
      if (professionFilter !== 'all') {
        const raiderProfs = professionsByRaiderId.get(r.id) ?? [];
        const hasProf = raiderProfs.some(
          (p) => p.isPrimary && p.professionName === professionFilter,
        );
        if (!hasProf) return false;
      }
      if (q) {
        const clsName = WOW_CLASSES[r.classId]?.name.toLowerCase() ?? '';
        const specName = getEffectiveSpecDef(r, raidSize).name.toLowerCase();
        const rankLabel =
          typeof r.bnetGuildRank === 'number'
            ? (bnetRankLabels?.[String(r.bnetGuildRank)] ?? `rank ${r.bnetGuildRank}`).toLowerCase()
            : '';
        const mainName = r.mainId ? (raiderById.get(r.mainId)?.name.toLowerCase() ?? '') : '';
        const hit =
          r.name.toLowerCase().includes(q) ||
          (r.alias ?? '').toLowerCase().includes(q) ||
          clsName.includes(q) ||
          specName.includes(q) ||
          rankLabel.includes(q) ||
          mainName.includes(q);
        if (!hit) return false;
      }
      return true;
    });

    const dir = sortDir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'name') {
        cmp = a.name.localeCompare(b.name);
      } else if (sortKey === 'class') {
        cmp = a.classId.localeCompare(b.classId) || a.name.localeCompare(b.name);
      } else if (sortKey === 'role') {
        cmp =
          ROLE_ORDER[getRaiderRole(a, raidSize)] - ROLE_ORDER[getRaiderRole(b, raidSize)] ||
          a.name.localeCompare(b.name);
      } else if (sortKey === 'rank') {
        cmp =
          (a.bnetGuildRank ?? 99) - (b.bnetGuildRank ?? 99) || a.name.localeCompare(b.name);
      } else if (sortKey === 'status') {
        cmp = Number(Boolean(a.isNonRaider)) - Number(Boolean(b.isNonRaider)) || a.name.localeCompare(b.name);
      }
      return cmp * dir;
    });
    return list;
  }, [
    bnetRankLabels,
    onyOnlyFilter,
    professionFilter,
    professionsByRaiderId,
    raidSize,
    raiderById,
    raiders,
    roleFilter,
    search,
    sortDir,
    sortKey,
    statusFilter,
  ]);

  const handleClassChange = (nextClass: WowClassId) => {
    setNewClassId(nextClass);
    setNewSpecId(WOW_CLASSES[nextClass].specs[0].id);
    setNewFlexSpecId('');
  };

  const toggleNewFlexSize = (size: RaidSize) => {
    setNewFlexSizes((prev) =>
      prev.includes(size) ? prev.filter((s) => s !== size) : [...prev, size],
    );
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onAddRaider({
      name: trimmed,
      ...(newAlias.trim() ? { alias: newAlias.trim() } : {}),
      classId: newClassId,
      specId: newSpecId,
      onyAttuned: newOnyAttuned,
      isNonRaider: newIsNonRaider,
      ...(newFlexSpecId && newFlexSpecId !== newSpecId
        ? { flexSpecId: newFlexSpecId, flexInSizes: newFlexSizes }
        : {}),
    });
    setNewName('');
    setNewAlias('');
    setNewFlexSpecId('');
    setNewFlexSizes([]);
    setNewOnyAttuned(false);
    setNewIsNonRaider(false);
    setShowAddForm(false);
  };

  const handleBulkSubmit = () => {
    const { parsed, errors } = parseBulkRaiders(bulkText);
    setBulkErrors(errors);
    if (parsed.length > 0) {
      onAddBulkRaiders(parsed);
      if (errors.length === 0) {
        setBulkText('');
        setShowBulk(false);
      }
    }
  };

  const startEditing = (r: Raider) => {
    setEditingId(r.id);
    setDraftName(r.name);
    setDraftAlias(r.alias ?? '');
  };

  const saveEditing = (r: Raider) => {
    const nextName = draftName.trim() || r.name;
    const nextAlias = draftAlias.trim();
    onUpdateRaider(r.id, {
      name: nextName,
      alias: nextAlias || undefined,
    });
    setEditingId(null);
  };

  const mainOptions = useMemo(
    () =>
      raiders
        .filter((r) => !r.mainId)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [raiders],
  );

  return (
    <div className="mx-auto max-w-[1720px] space-y-4 p-4 sm:p-6">
      {/* Sub-Tab Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-[#3f4147] bg-[#2b2d31] p-1">
          <button
            type="button"
            onClick={() => setSubTab('members')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              subTab === 'members'
                ? 'bg-[#5865f2] text-white'
                : 'text-[#b5bac1] hover:bg-[#383a40] hover:text-white'
            }`}
          >
            Members
            <span className="ml-1.5 rounded bg-black/25 px-1.5 py-0.5 text-[10px] tabular-nums">
              {counts.activeRaiders}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('attendance')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              subTab === 'attendance'
                ? 'bg-[#23a559] text-white'
                : 'text-[#b5bac1] hover:bg-[#383a40] hover:text-white'
            }`}
          >
            Attendance
            {twentyManAttendanceCount > 0 && (
              <span className="ml-1.5 rounded bg-black/25 px-1.5 py-0.5 text-[10px] tabular-nums">
                {twentyManAttendanceCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('recipes')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              subTab === 'recipes'
                ? 'bg-amber-600 text-white'
                : 'text-[#b5bac1] hover:bg-[#383a40] hover:text-white'
            }`}
          >
            Recipes
            {uniqueRecipeCount > 0 && (
              <span className="ml-1.5 rounded bg-black/25 px-1.5 py-0.5 text-[10px] tabular-nums">
                {uniqueRecipeCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('audit')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              subTab === 'audit'
                ? 'bg-sky-600 text-white'
                : 'text-[#b5bac1] hover:bg-[#383a40] hover:text-white'
            }`}
          >
            Audit
            {missingEnchantCount > 0 && (
              <span className="ml-1.5 rounded bg-amber-500/30 px-1.5 py-0.5 text-[10px] tabular-nums text-amber-100">
                {missingEnchantCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {subTab === 'attendance' ? (
        <RaidAttendancePanel
          snapshots={attendanceSnapshots}
          weeks={srWeeks}
          raiders={raiders}
        />
      ) : subTab === 'recipes' ? (
        <GuildRecipesPanel
          professions={professions}
          raiders={raiders}
          canEdit={!readOnly}
          syncing={syncingProfessions}
          syncMessage={profSyncMessage}
          syncError={profSyncError}
          onSyncProfessions={handleSyncProfessions}
          onSelectRaider={openCharacterProfile}
          craftRequests={craftRequests}
          discordLinks={discordLinks}
          bnetStatus={bnetStatus}
          guildId={guildId}
          officerPasscode={officerPasscode}
          onCraftRequestsUpdated={handleRefreshCraftRequests}
        />
      ) : subTab === 'audit' ? (
        <RaidAuditPanel
          audits={audits}
          raiders={raiders}
          blpBalances={blpBalances}
          canEdit={!readOnly}
          syncing={syncingAudits}
          syncMessage={auditSyncMessage}
          syncError={auditSyncError}
          onSyncAudits={() => void handleSyncAudits()}
          onSelectRaider={openCharacterProfile}
        />
      ) : (
      <>
      {/* Header & Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#3f4147] bg-[#2b2d31] p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Users size={18} className="text-[#5865f2]" />
            <h2 className="text-base font-bold text-[#f2f3f5]">Guild Roster</h2>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="rounded bg-[#1e1f22] px-2 py-0.5 font-semibold text-[#f2f3f5] tabular-nums">
              {counts.total} Total
            </span>
            <span className="rounded bg-[#23a559]/15 px-2 py-0.5 font-semibold text-[#6ee7a0] tabular-nums">
              {counts.activeRaiders} Raiders
            </span>
            {counts.nonRaiders > 0 && (
              <span className="rounded bg-[#313338] px-2 py-0.5 font-medium text-[#949ba4] tabular-nums">
                {counts.nonRaiders} Non-Raiders
              </span>
            )}
            <span className="rounded bg-amber-500/15 px-2 py-0.5 font-medium text-amber-200 tabular-nums">
              {counts.ony} Ony Attuned
            </span>
            {counts.alts > 0 && (
              <span className="rounded bg-[#5865f2]/15 px-2 py-0.5 font-medium text-[#c9cdfb] tabular-nums">
                {counts.alts} Linked Alts
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!readOnly && (
            <>
              <button
                type="button"
                onClick={() => {
                  setShowAddForm((v) => !v);
                  setShowBulk(false);
                }}
                className="inline-flex items-center gap-1.5 rounded bg-[#23a559] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1e8e4c]"
              >
                <UserPlus size={13} />
                Add Character
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowBulk((v) => !v);
                  setShowAddForm(false);
                }}
                className="inline-flex items-center gap-1.5 rounded border border-[#3f4147] bg-[#313338] px-3 py-1.5 text-xs font-medium text-[#f2f3f5] hover:bg-[#383a40]"
              >
                <Upload size={13} />
                Bulk Paste
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onSwitchToDraft}
            className="inline-flex items-center gap-1.5 rounded bg-[#5865f2] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4752c4]"
          >
            Open Raid Draft
          </button>
        </div>
      </div>

      {/* Add Character Form */}
      {showAddForm && !readOnly && (
        <form
          onSubmit={handleAddSubmit}
          className="space-y-3 rounded-lg border border-[#3f4147] bg-[#1e1f22] p-4 text-xs"
        >
          <div className="font-semibold text-[#f2f3f5]">Add Character to Roster</div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Character name (e.g. Black List)"
              required
              className="rounded border border-[#3f4147] bg-[#2b2d31] px-2.5 py-1.5 text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
            />
            <input
              type="text"
              value={newAlias}
              onChange={(e) => setNewAlias(e.target.value)}
              placeholder="Alias / Nickname (optional)"
              className="rounded border border-[#3f4147] bg-[#2b2d31] px-2.5 py-1.5 text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
            />
            <select
              value={newClassId}
              onChange={(e) => handleClassChange(e.target.value as WowClassId)}
              className="rounded border border-[#3f4147] bg-[#2b2d31] px-2.5 py-1.5 text-[#f2f3f5]"
            >
              {CLASS_LIST.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name}
                </option>
              ))}
            </select>
            <select
              value={newSpecId}
              onChange={(e) => setNewSpecId(e.target.value)}
              className="rounded border border-[#3f4147] bg-[#2b2d31] px-2.5 py-1.5 text-[#f2f3f5]"
            >
              {WOW_CLASSES[newClassId].specs.map((sp) => (
                <option key={sp.id} value={sp.id}>
                  {sp.name} ({ROLE_META[sp.role].label})
                </option>
              ))}
            </select>
            <select
              value={newFlexSpecId}
              onChange={(e) => setNewFlexSpecId(e.target.value)}
              className="rounded border border-[#3f4147] bg-[#2b2d31] px-2.5 py-1.5 text-[#f2f3f5]"
            >
              <option value="">No Flex Spec</option>
              {WOW_CLASSES[newClassId].specs
                .filter((sp) => sp.id !== newSpecId)
                .map((sp) => (
                  <option key={sp.id} value={sp.id}>
                    Flex: {sp.name}
                  </option>
                ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#dbdee1]">
            {newFlexSpecId && (
              <div className="flex items-center gap-1.5">
                <span className="text-[#949ba4]">Flex in:</span>
                {RAID_SIZES.map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => toggleNewFlexSize(sz)}
                    className={`rounded border px-2 py-0.5 font-semibold ${
                      newFlexSizes.includes(sz)
                        ? 'border-amber-500/60 bg-amber-500/20 text-amber-200'
                        : 'border-[#3f4147] bg-[#2b2d31] text-[#949ba4]'
                    }`}
                  >
                    {sz}m
                  </button>
                ))}
              </div>
            )}
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={newOnyAttuned}
                onChange={(e) => setNewOnyAttuned(e.target.checked)}
              />
              Onyxia Attuned
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={newIsNonRaider}
                onChange={(e) => setNewIsNonRaider(e.target.checked)}
              />
              Not a Raider (hide from draft)
            </label>
            <div className="ml-auto flex gap-2">
              <button
                type="submit"
                className="rounded bg-[#23a559] px-3 py-1.5 font-semibold text-white hover:bg-[#1e8e4c]"
              >
                Add
              </button>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="rounded border border-[#3f4147] bg-[#313338] px-3 py-1.5 text-[#dbdee1]"
              >
                Cancel
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Bulk Paste Form */}
      {showBulk && !readOnly && (
        <div className="space-y-2.5 rounded-lg border border-[#3f4147] bg-[#1e1f22] p-4 text-xs">
          <div className="font-semibold text-[#f2f3f5]">Bulk Paste Raiders</div>
          <textarea
            rows={4}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            placeholder="One per line: Name, Class, Spec (e.g. Black List, Paladin, Holy)"
            className="w-full rounded border border-[#3f4147] bg-[#2b2d31] p-2.5 font-mono text-[11px] text-[#f2f3f5]"
          />
          {bulkErrors.length > 0 && (
            <div className="text-[11px] text-[#fda4af]">{bulkErrors.join(' · ')}</div>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleBulkSubmit}
              className="rounded bg-[#5865f2] px-3 py-1.5 font-semibold text-white hover:bg-[#4752c4]"
            >
              Import Lines
            </button>
            <button
              type="button"
              onClick={() => setShowBulk(false)}
              className="rounded border border-[#3f4147] bg-[#313338] px-3 py-1.5 text-[#dbdee1]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Filters Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#3f4147] bg-[#2b2d31] p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[210px]">
            <Search
              size={13}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#949ba4]"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, alias, class, rank..."
              className="w-full rounded border border-[#3f4147] bg-[#1e1f22] py-1.5 pl-8 pr-2.5 text-xs text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
            />
          </div>

          <div className="flex items-center rounded border border-[#3f4147] bg-[#1e1f22] p-0.5 text-[11px]">
            {(
              [
                ['all', 'All'],
                ['raiders', 'Raiders'],
                ['nonraiders', 'Non-Raiders'],
              ] as Array<[StatusFilter, string]>
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setStatusFilter(val)}
                className={`rounded px-2 py-1 font-medium ${
                  statusFilter === val
                    ? 'bg-[#5865f2] text-white'
                    : 'text-[#949ba4] hover:text-[#f2f3f5]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1 text-[11px]">
            {(['all', 'tank', 'healer', 'melee', 'ranged'] as Array<RaidRole | 'all'>).map(
              (r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRoleFilter(r)}
                  className={`inline-flex items-center gap-1 rounded border px-2 py-1 font-medium ${
                    roleFilter === r
                      ? 'border-[#5865f2] bg-[#5865f2]/20 text-[#f2f3f5]'
                      : 'border-[#3f4147] bg-[#1e1f22] text-[#949ba4] hover:text-[#f2f3f5]'
                  }`}
                >
                  {r !== 'all' && <RoleIcon role={r} size={11} />}
                  {r === 'all' ? 'All Roles' : ROLE_META[r].label}
                </button>
              ),
            )}
          </div>

          <button
            type="button"
            onClick={() => setOnyOnlyFilter((v) => !v)}
            className={`rounded border px-2 py-1 text-[11px] font-medium ${
              onyOnlyFilter
                ? 'border-amber-500/50 bg-amber-500/20 text-amber-200'
                : 'border-[#3f4147] bg-[#1e1f22] text-[#949ba4] hover:text-[#f2f3f5]'
            }`}
          >
            Ony Attuned ✓
          </button>

          <select
            value={professionFilter}
            onChange={(e) => setProfessionFilter(e.target.value)}
            style={{ colorScheme: 'dark' }}
            className="rounded border border-[#3f4147] bg-[#1e1f22] px-2 py-1 text-[11px] text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
            aria-label="Filter by profession"
          >
            <option value="all">All Professions</option>
            {availableProfessions.map((profName) => (
              <option key={profName} value={profName}>
                {profName}
              </option>
            ))}
          </select>
        </div>

        <span className="text-[11px] text-[#949ba4] tabular-nums">
          Showing {filteredRaiders.length} of {raiders.length}
        </span>
      </div>

      {/* Dense List / Table */}
      <div className="overflow-x-auto rounded-lg border border-[#3f4147] bg-[#2b2d31]">
        <table className="w-full min-w-[960px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#3f4147] bg-[#1e1f22] text-[10px] font-semibold uppercase tracking-wider text-[#949ba4]">
              <th className="px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => handleSort('name')}
                  className="inline-flex items-center gap-1 hover:text-white"
                >
                  Character / Alias <ArrowUpDown size={10} />
                </button>
              </th>
              <th className="px-2 py-2.5">
                <button
                  type="button"
                  onClick={() => handleSort('rank')}
                  className="inline-flex items-center gap-1 hover:text-white"
                >
                  Rank <ArrowUpDown size={10} />
                </button>
              </th>
              <th className="px-2 py-2.5">
                <button
                  type="button"
                  onClick={() => handleSort('role')}
                  className="inline-flex items-center gap-1 hover:text-white"
                >
                  Main Spec <ArrowUpDown size={10} />
                </button>
              </th>
              <th className="px-2 py-2.5">Flex Spec &amp; Sizes</th>
              <th className="px-2 py-2.5">Main / Alt (BNet)</th>
              <th className="px-2 py-2.5">Professions</th>
              <th className="px-2 py-2.5 text-center">Ony</th>
              <th className="px-2 py-2.5 text-center">
                <button
                  type="button"
                  onClick={() => handleSort('status')}
                  className="inline-flex items-center gap-1 hover:text-white"
                >
                  Draft Pool <ArrowUpDown size={10} />
                </button>
              </th>
              {!readOnly && <th className="w-10 px-2 py-2.5" />}
            </tr>
          </thead>

          <tbody className="divide-y divide-[#3f4147]/50">
            {filteredRaiders.map((r) => {
              const cls = WOW_CLASSES[r.classId];
              const effectiveSpec = getEffectiveSpecDef(r, raidSize);
              const flexOn = isFlexActive(r, raidSize);
              const mainObj = r.mainId ? raiderById.get(r.mainId) : undefined;
              const altCount = altsCountByMainId.get(r.id) ?? 0;
              const bnetGroup = r.bnetCharacterId
                ? bnetGroupByCharId.get(r.bnetCharacterId)
                : undefined;
              const isEditingThis = editingId === r.id;
              const rankText =
                typeof r.bnetGuildRank === 'number'
                  ? (bnetRankLabels?.[String(r.bnetGuildRank)] ?? `Rank ${r.bnetGuildRank}`)
                  : '—';

              return (
                <tr
                  key={r.id}
                  className={`transition-colors hover:bg-[#313338] ${
                    r.isNonRaider ? 'opacity-55' : ''
                  }`}
                >
                  {/* Character / Alias */}
                  <td className="px-3 py-2">
                    {isEditingThis ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <input
                          type="text"
                          value={draftName}
                          onChange={(e) => setDraftName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') saveEditing(r);
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          placeholder="Name"
                          className="w-32 rounded border border-[#5865f2] bg-[#1e1f22] px-2 py-0.5 text-xs text-white focus:outline-none"
                        />
                        <input
                          type="text"
                          value={draftAlias}
                          onChange={(e) => setDraftAlias(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') saveEditing(r);
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          placeholder="Alias"
                          className="w-24 rounded border border-[#3f4147] bg-[#1e1f22] px-2 py-0.5 text-xs text-[#dbdee1] focus:border-[#5865f2] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => saveEditing(r)}
                          className="rounded bg-[#23a559] p-1 text-white hover:bg-[#1e8e4c]"
                          title="Save"
                        >
                          <Check size={11} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="rounded bg-[#313338] p-1 text-[#b5bac1] hover:text-white"
                          title="Cancel"
                        >
                          <X size={11} />
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <RoleIcon role={effectiveSpec.role} size={13} />
                        <button
                          type="button"
                          onClick={() => openCharacterProfile(r)}
                          className="cursor-pointer font-semibold underline-offset-2 hover:underline"
                          style={{ color: cls.color }}
                          title={`View ${r.name}'s character info & loot history`}
                        >
                          {r.name}
                        </button>
                        {r.alias && (
                          <span className="rounded bg-[#1e1f22] px-1.5 py-0.5 text-[10px] font-medium text-[#b5bac1]">
                            aka {r.alias}
                          </span>
                        )}
                        {altCount > 0 && !r.mainId && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                            <Crown size={9} />
                            Main · {altCount} alt{altCount === 1 ? '' : 's'}
                          </span>
                        )}
                        {mainObj && (
                          <span className="rounded bg-[#5865f2]/15 px-1.5 py-0.5 text-[10px] font-medium text-[#c9cdfb]">
                            Alt of {mainObj.name}
                          </span>
                        )}
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() => startEditing(r)}
                            className="rounded p-0.5 text-[#7c828d] hover:bg-[#1e1f22] hover:text-[#f2f3f5]"
                            title="Edit name & alias"
                          >
                            <Edit3 size={11} />
                          </button>
                        )}
                      </div>
                    )}
                  </td>

                  {/* Rank & Level */}
                  <td className="whitespace-nowrap px-2 py-2 text-[11px] text-[#b5bac1]">
                    {rankText}
                    {typeof r.bnetLevel === 'number' && (
                      <span className="ml-1 text-[10px] text-[#7c828d]">Lv{r.bnetLevel}</span>
                    )}
                  </td>

                  {/* Main Spec */}
                  <td className="px-2 py-2">
                    {readOnly ? (
                      <span className="text-[#dbdee1]">
                        {cls.specs.find((s) => s.id === r.specId)?.name ?? r.specId}
                      </span>
                    ) : (
                      <select
                        value={r.specId}
                        onChange={(e) => {
                          const nextSpec = e.target.value;
                          onUpdateRaider(r.id, {
                            specId: nextSpec,
                            ...(r.flexSpecId === nextSpec
                              ? { flexSpecId: undefined, flexInSizes: undefined }
                              : {}),
                          });
                        }}
                        className="rounded border border-[#3f4147] bg-[#1e1f22] px-2 py-1 text-[11px] text-[#f2f3f5] focus:border-[#5865f2] focus:outline-none"
                      >
                        {cls.specs.map((sp) => (
                          <option key={sp.id} value={sp.id}>
                            {sp.shortLabel} ({ROLE_META[sp.role].label})
                          </option>
                        ))}
                      </select>
                    )}
                  </td>

                  {/* Flex Spec & Sizes */}
                  <td className="px-2 py-2">
                    {readOnly ? (
                      <span className="text-[11px] text-[#949ba4]">
                        {r.flexSpecId
                          ? `${cls.specs.find((s) => s.id === r.flexSpecId)?.shortLabel ?? r.flexSpecId}${flexOn ? ` (${raidSize}m active)` : ''}`
                          : '—'}
                      </span>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1">
                        <select
                          value={r.flexSpecId ?? ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            onUpdateRaider(r.id, {
                              flexSpecId: val || undefined,
                              flexInSizes: val ? (r.flexInSizes ?? []) : undefined,
                            });
                          }}
                          className="rounded border border-[#3f4147] bg-[#1e1f22] px-1.5 py-1 text-[11px] text-[#dbdee1]"
                        >
                          <option value="">None</option>
                          {cls.specs
                            .filter((sp) => sp.id !== r.specId)
                            .map((sp) => (
                              <option key={sp.id} value={sp.id}>
                                {sp.shortLabel}
                              </option>
                            ))}
                        </select>
                        {r.flexSpecId &&
                          RAID_SIZES.map((sz) => {
                            const active = (r.flexInSizes ?? []).includes(sz);
                            return (
                              <button
                                key={sz}
                                type="button"
                                onClick={() => {
                                  const curr = r.flexInSizes ?? [];
                                  const next = active
                                    ? curr.filter((x) => x !== sz)
                                    : [...curr, sz].sort((a, b) => a - b);
                                  onUpdateRaider(r.id, { flexInSizes: next });
                                }}
                                className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                                  active
                                    ? 'border-amber-500/60 bg-amber-500/20 text-amber-200'
                                    : 'border-[#3f4147] bg-[#1e1f22] text-[#7c828d] hover:text-[#dbdee1]'
                                }`}
                                title={`Use flex spec in ${sz}-man raids`}
                              >
                                {sz}
                              </button>
                            );
                          })}
                      </div>
                    )}
                  </td>

                  {/* Main / Alt + Battle.net Auto-Link */}
                  <td className="px-2 py-2">
                    <div className="flex flex-wrap items-center gap-1">
                      {!readOnly ? (
                        <select
                          value={r.mainId ?? ''}
                          onChange={(e) =>
                            onUpdateRaider(r.id, {
                              mainId: e.target.value || undefined,
                            })
                          }
                          className="max-w-[140px] rounded border border-[#3f4147] bg-[#1e1f22] px-1.5 py-1 text-[11px] text-[#dbdee1]"
                        >
                          <option value="">Main / Standalone</option>
                          {mainOptions
                            .filter((m) => m.id !== r.id)
                            .map((m) => (
                              <option key={m.id} value={m.id}>
                                Alt of {m.name}
                              </option>
                            ))}
                        </select>
                      ) : (
                        <span className="text-[11px] text-[#949ba4]">
                          {mainObj ? `Alt of ${mainObj.name}` : 'Main'}
                        </span>
                      )}

                      {bnetGroup && !readOnly && onSetMainForBnetGroup && (
                        <button
                          type="button"
                          onClick={() =>
                            onSetMainForBnetGroup(r.id, bnetGroup.character_ids)
                          }
                          className="inline-flex items-center gap-1 rounded border border-[#0074e0]/50 bg-[#0074e0]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#8ecaff] hover:bg-[#0074e0]/25"
                          title="Set this character as Main and auto-tag all other characters linked to the same Battle.net account as Alts"
                        >
                          <Link2 size={10} />
                          Set Main
                        </button>
                      )}
                      {bnetGroup && readOnly && (
                        <span
                          className="inline-flex items-center gap-0.5 rounded bg-[#0074e0]/15 px-1.5 py-0.5 text-[10px] text-[#8ecaff]"
                          title="Battle.net account linked"
                        >
                          <Link2 size={9} />
                          BNet
                        </span>
                      )}
                    </div>
                  </td>

                  {/* Professions */}
                  <td className="px-2 py-2">
                    {(() => {
                      const primaryProfs = (professionsByRaiderId.get(r.id) ?? []).filter(
                        (p) => p.isPrimary,
                      );
                      if (primaryProfs.length === 0) {
                        return <span className="text-[11px] text-[#7c828d]">—</span>;
                      }
                      return (
                        <div className="flex flex-wrap items-center gap-1">
                          {primaryProfs.map((p) => (
                            <span
                              key={p.professionId}
                              title={`${p.professionName} ${p.skillPoints}/${p.maxSkillPoints} · ${p.knownRecipes.length} recipe${p.knownRecipes.length === 1 ? '' : 's'}`}
                              className="whitespace-nowrap rounded border border-[#3f4147] bg-[#1e1f22] px-1.5 py-0.5 text-[10px] font-medium text-[#dbdee1] tabular-nums"
                            >
                              {getProfessionShortName(p.professionName)} {p.skillPoints}
                            </span>
                          ))}
                        </div>
                      );
                    })()}
                  </td>

                  {/* Onyxia Attuned */}
                  <td className="px-2 py-2 text-center">
                    <button
                      type="button"
                      disabled={readOnly}
                      onClick={() => onUpdateRaider(r.id, { onyAttuned: !r.onyAttuned })}
                      className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                        r.onyAttuned
                          ? 'border-amber-500/50 bg-amber-500/20 text-amber-200'
                          : 'border-[#3f4147] bg-[#1e1f22] text-[#7c828d] hover:text-[#dbdee1]'
                      } disabled:cursor-default`}
                      title="Toggle Onyxia Drakefire Amulet attunement"
                    >
                      {r.onyAttuned ? 'Ony ✓' : '—'}
                    </button>
                  </td>

                  {/* Raider / Non-Raider Toggle */}
                  <td className="px-2 py-2 text-center">
                    <button
                      type="button"
                      disabled={readOnly}
                      onClick={() => onUpdateRaider(r.id, { isNonRaider: !r.isNonRaider })}
                      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-semibold ${
                        r.isNonRaider
                          ? 'border-[#3f4147] bg-[#1e1f22] text-[#949ba4] hover:text-white'
                          : 'border-[#23a559]/45 bg-[#23a559]/15 text-[#6ee7a0] hover:bg-[#23a559]/25'
                      } disabled:cursor-default`}
                      title={
                        r.isNonRaider
                          ? 'Hidden from Raid Draft sidebar (click to mark as Raider)'
                          : 'Shown in Raid Draft sidebar (click to mark as Non-Raider)'
                      }
                    >
                      {r.isNonRaider ? <EyeOff size={10} /> : <Eye size={10} />}
                      {r.isNonRaider ? 'Non-Raider' : 'Raider'}
                    </button>
                  </td>

                  {/* Delete */}
                  {!readOnly && (
                    <td className="px-2 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteRaider(r.id)}
                        className="rounded p-1 text-[#7c828d] hover:bg-[#f23f42]/15 hover:text-[#fda4af]"
                        title="Delete character from roster"
                      >
                        <Trash2 size={13} />
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
            {filteredRaiders.length === 0 && (
              <tr>
                <td
                  colSpan={readOnly ? 8 : 9}
                  className="px-4 py-10 text-center text-xs text-[#949ba4]"
                >
                  No characters match your current filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      </>
      )}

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
              canEdit={!readOnly}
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
