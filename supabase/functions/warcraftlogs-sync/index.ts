import {
  CORS_HEADERS,
  WOW_FOREVER_CLASS_MAP,
  createServiceClient,
  createUserClient,
  jsonResponse,
  normalizeGuildId,
} from '../_shared/bnet.ts';

interface RequestBody {
  action?: unknown;
  guild_id?: unknown;
  passcode?: unknown;
  report_url?: unknown;
  sync_attendance?: unknown;
  limit?: unknown;
}

interface GuildWclRow {
  id: string;
  name: string;
  wcl_guild_name: string | null;
  wcl_server_slug: string | null;
  wcl_server_region: string | null;
  wcl_endpoint_host: string | null;
  wcl_report_limit?: number | null;
}

interface SecretWclRow {
  wcl_client_id: string | null;
  wcl_client_secret: string | null;
}

interface ActorSummary {
  id: number;
  name: string;
  className: string;
  server: string;
}

interface FightSummary {
  id: number;
  name: string;
  kill: boolean;
  startTimeMs: number;
  endTimeMs: number;
  durationSec: number;
  bossPercentage: number | null;
  friendlyPlayers: number[];
}

interface PlayerRankingSummary {
  name: string;
  className: string;
  spec: string;
  role: string;
  bestParse: number | null;
  medianParse: number | null;
  avgDps: number;
  avgHps: number;
  fightsCount: number;
}

interface FightConsumablesPlayer {
  name: string;
  className: string;
  hasFlask: boolean;
  flaskNames: string[];
  hasElixir: boolean;
  elixirNames: string[];
  hasFood: boolean;
  foodNames: string[];
  hasWorldBuff: boolean;
  worldBuffNames: string[];
}

interface CombatantAura {
  ability?: number;
  abilityGameID?: number;
  name?: string;
}

interface FightConsumablesSummary {
  fightId: number;
  fightName: string;
  kill: boolean;
  players: FightConsumablesPlayer[];
}

const RAID_INSTANCE_NAMES: Record<string, string> = {
  'hyjal-summit': 'Hyjal Summit',
  'barrow-deeps': 'Barrow Deeps',
  'onyxias-lair': "Onyxia's Lair",
};

const BOSS_TO_RAID_ID: Record<string, string> = {
  // Hyjal Summit (20-man)
  bandalar: 'hyjal-summit',
  'ancient of decay': 'hyjal-summit',
  'time-lost battalion': 'hyjal-summit',
  'sylvestris dusksong': 'hyjal-summit',
  'old gloomlurker': 'hyjal-summit',
  'gharalis the abyssal': 'hyjal-summit',
  'kathris the haunted': 'hyjal-summit',
  'elder minderel': 'hyjal-summit',
  'anara chillwind': 'hyjal-summit',
  'tracker stillwind': 'hyjal-summit',
  'council of thorns': 'hyjal-summit',
  'the wild king': 'hyjal-summit',
  'nythus the dreambound': 'hyjal-summit',
  // Barrow Deeps (10-man)
  chillhowl: 'barrow-deeps',
  'khalith the dreadspinner': 'barrow-deeps',
  'elder tangleclaw': 'barrow-deeps',
  'well of sorrow': 'barrow-deeps',
  amethrax: 'barrow-deeps',
  "del'lynar songwood": 'barrow-deeps',
  'ravus and darlissa': 'barrow-deeps',
  'sonya darkhallow': 'barrow-deeps',
  umbrinoth: 'barrow-deeps',
  // Onyxia's Lair (40-man)
  onyxia: 'onyxias-lair',
};

const WCL_CLASS_TO_ID: Record<string, string> = {
  warrior: 'warrior',
  paladin: 'paladin',
  hunter: 'hunter',
  rogue: 'rogue',
  priest: 'priest',
  shaman: 'shaman',
  mage: 'mage',
  warlock: 'warlock',
  druid: 'druid',
};

// WarcraftLogs v2 character.classID is alphabetical (NOT Blizzard playable_class_id).
const WCL_CLASS_ID_TO_NAME: Record<number, string> = {
  1: 'Death Knight',
  2: 'Druid',
  3: 'Hunter',
  4: 'Mage',
  5: 'Monk',
  6: 'Paladin',
  7: 'Priest',
  8: 'Rogue',
  9: 'Shaman',
  10: 'Warlock',
  11: 'Warrior',
};

const HEALER_SPEC_NAMES = new Set([
  'holy',
  'discipline',
  'restoration',
  'mistweaver',
  'preservation',
]);

function isHealerSpecName(raw: string | null | undefined): boolean {
  if (!raw) return false;
  return HEALER_SPEC_NAMES.has(raw.trim().toLowerCase());
}

interface CharacterParseCandidate {
  name: string;
  className?: string;
  isHealer?: boolean;
  knownRole?: 'healer' | 'dps' | null;
  lastSyncedAt?: string | null;
}

function isRateLimitError(msg: string): boolean {
  const lower = msg.toLowerCase();
  return (
    lower.includes('429') ||
    lower.includes('too many requests') ||
    lower.includes('rate limit') ||
    lower.includes('limit exceeded') ||
    lower.includes('points reset')
  );
}

interface ParsedCharacterZoneRankings {
  bestPerfAvg: number | null;
  medianPerfAvg: number | null;
  zoneId: number | null;
  zoneName: string;
  bossKills: number;
  spec: string;
}

function classNameFromPlayableId(classId: number | null | undefined): string {
  if (typeof classId !== 'number') return '';
  const wowId = WOW_FOREVER_CLASS_MAP[classId];
  return wowId ? wowId.charAt(0).toUpperCase() + wowId.slice(1) : '';
}

function roundOneDecimal(value: unknown): number | null {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 10) / 10;
}

function parseCharacterZoneRankings(
  rawZoneRankings: unknown,
  zoneNameById: Map<number, string>,
): ParsedCharacterZoneRankings | null {
  if (!rawZoneRankings || typeof rawZoneRankings !== 'object') return null;
  const zr = rawZoneRankings as Record<string, unknown>;

  const bestPerfAvg = roundOneDecimal(zr.bestPerformanceAverage);
  const medianPerfAvg = roundOneDecimal(zr.medianPerformanceAverage);
  if (bestPerfAvg === null && medianPerfAvg === null) return null;

  const rawZone = Number(zr.zone);
  const zoneId = Number.isInteger(rawZone) && rawZone > 0 ? rawZone : null;
  const zoneName = zoneId !== null ? (zoneNameById.get(zoneId) ?? '') : '';

  let bossKills = 0;
  const specCounts = new Map<string, number>();

  const rankings = Array.isArray(zr.rankings) ? zr.rankings : [];
  for (const item of rankings) {
    if (!item || typeof item !== 'object') continue;
    const entry = item as Record<string, unknown>;
    const kills = Number(entry.totalKills);
    if (Number.isFinite(kills) && kills > 0) {
      bossKills += Math.floor(kills);
    } else {
      const rankPct = Number(entry.rankPercent);
      if (Number.isFinite(rankPct) && rankPct > 0) {
        bossKills += 1;
      }
    }
    const spec =
      (typeof entry.spec === 'string' && entry.spec.trim()) ||
      (typeof entry.bestSpec === 'string' && entry.bestSpec.trim()) ||
      '';
    if (spec) {
      specCounts.set(spec, (specCounts.get(spec) ?? 0) + 1);
    }
  }

  let spec = '';
  let bestSpecCount = 0;
  for (const [s, count] of specCounts.entries()) {
    if (count > bestSpecCount) {
      bestSpecCount = count;
      spec = s;
    }
  }
  if (!spec && typeof zr.bestSpec === 'string') {
    spec = zr.bestSpec.trim();
  }

  return {
    bestPerfAvg,
    medianPerfAvg,
    zoneId,
    zoneName,
    bossKills,
    spec,
  };
}

function toSlug(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
}

function mapZoneNameToRaidId(name: string): string {
  const lower = (name || '').toLowerCase();
  if (lower.includes('hyjal')) return 'hyjal-summit';
  if (lower.includes('barrow')) return 'barrow-deeps';
  if (lower.includes('onyxia')) return 'onyxias-lair';
  return '';
}

function resolveEncounterRaidInfo(
  zoneName: string,
  fightName: string,
  playerCount: number,
): { raidId: string; instanceName: string } {
  const normalizedFight = (fightName || '').trim().toLowerCase().replace(/\u2019/g, "'");
  if (normalizedFight) {
    const exactRaidId = BOSS_TO_RAID_ID[normalizedFight];
    if (exactRaidId) {
      return { raidId: exactRaidId, instanceName: RAID_INSTANCE_NAMES[exactRaidId] };
    }
    for (const [bossKey, raidId] of Object.entries(BOSS_TO_RAID_ID)) {
      if (normalizedFight.includes(bossKey)) {
        return { raidId, instanceName: RAID_INSTANCE_NAMES[raidId] };
      }
    }
  }

  const zoneRaidId = mapZoneNameToRaidId(zoneName);
  if (zoneRaidId === 'onyxias-lair' && playerCount > 0 && playerCount <= 12) {
    // Combined WCL logs sometimes inherit "Onyxia's Lair" as the zone for 10-man bosses
    return { raidId: '', instanceName: zoneName };
  }
  if (zoneRaidId) {
    return { raidId: zoneRaidId, instanceName: RAID_INSTANCE_NAMES[zoneRaidId] ?? zoneName };
  }
  return { raidId: '', instanceName: zoneName };
}

function extractReportCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const urlMatch = /\/reports\/([A-Za-z0-9]{12,24})/.exec(trimmed);
  if (urlMatch) return urlMatch[1];
  if (/^[A-Za-z0-9]{12,24}$/.test(trimmed)) return trimmed;
  return '';
}

function classifyConsumableBuff(name: string): 'flask' | 'elixir' | 'food' | 'world' | null {
  const lower = name.toLowerCase().trim().replace(/\u2019/g, "'");
  if (!lower) return null;

  // Exclude non-consumable class buffs, cooldowns & XP buffs
  if (
    lower.includes('xp boost') ||
    lower.includes('well fed xp') ||
    lower.includes('well fed (xp') ||
    lower.includes('prayer of fortitude') ||
    lower.includes('power word: fortitude') ||
    lower.includes('fortitude (rank') ||
    lower === 'fortitude' ||
    lower === 'arcane power'
  ) {
    return null;
  }

  if (
    lower.includes('flask of ') ||
    lower.includes('of the titans') ||
    lower.includes('distilled wisdom') ||
    lower.includes('supreme power') ||
    lower.includes('chromatic resistance') ||
    lower.includes('petrification')
  ) {
    return 'flask';
  }
  if (
    lower.includes('well fed') ||
    lower.includes('sunfruit') ||
    lower.includes('squid') ||
    lower.includes('dumplings') ||
    lower.includes('nightfin') ||
    lower.includes('sagefish') ||
    lower.includes('smoked desert') ||
    lower.includes('baked salmon') ||
    lower.includes('lobster stew')
  ) {
    return 'food';
  }
  if (
    lower.includes('elixir') ||
    lower.includes('flask') ||
    lower.includes('mongoose') ||
    lower.includes('mageblood') ||
    lower.includes('mana regeneration') ||
    lower.includes('phalanx') ||
    lower.includes('firepower') ||
    lower.includes('fire power') ||
    lower.includes('holy power') ||
    lower.includes('shadow power') ||
    lower.includes('frost power') ||
    lower.includes('nature power') ||
    lower.includes('spell power') ||
    lower.includes('healing power') ||
    lower.includes('spellblasting') ||
    lower.includes('greater arcane') ||
    lower.includes('minor force') ||
    lower.includes('greater force') ||
    lower.includes('brute force') ||
    lower.includes('mighty force') ||
    lower.includes('greater agility') ||
    lower.includes('greater strength') ||
    lower.includes('greater intellect') ||
    lower.includes('greater armor') ||
    lower.includes('increased armor') ||
    lower.includes('superior defense') ||
    lower.includes('greater defense') ||
    lower.includes('increased strength') ||
    lower.includes('increased agility') ||
    lower.includes('increased stamina') ||
    lower.includes('increased intellect') ||
    lower.includes('increased spirit') ||
    lower.includes('health ii') ||
    lower.includes('health iii') ||
    lower.includes('elixir of fortitude') ||
    lower.includes('gift of arthas') ||
    lower.includes('stoneshield') ||
    lower.includes("troll's blood") ||
    lower.includes('demonslaying') ||
    lower.includes('demon slaying') ||
    lower.includes('giant growth') ||
    lower.includes('firewater') ||
    lower.includes('juju') ||
    lower.includes('zanza') ||
    lower.includes('scorpok') ||
    lower.includes('r.o.i.d.s') ||
    lower.includes('infallible mind') ||
    lower.includes('lung juice') ||
    lower.includes('cerebral cortex') ||
    lower.includes('gizzard gum') ||
    lower.includes('rumsey rum') ||
    lower.includes('gordok green grog') ||
    lower.includes("kreeg's stout") ||
    lower.includes('crystal force') ||
    lower.includes('crystal ward') ||
    lower.includes('crystal spire') ||
    lower.includes('crystal yield') ||
    lower.includes('mighty rage') ||
    lower.includes('great rage') ||
    lower.includes('of the owl') ||
    lower.includes('of the grizzly') ||
    lower.includes('of the sages') ||
    lower.includes('of the mongoose') ||
    lower.includes('draught') ||
    lower.includes('tincture') ||
    lower.includes('concoction')
  ) {
    return 'elixir';
  }
  if (
    lower.includes('rallying cry') ||
    lower.includes('dragonslayer') ||
    lower.includes('songflower') ||
    lower.includes("warchief's blessing") ||
    lower.includes('spirit of zandalar') ||
    lower.includes("fengus' ferocity") ||
    lower.includes("slip'kik's savvy") ||
    lower.includes("mol'dar's moxie")
  ) {
    return 'world';
  }
  return null;
}

async function getWclAccessToken(clientId: string, clientSecret: string): Promise<string> {
  const creds = btoa(`${clientId.trim()}:${clientSecret.trim()}`);
  const res = await fetch('https://www.warcraftlogs.com/oauth/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${creds}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`WarcraftLogs OAuth failed (HTTP ${res.status}): ${text.slice(0, 180)}`);
  }
  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) throw new Error('WarcraftLogs OAuth response missing access_token.');
  return data.access_token;
}

async function wclGraphQL<T>(
  endpointHost: string,
  token: string,
  query: string,
  variables: Record<string, unknown>,
): Promise<T> {
  const host = endpointHost.replace(/^https?:\/\/|\/.*$/g, '').trim() || 'forever.warcraftlogs.com';
  const res = await fetch(`https://${host}/api/v2/client`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`WCL GraphQL error (HTTP ${res.status} on ${host}): ${text.slice(0, 220)}`);
  }
  const json = (await res.json()) as { data?: T; errors?: Array<{ message?: string }> };
  if (json.errors && json.errors.length > 0) {
    throw new Error(json.errors.map((e) => e.message || 'GraphQL error').join('; '));
  }
  if (!json.data) throw new Error('Empty WarcraftLogs GraphQL response.');
  return json.data;
}

function parseBossRankingsJson(
  rawDpsRankings: unknown,
  rawHpsRankings: unknown,
): Array<{
  fightId: number;
  bossName: string;
  durationSec: number;
  players: Array<{
    name: string;
    className: string;
    spec: string;
    role: string;
    metric: 'dps' | 'hps';
    parse: number | null;
    amount: number;
  }>;
}> {
  type FightRankObj = {
    fightID?: number;
    duration?: number;
    encounter?: { name?: string };
    roles?: Record<string, { characters?: Array<Record<string, unknown>> }>;
  };

  const dpsArr = Array.isArray((rawDpsRankings as { data?: unknown[] })?.data)
    ? ((rawDpsRankings as { data: FightRankObj[] }).data)
    : [];
  const hpsArr = Array.isArray((rawHpsRankings as { data?: unknown[] })?.data)
    ? ((rawHpsRankings as { data: FightRankObj[] }).data)
    : [];

  const byFight = new Map<
    number,
    {
      fightId: number;
      bossName: string;
      durationSec: number;
      players: Map<
        string,
        {
          name: string;
          className: string;
          spec: string;
          role: string;
          metric: 'dps' | 'hps';
          parse: number | null;
          amount: number;
        }
      >;
    }
  >();

  const ensureFight = (fight: FightRankObj, idx: number) => {
    const fId = typeof fight.fightID === 'number' ? fight.fightID : idx + 1;
    let rec = byFight.get(fId);
    if (!rec) {
      rec = {
        fightId: fId,
        bossName: String(fight.encounter?.name ?? `Encounter ${fId}`).trim(),
        durationSec: typeof fight.duration === 'number' ? Math.max(0, Math.round(fight.duration / 1000)) : 0,
        players: new Map(),
      };
      byFight.set(fId, rec);
    }
    return rec;
  };

  // First load DPS rankings (all roles)
  dpsArr.forEach((fight, idx) => {
    const rec = ensureFight(fight, idx);
    for (const [roleKey, roleBlock] of Object.entries(fight.roles ?? {})) {
      for (const ch of roleBlock?.characters ?? []) {
        const name = String(ch.name ?? '').trim();
        if (!name) continue;
        const pct = Number(ch.rankPercent);
        const amount = Number(ch.amount);
        rec.players.set(name.toLowerCase(), {
          name,
          className: String(ch.class ?? '').trim(),
          spec: String(ch.spec ?? '').trim(),
          role: roleKey,
          metric: 'dps',
          parse: Number.isFinite(pct) && pct >= 0 ? Math.round(pct) : null,
          amount: Number.isFinite(amount) && amount > 0 ? Math.round(amount) : 0,
        });
      }
    }
  });

  // Then override healers with HPS rankings
  hpsArr.forEach((fight, idx) => {
    const rec = ensureFight(fight, idx);
    for (const [roleKey, roleBlock] of Object.entries(fight.roles ?? {})) {
      for (const ch of roleBlock?.characters ?? []) {
        const name = String(ch.name ?? '').trim();
        const spec = String(ch.spec ?? '').trim();
        if (!name) continue;
        const isHealerEntry = roleKey.toLowerCase().includes('heal') || isHealerSpecName(spec);
        if (!isHealerEntry) continue;
        const pct = Number(ch.rankPercent);
        const amount = Number(ch.amount);
        rec.players.set(name.toLowerCase(), {
          name,
          className: String(ch.class ?? '').trim(),
          spec,
          role: roleKey,
          metric: 'hps',
          parse: Number.isFinite(pct) && pct >= 0 ? Math.round(pct) : null,
          amount: Number.isFinite(amount) && amount > 0 ? Math.round(amount) : 0,
        });
      }
    }
  });

  return Array.from(byFight.values()).map((f) => ({
    fightId: f.fightId,
    bossName: f.bossName,
    durationSec: f.durationSec,
    players: Array.from(f.players.values()).sort(
      (a, b) => (b.parse ?? -1) - (a.parse ?? -1) || b.amount - a.amount,
    ),
  }));
}

