-- Allow verified officers to soft-reserve on behalf of any guild member
-- in public.bnet_guild_roster, automatically recording which officer made
-- the reserve in soft_reserves.note.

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

    -- Prefer server-verified Battle.net officer character name (lowest rank = main)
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

  RETURN v_new_id;
END;
$$;

REVOKE ALL ON FUNCTION public.officer_submit_soft_reserve(TEXT, TEXT, UUID, BIGINT, TEXT, TEXT, BIGINT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.officer_submit_soft_reserve(TEXT, TEXT, UUID, BIGINT, TEXT, TEXT, BIGINT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated, service_role;
