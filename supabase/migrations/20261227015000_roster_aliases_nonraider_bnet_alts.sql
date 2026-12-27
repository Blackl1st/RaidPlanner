-- ============================================================================
-- Guild Roster: Player Aliases, Non-Raider Flag & Auto Battle.net Alt Grouping
-- ============================================================================
-- Zero-downtime additive migration:
--   - Adds optional alias and is_non_raider columns on public.raiders.
--   - Updates upsert_raider / upsert_raiders_bulk with the exact same signatures.
--   - Adds privacy-safe get_guild_bnet_account_groups(guild_id) returning only
--     opaque account group hashes + character IDs (never BattleTags/UUIDs).
-- Safe to re-run (idempotent).

ALTER TABLE public.raiders
  ADD COLUMN IF NOT EXISTS alias TEXT;

ALTER TABLE public.raiders
  ADD COLUMN IF NOT EXISTS is_non_raider BOOLEAN NOT NULL DEFAULT FALSE;

CREATE OR REPLACE FUNCTION public.upsert_raider(
  p_guild_id TEXT,
  p_plan_id TEXT,
  p_passcode TEXT,
  p_officer_name TEXT,
  p_raider JSONB
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_flex_sizes INTEGER[];
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  IF p_raider ? 'flexInSizes' AND jsonb_typeof(p_raider->'flexInSizes') = 'array' THEN
    SELECT ARRAY(SELECT jsonb_array_elements_text(p_raider->'flexInSizes')::INTEGER)
    INTO v_flex_sizes;
  ELSE
    v_flex_sizes := NULL;
  END IF;

  INSERT INTO public.raiders (
    id, guild_id, plan_id, name, alias, class_id, spec_id, flex_spec_id, flex_in_sizes,
    status, ony_attuned, is_non_raider, main_id, note, updated_at
  )
  VALUES (
    p_raider->>'id',
    v_guild_id,
    COALESCE(NULLIF(trim(p_plan_id), ''), 'default'),
    p_raider->>'name',
    NULLIF(trim(COALESCE(p_raider->>'alias', '')), ''),
    p_raider->>'classId',
    p_raider->>'specId',
    NULLIF(p_raider->>'flexSpecId', ''),
    v_flex_sizes,
    COALESCE(NULLIF(p_raider->>'status', ''), 'confirmed'),
    COALESCE((p_raider->>'onyAttuned')::BOOLEAN, FALSE),
    COALESCE((p_raider->>'isNonRaider')::BOOLEAN, FALSE),
    NULLIF(p_raider->>'mainId', ''),
    NULLIF(p_raider->>'note', ''),
    NOW()
  )
  ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    alias = EXCLUDED.alias,
    class_id = EXCLUDED.class_id,
    spec_id = EXCLUDED.spec_id,
    flex_spec_id = EXCLUDED.flex_spec_id,
    flex_in_sizes = EXCLUDED.flex_in_sizes,
    status = EXCLUDED.status,
    ony_attuned = EXCLUDED.ony_attuned,
    is_non_raider = EXCLUDED.is_non_raider,
    main_id = EXCLUDED.main_id,
    note = EXCLUDED.note,
    updated_at = NOW()
  WHERE public.raiders.guild_id = v_guild_id;

  UPDATE public.raid_plans
  SET updated_by = COALESCE(NULLIF(trim(p_officer_name), ''), 'Officer'),
      updated_at = NOW()
  WHERE id = p_plan_id AND guild_id = v_guild_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.upsert_raiders_bulk(
  p_guild_id TEXT,
  p_plan_id TEXT,
  p_passcode TEXT,
  p_officer_name TEXT,
  p_raiders JSONB
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_item JSONB;
  v_flex_sizes INTEGER[];
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_raiders)
  LOOP
    IF v_item ? 'flexInSizes' AND jsonb_typeof(v_item->'flexInSizes') = 'array' THEN
      SELECT ARRAY(SELECT jsonb_array_elements_text(v_item->'flexInSizes')::INTEGER)
      INTO v_flex_sizes;
    ELSE
      v_flex_sizes := NULL;
    END IF;

    INSERT INTO public.raiders (
      id, guild_id, plan_id, name, alias, class_id, spec_id, flex_spec_id, flex_in_sizes,
      status, ony_attuned, is_non_raider, main_id, note, updated_at
    )
    VALUES (
      v_item->>'id',
      v_guild_id,
      COALESCE(NULLIF(trim(p_plan_id), ''), 'default'),
      v_item->>'name',
      NULLIF(trim(COALESCE(v_item->>'alias', '')), ''),
      v_item->>'classId',
      v_item->>'specId',
      NULLIF(v_item->>'flexSpecId', ''),
      v_flex_sizes,
      COALESCE(NULLIF(v_item->>'status', ''), 'confirmed'),
      COALESCE((v_item->>'onyAttuned')::BOOLEAN, FALSE),
      COALESCE((v_item->>'isNonRaider')::BOOLEAN, FALSE),
      NULLIF(v_item->>'mainId', ''),
      NULLIF(v_item->>'note', ''),
      NOW()
    )
    ON CONFLICT (id) DO UPDATE SET
      name = EXCLUDED.name,
      alias = EXCLUDED.alias,
      class_id = EXCLUDED.class_id,
      spec_id = EXCLUDED.spec_id,
      flex_spec_id = EXCLUDED.flex_spec_id,
      flex_in_sizes = EXCLUDED.flex_in_sizes,
      status = EXCLUDED.status,
      ony_attuned = EXCLUDED.ony_attuned,
      is_non_raider = EXCLUDED.is_non_raider,
      main_id = EXCLUDED.main_id,
      note = EXCLUDED.note,
      updated_at = NOW()
    WHERE public.raiders.guild_id = v_guild_id;
  END LOOP;

  UPDATE public.raid_plans
  SET updated_by = COALESCE(NULLIF(trim(p_officer_name), ''), 'Officer'),
      updated_at = NOW()
  WHERE id = p_plan_id AND guild_id = v_guild_id;
END;
$$;

-- Privacy-safe account grouping for automatic Battle.net Main <-> Alt linking:
-- Returns ONLY an opaque hash + character IDs belonging to the same Battle.net user
-- inside this guild. Never exposes BattleTags or auth.users UUIDs.
CREATE OR REPLACE FUNCTION public.get_guild_bnet_account_groups(
  p_guild_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_groups JSONB;
BEGIN
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'group_key', g.group_key,
        'character_ids', g.char_ids
      )
    ),
    '[]'::jsonb
  )
  INTO v_groups
  FROM (
    SELECT
      substr(md5(uc.user_id::text || ':' || v_guild_id), 1, 12) AS group_key,
      jsonb_agg(DISTINCT uc.bnet_character_id ORDER BY uc.bnet_character_id) AS char_ids
    FROM public.user_bnet_characters uc
    JOIN public.bnet_guild_roster gr
      ON gr.guild_id = v_guild_id
     AND gr.bnet_character_id = uc.bnet_character_id
     AND gr.in_guild = TRUE
    GROUP BY uc.user_id
    HAVING COUNT(DISTINCT uc.bnet_character_id) >= 2
  ) AS g;

  RETURN v_groups;
END;
$$;

REVOKE ALL ON FUNCTION public.get_guild_bnet_account_groups(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_guild_bnet_account_groups(TEXT) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