function parseRankingsJson(rawRankings: unknown): PlayerRankingSummary[] {
  const byPlayer = new Map<
    string,
    {
      name: string;
      className: string;
      spec: string;
      role: string;
      parses: number[];
      dpsValues: number[];
      hpsValues: number[];
    }
  >();

  const root = rawRankings as { data?: Array<{ roles?: Record<string, { characters?: Array<Record<string, unknown>> }> }> };
  const fightsArr = Array.isArray(root?.data) ? root.data : [];

  for (const fight of fightsArr) {
    const roles = fight?.roles ?? {};
    for (const [roleKey, roleBlock] of Object.entries(roles)) {
      const chars = Array.isArray(roleBlock?.characters) ? roleBlock.characters : [];
      for (const ch of chars) {
        const name = String(ch.name ?? '').trim();
        if (!name) continue;
        const className = String(ch.class ?? '').trim();
        const spec = String(ch.spec ?? '').trim();
        const pct = Number(ch.rankPercent);
        const amount = Number(ch.amount);
        const entry = byPlayer.get(name.toLowerCase()) ?? {
          name,
          className,
          spec,
          role: roleKey,
          parses: [],
          dpsValues: [],
          hpsValues: [],
        };
        if (Number.isFinite(pct) && pct >= 0) entry.parses.push(Math.round(pct));
        if (Number.isFinite(amount) && amount > 0) {
          if (roleKey.toLowerCase().includes('heal')) entry.hpsValues.push(amount);
          else entry.dpsValues.push(amount);
        }
        if (!entry.spec && spec) entry.spec = spec;
        if (!entry.className && className) entry.className = className;
        byPlayer.set(name.toLowerCase(), entry);
      }
    }
  }

  return Array.from(byPlayer.values())
    .map((e) => {
      const sorted = [...e.parses].sort((a, b) => a - b);
      const bestParse = sorted.length > 0 ? sorted[sorted.length - 1] : null;
      const medianParse =
        sorted.length > 0 ? sorted[Math.floor((sorted.length - 1) / 2)] : null;
      const avgDps =
        e.dpsValues.length > 0
          ? Math.round(e.dpsValues.reduce((a, b) => a + b, 0) / e.dpsValues.length)
          : 0;
      const avgHps =
        e.hpsValues.length > 0
          ? Math.round(e.hpsValues.reduce((a, b) => a + b, 0) / e.hpsValues.length)
          : 0;
      return {
        name: e.name,
        className: e.className,
        spec: e.spec,
        role: e.role,
        bestParse,
        medianParse,
        avgDps,
        avgHps,
        fightsCount: Math.max(e.parses.length, e.dpsValues.length, e.hpsValues.length),
      };
    })
    .sort((a, b) => (b.bestParse ?? -1) - (a.bestParse ?? -1) || b.avgDps - a.avgDps);
}

