-- Multi-mode Loot Support: Soft-Res + BLP, Loot Council (RCLootCouncil), MS > OS (+1), History Only
-- Additive migration — preserves existing Soft-Res data and keeps guilds.enable_softres synced.

-- 1. Guild loot mode & MS>OS/+1 settings
ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS loot_mode TEXT NOT NULL DEFAULT 'softres'
    CHECK (loot_mode IN ('softres', 'loot_council', 'ms_os_plus1', 'history_only')),
  ADD COLUMN IF NOT EXISTS plus_one_reset_mode TEXT NOT NULL DEFAULT 'weekly'
    CHECK (plus_one_reset_mode IN ('weekly', 'per_raid', 'manual')),
  ADD COLUMN IF NOT EXISTS plus_one_os_counts BOOLEAN NOT NULL DEFAULT FALSE;

-- Sync existing guilds where enable_softres was explicitly disabled
UPDATE public.guilds
SET loot_mode = 'history_only'
WHERE enable_softres = FALSE
  AND loot_mode = 'softres';

-- 2. Loot award metadata for Loot Council (RCLC response & rationale) and +1 tracking
ALTER TABLE public.loot_awards
  ADD COLUMN IF NOT EXISTS rclc_response TEXT,
  ADD COLUMN IF NOT EXISTS award_note TEXT,
  ADD COLUMN IF NOT EXISTS counts_for_plus_one BOOLEAN NOT NULL DEFAULT TRUE;

-- 3. Loot Council Wishlists (public read, member/officer write via RPC)
CREATE TABLE IF NOT EXISTS public.loot_council_wishlists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id TEXT NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  user_id UUID,
  bnet_character_id BIGINT,
  character_name TEXT NOT NULL,
  character_slug TEXT NOT NULL,
  raid_id TEXT NOT NULL DEFAULT 'hyjal-summit',
  boss_name TEXT NOT NULL DEFAULT '',
  item_id BIGINT,
  item_name TEXT NOT NULL,
  priority_rank INT NOT NULL DEFAULT 1 CHECK (priority_rank BETWEEN 1 AND 5),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lc_wishlists_guild_slug
  ON public.loot_council_wishlists (guild_id, character_slug);

ALTER TABLE public.loot_council_wishlists ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS lc_wishlists_public_select ON public.loot_council_wishlists;
CREATE POLICY lc_wishlists_public_select
  ON public.loot_council_wishlists FOR SELECT
  TO anon, authenticated
  USING (TRUE);

GRANT SELECT ON public.loot_council_wishlists TO anon, authenticated;

-- 4. Loot Council Votes (officer-only read/write via RPC)
CREATE TABLE IF NOT EXISTS public.loot_council_votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id TEXT NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  item_key TEXT NOT NULL,
  item_name TEXT NOT NULL,
  boss_name TEXT NOT NULL DEFAULT '',
  candidate_name TEXT NOT NULL,
  candidate_slug TEXT NOT NULL,
  voter_name TEXT NOT NULL,
  vote_value TEXT NOT NULL DEFAULT 'up' CHECK (vote_value IN ('up', 'maybe', 'down')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (guild_id, item_key, candidate_slug, voter_name)
);

CREATE INDEX IF NOT EXISTS idx_lc_votes_guild_item
  ON public.loot_council_votes (guild_id, item_key);

ALTER TABLE public.loot_council_votes ENABLE ROW LEVEL SECURITY;

-- 5. MS > OS (+1) Manual Adjustments & Active Balances
CREATE TABLE IF NOT EXISTS public.plus_one_balances (
  guild_id TEXT NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  character_slug TEXT NOT NULL,
  character_name TEXT NOT NULL,
  bonus_count INT NOT NULL DEFAULT 0,
  last_reason TEXT,
  reset_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (guild_id, character_slug)
);

ALTER TABLE public.plus_one_balances ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS plus_one_public_select ON public.plus_one_balances;
CREATE POLICY plus_one_public_select
  ON public.plus_one_balances FOR SELECT
  TO anon, authenticated
  USING (TRUE);

GRANT SELECT ON public.plus_one_balances TO anon, authenticated;

