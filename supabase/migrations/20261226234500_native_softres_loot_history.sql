-- ============================================================================
-- Native Battle.net Weekly Soft-Res, +10 Bonus Roll (BLP) & Loot History Schema
-- ============================================================================
-- Additive, zero-downtime migration:
--   - Does NOT touch existing Softres.it / external import columns or RPCs.
--   - Enforces Battle.net character ownership server-side for player SRs.
--   - Enforces "hide reserves from raiders" server-side inside RPC/RLS.
--   - Supports weekly raid toggles, 1 or 2 SR, double-reserve, hard-reserves,
--     +10 Bonus Roll finalize logic, and WoWAudit-style loot_awards history.
-- Safe to re-run (idempotent).

-- 1. Weekly Soft-Res Sessions ------------------------------------------------

CREATE TABLE IF NOT EXISTS public.sr_weeks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id TEXT NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  week_start DATE NOT NULL,
  max_reserves INTEGER NOT NULL DEFAULT 2 CHECK (max_reserves BETWEEN 1 AND 3),
  allow_double_reserve BOOLEAN NOT NULL DEFAULT TRUE,
  enabled_raids TEXT[] NOT NULL DEFAULT ARRAY['hyjal-summit', 'onyxias-lair']::TEXT[],
  hard_reserved_item_ids BIGINT[] NOT NULL DEFAULT ARRAY[]::BIGINT[],
  hard_reserve_meta JSONB NOT NULL DEFAULT '{}'::jsonb,
  hide_reserves_from_raiders BOOLEAN NOT NULL DEFAULT TRUE,
  locked BOOLEAN NOT NULL DEFAULT FALSE,
  blp_bonus_amount INTEGER NOT NULL DEFAULT 10 CHECK (blp_bonus_amount BETWEEN 0 AND 100),
  blp_finalized_at TIMESTAMPTZ,
  created_by TEXT NOT NULL DEFAULT 'Officer',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sr_weeks_guild_start
  ON public.sr_weeks(guild_id, week_start DESC, created_at DESC);

-- 2. Individual Soft-Reserve Rows (2 rows = double reserve) ------------------

CREATE TABLE IF NOT EXISTS public.soft_reserves (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  week_id UUID NOT NULL REFERENCES public.sr_weeks(id) ON DELETE CASCADE,
  guild_id TEXT NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  bnet_character_id BIGINT NOT NULL,
  character_name TEXT NOT NULL,
  character_slug TEXT NOT NULL,
  class_id TEXT NOT NULL,
  raid_id TEXT NOT NULL,
  boss_name TEXT NOT NULL,
  item_id BIGINT NOT NULL,
  item_name TEXT NOT NULL,
  slot TEXT NOT NULL DEFAULT '',
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_soft_reserves_week_char
  ON public.soft_reserves(week_id, bnet_character_id);

CREATE INDEX IF NOT EXISTS idx_soft_reserves_guild_week
  ON public.soft_reserves(guild_id, week_id, item_id);

-- 3. Persistent Bonus Roll (BLP) Balances ------------------------------------

CREATE TABLE IF NOT EXISTS public.blp_balances (
  guild_id TEXT NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  bnet_character_id BIGINT NOT NULL,
  character_name TEXT NOT NULL,
  character_slug TEXT NOT NULL,
  bonus_roll INTEGER NOT NULL DEFAULT 0 CHECK (bonus_roll >= 0),
  last_updated_week_id UUID REFERENCES public.sr_weeks(id) ON DELETE SET NULL,
  last_reason TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (guild_id, bnet_character_id)
);

CREATE INDEX IF NOT EXISTS idx_blp_balances_guild
  ON public.blp_balances(guild_id, bonus_roll DESC);

-- 4. Guild & Per-Character Loot History (WoWAudit-style) ---------------------

CREATE TABLE IF NOT EXISTS public.loot_awards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id TEXT NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  week_id UUID REFERENCES public.sr_weeks(id) ON DELETE SET NULL,
  bnet_character_id BIGINT,
  character_name TEXT NOT NULL,
  character_slug TEXT NOT NULL,
  class_id TEXT,
  raid_id TEXT NOT NULL DEFAULT '',
  instance_name TEXT NOT NULL DEFAULT '',
  boss_name TEXT NOT NULL DEFAULT '',
  item_id BIGINT,
  item_name TEXT NOT NULL,
  slot TEXT NOT NULL DEFAULT 'Other',
  category TEXT NOT NULL CHECK (category IN ('soft_reserve', 'mainspec', 'offspec')),
  awarded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  source TEXT NOT NULL DEFAULT 'manual',
  dedupe_key TEXT NOT NULL,
  UNIQUE (guild_id, dedupe_key)
);

