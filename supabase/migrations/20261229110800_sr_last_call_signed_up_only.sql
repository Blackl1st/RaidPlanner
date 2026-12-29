-- Restrict the 1-hour-before-raid Missing Soft-Reserves Discord ping strictly to
-- raiders signed up for the matching Raid-Helper event (excluding absence/absent),
-- and ping those exact Discord users directly instead of the broad @role.
-- Falls back to the active roster + @role if a guild has no matching Raid-Helper event.

CREATE OR REPLACE FUNCTION public._send_missing_sr_discord_ping(
  p_guild_id TEXT,
  p_week_id UUID
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, net
AS $$
DECLARE
  v_guild public.guilds%ROWTYPE;
  v_week public.sr_weeks%ROWTYPE;
  v_webhook_url TEXT;
  v_route_slug TEXT;
  v_link TEXT;
  v_mention TEXT := '';
  v_missing_list TEXT;
  v_missing_count INTEGER := 0;
  v_mention_ids TEXT[] := ARRAY[]::TEXT[];
  v_event_title TEXT;
  v_event_signups JSONB;
  v_has_event BOOLEAN := FALSE;
  v_desc TEXT;
  v_payload JSONB;
  v_req_id BIGINT;
BEGIN
  SELECT * INTO v_guild FROM public.guilds WHERE id = p_guild_id;
  SELECT * INTO v_week FROM public.sr_weeks WHERE id = p_week_id AND guild_id = p_guild_id;
  SELECT discord_webhook_url INTO v_webhook_url FROM public.guild_secrets WHERE guild_id = p_guild_id LIMIT 1;

  IF v_week.id IS NULL OR v_webhook_url IS NULL OR length(trim(v_webhook_url)) = 0 THEN
    RETURN NULL;
  END IF;

  IF v_webhook_url !~ '^https://(discord|discordapp)\.com/api/webhooks/' THEN
    RETURN NULL;
  END IF;

  -- Find the matching Raid-Helper event for this SR week (prefer matching enabled_raids like Hyjal, closest to lock_at)
  SELECT
    rp.name,
    rp.raid_helper_signups->'signups'
  INTO v_event_title, v_event_signups
  FROM public.raid_plans rp
  WHERE rp.guild_id = p_guild_id
    AND jsonb_typeof(rp.raid_helper_signups->'signups') = 'array'
    AND jsonb_array_length(rp.raid_helper_signups->'signups') > 0
    AND (
      v_week.lock_at IS NULL
      OR (
        NULLIF(trim(COALESCE(rp.raid_helper_signups->>'startTime', '')), '') IS NOT NULL
        AND abs(extract(epoch FROM ((rp.raid_helper_signups->>'startTime')::TIMESTAMPTZ - v_week.lock_at))) <= 36 * 3600
      )
    )
  ORDER BY
    CASE
      WHEN 'hyjal-summit' = ANY(COALESCE(v_week.enabled_raids, ARRAY[]::TEXT[])) AND lower(rp.name) LIKE '%hyjal%' THEN 0
      WHEN 'barrow-deeps' = ANY(COALESCE(v_week.enabled_raids, ARRAY[]::TEXT[])) AND lower(rp.name) LIKE '%barrow%' THEN 0
      WHEN 'onyxias-lair' = ANY(COALESCE(v_week.enabled_raids, ARRAY[]::TEXT[])) AND lower(rp.name) LIKE '%onyxia%' THEN 0
      ELSE 1
    END ASC,
    CASE
      WHEN v_week.lock_at IS NOT NULL AND NULLIF(trim(COALESCE(rp.raid_helper_signups->>'startTime', '')), '') IS NOT NULL
        THEN abs(extract(epoch FROM ((rp.raid_helper_signups->>'startTime')::TIMESTAMPTZ - v_week.lock_at)))
      ELSE 999999999
    END ASC
  LIMIT 1;

  v_has_event := (v_event_signups IS NOT NULL AND jsonb_typeof(v_event_signups) = 'array' AND jsonb_array_length(v_event_signups) > 0);

  WITH signed_up AS (
    SELECT DISTINCT
      NULLIF(trim(COALESCE(s->>'userId', '')), '') AS discord_user_id,
      regexp_replace(lower(trim(COALESCE(s->>'name', ''))), '[^a-z0-9]', '', 'g') AS norm_name
    FROM jsonb_array_elements(COALESCE(v_event_signups, '[]'::jsonb)) AS s
    WHERE lower(trim(COALESCE(s->>'status', ''))) NOT IN ('absence', 'absent', 'declined')
  ),
  active_raiders AS (
    SELECT DISTINCT ON (COALESCE(r.bnet_character_id::TEXT, lower(trim(r.name))))
      r.id AS raider_id,
      r.name,
      r.bnet_character_id,
      regexp_replace(regexp_replace(lower(trim(r.name)), '\s+', '-', 'g'), '[^a-z0-9-]', '', 'g') AS slug,
      regexp_replace(lower(trim(r.name)), '[^a-z0-9]', '', 'g') AS norm_name,
      dl.discord_user_id
    FROM public.raiders r
    LEFT JOIN public.discord_user_links dl
      ON dl.guild_id = p_guild_id
     AND dl.raider_id = r.id
    WHERE r.guild_id = p_guild_id
      AND COALESCE(r.is_non_raider, FALSE) = FALSE
      AND NULLIF(trim(COALESCE(r.main_id, '')), '') IS NULL
      AND length(trim(COALESCE(r.name, ''))) > 0
    ORDER BY COALESCE(r.bnet_character_id::TEXT, lower(trim(r.name))), r.updated_at DESC
  ),
  eligible_raiders AS (
    SELECT
      ar.*,
      COALESCE(ar.discord_user_id, su.discord_user_id) AS resolved_discord_id
    FROM active_raiders ar
    LEFT JOIN signed_up su
      ON v_has_event
     AND (
       (ar.discord_user_id IS NOT NULL AND su.discord_user_id = ar.discord_user_id)
       OR (su.norm_name <> '' AND length(su.norm_name) >= 3 AND su.norm_name = ar.norm_name)
     )
    WHERE NOT v_has_event OR su.discord_user_id IS NOT NULL OR su.norm_name IS NOT NULL
  ),
  raider_counts AS (
    SELECT
      er.name,
      er.resolved_discord_id,
      (
        SELECT COUNT(*)
        FROM public.soft_reserves sr
        WHERE sr.guild_id = p_guild_id
          AND sr.week_id = p_week_id
          AND (
            (er.bnet_character_id IS NOT NULL AND sr.bnet_character_id = er.bnet_character_id)
            OR (er.slug <> '' AND lower(COALESCE(sr.character_slug, '')) = er.slug)
            OR lower(trim(COALESCE(sr.character_name, ''))) = lower(trim(er.name))
          )
      )::INTEGER AS sr_count
    FROM eligible_raiders er
  ),
  missing AS (
    SELECT DISTINCT ON (name)
      name,
      sr_count,
      resolved_discord_id
    FROM raider_counts
    WHERE sr_count < v_week.max_reserves
    ORDER BY name ASC
  )
  SELECT
    COUNT(*),
    string_agg('**' || name || '** (' || sr_count || '/' || v_week.max_reserves || ')', ', '),
    COALESCE(array_agg(DISTINCT resolved_discord_id) FILTER (WHERE resolved_discord_id ~ '^\d{5,32}$'), ARRAY[]::TEXT[])
  INTO v_missing_count, v_missing_list, v_mention_ids
  FROM missing;

  IF v_missing_count = 0 OR v_missing_list IS NULL THEN
    RETURN NULL;
  END IF;

  IF length(v_missing_list) > 3200 THEN
    v_missing_list := left(v_missing_list, 3190) || '...';
  END IF;

  v_route_slug := CASE WHEN p_guild_id = 'smilers' THEN 'smiler' ELSE p_guild_id END;
  v_link := 'https://raidplanner.blackl1st.com/g/' || v_route_slug || '?tab=sr&week=' || v_week.id::TEXT;

  -- When we matched signed-up Raid-Helper users, ping ONLY those missing individuals directly!
  IF v_has_event AND array_length(v_mention_ids, 1) > 0 THEN
    SELECT string_agg('<@' || uid || '>', ' ')
    INTO v_mention
    FROM unnest(v_mention_ids) AS uid;
    v_mention := COALESCE(v_mention, '') || ' ';
  ELSIF NOT v_has_event AND v_guild.sr_discord_role_id IS NOT NULL AND length(trim(v_guild.sr_discord_role_id)) > 0 THEN
    IF trim(v_guild.sr_discord_role_id) ~ '^\d+$' THEN
      v_mention := '<@&' || trim(v_guild.sr_discord_role_id) || '> ';
    ELSE
      v_mention := trim(v_guild.sr_discord_role_id) || ' ';
    END IF;
  END IF;

  v_desc := 'Locks ' ||
    CASE
      WHEN v_week.lock_at IS NOT NULL THEN '<t:' || floor(extract(epoch from v_week.lock_at))::BIGINT::TEXT || ':R>'
      ELSE 'soon'
    END ||
    CASE WHEN v_has_event AND v_event_title IS NOT NULL THEN ' for **' || v_event_title || '**' ELSE '' END ||
    ' — **' || v_missing_count || '** ' ||
    CASE WHEN v_missing_count = 1 THEN 'signed-up raider is' ELSE 'signed-up raiders are' END ||
    ' still missing soft reserves:' || E'\n\n' ||
    v_missing_list ||
    E'\n\n**🔗 Update Soft Reserves:** ' || v_link;

  v_payload := jsonb_build_object(
    'content', v_mention || '⏰ Soft-Reserves lock in ~1 hour for **' || v_week.label || '**! ' || v_link,
    'embeds', jsonb_build_array(
      jsonb_build_object(
        'title', '⏰ Missing Soft-Reserves — ' || COALESCE(v_guild.name, p_guild_id) || ' (' || v_week.label || ')',
        'description', v_desc,
        'url', v_link,
        'color', 15105570
      )
    )
  );

  IF v_has_event AND array_length(v_mention_ids, 1) > 0 THEN
    v_payload := v_payload || jsonb_build_object(
      'allowed_mentions', jsonb_build_object(
        'parse', '[]'::jsonb,
        'users', to_jsonb(v_mention_ids)
      )
    );
  END IF;

  SELECT net.http_post(
    url := v_webhook_url,
    body := v_payload,
    headers := '{"Content-Type": "application/json"}'::jsonb
  ) INTO v_req_id;

  RETURN v_req_id;
END;
$$;

REVOKE ALL ON FUNCTION public._send_missing_sr_discord_ping(TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._send_missing_sr_discord_ping(TEXT, UUID) TO service_role;