-- 6. RPC: Set guild loot mode & +1 settings (officers only)
CREATE OR REPLACE FUNCTION public.set_guild_loot_mode(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_loot_mode TEXT,
  p_plus_one_reset_mode TEXT DEFAULT NULL,
  p_plus_one_os_counts BOOLEAN DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_mode TEXT := lower(trim(COALESCE(p_loot_mode, 'softres')));
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, COALESCE(p_passcode, ''));

  IF v_mode NOT IN ('softres', 'loot_council', 'ms_os_plus1', 'history_only') THEN
    RAISE EXCEPTION 'Invalid loot mode: %', v_mode;
  END IF;

  IF p_plus_one_reset_mode IS NOT NULL AND p_plus_one_reset_mode NOT IN ('weekly', 'per_raid', 'manual') THEN
    RAISE EXCEPTION 'Invalid +1 reset mode: %', p_plus_one_reset_mode;
  END IF;

  UPDATE public.guilds
  SET loot_mode = v_mode,
      enable_softres = (v_mode = 'softres'),
      plus_one_reset_mode = COALESCE(p_plus_one_reset_mode, plus_one_reset_mode),
      plus_one_os_counts = COALESCE(p_plus_one_os_counts, plus_one_os_counts)
  WHERE id = v_guild_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_guild_loot_mode(TEXT, TEXT, TEXT, TEXT, BOOLEAN) TO anon, authenticated;

