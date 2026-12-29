import { Minus, Plus, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { WOW_CLASSES } from '../data/wowForever';
import { useCharacterProfile } from '../lib/characterProfileContext';
import {
  fetchPlusOneBalances,
  rpcAdjustPlusOne,
  rpcResetAllPlusOne,
  rpcSetGuildLootMode,
  rpcUpdateLootAwardMeta,
} from '../lib/lootModesApi';
import {
  isExcludedLootItem,
  LOOT_RAID_OPTIONS,
  matchesSelectedRaids,
} from '../utils/lootFilters';
import type {
  GuildProfile,
  LootAward,
  PlusOneBalance,
  PlusOneResetMode,
  Raider,
  WowClassId,
} from '../types';

interface MsOsPlusOnePanelProps {
  guildId: string;
  guildProfile?: GuildProfile;
  officerPasscode: string;
  canEdit: boolean;
  raiders: Raider[];
  awards: LootAward[];
  onRefreshAwards: () => Promise<void>;
  onGuildProfileUpdated?: () => Promise<void>;
}

function getClassColor(classId: WowClassId | null | undefined): string {
  if (!classId) return '#f2f3f5';
  return WOW_CLASSES[classId]?.color ?? '#f2f3f5';
}

function toSlug(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function MsOsPlusOnePanel({
  guildId,
  guildProfile,
  officerPasscode,
  canEdit,
  raiders,
  awards,
  onRefreshAwards,
  onGuildProfileUpdated,
}: MsOsPlusOnePanelProps) {
  const { openCharacterProfile } = useCharacterProfile();
  const [nowMs] = useState(() => Date.now());
  const [balances, setBalances] = useState<PlusOneBalance[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeLootMode = guildProfile?.lootMode ?? 'ms_os_plus1';
  const isHybridWithSoftres = activeLootMode === 'softres_plus1';
  const resetMode: PlusOneResetMode = guildProfile?.plusOneResetMode ?? 'weekly';
  const osCounts = Boolean(guildProfile?.plusOneOsCounts);
  const profileEnabledRaids = guildProfile?.plusOneEnabledRaids;
  const enabledRaids = useMemo(
    () =>
      profileEnabledRaids && profileEnabledRaids.length > 0
        ? profileEnabledRaids
        : ['hyjal-summit', 'barrow-deeps', 'onyxias-lair'],
    [profileEnabledRaids],
  );

  const filteredAwards = useMemo(
    () =>
      awards.filter(
        (a) =>
          !isExcludedLootItem(a.itemName, a.itemId) &&
          matchesSelectedRaids(a, enabledRaids),
      ),
    [awards, enabledRaids],
  );

  const loadBalances = useCallback(async () => {
    const list = await fetchPlusOneBalances(guildId);
    setBalances(list);
  }, [guildId]);

  useEffect(() => {
    let active = true;
    void fetchPlusOneBalances(guildId).then((list) => {
      if (active) setBalances(list);
    });
    return () => {
      active = false;
    };
  }, [guildId]);

  const resetFloorMs = useMemo(() => {
    const sentinel = balances.find((b) => b.characterSlug === '__guild_reset__');
    const manualFloor = sentinel?.resetAt ? new Date(sentinel.resetAt).getTime() : 0;
    if (resetMode === 'manual') return manualFloor;
    if (resetMode === 'per_raid') {
      const startOfDay = new Date(nowMs);
      startOfDay.setHours(0, 0, 0, 0);
      return Math.max(manualFloor, startOfDay.getTime());
    }
    // weekly (last 7 days)
    return Math.max(manualFloor, nowMs - 7 * 86400 * 1000);
  }, [balances, nowMs, resetMode]);

  const standings = useMemo(() => {
    const balBySlug = new Map<string, PlusOneBalance>();
    for (const b of balances) {
      if (b.characterSlug === '__guild_reset__') continue;
      balBySlug.set(b.characterSlug, b);
    }

    const bySlug = new Map<
      string,
      {
        name: string;
        slug: string;
        classId: WowClassId | null;
        autoPlus: number;
        manualOverride: number | null;
        msCount: number;
        osCount: number;
        lastItem: string;
      }
    >();

    for (const r of raiders) {
      if (r.isNonRaider) continue;
      const slug = toSlug(r.name);
      if (!slug) continue;
      const manual = balBySlug.get(slug);
      bySlug.set(slug, {
        name: r.name,
        slug,
        classId: r.classId,
        autoPlus: 0,
        manualOverride: manual ? manual.bonusCount : null,
        msCount: 0,
        osCount: 0,
        lastItem: '',
      });
    }

    for (const a of filteredAwards) {
      const ts = new Date(a.awardedAt).getTime();
      if (ts < resetFloorMs) continue;
      const slug = a.characterSlug || toSlug(a.characterName);
      if (!slug) continue;
      let rec = bySlug.get(slug);
      if (!rec) {
        const manual = balBySlug.get(slug);
        rec = {
          name: a.characterName,
          slug,
          classId: a.classId,
          autoPlus: 0,
          manualOverride: manual ? manual.bonusCount : null,
          msCount: 0,
          osCount: 0,
          lastItem: '',
        };
        bySlug.set(slug, rec);
      }
      if (a.category === 'offspec') {
        rec.osCount += 1;
        if (osCounts && a.countsForPlusOne !== false) rec.autoPlus += 1;
      } else if (a.category === 'soft_reserve' && isHybridWithSoftres) {
        // In hybrid Soft-Res + MS>OS(+1) mode, SR wins reset BLP instead of adding +1
      } else {
        rec.msCount += 1;
        if (a.countsForPlusOne !== false) rec.autoPlus += 1;
      }
      if (!rec.lastItem && !(a.category === 'soft_reserve' && isHybridWithSoftres)) {
        rec.lastItem = `${a.itemName} (${
          a.category === 'offspec' ? 'OS' : a.category === 'soft_reserve' ? 'SR' : 'MS'
        })`;
      }
    }

    return Array.from(bySlug.values())
      .map((r) => ({
        ...r,
        currentPlus: r.manualOverride !== null ? r.manualOverride : r.autoPlus,
      }))
      .sort((a, b) => a.currentPlus - b.currentPlus || a.name.localeCompare(b.name));
  }, [balances, filteredAwards, isHybridWithSoftres, osCounts, raiders, resetFloorMs]);

  const recentDrops = useMemo(() => filteredAwards.slice(0, 18), [filteredAwards]);

  const handleSaveSettings = async (
    nextReset: PlusOneResetMode,
    nextOsCounts: boolean,
    nextRaids: string[] = enabledRaids,
  ) => {
    setBusy(true);
    setError(null);
    try {
      await rpcSetGuildLootMode({
        guildId,
        passcode: officerPasscode,
        lootMode: activeLootMode,
        plusOneResetMode: nextReset,
        plusOneOsCounts: nextOsCounts,
        plusOneEnabledRaids: nextRaids,
      });
      if (onGuildProfileUpdated) await onGuildProfileUpdated();
      setNotice('Updated MS > OS (+1) settings.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update settings.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleRaid = (raidId: string) => {
    if (!canEdit || busy) return;
    const exists = enabledRaids.includes(raidId);
    let next = exists
      ? enabledRaids.filter((r) => r !== raidId)
      : [...enabledRaids, raidId];
    if (next.length === 0) return; // keep at least one raid enabled
    void handleSaveSettings(resetMode, osCounts, next);
  };

  const handleAdjust = async (name: string, nextVal: number) => {
    setError(null);
    try {
      await rpcAdjustPlusOne({
        guildId,
        passcode: officerPasscode,
        characterName: name,
        bonusCount: Math.max(0, nextVal),
        reason: 'Manual +1 adjustment',
      });
      await loadBalances();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to adjust +1.');
    }
  };

  const handleResetAll = async () => {
    if (!window.confirm('Reset all +1 counts back to 0?')) return;
    setBusy(true);
    setError(null);
    try {
      await rpcResetAllPlusOne(guildId, officerPasscode, 'Officer manual reset');
      await loadBalances();
      setNotice('All active +1 counts reset to 0.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset +1 counts.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleDropCounts = async (award: LootAward) => {
    if (!canEdit) return;
    setError(null);
    try {
      await rpcUpdateLootAwardMeta({
        guildId,
        passcode: officerPasscode,
        awardId: award.id,
        countsForPlusOne: award.countsForPlusOne === false,
      });
      await onRefreshAwards();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update item +1 flag.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#2d2f36] bg-[#1e1f22] p-3 text-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="font-semibold text-[#949ba4]">Reset Cycle:</span>
          <div className="inline-flex rounded-md border border-[#2d2f36] bg-[#141517] p-0.5 font-semibold">
            {(
              [
                ['weekly', 'Weekly'],
                ['per_raid', 'Per Raid'],
                ['manual', 'Manual'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                disabled={!canEdit || busy}
                onClick={() => void handleSaveSettings(val, osCounts)}
                className={`rounded px-2.5 py-1 transition-colors ${
                  resetMode === val
                    ? 'bg-[#5865f2] text-white'
                    : 'text-[#949ba4] hover:text-white'
                } disabled:cursor-default`}
              >
                {label}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-1.5 text-[#b5bac1]">
            <input
              type="checkbox"
              disabled={!canEdit || busy}
              checked={!osCounts}
              onChange={(e) => void handleSaveSettings(resetMode, !e.target.checked)}
              className="accent-[#5865f2]"
            />
            OS wins don&apos;t add +1
          </label>

          <div className="flex flex-wrap items-center gap-1.5 border-l border-[#2d2f36] pl-2.5">
            <span className="text-[11px] font-semibold text-[#949ba4]">Raids:</span>
            {LOOT_RAID_OPTIONS.map((opt) => {
              const active = enabledRaids.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={!canEdit || busy}
                  onClick={() => handleToggleRaid(opt.id)}
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                    active
                      ? 'border-[#5865f2] bg-[#5865f2]/20 text-white'
                      : 'border-[#2d2f36] bg-[#141517] text-[#7c828d] hover:text-[#dbdee1]'
                  } disabled:cursor-default`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {canEdit && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleResetAll()}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#2d2f36] bg-[#141517] px-3 py-1.5 font-semibold text-[#dbdee1] hover:border-amber-500/50 hover:text-amber-200 disabled:opacity-50"
          >
            <RotateCcw size={13} />
            Reset All +1s
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-[#f23f42]/45 bg-[#f23f42]/10 px-3.5 py-2 text-xs text-[#fda4af]">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-[#23a559]/45 bg-[#23a559]/10 px-3.5 py-2 text-xs text-[#6ee7a0]">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_350px]">
        {/* Left: Live +1 Standings */}
        <div className="overflow-hidden rounded-xl border border-[#2d2f36] bg-[#1e1f22]">
          <div className="border-b border-[#2d2f36] px-4 py-3">
            <h3 className="text-sm font-bold text-[#f2f3f5]">
              Live +1 Standings ·{' '}
              <span className="capitalize text-[#c9cdfb]">{resetMode.replace('_', ' ')}</span>
            </h3>
            <p className="text-[11px] text-[#949ba4]">
              Lowest +1 gets main-spec roll priority.{' '}
              {isHybridWithSoftres
                ? 'Soft-Reserve wins reset BLP and do not add +1 — only non-SR MS wins count.'
                : 'Officers can override any player manually.'}
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#2d2f36] bg-[#141517] text-[10px] uppercase tracking-wider text-[#949ba4]">
                <tr>
                  <th className="px-4 py-2.5">Character</th>
                  <th className="px-3 py-2.5 text-center">Current +1</th>
                  <th className="px-3 py-2.5 text-center">MS Won</th>
                  <th className="px-3 py-2.5 text-center">OS Won</th>
                  <th className="px-3 py-2.5">Last Winning Item</th>
                  {canEdit && <th className="px-3 py-2.5 text-right">Adjust</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2d2f36]/60">
                {standings.map((r) => (
                  <tr key={r.slug} className="hover:bg-[#141517]/50">
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => openCharacterProfile({ name: r.name })}
                        className="font-semibold hover:underline"
                        style={{ color: getClassColor(r.classId) }}
                      >
                        {r.name}
                      </button>
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${
                          r.currentPlus === 0
                            ? 'border-[#23a559]/40 bg-[#23a559]/15 text-[#6ee7a0]'
                            : 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                        }`}
                      >
                        +{r.currentPlus}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-center tabular-nums text-[#f2f3f5]">
                      {r.msCount}
                    </td>
                    <td className="px-3 py-2.5 text-center tabular-nums text-[#949ba4]">
                      {r.osCount}
                    </td>
                    <td className="max-w-[200px] truncate px-3 py-2.5 text-[#b5bac1]">
                      {r.lastItem || '—'}
                    </td>
                    {canEdit && (
                      <td className="space-x-1 px-3 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => void handleAdjust(r.name, r.currentPlus - 1)}
                          className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#2d2f36] bg-[#141517] text-[#dbdee1] hover:border-[#5865f2]"
                          title="Decrease +1"
                        >
                          <Minus size={11} />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleAdjust(r.name, r.currentPlus + 1)}
                          className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#2d2f36] bg-[#141517] text-[#dbdee1] hover:border-[#5865f2]"
                          title="Increase +1"
                        >
                          <Plus size={11} />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
                {standings.length === 0 && (
                  <tr>
                    <td
                      colSpan={canEdit ? 6 : 5}
                      className="px-4 py-8 text-center text-xs text-[#949ba4]"
                    >
                      No raiders or loot drops yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right: Recent Drops Toggle */}
        <aside className="space-y-3 rounded-xl border border-[#2d2f36] bg-[#1e1f22] p-4">
          <div className="border-b border-[#2d2f36] pb-3">
            <h3 className="text-sm font-bold text-[#f2f3f5]">Recent Drops</h3>
            <p className="text-[11px] text-[#949ba4]">
              Uncheck bags, recipes, or patterns that shouldn&apos;t increment +1.
            </p>
          </div>
          {recentDrops.length === 0 ? (
            <p className="text-xs text-[#949ba4]">No loot awards recorded yet.</p>
          ) : (
            <div className="max-h-[420px] space-y-1.5 overflow-y-auto pr-1 text-xs">
              {recentDrops.map((d) => {
                const isExcludedSr = isHybridWithSoftres && d.category === 'soft_reserve';
                return (
                  <label
                    key={d.id}
                    className={`flex items-center justify-between gap-2 rounded-lg border border-[#2d2f36] bg-[#141517] px-3 py-2 ${
                      isExcludedSr ? 'cursor-default opacity-65' : 'cursor-pointer'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-[#f2f3f5]">{d.itemName}</div>
                      <div className="truncate text-[10px] text-[#949ba4]">
                        {d.characterName} ·{' '}
                        {d.category === 'soft_reserve'
                          ? 'SR (BLP)'
                          : d.category === 'offspec'
                            ? 'OS'
                            : 'MS'}
                      </div>
                    </div>
                    {isExcludedSr ? (
                      <span className="shrink-0 rounded border border-purple-500/35 bg-purple-500/15 px-1.5 py-0.5 text-[9px] font-bold text-purple-200">
                        SR
                      </span>
                    ) : (
                      <input
                        type="checkbox"
                        disabled={!canEdit}
                        checked={d.countsForPlusOne !== false}
                        onChange={() => void handleToggleDropCounts(d)}
                        className="accent-[#5865f2]"
                      />
                    )}
                  </label>
                );
              })}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
