-- ============================================================================
-- Multi-Guild Support (Option A: Admin-Provisioned Guilds via SQL Editor)
-- ============================================================================
-- Migrates existing <Smilers> rows safely under guild_id = 'smilers'.
-- To create a new guild from Supabase SQL Editor:
--   SELECT public.provision_guild('otherguild', '<Other Guild>', 'GuildPass123!');

-- 1. Guilds Table & Seed -----------------------------------------------------

CREATE TABLE IF NOT EXISTS public.guilds (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  server_name TEXT NOT NULL DEFAULT 'WoW: Forever',
  default_plan_id TEXT NOT NULL DEFAULT 'default',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.guilds (id, name, server_name, default_plan_id)
VALUES ('smilers', '<Smilers>', 'WoW: Forever', 'default')
ON CONFLICT (id) DO NOTHING;

GRANT SELECT ON public.guilds TO anon, authenticated;
ALTER TABLE public.guilds ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read guilds" ON public.guilds;
CREATE POLICY "Public read guilds" ON public.guilds
  FOR SELECT TO anon, authenticated USING (true);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'guilds'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.guilds;
  END IF;
END $$;

-- 2. Add guild_id Across All Tenant Tables -----------------------------------

ALTER TABLE public.guild_secrets
  ADD COLUMN IF NOT EXISTS guild_id TEXT NOT NULL DEFAULT 'smilers' REFERENCES public.guilds(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX IF NOT EXISTS idx_guild_secrets_guild_id ON public.guild_secrets(guild_id);

ALTER TABLE public.raid_plans
  ADD COLUMN IF NOT EXISTS guild_id TEXT NOT NULL DEFAULT 'smilers' REFERENCES public.guilds(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_raid_plans_guild_id ON public.raid_plans(guild_id, sort_order);

ALTER TABLE public.raiders
  ADD COLUMN IF NOT EXISTS guild_id TEXT NOT NULL DEFAULT 'smilers' REFERENCES public.guilds(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_raiders_guild_id ON public.raiders(guild_id, created_at);

ALTER TABLE public.raid_groups
  ADD COLUMN IF NOT EXISTS guild_id TEXT NOT NULL DEFAULT 'smilers' REFERENCES public.guilds(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_raid_groups_guild_id ON public.raid_groups(guild_id, plan_id, position);

ALTER TABLE public.raid_history
  ADD COLUMN IF NOT EXISTS guild_id TEXT NOT NULL DEFAULT 'smilers' REFERENCES public.guilds(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_raid_history_guild_logged_at ON public.raid_history(guild_id, logged_at DESC);

-- 3. Drop Old Function Signatures Where Parameter List Changed ---------------

DROP FUNCTION IF EXISTS public._assert_officer_passcode(TEXT, TEXT);
DROP FUNCTION IF EXISTS public.verify_officer_passcode(TEXT, TEXT);
DROP FUNCTION IF EXISTS public.set_officer_passcode(TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.upsert_raider(TEXT, TEXT, TEXT, JSONB);
DROP FUNCTION IF EXISTS public.upsert_raiders_bulk(TEXT, TEXT, TEXT, JSONB);
DROP FUNCTION IF EXISTS public.delete_raider(TEXT, TEXT, TEXT, TEXT, JSONB);
DROP FUNCTION IF EXISTS public.save_raid_groups(TEXT, TEXT, TEXT, JSONB);
DROP FUNCTION IF EXISTS public.save_raid_draft(TEXT, TEXT, TEXT, JSONB, JSONB);
DROP FUNCTION IF EXISTS public.update_plan_config(TEXT, TEXT, TEXT, INTEGER, INTEGER, JSONB);
DROP FUNCTION IF EXISTS public.create_raid_preset(TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, JSONB, JSONB);
DROP FUNCTION IF EXISTS public.rename_raid_preset(TEXT, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.delete_raid_preset(TEXT, TEXT);
DROP FUNCTION IF EXISTS public.replace_entire_plan(TEXT, TEXT, TEXT, INTEGER, INTEGER, JSONB, JSONB, JSONB);
DROP FUNCTION IF EXISTS public.log_raid_history(TEXT, TEXT, JSONB);
DROP FUNCTION IF EXISTS public.delete_raid_history(TEXT, TEXT);
DROP FUNCTION IF EXISTS public.has_discord_webhook(TEXT);
DROP FUNCTION IF EXISTS public.set_discord_webhook(TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.post_discord_webhook(TEXT, TEXT, JSONB);
DROP FUNCTION IF EXISTS public.save_softres_config(TEXT, TEXT, TEXT, JSONB);

-- 4. Guild-Isolated Officer Auth & Provisioning RPCs -------------------------

CREATE OR REPLACE FUNCTION public._assert_officer_passcode(
  p_guild_id TEXT,
  p_passcode TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_hash TEXT;
BEGIN
  SELECT passcode_hash INTO v_hash
  FROM public.guild_secrets
  WHERE guild_id = v_guild_id
  LIMIT 1;

  IF v_hash IS NULL THEN
    RAISE EXCEPTION 'Guild secrets not configured for guild "%"', v_guild_id;
  END IF;

  IF p_passcode IS NULL OR extensions.crypt(p_passcode, v_hash) <> v_hash THEN
    RAISE EXCEPTION 'Invalid officer passcode';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.verify_officer_passcode(
  p_guild_id TEXT,
  p_passcode TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_hash TEXT;
BEGIN
  SELECT passcode_hash INTO v_hash
  FROM public.guild_secrets
  WHERE guild_id = v_guild_id
  LIMIT 1;

  IF v_hash IS NULL OR p_passcode IS NULL THEN
    RETURN FALSE;
  END IF;

  RETURN extensions.crypt(p_passcode, v_hash) = v_hash;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_officer_passcode(
  p_guild_id TEXT,
  p_current_passcode TEXT,
  p_new_passcode TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_current_passcode);

  IF p_new_passcode IS NULL OR length(trim(p_new_passcode)) < 4 THEN
    RAISE EXCEPTION 'New passcode must be at least 4 characters';
  END IF;

  UPDATE public.guild_secrets
  SET passcode_hash = extensions.crypt(p_new_passcode, extensions.gen_salt('bf')),
      updated_at = NOW()
  WHERE guild_id = v_guild_id;

  RETURN TRUE;
END;
$$;

-- Option A Admin-Only Provisioning (ONLY callable from Supabase SQL Editor / service_role)
CREATE OR REPLACE FUNCTION public.provision_guild(
  p_guild_id TEXT,
  p_name TEXT,
  p_passcode TEXT,
  p_server_name TEXT DEFAULT 'WoW: Forever'
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_slug TEXT := regexp_replace(lower(trim(COALESCE(p_guild_id, ''))), '[^a-z0-9_-]', '', 'g');
  v_name TEXT := NULLIF(trim(COALESCE(p_name, '')), '');
  v_server TEXT := COALESCE(NULLIF(trim(p_server_name), ''), 'WoW: Forever');
  v_plan_id TEXT;
BEGIN
  IF length(v_slug) < 2 THEN
    RAISE EXCEPTION 'Guild ID slug must be at least 2 characters (a-z, 0-9, -, _)';
  END IF;
  IF v_name IS NULL THEN
    RAISE EXCEPTION 'Guild display name is required';
  END IF;
  IF p_passcode IS NULL OR length(trim(p_passcode)) < 4 THEN
    RAISE EXCEPTION 'Initial officer passcode must be at least 4 characters';
  END IF;

  v_plan_id := CASE WHEN v_slug = 'smilers' THEN 'default' ELSE 'plan_' || v_slug || '_default' END;

  INSERT INTO public.guilds (id, name, server_name, default_plan_id)
  VALUES (v_slug, v_name, v_server, v_plan_id)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.raid_plans (id, guild_id, name, sort_order, raid_size, group_count, updated_by)
  VALUES (v_plan_id, v_slug, 'Main Raid', 0, 10, 2, 'Setup')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.guild_secrets (plan_id, guild_id, passcode_hash)
  VALUES (v_plan_id, v_slug, extensions.crypt(p_passcode, extensions.gen_salt('bf')))
  ON CONFLICT (plan_id) DO NOTHING;

  INSERT INTO public.raid_groups (id, guild_id, plan_id, position, name, slots)
  VALUES
    ('raid_' || v_slug || '_1', v_slug, v_plan_id, 0, 'Raid 1', '[null,null,null,null,null,null,null,null,null,null]'::jsonb),
    ('raid_' || v_slug || '_2', v_slug, v_plan_id, 1, 'Raid 2', '[null,null,null,null,null,null,null,null,null,null]'::jsonb)
  ON CONFLICT (id) DO NOTHING;

  RETURN v_slug;
END;
$$;

REVOKE ALL ON FUNCTION public.provision_guild(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.update_guild_profile(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_name TEXT,
  p_server_name TEXT DEFAULT 'WoW: Forever'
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

  UPDATE public.guilds
  SET name = COALESCE(NULLIF(trim(p_name), ''), name),
      server_name = COALESCE(NULLIF(trim(p_server_name), ''), server_name),
      updated_at = NOW()
  WHERE id = v_guild_id;
END;
$$;

-- 5. Guild-Isolated Data RPCs ------------------------------------------------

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
    id, guild_id, plan_id, name, class_id, spec_id, flex_spec_id, flex_in_sizes, status, ony_attuned, main_id, note, updated_at
  )
  VALUES (
    p_raider->>'id',
    v_guild_id,
    COALESCE(NULLIF(trim(p_plan_id), ''), 'default'),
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
      id, guild_id, plan_id, name, class_id, spec_id, flex_spec_id, flex_in_sizes, status, ony_attuned, main_id, note, updated_at
    )
    VALUES (
      v_item->>'id',
      v_guild_id,
      COALESCE(NULLIF(trim(p_plan_id), ''), 'default'),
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
      updated_at = NOW()
    WHERE public.raiders.guild_id = v_guild_id;
  END LOOP;

  UPDATE public.raid_plans
  SET updated_by = COALESCE(NULLIF(trim(p_officer_name), ''), 'Officer'),
      updated_at = NOW()
  WHERE id = p_plan_id AND guild_id = v_guild_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_raider(
  p_guild_id TEXT,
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
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  UPDATE public.raiders
  SET main_id = NULL,
      updated_at = NOW()
  WHERE guild_id = v_guild_id AND main_id = p_raider_id;

  DELETE FROM public.raiders
  WHERE id = p_raider_id AND guild_id = v_guild_id;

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
  WHERE guild_id = v_guild_id AND slots @> to_jsonb(ARRAY[p_raider_id]);

  UPDATE public.raid_plans
  SET bench_ids = COALESCE(bench_ids, '[]'::jsonb) - p_raider_id,
      updated_at = NOW()
  WHERE guild_id = v_guild_id AND COALESCE(bench_ids, '[]'::jsonb) ? p_raider_id;

  UPDATE public.raid_plans
  SET updated_by = COALESCE(NULLIF(trim(p_officer_name), ''), 'Officer'),
      updated_at = NOW()
  WHERE id = p_plan_id AND guild_id = v_guild_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.save_raid_draft(
  p_guild_id TEXT,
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
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_grp JSONB;
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  FOR v_grp IN SELECT * FROM jsonb_array_elements(COALESCE(p_groups, '[]'::jsonb))
  LOOP
    INSERT INTO public.raid_groups (id, guild_id, plan_id, position, name, slots, updated_at)
    VALUES (
      v_grp->>'id',
      v_guild_id,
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
      updated_at = NOW()
    WHERE public.raid_groups.guild_id = v_guild_id;
  END LOOP;

  UPDATE public.raid_plans
  SET bench_ids = COALESCE(p_bench_ids, '[]'::jsonb),
      updated_by = COALESCE(NULLIF(trim(p_officer_name), ''), 'Officer'),
      updated_at = NOW()
  WHERE id = p_plan_id AND guild_id = v_guild_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.save_raid_groups(
  p_guild_id TEXT,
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
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_grp JSONB;
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  FOR v_grp IN SELECT * FROM jsonb_array_elements(p_groups)
  LOOP
    INSERT INTO public.raid_groups (id, guild_id, plan_id, position, name, slots, updated_at)
    VALUES (
      v_grp->>'id',
      v_guild_id,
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
      updated_at = NOW()
    WHERE public.raid_groups.guild_id = v_guild_id;
  END LOOP;

  UPDATE public.raid_plans
  SET updated_by = COALESCE(NULLIF(trim(p_officer_name), ''), 'Officer'),
      updated_at = NOW()
  WHERE id = p_plan_id AND guild_id = v_guild_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_plan_config(
  p_guild_id TEXT,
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
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_grp JSONB;
  v_keep_ids TEXT[];
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  SELECT ARRAY(SELECT elem->>'id' FROM jsonb_array_elements(p_groups) AS elem)
  INTO v_keep_ids;

  DELETE FROM public.raid_groups
  WHERE guild_id = v_guild_id
    AND plan_id = p_plan_id
    AND NOT (id = ANY(COALESCE(v_keep_ids, ARRAY[]::TEXT[])));

  FOR v_grp IN SELECT * FROM jsonb_array_elements(p_groups)
  LOOP
    INSERT INTO public.raid_groups (id, guild_id, plan_id, position, name, slots, updated_at)
    VALUES (
      v_grp->>'id',
      v_guild_id,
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
      updated_at = NOW()
    WHERE public.raid_groups.guild_id = v_guild_id;
  END LOOP;

  UPDATE public.raid_plans
  SET raid_size = p_raid_size,
      group_count = p_group_count,
      updated_by = COALESCE(NULLIF(trim(p_officer_name), ''), 'Officer'),
      updated_at = NOW()
  WHERE id = p_plan_id AND guild_id = v_guild_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_raid_preset(
  p_guild_id TEXT,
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
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_grp JSONB;
  v_next_order INTEGER;
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  SELECT COALESCE(MAX(sort_order), 0) + 1 INTO v_next_order
  FROM public.raid_plans
  WHERE guild_id = v_guild_id;

  INSERT INTO public.raid_plans (id, guild_id, name, sort_order, raid_size, group_count, bench_ids, updated_by, updated_at)
  VALUES (
    p_new_plan_id,
    v_guild_id,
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
    INSERT INTO public.raid_groups (id, guild_id, plan_id, position, name, slots, updated_at)
    VALUES (
      v_grp->>'id',
      v_guild_id,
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
  p_guild_id TEXT,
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
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  UPDATE public.raid_plans
  SET name = COALESCE(NULLIF(trim(p_name), ''), name),
      updated_by = COALESCE(NULLIF(trim(p_officer_name), ''), 'Officer'),
      updated_at = NOW()
  WHERE id = p_plan_id AND guild_id = v_guild_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_raid_preset(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_plan_id TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_default_plan_id TEXT;
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  SELECT default_plan_id INTO v_default_plan_id FROM public.guilds WHERE id = v_guild_id;
  IF p_plan_id = v_default_plan_id THEN
    RAISE EXCEPTION 'Cannot delete the default raid plan';
  END IF;

  DELETE FROM public.raid_plans WHERE id = p_plan_id AND guild_id = v_guild_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.replace_entire_plan(
  p_guild_id TEXT,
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
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_plan_id TEXT;
  v_item JSONB;
  v_grp JSONB;
  v_flex_sizes INTEGER[];
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  SELECT id INTO v_plan_id
  FROM public.raid_plans
  WHERE id = p_plan_id AND guild_id = v_guild_id
  LIMIT 1;

  IF v_plan_id IS NULL THEN
    SELECT default_plan_id INTO v_plan_id
    FROM public.guilds
    WHERE id = v_guild_id;
  END IF;

  DELETE FROM public.raiders WHERE guild_id = v_guild_id;
  DELETE FROM public.raid_groups WHERE guild_id = v_guild_id AND plan_id = v_plan_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_raiders)
  LOOP
    IF v_item ? 'flexInSizes' AND jsonb_typeof(v_item->'flexInSizes') = 'array' THEN
      SELECT ARRAY(SELECT jsonb_array_elements_text(v_item->'flexInSizes')::INTEGER)
      INTO v_flex_sizes;
    ELSE
      v_flex_sizes := NULL;
    END IF;

    INSERT INTO public.raiders (
      id, guild_id, plan_id, name, class_id, spec_id, flex_spec_id, flex_in_sizes, status, ony_attuned, main_id, note, updated_at
    )
    VALUES (
      v_item->>'id',
      v_guild_id,
      v_plan_id,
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
    INSERT INTO public.raid_groups (id, guild_id, plan_id, position, name, slots, updated_at)
    VALUES (
      v_grp->>'id',
      v_guild_id,
      v_plan_id,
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
  WHERE id = v_plan_id AND guild_id = v_guild_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.log_raid_history(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_officer_name TEXT,
  p_entry JSONB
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

  INSERT INTO public.raid_history (
    id, guild_id, preset_id, preset_name, raid_size, raids, bench_ids, logged_by, logged_at
  )
  VALUES (
    p_entry->>'id',
    v_guild_id,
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
    logged_at = EXCLUDED.logged_at
  WHERE public.raid_history.guild_id = v_guild_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_raid_history(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_entry_id TEXT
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
  DELETE FROM public.raid_history WHERE id = p_entry_id AND guild_id = v_guild_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.has_discord_webhook(
  p_guild_id TEXT DEFAULT 'smilers'
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_url TEXT;
BEGIN
  SELECT discord_webhook_url INTO v_url
  FROM public.guild_secrets
  WHERE guild_id = v_guild_id
  LIMIT 1;

  RETURN COALESCE(length(trim(v_url)) > 0, FALSE);
END;
$$;

CREATE OR REPLACE FUNCTION public.set_discord_webhook(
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
  v_clean TEXT;
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  v_clean := NULLIF(trim(COALESCE(p_webhook_url, '')), '');

  IF v_clean IS NOT NULL AND v_clean !~ '^https://(discord|discordapp)\.com/api/webhooks/' THEN
    RAISE EXCEPTION 'Webhook URL must start with https://discord.com/api/webhooks/';
  END IF;

  UPDATE public.guild_secrets
  SET discord_webhook_url = v_clean,
      updated_at = NOW()
  WHERE guild_id = v_guild_id;

  RETURN v_clean IS NOT NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.post_discord_webhook(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_payload JSONB
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, net
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_url TEXT;
  v_req_id BIGINT;
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  SELECT discord_webhook_url INTO v_url
  FROM public.guild_secrets
  WHERE guild_id = v_guild_id
  LIMIT 1;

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
  p_guild_id TEXT,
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
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  UPDATE public.raid_plans
  SET softres_config = COALESCE(p_softres_config, '{}'::jsonb),
      updated_by = COALESCE(NULLIF(trim(p_officer_name), ''), 'Officer'),
      updated_at = NOW()
  WHERE id = p_plan_id AND guild_id = v_guild_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.verify_officer_passcode(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_officer_passcode(TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_guild_profile(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.has_discord_webhook(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_discord_webhook(TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.post_discord_webhook(TEXT, TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_raider(TEXT, TEXT, TEXT, TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_raiders_bulk(TEXT, TEXT, TEXT, TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_raider(TEXT, TEXT, TEXT, TEXT, TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_raid_groups(TEXT, TEXT, TEXT, TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_raid_draft(TEXT, TEXT, TEXT, TEXT, JSONB, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_plan_config(TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_raid_preset(TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, JSONB, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rename_raid_preset(TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_raid_preset(TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.replace_entire_plan(TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, JSONB, JSONB, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.log_raid_history(TEXT, TEXT, TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_raid_history(TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_softres_config(TEXT, TEXT, TEXT, TEXT, JSONB) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