-- 7. RPC: Upsert Loot Council Wishlist Entry (verified guild member OR officer)
CREATE OR REPLACE FUNCTION public.upsert_lc_wishlist(
  p_guild_id TEXT,
  p_passcode TEXT DEFAULT '',
  p_character_name TEXT DEFAULT NULL,
  p_bnet_character_id BIGINT DEFAULT NULL,
  p_raid_id TEXT DEFAULT 'hyjal-summit',
  p_boss_name TEXT DEFAULT '',
  p_item_id BIGINT DEFAULT NULL,
  p_item_name TEXT DEFAULT '',
  p_priority_rank INT DEFAULT 1,
  p_note TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_uid UUID := auth.uid();
  v_is_officer BOOLEAN := FALSE;
  v_char_name TEXT;
  v_char_id BIGINT;
  v_slug TEXT;
  v_item TEXT := trim(COALESCE(p_item_name, ''));
  v_rank INT := GREATEST(1, LEAST(5, COALESCE(p_priority_rank, 1)));
  v_id UUID;
BEGIN
  IF v_item = '' THEN
    RAISE EXCEPTION 'Item name is required.';
  END IF;

  BEGIN
    PERFORM public._assert_officer_passcode(v_guild_id, COALESCE(p_passcode, ''));
    v_is_officer := TRUE;
  EXCEPTION WHEN OTHERS THEN
    v_is_officer := FALSE;
  END;

  IF v_is_officer THEN
    v_char_name := trim(COALESCE(p_character_name, ''));
    v_char_id := p_bnet_character_id;
    IF v_char_name = '' THEN
      RAISE EXCEPTION 'Character name is required.';
    END IF;
  ELSE
    IF v_uid IS NULL THEN
      RAISE EXCEPTION 'Please sign in with Battle.net to manage your wishlist.';
    END IF;
    SELECT gr.display_name, gr.bnet_character_id
    INTO v_char_name, v_char_id
    FROM public.user_bnet_characters uc
    JOIN public.bnet_guild_roster gr
      ON gr.guild_id = v_guild_id
     AND gr.bnet_character_id = uc.bnet_character_id
     AND gr.in_guild = TRUE
    WHERE uc.user_id = v_uid
      AND (
        (p_bnet_character_id IS NOT NULL AND uc.bnet_character_id = p_bnet_character_id)
        OR (p_bnet_character_id IS NULL AND lower(gr.display_name) = lower(trim(COALESCE(p_character_name, ''))))
        OR (p_bnet_character_id IS NULL AND COALESCE(trim(p_character_name), '') = '')
      )
    ORDER BY gr.guild_rank ASC, gr.level DESC
    LIMIT 1;

    IF v_char_name IS NULL THEN
      RAISE EXCEPTION 'Only verified members of this guild can add wishlist items.';
    END IF;
  END IF;

  v_slug := regexp_replace(lower(trim(v_char_name)), '[^a-z0-9]+', '-', 'g');
  v_slug := trim(BOTH '-' FROM v_slug);

  SELECT id INTO v_id
  FROM public.loot_council_wishlists
  WHERE guild_id = v_guild_id
    AND character_slug = v_slug
    AND lower(item_name) = lower(v_item)
  LIMIT 1;

  IF v_id IS NOT NULL THEN
    UPDATE public.loot_council_wishlists
    SET raid_id = COALESCE(NULLIF(trim(p_raid_id), ''), raid_id),
        boss_name = COALESCE(trim(p_boss_name), boss_name),
        item_id = COALESCE(p_item_id, item_id),
        priority_rank = v_rank,
        note = NULLIF(trim(COALESCE(p_note, '')), ''),
        updated_at = NOW()
    WHERE id = v_id;
  ELSE
    INSERT INTO public.loot_council_wishlists (
      guild_id, user_id, bnet_character_id, character_name, character_slug,
      raid_id, boss_name, item_id, item_name, priority_rank, note
    )
    VALUES (
      v_guild_id, v_uid, v_char_id, v_char_name, v_slug,
      COALESCE(NULLIF(trim(p_raid_id), ''), 'hyjal-summit'),
      COALESCE(trim(p_boss_name), ''), p_item_id, v_item, v_rank,
      NULLIF(trim(COALESCE(p_note, '')), '')
    )
    RETURNING id INTO v_id;
  END IF;

  RETURN v_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.upsert_lc_wishlist(TEXT, TEXT, TEXT, BIGINT, TEXT, TEXT, BIGINT, TEXT, INT, TEXT) TO anon, authenticated;

-- 8. RPC: Delete Wishlist Entry (owner OR officer)
CREATE OR REPLACE FUNCTION public.delete_lc_wishlist(
  p_guild_id TEXT,
  p_wishlist_id UUID,
  p_passcode TEXT DEFAULT ''
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_uid UUID := auth.uid();
  v_is_officer BOOLEAN := FALSE;
  v_owner_uid UUID;
BEGIN
  BEGIN
    PERFORM public._assert_officer_passcode(v_guild_id, COALESCE(p_passcode, ''));
    v_is_officer := TRUE;
  EXCEPTION WHEN OTHERS THEN
    v_is_officer := FALSE;
  END;

  SELECT user_id INTO v_owner_uid
  FROM public.loot_council_wishlists
  WHERE id = p_wishlist_id AND guild_id = v_guild_id;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF NOT v_is_officer AND (v_uid IS NULL OR v_owner_uid IS DISTINCT FROM v_uid) THEN
    RAISE EXCEPTION 'Forbidden. You can only delete your own wishlist items.';
  END IF;

  DELETE FROM public.loot_council_wishlists
  WHERE id = p_wishlist_id AND guild_id = v_guild_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.delete_lc_wishlist(TEXT, UUID, TEXT) TO anon, authenticated;

-- 9. RPCs: Officer-only Loot Council Votes
CREATE OR REPLACE FUNCTION public.get_lc_votes(
  p_guild_id TEXT,
  p_passcode TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_result JSONB;
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, COALESCE(p_passcode, ''));

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', id,
    'itemKey', item_key,
    'itemName', item_name,
    'bossName', boss_name,
    'candidateName', candidate_name,
    'candidateSlug', candidate_slug,
    'voterName', voter_name,
    'voteValue', vote_value,
    'updatedAt', updated_at
  ) ORDER BY updated_at DESC), '[]'::jsonb)
  INTO v_result
  FROM public.loot_council_votes
  WHERE guild_id = v_guild_id;

  RETURN v_result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_lc_votes(TEXT, TEXT) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.set_lc_vote(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_item_key TEXT,
  p_item_name TEXT,
  p_boss_name TEXT,
  p_candidate_name TEXT,
  p_voter_name TEXT,
  p_vote_value TEXT DEFAULT 'up'
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_slug TEXT;
  v_vote TEXT := lower(trim(COALESCE(p_vote_value, 'up')));
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, COALESCE(p_passcode, ''));

  v_slug := regexp_replace(lower(trim(p_candidate_name)), '[^a-z0-9]+', '-', 'g');
  v_slug := trim(BOTH '-' FROM v_slug);

  IF v_vote = 'clear' THEN
    DELETE FROM public.loot_council_votes
    WHERE guild_id = v_guild_id
      AND item_key = trim(p_item_key)
      AND candidate_slug = v_slug
      AND lower(voter_name) = lower(trim(p_voter_name));
    RETURN;
  END IF;

  IF v_vote NOT IN ('up', 'maybe', 'down') THEN
    RAISE EXCEPTION 'Invalid vote value: %', v_vote;
  END IF;

  INSERT INTO public.loot_council_votes (
    guild_id, item_key, item_name, boss_name, candidate_name, candidate_slug, voter_name, vote_value, updated_at
  )
  VALUES (
    v_guild_id, trim(p_item_key), trim(p_item_name), COALESCE(trim(p_boss_name), ''),
    trim(p_candidate_name), v_slug, trim(COALESCE(NULLIF(p_voter_name, ''), 'Officer')), v_vote, NOW()
  )
  ON CONFLICT (guild_id, item_key, candidate_slug, voter_name)
  DO UPDATE SET
    vote_value = EXCLUDED.vote_value,
    item_name = EXCLUDED.item_name,
    boss_name = EXCLUDED.boss_name,
    updated_at = NOW();
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_lc_vote(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

-- 10. RPC: Update loot award LC/MS>OS metadata (officers only)
CREATE OR REPLACE FUNCTION public.update_loot_award_meta(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_award_id UUID,
  p_counts_for_plus_one BOOLEAN DEFAULT NULL,
  p_award_note TEXT DEFAULT NULL,
  p_rclc_response TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, COALESCE(p_passcode, ''));

  UPDATE public.loot_awards
  SET counts_for_plus_one = COALESCE(p_counts_for_plus_one, counts_for_plus_one),
      award_note = CASE WHEN p_award_note IS NULL THEN award_note ELSE NULLIF(trim(p_award_note), '') END,
      rclc_response = CASE WHEN p_rclc_response IS NULL THEN rclc_response ELSE NULLIF(trim(p_rclc_response), '') END
  WHERE id = p_award_id AND guild_id = v_guild_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.update_loot_award_meta(TEXT, TEXT, UUID, BOOLEAN, TEXT, TEXT) TO anon, authenticated;

-- 11. RPC: Import RCLootCouncil awards (officers only, deduped)
CREATE OR REPLACE FUNCTION public.import_rclc_awards(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_awards JSONB
)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_item JSONB;
  v_name TEXT;
  v_slug TEXT;
  v_item_name TEXT;
  v_item_id BIGINT;
  v_boss TEXT;
  v_inst TEXT;
  v_cat TEXT;
  v_resp TEXT;
  v_note TEXT;
  v_at TIMESTAMPTZ;
  v_dedupe TEXT;
  v_inserted INT := 0;
  v_row_count INT := 0;
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, COALESCE(p_passcode, ''));

  IF jsonb_typeof(p_awards) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Awards payload must be a JSON array.';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_awards)
  LOOP
    v_name := trim(COALESCE(v_item->>'character_name', ''));
    v_item_name := trim(COALESCE(v_item->>'item_name', ''));
    IF v_name = '' OR v_item_name = '' THEN
      CONTINUE;
    END IF;

    v_slug := regexp_replace(lower(v_name), '[^a-z0-9]+', '-', 'g');
    v_slug := trim(BOTH '-' FROM v_slug);
    v_item_id := NULLIF(regexp_replace(COALESCE(v_item->>'item_id', ''), '[^0-9]', '', 'g'), '')::BIGINT;
    v_boss := COALESCE(trim(v_item->>'boss_name'), '');
    v_inst := COALESCE(trim(v_item->>'instance_name'), '');
    v_resp := NULLIF(trim(COALESCE(v_item->>'rclc_response', '')), '');
    v_note := NULLIF(trim(COALESCE(v_item->>'award_note', '')), '');
    v_cat := lower(COALESCE(v_item->>'category', 'mainspec'));
    IF v_cat NOT IN ('soft_reserve', 'mainspec', 'offspec') THEN
      v_cat := 'mainspec';
    END IF;

    BEGIN
      v_at := COALESCE(NULLIF(v_item->>'awarded_at', '')::TIMESTAMPTZ, NOW());
    EXCEPTION WHEN OTHERS THEN
      v_at := NOW();
    END;

    v_dedupe := 'rclc:' || v_slug || ':' || lower(regexp_replace(v_item_name, '[^a-z0-9]+', '-', 'g')) || ':' || to_char(v_at AT TIME ZONE 'UTC', 'YYYYMMDDHH24MI');

    INSERT INTO public.loot_awards (
      guild_id, character_name, character_slug, instance_name, boss_name,
      item_id, item_name, slot, category, awarded_at, source, dedupe_key,
      rclc_response, award_note, counts_for_plus_one
    )
    VALUES (
      v_guild_id, v_name, v_slug, v_inst, v_boss,
      v_item_id, v_item_name, COALESCE(NULLIF(trim(v_item->>'slot'), ''), 'Other'),
      v_cat, v_at, 'rclc', v_dedupe,
      v_resp, v_note, (v_cat <> 'offspec')
    )
    ON CONFLICT (guild_id, dedupe_key) DO NOTHING;

    GET DIAGNOSTICS v_row_count = ROW_COUNT;
    v_inserted := v_inserted + v_row_count;
  END LOOP;

  RETURN v_inserted;