async function syncSingleReport(params: {
  serviceClient: ReturnType<typeof createServiceClient>;
  guildId: string;
  endpointHost: string;
  token: string;
  code: string;
  syncAttendance: boolean;
}): Promise<{
  code: string;
  title: string;
  kills: number;
  wipes: number;
  attendanceInserted: number;
  actorNames: string[];
}> {
  const { serviceClient, guildId, endpointHost, token, code, syncAttendance } = params;

  const query = `
    query ReportDetails($code: String!) {
      reportData {
        report(code: $code) {
          code
          title
          startTime
          endTime
          zone { name }
          masterData {
            actors(type: "Player") { id name subType server }
            abilities { gameID name }
          }
          fights(killType: Encounters) {
            id
            name
            kill
            startTime
            endTime
            bossPercentage
            friendlyPlayers
          }
          rankings: rankings(compare: Parses)
          hpsRankings: rankings(compare: Parses, playerMetric: hps)
        }
      }
    }
  `;

  type ReportResp = {
    reportData?: {
      report?: {
        code: string;
        title: string;
        startTime: number;
        endTime: number;
        zone?: { name?: string } | null;
        masterData?: {
          actors?: Array<{ id: number; name: string; subType?: string; server?: string }>;
          abilities?: Array<{ gameID: number; name: string }>;
        };
        fights?: Array<{
          id: number;
          name: string;
          kill: boolean;
          startTime: number;
          endTime: number;
          bossPercentage?: number | null;
          friendlyPlayers?: number[];
        }>;
        rankings?: unknown;
        hpsRankings?: unknown;
      } | null;
    };
  };

  let resp: ReportResp;
  try {
    resp = await wclGraphQL<ReportResp>(endpointHost, token, query, { code });
  } catch {
    // Fallback if WCL rejects playerMetric: hps on older/unusual zones
    const fallbackQuery = query.replace('hpsRankings: rankings(compare: Parses, playerMetric: hps)', '');
    resp = await wclGraphQL<ReportResp>(endpointHost, token, fallbackQuery, { code });
  }
  const report = resp.reportData?.report;
  if (!report) {
    throw new Error(`Report "${code}" not found on ${endpointHost}.`);
  }

  const actors: ActorSummary[] = (report.masterData?.actors ?? []).map((a) => ({
    id: a.id,
    name: a.name,
    className: a.subType ?? '',
    server: a.server ?? '',
  }));
  const actorById = new Map<number, ActorSummary>(actors.map((a) => [a.id, a]));

  const fights: FightSummary[] = (report.fights ?? []).map((f) => ({
    id: f.id,
    name: f.name,
    kill: Boolean(f.kill),
    startTimeMs: f.startTime,
    endTimeMs: f.endTime,
    durationSec: Math.max(0, Math.round((f.endTime - f.startTime) / 1000)),
    bossPercentage: typeof f.bossPercentage === 'number' ? Math.round(f.bossPercentage * 10) / 10 : null,
    friendlyPlayers: Array.isArray(f.friendlyPlayers) ? f.friendlyPlayers : [],
  }));

  const bossKills = fights.filter((f) => f.kill).length;
  const bossWipes = fights.filter((f) => !f.kill).length;
  const startIso = new Date(report.startTime).toISOString();
  const endIso = report.endTime ? new Date(report.endTime).toISOString() : null;
  const durationSec = Math.max(0, Math.round((report.endTime - report.startTime) / 1000));
  const zoneName = report.zone?.name ?? '';

  // Parse rankings (both flattened summary + per-boss breakdown with healer HPS!)
  let rankings: PlayerRankingSummary[] = [];
  let bossRankings: ReturnType<typeof parseBossRankingsJson> = [];
  try {
    rankings = parseRankingsJson(report.rankings);
  } catch {
    rankings = [];
  }
  try {
    bossRankings = parseBossRankingsJson(report.rankings, report.hpsRankings);
  } catch {
    bossRankings = [];
  }

  // Per-boss, per-player consumable checks via CombatantInfo pull buffs (1 GraphQL call)
  const consumables: FightConsumablesSummary[] = [];
  if (fights.length > 0 && actors.length > 0) {
    const abilityNameById = new Map<number, string>();
    for (const ab of report.masterData?.abilities ?? []) {
      if (typeof ab.gameID === 'number' && ab.name) {
        abilityNameById.set(ab.gameID, ab.name);
      }
    }

    const combatantQuery = `
      query PullBuffs($code: String!, $fightIds: [Int!]!, $startTime: Float!, $endTime: Float!) {
        reportData {
          report(code: $code) {
            events(dataType: CombatantInfo, fightIDs: $fightIds, startTime: $startTime, endTime: $endTime, limit: 2000) {
              data
              nextPageTimestamp
            }
          }
        }
      }
    `;

    try {
      const reportDurationMs =
        Number.isFinite(report.endTime) && report.endTime > report.startTime
          ? report.endTime - report.startTime
          : Math.max(0, ...fights.map((f) => f.endTimeMs));
      const endTimeMs = Math.max(1000, reportDurationMs + 60000);
      const fightIds = fights.map((f) => f.id);
      const ciByFight = new Map<number, Map<number, CombatantAura[]>>();

      let nextStartTime: number | null = 0;
      let pages = 0;
      while (nextStartTime !== null && pages < 5) {
        pages += 1;
        const ciResp = await wclGraphQL<{
          reportData?: {
            report?: {
              events?: {
                data?: Array<{
                  fight?: number;
                  sourceID?: number;
                  auras?: CombatantAura[];
                }>;
                nextPageTimestamp?: number | null;
              };
            };
          };
        }>(endpointHost, token, combatantQuery, {
          code,
          fightIds,
          startTime: nextStartTime,
          endTime: endTimeMs,
        });

        const evBlock = ciResp.reportData?.report?.events;
        for (const ev of evBlock?.data ?? []) {
          const fid = Number(ev.fight);
          const sid = Number(ev.sourceID);
          if (!Number.isFinite(fid) || !Number.isFinite(sid)) continue;
          let fMap = ciByFight.get(fid);
          if (!fMap) {
            fMap = new Map();
            ciByFight.set(fid, fMap);
          }
          fMap.set(sid, Array.isArray(ev.auras) ? ev.auras : []);
        }

        const nextTs = evBlock?.nextPageTimestamp;
        nextStartTime =
          typeof nextTs === 'number' && Number.isFinite(nextTs) && nextTs > nextStartTime
            ? nextTs
            : null;
      }

      for (const f of fights) {
        const fAuras = ciByFight.get(f.id) ?? new Map<number, CombatantAura[]>();
        const uniquePlayerIds = Array.from(new Set(f.friendlyPlayers));
        const players: FightConsumablesPlayer[] = uniquePlayerIds
          .map((pid) => {
            const actor = actorById.get(pid);
            if (!actor) return null;
            const rawAuras = fAuras.get(pid) ?? [];
            const flasks = new Set<string>();
            const elixirs = new Set<string>();
            const foods = new Set<string>();
            const worlds = new Set<string>();

            for (const aura of rawAuras) {
              if (!aura || typeof aura !== 'object') continue;
              const bName =
                (typeof aura.name === 'string' ? aura.name.trim() : '') ||
                (typeof aura.ability === 'number' ? abilityNameById.get(aura.ability) ?? '' : '') ||
                (typeof aura.abilityGameID === 'number'
                  ? abilityNameById.get(aura.abilityGameID) ?? ''
                  : '') ||
                '';
              const kind = classifyConsumableBuff(bName);
              if (kind === 'flask') flasks.add(bName);
              else if (kind === 'elixir') elixirs.add(bName);
              else if (kind === 'food') foods.add('Well Fed');
              else if (kind === 'world') worlds.add(bName);
            }

            return {
              name: actor.name,
              className: actor.className,
              hasFlask: flasks.size > 0,
              flaskNames: Array.from(flasks),
              hasElixir: elixirs.size > 0,
              elixirNames: Array.from(elixirs),
              hasFood: foods.size > 0,
              foodNames: Array.from(foods),
              hasWorldBuff: worlds.size > 0,
              worldBuffNames: Array.from(worlds),
            };
          })
          .filter((p): p is FightConsumablesPlayer => p !== null)
          .sort((a, b) => a.name.localeCompare(b.name));

        consumables.push({
          fightId: f.id,
          fightName: f.name,
          kill: f.kill,
          players,
        });
      }
    } catch (err) {
      console.error('warcraftlogs-sync CombatantInfo error:', err);
    }
  }

  // Backup boss-kill attendance into public.raid_attendance (deduped by wcl:code:fightId)
  let attendanceInserted = 0;
  if (syncAttendance && bossKills > 0) {
    const { data: rosterRows } = await serviceClient
      .from('bnet_guild_roster')
      .select('bnet_character_id, display_name, character_slug, playable_class_id')
      .eq('guild_id', guildId);

    const rosterByName = new Map<
      string,
      { bnet_character_id: number; display_name: string; character_slug: string; playable_class_id: number }
    >();
    const rosterBySlug = new Map<
      string,
      { bnet_character_id: number; display_name: string; character_slug: string; playable_class_id: number }
    >();
    for (const r of (rosterRows ?? []) as Array<{
      bnet_character_id: number;
      display_name: string;
      character_slug: string;
      playable_class_id: number;
    }>) {
      rosterByName.set(r.display_name.trim().toLowerCase(), r);
      rosterBySlug.set(r.character_slug.trim().toLowerCase(), r);
    }

    const { data: weeks } = await serviceClient
      .from('sr_weeks')
      .select('id, week_start')
      .eq('guild_id', guildId)
      .order('week_start', { ascending: false });

    const findWeekId = (iso: string): string | null => {
      const tsMs = new Date(iso).getTime();
      for (const w of (weeks ?? []) as Array<{ id: string; week_start: string }>) {
        const sMs = new Date(`${w.week_start}T00:00:00Z`).getTime();
        if (tsMs >= sMs && tsMs < sMs + 7 * 86400 * 1000) return w.id;
      }
      return null;
    };

    for (const f of fights) {
      if (!f.kill || f.friendlyPlayers.length === 0) continue;
      const recordedIso = new Date(report.startTime + f.endTimeMs).toISOString();
      const attendees = Array.from(new Set(f.friendlyPlayers))
        .map((id) => actorById.get(id))
        .filter((a): a is ActorSummary => Boolean(a))
        .map((a) => {
          const slug = toSlug(a.name);
          const match = rosterByName.get(a.name.trim().toLowerCase()) ?? rosterBySlug.get(slug);
          return {
            bnet_character_id: match?.bnet_character_id ?? null,
            character_name: match?.display_name ?? a.name,
            character_slug: match?.character_slug ?? slug,
            class_id:
              WCL_CLASS_TO_ID[a.className.toLowerCase()] ??
              (match ? WOW_FOREVER_CLASS_MAP[match.playable_class_id] : null) ??
              null,
          };
        });

      const resolvedRaid = resolveEncounterRaidInfo(zoneName, f.name, attendees.length);
      const dedupeKey = `wcl:${report.code}:${f.id}`;
      const { data: ins, error: attErr } = await serviceClient
        .from('raid_attendance')
        .upsert(
          {
            guild_id: guildId,
            week_id: findWeekId(recordedIso),
            raid_id: resolvedRaid.raidId,
            instance_name: resolvedRaid.instanceName || report.title,
            encounter_name: f.name,
            member_count: attendees.length,
            attendees,
            recorded_at: recordedIso,
            source: 'wcl',
            dedupe_key: dedupeKey,
          },
          { onConflict: 'guild_id,dedupe_key', ignoreDuplicates: true },
        )
        .select('id');

      if (!attErr && ins && ins.length > 0) attendanceInserted += 1;
    }
  }

  const syncedAt = new Date().toISOString();
  const { error: upErr } = await serviceClient.from('wcl_reports').upsert(
    {
      code: report.code,
      guild_id: guildId,
      title: report.title,
      zone_name: zoneName,
      endpoint_host: endpointHost,
      start_time: startIso,
      end_time: endIso,
      duration_sec: durationSec,
      boss_kills: bossKills,
      boss_wipes: bossWipes,
      fights,
      actors,
      rankings,
      boss_rankings: bossRankings,
      consumables,
      attendance_synced_count: attendanceInserted,
      synced_at: syncedAt,
    },
    { onConflict: 'guild_id,code' },
  );

  if (upErr) {
    throw new Error(`Failed to save WCL report (${upErr.message}).`);
  }

  return {
    code: report.code,
    title: report.title,
    kills: bossKills,
    wipes: bossWipes,
    attendanceInserted,
    actorNames: actors.map((a) => a.name),
  };
}

