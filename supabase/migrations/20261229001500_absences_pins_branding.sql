-- Phase: Planned Absences (#4), Private Per-User Pinned Recipes (#6),
-- and Per-Guild Branding Accent / Raid Schedule / Recruitment (#10).

-- ============================================================================
-- 1. Planned Absences / Vacation Calendar (#4) + Dedicated Discord Webhook
-- ============================================================================
ALTER TABLE public.guild_secrets
  ADD COLUMN IF NOT EXISTS absence_discord_webhook_url TEXT;

CREATE OR REPLACE FUNCTION public.has_absence_discord_webhook(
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
  v_url TEXT;
BEGIN
  SELECT absence_discord_webhook_url INTO v_url
  FROM public.guild_secrets
  WHERE guild_id = v_guild_id
  LIMIT 1;
  RETURN COALESCE(length(trim(v_url)) > 0, FALSE);
END;
$$;

CREATE OR REPLACE FUNCTION public.set_absence_discord_webhook(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_webhook_url TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_clean TEXT := NULLIF(trim(COALESCE(p_webhook_url, '')), '');
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, COALESCE(p_passcode, ''));

  IF v_clean IS NOT NULL AND v_clean !~ '^https://(discord|discordapp)\.com/api/webhooks/' THEN
    RAISE EXCEPTION 'Please enter a valid Discord webhook URL.';
  END IF;

  UPDATE public.guild_secrets
  SET absence_discord_webhook_url = v_clean,
      updated_at = NOW()
  WHERE guild_id = v_guild_id;

  PERFORM public._log_guild_audit(
    v_guild_id,
    'absence_webhook_updated',
    '',
    jsonb_build_object('configured', v_clean IS NOT NULL)
  );

  RETURN v_clean IS NOT NULL;
END;
$$;

CREATE TABLE IF NOT EXISTS public.raid_absences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id TEXT NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  user_id UUID,
  bnet_character_id BIGINT,
  character_name TEXT NOT NULL,
  character_slug TEXT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  reason TEXT,
  created_by_name TEXT,
  added_by_officer BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT raid_absences_date_range CHECK (end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_raid_absences_guild_dates
  ON public.raid_absences (guild_id, end_date DESC, start_date ASC);

ALTER TABLE public.raid_absences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "raid_absences_public_read" ON public.raid_absences;
CREATE POLICY "raid_absences_public_read"
  ON public.raid_absences
  FOR SELECT
  USING (true);

GRANT SELECT ON TABLE public.raid_absences TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.raid_absences TO service_role;

CREATE OR REPLACE FUNCTION public._post_absence_discord(
  p_guild_id TEXT,
  p_character_name TEXT,
  p_start_date DATE,
  p_end_date DATE,
  p_reason TEXT,
  p_added_by TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, net
AS $$
DECLARE
  v_webhook TEXT;
  v_guild_name TEXT;
  v_date_label TEXT;
BEGIN
  SELECT gs.absence_discord_webhook_url, g.name
  INTO v_webhook, v_guild_name
  FROM public.guilds g
  LEFT JOIN public.guild_secrets gs ON gs.guild_id = g.id
  WHERE g.id = p_guild_id;

  IF v_webhook IS NULL OR v_webhook !~ '^https://(discord|discordapp)\.com/api/webhooks/' THEN
    RETURN;
  END IF;

  IF p_start_date = p_end_date THEN
    v_date_label := to_char(p_start_date, 'Mon DD, YYYY');
  ELSE
    v_date_label := to_char(p_start_date, 'Mon DD') || ' – ' || to_char(p_end_date, 'Mon DD, YYYY');
  END IF;

  PERFORM net.http_post(
    url := v_webhook,
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := jsonb_build_object(
      'allowed_mentions', jsonb_build_object('parse', '[]'::jsonb),
      'embeds', jsonb_build_array(
        jsonb_build_object(
          'title', '📅 Planned Absence: ' || p_character_name,
          'description',
            '**Dates:** ' || v_date_label ||
            CASE WHEN NULLIF(trim(COALESCE(p_reason, '')), '') IS NOT NULL
              THEN E'\n**Note:** ' || trim(p_reason)
              ELSE ''
            END ||
            CASE WHEN NULLIF(trim(COALESCE(p_added_by, '')), '') IS NOT NULL
              THEN E'\n**Added by:** ' || trim(p_added_by)
              ELSE ''
            END,
          'url', 'https://raidplanner.blackl1st.com/g/' || (CASE WHEN p_guild_id = 'smilers' THEN 'smiler' ELSE p_guild_id END) || '?tab=attendance',
          'color', 15844367,
          'footer', jsonb_build_object('text', COALESCE(v_guild_name, p_guild_id) || ' · Absences')
        )
      )
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_raid_absence(
  p_guild_id TEXT,
  p_start_date DATE,
  p_end_date DATE,
  p_reason TEXT DEFAULT NULL,
  p_bnet_character_id BIGINT DEFAULT NULL,
  p_character_name TEXT DEFAULT NULL,
  p_notify_discord BOOLEAN DEFAULT FALSE
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, net
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_uid UUID := auth.uid();
  v_char_id BIGINT := p_bnet_character_id;
  v_char_name TEXT;
  v_char_slug TEXT;
  v_reason TEXT := NULLIF(left(trim(COALESCE(p_reason, '')), 240), '');
  v_new_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in with Battle.net to log an absence.';
  END IF;
  IF p_start_date IS NULL OR p_end_date IS NULL OR p_end_date < p_start_date THEN
    RAISE EXCEPTION 'Please choose a valid start and end date.';
  END IF;

  IF p_bnet_character_id IS NOT NULL THEN
    SELECT gr.bnet_character_id, gr.display_name, gr.character_slug
    INTO v_char_id, v_char_name, v_char_slug
    FROM public.user_bnet_characters uc
    JOIN public.bnet_guild_roster gr
      ON gr.guild_id = v_guild_id
     AND gr.bnet_character_id = uc.bnet_character_id
     AND gr.in_guild = TRUE
    WHERE uc.user_id = v_uid
      AND uc.bnet_character_id = p_bnet_character_id
    LIMIT 1;
  END IF;

  IF v_char_name IS NULL THEN
    SELECT gr.bnet_character_id, gr.display_name, gr.character_slug
    INTO v_char_id, v_char_name, v_char_slug
    FROM public.user_bnet_characters uc
    JOIN public.bnet_guild_roster gr
      ON gr.guild_id = v_guild_id
     AND gr.bnet_character_id = uc.bnet_character_id
     AND gr.in_guild = TRUE
    WHERE uc.user_id = v_uid
    ORDER BY gr.guild_rank ASC, gr.level DESC, gr.display_name ASC
    LIMIT 1;
  END IF;

  v_char_name := COALESCE(
    NULLIF(trim(COALESCE(v_char_name, '')), ''),
    NULLIF(trim(COALESCE(p_character_name, '')), ''),
    'Guild Member'
  );
  v_char_slug := COALESCE(
    NULLIF(trim(COALESCE(v_char_slug, '')), ''),
    regexp_replace(lower(v_char_name), '[^a-z0-9]+', '', 'g')
  );

  INSERT INTO public.raid_absences (
    guild_id, user_id, bnet_character_id, character_name, character_slug,
    start_date, end_date, reason, created_by_name, added_by_officer
  )
  VALUES (
    v_guild_id, v_uid, v_char_id, v_char_name, v_char_slug,
    p_start_date, p_end_date, v_reason, v_char_name, FALSE
  )
  RETURNING id INTO v_new_id;

  IF COALESCE(p_notify_discord, FALSE) THEN
    PERFORM public._post_absence_discord(
      v_guild_id, v_char_name, p_start_date, p_end_date, v_reason, NULL
    );
  END IF;

  RETURN v_new_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.officer_submit_raid_absence(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_bnet_character_id BIGINT DEFAULT NULL,
  p_character_name TEXT DEFAULT NULL,
  p_start_date DATE DEFAULT NULL,
  p_end_date DATE DEFAULT NULL,
  p_reason TEXT DEFAULT NULL,
  p_officer_name TEXT DEFAULT NULL,
  p_notify_discord BOOLEAN DEFAULT FALSE
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, net
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_uid UUID := auth.uid();
  v_char_id BIGINT := p_bnet_character_id;
  v_char_name TEXT;
  v_char_slug TEXT;
  v_officer_label TEXT;
  v_reason TEXT := NULLIF(left(trim(COALESCE(p_reason, '')), 240), '');
  v_new_id UUID;
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, COALESCE(p_passcode, ''));

  IF p_start_date IS NULL OR p_end_date IS NULL OR p_end_date < p_start_date THEN
    RAISE EXCEPTION 'Please choose a valid start and end date.';
  END IF;

  IF p_bnet_character_id IS NOT NULL AND p_bnet_character_id > 0 THEN
    SELECT gr.bnet_character_id, gr.display_name, gr.character_slug
    INTO v_char_id, v_char_name, v_char_slug
    FROM public.bnet_guild_roster gr
    WHERE gr.guild_id = v_guild_id
      AND gr.bnet_character_id = p_bnet_character_id
      AND gr.in_guild = TRUE
    LIMIT 1;
  END IF;

  v_char_name := COALESCE(
    NULLIF(trim(COALESCE(v_char_name, '')), ''),
    NULLIF(trim(COALESCE(p_character_name, '')), '')
  );
  IF v_char_name IS NULL THEN
    RAISE EXCEPTION 'Please select a character.';
  END IF;

  v_char_slug := COALESCE(
    NULLIF(trim(COALESCE(v_char_slug, '')), ''),
    regexp_replace(lower(v_char_name), '[^a-z0-9]+', '', 'g')
  );

  IF v_uid IS NOT NULL THEN
    SELECT gr.display_name INTO v_officer_label
    FROM public.user_bnet_characters uc
    JOIN public.bnet_guild_roster gr
      ON gr.guild_id = v_guild_id
     AND gr.bnet_character_id = uc.bnet_character_id
     AND gr.in_guild = TRUE
    WHERE uc.user_id = v_uid
    ORDER BY gr.guild_rank ASC, gr.level DESC, gr.display_name ASC
    LIMIT 1;
  END IF;

  v_officer_label := COALESCE(
    NULLIF(trim(COALESCE(v_officer_label, '')), ''),
    NULLIF(trim(COALESCE(p_officer_name, '')), ''),
    'Officer'
  );

  INSERT INTO public.raid_absences (
    guild_id, user_id, bnet_character_id, character_name, character_slug,
    start_date, end_date, reason, created_by_name, added_by_officer
  )
  VALUES (
    v_guild_id, NULL, NULLIF(v_char_id, 0), v_char_name, v_char_slug,
    p_start_date, p_end_date, v_reason, v_officer_label, TRUE
  )
  RETURNING id INTO v_new_id;

  PERFORM public._log_guild_audit(
    v_guild_id,
    'absence_added',
    v_char_name,
    jsonb_build_object('start', p_start_date, 'end', p_end_date, 'reason', v_reason),
    v_officer_label
  );

  IF COALESCE(p_notify_discord, FALSE) THEN
    PERFORM public._post_absence_discord(
      v_guild_id, v_char_name, p_start_date, p_end_date, v_reason, v_officer_label
    );
  END IF;

  RETURN v_new_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_raid_absence(
  p_guild_id TEXT,
  p_passcode TEXT DEFAULT '',
  p_absence_id UUID DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_uid UUID := auth.uid();
  v_row RECORD;
  v_is_officer BOOLEAN := FALSE;
BEGIN
  SELECT * INTO v_row
  FROM public.raid_absences
  WHERE id = p_absence_id AND guild_id = v_guild_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Absence entry not found.';
  END IF;

  BEGIN
    PERFORM public._assert_officer_passcode(v_guild_id, COALESCE(p_passcode, ''));
    v_is_officer := TRUE;
  EXCEPTION WHEN OTHERS THEN
    v_is_officer := FALSE;
  END;

  IF NOT v_is_officer THEN
    IF v_uid IS NULL OR v_row.user_id IS DISTINCT FROM v_uid THEN
      RAISE EXCEPTION 'Only the player who posted this absence or an officer can remove it.';
    END IF;
  END IF;

  DELETE FROM public.raid_absences WHERE id = p_absence_id AND guild_id = v_guild_id;

  IF v_is_officer THEN
    PERFORM public._log_guild_audit(
      v_guild_id,
      'absence_deleted',
      v_row.character_name,
      jsonb_build_object('start', v_row.start_date, 'end', v_row.end_date)
    );
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.has_absence_discord_webhook(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_absence_discord_webhook(TEXT) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.set_absence_discord_webhook(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_absence_discord_webhook(TEXT, TEXT, TEXT) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public._post_absence_discord(TEXT, TEXT, DATE, DATE, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.submit_raid_absence(TEXT, DATE, DATE, TEXT, BIGINT, TEXT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_raid_absence(TEXT, DATE, DATE, TEXT, BIGINT, TEXT, BOOLEAN) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.officer_submit_raid_absence(TEXT, TEXT, BIGINT, TEXT, DATE, DATE, TEXT, TEXT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.officer_submit_raid_absence(TEXT, TEXT, BIGINT, TEXT, DATE, DATE, TEXT, TEXT, BOOLEAN) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.delete_raid_absence(TEXT, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_raid_absence(TEXT, TEXT, UUID) TO anon, authenticated, service_role;

-- ============================================================================
-- 2. Private Per-User Pinned Recipes (#6)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_pinned_recipes (
  user_id UUID NOT NULL,
  guild_id TEXT NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  recipe_key TEXT NOT NULL,
  recipe_name TEXT NOT NULL,
  profession_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, guild_id, recipe_key)
);

CREATE INDEX IF NOT EXISTS idx_user_pinned_recipes_user_guild
  ON public.user_pinned_recipes (user_id, guild_id);

ALTER TABLE public.user_pinned_recipes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_pinned_recipes_select_own" ON public.user_pinned_recipes;
CREATE POLICY "user_pinned_recipes_select_own"
  ON public.user_pinned_recipes
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_pinned_recipes_insert_own" ON public.user_pinned_recipes;
CREATE POLICY "user_pinned_recipes_insert_own"
  ON public.user_pinned_recipes
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_pinned_recipes_delete_own" ON public.user_pinned_recipes;
CREATE POLICY "user_pinned_recipes_delete_own"
  ON public.user_pinned_recipes
  FOR DELETE
  USING (auth.uid() = user_id);

GRANT SELECT, INSERT, DELETE ON TABLE public.user_pinned_recipes TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_pinned_recipes TO service_role;

-- ============================================================================
-- 3. Per-Guild Accent Color, Raid Schedule & Recruitment Badge (#10)
-- ============================================================================
ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS accent_color TEXT NOT NULL DEFAULT '#5865f2',
  ADD COLUMN IF NOT EXISTS raid_schedule TEXT,
  ADD COLUMN IF NOT EXISTS recruitment_status TEXT,
  ADD COLUMN IF NOT EXISTS recruitment_note TEXT;

CREATE OR REPLACE FUNCTION public.update_guild_branding(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_accent_color TEXT DEFAULT '#5865f2',
  p_raid_schedule TEXT DEFAULT NULL,
  p_recruitment_status TEXT DEFAULT NULL,
  p_recruitment_note TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_color TEXT := COALESCE(NULLIF(trim(COALESCE(p_accent_color, '')), ''), '#5865f2');
  v_schedule TEXT := NULLIF(left(trim(COALESCE(p_raid_schedule, '')), 120), '');
  v_status TEXT := NULLIF(lower(trim(COALESCE(p_recruitment_status, ''))), '');
  v_note TEXT := NULLIF(left(trim(COALESCE(p_recruitment_note, '')), 160), '');
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, COALESCE(p_passcode, ''));

  IF v_color !~ '^#[0-9a-fA-F]{6}$' THEN
    RAISE EXCEPTION 'Please pick a valid hex accent color (e.g. #5865f2).';
  END IF;

  IF v_status IS NOT NULL AND v_status NOT IN ('open', 'selective', 'closed') THEN
    RAISE EXCEPTION 'Recruitment status must be open, selective, or closed.';
  END IF;

  UPDATE public.guilds
  SET accent_color = lower(v_color),
      raid_schedule = v_schedule,
      recruitment_status = v_status,
      recruitment_note = v_note,
      updated_at = NOW()
  WHERE id = v_guild_id;

  PERFORM public._log_guild_audit(
    v_guild_id,
    'guild_branding_updated',
    '',
    jsonb_build_object(
      'accentColor', lower(v_color),
      'raidSchedule', v_schedule,
      'recruitmentStatus', v_status
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_guild_branding(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_guild_branding(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated, service_role;