END;
$$;

GRANT EXECUTE ON FUNCTION public.import_rclc_awards(TEXT, TEXT, JSONB) TO anon, authenticated;

-- 12. RPCs: MS > OS (+1) manual adjust & reset (officers only)
CREATE OR REPLACE FUNCTION public.adjust_plus_one(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_character_name TEXT,
  p_bonus_count INT,
  p_reason TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_name TEXT := trim(COALESCE(p_character_name, ''));
  v_slug TEXT;
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, COALESCE(p_passcode, ''));
  IF v_name = '' THEN
    RAISE EXCEPTION 'Character name is required.';
  END IF;
  v_slug := regexp_replace(lower(v_name), '[^a-z0-9]+', '-', 'g');
  v_slug := trim(BOTH '-' FROM v_slug);

  INSERT INTO public.plus_one_balances (
    guild_id, character_slug, character_name, bonus_count, last_reason, updated_at
  )
  VALUES (
    v_guild_id, v_slug, v_name, GREATEST(0, COALESCE(p_bonus_count, 0)),
    NULLIF(trim(COALESCE(p_reason, '')), ''), NOW()
  )
  ON CONFLICT (guild_id, character_slug)
  DO UPDATE SET
    character_name = EXCLUDED.character_name,
    bonus_count = EXCLUDED.bonus_count,
    last_reason = EXCLUDED.last_reason,
    updated_at = NOW();
