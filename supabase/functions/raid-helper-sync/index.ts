import {
  CORS_HEADERS,
  createServiceClient,
  createUserClient,
  jsonResponse,
  normalizeGuildId,
} from '../_shared/bnet.ts';

interface RequestBody {
  action?: unknown;
  scheduled?: unknown;
  guild_id?: unknown;
  plan_id?: unknown;
  event_id?: unknown;
  passcode?: unknown;
}

type NormalizedStatus = 'confirmed' | 'late' | 'tentative' | 'bench' | 'absent';

interface NormalizedSignup {
  userId: string;
  name: string;
  status: NormalizedStatus;
  className: string;
  specName: string;
  roleName: string;
  position: number;
}

interface NormalizedEvent {
  eventId: string;
  title: string;
  startTime: string | null;
  syncedAt: string;
  signups: NormalizedSignup[];
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function extractEventId(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^\d{10,25}$/.test(trimmed)) return trimmed;
  const match = /(\d{15,25})/.exec(trimmed);
  return match ? match[1] : '';
}

function normalizeStatus(rawClass: string, rawStatus: string): NormalizedStatus {
  const c = (rawClass || '').toLowerCase();
  const s = (rawStatus || '').toLowerCase();
  const combined = `${c} ${s}`;
  if (combined.includes('absen') || combined.includes('decline')) return 'absent';
  if (combined.includes('tentat') || combined.includes('unsure') || combined.includes('maybe')) {
    return 'tentative';
  }
  if (combined.includes('bench') || combined.includes('standby') || combined.includes('reserve')) {
    return 'bench';
  }
  if (combined.includes('late')) return 'late';
  return 'confirmed';
}

function normalizeSignups(rawList: unknown[]): NormalizedSignup[] {
  return rawList
    .map((item, idx) => {
      if (!item || typeof item !== 'object') return null;
      const rec = item as Record<string, unknown>;
      const userId = String(rec.userId ?? rec.userid ?? '').trim();
      const name = String(rec.name ?? rec.username ?? '').trim();
      if (!userId || !name) return null;
      const className = String(rec.className ?? rec.class ?? '').trim();
      const specName = String(rec.specName ?? rec.spec ?? '').trim();
      const roleName = String(rec.roleName ?? rec.role ?? '').trim();
      const rawStatus = String(rec.status ?? '').trim();
      const status = normalizeStatus(className, rawStatus);
      const position =
        typeof rec.position === 'number' && Number.isFinite(rec.position)
          ? rec.position
          : idx + 1;
      return { userId, name, status, className, specName, roleName, position };
    })
    .filter((s): s is NormalizedSignup => s !== null);
}

function detectRaidSizeAndSplits(
  title: string,
  description = '',
): { raidSize: 10 | 20 | 40; groupCount: number } {
  const text = `${title} ${description}`.toLowerCase();

  // Explicit NxM pattern like "2x10", "2×10", "2x20"
  const nxm = /\b([1-8])\s*[x×]\s*(10|20|40)\b/.exec(text);
  if (nxm) {
    const count = Math.max(1, Math.min(8, Number(nxm[1])));
    const size = Number(nxm[2]) as 10 | 20 | 40;
    return { raidSize: size, groupCount: count };
  }

  if (
    /\b40\s*[- ]?(man|m)\b/.test(text) ||
    /\b(onyxia|ony|molten core|\bmc\b|bwl|blackwing|aq40|naxx)\b/.test(text)
  ) {
    return { raidSize: 40, groupCount: 1 };
  }

  if (
    /\b20\s*[- ]?(man|m)\b/.test(text) ||
    /\b(hyjal|zul'?gurub|\bzg\b|aq20|ruins)\b/.test(text)
  ) {
    return { raidSize: 20, groupCount: 1 };
  }

  if (/\b10\s*[- ]?(man|m)\b/.test(text) || /\bsplit\b/.test(text)) {
    return { raidSize: 10, groupCount: 2 };
  }

  return { raidSize: 10, groupCount: 2 };
}

function formatDraftName(
  title: string,
  startTimeIso: string | null,
  timeZone = 'America/New_York',
): string {
  const cleanTitle = title.trim().slice(0, 48) || 'Raid Event';
  if (!startTimeIso) return cleanTitle;
  const d = new Date(startTimeIso);
  if (Number.isNaN(d.getTime())) return cleanTitle;
  let shortDate: string;
  try {
    shortDate = d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: timeZone || 'America/New_York',
    });
  } catch {
    shortDate = d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'America/New_York',
    });
  }
  if (cleanTitle.toLowerCase().includes(shortDate.toLowerCase())) return cleanTitle;
  return `${cleanTitle} (${shortDate})`;
}

