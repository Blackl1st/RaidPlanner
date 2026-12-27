-- ============================================================================
-- WoW: Forever Raid Planner — Multi-Guild Supabase Schema, RLS & Officer RPCs
-- ============================================================================
-- Safe to re-run on an existing database.
-- Run this in your Supabase Dashboard -> SQL Editor.
--
-- To add a new guild (Option A admin-provisioned):
--   SELECT public.provision_guild('otherguild', '<Other Guild>', 'GuildPass123!');

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

-- 1. Tables & Safe Column Migrations -----------------------------------------

CREATE TABLE IF NOT EXISTS public.guilds (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  server_name TEXT NOT NULL DEFAULT 'WoW: Forever',
  default_plan_id TEXT NOT NULL DEFAULT 'default',
  hide_draft_public BOOLEAN NOT NULL DEFAULT FALSE,
  enable_softres BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.guilds ADD COLUMN IF NOT EXISTS hide_draft_public BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.guilds ADD COLUMN IF NOT EXISTS enable_softres BOOLEAN NOT NULL DEFAULT TRUE;

INSERT INTO public.guilds (id, name, server_name, default_plan_id)
VALUES ('smilers', '<Smilers>', 'WoW: Forever', 'default')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.raid_plans (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL DEFAULT 'smilers' REFERENCES public.guilds(id) ON DELETE CASCADE,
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

ALTER TABLE public.raid_plans ADD COLUMN IF NOT EXISTS guild_id TEXT NOT NULL DEFAULT 'smilers' REFERENCES public.guilds(id) ON DELETE CASCADE;
ALTER TABLE public.raid_plans ADD COLUMN IF NOT EXISTS name TEXT NOT NULL DEFAULT 'Main Raid';
ALTER TABLE public.raid_plans ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.raid_plans ADD COLUMN IF NOT EXISTS bench_ids JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.raid_plans ADD COLUMN IF NOT EXISTS softres_config JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.raid_plans ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
CREATE INDEX IF NOT EXISTS idx_raid_plans_guild_id ON public.raid_plans(guild_id, sort_order);

CREATE TABLE IF NOT EXISTS public.guild_secrets (
  plan_id TEXT PRIMARY KEY REFERENCES public.raid_plans(id) ON DELETE CASCADE,
  guild_id TEXT NOT NULL DEFAULT 'smilers' REFERENCES public.guilds(id) ON DELETE CASCADE,
  passcode_hash TEXT NOT NULL,
  discord_webhook_url TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.guild_secrets ADD COLUMN IF NOT EXISTS guild_id TEXT NOT NULL DEFAULT 'smilers' REFERENCES public.guilds(id) ON DELETE CASCADE;
ALTER TABLE public.guild_secrets ADD COLUMN IF NOT EXISTS discord_webhook_url TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_guild_secrets_guild_id ON public.guild_secrets(guild_id);

CREATE TABLE IF NOT EXISTS public.raiders (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL DEFAULT 'smilers' REFERENCES public.guilds(id) ON DELETE CASCADE,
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

ALTER TABLE public.raiders ADD COLUMN IF NOT EXISTS guild_id TEXT NOT NULL DEFAULT 'smilers' REFERENCES public.guilds(id) ON DELETE CASCADE;
ALTER TABLE public.raiders ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'confirmed';
ALTER TABLE public.raiders ADD COLUMN IF NOT EXISTS ony_attuned BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.raiders ADD COLUMN IF NOT EXISTS main_id TEXT;
CREATE INDEX IF NOT EXISTS idx_raiders_plan_id ON public.raiders(plan_id);
CREATE INDEX IF NOT EXISTS idx_raiders_guild_id ON public.raiders(guild_id, created_at);

CREATE TABLE IF NOT EXISTS public.raid_groups (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL DEFAULT 'smilers' REFERENCES public.guilds(id) ON DELETE CASCADE,
  plan_id TEXT NOT NULL REFERENCES public.raid_plans(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  name TEXT NOT NULL,
  slots JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.raid_groups ADD COLUMN IF NOT EXISTS guild_id TEXT NOT NULL DEFAULT 'smilers' REFERENCES public.guilds(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_raid_groups_plan_id ON public.raid_groups(plan_id, position);
CREATE INDEX IF NOT EXISTS idx_raid_groups_guild_id ON public.raid_groups(guild_id, plan_id, position);

CREATE TABLE IF NOT EXISTS public.raid_history (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL DEFAULT 'smilers' REFERENCES public.guilds(id) ON DELETE CASCADE,
  preset_id TEXT NOT NULL DEFAULT 'default',
  preset_name TEXT NOT NULL DEFAULT 'Main Raid',
  raid_size INTEGER NOT NULL DEFAULT 10,
  raids JSONB NOT NULL DEFAULT '[]'::jsonb,
  bench_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  logged_by TEXT NOT NULL DEFAULT 'Officer',
  logged_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.raid_history ADD COLUMN IF NOT EXISTS guild_id TEXT NOT NULL DEFAULT 'smilers' REFERENCES public.guilds(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_raid_history_logged_at ON public.raid_history(logged_at DESC);
CREATE INDEX IF NOT EXISTS idx_raid_history_guild_logged_at ON public.raid_history(guild_id, logged_at DESC);

-- 2. Default <Smilers> Plan Seed ---------------------------------------------

INSERT INTO public.raid_plans (id, guild_id, name, sort_order, raid_size, group_count, updated_by)
VALUES ('default', 'smilers', 'Main Raid', 0, 10, 2, 'Setup')
ON CONFLICT (id) DO NOTHING;

-- CHANGE 'ChangeMe123!' if you haven't set your officer passcode yet:
INSERT INTO public.guild_secrets (plan_id, guild_id, passcode_hash)
VALUES ('default', 'smilers', extensions.crypt('ChangeMe123!', extensions.gen_salt('bf')))
ON CONFLICT (plan_id) DO NOTHING;

INSERT INTO public.raid_groups (id, guild_id, plan_id, position, name, slots)
VALUES
  ('raid_default_1', 'smilers', 'default', 0, 'Raid 1', '[null,null,null,null,null,null,null,null,null,null]'::jsonb),
  ('raid_default_2', 'smilers', 'default', 1, 'Raid 2', '[null,null,null,null,null,null,null,null,null,null]'::jsonb)
ON CONFLICT (id) DO NOTHING;

-- 3. Row-Level Security (Read-Only for Public, Writes Only via Officer RPCs) -

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON public.guilds, public.raid_plans, public.raiders, public.raid_groups, public.raid_history TO anon, authenticated;

ALTER TABLE public.guilds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.raid_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guild_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.raiders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.raid_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.raid_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read guilds" ON public.guilds;
CREATE POLICY "Public read guilds" ON public.guilds
  FOR SELECT TO anon, authenticated USING (true);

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
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'guilds'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.guilds;
  END IF;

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

-- 5. Clean Legacy Single-Guild Signatures ------------------------------------

DROP FUNCTION IF EXISTS public._assert_officer_passcode(TEXT, TEXT);
DROP FUNCTION IF EXISTS public.verify_officer_passcode(TEXT, TEXT);
DROP FUNCTION IF EXISTS public.set_officer_passcode(TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.update_guild_profile(TEXT, TEXT, TEXT, TEXT);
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

-- 6. Multi-Guild Auth, Provisioning & Data RPCs ------------------------------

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
  v_auth_mode TEXT;
  v_hash TEXT;
BEGIN
  SELECT COALESCE(g.auth_mode, 'passcode')
  INTO v_auth_mode
  FROM public.guilds g
  WHERE g.id = v_guild_id;

  v_auth_mode := COALESCE(v_auth_mode, 'passcode');

  IF v_auth_mode IN ('hybrid', 'bnet')
     AND auth.uid() IS NOT NULL
     AND public._is_bnet_officer(v_guild_id, auth.uid()) THEN
    RETURN;
  END IF;

  IF v_auth_mode = 'bnet' THEN
    RAISE EXCEPTION 'Battle.net officer verification required (passcode editing is disabled for this guild)';
  END IF;

  SELECT passcode_hash INTO v_hash
  FROM public.guild_secrets
  WHERE guild_id = v_guild_id
  LIMIT 1;

  IF v_hash IS NULL THEN
    RAISE EXCEPTION 'Guild secrets not configured for guild "%"', v_guild_id;
  END IF;

  IF p_passcode IS NULL OR length(p_passcode) = 0 THEN
    IF v_auth_mode = 'hybrid' THEN
      RAISE EXCEPTION 'Officer authorization required — sign in with Battle.net or enter the officer passcode';
    END IF;
    RAISE EXCEPTION 'Invalid officer passcode';
  END IF;

  IF extensions.crypt(p_passcode, v_hash) <> v_hash THEN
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
  p_server_name TEXT DEFAULT 'WoW: Forever',
  p_hide_draft_public BOOLEAN DEFAULT NULL,
  p_enable_softres BOOLEAN DEFAULT NULL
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
      hide_draft_public = COALESCE(p_hide_draft_public, hide_draft_public),
      enable_softres = COALESCE(p_enable_softres, enable_softres),
      updated_at = NOW()
  WHERE id = v_guild_id;
END;
$$;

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
GRANT EXECUTE ON FUNCTION public.update_guild_profile(TEXT, TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN) TO anon, authenticated;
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

-- 7. Phase 1: Additive Battle.net OAuth & Guild Roster Sync Schema -----------
-- Keeps auth_mode = 'passcode' by default so existing passcode flows remain
-- untouched until a guild explicitly opts into 'hybrid' or 'bnet'.

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS auth_mode TEXT NOT NULL DEFAULT 'passcode';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'guilds_auth_mode_check' AND conrelid = 'public.guilds'::regclass
  ) THEN
    ALTER TABLE public.guilds
      ADD CONSTRAINT guilds_auth_mode_check CHECK (auth_mode IN ('passcode', 'hybrid', 'bnet'));
  END IF;
END $$;

ALTER TABLE public.guilds ADD COLUMN IF NOT EXISTS bnet_region TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'guilds_bnet_region_check' AND conrelid = 'public.guilds'::regclass
  ) THEN
    ALTER TABLE public.guilds
      ADD CONSTRAINT guilds_bnet_region_check CHECK (bnet_region IS NULL OR bnet_region IN ('us', 'eu', 'kr', 'tw'));
  END IF;
END $$;

ALTER TABLE public.guilds ADD COLUMN IF NOT EXISTS bnet_namespace TEXT;
ALTER TABLE public.guilds ADD COLUMN IF NOT EXISTS bnet_guild_slug TEXT;
ALTER TABLE public.guilds ADD COLUMN IF NOT EXISTS bnet_guild_id BIGINT;
ALTER TABLE public.guilds ADD COLUMN IF NOT EXISTS bnet_officer_ranks INTEGER[] NOT NULL DEFAULT ARRAY[0, 1]::INTEGER[];
ALTER TABLE public.guilds ADD COLUMN IF NOT EXISTS bnet_import_ranks INTEGER[] NOT NULL DEFAULT ARRAY[0, 1, 3]::INTEGER[];
ALTER TABLE public.guilds ADD COLUMN IF NOT EXISTS bnet_min_level INTEGER NOT NULL DEFAULT 60;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'guilds_bnet_min_level_check' AND conrelid = 'public.guilds'::regclass
  ) THEN
    ALTER TABLE public.guilds
      ADD CONSTRAINT guilds_bnet_min_level_check CHECK (bnet_min_level BETWEEN 1 AND 60);
  END IF;
END $$;

ALTER TABLE public.guilds ADD COLUMN IF NOT EXISTS bnet_rank_labels JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.guilds ADD COLUMN IF NOT EXISTS bnet_last_synced_at TIMESTAMPTZ;

ALTER TABLE public.guild_secrets
  ADD COLUMN IF NOT EXISTS bnet_officer_whitelist TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

UPDATE public.guilds
SET bnet_region = 'us',
    bnet_namespace = 'profile-forever-us',
    bnet_guild_slug = 'smilers',
    bnet_guild_id = 33645,
    bnet_rank_labels = CASE
      WHEN bnet_rank_labels = '{}'::jsonb THEN '{"0":"Guild Master","1":"Officer","3":"Raider"}'::jsonb
      ELSE bnet_rank_labels
    END
WHERE id = 'smilers'
  AND bnet_guild_slug IS NULL;

ALTER TABLE public.raiders ADD COLUMN IF NOT EXISTS bnet_character_id BIGINT;
ALTER TABLE public.raiders ADD COLUMN IF NOT EXISTS bnet_character_slug TEXT;
ALTER TABLE public.raiders ADD COLUMN IF NOT EXISTS bnet_guild_rank INTEGER;
ALTER TABLE public.raiders ADD COLUMN IF NOT EXISTS bnet_level INTEGER;
ALTER TABLE public.raiders ADD COLUMN IF NOT EXISTS bnet_synced_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS idx_raiders_guild_plan_bnet_char
  ON public.raiders(guild_id, plan_id, bnet_character_id)
  WHERE bnet_character_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.bnet_guild_roster (
  guild_id TEXT NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  bnet_character_id BIGINT NOT NULL,
  character_slug TEXT NOT NULL,
  name TEXT NOT NULL,
  surname TEXT,
  display_name TEXT NOT NULL,
  level INTEGER NOT NULL DEFAULT 1,
  playable_class_id INTEGER NOT NULL,
  playable_race_id INTEGER,
  faction TEXT,
  guild_rank INTEGER NOT NULL,
  in_guild BOOLEAN NOT NULL DEFAULT TRUE,
  last_synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (guild_id, bnet_character_id)
);

CREATE INDEX IF NOT EXISTS idx_bnet_guild_roster_slug
  ON public.bnet_guild_roster(guild_id, character_slug);

CREATE INDEX IF NOT EXISTS idx_bnet_guild_roster_rank
  ON public.bnet_guild_roster(guild_id, in_guild, guild_rank);

CREATE TABLE IF NOT EXISTS public.user_bnet_links (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  bnet_account_id BIGINT UNIQUE NOT NULL,
  battletag TEXT NOT NULL,
  region TEXT NOT NULL DEFAULT 'us',
  last_synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT user_bnet_links_region_check CHECK (region IN ('us', 'eu', 'kr', 'tw'))
);

CREATE TABLE IF NOT EXISTS public.user_bnet_characters (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  bnet_character_id BIGINT NOT NULL,
  region TEXT NOT NULL DEFAULT 'us',
  namespace TEXT NOT NULL DEFAULT 'profile-forever-us',
  character_slug TEXT NOT NULL,
  name TEXT NOT NULL,
  surname TEXT,
  display_name TEXT NOT NULL,
  level INTEGER NOT NULL DEFAULT 1,
  playable_class_id INTEGER,
  playable_race_id INTEGER,
  faction TEXT,
  last_verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, bnet_character_id),
  CONSTRAINT user_bnet_characters_region_check CHECK (region IN ('us', 'eu', 'kr', 'tw'))
);

CREATE INDEX IF NOT EXISTS idx_user_bnet_characters_char_id
  ON public.user_bnet_characters(bnet_character_id);

CREATE INDEX IF NOT EXISTS idx_user_bnet_characters_slug
  ON public.user_bnet_characters(character_slug);

ALTER TABLE public.bnet_guild_roster ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_bnet_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_bnet_characters ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.user_bnet_links, public.user_bnet_characters TO authenticated;

REVOKE ALL ON public.bnet_guild_roster FROM anon, authenticated;
REVOKE ALL ON public.user_bnet_links FROM anon;
REVOKE ALL ON public.user_bnet_characters FROM anon;

DROP POLICY IF EXISTS "Users read own bnet link" ON public.user_bnet_links;
CREATE POLICY "Users read own bnet link" ON public.user_bnet_links
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users read own bnet characters" ON public.user_bnet_characters;
CREATE POLICY "Users read own bnet characters" ON public.user_bnet_characters
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public._is_bnet_officer(
  p_guild_id TEXT,
  p_user_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_officer_ranks INTEGER[];
  v_whitelist TEXT[];
  v_battletag TEXT;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT g.bnet_officer_ranks
  INTO v_officer_ranks
  FROM public.guilds g
  WHERE g.id = v_guild_id;

  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;

  SELECT gs.bnet_officer_whitelist
  INTO v_whitelist
  FROM public.guild_secrets gs
  WHERE gs.guild_id = v_guild_id
  LIMIT 1;

  SELECT l.battletag
  INTO v_battletag
  FROM public.user_bnet_links l
  WHERE l.user_id = p_user_id;

  IF v_battletag IS NULL THEN
    RETURN FALSE;
  END IF;

  IF v_whitelist IS NOT NULL AND EXISTS (
    SELECT 1
    FROM unnest(v_whitelist) AS w
    WHERE NULLIF(trim(w), '') IS NOT NULL
      AND lower(trim(w)) = lower(trim(v_battletag))
  ) THEN
    RETURN TRUE;
  END IF;

  IF v_whitelist IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.user_bnet_characters uc
    CROSS JOIN unnest(v_whitelist) AS w
    WHERE uc.user_id = p_user_id
      AND NULLIF(trim(w), '') IS NOT NULL
      AND lower(trim(w)) = lower(uc.character_slug)
  ) THEN
    RETURN TRUE;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.user_bnet_characters uc
    JOIN public.bnet_guild_roster gr
      ON gr.guild_id = v_guild_id
     AND gr.bnet_character_id = uc.bnet_character_id
     AND gr.in_guild = TRUE
    WHERE uc.user_id = p_user_id
      AND v_officer_ranks IS NOT NULL
      AND gr.guild_rank = ANY(v_officer_ranks)
  );
END;
$$;

REVOKE ALL ON FUNCTION public._is_bnet_officer(TEXT, UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_my_bnet_guild_status(
  p_guild_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_user_id UUID := auth.uid();
  v_auth_mode TEXT;
  v_link RECORD;
  v_matches JSONB;
BEGIN
  SELECT g.auth_mode
  INTO v_auth_mode
  FROM public.guilds g
  WHERE g.id = v_guild_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'guild_found', FALSE,
      'auth_mode', 'passcode',
      'linked', FALSE,
      'is_officer', FALSE,
      'matching_characters', '[]'::jsonb
    );
  END IF;

  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object(
      'guild_found', TRUE,
      'auth_mode', v_auth_mode,
      'linked', FALSE,
      'is_officer', FALSE,
      'matching_characters', '[]'::jsonb
    );
  END IF;

  SELECT l.battletag, l.region, l.last_synced_at
  INTO v_link
  FROM public.user_bnet_links l
  WHERE l.user_id = v_user_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'guild_found', TRUE,
      'auth_mode', v_auth_mode,
      'linked', FALSE,
      'is_officer', FALSE,
      'matching_characters', '[]'::jsonb
    );
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'bnet_character_id', gr.bnet_character_id,
        'character_slug', gr.character_slug,
        'display_name', gr.display_name,
        'level', gr.level,
        'playable_class_id', gr.playable_class_id,
        'guild_rank', gr.guild_rank
      )
      ORDER BY gr.guild_rank ASC, gr.level DESC, gr.display_name ASC
    ),
    '[]'::jsonb
  )
  INTO v_matches
  FROM public.user_bnet_characters uc
  JOIN public.bnet_guild_roster gr
    ON gr.guild_id = v_guild_id
   AND gr.bnet_character_id = uc.bnet_character_id
   AND gr.in_guild = TRUE
  WHERE uc.user_id = v_user_id;

  RETURN jsonb_build_object(
    'guild_found', TRUE,
    'auth_mode', v_auth_mode,
    'linked', TRUE,
    'battletag', v_link.battletag,
    'region', v_link.region,
    'last_synced_at', v_link.last_synced_at,
    'is_officer', public._is_bnet_officer(v_guild_id, v_user_id),
    'matching_characters', v_matches
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_bnet_guild_status(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_bnet_guild_status(TEXT) TO anon, authenticated;

-- Explicit service_role grants for Battle.net Edge Functions
GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT, UPDATE ON public.guilds TO service_role;
GRANT SELECT, UPDATE ON public.raid_plans TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.raiders TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.bnet_guild_roster TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.user_bnet_links TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_bnet_characters TO service_role;
GRANT EXECUTE ON FUNCTION public._is_bnet_officer(TEXT, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.verify_officer_passcode(TEXT, TEXT) TO service_role;

-- Phase 3: Guild Battle.net settings RPC (auth_mode, officer/import ranks, rank labels)
CREATE OR REPLACE FUNCTION public.update_guild_bnet_settings(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_auth_mode TEXT DEFAULT NULL,
  p_bnet_officer_ranks INTEGER[] DEFAULT NULL,
  p_bnet_import_ranks INTEGER[] DEFAULT NULL,
  p_bnet_min_level INTEGER DEFAULT NULL,
  p_bnet_rank_labels JSONB DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_next_mode TEXT;
  v_next_officer_ranks INTEGER[];
  v_roster_count INTEGER;
  v_caller_uid UUID := auth.uid();
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  IF p_auth_mode IS NOT NULL AND p_auth_mode NOT IN ('passcode', 'hybrid', 'bnet') THEN
    RAISE EXCEPTION 'Invalid auth_mode "%". Expected passcode, hybrid, or bnet.', p_auth_mode;
  END IF;

  IF p_bnet_min_level IS NOT NULL AND (p_bnet_min_level < 1 OR p_bnet_min_level > 60) THEN
    RAISE EXCEPTION 'Minimum level must be between 1 and 60.';
  END IF;

  SELECT
    COALESCE(p_auth_mode, g.auth_mode),
    COALESCE(p_bnet_officer_ranks, g.bnet_officer_ranks)
  INTO v_next_mode, v_next_officer_ranks
  FROM public.guilds g
  WHERE g.id = v_guild_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Guild "%" not found.', v_guild_id;
  END IF;

  IF v_next_mode = 'bnet' THEN
    IF v_next_officer_ranks IS NULL OR array_length(v_next_officer_ranks, 1) IS NULL THEN
      RAISE EXCEPTION 'Select at least one Officer Rank before enabling Battle.net-only mode.';
    END IF;

    SELECT COUNT(*)
    INTO v_roster_count
    FROM public.bnet_guild_roster gr
    WHERE gr.guild_id = v_guild_id
      AND gr.in_guild = TRUE
      AND gr.guild_rank = ANY(v_next_officer_ranks);

    IF v_roster_count = 0 THEN
      RAISE EXCEPTION 'Sync the Blizzard roster snapshot first (no active members found in selected Officer Ranks).';
    END IF;

    IF v_caller_uid IS NULL OR NOT public._is_bnet_officer(v_guild_id, v_caller_uid) THEN
      RAISE EXCEPTION 'Sign in as a Verified Battle.net Officer before disabling the officer passcode.';
    END IF;
  END IF;

  UPDATE public.guilds
  SET auth_mode = COALESCE(p_auth_mode, auth_mode),
      bnet_officer_ranks = COALESCE(p_bnet_officer_ranks, bnet_officer_ranks),
      bnet_import_ranks = COALESCE(p_bnet_import_ranks, bnet_import_ranks),
      bnet_min_level = COALESCE(p_bnet_min_level, bnet_min_level),
      bnet_rank_labels = COALESCE(p_bnet_rank_labels, bnet_rank_labels),
      updated_at = NOW()
  WHERE id = v_guild_id;
END;
$$;

REVOKE ALL ON FUNCTION public.update_guild_bnet_settings(TEXT, TEXT, TEXT, INTEGER[], INTEGER[], INTEGER, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_guild_bnet_settings(TEXT, TEXT, TEXT, INTEGER[], INTEGER[], INTEGER, JSONB) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
