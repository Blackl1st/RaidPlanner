-- Filter Overall Parses (wcl_character_parses) strictly to active guild members / raiders.
-- Removes previously saved pugs who only appeared in a single WCL report.

DELETE FROM public.wcl_character_parses cp
WHERE NOT EXISTS (
    SELECT 1
    FROM public.bnet_guild_roster g
    WHERE g.guild_id = cp.guild_id
      AND g.in_guild = TRUE
      AND lower(g.character_slug) = lower(cp.character_slug)
  )
  AND NOT EXISTS (
    SELECT 1
    FROM public.raiders r
    WHERE r.guild_id = cp.guild_id
      AND COALESCE(r.is_non_raider, FALSE) = FALSE
      AND lower(regexp_replace(regexp_replace(lower(trim(r.name)), '\s+', '-', 'g'), '[^a-z0-9-]', '', 'g')) = lower(cp.character_slug)
  );

CREATE OR REPLACE FUNCTION public.get_wcl_reports(
  p_guild_id text DEFAULT 'smilers'::text,
  p_passcode text DEFAULT ''::text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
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
        'bossRankings', CASE WHEN v_can_see_parses THEN COALESCE(r.boss_rankings, '[]'::jsonb) ELSE '[]'::jsonb END,
        'consumables', CASE WHEN v_can_see_consumables THEN r.consumables ELSE '[]'::jsonb END,
        'analysis', CASE WHEN v_is_officer THEN r.analysis ELSE NULL END,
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
    WHERE cp.guild_id = v_guild_id
      AND NOT EXISTS (
        SELECT 1
        FROM public.raiders r_ex
        WHERE r_ex.guild_id = v_guild_id
          AND COALESCE(r_ex.is_non_raider, FALSE) = TRUE
          AND lower(regexp_replace(regexp_replace(lower(trim(r_ex.name)), '\s+', '-', 'g'), '[^a-z0-9-]', '', 'g')) = lower(cp.character_slug)
      )
      AND (
        EXISTS (
          SELECT 1
          FROM public.bnet_guild_roster g
          WHERE g.guild_id = v_guild_id
            AND g.in_guild = TRUE
            AND lower(g.character_slug) = lower(cp.character_slug)
        )
        OR EXISTS (
          SELECT 1
          FROM public.raiders r
          WHERE r.guild_id = v_guild_id
            AND COALESCE(r.is_non_raider, FALSE) = FALSE
            AND lower(regexp_replace(regexp_replace(lower(trim(r.name)), '\s+', '-', 'g'), '[^a-z0-9-]', '', 'g')) = lower(cp.character_slug)
        )
      );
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
$function$;
