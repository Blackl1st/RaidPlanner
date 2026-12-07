-- Add per-preset bench player IDs and atomic draft save RPCs

ALTER TABLE public.raid_plans
  ADD COLUMN IF NOT EXISTS bench_ids JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE OR REPLACE FUNCTION public.delete_raider(
  p_plan_id TEXT,
  p_passcode TEXT,
  p_officer_name TEXT,
  p_raider_id TEXT,
  p_groups JSONB
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  PERFORM public._assert_officer_passcode('default', p_passcode);

  DELETE FROM public.raiders
  WHERE id = p_raider_id;

  -- Scrub deleted raider from all saved raid presets cleanly preserving slot indices
  UPDATE public.raid_groups
  SET slots = (
    SELECT COALESCE(
      jsonb_agg(
        CASE WHEN t.elem = to_jsonb(p_raider_id) THEN 'null'::jsonb ELSE t.elem END
        ORDER BY t.ord
      ),
      '[]'::jsonb
    )
    FROM jsonb_array_elements(slots) WITH ORDINALITY AS t(elem, ord)
  ),
  updated_at = NOW()
  WHERE slots @> to_jsonb(ARRAY[p_raider_id]);

  -- Also remove deleted raider from any preset bench list
  UPDATE public.raid_plans
  SET bench_ids = COALESCE(bench_ids, '[]'::jsonb) - p_raider_id,
      updated_at = NOW()
  WHERE COALESCE(bench_ids, '[]'::jsonb) ? p_raider_id;

  UPDATE public.raid_plans
  SET updated_by = COALESCE(NULLIF(trim(p_officer_name), ''), 'Officer'),
      updated_at = NOW()
  WHERE id = p_plan_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.save_raid_draft(
  p_plan_id TEXT,
  p_passcode TEXT,
  p_officer_name TEXT,
  p_groups JSONB,
  p_bench_ids JSONB
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_grp JSONB;
BEGIN
  PERFORM public._assert_officer_passcode('default', p_passcode);

  FOR v_grp IN SELECT * FROM jsonb_array_elements(COALESCE(p_groups, '[]'::jsonb))
  LOOP
    INSERT INTO public.raid_groups (id, plan_id, position, name, slots, updated_at)
    VALUES (
      v_grp->>'id',
      p_plan_id,
      COALESCE((v_grp->>'position')::INTEGER, 0),
      v_grp->>'name',
      v_grp->'slots',
      NOW()
    )
    ON CONFLICT (id) DO UPDATE SET
      position = EXCLUDED.position,
      name = EXCLUDED.name,
      slots = EXCLUDED.slots,
      updated_at = NOW();
  END LOOP;

  UPDATE public.raid_plans
  SET bench_ids = COALESCE(p_bench_ids, '[]'::jsonb),
      updated_by = COALESCE(NULLIF(trim(p_officer_name), ''), 'Officer'),
      updated_at = NOW()
  WHERE id = p_plan_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_raid_preset(
  p_passcode TEXT,
  p_officer_name TEXT,
  p_new_plan_id TEXT,
  p_name TEXT,
  p_raid_size INTEGER,
  p_group_count INTEGER,
  p_groups JSONB,
  p_bench_ids JSONB DEFAULT '[]'::jsonb
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_grp JSONB;
  v_next_order INTEGER;
BEGIN
  PERFORM public._assert_officer_passcode('default', p_passcode);

  SELECT COALESCE(MAX(sort_order), 0) + 1 INTO v_next_order FROM public.raid_plans;

  INSERT INTO public.raid_plans (id, name, sort_order, raid_size, group_count, bench_ids, updated_by, updated_at)
  VALUES (
    p_new_plan_id,
    COALESCE(NULLIF(trim(p_name), ''), 'New Raid Night'),
    v_next_order,
    p_raid_size,
    p_group_count,
    COALESCE(p_bench_ids, '[]'::jsonb),
    COALESCE(NULLIF(trim(p_officer_name), ''), 'Officer'),
    NOW()
  );

  FOR v_grp IN SELECT * FROM jsonb_array_elements(p_groups)
  LOOP
    INSERT INTO public.raid_groups (id, plan_id, position, name, slots, updated_at)
    VALUES (
      v_grp->>'id',
      p_new_plan_id,
      COALESCE((v_grp->>'position')::INTEGER, 0),
      v_grp->>'name',
      v_grp->'slots',
      NOW()
    );
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.replace_entire_plan(
  p_plan_id TEXT,
  p_passcode TEXT,
  p_officer_name TEXT,
  p_raid_size INTEGER,
  p_group_count INTEGER,
  p_raiders JSONB,
  p_groups JSONB,
  p_bench_ids JSONB DEFAULT '[]'::jsonb
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_item JSONB;
  v_grp JSONB;
  v_flex_sizes INTEGER[];
BEGIN
  PERFORM public._assert_officer_passcode('default', p_passcode);

  DELETE FROM public.raiders;
  DELETE FROM public.raid_groups WHERE plan_id = p_plan_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_raiders)
  LOOP
    IF v_item ? 'flexInSizes' AND jsonb_typeof(v_item->'flexInSizes') = 'array' THEN
      SELECT ARRAY(SELECT jsonb_array_elements_text(v_item->'flexInSizes')::INTEGER)
      INTO v_flex_sizes;
    ELSE
      v_flex_sizes := NULL;
    END IF;

    INSERT INTO public.raiders (
      id, plan_id, name, class_id, spec_id, flex_spec_id, flex_in_sizes, status, ony_attuned, note, updated_at
    )
    VALUES (
      v_item->>'id',
      'default',
      v_item->>'name',
      v_item->>'classId',
      v_item->>'specId',
      NULLIF(v_item->>'flexSpecId', ''),
      v_flex_sizes,
      COALESCE(NULLIF(v_item->>'status', ''), 'confirmed'),
      COALESCE((v_item->>'onyAttuned')::BOOLEAN, FALSE),
      NULLIF(v_item->>'note', ''),
      NOW()
    );
  END LOOP;

  FOR v_grp IN SELECT * FROM jsonb_array_elements(p_groups)
  LOOP
    INSERT INTO public.raid_groups (id, plan_id, position, name, slots, updated_at)
    VALUES (
      v_grp->>'id',
      p_plan_id,
      COALESCE((v_grp->>'position')::INTEGER, 0),
      v_grp->>'name',
      v_grp->'slots',
      NOW()
    );
  END LOOP;

  UPDATE public.raid_plans
  SET raid_size = p_raid_size,
      group_count = p_group_count,
      bench_ids = COALESCE(p_bench_ids, '[]'::jsonb),
      updated_by = COALESCE(NULLIF(trim(p_officer_name), ''), 'Officer'),
      updated_at = NOW()
  WHERE id = p_plan_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.delete_raider(TEXT, TEXT, TEXT, TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_raid_draft(TEXT, TEXT, TEXT, JSONB, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_raid_preset(TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, JSONB, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.replace_entire_plan(TEXT, TEXT, TEXT, INTEGER, INTEGER, JSONB, JSONB, JSONB) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