CREATE INDEX IF NOT EXISTS idx_loot_awards_guild_date
  ON public.loot_awards(guild_id, awarded_at DESC);

CREATE INDEX IF NOT EXISTS idx_loot_awards_guild_char
  ON public.loot_awards(guild_id, character_slug, awarded_at DESC);

-- 5. Row-Level Security & Strict Grants --------------------------------------

ALTER TABLE public.sr_weeks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.soft_reserves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blp_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loot_awards ENABLE ROW LEVEL SECURITY;

-- Public guild reads for weeks, BLP balances, and loot history
GRANT SELECT ON public.sr_weeks, public.blp_balances, public.loot_awards TO anon, authenticated;

-- NEVER expose other players' soft_reserves rows via direct table SELECT.
-- Clients MUST read via get_sr_week_reserves(...) which enforces hide_reserves_from_raiders.
REVOKE ALL ON public.soft_reserves FROM anon, authenticated;
GRANT SELECT ON public.soft_reserves TO authenticated;

DROP POLICY IF EXISTS "Public read sr_weeks" ON public.sr_weeks;
CREATE POLICY "Public read sr_weeks" ON public.sr_weeks
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Public read blp_balances" ON public.blp_balances;
CREATE POLICY "Public read blp_balances" ON public.blp_balances
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Public read loot_awards" ON public.loot_awards;
CREATE POLICY "Public read loot_awards" ON public.loot_awards
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Users read own soft_reserves" ON public.soft_reserves;
CREATE POLICY "Users read own soft_reserves" ON public.soft_reserves
  FOR SELECT TO authenticated
  USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM public.user_bnet_characters uc
      WHERE uc.user_id = auth.uid()
        AND uc.bnet_character_id = public.soft_reserves.bnet_character_id
    )
  );

-- Explicit service_role grants for future desktop app / Edge Functions
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sr_weeks, public.soft_reserves, public.blp_balances, public.loot_awards TO service_role;

-- 6. Realtime Replication ----------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'sr_weeks'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.sr_weeks;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'blp_balances'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.blp_balances;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'loot_awards'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.loot_awards;
  END IF;
END $$;

-- 7. Helper: class_id from Blizzard playable_class_id ------------------------

CREATE OR REPLACE FUNCTION public._wow_class_slug(p_class_id INTEGER)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE p_class_id
    WHEN 1 THEN 'warrior'
    WHEN 2 THEN 'paladin'
    WHEN 3 THEN 'hunter'
    WHEN 4 THEN 'rogue'
    WHEN 5 THEN 'priest'
    WHEN 7 THEN 'shaman'
    WHEN 8 THEN 'mage'
    WHEN 9 THEN 'warlock'
    WHEN 11 THEN 'druid'
    ELSE 'warrior'
  END;
$$;

-- 8. Safe Reserve Reader (Enforces hide_reserves_from_raiders server-side) ---

