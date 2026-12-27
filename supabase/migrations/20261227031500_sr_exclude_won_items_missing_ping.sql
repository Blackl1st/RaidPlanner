-- ============================================================================
-- SR Rollover Loot History Check, 1-Hour Missing SR Ping & Non-Raider Filter
-- ============================================================================
-- Zero-downtime additive migration:
--   1. Adds missing_sr_pinged_at on public.sr_weeks so the 1-hour-before-raid
--      reminder fires at most once per week.
--   2. Updates _carry_over_soft_reserves to skip any SR item a character was
--      already awarded in public.loot_awards (so won items do NOT carry over
--      onto the new week; historical SR rows on the old week stay untouched).
--   3. Adds auto_ping_missing_sr_before_lock() + pg_cron job (*/10 * * * *)
--      that pings Discord ~1 hour before lock_at listing every Raider
--      (excluding is_non_raider = TRUE) who is missing any of their SRs.
-- Safe to re-run (idempotent).

ALTER TABLE public.sr_weeks
  ADD COLUMN IF NOT EXISTS missing_sr_pinged_at TIMESTAMPTZ;

-- 1. Loot-history-aware SR carry-over ----------------------------------------
CREATE OR REPLACE FUNCTION public._carry_over_soft_reserves(
  p_guild_id TEXT,
  p_from_week_id UUID,
  p_to_week_id UUID
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_to_week RECORD;
  v_inserted INTEGER := 0;
BEGIN
  SELECT * INTO v_to_week
  FROM public.sr_weeks
  WHERE id = p_to_week_id AND guild_id = p_guild_id;

  IF NOT FOUND OR p_from_week_id IS NULL THEN
    RETURN 0;
  END IF;

  INSERT INTO public.soft_reserves (
    week_id, guild_id, user_id, bnet_character_id, character_name, character_slug,
    class_id, raid_id, boss_name, item_id, item_name, slot, note
  )
  SELECT
    p_to_week_id, sr.guild_id, sr.user_id, sr.bnet_character_id, sr.character_name, sr.character_slug,
    sr.class_id, sr.raid_id, sr.boss_name, sr.item_id, sr.item_name, sr.slot, sr.note
  FROM (
    SELECT
      s.*,
      ROW_NUMBER() OVER (PARTITION BY s.bnet_character_id ORDER BY s.created_at ASC) AS rn
    FROM public.soft_reserves s
    WHERE s.week_id = p_from_week_id
      AND s.guild_id = p_guild_id
      AND s.raid_id = ANY(v_to_week.enabled_raids)
      AND NOT (s.item_id = ANY(COALESCE(v_to_week.hard_reserved_item_ids, ARRAY[]::BIGINT[])))
      -- Do NOT carry over any SR item that this character has already been awarded
      AND NOT EXISTS (
        SELECT 1
        FROM public.loot_awards la
        WHERE la.guild_id = p_guild_id
          AND (
            (la.bnet_character_id IS NOT NULL AND s.bnet_character_id IS NOT NULL AND la.bnet_character_id = s.bnet_character_id)
            OR (COALESCE(la.character_slug, '') <> '' AND lower(la.character_slug) = lower(COALESCE(s.character_slug, '')))
            OR lower(COALESCE(la.character_name, '')) = lower(COALESCE(s.character_name, ''))
          )
          AND (
            (la.item_id IS NOT NULL AND la.item_id > 0 AND s.item_id IS NOT NULL AND s.item_id > 0 AND la.item_id = s.item_id)
            OR lower(trim(COALESCE(la.item_name, ''))) = lower(trim(COALESCE(s.item_name, '')))
          )
      )
  ) AS sr
  WHERE sr.rn <= v_to_week.max_reserves;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted;
END;
$$;

-- 2. Internal Discord Missing-SR Reminder (excludes is_non_raider = TRUE) ----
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
  v_guild RECORD;
  v_week RECORD;
  v_webhook_url TEXT;
  v_route_slug TEXT;
  v_link TEXT;
  v_mention TEXT := '';
  v_missing_list TEXT;
  v_missing_count INTEGER := 0;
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

  WITH active_raiders AS (
    SELECT DISTINCT ON (COALESCE(r.bnet_character_id::TEXT, lower(trim(r.name))))
      r.name,
      r.bnet_character_id,
      regexp_replace(regexp_replace(lower(trim(r.name)), '\s+', '-', 'g'), '[^a-z0-9-]', '', 'g') AS slug
    FROM public.raiders r
    WHERE r.guild_id = p_guild_id
      AND COALESCE(r.is_non_raider, FALSE) = FALSE
      AND NULLIF(trim(COALESCE(r.main_id, '')), '') IS NULL
      AND length(trim(COALESCE(r.name, ''))) > 0
    ORDER BY COALESCE(r.bnet_character_id::TEXT, lower(trim(r.name))), r.updated_at DESC
  ),
  raider_counts AS (
    SELECT
      ar.name,
      (
        SELECT COUNT(*)
        FROM public.soft_reserves sr
        WHERE sr.guild_id = p_guild_id
          AND sr.week_id = p_week_id
          AND (
            (ar.bnet_character_id IS NOT NULL AND sr.bnet_character_id = ar.bnet_character_id)
            OR (ar.slug <> '' AND lower(COALESCE(sr.character_slug, '')) = ar.slug)
            OR lower(trim(COALESCE(sr.character_name, ''))) = lower(trim(ar.name))
          )
      )::INTEGER AS sr_count
    FROM active_raiders ar
  ),
  missing AS (
    SELECT name, sr_count
    FROM raider_counts
    WHERE sr_count < v_week.max_reserves
    ORDER BY name ASC
  )
  SELECT
    COUNT(*),
    string_agg('**' || name || '** (' || sr_count || '/' || v_week.max_reserves || ')', ', ')
  INTO v_missing_count, v_missing_list
  FROM missing;

  IF v_missing_count = 0 OR v_missing_list IS NULL THEN
    RETURN NULL;
  END IF;

  IF length(v_missing_list) > 3200 THEN
    v_missing_list := left(v_missing_list, 3190) || '...';
  END IF;

  v_route_slug := CASE WHEN p_guild_id = 'smilers' THEN 'smiler' ELSE p_guild_id END;
  v_link := 'https://raidplanner.blackl1st.com/g/' || v_route_slug || '?tab=sr&week=' || v_week.id::TEXT;

  IF v_guild.sr_discord_role_id IS NOT NULL AND length(trim(v_guild.sr_discord_role_id)) > 0 THEN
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
    ' — **' || v_missing_count || '** ' ||
    CASE WHEN v_missing_count = 1 THEN 'raider is' ELSE 'raiders are' END ||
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

  SELECT net.http_post(
    url := v_webhook_url,
    body := v_payload,
    headers := '{"Content-Type": "application/json"}'::jsonb
  ) INTO v_req_id;

  RETURN v_req_id;
END;
$$;

-- 3. Automatic 1-hour-before-raid cron runner --------------------------------
CREATE OR REPLACE FUNCTION public.auto_ping_missing_sr_before_lock()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, net
AS $$
DECLARE
  v_week RECORD;
  v_pinged INTEGER := 0;
BEGIN
  FOR v_week IN
    SELECT w.id, w.guild_id
    FROM public.sr_weeks w
    WHERE w.lock_at IS NOT NULL
      AND w.locked = FALSE
      AND w.missing_sr_pinged_at IS NULL
      AND w.lock_at > NOW()
      AND w.lock_at <= NOW() + INTERVAL '65 minutes'
  LOOP
    PERFORM public._send_missing_sr_discord_ping(v_week.guild_id, v_week.id);
    UPDATE public.sr_weeks
    SET missing_sr_pinged_at = NOW(),
        updated_at = NOW()
    WHERE id = v_week.id;
    v_pinged := v_pinged + 1;
  END LOOP;

  RETURN jsonb_build_object('pinged_weeks', v_pinged);
END;
$$;

-- 4. Optional manual officer trigger -----------------------------------------
CREATE OR REPLACE FUNCTION public.send_missing_sr_discord_ping(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_week_id UUID
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, net
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);
  RETURN public._send_missing_sr_discord_ping(v_guild_id, p_week_id);
END;
$$;

REVOKE ALL ON FUNCTION public._carry_over_soft_reserves(TEXT, UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._carry_over_soft_reserves(TEXT, UUID, UUID) TO service_role;

REVOKE ALL ON FUNCTION public._send_missing_sr_discord_ping(TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._send_missing_sr_discord_ping(TEXT, UUID) TO service_role;

REVOKE ALL ON FUNCTION public.auto_ping_missing_sr_before_lock() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auto_ping_missing_sr_before_lock() TO service_role;

REVOKE ALL ON FUNCTION public.send_missing_sr_discord_ping(TEXT, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.send_missing_sr_discord_ping(TEXT, TEXT, UUID) TO anon, authenticated, service_role;

-- Optional pg_cron job (safe no-op if pg_cron isn't enabled)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('raidplanner-missing-sr-1hr-ping')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'raidplanner-missing-sr-1hr-ping');

    -- Every 10 minutes — ping Discord ~1 hour before lock_at
    PERFORM cron.schedule(
      'raidplanner-missing-sr-1hr-ping',
      '*/10 * * * *',
      $cron$SELECT public.auto_ping_missing_sr_before_lock();$cron$
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

NOTIFY pgrst, 'reload schema';
