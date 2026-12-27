import {
  CORS_HEADERS,
  createServiceClient,
  createUserClient,
  jsonResponse,
  normalizeGuildId,
} from '../_shared/bnet.ts';

interface RequestBody {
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

    const serviceClient = createServiceClient();

    // Authorize via Battle.net officer JWT OR guild passcode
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

    // Look up optional Raid-Helper API key privately
    const { data: secretRow } = await serviceClient
      .from('guild_secrets')
      .select('raid_helper_api_key')
      .eq('guild_id', guildId)
      .maybeSingle<{ raid_helper_api_key: string | null }>();

    const apiKey = secretRow?.raid_helper_api_key?.trim() || '';
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (apiKey) {
      headers.Authorization = apiKey;
    }

    const endpoints = [
      `https://raid-helper.dev/api/v2/events/${eventId}`,
      `https://raid-helper.xyz/api/v2/events/${eventId}`,
    ];

    let apiData: Record<string, unknown> | null = null;
    let lastStatus = 0;
    let lastError = '';

    for (const url of endpoints) {
      try {
        const res = await fetch(url, { headers });
        lastStatus = res.status;
        if (res.ok) {
          apiData = (await res.json()) as Record<string, unknown>;
          break;
        }
        lastError = (await res.text().catch(() => '')).slice(0, 200);
      } catch (err) {
        lastError = err instanceof Error ? err.message : 'Network error';
      }
    }

    if (!apiData) {
      const hint =
        lastStatus === 401 || lastStatus === 403
          ? ' Check your Raid-Helper API key in Settings → Integrations.'
          : lastStatus === 404
            ? ' Double-check the Event ID (copy the Discord message ID of the event).'
            : '';
      return jsonResponse(
        { error: `Failed to fetch Raid-Helper event (HTTP ${lastStatus || 'err'}).${hint}${lastError ? ` ${lastError}` : ''}` },
        502,
      );
    }

    const rawSignups = Array.isArray(apiData.signUps)
      ? apiData.signUps
      : Array.isArray(apiData.signups)
        ? apiData.signups
        : [];

    const signups: NormalizedSignup[] = rawSignups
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

    const startTimeUnix =
      typeof apiData.startTime === 'number' && Number.isFinite(apiData.startTime)
        ? apiData.startTime
        : null;
    const title = String(apiData.title ?? `Event ${eventId}`).trim();
    const syncedAt = new Date().toISOString();

    const eventData = {
      eventId,
      title,
      startTime: startTimeUnix ? new Date(startTimeUnix * 1000).toISOString() : null,
      syncedAt,
      signups,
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