async function fetchSingleEvent(
  eventId: string,
  headers: Record<string, string>,
): Promise<{ data: Record<string, unknown> | null; status: number; error: string }> {
  const endpoints = [
    `https://raid-helper.xyz/api/v4/events/${eventId}`,
    `https://raid-helper.dev/api/v2/events/${eventId}`,
  ];
  let lastStatus = 0;
  let lastError = '';
  for (const url of endpoints) {
    try {
      const res = await fetch(url, { headers });
      lastStatus = res.status;
      if (res.ok) {
        return { data: (await res.json()) as Record<string, unknown>, status: res.status, error: '' };
      }
      lastError = (await res.text().catch(() => '')).slice(0, 200);
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Network error';
    }
  }
  return { data: null, status: lastStatus, error: lastError };
}

async function fetchServerEvents(
  serverId: string,
  headers: Record<string, string>,
  channelFilter: string,
  startTimeFilterSec: number,
): Promise<{ events: Array<Record<string, unknown>>; status: number; error: string }> {
  const v4Headers: Record<string, string> = {
    ...headers,
    IncludeSignUps: 'true',
    StartTimeFilter: String(startTimeFilterSec),
    ...(channelFilter ? { ChannelFilter: channelFilter } : {}),
  };
  const endpoints = [
    `https://raid-helper.xyz/api/v4/servers/${serverId}/events`,
    `https://raid-helper.dev/api/v4/servers/${serverId}/events`,
  ];
  let lastStatus = 0;
  let lastError = '';
  for (const url of endpoints) {
    try {
      const res = await fetch(url, { headers: v4Headers });
      lastStatus = res.status;
      if (res.ok) {
        const json = (await res.json()) as unknown;
        if (Array.isArray(json)) {
          return { events: json as Array<Record<string, unknown>>, status: res.status, error: '' };
        }
        if (json && typeof json === 'object') {
          const rec = json as Record<string, unknown>;
          const list = Array.isArray(rec.postedEvents)
            ? rec.postedEvents
            : Array.isArray(rec.events)
              ? rec.events
              : Array.isArray(rec.data)
                ? rec.data
                : [];
          return { events: list as Array<Record<string, unknown>>, status: res.status, error: '' };
        }
      }
      lastError = (await res.text().catch(() => '')).slice(0, 200);
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Network error';
    }
  }
  return { events: [], status: lastStatus, error: lastError };
}