END;
$$;

GRANT EXECUTE ON FUNCTION public.adjust_plus_one(TEXT, TEXT, TEXT, INT, TEXT) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.reset_all_plus_one(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_reason TEXT DEFAULT 'Manual reset'
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, COALESCE(p_passcode, ''));

  UPDATE public.plus_one_balances
  SET bonus_count = 0,
      last_reason = NULLIF(trim(COALESCE(p_reason, 'Manual reset')), ''),
      reset_at = NOW(),
      updated_at = NOW()
  WHERE guild_id = v_guild_id;

  -- Also mark a guild-wide reset floor on loot_awards via a synthetic sentinel row
  INSERT INTO public.plus_one_balances (
    guild_id, character_slug, character_name, bonus_count, last_reason, reset_at, updated_at
  )
  VALUES (
    v_guild_id, '__guild_reset__', '__Guild Reset__', 0,
    NULLIF(trim(COALESCE(p_reason, 'Manual reset')), ''), NOW(), NOW()
  )
  ON CONFLICT (guild_id, character_slug)
  DO UPDATE SET
    bonus_count = 0,
    last_reason = EXCLUDED.last_reason,
    reset_at = NOW(),
    updated_at = NOW();
END;
$$;

GRANT EXECUTE ON FUNCTION public.reset_all_plus_one(TEXT, TEXT, TEXT) TO anon, authenticated;
