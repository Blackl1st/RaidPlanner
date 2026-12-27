-- ============================================================================
-- Direct SR Links, Automatic Tuesday Week Rollover, Carry-Over & Auto-Lock
-- ============================================================================
-- Zero-downtime additive migration:
--   - Adds lock_at TIMESTAMPTZ to sr_weeks (enforced server-side inside player RPCs).
--   - Adds optional per-guild weekly automation defaults on public.guilds.
--   - Carries over last week's soft reserves (skipping HRs / disabled raids).
--   - Sends Discord webhook embed pinging @role with direct link (?tab=sr&week=...).
--   - Safe pg_cron scheduling (auto-creates on Tuesdays, auto-locks past lock_at).
-- Safe to re-run (idempotent).

-- 1. Columns on public.sr_weeks ----------------------------------------------

ALTER TABLE public.sr_weeks
  ADD COLUMN IF NOT EXISTS lock_at TIMESTAMPTZ;

ALTER TABLE public.sr_weeks
  ADD COLUMN IF NOT EXISTS carried_over_from_week_id UUID REFERENCES public.sr_weeks(id) ON DELETE SET NULL;

-- 2. Weekly SR Automation Defaults on public.guilds --------------------------

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS sr_auto_create_enabled BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS sr_carry_over_enabled BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS sr_discord_role_id TEXT;

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS sr_default_lock_day INTEGER NOT NULL DEFAULT 2; -- 0=Sun, 2=Tue, 3=Wed

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS sr_default_lock_time TEXT NOT NULL DEFAULT '20:00'; -- HH:MM

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS sr_default_timezone TEXT NOT NULL DEFAULT 'America/New_York';

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS sr_default_enabled_raids TEXT[] NOT NULL DEFAULT ARRAY['hyjal-summit', 'onyxias-lair']::TEXT[];

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS sr_default_max_reserves INTEGER NOT NULL DEFAULT 2;

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS sr_default_allow_double BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS sr_default_hide_reserves BOOLEAN NOT NULL DEFAULT TRUE;

-- 3. Enforce lock_at automatically inside player SR RPCs ---------------------

