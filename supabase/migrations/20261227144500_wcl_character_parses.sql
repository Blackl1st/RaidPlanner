-- Store per-character WarcraftLogs Best Performance Average ("Best Perf. Avg")
-- pulled from WCL characterData.character.zoneRankings, and expose it via
-- get_wcl_reports gated by wcl_show_parses_public (or officer access).

CREATE TABLE IF NOT EXISTS public.wcl_character_parses (
  guild_id TEXT NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  character_name TEXT NOT NULL,
  character_slug TEXT NOT NULL,
  class_name TEXT NOT NULL DEFAULT '',
  spec TEXT NOT NULL DEFAULT '',
  zone_id INTEGER,
  zone_name TEXT NOT NULL DEFAULT '',
  best_perf_avg NUMERIC(5,1),
  median_perf_avg NUMERIC(5,1),
  boss_kills INTEGER NOT NULL DEFAULT 0,
  endpoint_host TEXT NOT NULL DEFAULT 'forever.warcraftlogs.com',
  server_slug TEXT NOT NULL DEFAULT 'pvp',
  server_region TEXT NOT NULL DEFAULT 'us',
  wcl_url TEXT NOT NULL DEFAULT '',
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (guild_id, character_slug)
);

CREATE INDEX IF NOT EXISTS idx_wcl_character_parses_guild_avg
  ON public.wcl_character_parses (guild_id, best_perf_avg DESC NULLS LAST);

ALTER TABLE public.wcl_character_parses ENABLE ROW LEVEL SECURITY;

-- No direct client SELECT/INSERT/UPDATE/DELETE policies; reads go through
-- get_wcl_reports so wcl_show_parses_public gating is enforced server-side.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.wcl_character_parses TO service_role;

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
  v_show_parses_public BOOLEAN := FALSE;
  v_show_consumables_public BOOLEAN := FALSE;
  v_reports JSONB;
  v_character_parses JSONB := '[]'::jsonb;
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

  v_show_parses_public := COALESCE(v_guild.wcl_show_parses_public, FALSE);
  v_show_consumables_public := COALESCE(v_guild.wcl_show_consumables_public, FALSE);
  v_can_see_parses := v_is_officer OR v_show_parses_public;
  v_can_see_consumables := v_is_officer OR v_show_consumables_public;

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

  IF v_can_see_parses THEN
    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'characterName', cp.character_name,
          'characterSlug', cp.character_slug,
          'className', cp.class_name,
          'spec', cp.spec,
          'zoneId', cp.zone_id,
          'zoneName', cp.zone_name,
          'bestPerfAvg', cp.best_perf_avg,
          'medianPerfAvg', cp.median_perf_avg,
          'bossKills', cp.boss_kills,
          'wclUrl', cp.wcl_url,
          'syncedAt', cp.synced_at
        )
        ORDER BY cp.best_perf_avg DESC NULLS LAST, cp.character_name ASC
      ),
      '[]'::jsonb
    )
    INTO v_character_parses
    FROM public.wcl_character_parses cp
    WHERE cp.guild_id = v_guild_id;
  END IF;

  RETURN jsonb_build_object(
    'isOfficer', v_is_officer,
    'showParsesPublic', v_show_parses_public,
    'showConsumablesPublic', v_show_consumables_public,
    'canSeeParses', v_can_see_parses,
    'canSeeConsumables', v_can_see_consumables,
    'reports', v_reports,
    'characterParses', v_character_parses
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_wcl_reports(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_wcl_reports(TEXT, TEXT) TO anon, authenticated, service_role;
