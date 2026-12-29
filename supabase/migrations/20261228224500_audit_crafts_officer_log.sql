-- Phase: Raid Readiness & Gear Audit (#1), Guild Craft Requests + separate
-- craft Discord webhook (#5), and Officer-Only Guild Audit Log (#6).

-- ============================================================================
-- 1. Character Readiness / Gear Audit & In-Game Portraits
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.bnet_character_audits (
  guild_id TEXT NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  bnet_character_id BIGINT NOT NULL DEFAULT 0,
  character_slug TEXT NOT NULL,
  character_name TEXT NOT NULL,
  avatar_url TEXT,
  race_name TEXT NOT NULL DEFAULT '',
  average_item_level NUMERIC(5,1),
  last_login_at TIMESTAMPTZ,
  missing_enchants JSONB NOT NULL DEFAULT '[]'::jsonb,
  equipped_summary JSONB NOT NULL DEFAULT '[]'::jsonb,
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (guild_id, character_slug)
);

CREATE INDEX IF NOT EXISTS idx_bnet_char_audits_guild
  ON public.bnet_character_audits (guild_id, character_name);

ALTER TABLE public.bnet_character_audits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "bnet_character_audits_public_read"
  ON public.bnet_character_audits;
CREATE POLICY "bnet_character_audits_public_read"
  ON public.bnet_character_audits
  FOR SELECT
  USING (true);

GRANT SELECT ON TABLE public.bnet_character_audits TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.bnet_character_audits TO service_role;

-- ============================================================================
-- 2. Separate Craft Discord Webhook (in public.guild_secrets)
-- ============================================================================
ALTER TABLE public.guild_secrets
  ADD COLUMN IF NOT EXISTS craft_discord_webhook_url TEXT;

CREATE OR REPLACE FUNCTION public.has_craft_discord_webhook(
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
  SELECT craft_discord_webhook_url INTO v_url
  FROM public.guild_secrets
  WHERE guild_id = v_guild_id
  LIMIT 1;
  RETURN COALESCE(length(trim(v_url)) > 0, FALSE);
END;
$$;

-- ============================================================================
-- 3. Officer-Only Guild Audit Log
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.guild_audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id TEXT NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  actor_name TEXT NOT NULL DEFAULT 'Officer',
  actor_user_id UUID,
  action TEXT NOT NULL,
  target_name TEXT NOT NULL DEFAULT '',
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_guild_audit_log_guild_created
  ON public.guild_audit_log (guild_id, created_at DESC);

ALTER TABLE public.guild_audit_log ENABLE ROW LEVEL SECURITY;

-- Strict internal/officer-only access via get_guild_audit_log RPC
GRANT SELECT, INSERT, DELETE ON TABLE public.guild_audit_log TO service_role;

CREATE OR REPLACE FUNCTION public._log_guild_audit(
  p_guild_id TEXT,
  p_action TEXT,
  p_target_name TEXT DEFAULT '',
  p_details JSONB DEFAULT '{}'::jsonb,
  p_actor_name TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_uid UUID := auth.uid();
  v_actor TEXT;
BEGIN
  IF v_uid IS NOT NULL THEN
    SELECT gr.display_name INTO v_actor
    FROM public.user_bnet_characters uc
    JOIN public.bnet_guild_roster gr
      ON gr.guild_id = v_guild_id
     AND gr.bnet_character_id = uc.bnet_character_id
     AND gr.in_guild = TRUE
    WHERE uc.user_id = v_uid
    ORDER BY gr.guild_rank ASC, gr.level DESC, gr.display_name ASC
    LIMIT 1;
  END IF;

  v_actor := COALESCE(
    NULLIF(trim(COALESCE(v_actor, '')), ''),
    NULLIF(trim(COALESCE(p_actor_name, '')), ''),
    'Officer'
  );

  INSERT INTO public.guild_audit_log (
    guild_id, actor_name, actor_user_id, action, target_name, details
  )
  VALUES (
    v_guild_id, v_actor, v_uid, p_action, COALESCE(p_target_name, ''), COALESCE(p_details, '{}'::jsonb)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_guild_audit_log(
  p_guild_id TEXT DEFAULT 'smilers',
  p_passcode TEXT DEFAULT '',
  p_limit INTEGER DEFAULT 100
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_limit INTEGER := GREATEST(1, LEAST(250, COALESCE(p_limit, 100)));
  v_rows JSONB;
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, COALESCE(p_passcode, ''));

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', a.id,
        'actorName', a.actor_name,
        'action', a.action,
        'targetName', a.target_name,
        'details', a.details,
        'createdAt', a.created_at
      )
      ORDER BY a.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_rows
  FROM (
    SELECT *
    FROM public.guild_audit_log
    WHERE guild_id = v_guild_id
    ORDER BY created_at DESC
    LIMIT v_limit
  ) a;

  RETURN v_rows;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_craft_discord_webhook(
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
  SET craft_discord_webhook_url = v_clean,
      updated_at = NOW()
  WHERE guild_id = v_guild_id;

  PERFORM public._log_guild_audit(
    v_guild_id,
    'craft_webhook_updated',
    '',
    jsonb_build_object('configured', v_clean IS NOT NULL)
  );

  RETURN v_clean IS NOT NULL;
END;
$$;

-- ============================================================================
-- 4. Guild Craft Requests Queue
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.craft_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id TEXT NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  recipe_id INTEGER,
  recipe_name TEXT NOT NULL,
  profession_name TEXT NOT NULL,
  requester_user_id UUID,
  requester_bnet_char_id BIGINT,
  requester_name TEXT NOT NULL,
  mats_ready BOOLEAN NOT NULL DEFAULT FALSE,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'claimed', 'completed', 'cancelled')),
  claimed_by_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_craft_requests_guild_status
  ON public.craft_requests (guild_id, status, created_at DESC);

ALTER TABLE public.craft_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "craft_requests_public_read"
  ON public.craft_requests;
CREATE POLICY "craft_requests_public_read"
  ON public.craft_requests
  FOR SELECT
  USING (true);

GRANT SELECT ON TABLE public.craft_requests TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.craft_requests TO service_role;

CREATE OR REPLACE FUNCTION public.submit_craft_request(
  p_guild_id TEXT,
  p_recipe_name TEXT,
  p_profession_name TEXT,
  p_recipe_id INTEGER DEFAULT NULL,
  p_mats_ready BOOLEAN DEFAULT FALSE,
  p_note TEXT DEFAULT NULL,
  p_requester_bnet_char_id BIGINT DEFAULT NULL,
  p_requester_name TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, net
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_uid UUID := auth.uid();
  v_recipe TEXT := trim(COALESCE(p_recipe_name, ''));
  v_prof TEXT := trim(COALESCE(p_profession_name, ''));
  v_note TEXT := NULLIF(trim(COALESCE(p_note, '')), '');
  v_req_name TEXT;
  v_req_char_id BIGINT := p_requester_bnet_char_id;
  v_new_id UUID;
  v_webhook TEXT;
  v_guild_name TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in with Battle.net to submit a craft request.';
  END IF;
  IF v_recipe = '' OR v_prof = '' THEN
    RAISE EXCEPTION 'Recipe name and profession are required.';
  END IF;

  -- Verify character name from Battle.net linkage when possible
  IF p_requester_bnet_char_id IS NOT NULL THEN
    SELECT gr.display_name, gr.bnet_character_id
    INTO v_req_name, v_req_char_id
    FROM public.user_bnet_characters uc
    JOIN public.bnet_guild_roster gr
      ON gr.guild_id = v_guild_id
     AND gr.bnet_character_id = uc.bnet_character_id
     AND gr.in_guild = TRUE
    WHERE uc.user_id = v_uid
      AND uc.bnet_character_id = p_requester_bnet_char_id
    LIMIT 1;
  END IF;

  IF v_req_name IS NULL THEN
    SELECT gr.display_name, gr.bnet_character_id
    INTO v_req_name, v_req_char_id
    FROM public.user_bnet_characters uc
    JOIN public.bnet_guild_roster gr
      ON gr.guild_id = v_guild_id
     AND gr.bnet_character_id = uc.bnet_character_id
     AND gr.in_guild = TRUE
    WHERE uc.user_id = v_uid
    ORDER BY gr.guild_rank ASC, gr.level DESC, gr.display_name ASC
    LIMIT 1;
  END IF;

  v_req_name := COALESCE(
    NULLIF(trim(COALESCE(v_req_name, '')), ''),
    NULLIF(trim(COALESCE(p_requester_name, '')), ''),
    'Guild Member'
  );

  INSERT INTO public.craft_requests (
    guild_id, recipe_id, recipe_name, profession_name,
    requester_user_id, requester_bnet_char_id, requester_name,
    mats_ready, note, status
  )
  VALUES (
    v_guild_id, p_recipe_id, v_recipe, v_prof,
    v_uid, v_req_char_id, v_req_name,
    COALESCE(p_mats_ready, FALSE), v_note, 'open'
  )
  RETURNING id INTO v_new_id;

  -- Ping dedicated Craft Discord webhook if configured
  SELECT gs.craft_discord_webhook_url, g.name
  INTO v_webhook, v_guild_name
  FROM public.guilds g
  LEFT JOIN public.guild_secrets gs ON gs.guild_id = g.id
  WHERE g.id = v_guild_id;

  IF v_webhook IS NOT NULL AND v_webhook ~ '^https://(discord|discordapp)\.com/api/webhooks/' THEN
    PERFORM net.http_post(
      url := v_webhook,
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := jsonb_build_object(
        'embeds', jsonb_build_array(
          jsonb_build_object(
            'title', '🔨 Craft Request: ' || v_recipe,
            'description',
              '**Requested by:** ' || v_req_name || E'\n' ||
              '**Profession:** ' || v_prof || E'\n' ||
              '**Materials:** ' || CASE WHEN COALESCE(p_mats_ready, FALSE) THEN '✅ Ready' ELSE '⏳ Gathering / Needed' END ||
              CASE WHEN v_note IS NOT NULL THEN E'\n**Note:** ' || v_note ELSE '' END,
            'url', 'https://raidplanner.blackl1st.com/g/' || (CASE WHEN v_guild_id = 'smilers' THEN 'smiler' ELSE v_guild_id END) || '?tab=recipes',
            'color', 16098851,
            'footer', jsonb_build_object('text', COALESCE(v_guild_name, v_guild_id) || ' · Craft Queue')
          )
        )
      )
    );
  END IF;

  RETURN v_new_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_craft_request_status(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_request_id UUID,
  p_status TEXT,
  p_actor_name TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_uid UUID := auth.uid();
  v_req RECORD;
  v_is_officer BOOLEAN := FALSE;
  v_actor TEXT;
  v_next_status TEXT := lower(trim(COALESCE(p_status, '')));
BEGIN
  IF v_next_status NOT IN ('open', 'claimed', 'completed', 'cancelled') THEN
    RAISE EXCEPTION 'Invalid craft request status.';
  END IF;

  SELECT * INTO v_req
  FROM public.craft_requests
  WHERE id = p_request_id AND guild_id = v_guild_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Craft request not found.';
  END IF;

  BEGIN
    PERFORM public._assert_officer_passcode(v_guild_id, COALESCE(p_passcode, ''));
    v_is_officer := TRUE;
  EXCEPTION WHEN OTHERS THEN
    v_is_officer := FALSE;
  END;

  -- Check permissions: officers can transition any status; requester can cancel their own;
  -- signed-in guild members can claim/complete requests.
  IF NOT v_is_officer THEN
    IF v_uid IS NULL THEN
      RAISE EXCEPTION 'Please sign in with Battle.net to update craft requests.';
    END IF;
    IF v_next_status = 'cancelled' AND v_req.requester_user_id <> v_uid THEN
      RAISE EXCEPTION 'Only the requester or an officer can cancel this request.';
    END IF;
  END IF;

  IF v_uid IS NOT NULL THEN
    SELECT gr.display_name INTO v_actor
    FROM public.user_bnet_characters uc
    JOIN public.bnet_guild_roster gr
      ON gr.guild_id = v_guild_id
     AND gr.bnet_character_id = uc.bnet_character_id
     AND gr.in_guild = TRUE
    WHERE uc.user_id = v_uid
    ORDER BY gr.guild_rank ASC, gr.level DESC, gr.display_name ASC
    LIMIT 1;
  END IF;

  v_actor := COALESCE(
    NULLIF(trim(COALESCE(v_actor, '')), ''),
    NULLIF(trim(COALESCE(p_actor_name, '')), ''),
    'Guild Member'
  );

  UPDATE public.craft_requests
  SET status = v_next_status,
      claimed_by_name = CASE
        WHEN v_next_status = 'claimed' THEN v_actor
        WHEN v_next_status = 'open' THEN NULL
        WHEN v_next_status = 'completed' THEN COALESCE(claimed_by_name, v_actor)
        ELSE claimed_by_name
      END,
      updated_at = NOW()
  WHERE id = p_request_id AND guild_id = v_guild_id;
END;
$$;

-- ============================================================================
-- 5. Wire Automatic Audit Logging Into Key Officer RPCs
-- ============================================================================
CREATE OR REPLACE FUNCTION public.set_character_blp(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_bnet_character_id BIGINT,
  p_character_name TEXT,
  p_character_slug TEXT,
  p_bonus_roll INTEGER,
  p_reason TEXT DEFAULT 'Manual officer adjustment'
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_prev_roll INTEGER;
  v_new_roll INTEGER := GREATEST(0, COALESCE(p_bonus_roll, 0));
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  SELECT bonus_roll INTO v_prev_roll
  FROM public.blp_balances
  WHERE guild_id = v_guild_id AND bnet_character_id = p_bnet_character_id;

  INSERT INTO public.blp_balances (
    guild_id, bnet_character_id, character_name, character_slug,
    bonus_roll, last_reason, updated_at
  )
  VALUES (
    v_guild_id, p_bnet_character_id, p_character_name, p_character_slug,
    v_new_roll, NULLIF(trim(COALESCE(p_reason, '')), ''), NOW()
  )
  ON CONFLICT (guild_id, bnet_character_id) DO UPDATE SET
    character_name = EXCLUDED.character_name,
    character_slug = EXCLUDED.character_slug,
    bonus_roll = EXCLUDED.bonus_roll,
    last_reason = EXCLUDED.last_reason,
    updated_at = NOW();

  PERFORM public._log_guild_audit(
    v_guild_id,
    'blp_adjusted',
    p_character_name,
    jsonb_build_object(
      'from', COALESCE(v_prev_roll, 0),
      'to', v_new_roll,
      'reason', COALESCE(NULLIF(trim(COALESCE(p_reason, '')), ''), 'Manual adjustment')
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_loot_award(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_award_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_row RECORD;
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  SELECT dedupe_key, character_name, item_name, category
  INTO v_row
  FROM public.loot_awards
  WHERE id = p_award_id AND guild_id = v_guild_id;

  IF v_row.dedupe_key IS NOT NULL AND length(trim(v_row.dedupe_key)) > 0 THEN
    INSERT INTO public.loot_award_tombstones (guild_id, dedupe_key, deleted_at)
    VALUES (v_guild_id, trim(v_row.dedupe_key), NOW())
    ON CONFLICT (guild_id, dedupe_key) DO UPDATE SET deleted_at = NOW();
  END IF;

  DELETE FROM public.loot_awards WHERE id = p_award_id AND guild_id = v_guild_id;

  IF v_row.item_name IS NOT NULL THEN
    PERFORM public._log_guild_audit(
      v_guild_id,
      'loot_deleted',
      COALESCE(v_row.character_name, ''),
      jsonb_build_object('item', v_row.item_name, 'category', v_row.category)
    );
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.officer_delete_soft_reserve(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_reserve_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_row RECORD;
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  SELECT character_name, item_name INTO v_row
  FROM public.soft_reserves
  WHERE id = p_reserve_id AND guild_id = v_guild_id;

  DELETE FROM public.soft_reserves WHERE id = p_reserve_id AND guild_id = v_guild_id;

  IF v_row.item_name IS NOT NULL THEN
    PERFORM public._log_guild_audit(
      v_guild_id,
      'sr_deleted',
      COALESCE(v_row.character_name, ''),
      jsonb_build_object('item', v_row.item_name)
    );
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.officer_submit_soft_reserve(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_week_id UUID,
  p_bnet_character_id BIGINT,
  p_raid_id TEXT,
  p_boss_name TEXT,
  p_item_id BIGINT,
  p_item_name TEXT,
  p_slot TEXT DEFAULT '',
  p_note TEXT DEFAULT NULL,
  p_officer_name TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_uid UUID := auth.uid();
  v_week RECORD;
  v_char RECORD;
  v_owns_char BOOLEAN := FALSE;
  v_officer_label TEXT;
  v_existing_count INTEGER;
  v_same_item_count INTEGER;
  v_clean_note TEXT;
  v_final_note TEXT;
  v_new_id UUID;
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, COALESCE(p_passcode, ''));

  SELECT * INTO v_week
  FROM public.sr_weeks
  WHERE id = p_week_id AND guild_id = v_guild_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Raid week not found.';
  END IF;

  IF NOT (p_raid_id = ANY(v_week.enabled_raids)) THEN
    RAISE EXCEPTION 'That raid is not enabled for this week.';
  END IF;

  IF v_week.hard_reserved_item_ids IS NOT NULL AND p_item_id = ANY(v_week.hard_reserved_item_ids) THEN
    RAISE EXCEPTION 'This item is Hard Reserved and cannot be soft reserved.';
  END IF;

  SELECT gr.bnet_character_id, gr.display_name, gr.character_slug, gr.playable_class_id
  INTO v_char
  FROM public.bnet_guild_roster gr
  WHERE gr.guild_id = v_guild_id
    AND gr.bnet_character_id = p_bnet_character_id
    AND gr.in_guild = TRUE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'That character was not found in the active guild roster.';
  END IF;

  IF v_uid IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.user_bnet_characters uc
      WHERE uc.user_id = v_uid
        AND uc.bnet_character_id = p_bnet_character_id
    ) INTO v_owns_char;

    SELECT gr.display_name
    INTO v_officer_label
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

  v_clean_note := NULLIF(trim(COALESCE(p_note, '')), '');
  IF v_owns_char THEN
    v_final_note := v_clean_note;
  ELSIF v_clean_note IS NULL THEN
    v_final_note := 'Reserved by ' || v_officer_label;
  ELSE
    v_final_note := v_clean_note || ' · Reserved by ' || v_officer_label;
  END IF;

  INSERT INTO public.soft_reserves (
    week_id, guild_id, user_id, bnet_character_id, character_name, character_slug,
    class_id, raid_id, boss_name, item_id, item_name, slot, note
  )
  VALUES (
    p_week_id,
    v_guild_id,
    CASE WHEN v_owns_char THEN v_uid ELSE NULL END,
    v_char.bnet_character_id,
    v_char.display_name,
    v_char.character_slug,
    public._wow_class_slug(v_char.playable_class_id),
    p_raid_id,
    p_boss_name,
    p_item_id,
    p_item_name,
    COALESCE(p_slot, ''),
    v_final_note
  )
  RETURNING id INTO v_new_id;

  PERFORM public._log_guild_audit(
    v_guild_id,
    'sr_override',
    v_char.display_name,
    jsonb_build_object('item', p_item_name, 'boss', p_boss_name, 'week', v_week.label),
    v_officer_label
  );

  RETURN v_new_id;
END;
$$;

REVOKE ALL ON FUNCTION public._log_guild_audit(TEXT, TEXT, TEXT, JSONB, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_guild_audit_log(TEXT, TEXT, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_guild_audit_log(TEXT, TEXT, INTEGER) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.has_craft_discord_webhook(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_craft_discord_webhook(TEXT) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.set_craft_discord_webhook(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_craft_discord_webhook(TEXT, TEXT, TEXT) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.submit_craft_request(TEXT, TEXT, TEXT, INTEGER, BOOLEAN, TEXT, BIGINT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_craft_request(TEXT, TEXT, TEXT, INTEGER, BOOLEAN, TEXT, BIGINT, TEXT) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.update_craft_request_status(TEXT, TEXT, UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_craft_request_status(TEXT, TEXT, UUID, TEXT, TEXT) TO authenticated, service_role;