CREATE OR REPLACE FUNCTION public.get_sr_week_reserves(
  p_guild_id TEXT,
  p_week_id UUID,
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
  v_week RECORD;
  v_is_officer BOOLEAN := FALSE;
  v_caller_uid UUID := auth.uid();
  v_rows JSONB;
  v_total_count INTEGER := 0;
BEGIN
  SELECT id, hide_reserves_from_raiders
  INTO v_week
  FROM public.sr_weeks
  WHERE id = p_week_id AND guild_id = v_guild_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'hidden', FALSE,
      'is_officer', FALSE,
      'total_count', 0,
      'reserves', '[]'::jsonb
    );
  END IF;

  -- Check if caller is an officer via Battle.net OR valid passcode (respecting auth_mode)
  BEGIN
    PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);
    v_is_officer := TRUE;
  EXCEPTION WHEN OTHERS THEN
    v_is_officer := FALSE;
  END;

  SELECT COUNT(*) INTO v_total_count
  FROM public.soft_reserves sr
  WHERE sr.week_id = p_week_id AND sr.guild_id = v_guild_id;

  IF v_is_officer OR NOT v_week.hide_reserves_from_raiders THEN
    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'id', sr.id,
          'week_id', sr.week_id,
          'bnet_character_id', sr.bnet_character_id,
          'character_name', sr.character_name,
          'character_slug', sr.character_slug,
          'class_id', sr.class_id,
          'raid_id', sr.raid_id,
          'boss_name', sr.boss_name,
          'item_id', sr.item_id,
          'item_name', sr.item_name,
          'slot', sr.slot,
          'note', sr.note,
          'bonus_roll', COALESCE(b.bonus_roll, 0),
          'created_at', sr.created_at
        )
        ORDER BY sr.character_name ASC, sr.created_at ASC
      ),
      '[]'::jsonb
    )
    INTO v_rows
    FROM public.soft_reserves sr
    LEFT JOIN public.blp_balances b
      ON b.guild_id = sr.guild_id AND b.bnet_character_id = sr.bnet_character_id
    WHERE sr.week_id = p_week_id AND sr.guild_id = v_guild_id;

    RETURN jsonb_build_object(
      'hidden', FALSE,
      'is_officer', v_is_officer,
      'total_count', v_total_count,
      'reserves', v_rows
    );
  END IF;

  -- Hidden mode for non-officers: return ONLY the caller's own verified characters' SRs
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', sr.id,
        'week_id', sr.week_id,
        'bnet_character_id', sr.bnet_character_id,
        'character_name', sr.character_name,
        'character_slug', sr.character_slug,
        'class_id', sr.class_id,
        'raid_id', sr.raid_id,
        'boss_name', sr.boss_name,
        'item_id', sr.item_id,
        'item_name', sr.item_name,
        'slot', sr.slot,
        'note', sr.note,
        'bonus_roll', COALESCE(b.bonus_roll, 0),
        'created_at', sr.created_at
      )
      ORDER BY sr.character_name ASC, sr.created_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_rows
  FROM public.soft_reserves sr
  LEFT JOIN public.blp_balances b
    ON b.guild_id = sr.guild_id AND b.bnet_character_id = sr.bnet_character_id
  WHERE sr.week_id = p_week_id
    AND sr.guild_id = v_guild_id
    AND v_caller_uid IS NOT NULL
    AND (
      sr.user_id = v_caller_uid
      OR EXISTS (
        SELECT 1 FROM public.user_bnet_characters uc
        WHERE uc.user_id = v_caller_uid
          AND uc.bnet_character_id = sr.bnet_character_id
      )
    );

  RETURN jsonb_build_object(
    'hidden', TRUE,
    'is_officer', FALSE,
    'total_count', v_total_count,
    'reserves', v_rows
  );
END;
$$;

-- 9. Player Self-Service Soft-Res RPCs (Battle.net Verified Only) ------------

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

  IF v_week.locked THEN
    RAISE EXCEPTION 'Soft reserves for "%" are locked.', v_week.label;
  END IF;

  IF NOT (p_raid_id = ANY(v_week.enabled_raids)) THEN
    RAISE EXCEPTION 'That raid is not enabled for this week.';
  END IF;

  IF v_week.hard_reserved_item_ids IS NOT NULL AND p_item_id = ANY(v_week.hard_reserved_item_ids) THEN
    RAISE EXCEPTION 'This item is Hard Reserved and cannot be soft reserved.';
  END IF;

  -- Verify the signed-in user OWNS this character AND the character is currently in this guild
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
  v_locked BOOLEAN;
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

  SELECT locked INTO v_locked
  FROM public.sr_weeks
  WHERE id = v_sr.week_id;

  IF COALESCE(v_locked, TRUE) THEN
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

-- 10. Officer Management RPCs (Hybrid BNet OR Passcode) ----------------------

