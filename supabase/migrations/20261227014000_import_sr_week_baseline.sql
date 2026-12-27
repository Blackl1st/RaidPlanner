-- ============================================================================
-- Officer Baseline Import for Weekly Soft-Res (Softres.it / Gargul -> DB)
-- ============================================================================
-- Allows officers to paste a real Softres.it Gargul export string / JSON / CSV
-- straight into a Weekly Soft-Res session (e.g. Week of Dec 22, 2026) to seed
-- soft reserves, hard reserves, and +10 Bonus Rolls as the carry-over baseline.
-- Safe to re-run (idempotent).

CREATE OR REPLACE FUNCTION public.officer_import_sr_week_baseline(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_week_id UUID,
  p_reserves JSONB DEFAULT '[]'::jsonb,
  p_hard_reserved_item_ids BIGINT[] DEFAULT NULL,
  p_hard_reserve_meta JSONB DEFAULT NULL,
  p_bonus_rolls JSONB DEFAULT '[]'::jsonb,
  p_replace_existing BOOLEAN DEFAULT TRUE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_week RECORD;
  v_item JSONB;
  v_blp JSONB;
  v_char RECORD;
  v_name TEXT;
  v_slug TEXT;
  v_inserted INTEGER := 0;
  v_skipped INTEGER := 0;
  v_blp_updated INTEGER := 0;
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  SELECT * INTO v_week
  FROM public.sr_weeks
  WHERE id = p_week_id AND guild_id = v_guild_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target raid week not found.';
  END IF;

  IF p_replace_existing THEN
    DELETE FROM public.soft_reserves
    WHERE week_id = p_week_id AND guild_id = v_guild_id;
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_reserves, '[]'::jsonb))
  LOOP
    v_name := trim(COALESCE(v_item->>'character_name', ''));
    v_slug := lower(regexp_replace(v_name, '\s+', '-', 'g'));
    IF v_name = '' OR NOT ((v_item->>'item_id') ~ '^\d+$') THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;

    SELECT gr.bnet_character_id, gr.display_name, gr.character_slug, gr.playable_class_id
    INTO v_char
    FROM public.bnet_guild_roster gr
    WHERE gr.guild_id = v_guild_id
      AND (
        lower(gr.display_name) = lower(v_name)
        OR lower(gr.character_slug) = v_slug
      )
    LIMIT 1;

    IF NOT FOUND THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;

    INSERT INTO public.soft_reserves (
      week_id, guild_id, user_id, bnet_character_id, character_name, character_slug,
      class_id, raid_id, boss_name, item_id, item_name, slot, note
    )
    VALUES (
      p_week_id,
      v_guild_id,
      NULL,
      v_char.bnet_character_id,
      v_char.display_name,
      v_char.character_slug,
      public._wow_class_slug(v_char.playable_class_id),
      COALESCE(NULLIF(trim(COALESCE(v_item->>'raid_id', '')), ''), COALESCE(v_week.enabled_raids[1], 'hyjal-summit')),
      COALESCE(NULLIF(trim(COALESCE(v_item->>'boss_name', '')), ''), 'Unknown Boss'),
      (v_item->>'item_id')::BIGINT,
      COALESCE(NULLIF(trim(COALESCE(v_item->>'item_name', '')), ''), 'Item #' || (v_item->>'item_id')),
      COALESCE(trim(COALESCE(v_item->>'slot', '')), 'Other'),
      NULLIF(trim(COALESCE(v_item->>'note', '')), '')
    );
    v_inserted := v_inserted + 1;
  END LOOP;

  IF p_hard_reserved_item_ids IS NOT NULL THEN
    UPDATE public.sr_weeks
    SET hard_reserved_item_ids = p_hard_reserved_item_ids,
        hard_reserve_meta = COALESCE(p_hard_reserve_meta, hard_reserve_meta),
        updated_at = NOW()
    WHERE id = p_week_id AND guild_id = v_guild_id;
  END IF;

  FOR v_blp IN SELECT * FROM jsonb_array_elements(COALESCE(p_bonus_rolls, '[]'::jsonb))
  LOOP
    v_name := trim(COALESCE(v_blp->>'character_name', ''));
    v_slug := lower(regexp_replace(v_name, '\s+', '-', 'g'));
    IF v_name = '' OR NOT ((v_blp->>'bonus_roll') ~ '^\d+$') THEN
      CONTINUE;
    END IF;

    SELECT gr.bnet_character_id, gr.display_name, gr.character_slug
    INTO v_char
    FROM public.bnet_guild_roster gr
    WHERE gr.guild_id = v_guild_id
      AND (
        lower(gr.display_name) = lower(v_name)
        OR lower(gr.character_slug) = v_slug
      )
    LIMIT 1;

    IF NOT FOUND THEN
      CONTINUE;
    END IF;

    INSERT INTO public.blp_balances (
      guild_id, bnet_character_id, character_name, character_slug,
      bonus_roll, last_updated_week_id, last_reason, updated_at
    )
    VALUES (
      v_guild_id,
      v_char.bnet_character_id,
      v_char.display_name,
      v_char.character_slug,
      GREATEST(0, (v_blp->>'bonus_roll')::INTEGER),
      p_week_id,
      'Imported baseline from ' || v_week.label,
      NOW()
    )
    ON CONFLICT (guild_id, bnet_character_id) DO UPDATE SET
      character_name = EXCLUDED.character_name,
      character_slug = EXCLUDED.character_slug,
      bonus_roll = EXCLUDED.bonus_roll,
      last_updated_week_id = p_week_id,
      last_reason = EXCLUDED.last_reason,
      updated_at = NOW();
    v_blp_updated := v_blp_updated + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'inserted', v_inserted,
    'skipped', v_skipped,
    'blp_updated', v_blp_updated
  );
END;
$$;

REVOKE ALL ON FUNCTION public.officer_import_sr_week_baseline(TEXT, TEXT, UUID, JSONB, BIGINT[], JSONB, JSONB, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.officer_import_sr_week_baseline(TEXT, TEXT, UUID, JSONB, BIGINT[], JSONB, JSONB, BOOLEAN) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
