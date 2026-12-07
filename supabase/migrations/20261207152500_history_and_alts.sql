-- Main <-> Alt linking column + Raid History & Fair Bench tracking

ALTER TABLE public.raiders
  ADD COLUMN IF NOT EXISTS main_id TEXT;

CREATE TABLE IF NOT EXISTS public.raid_history (
  id TEXT PRIMARY KEY,
  preset_id TEXT NOT NULL DEFAULT 'default',
  preset_name TEXT NOT NULL DEFAULT 'Main Raid',
  raid_size INTEGER NOT NULL DEFAULT 10,
  raids JSONB NOT NULL DEFAULT '[]'::jsonb,
  bench_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  logged_by TEXT NOT NULL DEFAULT 'Officer',
  logged_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_raid_history_logged_at
  ON public.raid_history (logged_at DESC);

GRANT SELECT ON public.raid_history TO anon, authenticated;
ALTER TABLE public.raid_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read raid_history" ON public.raid_history;
CREATE POLICY "Public read raid_history" ON public.raid_history
  FOR SELECT TO anon, authenticated USING (true);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'raid_history'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.raid_history;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.upsert_raider(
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
  v_flex_sizes INTEGER[];
BEGIN
  PERFORM public._assert_officer_passcode('default', p_passcode);

  IF p_raider ? 'flexInSizes' AND jsonb_typeof(p_raider->'flexInSizes') = 'array' THEN
    SELECT ARRAY(SELECT jsonb_array_elements_text(p_raider->'flexInSizes')::INTEGER)
    INTO v_flex_sizes;
  ELSE
    v_flex_sizes := NULL;
  END IF;

  INSERT INTO public.raiders (
    id, plan_id, name, class_id, spec_id, flex_spec_id, flex_in_sizes, status, ony_attuned, main_id, note, updated_at
  )
  VALUES (
    p_raider->>'id',
    'default',
    p_raider->>'name',
    p_raider->>'classId',
    p_raider->>'specId',
    NULLIF(p_raider->>'flexSpecId', ''),
    v_flex_sizes,
    COALESCE(NULLIF(p_raider->>'status', ''), 'confirmed'),
    COALESCE((p_raider->>'onyAttuned')::BOOLEAN, FALSE),
    NULLIF(p_raider->>'mainId', ''),
    NULLIF(p_raider->>'note', ''),
    NOW()
  )
  ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    class_id = EXCLUDED.class_id,
    spec_id = EXCLUDED.spec_id,
    flex_spec_id = EXCLUDED.flex_spec_id,
    flex_in_sizes = EXCLUDED.flex_in_sizes,
    status = EXCLUDED.status,
    ony_attuned = EXCLUDED.ony_attuned,
    main_id = EXCLUDED.main_id,
    note = EXCLUDED.note,
    updated_at = NOW();

  UPDATE public.raid_plans
  SET updated_by = COALESCE(NULLIF(trim(p_officer_name), ''), 'Officer'),
      updated_at = NOW()
  WHERE id = p_plan_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.upsert_raiders_bulk(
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
  v_item JSONB;
  v_flex_sizes INTEGER[];
BEGIN
  PERFORM public._assert_officer_passcode('default', p_passcode);

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_raiders)
  LOOP
    IF v_item ? 'flexInSizes' AND jsonb_typeof(v_item->'flexInSizes') = 'array' THEN
      SELECT ARRAY(SELECT jsonb_array_elements_text(v_item->'flexInSizes')::INTEGER)
      INTO v_flex_sizes;
    ELSE
      v_flex_sizes := NULL;
    END IF;

    INSERT INTO public.raiders (
      id, plan_id, name, class_id, spec_id, flex_spec_id, flex_in_sizes, status, ony_attuned, main_id, note, updated_at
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
      NULLIF(v_item->>'mainId', ''),
      NULLIF(v_item->>'note', ''),
      NOW()
    )
    ON CONFLICT (id) DO UPDATE SET
      name = EXCLUDED.name,
      class_id = EXCLUDED.class_id,
      spec_id = EXCLUDED.spec_id,
      flex_spec_id = EXCLUDED.flex_spec_id,
      flex_in_sizes = EXCLUDED.flex_in_sizes,
      status = EXCLUDED.status,
      ony_attuned = EXCLUDED.ony_attuned,
      main_id = EXCLUDED.main_id,
      note = EXCLUDED.note,
      updated_at = NOW();
  END LOOP;

  UPDATE public.raid_plans
  SET updated_by = COALESCE(NULLIF(trim(p_officer_name), ''), 'Officer'),
      updated_at = NOW()
  WHERE id = p_plan_id;
END;
$$;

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

  UPDATE public.raiders
  SET main_id = NULL,
      updated_at = NOW()
  WHERE main_id = p_raider_id;

  DELETE FROM public.raiders
  WHERE id = p_raider_id;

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
      id, plan_id, name, class_id, spec_id, flex_spec_id, flex_in_sizes, status, ony_attuned, main_id, note, updated_at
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
      NULLIF(v_item->>'mainId', ''),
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

CREATE OR REPLACE FUNCTION public.log_raid_history(
  p_passcode TEXT,
  p_officer_name TEXT,
  p_entry JSONB
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  PERFORM public._assert_officer_passcode('default', p_passcode);

  INSERT INTO public.raid_history (
    id, preset_id, preset_name, raid_size, raids, bench_ids, logged_by, logged_at
  )
  VALUES (
    p_entry->>'id',
    COALESCE(NULLIF(p_entry->>'presetId', ''), 'default'),
    COALESCE(NULLIF(p_entry->>'presetName', ''), 'Main Raid'),
    COALESCE((p_entry->>'raidSize')::INTEGER, 10),
    COALESCE(p_entry->'raids', '[]'::jsonb),
    COALESCE(p_entry->'benchIds', '[]'::jsonb),
    COALESCE(NULLIF(trim(p_officer_name), ''), NULLIF(p_entry->>'loggedBy', ''), 'Officer'),
    COALESCE((p_entry->>'loggedAt')::TIMESTAMPTZ, NOW())
  )
  ON CONFLICT (id) DO UPDATE SET
    preset_name = EXCLUDED.preset_name,
    raid_size = EXCLUDED.raid_size,
    raids = EXCLUDED.raids,
    bench_ids = EXCLUDED.bench_ids,
    logged_by = EXCLUDED.logged_by,
    logged_at = EXCLUDED.logged_at;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_raid_history(
  p_passcode TEXT,
  p_entry_id TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  PERFORM public._assert_officer_passcode('default', p_passcode);
  DELETE FROM public.raid_history WHERE id = p_entry_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.upsert_raider(TEXT, TEXT, TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_raiders_bulk(TEXT, TEXT, TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_raider(TEXT, TEXT, TEXT, TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.replace_entire_plan(TEXT, TEXT, TEXT, INTEGER, INTEGER, JSONB, JSONB, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.log_raid_history(TEXT, TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_raid_history(TEXT, TEXT) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