CREATE OR REPLACE FUNCTION public.create_sr_week(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_officer_name TEXT,
  p_label TEXT,
  p_week_start DATE,
  p_max_reserves INTEGER DEFAULT 2,
  p_allow_double_reserve BOOLEAN DEFAULT TRUE,
  p_enabled_raids TEXT[] DEFAULT ARRAY['hyjal-summit', 'onyxias-lair']::TEXT[],
  p_hide_reserves_from_raiders BOOLEAN DEFAULT TRUE,
  p_blp_bonus_amount INTEGER DEFAULT 10
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_id UUID;
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  INSERT INTO public.sr_weeks (
    guild_id, label, week_start, max_reserves, allow_double_reserve,
    enabled_raids, hide_reserves_from_raiders, blp_bonus_amount, created_by
  )
  VALUES (
    v_guild_id,
    COALESCE(NULLIF(trim(p_label), ''), 'Week of ' || to_char(p_week_start, 'Mon DD, YYYY')),
    p_week_start,
    GREATEST(1, LEAST(3, COALESCE(p_max_reserves, 2))),
    COALESCE(p_allow_double_reserve, TRUE),
    COALESCE(p_enabled_raids, ARRAY['hyjal-summit', 'onyxias-lair']::TEXT[]),
    COALESCE(p_hide_reserves_from_raiders, TRUE),
    GREATEST(0, LEAST(100, COALESCE(p_blp_bonus_amount, 10))),
    COALESCE(NULLIF(trim(p_officer_name), ''), 'Officer')
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_sr_week(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_week_id UUID,
  p_label TEXT DEFAULT NULL,
  p_max_reserves INTEGER DEFAULT NULL,
  p_allow_double_reserve BOOLEAN DEFAULT NULL,
  p_enabled_raids TEXT[] DEFAULT NULL,
  p_hard_reserved_item_ids BIGINT[] DEFAULT NULL,
  p_hard_reserve_meta JSONB DEFAULT NULL,
  p_hide_reserves_from_raiders BOOLEAN DEFAULT NULL,
  p_locked BOOLEAN DEFAULT NULL,
  p_blp_bonus_amount INTEGER DEFAULT NULL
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
  SET label = COALESCE(NULLIF(trim(p_label), ''), label),
      max_reserves = CASE WHEN p_max_reserves IS NULL THEN max_reserves ELSE GREATEST(1, LEAST(3, p_max_reserves)) END,
      allow_double_reserve = COALESCE(p_allow_double_reserve, allow_double_reserve),
      enabled_raids = COALESCE(p_enabled_raids, enabled_raids),
      hard_reserved_item_ids = COALESCE(p_hard_reserved_item_ids, hard_reserved_item_ids),
      hard_reserve_meta = COALESCE(p_hard_reserve_meta, hard_reserve_meta),
      hide_reserves_from_raiders = COALESCE(p_hide_reserves_from_raiders, hide_reserves_from_raiders),
      locked = COALESCE(p_locked, locked),
      blp_bonus_amount = CASE WHEN p_blp_bonus_amount IS NULL THEN blp_bonus_amount ELSE GREATEST(0, LEAST(100, p_blp_bonus_amount)) END,
      updated_at = NOW()
  WHERE id = p_week_id AND guild_id = v_guild_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_sr_week(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_week_id UUID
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
  DELETE FROM public.sr_weeks WHERE id = p_week_id AND guild_id = v_guild_id;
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
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);
  DELETE FROM public.soft_reserves WHERE id = p_reserve_id AND guild_id = v_guild_id;
END;
$$;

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
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  INSERT INTO public.blp_balances (
    guild_id, bnet_character_id, character_name, character_slug,
    bonus_roll, last_reason, updated_at
  )
  VALUES (
    v_guild_id, p_bnet_character_id, p_character_name, p_character_slug,
    GREATEST(0, COALESCE(p_bonus_roll, 0)), NULLIF(trim(COALESCE(p_reason, '')), ''), NOW()
  )
  ON CONFLICT (guild_id, bnet_character_id) DO UPDATE SET
    character_name = EXCLUDED.character_name,
    character_slug = EXCLUDED.character_slug,
    bonus_roll = EXCLUDED.bonus_roll,
    last_reason = EXCLUDED.last_reason,
    updated_at = NOW();
END;
$$;

CREATE OR REPLACE FUNCTION public.record_loot_awards(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_awards JSONB
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_item JSONB;
  v_inserted INTEGER := 0;
  v_cat TEXT;
  v_char_slug TEXT;
  v_char_id BIGINT;
  v_dedupe TEXT;
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_awards, '[]'::jsonb))
  LOOP
    v_cat := lower(trim(COALESCE(v_item->>'category', 'mainspec')));
    IF v_cat NOT IN ('soft_reserve', 'mainspec', 'offspec') THEN
      v_cat := 'mainspec';
    END IF;

    v_char_slug := lower(regexp_replace(COALESCE(v_item->>'character_slug', v_item->>'character_name', ''), '\s+', '-', 'g'));
    v_char_id := NULL;
    IF (v_item->>'bnet_character_id') ~ '^\d+$' THEN
      v_char_id := (v_item->>'bnet_character_id')::BIGINT;
    ELSE
      SELECT gr.bnet_character_id INTO v_char_id
      FROM public.bnet_guild_roster gr
      WHERE gr.guild_id = v_guild_id
        AND (
          lower(gr.display_name) = lower(trim(COALESCE(v_item->>'character_name', '')))
          OR lower(gr.character_slug) = v_char_slug
        )
      LIMIT 1;
    END IF;

    v_dedupe := COALESCE(
      NULLIF(trim(COALESCE(v_item->>'dedupe_key', '')), ''),
      md5(
        v_guild_id || '|' ||
        v_char_slug || '|' ||
        COALESCE(v_item->>'item_id', '') || '|' ||
        lower(COALESCE(v_item->>'item_name', '')) || '|' ||
        COALESCE(v_item->>'awarded_at', '')
      )
    );

    INSERT INTO public.loot_awards (
      guild_id, week_id, bnet_character_id, character_name, character_slug,
      class_id, raid_id, instance_name, boss_name, item_id, item_name,
      slot, category, awarded_at, source, dedupe_key
    )
    VALUES (
      v_guild_id,
      NULLIF(v_item->>'week_id', '')::UUID,
      v_char_id,
      COALESCE(NULLIF(trim(COALESCE(v_item->>'character_name', '')), ''), 'Unknown'),
      v_char_slug,
      NULLIF(lower(trim(COALESCE(v_item->>'class_id', ''))), ''),
      COALESCE(v_item->>'raid_id', ''),
      COALESCE(v_item->>'instance_name', ''),
      COALESCE(v_item->>'boss_name', ''),
      CASE WHEN (v_item->>'item_id') ~ '^\d+$' THEN (v_item->>'item_id')::BIGINT ELSE NULL END,
      COALESCE(NULLIF(trim(COALESCE(v_item->>'item_name', '')), ''), 'Unknown Item'),
      COALESCE(NULLIF(trim(COALESCE(v_item->>'slot', '')), ''), 'Other'),
      v_cat,
      COALESCE(NULLIF(v_item->>'awarded_at', '')::TIMESTAMPTZ, NOW()),
      COALESCE(NULLIF(v_item->>'source', ''), 'manual'),
      v_dedupe
    )
    ON CONFLICT (guild_id, dedupe_key) DO NOTHING;

    IF FOUND THEN
      v_inserted := v_inserted + 1;
    END IF;
  END LOOP;

  RETURN v_inserted;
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
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);
  DELETE FROM public.loot_awards WHERE id = p_award_id AND guild_id = v_guild_id;
END;
$$;

-- Exact Smilers BLP rule:
--   - Won >= 1 'soft_reserve' item during this week -> bonus_roll resets to 0
--   - Won 0 total loot (SR/MS/OS) during this week -> bonus_roll += blp_bonus_amount (+10)
--   - Won MS/OS only (no SR win) -> bonus_roll unchanged
CREATE OR REPLACE FUNCTION public.finalize_sr_week_blp(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_week_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_week RECORD;
  v_char RECORD;
  v_sr_wins INTEGER;
  v_total_wins INTEGER;
  v_reset_count INTEGER := 0;
  v_boosted_count INTEGER := 0;
  v_unchanged_count INTEGER := 0;
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  SELECT * INTO v_week
  FROM public.sr_weeks
  WHERE id = p_week_id AND guild_id = v_guild_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Raid week not found.';
  END IF;

  IF v_week.blp_finalized_at IS NOT NULL THEN
    RAISE EXCEPTION 'Bonus rolls for "%" were already finalized on %.', v_week.label, v_week.blp_finalized_at;
  END IF;

  -- Every distinct character who reserved in this week OR won an SR item this week
  FOR v_char IN
    SELECT DISTINCT
      sr.bnet_character_id,
      sr.character_name,
      sr.character_slug
    FROM public.soft_reserves sr
    WHERE sr.week_id = p_week_id AND sr.guild_id = v_guild_id
    UNION
    SELECT DISTINCT
      la.bnet_character_id,
      la.character_name,
      la.character_slug
    FROM public.loot_awards la
    WHERE la.week_id = p_week_id
      AND la.guild_id = v_guild_id
      AND la.bnet_character_id IS NOT NULL
  LOOP
    SELECT
      COUNT(*) FILTER (WHERE la.category = 'soft_reserve'),
      COUNT(*)
    INTO v_sr_wins, v_total_wins
    FROM public.loot_awards la
    WHERE la.guild_id = v_guild_id
      AND la.week_id = p_week_id
      AND (
        la.bnet_character_id = v_char.bnet_character_id
        OR lower(la.character_slug) = lower(v_char.character_slug)
      );

    IF v_sr_wins > 0 THEN
      INSERT INTO public.blp_balances (
        guild_id, bnet_character_id, character_name, character_slug,
        bonus_roll, last_updated_week_id, last_reason, updated_at
      )
      VALUES (
        v_guild_id, v_char.bnet_character_id, v_char.character_name, v_char.character_slug,
        0, p_week_id, 'Won SR item in ' || v_week.label || ' — reset to 0', NOW()
      )
      ON CONFLICT (guild_id, bnet_character_id) DO UPDATE SET
        character_name = EXCLUDED.character_name,
        character_slug = EXCLUDED.character_slug,
        bonus_roll = 0,
        last_updated_week_id = p_week_id,
        last_reason = EXCLUDED.last_reason,
        updated_at = NOW();
      v_reset_count := v_reset_count + 1;
    ELSIF v_total_wins = 0 THEN
      INSERT INTO public.blp_balances (
        guild_id, bnet_character_id, character_name, character_slug,
        bonus_roll, last_updated_week_id, last_reason, updated_at
      )
      VALUES (
        v_guild_id, v_char.bnet_character_id, v_char.character_name, v_char.character_slug,
        v_week.blp_bonus_amount, p_week_id, 'No loot in ' || v_week.label || ' (+' || v_week.blp_bonus_amount || ')', NOW()
      )
      ON CONFLICT (guild_id, bnet_character_id) DO UPDATE SET
        character_name = EXCLUDED.character_name,
        character_slug = EXCLUDED.character_slug,
        bonus_roll = public.blp_balances.bonus_roll + v_week.blp_bonus_amount,
        last_updated_week_id = p_week_id,
        last_reason = EXCLUDED.last_reason,
        updated_at = NOW();
      v_boosted_count := v_boosted_count + 1;
    ELSE
      v_unchanged_count := v_unchanged_count + 1;
    END IF;
  END LOOP;

  UPDATE public.sr_weeks
  SET blp_finalized_at = NOW(),
      locked = TRUE,
      updated_at = NOW()
  WHERE id = p_week_id AND guild_id = v_guild_id;

  RETURN jsonb_build_object(
    'reset_count', v_reset_count,
    'boosted_count', v_boosted_count,
    'unchanged_count', v_unchanged_count,
    'bonus_amount', v_week.blp_bonus_amount
  );
END;
$$;

-- 11. Function Grants --------------------------------------------------------

REVOKE ALL ON FUNCTION public.get_sr_week_reserves(TEXT, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_sr_week_reserves(TEXT, UUID, TEXT) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.submit_my_soft_reserve(TEXT, UUID, BIGINT, TEXT, TEXT, BIGINT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_my_soft_reserve(TEXT, UUID, BIGINT, TEXT, TEXT, BIGINT, TEXT, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.delete_my_soft_reserve(TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_my_soft_reserve(TEXT, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.create_sr_week(TEXT, TEXT, TEXT, TEXT, DATE, INTEGER, BOOLEAN, TEXT[], BOOLEAN, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_sr_week(TEXT, TEXT, TEXT, TEXT, DATE, INTEGER, BOOLEAN, TEXT[], BOOLEAN, INTEGER) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.update_sr_week(TEXT, TEXT, UUID, TEXT, INTEGER, BOOLEAN, TEXT[], BIGINT[], JSONB, BOOLEAN, BOOLEAN, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_sr_week(TEXT, TEXT, UUID, TEXT, INTEGER, BOOLEAN, TEXT[], BIGINT[], JSONB, BOOLEAN, BOOLEAN, INTEGER) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.delete_sr_week(TEXT, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_sr_week(TEXT, TEXT, UUID) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.officer_delete_soft_reserve(TEXT, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.officer_delete_soft_reserve(TEXT, TEXT, UUID) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.set_character_blp(TEXT, TEXT, BIGINT, TEXT, TEXT, INTEGER, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_character_blp(TEXT, TEXT, BIGINT, TEXT, TEXT, INTEGER, TEXT) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.record_loot_awards(TEXT, TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_loot_awards(TEXT, TEXT, JSONB) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.delete_loot_award(TEXT, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_loot_award(TEXT, TEXT, UUID) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.finalize_sr_week_blp(TEXT, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.finalize_sr_week_blp(TEXT, TEXT, UUID) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