async function collectCharacterParseCandidates(
  serviceClient: ReturnType<typeof createServiceClient>,
  guildId: string,
  options?: {
    onlyActorNames?: string[];
    includeMissingRaiders?: boolean;
    minAgeMinutes?: number;
  },
): Promise<{
  candidates: CharacterParseCandidate[];
  skippedFresh: number;
  cachedZoneNames: Map<number, string>;
}> {
  const nonRaiderSlugs = new Set<string>();
  const healerSlugs = new Set<string>();
  const dpsSlugs = new Set<string>();
  const raiderNamesBySlug = new Map<string, string>();
  const { data: raiderRows, error: raiderErr } = await serviceClient
    .from('raiders')
    .select('name, is_non_raider, spec_id')
    .eq('guild_id', guildId);

  if (raiderErr) {
    console.error('warcraftlogs-sync raiders lookup error:', raiderErr);
  } else {
    for (const r of (raiderRows ?? []) as Array<{
      name?: string;
      is_non_raider?: boolean;
      spec_id?: string | null;
    }>) {
      if (typeof r.name !== 'string') continue;
      const slug = toSlug(r.name);
      if (!slug) continue;
      if (r.is_non_raider) {
        nonRaiderSlugs.add(slug);
      } else {
        raiderNamesBySlug.set(slug, r.name.trim());
        const spec = typeof r.spec_id === 'string' ? r.spec_id.trim() : '';
        if (spec) {
          if (isHealerSpecName(spec)) healerSlugs.add(slug);
          else dpsSlugs.add(slug);
        }
      }
    }
  }

  // Load existing parse cache to reuse known spec (avoids double hybrid queries!), zone names, and synced_at
  const cachedZoneNames = new Map<number, string>();
  const cachedParseBySlug = new Map<string, { spec: string; syncedAt: string | null }>();
  const { data: existingParses, error: epErr } = await serviceClient
    .from('wcl_character_parses')
    .select('character_slug, spec, zone_id, zone_name, synced_at')
    .eq('guild_id', guildId);

  if (epErr) {
    console.error('warcraftlogs-sync existing parses lookup error:', epErr);
  } else {
    for (const p of (existingParses ?? []) as Array<{
      character_slug?: string;
      spec?: string | null;
      zone_id?: number | null;
      zone_name?: string | null;
      synced_at?: string | null;
    }>) {
      if (typeof p.zone_id === 'number' && typeof p.zone_name === 'string' && p.zone_name.trim()) {
        cachedZoneNames.set(p.zone_id, p.zone_name.trim());
      }
      if (typeof p.character_slug === 'string' && p.character_slug.trim()) {
        cachedParseBySlug.set(p.character_slug.trim().toLowerCase(), {
          spec: typeof p.spec === 'string' ? p.spec.trim() : '',
          syncedAt: typeof p.synced_at === 'string' ? p.synced_at : null,
        });
      }
    }
  }

  const classBySlug = new Map<string, string>();
  const { data: rosterRows, error: rosterErr } = await serviceClient
    .from('bnet_guild_roster')
    .select('display_name, character_slug, playable_class_id')
    .eq('guild_id', guildId)
    .eq('in_guild', true);

  if (rosterErr) {
    console.error('warcraftlogs-sync bnet_guild_roster lookup error:', rosterErr);
  } else {
    for (const r of (rosterRows ?? []) as Array<{
      display_name?: string;
      character_slug?: string;
      playable_class_id?: number;
    }>) {
      const slug =
        (typeof r.character_slug === 'string' ? toSlug(r.character_slug) : '') ||
        (typeof r.display_name === 'string' ? toSlug(r.display_name) : '');
      const cls = classNameFromPlayableId(r.playable_class_id);
      if (slug && cls) classBySlug.set(slug, cls);
    }
  }

  const candidateMap = new Map<string, CharacterParseCandidate>();
  let skippedFresh = 0;
  const nowMs = Date.now();
  const minAgeMs = (options?.minAgeMinutes ?? 0) * 60 * 1000;

  const addCandidate = (name: string, className = '', forceMinAgeMs = minAgeMs) => {
    const cleanName = name.trim();
    const slug = toSlug(cleanName);
    if (!cleanName || !slug || nonRaiderSlugs.has(slug)) return;
    const cached = cachedParseBySlug.get(slug);
    if (forceMinAgeMs > 0 && cached?.syncedAt) {
      const ageMs = nowMs - new Date(cached.syncedAt).getTime();
      if (Number.isFinite(ageMs) && ageMs >= 0 && ageMs < forceMinAgeMs) {
        skippedFresh += 1;
        return;
      }
    }

    let knownRole: 'healer' | 'dps' | null = null;
    if (healerSlugs.has(slug)) knownRole = 'healer';
    else if (dpsSlugs.has(slug)) knownRole = 'dps';
    else if (cached?.spec) {
      knownRole = isHealerSpecName(cached.spec) ? 'healer' : 'dps';
    }

    const existing = candidateMap.get(slug);
    const resolvedClass = className.trim() || classBySlug.get(slug) || '';
    if (!existing) {
      candidateMap.set(slug, {
        name: cleanName,
        className: resolvedClass,
        isHealer: knownRole === 'healer',
        knownRole,
        lastSyncedAt: cached?.syncedAt ?? null,
      });
    } else {
      if (!existing.className && resolvedClass) existing.className = resolvedClass;
      if (knownRole && !existing.knownRole) {
        existing.knownRole = knownRole;
        existing.isHealer = knownRole === 'healer';
      }
    }
  };

  if (options?.onlyActorNames) {
    // Only refresh guild members who appeared in newly synced/imported report(s) — never waste DB points on pugs!
    const hasGuildData = raiderNamesBySlug.size > 0 || classBySlug.size > 0;
    const actorGuardMs = 10 * 60 * 1000;
    for (const actorName of options.onlyActorNames) {
      const slug = toSlug(actorName);
      if (!slug) continue;
      if (hasGuildData && !raiderNamesBySlug.has(slug) && !classBySlug.has(slug)) {
        continue;
      }
      addCandidate(actorName, '', actorGuardMs);
    }
    if (options.includeMissingRaiders) {
      for (const [slug, raiderName] of raiderNamesBySlug.entries()) {
        if (!cachedParseBySlug.has(slug) && !candidateMap.has(slug)) {
          addCandidate(raiderName, '', 0);
        }
      }
    }
  } else if (raiderNamesBySlug.size > 0) {
    // Manual Refresh Parses: only query active guild raiders (not socials/bank alts/pugs!)
    for (const [, raiderName] of raiderNamesBySlug.entries()) {
      addCandidate(raiderName, '', minAgeMs);
    }
  } else {
    // Fallback if guild hasn't populated the raiders table yet
    for (const r of (rosterRows ?? []) as Array<{
      display_name?: string;
      character_slug?: string;
      playable_class_id?: number;
    }>) {
      if (typeof r.display_name === 'string') {
        addCandidate(r.display_name, classNameFromPlayableId(r.playable_class_id), minAgeMs);
      }
    }
  }

  // Sort stalest-first (never-synced first) so hitting a WCL cap finishes progress cleanly next time
  const sorted = Array.from(candidateMap.values()).sort((a, b) => {
    const aMs = a.lastSyncedAt ? new Date(a.lastSyncedAt).getTime() : 0;
    const bMs = b.lastSyncedAt ? new Date(b.lastSyncedAt).getTime() : 0;
    return aMs - bMs || a.name.localeCompare(b.name);
  });

  return { candidates: sorted, skippedFresh, cachedZoneNames };
}

