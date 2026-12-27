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
}

interface GuildWclRow {
  id: string;
  name: string;
  wcl_guild_name: string | null;
  wcl_server_slug: string | null;
  wcl_server_region: string | null;
  wcl_endpoint_host: string | null;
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
  const lower = name.toLowerCase().trim();
  if (!lower) return null;

  // Exclude non-consumable class buffs & XP buffs
  if (
    lower.includes('xp boost') ||
    lower.includes('well fed xp') ||
    lower.includes('well fed (xp') ||
    lower.includes('prayer of fortitude') ||
    lower.includes('power word: fortitude') ||
    lower.includes('fortitude (rank') ||
    lower === 'fortitude'
  ) {
    return null;
  }

  if (
    lower.includes('flask of ') ||
    lower.includes('distilled wisdom') ||
    lower.includes('supreme power') ||
    lower.includes('chromatic resistance') ||
    lower.includes('petrification') ||
    lower.includes('of the titans')
  ) {
    return 'flask';
  }
  if (
    lower.includes('well fed') ||
    lower.includes('rumsey rum') ||
    lower.includes('squid') ||
    lower.includes('dumplings') ||
    lower.includes('nightfin') ||
    lower.includes('sunfruit') ||
    lower.includes('sagefish') ||
    lower.includes('winter squid') ||
    lower.includes('smoked desert')
  ) {
    return 'food';
  }
  if (
    lower.includes('elixir of ') ||
    lower.includes('greater arcane elixir') ||
    lower.includes('arcane elixir') ||
    lower.includes('mongoose') ||
    lower.includes('shadow power') ||
    lower.includes('firepower') ||
    lower.includes('frost power') ||
    lower.includes('elixir of the giants') ||
    lower.includes('elixir of fortitude') ||
    lower.includes('mageblood') ||
    lower.includes('gift of arthas') ||
    lower.includes('greater stoneshield') ||
    lower.includes('winterfall firewater') ||
    lower.includes('juju')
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
          rankings(compare: Parses)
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
      } | null;
    };
  };

  const resp = await wclGraphQL<ReportResp>(endpointHost, token, query, { code });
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

  // Parse rankings
  let rankings: PlayerRankingSummary[] = [];
  try {
    rankings = parseRankingsJson(report.rankings);
  } catch {
    rankings = [];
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
      query PullBuffs($code: String!, $fightIds: [Int!]!, $endTime: Float!) {
        reportData {
          report(code: $code) {
            events(dataType: CombatantInfo, fightIDs: $fightIds, startTime: 0, endTime: $endTime, limit: 1000) {
              data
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
      const ciResp = await wclGraphQL<{
        reportData?: {
          report?: {
            events?: {
              data?: Array<{
                fight?: number;
                sourceID?: number;
                auras?: CombatantAura[];
              }>;
            };
          };
        };
      }>(endpointHost, token, combatantQuery, {
        code,
        fightIds: fights.map((f) => f.id),
        endTime: Math.max(1000, reportDurationMs + 60000),
      });

      const ciByFight = new Map<number, Map<number, CombatantAura[]>>();
      for (const ev of ciResp.reportData?.report?.events?.data ?? []) {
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
              const rawId =
                typeof aura.ability === 'number'
                  ? aura.ability
                  : typeof aura.abilityGameID === 'number'
                    ? aura.abilityGameID
                    : null;
              const bName =
                (typeof aura.name === 'string' ? aura.name.trim() : '') ||
                (rawId !== null ? abilityNameById.get(rawId) ?? '' : '') ||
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
      consumables,
      attendance_synced_count: attendanceInserted,
      synced_at: syncedAt,
    },
    { onConflict: 'guild_id,code' },
  );

  if (upErr) {
    throw new Error(`Failed to save WCL report (${upErr.message}).`);
  }

  return { code: report.code, title: report.title, kills: bossKills, wipes: bossWipes, attendanceInserted };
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
      .select('id, name, wcl_guild_name, wcl_server_slug, wcl_server_region, wcl_endpoint_host')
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
    const token = await getWclAccessToken(clientId, clientSecret);
    const syncAttendance = body.sync_attendance !== false;

    const rawUrl = typeof body.report_url === 'string' ? body.report_url.trim() : '';
    const specificCode = extractReportCode(rawUrl);

    if (specificCode) {
      const result = await syncSingleReport({
        serviceClient,
        guildId,
        endpointHost,
        token,
        code: specificCode,
        syncAttendance,
      });
      await serviceClient
        .from('guilds')
        .update({ wcl_last_synced_at: new Date().toISOString() })
        .eq('id', guildId);
      return jsonResponse({ synced_reports: 1, results: [result] });
    }

    // Otherwise pull recent guild reports from WCL
    const guildName = (guildRow.wcl_guild_name || guildRow.name.replace(/[<>]/g, '')).trim();
    const serverSlug = (guildRow.wcl_server_slug || '').trim().toLowerCase();
    const serverRegion = (guildRow.wcl_server_region || 'us').trim().toLowerCase();

    if (!guildName || !serverSlug) {
      return jsonResponse(
        {
          error:
            'Enter your WCL Guild Name & Server Slug in Settings → Integrations (or paste a specific WarcraftLogs report URL).',
        },
        400,
      );
    }

    const listQuery = `
      query GuildReports($name: String!, $serverSlug: String!, $serverRegion: String!) {
        reportData {
          reports(guildName: $name, guildServerSlug: $serverSlug, guildServerRegion: $serverRegion, limit: 5) {
            data { code title startTime }
          }
        }
      }
    `;

    const listResp = await wclGraphQL<{
      reportData?: { reports?: { data?: Array<{ code: string; title: string; startTime: number }> } };
    }>(endpointHost, token, listQuery, {
      name: guildName,
      serverSlug,
      serverRegion,
    });

    const reports = listResp.reportData?.reports?.data ?? [];
    const results = [];
    for (const r of reports) {
      try {
        results.push(
          await syncSingleReport({
            serviceClient,
            guildId,
            endpointHost,
            token,
            code: r.code,
            syncAttendance,
          }),
        );
      } catch (err) {
        console.error(`warcraftlogs-sync report ${r.code} error:`, err);
      }
    }

    await serviceClient
      .from('guilds')
      .update({ wcl_last_synced_at: new Date().toISOString() })
      .eq('id', guildId);

    return jsonResponse({ synced_reports: results.length, total_found: reports.length, results });
  } catch (err) {
    console.error('warcraftlogs-sync unexpected error:', err);
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unexpected server error' },
      500,
    );
  }
});
