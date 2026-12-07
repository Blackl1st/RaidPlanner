-- ============================================================================
-- WoW: Forever Raid Planner — Supabase Schema, RLS, Realtime & Officer Lock RPCs
-- ============================================================================
-- Safe to re-run on an existing database (uses IF NOT EXISTS & ADD COLUMN IF NOT EXISTS).
-- Run this in your Supabase Dashboard -> SQL Editor.

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

-- 1. Tables & Safe Column Migrations -----------------------------------------

CREATE TABLE IF NOT EXISTS public.raid_plans (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT 'Main Raid',
  sort_order INTEGER NOT NULL DEFAULT 0,
  raid_size INTEGER NOT NULL DEFAULT 10 CHECK (raid_size IN (10, 20, 40)),
  group_count INTEGER NOT NULL DEFAULT 2 CHECK (group_count BETWEEN 1 AND 8),
  bench_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  softres_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by TEXT NOT NULL DEFAULT 'System',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.raid_plans ADD COLUMN IF NOT EXISTS name TEXT NOT NULL DEFAULT 'Main Raid';
ALTER TABLE public.raid_plans ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.raid_plans ADD COLUMN IF NOT EXISTS bench_ids JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.raid_plans ADD COLUMN IF NOT EXISTS softres_config JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.raid_plans ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE TABLE IF NOT EXISTS public.guild_secrets (
  plan_id TEXT PRIMARY KEY REFERENCES public.raid_plans(id) ON DELETE CASCADE,
  passcode_hash TEXT NOT NULL,
  discord_webhook_url TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.guild_secrets ADD COLUMN IF NOT EXISTS discord_webhook_url TEXT;

CREATE TABLE IF NOT EXISTS public.raiders (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES public.raid_plans(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  class_id TEXT NOT NULL,
  spec_id TEXT NOT NULL,
  flex_spec_id TEXT,
  flex_in_sizes INTEGER[],
  status TEXT NOT NULL DEFAULT 'confirmed',
  ony_attuned BOOLEAN NOT NULL DEFAULT FALSE,
  main_id TEXT,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.raiders ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'confirmed';
ALTER TABLE public.raiders ADD COLUMN IF NOT EXISTS ony_attuned BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.raiders ADD COLUMN IF NOT EXISTS main_id TEXT;

CREATE INDEX IF NOT EXISTS idx_raiders_plan_id ON public.raiders(plan_id);

CREATE TABLE IF NOT EXISTS public.raid_groups (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES public.raid_plans(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  name TEXT NOT NULL,
  slots JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_raid_groups_plan_id ON public.raid_groups(plan_id, position);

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

CREATE INDEX IF NOT EXISTS idx_raid_history_logged_at ON public.raid_history(logged_at DESC);

-- 2. Default Plan Seed -------------------------------------------------------

INSERT INTO public.raid_plans (id, name, sort_order, raid_size, group_count, updated_by)
VALUES ('default', 'Main Raid', 0, 10, 2, 'Setup')
ON CONFLICT (id) DO NOTHING;

-- CHANGE 'ChangeMe123!' if you haven't set your officer passcode yet:
INSERT INTO public.guild_secrets (plan_id, passcode_hash)
VALUES ('default', extensions.crypt('ChangeMe123!', extensions.gen_salt('bf')))
ON CONFLICT (plan_id) DO NOTHING;

INSERT INTO public.raid_groups (id, plan_id, position, name, slots)
VALUES
  ('raid_default_1', 'default', 0, 'Raid 1', '[null,null,null,null,null,null,null,null,null,null]'::jsonb),
  ('raid_default_2', 'default', 1, 'Raid 2', '[null,null,null,null,null,null,null,null,null,null]'::jsonb)
ON CONFLICT (id) DO NOTHING;

-- 3. Row-Level Security (Read-Only for Public, Writes Only via Officer RPCs) -

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON public.raid_plans, public.raiders, public.raid_groups, public.raid_history TO anon, authenticated;

ALTER TABLE public.raid_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guild_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.raiders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.raid_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.raid_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read raid_plans" ON public.raid_plans;
CREATE POLICY "Public read raid_plans" ON public.raid_plans
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Public read raiders" ON public.raiders;
CREATE POLICY "Public read raiders" ON public.raiders
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Public read raid_groups" ON public.raid_groups;
CREATE POLICY "Public read raid_groups" ON public.raid_groups
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Public read raid_history" ON public.raid_history;
CREATE POLICY "Public read raid_history" ON public.raid_history
  FOR SELECT TO anon, authenticated USING (true);

-- 4. Enable Realtime Replication ---------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'raid_plans'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.raid_plans;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'raiders'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.raiders;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'raid_groups'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.raid_groups;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'raid_history'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.raid_history;
  END IF;
END $$;

-- 5. Officer Auth Helper & RPC Functions -------------------------------------

CREATE OR REPLACE FUNCTION public._assert_officer_passcode(
  p_plan_id TEXT,
  p_passcode TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_hash TEXT;
BEGIN
  SELECT passcode_hash INTO v_hash
  FROM public.guild_secrets
  WHERE plan_id = p_plan_id;

  IF v_hash IS NULL THEN
    SELECT passcode_hash INTO v_hash
    FROM public.guild_secrets
    WHERE plan_id = 'default';
  END IF;

  IF v_hash IS NULL THEN
    RAISE EXCEPTION 'Guild secrets not configured';
  END IF;

  IF p_passcode IS NULL OR extensions.crypt(p_passcode, v_hash) <> v_hash THEN
    RAISE EXCEPTION 'Invalid officer passcode';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.verify_officer_passcode(
  p_plan_id TEXT,
  p_passcode TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_hash TEXT;
BEGIN
  SELECT passcode_hash INTO v_hash
  FROM public.guild_secrets
  WHERE plan_id = p_plan_id;

  IF v_hash IS NULL THEN
    SELECT passcode_hash INTO v_hash
    FROM public.guild_secrets
    WHERE plan_id = 'default';
  END IF;

  IF v_hash IS NULL OR p_passcode IS NULL THEN
    RETURN FALSE;
  END IF;

  RETURN extensions.crypt(p_passcode, v_hash) = v_hash;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_officer_passcode(
  p_plan_id TEXT,
  p_current_passcode TEXT,
  p_new_passcode TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  PERFORM public._assert_officer_passcode(p_plan_id, p_current_passcode);

  IF p_new_passcode IS NULL OR length(trim(p_new_passcode)) < 4 THEN
    RAISE EXCEPTION 'New passcode must be at least 4 characters';
  END IF;

  UPDATE public.guild_secrets
  SET passcode_hash = extensions.crypt(p_new_passcode, extensions.gen_salt('bf')),
      updated_at = NOW()
  WHERE plan_id = 'default';

  RETURN TRUE;
END;
$$;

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

CREATE OR REPLACE FUNCTION public.save_raid_groups(
  p_plan_id TEXT,
  p_passcode TEXT,
  p_officer_name TEXT,
  p_groups JSONB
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
    )
    ON CONFLICT (id) DO UPDATE SET
      position = EXCLUDED.position,
      name = EXCLUDED.name,
      slots = EXCLUDED.slots,
      updated_at = NOW();
  END LOOP;

  UPDATE public.raid_plans
  SET updated_by = COALESCE(NULLIF(trim(p_officer_name), ''), 'Officer'),
      updated_at = NOW()
  WHERE id = p_plan_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_plan_config(
  p_plan_id TEXT,
  p_passcode TEXT,
  p_officer_name TEXT,
  p_raid_size INTEGER,
  p_group_count INTEGER,
  p_groups JSONB
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_grp JSONB;
  v_keep_ids TEXT[];
BEGIN
  PERFORM public._assert_officer_passcode('default', p_passcode);

  SELECT ARRAY(SELECT elem->>'id' FROM jsonb_array_elements(p_groups) AS elem)
  INTO v_keep_ids;

  DELETE FROM public.raid_groups
  WHERE plan_id = p_plan_id
    AND NOT (id = ANY(COALESCE(v_keep_ids, ARRAY[]::TEXT[])));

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
    )
    ON CONFLICT (id) DO UPDATE SET
      position = EXCLUDED.position,
      name = EXCLUDED.name,
      slots = EXCLUDED.slots,
      updated_at = NOW();
  END LOOP;

  UPDATE public.raid_plans
  SET raid_size = p_raid_size,
      group_count = p_group_count,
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

CREATE OR REPLACE FUNCTION public.rename_raid_preset(
  p_passcode TEXT,
  p_officer_name TEXT,
  p_plan_id TEXT,
  p_name TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  PERFORM public._assert_officer_passcode('default', p_passcode);

  UPDATE public.raid_plans
  SET name = COALESCE(NULLIF(trim(p_name), ''), name),
      updated_by = COALESCE(NULLIF(trim(p_officer_name), ''), 'Officer'),
      updated_at = NOW()
  WHERE id = p_plan_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_raid_preset(
  p_passcode TEXT,
  p_plan_id TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  PERFORM public._assert_officer_passcode('default', p_passcode);

  IF p_plan_id = 'default' THEN
    RAISE EXCEPTION 'Cannot delete the default raid plan';
  END IF;

  DELETE FROM public.raid_plans WHERE id = p_plan_id;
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

CREATE OR REPLACE FUNCTION public.has_discord_webhook(
  p_plan_id TEXT DEFAULT 'default'
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_url TEXT;
BEGIN
  SELECT discord_webhook_url INTO v_url
  FROM public.guild_secrets
  WHERE plan_id = COALESCE(NULLIF(trim(p_plan_id), ''), 'default');

  RETURN COALESCE(length(trim(v_url)) > 0, FALSE);
END;
$$;

CREATE OR REPLACE FUNCTION public.set_discord_webhook(
  p_plan_id TEXT,
  p_passcode TEXT,
  p_webhook_url TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_clean TEXT;
BEGIN
  PERFORM public._assert_officer_passcode('default', p_passcode);

  v_clean := NULLIF(trim(COALESCE(p_webhook_url, '')), '');

  IF v_clean IS NOT NULL AND v_clean !~ '^https://(discord|discordapp)\.com/api/webhooks/' THEN
    RAISE EXCEPTION 'Webhook URL must start with https://discord.com/api/webhooks/';
  END IF;

  UPDATE public.guild_secrets
  SET discord_webhook_url = v_clean,
      updated_at = NOW()
  WHERE plan_id = 'default';

  RETURN v_clean IS NOT NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.post_discord_webhook(
  p_plan_id TEXT,
  p_passcode TEXT,
  p_payload JSONB
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, net
AS $$
DECLARE
  v_url TEXT;
  v_req_id BIGINT;
BEGIN
  PERFORM public._assert_officer_passcode('default', p_passcode);

  SELECT discord_webhook_url INTO v_url
  FROM public.guild_secrets
  WHERE plan_id = 'default';

  IF v_url IS NULL OR length(trim(v_url)) = 0 THEN
    RAISE EXCEPTION 'No Discord webhook URL configured in Officer Settings';
  END IF;

  IF v_url !~ '^https://(discord|discordapp)\.com/api/webhooks/' THEN
    RAISE EXCEPTION 'Stored webhook URL is invalid';
  END IF;

  SELECT net.http_post(
    url := v_url,
    body := COALESCE(p_payload, '{}'::jsonb),
    headers := '{"Content-Type": "application/json"}'::jsonb
  )
  INTO v_req_id;

  RETURN v_req_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.save_softres_config(
  p_plan_id TEXT,
  p_passcode TEXT,
  p_officer_name TEXT,
  p_softres_config JSONB
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  PERFORM public._assert_officer_passcode('default', p_passcode);

  UPDATE public.raid_plans
  SET softres_config = COALESCE(p_softres_config, '{}'::jsonb),
      updated_by = COALESCE(NULLIF(trim(p_officer_name), ''), 'Officer'),
      updated_at = NOW()
  WHERE id = COALESCE(NULLIF(trim(p_plan_id), ''), 'default');
END;
$$;

GRANT EXECUTE ON FUNCTION public.verify_officer_passcode(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_officer_passcode(TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.has_discord_webhook(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_discord_webhook(TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.post_discord_webhook(TEXT, TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_raider(TEXT, TEXT, TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_raiders_bulk(TEXT, TEXT, TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_raider(TEXT, TEXT, TEXT, TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_raid_groups(TEXT, TEXT, TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_raid_draft(TEXT, TEXT, TEXT, JSONB, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_plan_config(TEXT, TEXT, TEXT, INTEGER, INTEGER, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_raid_preset(TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, JSONB, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rename_raid_preset(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_raid_preset(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.replace_entire_plan(TEXT, TEXT, TEXT, INTEGER, INTEGER, JSONB, JSONB, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.log_raid_history(TEXT, TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_raid_history(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_softres_config(TEXT, TEXT, TEXT, JSONB) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