async function syncGuildServerEvents(
  serviceClient: ReturnType<typeof createServiceClient>,
  guildId: string,
  updatedBy: string,
): Promise<{
  ok: boolean;
  status: number;
  error?: string;
  created_drafts?: number;
  updated_drafts?: number;
  total_upcoming?: number;
  synced_at?: string;
}> {
  const { data: guildRow, error: gErr } = await serviceClient
    .from('guilds')
    .select('id, raid_helper_server_id, raid_helper_channel_id, sr_default_timezone')
    .eq('id', guildId)
    .maybeSingle<{
      id: string;
      raid_helper_server_id: string | null;
      raid_helper_channel_id: string | null;
      sr_default_timezone: string | null;
    }>();

  if (gErr || !guildRow) {
    return { ok: false, status: 404, error: `Guild "${guildId}" not found.` };
  }

  const serverId = guildRow.raid_helper_server_id?.trim() || '';
  if (!serverId) {
    return {
      ok: false,
      status: 400,
      error: 'No Discord Server ID configured. Save it in Settings & Sync → Integrations.',
    };
  }

  const channelFilter = guildRow.raid_helper_channel_id?.trim() || '';

  const { data: secretRow } = await serviceClient
    .from('guild_secrets')
    .select('raid_helper_api_key')
    .eq('guild_id', guildId)
    .maybeSingle<{ raid_helper_api_key: string | null }>();

  const apiKey = secretRow?.raid_helper_api_key?.trim() || '';
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'User-Agent': 'RaidPlanner-Sync/1.0',
  };
  if (apiKey) headers.Authorization = apiKey;

  const cutoffSec = Math.floor(Date.now() / 1000) - 6 * 3600;
  const listRes = await fetchServerEvents(serverId, headers, channelFilter, cutoffSec);
  if (listRes.status < 200 || listRes.status >= 300) {
    const hint =
      listRes.status === 401 || listRes.status === 403
        ? ' Make sure you saved the SERVER API key from /apikey (not /usersettings).'
        : '';
    return {
      ok: false,
      status: 502,
      error: `Failed to fetch Raid-Helper server events (HTTP ${listRes.status || 'err'}).${hint}${listRes.error ? ` ${listRes.error}` : ''}`,
    };
  }

  const upcoming = listRes.events.filter((ev) => {
    const evId = String(ev.id ?? ev.eventId ?? '').trim();
    if (!evId) return false;
    if (channelFilter) {
      const chId = String(ev.channelId ?? ev.channel_id ?? '').trim();
      if (chId && chId !== channelFilter) return false;
    }
    const startSec = Number(ev.startTime ?? ev.start_time ?? 0);
    if (Number.isFinite(startSec) && startSec > 0 && startSec < cutoffSec) {
      return false;
    }
    return true;
  });

  // Sort chronologically so created presets appear cleanly in order
  upcoming.sort((a, b) => Number(a.startTime ?? 0) - Number(b.startTime ?? 0));

  const { data: existingPlans } = await serviceClient
    .from('raid_plans')
    .select('id, raid_helper_event_id, sort_order')
    .eq('guild_id', guildId);

  const planByEventId = new Map<string, string>();
  let maxSortOrder = 0;
  for (const p of (existingPlans ?? []) as Array<{
    id: string;
    raid_helper_event_id: string | null;
    sort_order: number | null;
  }>) {
    if (typeof p.sort_order === 'number' && p.sort_order > maxSortOrder) {
      maxSortOrder = p.sort_order;
    }
    if (p.raid_helper_event_id) {
      planByEventId.set(p.raid_helper_event_id, p.id);
    }
  }

  const syncedAt = new Date().toISOString();
  let createdDrafts = 0;
  let updatedDrafts = 0;

  for (const rawEv of upcoming) {
    const evId = extractEventId(String(rawEv.id ?? rawEv.eventId ?? ''));
    if (!evId) continue;

    let rawSignups = Array.isArray(rawEv.signUps)
      ? rawEv.signUps
      : Array.isArray(rawEv.signups)
        ? rawEv.signups
        : null;
    let title = String(rawEv.title ?? `Event ${evId}`).trim();
    let description = String(rawEv.description ?? '').trim();
    let startSec = Number(rawEv.startTime ?? rawEv.start_time ?? 0);

    // Fetch full event details if server listing didn't include signUps
    if (!rawSignups) {
      const detail = await fetchSingleEvent(evId, headers);
      if (detail.data) {
        rawSignups = Array.isArray(detail.data.signUps)
          ? detail.data.signUps
          : Array.isArray(detail.data.signups)
            ? detail.data.signups
            : [];
        title = String(detail.data.title ?? title).trim();
        description = String(detail.data.description ?? description).trim();
        const ds = Number(detail.data.startTime ?? 0);
        if (Number.isFinite(ds) && ds > 0) startSec = ds;
      } else {
        rawSignups = [];
      }
    }

    const startTimeIso =
      Number.isFinite(startSec) && startSec > 0 ? new Date(startSec * 1000).toISOString() : null;

    const eventData: NormalizedEvent = {
      eventId: evId,
      title,
      startTime: startTimeIso,
      syncedAt,
      signups: normalizeSignups(rawSignups),
    };

    const existingPlanId = planByEventId.get(evId);
    if (existingPlanId) {
      // Refresh ONLY signups on existing draft — never overwrite slots or custom names!
      const { error: updErr } = await serviceClient
        .from('raid_plans')
        .update({
          raid_helper_signups: eventData,
          updated_at: syncedAt,
        })
        .eq('id', existingPlanId)
        .eq('guild_id', guildId);

      if (!updErr) updatedDrafts += 1;
    } else {
      maxSortOrder += 1;
      const { raidSize, groupCount } = detectRaidSizeAndSplits(title, description);
      const planId = `rh_${guildId}_${evId}`;
      const planName = formatDraftName(
        title,
        startTimeIso,
        guildRow.sr_default_timezone || 'America/New_York',
      );

      const { error: insPlanErr } = await serviceClient.from('raid_plans').insert({
        id: planId,
        guild_id: guildId,
        name: planName,
        sort_order: maxSortOrder,
        raid_size: raidSize,
        group_count: groupCount,
        bench_ids: [],
        raid_helper_event_id: evId,
        raid_helper_signups: eventData,
        updated_by: updatedBy,
        updated_at: syncedAt,
      });

      if (insPlanErr) {
        console.error('raid-helper-sync insert plan error:', insPlanErr);
        continue;
      }

      const emptySlots = Array<string | null>(raidSize).fill(null);
      const groupRows = Array.from({ length: groupCount }, (_, idx) => ({
        id: `${planId}_g${idx + 1}`,
        guild_id: guildId,
        plan_id: planId,
        position: idx,
        name: `Raid ${idx + 1}`,
        slots: emptySlots,
        updated_at: syncedAt,
      }));
      await serviceClient.from('raid_groups').insert(groupRows);
      planByEventId.set(evId, planId);
      createdDrafts += 1;
    }
  }

  await serviceClient
    .from('guilds')
    .update({ raid_helper_last_synced_at: syncedAt })
    .eq('id', guildId);

  return {
    ok: true,
    status: 200,
    created_drafts: createdDrafts,
    updated_drafts: updatedDrafts,
    total_upcoming: upcoming.length,
    synced_at: syncedAt,
  };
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

    const serviceClient = createServiceClient();

    // 1. Scheduled cron mode (X-Cron-Secret verified against system_cron_secrets)
    const cronHeader = (
      req.headers.get('X-Cron-Secret') ??
      req.headers.get('x-cron-secret') ??
      ''
    ).trim();

    if (cronHeader.length >= 16) {
      const { data: secretRow } = await serviceClient
        .from('system_cron_secrets')
        .select('secret')
        .eq('name', 'raid_helper_sync')
        .maybeSingle<{ secret: string }>();

      if (!secretRow?.secret || !timingSafeEqual(cronHeader, secretRow.secret)) {
        return jsonResponse({ error: 'Invalid cron secret.' }, 403);
      }

      const { data: guilds } = await serviceClient
        .from('guilds')
        .select('id')
        .eq('raid_helper_auto_sync_enabled', true)
        .not('raid_helper_server_id', 'is', null);

      const results = [];
      for (const g of (guilds ?? []) as Array<{ id: string }>) {
        const res = await syncGuildServerEvents(serviceClient, g.id, 'Raid-Helper Auto');
        results.push({ guild_id: g.id, ...res });
      }
      return jsonResponse({ scheduled: true, count: results.length, results });
    }

    const guildId = normalizeGuildId(body.guild_id);

    // 2. Officer auth (Battle.net officer JWT OR valid guild passcode)
    let authorized = false;
    let updatedBy = 'Officer';

    const authHeader = req.headers.get('Authorization');
    if (authHeader && authHeader.trim().length > 0) {
      const userClient = createUserClient(authHeader);
      const { data: userData, error: userErr } = await userClient.auth.getUser();
      if (!userErr && userData?.user) {
        const { data: isOfficer } = await serviceClient.rpc('_is_bnet_officer', {
          p_guild_id: guildId,
          p_user_id: userData.user.id,
        });
        if (isOfficer === true) {
          authorized = true;
          updatedBy = 'Raid-Helper Sync';
        }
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

    // 3. Manual server-wide sync (creates drafts for new upcoming events)
    if (body.action === 'sync_server') {
      const res = await syncGuildServerEvents(serviceClient, guildId, updatedBy);
      return jsonResponse(res, res.status);
    }

    // 4. Existing single-event sync mode
    const planId = typeof body.plan_id === 'string' ? body.plan_id.trim() : '';
    const eventId = extractEventId(typeof body.event_id === 'string' ? body.event_id : '');

    if (!planId) {
      return jsonResponse({ error: 'Missing plan_id.' }, 400);
    }
    if (!eventId) {
      return jsonResponse(
        { error: 'Enter a valid Raid-Helper event ID or URL (numeric Discord message ID).' },
        400,
      );
    }

    const { data: secretRow } = await serviceClient
      .from('guild_secrets')
      .select('raid_helper_api_key')
      .eq('guild_id', guildId)
      .maybeSingle<{ raid_helper_api_key: string | null }>();

    const apiKey = secretRow?.raid_helper_api_key?.trim() || '';
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'User-Agent': 'RaidPlanner-Sync/1.0',
    };
    if (apiKey) headers.Authorization = apiKey;

    const single = await fetchSingleEvent(eventId, headers);
    if (!single.data) {
      const hint =
        single.status === 401 || single.status === 403
          ? ' Check your Raid-Helper API key in Settings → Integrations.'
          : single.status === 404
            ? ' Double-check the Event ID (copy the Discord message ID of the event).'
            : '';
      return jsonResponse(
        { error: `Failed to fetch Raid-Helper event (HTTP ${single.status || 'err'}).${hint}${single.error ? ` ${single.error}` : ''}` },
        502,
      );
    }

    const rawSignups = Array.isArray(single.data.signUps)
      ? single.data.signUps
      : Array.isArray(single.data.signups)
        ? single.data.signups
        : [];
    const startTimeUnix =
      typeof single.data.startTime === 'number' && Number.isFinite(single.data.startTime)
        ? single.data.startTime
        : null;
    const title = String(single.data.title ?? `Event ${eventId}`).trim();
    const syncedAt = new Date().toISOString();

    const eventData: NormalizedEvent = {
      eventId,
      title,
      startTime: startTimeUnix ? new Date(startTimeUnix * 1000).toISOString() : null,
      syncedAt,
      signups: normalizeSignups(rawSignups),
    };

    const { error: updateErr } = await serviceClient
      .from('raid_plans')
      .update({
        raid_helper_event_id: eventId,
        raid_helper_signups: eventData,
        updated_by: updatedBy,
        updated_at: syncedAt,
      })
      .eq('id', planId)
      .eq('guild_id', guildId);

    if (updateErr) {
      console.error('raid-helper-sync update plan error:', updateErr);
      return jsonResponse({ error: `Failed to save signups (${updateErr.message}).` }, 500);
    }

    return jsonResponse(eventData);
  } catch (err) {
    console.error('raid-helper-sync unexpected error:', err);
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unexpected server error' },
      500,
    );
  }
});