async function syncCharacterBestPerfAvg(params: {
  serviceClient: ReturnType<typeof createServiceClient>;
  guildId: string;
  endpointHost: string;
  token: string;
  serverSlug: string;
  serverRegion: string;
  candidates: CharacterParseCandidate[];
  cachedZoneNames?: Map<number, string>;
}): Promise<{ synced: number; errors: string[]; rateLimited: boolean }> {
  const {
    serviceClient,
    guildId,
    endpointHost,
    token,
    serverSlug,
    serverRegion,
    candidates,
    cachedZoneNames,
  } = params;
  const host = endpointHost.replace(/^https?:\/\/|\/.*$/g, '').trim() || 'forever.warcraftlogs.com';
  const cleanServerSlug = serverSlug.trim().toLowerCase();
  const cleanRegion = serverRegion.trim().toLowerCase() || 'us';
  if (!cleanServerSlug || candidates.length === 0) {
    return { synced: 0, errors: [], rateLimited: false };
  }

  const zoneNameById = new Map<number, string>(cachedZoneNames ?? []);
  // Only query worldData { zones } if we don't have any cached zone names yet
  if (zoneNameById.size === 0) {
    try {
      const zonesResp = await wclGraphQL<{
        worldData?: {
          zones?: Array<{ id?: number; name?: string }>;
        };
      }>(host, token, 'query WclZones { worldData { zones { id name } } }', {});
      for (const z of zonesResp.worldData?.zones ?? []) {
        if (
          typeof z?.id === 'number' &&
          Number.isInteger(z.id) &&
          typeof z?.name === 'string' &&
          z.name.trim()
        ) {
          zoneNameById.set(z.id, z.name.trim());
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('warcraftlogs-sync worldData zones lookup error:', msg);
      if (isRateLimitError(msg)) {
        return { synced: 0, errors: [msg], rateLimited: true };
      }
    }
  }

  const syncedAt = new Date().toISOString();
  const upsertBySlug = new Map<string, Record<string, unknown>>();
  const PURE_DPS_TANK_CLASSES = new Set([
    'warrior',
    'rogue',
    'hunter',
    'mage',
    'warlock',
    'deathknight',
    'death knight',
  ]);
  const BATCH_SIZE = 5;

  const buildCharacterField = (cand: CharacterParseCandidate, alias: string, varName: string) => {
    const classKey = (cand.className ?? '').trim().toLowerCase();
    // Single metric query whenever role/spec is already known — halves WCL Database points for hybrids!
    if (cand.isHealer || cand.knownRole === 'healer') {
      return `${alias}: character(name: $${varName}, serverSlug: $serverSlug, serverRegion: $serverRegion) { name classID hpsRankings: zoneRankings(metric: hps) }`;
    }
    if (cand.knownRole === 'dps' || PURE_DPS_TANK_CLASSES.has(classKey)) {
      return `${alias}: character(name: $${varName}, serverSlug: $serverSlug, serverRegion: $serverRegion) { name classID dpsRankings: zoneRankings(metric: dps) }`;
    }
    return `${alias}: character(name: $${varName}, serverSlug: $serverSlug, serverRegion: $serverRegion) { name classID dpsRankings: zoneRankings(metric: dps) hpsRankings: zoneRankings(metric: hps) }`;
  };

  const applyCharacterResult = (
    cand: CharacterParseCandidate,
    ch: {
      name?: string | null;
      classID?: number | null;
      dpsRankings?: unknown;
      hpsRankings?: unknown;
    } | null | undefined,
  ) => {
    if (!ch || typeof ch !== 'object') return;
    const dpsParsed = ch.dpsRankings ? parseCharacterZoneRankings(ch.dpsRankings, zoneNameById) : null;
    const hpsParsed = ch.hpsRankings ? parseCharacterZoneRankings(ch.hpsRankings, zoneNameById) : null;

    let parsed: ParsedCharacterZoneRankings | null = null;
    if (cand.isHealer) {
      parsed = hpsParsed ?? dpsParsed;
    } else if (
      hpsParsed &&
      isHealerSpecName(hpsParsed.spec) &&
      (!dpsParsed || hpsParsed.bossKills > dpsParsed.bossKills)
    ) {
      parsed = hpsParsed;
    } else {
      parsed = dpsParsed ?? hpsParsed;
    }
    if (!parsed) return;

    const charName = (typeof ch.name === 'string' && ch.name.trim()) || cand.name.trim();
    const characterSlug = toSlug(charName);
    if (!characterSlug) return;

    const className =
      (typeof ch.classID === 'number' ? WCL_CLASS_ID_TO_NAME[ch.classID] ?? '' : '') ||
      cand.className?.trim() ||
      '';
    const wclUrl = `https://${host}/character/${cleanRegion}/${cleanServerSlug}/${encodeURIComponent(charName)}`;

    upsertBySlug.set(characterSlug, {
      guild_id: guildId,
      character_name: charName,
      character_slug: characterSlug,
      class_name: className,
      spec: parsed.spec,
      zone_id: parsed.zoneId,
      zone_name: parsed.zoneName,
      best_perf_avg: parsed.bestPerfAvg,
      median_perf_avg: parsed.medianPerfAvg,
      boss_kills: parsed.bossKills,
      endpoint_host: host,
      server_slug: cleanServerSlug,
      server_region: cleanRegion,
      wcl_url: wclUrl,
      synced_at: syncedAt,
    });
  };

  const fetchBatch = async (subBatch: CharacterParseCandidate[]) => {
    const varDefs = subBatch.map((_, idx) => `$n${idx}: String!`).join(', ');
    const fields = subBatch
      .map((cand, idx) => buildCharacterField(cand, `c${idx}`, `n${idx}`))
      .join('\n      ');
    const query = `
      query BatchCharParses($serverSlug: String!, $serverRegion: String!, ${varDefs}) {
        characterData {
          ${fields}
        }
      }
    `;
    const variables: Record<string, unknown> = {
      serverSlug: cleanServerSlug,
      serverRegion: cleanRegion,
    };
    subBatch.forEach((cand, idx) => {
      variables[`n${idx}`] = cand.name;
    });

    const resp = await wclGraphQL<{
      characterData?: Record<
        string,
        {
          name?: string | null;
          classID?: number | null;
          dpsRankings?: unknown;
          hpsRankings?: unknown;
        } | null
      >;
    }>(host, token, query, variables);

    const charData = resp.characterData ?? {};
    subBatch.forEach((cand, idx) => {
      applyCharacterResult(cand, charData[`c${idx}`]);
    });
  };

  const parseErrors: string[] = [];
  let rateLimited = false;
  for (let i = 0; i < candidates.length; i += BATCH_SIZE) {
    if (rateLimited) break;
    const batch = candidates.slice(i, i + BATCH_SIZE);
    try {
      await fetchBatch(batch);
    } catch (err) {
      const batchMsg = err instanceof Error ? err.message : String(err);
      if (isRateLimitError(batchMsg)) {
        rateLimited = true;
        parseErrors.push(`WCL rate limit reached (${batchMsg}). Wait for reset and click Refresh Parses to resume remaining raiders.`);
        break;
      }
      console.error(
        `warcraftlogs-sync character batch ${Math.floor(i / BATCH_SIZE) + 1} failed, retrying individually:`,
        batchMsg,
      );
      await new Promise((r) => setTimeout(r, 400));
      for (const single of batch) {
        try {
          await fetchBatch([single]);
        } catch (singleErr) {
          const msg = singleErr instanceof Error ? singleErr.message : String(singleErr);
          console.error(`warcraftlogs-sync character "${single.name}" error:`, msg);
          if (isRateLimitError(msg)) {
            rateLimited = true;
            parseErrors.push(`WCL rate limit reached (${msg}). Wait for reset and click Refresh Parses to resume remaining raiders.`);
            break;
          }
          if (parseErrors.length < 5) parseErrors.push(`${single.name}: ${msg}`);
        }
      }
    }
  }

  const rows = Array.from(upsertBySlug.values());
  if (rows.length === 0) return { synced: 0, errors: parseErrors, rateLimited };

  const { error: upsertErr } = await serviceClient
    .from('wcl_character_parses')
    .upsert(rows, { onConflict: 'guild_id,character_slug' });

  if (upsertErr) {
    console.error('warcraftlogs-sync wcl_character_parses upsert error:', upsertErr);
    return { synced: 0, errors: [...parseErrors, `DB upsert: ${upsertErr.message}`], rateLimited };
  }

  return { synced: rows.length, errors: parseErrors, rateLimited };
}

const KEY_RAID_DEBUFF_PATTERNS = [
  'sunder armor',
  'expose armor',
  'faerie fire',
  'curse of the elements',
  'curse of elements',
  'curse of shadow',
  'curse of recklessness',
  'curse of weakness',
  'shadow weaving',
  'improved scorch',
  'fire vulnerability',
  "winter's chill",
  "hunter's mark",
  'judgement of wisdom',
  'judgement of light',
  'judgement of the crusader',
  'demoralizing shout',
  'demoralizing roar',
  'thunder clap',
  'gift of arthas',
  'annihilator',
  'nightfall',
  'spell vulnerability',
];

const SURVIVAL_CAST_PATTERNS = [
  'healthstone',
  'healing potion',
  'mana potion',
  'whipper root',
  'night dragon',
  'demonic rune',
  'dark rune',
  'free action potion',
  'living action potion',
  'protection potion',
  'limited invulnerability',
  'rebirth',
  'innervate',
  'shield wall',
  'last stand',
  'divine shield',
  'ice block',
  "nature's swiftness",
  'lay on hands',
];

async function analyzeSingleReport(params: {
  serviceClient: ReturnType<typeof createServiceClient>;
  guildId: string;
  endpointHost: string;
  token: string;
  code: string;
  fightId?: number | null;
  force?: boolean;
}): Promise<{ analysis: Record<string, unknown>; cached: boolean }> {
  const { serviceClient, guildId, endpointHost, token, code, fightId = null, force = false } = params;
  const fightKey = typeof fightId === 'number' && Number.isInteger(fightId) && fightId > 0 ? String(fightId) : null;

  // Always load existing analysis row so we preserve byFight cache & serve cached results immediately
  const { data: existingRow } = await serviceClient
    .from('wcl_reports')
    .select('analysis')
    .eq('guild_id', guildId)
    .eq('code', code)
    .maybeSingle<{ analysis?: Record<string, unknown> | null }>();
  const existingAnalysis =
    existingRow?.analysis && typeof existingRow.analysis === 'object'
      ? (existingRow.analysis as Record<string, unknown>)
      : null;
  const existingByFight =
    existingAnalysis?.byFight && typeof existingAnalysis.byFight === 'object'
      ? ({ ...(existingAnalysis.byFight as Record<string, unknown>) })
      : {};

  if (!force) {
    if (fightKey && existingByFight[fightKey]) {
      return { analysis: existingAnalysis!, cached: true };
    }
    if (!fightKey && existingAnalysis && Array.isArray(existingAnalysis.deaths)) {
      return { analysis: existingAnalysis, cached: true };
    }
  }

  const host = endpointHost.replace(/^https?:\/\/|\/.*$/g, '').trim() || 'forever.warcraftlogs.com';

  const metaQuery = `
    query ReportAnalysisMeta($code: String!) {
      reportData {
        report(code: $code) {
          code
          fights(killType: Encounters) { id name startTime endTime }
        }
      }
    }
  `;
  const metaResp = await wclGraphQL<{
    reportData?: {
      report?: {
        code: string;
        fights?: Array<{ id: number; name: string; startTime: number; endTime: number }>;
      } | null;
    };
  }>(host, token, metaQuery, { code });

  const allFights = metaResp.reportData?.report?.fights ?? [];
  const fights = fightKey ? allFights.filter((f) => String(f.id) === fightKey) : allFights;
  const fightNameById = new Map<number, string>();
  let minStart = Number.POSITIVE_INFINITY;
  let maxEnd = 0;
  for (const f of fights) {
    fightNameById.set(f.id, f.name);
    if (f.startTime < minStart) minStart = f.startTime;
    if (f.endTime > maxEnd) maxEnd = f.endTime;
  }

  const startArg = Number.isFinite(minStart) ? minStart : 0;
  const endArg = maxEnd > startArg ? maxEnd : 999999999;

  // Single lightweight query using WCL pre-aggregated summary tables (NO raw event streams)
  const fightFilter = fightKey ? `, fightIDs: [${fightKey}]` : '';
  const tableQuery = `
    query ReportTier1Analysis($code: String!, $start: Float!, $end: Float!) {
      reportData {
        report(code: $code) {
          deaths: table(dataType: Deaths, killType: Encounters, startTime: $start, endTime: $end${fightFilter})
          interrupts: table(dataType: Interrupts, killType: Encounters, startTime: $start, endTime: $end${fightFilter})
          dispels: table(dataType: Dispels, killType: Encounters, startTime: $start, endTime: $end${fightFilter})
          debuffs: table(dataType: Debuffs, killType: Encounters, startTime: $start, endTime: $end, hostilityType: Enemies${fightFilter})
          casts: table(dataType: Casts, killType: Encounters, startTime: $start, endTime: $end${fightFilter})
        }
      }
    }
  `;

  const tblResp = await wclGraphQL<{
    reportData?: {
      report?: {
        deaths?: { data?: { entries?: Array<Record<string, unknown>> } };
        interrupts?: { data?: { entries?: Array<Record<string, unknown>> } };
        dispels?: { data?: { entries?: Array<Record<string, unknown>> } };
        debuffs?: { data?: { auras?: Array<Record<string, unknown>>; totalTime?: number } };
        casts?: { data?: { entries?: Array<Record<string, unknown>> } };
      } | null;
    };
  }>(host, token, tableQuery, { code, start: startArg, end: endArg });

  const rep = tblResp.reportData?.report;

  // 1. Deaths grouped by player
  const rawDeaths = Array.isArray(rep?.deaths?.data?.entries) ? rep!.deaths!.data!.entries! : [];
  const deathByPlayer = new Map<
    string,
    { name: string; className: string; ability: string; fightName: string; damage: number; count: number }
  >();
  for (const d of rawDeaths) {
    const name = typeof d.name === 'string' ? d.name.trim() : '';
    if (!name) continue;
    const className = typeof d.type === 'string' ? d.type : '';
    const fightId = typeof d.fight === 'number' ? d.fight : -1;
    const fightName = fightNameById.get(fightId) ?? '';
    const killingBlow = (d.killingBlow ?? {}) as Record<string, unknown>;
    const ability =
      (typeof killingBlow.name === 'string' && killingBlow.name.trim()) ||
      'Unknown';
    const damage = typeof d.damage === 'number' ? Math.round(d.damage) : 0;

    const existing = deathByPlayer.get(name);
    if (existing) {
      existing.count += 1;
    } else {
      deathByPlayer.set(name, { name, className, ability, fightName, damage, count: 1 });
    }
  }
  const deaths = Array.from(deathByPlayer.values())
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 20);

  // 2. Interrupts & Dispels helper
  const parseUtilityTable = (
    rawEntries: Array<Record<string, unknown>>,
  ): Array<{ name: string; className: string; total: number; topAbility: string }> => {
    const map = new Map<
      string,
      { name: string; className: string; total: number; spells: Map<string, number> }
    >();
    for (const entry of rawEntries) {
      const details = Array.isArray(entry.details)
        ? (entry.details as Array<Record<string, unknown>>)
        : [];
      const spellName = typeof entry.name === 'string' ? entry.name.trim() : '';
      if (details.length > 0) {
        for (const det of details) {
          const pName = typeof det.name === 'string' ? det.name.trim() : '';
          if (!pName) continue;
          const total = typeof det.total === 'number' ? det.total : 1;
          const cls = typeof det.type === 'string' ? det.type : '';
          const rec = map.get(pName) ?? { name: pName, className: cls, total: 0, spells: new Map() };
          rec.total += total;
          if (!rec.className && cls) rec.className = cls;
          if (spellName) rec.spells.set(spellName, (rec.spells.get(spellName) ?? 0) + total);
          map.set(pName, rec);
        }
      } else if (spellName && typeof entry.total === 'number' && entry.total > 0) {
        const cls = typeof entry.type === 'string' ? entry.type : '';
        const rec = map.get(spellName) ?? { name: spellName, className: cls, total: 0, spells: new Map() };
        rec.total += entry.total;
        map.set(spellName, rec);
      }
    }
    return Array.from(map.values())
      .map((r) => {
        let topAbility = '';
        let topCount = -1;
        for (const [sp, cnt] of r.spells.entries()) {
          if (cnt > topCount) {
            topCount = cnt;
            topAbility = sp;
          }
        }
        return { name: r.name, className: r.className, total: Math.round(r.total), topAbility };
      })
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name))
      .slice(0, 15);
  };

  const interrupts = parseUtilityTable(
    Array.isArray(rep?.interrupts?.data?.entries) ? rep!.interrupts!.data!.entries! : [],
  );
  const dispels = parseUtilityTable(
    Array.isArray(rep?.dispels?.data?.entries) ? rep!.dispels!.data!.entries! : [],
  );

  // 3. Key Raid Debuff Uptimes
  const rawAuras = Array.isArray(rep?.debuffs?.data?.auras) ? rep!.debuffs!.data!.auras! : [];
  const totalTime =
    typeof rep?.debuffs?.data?.totalTime === 'number' && rep.debuffs.data.totalTime > 0
      ? rep.debuffs.data.totalTime
      : Math.max(1, endArg - startArg);

  const debuffBestByName = new Map<string, number>();
  for (const aura of rawAuras) {
    const auraName = typeof aura.name === 'string' ? aura.name.trim() : '';
    if (!auraName) continue;
    const lower = auraName.toLowerCase();
    if (!KEY_RAID_DEBUFF_PATTERNS.some((pat) => lower.includes(pat))) continue;
    const uptimeMs = typeof aura.totalUptime === 'number' ? aura.totalUptime : 0;
    const pct = Math.min(100, Math.round((uptimeMs / totalTime) * 100));
    if (pct <= 0) continue;
    const prev = debuffBestByName.get(auraName) ?? 0;
    if (pct > prev) debuffBestByName.set(auraName, pct);
  }
  const debuffs = Array.from(debuffBestByName.entries())
    .map(([name, uptimePct]) => ({ name, uptimePct }))
    .sort((a, b) => b.uptimePct - a.uptimePct || a.name.localeCompare(b.name))
    .slice(0, 16);

  // 4. Utility & Survival Casts
  const rawCasts = Array.isArray(rep?.casts?.data?.entries) ? rep!.casts!.data!.entries! : [];
  const survivalMap = new Map<
    string,
    { name: string; className: string; total: number; spells: Map<string, number> }
  >();
  for (const player of rawCasts) {
    const pName = typeof player.name === 'string' ? player.name.trim() : '';
    if (!pName) continue;
    const cls = typeof player.type === 'string' ? player.type : '';
    const abilities = Array.isArray(player.abilities)
      ? (player.abilities as Array<Record<string, unknown>>)
      : [];
    for (const ab of abilities) {
      const abName = typeof ab.name === 'string' ? ab.name.trim() : '';
      const total = typeof ab.total === 'number' ? ab.total : 0;
      if (!abName || total <= 0) continue;
      const lower = abName.toLowerCase();
      if (!SURVIVAL_CAST_PATTERNS.some((pat) => lower.includes(pat))) continue;
      const rec = survivalMap.get(pName) ?? {
        name: pName,
        className: cls,
        total: 0,
        spells: new Map(),
      };
      rec.total += total;
      rec.spells.set(abName, (rec.spells.get(abName) ?? 0) + total);
      survivalMap.set(pName, rec);
    }
  }
  const survivalCasts = Array.from(survivalMap.values())
    .map((r) => {
      let topAbility = '';
      let topCount = -1;
      for (const [sp, cnt] of r.spells.entries()) {
        if (cnt > topCount) {
          topCount = cnt;
          topAbility = sp;
        }
      }
      return { name: r.name, className: r.className, total: Math.round(r.total), topAbility };
    })
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name))
    .slice(0, 15);

  const sliceAnalysis = {
    analyzedAt: new Date().toISOString(),
    fightsAnalyzed: fights.length,
    totalDeaths: rawDeaths.length,
    deaths,
    interrupts,
    dispels,
    debuffs,
    survivalCasts,
  };

  let mergedAnalysis: Record<string, unknown>;
  if (fightKey) {
    existingByFight[fightKey] = sliceAnalysis;
    mergedAnalysis = existingAnalysis
      ? { ...existingAnalysis, byFight: existingByFight }
      : { byFight: existingByFight };
  } else {
    mergedAnalysis = { ...sliceAnalysis, byFight: existingByFight };
  }

  const { error: updErr } = await serviceClient
    .from('wcl_reports')
    .update({ analysis: mergedAnalysis })
    .eq('guild_id', guildId)
    .eq('code', code);

  if (updErr) {
    throw new Error(`Failed to save analysis (${updErr.message}).`);
  }

  return { analysis: mergedAnalysis, cached: false };
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    let body: RequestBody = {};
    try {
      const parsed = await req.json();
      if (parsed && typeof parsed === 'object') body = parsed as RequestBody;
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
    }

    const guildId = normalizeGuildId(body.guild_id);
    const serviceClient = createServiceClient();

    // Officer auth (Battle.net JWT OR passcode)
    let authorized = false;
    const authHeader = req.headers.get('Authorization');
    if (authHeader && authHeader.trim().length > 0) {
      const userClient = createUserClient(authHeader);
      const { data: userData, error: userErr } = await userClient.auth.getUser();
      if (!userErr && userData?.user) {
        const { data: isOfficer } = await serviceClient.rpc('_is_bnet_officer', {
          p_guild_id: guildId,
          p_user_id: userData.user.id,
        });
        if (isOfficer === true) authorized = true;
      }
    }

    if (!authorized) {
      const passcode = typeof body.passcode === 'string' ? body.passcode : '';
      if (passcode.length > 0) {
        const { data: valid } = await serviceClient.rpc('verify_officer_passcode', {
          p_guild_id: guildId,
          p_passcode: passcode,
        });
        if (valid === true) authorized = true;
      }
    }

    if (!authorized) {
      return jsonResponse({ error: 'Forbidden. Officer authentication required.' }, 403);
    }

    const { data: guildRow, error: gErr } = await serviceClient
      .from('guilds')
      .select('id, name, wcl_guild_name, wcl_server_slug, wcl_server_region, wcl_endpoint_host, wcl_report_limit')
      .eq('id', guildId)
      .maybeSingle<GuildWclRow>();

    if (gErr || !guildRow) {
      return jsonResponse({ error: `Guild "${guildId}" not found.` }, 404);
    }

    const { data: secretRow, error: sErr } = await serviceClient
      .from('guild_secrets')
      .select('wcl_client_id, wcl_client_secret')
      .eq('guild_id', guildId)
      .maybeSingle<SecretWclRow>();

    if (sErr) {
      console.error('warcraftlogs-sync secret lookup error:', sErr);
      return jsonResponse({ error: 'Failed to read WarcraftLogs credentials.' }, 500);
    }

    const clientId = secretRow?.wcl_client_id?.trim() || '';
    const clientSecret = secretRow?.wcl_client_secret?.trim() || '';
    if (!clientId || !clientSecret) {
      return jsonResponse(
        { error: 'Save your WarcraftLogs Client ID & Secret in Settings & Sync → Integrations first.' },
        400,
      );
    }

    const endpointHost = guildRow.wcl_endpoint_host?.trim() || 'forever.warcraftlogs.com';
    const serverSlug = (guildRow.wcl_server_slug || '').trim().toLowerCase();
    const serverRegion = (guildRow.wcl_server_region || 'us').trim().toLowerCase();
    const token = await getWclAccessToken(clientId, clientSecret);
    const syncAttendance = body.sync_attendance !== false;

    const rawUrl = typeof body.report_url === 'string' ? body.report_url.trim() : '';
    const specificCode = extractReportCode(rawUrl);
    const analyzeCode =
      typeof body.analyze_report_code === 'string'
        ? extractReportCode(body.analyze_report_code) ?? body.analyze_report_code.trim()
        : '';
    const parsesOnly = body.parses_only === true;

    if (analyzeCode) {
      const force = body.force === true;
      const fightIdRaw =
        body.fight_id !== undefined && body.fight_id !== null && body.fight_id !== ''
          ? Number(body.fight_id)
          : null;
      const fightId =
        fightIdRaw !== null && Number.isInteger(fightIdRaw) && fightIdRaw > 0
          ? fightIdRaw
          : null;
      const { analysis, cached } = await analyzeSingleReport({
        serviceClient,
        guildId,
        endpointHost,
        token,
        code: analyzeCode,
        fightId,
        force,
      });
      return jsonResponse({ code: analyzeCode, analysis, cached });
    }

    if (parsesOnly) {
      if (!serverSlug) {
        return jsonResponse(
          { error: 'Enter your WCL Server Slug in Settings → Integrations first.' },
          400,
        );
      }
      // Skip characters already refreshed within the last 60 min so retries resume cleanly
      const { candidates, skippedFresh, cachedZoneNames } = await collectCharacterParseCandidates(
        serviceClient,
        guildId,
        { minAgeMinutes: 60 },
      );
      const parseRes = await syncCharacterBestPerfAvg({
        serviceClient,
        guildId,
        endpointHost,
        token,
        serverSlug,
        serverRegion,
        candidates,
        cachedZoneNames,
      });
      await serviceClient
        .from('guilds')
        .update({ wcl_last_synced_at: new Date().toISOString() })
        .eq('id', guildId);
      return jsonResponse({
        synced_reports: 0,
        skipped_reports: 0,
        total_found: 0,
        character_parses_synced: parseRes.synced,
        skipped_parses: skippedFresh,
        rate_limited: parseRes.rateLimited,
        parse_errors: parseRes.errors,
        results: [],
      });
    }

    if (specificCode) {
      const result = await syncSingleReport({
        serviceClient,
        guildId,
        endpointHost,
        token,
        code: specificCode,
        syncAttendance,
      });
      let characterParsesSynced = 0;
      let skippedParses = 0;
      let rateLimited = false;
      let parseErrors: string[] = [];
      if (serverSlug && result.actorNames.length > 0) {
        // Only refresh parses for players inside the imported report (not the whole guild!)
        const { candidates, skippedFresh, cachedZoneNames } = await collectCharacterParseCandidates(
          serviceClient,
          guildId,
          { onlyActorNames: result.actorNames, includeMissingRaiders: false },
        );
        skippedParses = skippedFresh;
        const parseRes = await syncCharacterBestPerfAvg({
          serviceClient,
          guildId,
          endpointHost,
          token,
          serverSlug,
          serverRegion,
          candidates,
          cachedZoneNames,
        });
        characterParsesSynced = parseRes.synced;
        parseErrors = parseRes.errors;
        rateLimited = parseRes.rateLimited;
      }
      await serviceClient
        .from('guilds')
        .update({ wcl_last_synced_at: new Date().toISOString() })
        .eq('id', guildId);
      return jsonResponse({
        synced_reports: 1,
        skipped_reports: 0,
        character_parses_synced: characterParsesSynced,
        skipped_parses: skippedParses,
        rate_limited: rateLimited,
        parse_errors: parseErrors,
        results: [result],
      });
    }

    // Otherwise pull recent guild reports from WCL — skipping unchanged reports to save DB points!
    const guildName = (guildRow.wcl_guild_name || guildRow.name.replace(/[<>]/g, '')).trim();

    if (!guildName || !serverSlug) {
      return jsonResponse(
        {
          error:
            'Enter your WCL Guild Name & Server Slug in Settings → Integrations (or paste a specific WarcraftLogs report URL).',
        },
        400,
      );
    }

    const defaultLimit =
      typeof guildRow.wcl_report_limit === 'number' && Number.isFinite(guildRow.wcl_report_limit)
        ? Math.min(25, Math.max(1, Math.floor(guildRow.wcl_report_limit)))
        : 5;
    const rawLimit =
      body.limit === undefined || body.limit === null || body.limit === ''
        ? defaultLimit
        : Number(body.limit);
    const reportLimit = Number.isFinite(rawLimit)
      ? Math.min(25, Math.max(1, Math.floor(rawLimit)))
      : defaultLimit;

    const listQuery = `
      query GuildReports($name: String!, $serverSlug: String!, $serverRegion: String!, $limit: Int!) {
        reportData {
          reports(guildName: $name, guildServerSlug: $serverSlug, guildServerRegion: $serverRegion, limit: $limit) {
            data { code title startTime endTime }
          }
        }
      }
    `;

    const listResp = await wclGraphQL<{
      reportData?: {
        reports?: {
          data?: Array<{ code: string; title: string; startTime: number; endTime?: number }>;
        };
      };
    }>(endpointHost, token, listQuery, {
      name: guildName,
      serverSlug,
      serverRegion,
      limit: reportLimit,
    });

    const reports = listResp.reportData?.reports?.data ?? [];

    // Check which reports are already completely synced and unchanged
    const existingByCode = new Map<
      string,
      {
        end_time: string | null;
        boss_kills: number;
        boss_rankings: unknown;
        consumables: unknown;
      }
    >();
    if (reports.length > 0) {
      const { data: existingRows } = await serviceClient
        .from('wcl_reports')
        .select('code, end_time, boss_kills, boss_rankings, consumables')
        .eq('guild_id', guildId)
        .in(
          'code',
          reports.map((r) => r.code),
        );
      for (const row of (existingRows ?? []) as Array<{
        code: string;
        end_time: string | null;
        boss_kills: number;
        boss_rankings: unknown;
        consumables: unknown;
      }>) {
        existingByCode.set(row.code, row);
      }
    }

    const results = [];
    const newActorNames = new Set<string>();
    let skippedReports = 0;
    let rateLimited = false;
    const parseErrors: string[] = [];

    for (const r of reports) {
      const existing = existingByCode.get(r.code);
      if (existing) {
        const existingEndMs = existing.end_time ? new Date(existing.end_time).getTime() : 0;
        const remoteEndMs =
          typeof r.endTime === 'number' && Number.isFinite(r.endTime) ? r.endTime : 0;
        const sameEnd =
          existingEndMs > 0 && remoteEndMs > 0 && Math.abs(existingEndMs - remoteEndMs) < 1000;
        const hasBossRankings =
          existing.boss_kills === 0 ||
          (Array.isArray(existing.boss_rankings) && existing.boss_rankings.length > 0);
        const hasConsumables =
          existing.boss_kills === 0 ||
          (Array.isArray(existing.consumables) && existing.consumables.length > 0);
        if (sameEnd && hasBossRankings && hasConsumables) {
          skippedReports += 1;
          continue;
        }
      }

      try {
        const synced = await syncSingleReport({
          serviceClient,
          guildId,
          endpointHost,
          token,
          code: r.code,
          syncAttendance,
        });
        results.push(synced);
        for (const n of synced.actorNames) newActorNames.add(n);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`warcraftlogs-sync report ${r.code} error:`, msg);
        if (isRateLimitError(msg)) {
          rateLimited = true;
          parseErrors.push(`WCL rate limit reached while syncing reports (${msg}).`);
          break;
        }
      }
    }

    // Only refresh parses for players in newly synced/updated reports + never-synced active raiders
    let characterParsesSynced = 0;
    let skippedParses = 0;
    if (serverSlug && !rateLimited) {
      const { candidates, skippedFresh, cachedZoneNames } = await collectCharacterParseCandidates(
        serviceClient,
        guildId,
        {
          onlyActorNames: Array.from(newActorNames),
          includeMissingRaiders: true,
        },
      );
      skippedParses = skippedFresh;
      if (candidates.length > 0) {
        const parseRes = await syncCharacterBestPerfAvg({
          serviceClient,
          guildId,
          endpointHost,
          token,
          serverSlug,
          serverRegion,
          candidates,
          cachedZoneNames,
        });
        characterParsesSynced = parseRes.synced;
        parseErrors.push(...parseRes.errors);
        rateLimited = parseRes.rateLimited;
      }
    }

    await serviceClient
      .from('guilds')
      .update({ wcl_last_synced_at: new Date().toISOString() })
      .eq('id', guildId);

    return jsonResponse({
      synced_reports: results.length,
      skipped_reports: skippedReports,
      total_found: reports.length,
      character_parses_synced: characterParsesSynced,
      skipped_parses: skippedParses,
      rate_limited: rateLimited,
      parse_errors: parseErrors,
      results,
    });
  } catch (err) {
    console.error('warcraftlogs-sync unexpected error:', err);
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unexpected server error' },
      500,
    );
  }
});
