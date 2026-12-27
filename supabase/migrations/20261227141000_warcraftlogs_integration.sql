-- ============================================================================
-- WarcraftLogs v2 GraphQL Integration (Reports, Attendance, Parses, Consumables)
-- ============================================================================
-- Zero-downtime additive migration:
--   - Stores WCL OAuth Client ID & Secret privately in public.guild_secrets.
--   - Stores WCL guild/server config & public visibility toggles on public.guilds.
--   - Creates public.wcl_reports caching synced report summaries, actors,
--     parse rankings, and consumable/buff checks.
--   - Enforces officer-only server-side redaction of rankings & consumables
--     via get_wcl_reports(guild_id, passcode) when toggled off for raiders.
--   - Includes explicit service_role grants for Edge Function access.
-- Safe to re-run (idempotent).

ALTER TABLE public.guild_secrets
  ADD COLUMN IF NOT EXISTS wcl_client_id TEXT;

ALTER TABLE public.guild_secrets
  ADD COLUMN IF NOT EXISTS wcl_client_secret TEXT;

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS wcl_guild_name TEXT;

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS wcl_server_slug TEXT;

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS wcl_server_region TEXT DEFAULT 'us';

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS wcl_endpoint_host TEXT DEFAULT 'classic.warcraftlogs.com';

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS wcl_show_parses_public BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS wcl_show_consumables_public BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS wcl_last_synced_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS public.wcl_reports (
  code TEXT NOT NULL,
  guild_id TEXT NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  zone_name TEXT NOT NULL DEFAULT '',
  endpoint_host TEXT NOT NULL DEFAULT 'classic.warcraftlogs.com',
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ,
  duration_sec INTEGER NOT NULL DEFAULT 0,
  boss_kills INTEGER NOT NULL DEFAULT 0,
  boss_wipes INTEGER NOT NULL DEFAULT 0,
  fights JSONB NOT NULL DEFAULT '[]'::jsonb,
  actors JSONB NOT NULL DEFAULT '[]'::jsonb,
  rankings JSONB NOT NULL DEFAULT '[]'::jsonb,
  consumables JSONB NOT NULL DEFAULT '[]'::jsonb,
  attendance_synced_count INTEGER NOT NULL DEFAULT 0,
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (guild_id, code)
);

CREATE INDEX IF NOT EXISTS idx_wcl_reports_guild_start
  ON public.wcl_reports(guild_id, start_time DESC);

ALTER TABLE public.wcl_reports ENABLE ROW LEVEL SECURITY;

-- Keep direct SELECT private so unauthenticated clients cannot bypass
-- officer-only redaction of rankings/consumables; serve via get_wcl_reports().
REVOKE ALL ON TABLE public.wcl_reports FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.wcl_reports TO service_role;

-- Explicit grants for WCL Edge Function writes (backup attendance into raid_attendance)
GRANT SELECT, INSERT, UPDATE ON TABLE public.raid_attendance TO service_role;