CREATE OR REPLACE FUNCTION public.submit_my_soft_reserve(
  p_guild_id TEXT,
  p_week_id UUID,
  p_bnet_character_id BIGINT,
  p_raid_id TEXT,
  p_boss_name TEXT,
  p_item_id BIGINT,
  p_item_name TEXT,
  p_slot TEXT DEFAULT '',
  p_note TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_uid UUID := auth.uid();
  v_week RECORD;
  v_char RECORD;
  v_existing_count INTEGER;
  v_same_item_count INTEGER;
  v_new_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in with Battle.net to soft reserve an item.';
  END IF;

  SELECT * INTO v_week
  FROM public.sr_weeks
  WHERE id = p_week_id AND guild_id = v_guild_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Raid week not found.';
  END IF;

  IF v_week.locked OR (v_week.lock_at IS NOT NULL AND NOW() >= v_week.lock_at) THEN
    RAISE EXCEPTION 'Soft reserves for "%" are locked.', v_week.label;
  END IF;

  IF NOT (p_raid_id = ANY(v_week.enabled_raids)) THEN
    RAISE EXCEPTION 'That raid is not enabled for this week.';
  END IF;

  IF v_week.hard_reserved_item_ids IS NOT NULL AND p_item_id = ANY(v_week.hard_reserved_item_ids) THEN
    RAISE EXCEPTION 'This item is Hard Reserved and cannot be soft reserved.';
  END IF;

  SELECT gr.bnet_character_id, gr.display_name, gr.character_slug, gr.playable_class_id
  INTO v_char
  FROM public.user_bnet_characters uc
  JOIN public.bnet_guild_roster gr
    ON gr.guild_id = v_guild_id
   AND gr.bnet_character_id = uc.bnet_character_id
   AND gr.in_guild = TRUE
  WHERE uc.user_id = v_uid
    AND uc.bnet_character_id = p_bnet_character_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'That character is not verified as belonging to your Battle.net account in this guild.';
  END IF;

  SELECT COUNT(*), COUNT(*) FILTER (WHERE item_id = p_item_id)
  INTO v_existing_count, v_same_item_count
  FROM public.soft_reserves
  WHERE week_id = p_week_id
    AND guild_id = v_guild_id
    AND bnet_character_id = p_bnet_character_id;

  IF v_existing_count >= v_week.max_reserves THEN
    RAISE EXCEPTION '% already has %/% soft reserve(s) locked in for this week.', v_char.display_name, v_existing_count, v_week.max_reserves;
  END IF;

  IF NOT v_week.allow_double_reserve AND v_same_item_count > 0 THEN
    RAISE EXCEPTION 'Double reserving the same item is disabled for this week.';
  END IF;

  INSERT INTO public.soft_reserves (
    week_id, guild_id, user_id, bnet_character_id, character_name, character_slug,
    class_id, raid_id, boss_name, item_id, item_name, slot, note
  )
  VALUES (
    p_week_id, v_guild_id, v_uid, v_char.bnet_character_id, v_char.display_name, v_char.character_slug,
    public._wow_class_slug(v_char.playable_class_id), p_raid_id, p_boss_name, p_item_id, p_item_name,
    COALESCE(p_slot, ''), NULLIF(trim(COALESCE(p_note, '')), '')
  )
  RETURNING id INTO v_new_id;

  RETURN v_new_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_my_soft_reserve(
  p_guild_id TEXT,
  p_reserve_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_uid UUID := auth.uid();
  v_sr RECORD;
  v_week RECORD;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in with Battle.net first.';
  END IF;

  SELECT * INTO v_sr
  FROM public.soft_reserves
  WHERE id = p_reserve_id AND guild_id = v_guild_id;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT locked, lock_at INTO v_week
  FROM public.sr_weeks
  WHERE id = v_sr.week_id;

  IF COALESCE(v_week.locked, TRUE) OR (v_week.lock_at IS NOT NULL AND NOW() >= v_week.lock_at) THEN
    RAISE EXCEPTION 'Soft reserves for this week are locked.';
  END IF;

  IF v_sr.user_id IS DISTINCT FROM v_uid AND NOT EXISTS (
    SELECT 1 FROM public.user_bnet_characters uc
    WHERE uc.user_id = v_uid AND uc.bnet_character_id = v_sr.bnet_character_id
  ) THEN
    RAISE EXCEPTION 'You can only remove soft reserves for your own verified Battle.net characters.';
  END IF;

  DELETE FROM public.soft_reserves WHERE id = p_reserve_id;
END;
$$;

-- 4. Update Week RPCs to accept lock_at & carry-over -------------------------

CREATE OR REPLACE FUNCTION public.set_sr_week_lock_at(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_week_id UUID,
  p_lock_at TIMESTAMPTZ
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  UPDATE public.sr_weeks
  SET lock_at = p_lock_at,
      locked = CASE WHEN p_lock_at IS NOT NULL AND p_lock_at > NOW() THEN FALSE ELSE locked END,
      updated_at = NOW()
  WHERE id = p_week_id AND guild_id = v_guild_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_guild_sr_automation(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_auto_create_enabled BOOLEAN DEFAULT NULL,
  p_carry_over_enabled BOOLEAN DEFAULT NULL,
  p_discord_role_id TEXT DEFAULT NULL,
  p_default_lock_day INTEGER DEFAULT NULL,
  p_default_lock_time TEXT DEFAULT NULL,
  p_default_timezone TEXT DEFAULT NULL,
  p_default_enabled_raids TEXT[] DEFAULT NULL,
  p_default_max_reserves INTEGER DEFAULT NULL,
  p_default_allow_double BOOLEAN DEFAULT NULL,
  p_default_hide_reserves BOOLEAN DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  UPDATE public.guilds
  SET sr_auto_create_enabled = COALESCE(p_auto_create_enabled, sr_auto_create_enabled),
      sr_carry_over_enabled = COALESCE(p_carry_over_enabled, sr_carry_over_enabled),
      sr_discord_role_id = CASE
        WHEN p_discord_role_id IS NULL THEN sr_discord_role_id
        ELSE NULLIF(trim(p_discord_role_id), '')
      END,
      sr_default_lock_day = CASE
        WHEN p_default_lock_day IS NULL THEN sr_default_lock_day
        ELSE GREATEST(0, LEAST(6, p_default_lock_day))
      END,
      sr_default_lock_time = COALESCE(NULLIF(trim(p_default_lock_time), ''), sr_default_lock_time),
      sr_default_timezone = COALESCE(NULLIF(trim(p_default_timezone), ''), sr_default_timezone),
      sr_default_enabled_raids = COALESCE(p_default_enabled_raids, sr_default_enabled_raids),
      sr_default_max_reserves = CASE
        WHEN p_default_max_reserves IS NULL THEN sr_default_max_reserves
        ELSE GREATEST(1, LEAST(3, p_default_max_reserves))
      END,
      sr_default_allow_double = COALESCE(p_default_allow_double, sr_default_allow_double),
      sr_default_hide_reserves = COALESCE(p_default_hide_reserves, sr_default_hide_reserves),
      updated_at = NOW()
  WHERE id = v_guild_id;
END;
$$;

-- Carry over eligible soft reserves from one week to another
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
  ) AS sr
  WHERE sr.rn <= v_to_week.max_reserves;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted;
END;
$$;

-- Manual officer copy/carry-over button if creating a week by hand
CREATE OR REPLACE FUNCTION public.carry_over_sr_from_previous_week(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_target_week_id UUID
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_target RECORD;
  v_prev_id UUID;
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  SELECT * INTO v_target
  FROM public.sr_weeks
  WHERE id = p_target_week_id AND guild_id = v_guild_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target week not found.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.soft_reserves WHERE week_id = p_target_week_id AND guild_id = v_guild_id) THEN
    RAISE EXCEPTION 'Target week already has soft reserves — carry-over only runs on an empty week.';
  END IF;

  SELECT id INTO v_prev_id
  FROM public.sr_weeks
  WHERE guild_id = v_guild_id
    AND id <> p_target_week_id
    AND week_start < v_target.week_start
  ORDER BY week_start DESC, created_at DESC
  LIMIT 1;

  IF v_prev_id IS NULL THEN
    RETURN 0;
  END IF;

  RETURN public._carry_over_soft_reserves(v_guild_id, v_prev_id, p_target_week_id);
END;
$$;

-- 5. Internal Discord SR Reminder Sender (uses stored guild webhook) ---------

CREATE OR REPLACE FUNCTION public._send_sr_discord_reminder(
  p_guild_id TEXT,
  p_week_id UUID,
  p_carried_count INTEGER DEFAULT 0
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
  v_lock_text TEXT := '';
  v_raids_text TEXT;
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

  v_route_slug := CASE WHEN p_guild_id = 'smilers' THEN 'smiler' ELSE p_guild_id END;
  v_link := 'https://raidplanner.blackl1st.com/g/' || v_route_slug || '?tab=sr&week=' || v_week.id::TEXT;

  IF v_guild.sr_discord_role_id IS NOT NULL AND length(trim(v_guild.sr_discord_role_id)) > 0 THEN
    IF trim(v_guild.sr_discord_role_id) ~ '^\d+$' THEN
      v_mention := '<@&' || trim(v_guild.sr_discord_role_id) || '> ';
    ELSE
      v_mention := trim(v_guild.sr_discord_role_id) || ' ';
    END IF;
  END IF;

  SELECT string_agg(
    CASE r
      WHEN 'hyjal-summit' THEN 'Hyjal Summit'
      WHEN 'barrow-deeps' THEN 'Barrow Deeps'
      WHEN 'onyxias-lair' THEN 'Onyxia''s Lair'
      ELSE r
    END,
    ', '
  )
  INTO v_raids_text
  FROM unnest(COALESCE(v_week.enabled_raids, ARRAY[]::TEXT[])) AS r;

  IF v_week.lock_at IS NOT NULL THEN
    v_lock_text := 'Locks <t:' || floor(extract(epoch from v_week.lock_at))::BIGINT::TEXT || ':F> (<t:' || floor(extract(epoch from v_week.lock_at))::BIGINT::TEXT || ':R>)';
  ELSE
    v_lock_text := 'Locks at raid time';
  END IF;

  v_desc := 'Weekly Soft-Reserves are open for **' || COALESCE(v_raids_text, 'this week') || '** (' || v_week.max_reserves || ' SR' ||
    CASE WHEN v_week.allow_double_reserve THEN ', double-res allowed' ELSE '' END || ').' || E'\n' ||
    CASE WHEN p_carried_count > 0
      THEN E'\n' || '✅ **' || p_carried_count || ' soft reserves** were carried over from last week — update yours before lock!'
      ELSE E'\n' || 'Make sure your picks are locked in before raid!'
    END ||
    E'\n\n**🔗 Direct Reserve Link:** ' || v_link ||
    E'\n**🔒 Lock Time:** ' || v_lock_text;

  v_payload := jsonb_build_object(
    'content', v_mention || 'Soft-Reserves for **' || v_week.label || '** are now open! ' || v_link,
    'embeds', jsonb_build_array(
      jsonb_build_object(
        'title', '📋 ' || COALESCE(v_guild.name, p_guild_id) || ' — ' || v_week.label,
        'description', v_desc,
        'url', v_link,
        'color', 9131818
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

CREATE OR REPLACE FUNCTION public.send_sr_discord_reminder(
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
  RETURN public._send_sr_discord_reminder(v_guild_id, p_week_id, 0);
END;
$$;

-- 6. Automatic Tuesday Week Creation + Carry-Over + Discord Ping -------------

CREATE OR REPLACE FUNCTION public.auto_create_tuesday_sr_weeks()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, net
AS $$
DECLARE
  v_guild RECORD;
  v_tuesday DATE;
  v_label TEXT;
  v_prev RECORD;
  v_new_week_id UUID;
  v_lock_at TIMESTAMPTZ;
  v_lock_date DATE;
  v_day_offset INTEGER;
  v_carried INTEGER := 0;
  v_created JSONB := '[]'::jsonb;
BEGIN
  -- Compute most recent Tuesday (date_trunc('week', ...) is Monday; +1 day = Tuesday)
  v_tuesday := (date_trunc('week', (NOW() AT TIME ZONE 'America/New_York')::date + 1)::date) + 1;
  -- If today is Monday in NY, date_trunc('week', Tue) jumps to next week — handle safely:
  IF extract(isodow from (NOW() AT TIME ZONE 'America/New_York')::date) = 1 THEN
    v_tuesday := ((NOW() AT TIME ZONE 'America/New_York')::date) - 6;
  ELSE
    v_tuesday := date_trunc('week', (NOW() AT TIME ZONE 'America/New_York')::date)::date + 1;
  END IF;

  v_label := 'Week of ' || to_char(v_tuesday, 'Mon DD, YYYY');

  FOR v_guild IN
    SELECT * FROM public.guilds WHERE sr_auto_create_enabled = TRUE
  LOOP
    -- Skip if this week already exists
    IF EXISTS (
      SELECT 1 FROM public.sr_weeks
      WHERE guild_id = v_guild.id AND week_start = v_tuesday
    ) THEN
      CONTINUE;
    END IF;

    -- Grab most recent previous week
    SELECT * INTO v_prev
    FROM public.sr_weeks
    WHERE guild_id = v_guild.id AND week_start < v_tuesday
    ORDER BY week_start DESC, created_at DESC
    LIMIT 1;

    -- Compute default lock_at timestamp in guild timezone relative to Tuesday
    -- sr_default_lock_day: 2=Tue (offset 0), 3=Wed (+1), ..., 0=Sun (+5), 1=Mon (+6)
    v_day_offset := (COALESCE(v_guild.sr_default_lock_day, 2) - 2 + 7) % 7;
    v_lock_date := v_tuesday + v_day_offset;
    v_lock_at := (v_lock_date::text || ' ' || COALESCE(NULLIF(trim(v_guild.sr_default_lock_time), ''), '20:00') || ':00')::timestamp
      AT TIME ZONE COALESCE(NULLIF(trim(v_guild.sr_default_timezone), ''), 'America/New_York');

    INSERT INTO public.sr_weeks (
      guild_id, label, week_start, max_reserves, allow_double_reserve,
      enabled_raids, hard_reserved_item_ids, hard_reserve_meta,
      hide_reserves_from_raiders, locked, lock_at,
      carried_over_from_week_id, created_by
    )
    VALUES (
      v_guild.id,
      v_label,
      v_tuesday,
      COALESCE(v_guild.sr_default_max_reserves, 2),
      COALESCE(v_guild.sr_default_allow_double, TRUE),
      COALESCE(v_guild.sr_default_enabled_raids, ARRAY['hyjal-summit', 'onyxias-lair']::TEXT[]),
      COALESCE(v_prev.hard_reserved_item_ids, ARRAY[]::BIGINT[]),
      COALESCE(v_prev.hard_reserve_meta, '{}'::jsonb),
      COALESCE(v_guild.sr_default_hide_reserves, TRUE),
      FALSE,
      v_lock_at,
      v_prev.id,
      'Auto-Reset'
    )
    RETURNING id INTO v_new_week_id;

    v_carried := 0;
    IF v_guild.sr_carry_over_enabled AND v_prev.id IS NOT NULL THEN
      v_carried := public._carry_over_soft_reserves(v_guild.id, v_prev.id, v_new_week_id);
    END IF;

    PERFORM public._send_sr_discord_reminder(v_guild.id, v_new_week_id, v_carried);

    v_created := v_created || jsonb_build_array(
      jsonb_build_object(
        'guild_id', v_guild.id,
        'week_id', v_new_week_id,
        'label', v_label,
        'carried_over', v_carried
      )
    );
  END LOOP;

  RETURN jsonb_build_object('created', v_created);
END;
$$;

-- Flip locked = TRUE for any weeks whose lock_at has passed
CREATE OR REPLACE FUNCTION public.auto_lock_due_sr_weeks()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER := 0;
BEGIN
  UPDATE public.sr_weeks
  SET locked = TRUE, updated_at = NOW()
  WHERE locked = FALSE
    AND lock_at IS NOT NULL
    AND NOW() >= lock_at;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

-- Grants
REVOKE ALL ON FUNCTION public.set_sr_week_lock_at(TEXT, TEXT, UUID, TIMESTAMPTZ) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_sr_week_lock_at(TEXT, TEXT, UUID, TIMESTAMPTZ) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.update_guild_sr_automation(TEXT, TEXT, BOOLEAN, BOOLEAN, TEXT, INTEGER, TEXT, TEXT, TEXT[], INTEGER, BOOLEAN, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_guild_sr_automation(TEXT, TEXT, BOOLEAN, BOOLEAN, TEXT, INTEGER, TEXT, TEXT, TEXT[], INTEGER, BOOLEAN, BOOLEAN) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.carry_over_sr_from_previous_week(TEXT, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.carry_over_sr_from_previous_week(TEXT, TEXT, UUID) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.send_sr_discord_reminder(TEXT, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.send_sr_discord_reminder(TEXT, TEXT, UUID) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public._carry_over_soft_reserves(TEXT, UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._carry_over_soft_reserves(TEXT, UUID, UUID) TO service_role;

REVOKE ALL ON FUNCTION public._send_sr_discord_reminder(TEXT, UUID, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._send_sr_discord_reminder(TEXT, UUID, INTEGER) TO service_role;

REVOKE ALL ON FUNCTION public.auto_create_tuesday_sr_weeks() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auto_create_tuesday_sr_weeks() TO service_role;

REVOKE ALL ON FUNCTION public.auto_lock_due_sr_weeks() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auto_lock_due_sr_weeks() TO service_role;

-- Optional pg_cron jobs (safe no-op if pg_cron isn't enabled)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('raidplanner-tuesday-sr-create')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'raidplanner-tuesday-sr-create');

    PERFORM cron.unschedule('raidplanner-sr-autolock')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'raidplanner-sr-autolock');

    -- Tuesday 15:00 UTC (10:00 AM EST / 11:00 AM EDT) — create new week, carry over SRs, ping Discord
    PERFORM cron.schedule(
      'raidplanner-tuesday-sr-create',
      '0 15 * * 2',
      $cron$SELECT public.auto_create_tuesday_sr_weeks();$cron$
    );

    -- Every 15 minutes — flip locked = TRUE on weeks past lock_at
    PERFORM cron.schedule(
      'raidplanner-sr-autolock',
      '*/15 * * * *',
      $cron$SELECT public.auto_lock_due_sr_weeks();$cron$
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

NOTIFY pgrst, 'reload schema';