CREATE OR REPLACE FUNCTION public.has_wcl_credentials(
  p_guild_id TEXT DEFAULT 'smilers'
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_has BOOLEAN := FALSE;
BEGIN
  SELECT (
    wcl_client_id IS NOT NULL AND length(trim(wcl_client_id)) > 0
    AND wcl_client_secret IS NOT NULL AND length(trim(wcl_client_secret)) > 0
  )
  INTO v_has
  FROM public.guild_secrets
  WHERE guild_id = v_guild_id
  LIMIT 1;

  RETURN COALESCE(v_has, FALSE);
END;
$$;

CREATE OR REPLACE FUNCTION public.set_wcl_credentials(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_client_id TEXT,
  p_client_secret TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_id TEXT := NULLIF(trim(COALESCE(p_client_id, '')), '');
  v_secret TEXT := NULLIF(trim(COALESCE(p_client_secret, '')), '');
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  UPDATE public.guild_secrets
  SET wcl_client_id = v_id,
      wcl_client_secret = v_secret,
      updated_at = NOW()
  WHERE guild_id = v_guild_id;

  RETURN (v_id IS NOT NULL AND v_secret IS NOT NULL);
END;
$$;

CREATE OR REPLACE FUNCTION public.update_wcl_settings(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_guild_name TEXT DEFAULT NULL,
  p_server_slug TEXT DEFAULT NULL,
  p_server_region TEXT DEFAULT NULL,
  p_endpoint_host TEXT DEFAULT NULL,
  p_show_parses_public BOOLEAN DEFAULT NULL,
  p_show_consumables_public BOOLEAN DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_host TEXT;
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  v_host := CASE
    WHEN p_endpoint_host IS NULL THEN NULL
    ELSE NULLIF(regexp_replace(lower(trim(p_endpoint_host)), '^https?://|/.*$', '', 'g'), '')
  END;

  UPDATE public.guilds
  SET wcl_guild_name = CASE
        WHEN p_guild_name IS NULL THEN wcl_guild_name
        ELSE NULLIF(trim(p_guild_name), '')
      END,
      wcl_server_slug = CASE
        WHEN p_server_slug IS NULL THEN wcl_server_slug
        ELSE NULLIF(lower(trim(p_server_slug)), '')
      END,
      wcl_server_region = CASE
        WHEN p_server_region IS NULL THEN wcl_server_region
        ELSE NULLIF(lower(trim(p_server_region)), '')
      END,
      wcl_endpoint_host = COALESCE(v_host, wcl_endpoint_host),
      wcl_show_parses_public = COALESCE(p_show_parses_public, wcl_show_parses_public),
      wcl_show_consumables_public = COALESCE(p_show_consumables_public, wcl_show_consumables_public),
      updated_at = NOW()
  WHERE id = v_guild_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_wcl_reports(
  p_guild_id TEXT DEFAULT 'smilers',
  p_passcode TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_guild RECORD;
  v_is_officer BOOLEAN := FALSE;
  v_can_see_parses BOOLEAN := FALSE;
  v_can_see_consumables BOOLEAN := FALSE;
  v_reports JSONB;
BEGIN
  SELECT wcl_show_parses_public, wcl_show_consumables_public
  INTO v_guild
  FROM public.guilds
  WHERE id = v_guild_id;

  -- Check if caller is an officer (via BNet JWT or passcode)
  BEGIN
    PERFORM public._assert_officer_passcode(v_guild_id, COALESCE(p_passcode, ''));
    v_is_officer := TRUE;
  EXCEPTION WHEN OTHERS THEN
    v_is_officer := FALSE;
  END;

  v_can_see_parses := v_is_officer OR COALESCE(v_guild.wcl_show_parses_public, FALSE);
  v_can_see_consumables := v_is_officer OR COALESCE(v_guild.wcl_show_consumables_public, FALSE);

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'code', r.code,
        'title', r.title,
        'zoneName', r.zone_name,
        'endpointHost', r.endpoint_host,
        'startTime', r.start_time,
        'endTime', r.end_time,
        'durationSec', r.duration_sec,
        'bossKills', r.boss_kills,
        'bossWipes', r.boss_wipes,
        'fights', r.fights,
        'actors', r.actors,
        'rankings', CASE WHEN v_can_see_parses THEN r.rankings ELSE '[]'::jsonb END,
        'consumables', CASE WHEN v_can_see_consumables THEN r.consumables ELSE '[]'::jsonb END,
        'attendanceSyncedCount', r.attendance_synced_count,
        'syncedAt', r.synced_at
      )
      ORDER BY r.start_time DESC
    ),
    '[]'::jsonb
  )
  INTO v_reports
  FROM (
    SELECT * FROM public.wcl_reports
    WHERE guild_id = v_guild_id
    ORDER BY start_time DESC
    LIMIT 25
  ) AS r;

  RETURN jsonb_build_object(
    'isOfficer', v_is_officer,
    'canSeeParses', v_can_see_parses,
    'canSeeConsumables', v_can_see_consumables,
    'reports', v_reports
  );
END;
$$;

REVOKE ALL ON FUNCTION public.has_wcl_credentials(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_wcl_credentials(TEXT) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.set_wcl_credentials(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_wcl_credentials(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.update_wcl_settings(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_wcl_settings(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_wcl_reports(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_wcl_reports(TEXT, TEXT) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
