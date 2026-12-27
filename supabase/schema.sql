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

-- ============================================================================
-- Desktop Companion: Per-Guild Sync Token (SHA-256 hashed in guild_secrets)
-- ============================================================================
-- Zero-downtime additive migration:
--   - Stores ONLY a SHA-256 hash of the sync token (never plaintext).
--   - Officers generate/rotate/revoke tokens via Hybrid BNet OR Passcode.
--   - Desktop app sends X-Guild-Sync-Token to the gargul-sync Edge Function.
-- Safe to re-run (idempotent).

ALTER TABLE public.guild_secrets
  ADD COLUMN IF NOT EXISTS sync_token_hash TEXT;

ALTER TABLE public.guild_secrets
  ADD COLUMN IF NOT EXISTS sync_token_created_at TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION public.has_guild_sync_token(
  p_guild_id TEXT DEFAULT 'smilers'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_has BOOLEAN := FALSE;
  v_created TIMESTAMPTZ := NULL;
BEGIN
  SELECT (sync_token_hash IS NOT NULL AND length(sync_token_hash) > 0),
         sync_token_created_at
  INTO v_has, v_created
  FROM public.guild_secrets
  WHERE guild_id = v_guild_id
  LIMIT 1;

  RETURN jsonb_build_object(
    'configured', COALESCE(v_has, FALSE),
    'created_at', v_created
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_guild_sync_token(
  p_guild_id TEXT,
  p_passcode TEXT DEFAULT ''
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_token TEXT;
  v_hash TEXT;
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  v_token := 'rp_sync_' || encode(extensions.gen_random_bytes(24), 'hex');
  v_hash := encode(extensions.digest(convert_to(v_token, 'UTF8'), 'sha256'), 'hex');

  UPDATE public.guild_secrets
  SET sync_token_hash = v_hash,
      sync_token_created_at = NOW(),
      updated_at = NOW()
  WHERE guild_id = v_guild_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Guild secrets row not found for "%".', v_guild_id;
  END IF;

  RETURN v_token;
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_guild_sync_token(
  p_guild_id TEXT,
  p_passcode TEXT DEFAULT ''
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

  UPDATE public.guild_secrets
  SET sync_token_hash = NULL,
      sync_token_created_at = NULL,
      updated_at = NOW()
  WHERE guild_id = v_guild_id;
END;
$$;

CREATE OR REPLACE FUNCTION public._verify_guild_sync_token(
  p_guild_id TEXT,
  p_token TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_stored_hash TEXT;
  v_candidate_hash TEXT;
BEGIN
  IF p_token IS NULL OR length(trim(p_token)) < 16 THEN
    RETURN FALSE;
  END IF;

  SELECT sync_token_hash INTO v_stored_hash
  FROM public.guild_secrets
  WHERE guild_id = v_guild_id
  LIMIT 1;

  IF v_stored_hash IS NULL OR length(v_stored_hash) = 0 THEN
    RETURN FALSE;
  END IF;

  v_candidate_hash := encode(extensions.digest(convert_to(trim(p_token), 'UTF8'), 'sha256'), 'hex');
  RETURN v_candidate_hash = v_stored_hash;
END;
$$;

REVOKE ALL ON FUNCTION public.has_guild_sync_token(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_guild_sync_token(TEXT) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.generate_guild_sync_token(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.generate_guild_sync_token(TEXT, TEXT) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.revoke_guild_sync_token(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.revoke_guild_sync_token(TEXT, TEXT) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public._verify_guild_sync_token(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._verify_guild_sync_token(TEXT, TEXT) TO service_role;

-- ============================================================================
-- Raid Attendance Tracking & Monday-End Attendance-Aware +10 Bonus Roll (BLP)
-- ============================================================================
-- WoW raid week runs Tuesday -> Monday.
-- When finalizing a week:
--   - Won >= 1 'soft_reserve' item in that week -> Bonus Roll resets to 0.
--   - Else if attendance snapshots exist for that week:
--       * Attended >= 1 enabled raid encounter AND won 0 total loot -> +10 BLP
--       * Did NOT attend -> unchanged (no +10 for skipping raid!)
--   - Else (no attendance snapshots logged for that week yet):
--       * Falls back to SR participants with 0 loot -> +10 BLP
--   - Won MS/OS only (no SR win) -> unchanged.
-- Safe to re-run (idempotent).

-- 1. Raid Attendance Snapshots (uploaded by RaidPlannerSync addon + desktop app)
CREATE TABLE IF NOT EXISTS public.raid_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id TEXT NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  week_id UUID REFERENCES public.sr_weeks(id) ON DELETE SET NULL,
  raid_id TEXT NOT NULL DEFAULT '',
  instance_name TEXT NOT NULL DEFAULT '',
  encounter_name TEXT NOT NULL DEFAULT '',
  member_count INTEGER NOT NULL DEFAULT 0,
  attendees JSONB NOT NULL DEFAULT '[]'::jsonb,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  source TEXT NOT NULL DEFAULT 'addon',
  dedupe_key TEXT NOT NULL,
  UNIQUE (guild_id, dedupe_key)
);

CREATE INDEX IF NOT EXISTS idx_raid_attendance_guild_week
  ON public.raid_attendance(guild_id, week_id, recorded_at DESC);

ALTER TABLE public.raid_attendance ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.raid_attendance TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.raid_attendance TO service_role;

DROP POLICY IF EXISTS "Public read raid_attendance" ON public.raid_attendance;
CREATE POLICY "Public read raid_attendance" ON public.raid_attendance
  FOR SELECT TO anon, authenticated USING (true);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'raid_attendance'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.raid_attendance;
  END IF;
END $$;

-- 2. Internal BLP finalizer (shared by officer RPC + automatic Monday cron)
CREATE OR REPLACE FUNCTION public._finalize_sr_week_blp_internal(
  p_guild_id TEXT,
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
  v_has_attendance BOOLEAN := FALSE;
  v_char RECORD;
  v_sr_wins INTEGER;
  v_total_wins INTEGER;
  v_attended BOOLEAN;
  v_reset_count INTEGER := 0;
  v_boosted_count INTEGER := 0;
  v_skipped_absent INTEGER := 0;
  v_unchanged_count INTEGER := 0;
BEGIN
  SELECT * INTO v_week
  FROM public.sr_weeks
  WHERE id = p_week_id AND guild_id = v_guild_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Raid week not found.';
  END IF;

  IF v_week.blp_finalized_at IS NOT NULL THEN
    RAISE EXCEPTION 'Bonus rolls for "%" were already finalized on %.', v_week.label, v_week.blp_finalized_at;
  END IF;

  -- Check if we have real raid attendance recorded for this week's enabled raids
  SELECT EXISTS (
    SELECT 1
    FROM public.raid_attendance ra
    WHERE ra.guild_id = v_guild_id
      AND ra.week_id = p_week_id
      AND (
        array_length(v_week.enabled_raids, 1) IS NULL
        OR ra.raid_id = ''
        OR ra.raid_id = ANY(v_week.enabled_raids)
      )
  ) INTO v_has_attendance;

  -- Evaluate every distinct character who SR'd, won loot, or attended this week
  FOR v_char IN
    SELECT DISTINCT
      sub.bnet_character_id,
      sub.character_name,
      sub.character_slug
    FROM (
      SELECT sr.bnet_character_id, sr.character_name, sr.character_slug
      FROM public.soft_reserves sr
      WHERE sr.week_id = p_week_id AND sr.guild_id = v_guild_id

      UNION ALL

      SELECT la.bnet_character_id, la.character_name, la.character_slug
      FROM public.loot_awards la
      WHERE la.week_id = p_week_id
        AND la.guild_id = v_guild_id
        AND la.bnet_character_id IS NOT NULL

      UNION ALL

      SELECT
        COALESCE(NULLIF(att->>'bnet_character_id', '')::BIGINT, gr.bnet_character_id) AS bnet_character_id,
        COALESCE(gr.display_name, att->>'character_name') AS character_name,
        COALESCE(gr.character_slug, att->>'character_slug') AS character_slug
      FROM public.raid_attendance ra
      CROSS JOIN LATERAL jsonb_array_elements(COALESCE(ra.attendees, '[]'::jsonb)) AS att
      LEFT JOIN public.bnet_guild_roster gr
        ON gr.guild_id = v_guild_id
       AND (
         lower(gr.display_name) = lower(COALESCE(att->>'character_name', ''))
         OR lower(gr.character_slug) = lower(COALESCE(att->>'character_slug', ''))
       )
      WHERE ra.guild_id = v_guild_id
        AND ra.week_id = p_week_id
        AND COALESCE(NULLIF(att->>'bnet_character_id', '')::BIGINT, gr.bnet_character_id) IS NOT NULL
        AND (
          array_length(v_week.enabled_raids, 1) IS NULL
          OR ra.raid_id = ''
          OR ra.raid_id = ANY(v_week.enabled_raids)
        )
    ) AS sub
    WHERE sub.bnet_character_id IS NOT NULL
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

    IF v_has_attendance THEN
      SELECT EXISTS (
        SELECT 1
        FROM public.raid_attendance ra
        CROSS JOIN LATERAL jsonb_array_elements(COALESCE(ra.attendees, '[]'::jsonb)) AS att
        WHERE ra.guild_id = v_guild_id
          AND ra.week_id = p_week_id
          AND (
            array_length(v_week.enabled_raids, 1) IS NULL
            OR ra.raid_id = ''
            OR ra.raid_id = ANY(v_week.enabled_raids)
          )
          AND (
            COALESCE(NULLIF(att->>'bnet_character_id', ''), '0')::BIGINT = v_char.bnet_character_id
            OR lower(COALESCE(att->>'character_name', '')) = lower(v_char.character_name)
            OR lower(COALESCE(att->>'character_slug', '')) = lower(v_char.character_slug)
          )
      ) INTO v_attended;
    ELSE
      v_attended := TRUE;
    END IF;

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
    ELSIF v_total_wins = 0 AND v_attended THEN
      INSERT INTO public.blp_balances (
        guild_id, bnet_character_id, character_name, character_slug,
        bonus_roll, last_updated_week_id, last_reason, updated_at
      )
      VALUES (
        v_guild_id, v_char.bnet_character_id, v_char.character_name, v_char.character_slug,
        v_week.blp_bonus_amount, p_week_id, 'Attended ' || v_week.label || ' with 0 loot (+' || v_week.blp_bonus_amount || ')', NOW()
      )
      ON CONFLICT (guild_id, bnet_character_id) DO UPDATE SET
        character_name = EXCLUDED.character_name,
        character_slug = EXCLUDED.character_slug,
        bonus_roll = public.blp_balances.bonus_roll + v_week.blp_bonus_amount,
        last_updated_week_id = p_week_id,
        last_reason = EXCLUDED.last_reason,
        updated_at = NOW();
      v_boosted_count := v_boosted_count + 1;
    ELSIF v_total_wins = 0 AND NOT v_attended THEN
      v_skipped_absent := v_skipped_absent + 1;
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
    'skipped_absent', v_skipped_absent,
    'unchanged_count', v_unchanged_count,
    'used_attendance', v_has_attendance,
    'bonus_amount', v_week.blp_bonus_amount
  );
END;
$$;

-- Re-point public officer RPC to use the shared attendance-aware implementation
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
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);
  RETURN public._finalize_sr_week_blp_internal(v_guild_id, p_week_id);
END;
$$;

-- 3. Automatic Monday-end closeout (Tuesday 04:00 UTC closes prior Tue->Mon week)
CREATE OR REPLACE FUNCTION public.finalize_ended_sr_weeks_auto()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_week RECORD;
  v_results JSONB := '[]'::jsonb;
  v_res JSONB;
BEGIN
  FOR v_week IN
    SELECT id, guild_id, label, week_start
    FROM public.sr_weeks
    WHERE blp_finalized_at IS NULL
      -- Raid week runs Tue (week_start) through Mon (week_start + 6 days).
      -- Once CURRENT_DATE >= week_start + 7 days (next Tuesday reset), finalize!
      AND CURRENT_DATE >= (week_start + 7)
  LOOP
    v_res := public._finalize_sr_week_blp_internal(v_week.guild_id, v_week.id);
    v_results := v_results || jsonb_build_array(
      jsonb_build_object(
        'guild_id', v_week.guild_id,
        'week_id', v_week.id,
        'label', v_week.label,
        'result', v_res
      )
    );
  END LOOP;

  RETURN jsonb_build_object('finalized_weeks', v_results);
END;
$$;

REVOKE ALL ON FUNCTION public._finalize_sr_week_blp_internal(TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._finalize_sr_week_blp_internal(TEXT, UUID) TO service_role;

REVOKE ALL ON FUNCTION public.finalize_ended_sr_weeks_auto() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_ended_sr_weeks_auto() TO service_role;

-- Optional: automatically schedule Monday-night / Tuesday 04:00 UTC closeout via pg_cron if enabled.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('raidplanner-monday-blp-finalize')
    WHERE EXISTS (
      SELECT 1 FROM cron.job WHERE jobname = 'raidplanner-monday-blp-finalize'
    );
    PERFORM cron.schedule(
      'raidplanner-monday-blp-finalize',
      '0 4 * * 2', -- Every Tuesday 04:00 UTC (Monday night after raid week ends)
      $cron$SELECT public.finalize_ended_sr_weeks_auto();$cron$
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  -- Safe no-op if pg_cron extension is not enabled on this Supabase project
  NULL;
END $$;

-- ============================================================================
-- Direct SR Links, Automatic Tuesday Week Rollover, Carry-Over & Auto-Lock
-- ============================================================================
-- Zero-downtime additive migration:
--   - Adds lock_at TIMESTAMPTZ to sr_weeks (enforced server-side inside player RPCs).
--   - Adds optional per-guild weekly automation defaults on public.guilds.
--   - Carries over last week's soft reserves (skipping HRs / disabled raids).
--   - Sends Discord webhook embed pinging @role with direct link (?tab=sr&week=...).
--   - Safe pg_cron scheduling (auto-creates on Tuesdays, auto-locks past lock_at).
-- Safe to re-run (idempotent).

-- 1. Columns on public.sr_weeks ----------------------------------------------

ALTER TABLE public.sr_weeks
  ADD COLUMN IF NOT EXISTS lock_at TIMESTAMPTZ;

ALTER TABLE public.sr_weeks
  ADD COLUMN IF NOT EXISTS carried_over_from_week_id UUID REFERENCES public.sr_weeks(id) ON DELETE SET NULL;

-- 2. Weekly SR Automation Defaults on public.guilds --------------------------

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS sr_auto_create_enabled BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS sr_carry_over_enabled BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS sr_discord_role_id TEXT;

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS sr_default_lock_day INTEGER NOT NULL DEFAULT 2; -- 0=Sun, 2=Tue, 3=Wed

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS sr_default_lock_time TEXT NOT NULL DEFAULT '20:00'; -- HH:MM

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS sr_default_timezone TEXT NOT NULL DEFAULT 'America/New_York';

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS sr_default_enabled_raids TEXT[] NOT NULL DEFAULT ARRAY['hyjal-summit', 'onyxias-lair']::TEXT[];

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS sr_default_max_reserves INTEGER NOT NULL DEFAULT 2;

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS sr_default_allow_double BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS sr_default_hide_reserves BOOLEAN NOT NULL DEFAULT TRUE;

-- 3. Enforce lock_at automatically inside player SR RPCs ---------------------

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

  IF v_week.locked OR (v_week.lock_at IS NOT NULL AND NOW() >= v_week.lock_at) THEN
    RAISE EXCEPTION 'Soft reserves for "%" are locked.', v_week.label;
  END IF;

  IF NOT (p_raid_id = ANY(v_week.enabled_raids)) THEN
    RAISE EXCEPTION 'That raid is not enabled for this week.';
  END IF;

  IF v_week.hard_reserved_item_ids IS NOT NULL AND p_item_id = ANY(v_week.hard_reserved_item_ids) THEN
    RAISE EXCEPTION 'This item is Hard Reserved and cannot be soft reserved.';
  END IF;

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
  v_week RECORD;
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

  SELECT locked, lock_at INTO v_week
  FROM public.sr_weeks
  WHERE id = v_sr.week_id;

  IF COALESCE(v_week.locked, TRUE) OR (v_week.lock_at IS NOT NULL AND NOW() >= v_week.lock_at) THEN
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

-- 4. Update Week RPCs to accept lock_at & carry-over -------------------------

CREATE OR REPLACE FUNCTION public.set_sr_week_lock_at(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_week_id UUID,
  p_lock_at TIMESTAMPTZ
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
  SET lock_at = p_lock_at,
      locked = CASE WHEN p_lock_at IS NOT NULL AND p_lock_at > NOW() THEN FALSE ELSE locked END,
      updated_at = NOW()
  WHERE id = p_week_id AND guild_id = v_guild_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_guild_sr_automation(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_auto_create_enabled BOOLEAN DEFAULT NULL,
  p_carry_over_enabled BOOLEAN DEFAULT NULL,
  p_discord_role_id TEXT DEFAULT NULL,
  p_default_lock_day INTEGER DEFAULT NULL,
  p_default_lock_time TEXT DEFAULT NULL,
  p_default_timezone TEXT DEFAULT NULL,
  p_default_enabled_raids TEXT[] DEFAULT NULL,
  p_default_max_reserves INTEGER DEFAULT NULL,
  p_default_allow_double BOOLEAN DEFAULT NULL,
  p_default_hide_reserves BOOLEAN DEFAULT NULL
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
  SET sr_auto_create_enabled = COALESCE(p_auto_create_enabled, sr_auto_create_enabled),
      sr_carry_over_enabled = COALESCE(p_carry_over_enabled, sr_carry_over_enabled),
      sr_discord_role_id = CASE
        WHEN p_discord_role_id IS NULL THEN sr_discord_role_id
        ELSE NULLIF(trim(p_discord_role_id), '')
      END,
      sr_default_lock_day = CASE
        WHEN p_default_lock_day IS NULL THEN sr_default_lock_day
        ELSE GREATEST(0, LEAST(6, p_default_lock_day))
      END,
      sr_default_lock_time = COALESCE(NULLIF(trim(p_default_lock_time), ''), sr_default_lock_time),
      sr_default_timezone = COALESCE(NULLIF(trim(p_default_timezone), ''), sr_default_timezone),
      sr_default_enabled_raids = COALESCE(p_default_enabled_raids, sr_default_enabled_raids),
      sr_default_max_reserves = CASE
        WHEN p_default_max_reserves IS NULL THEN sr_default_max_reserves
        ELSE GREATEST(1, LEAST(3, p_default_max_reserves))
      END,
      sr_default_allow_double = COALESCE(p_default_allow_double, sr_default_allow_double),
      sr_default_hide_reserves = COALESCE(p_default_hide_reserves, sr_default_hide_reserves),
      updated_at = NOW()
  WHERE id = v_guild_id;
END;
$$;

-- Carry over eligible soft reserves from one week to another
CREATE OR REPLACE FUNCTION public._carry_over_soft_reserves(
  p_guild_id TEXT,
  p_from_week_id UUID,
  p_to_week_id UUID
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_to_week RECORD;
  v_inserted INTEGER := 0;
BEGIN
  SELECT * INTO v_to_week
  FROM public.sr_weeks
  WHERE id = p_to_week_id AND guild_id = p_guild_id;

  IF NOT FOUND OR p_from_week_id IS NULL THEN
    RETURN 0;
  END IF;

  INSERT INTO public.soft_reserves (
    week_id, guild_id, user_id, bnet_character_id, character_name, character_slug,
    class_id, raid_id, boss_name, item_id, item_name, slot, note
  )
  SELECT
    p_to_week_id, sr.guild_id, sr.user_id, sr.bnet_character_id, sr.character_name, sr.character_slug,
    sr.class_id, sr.raid_id, sr.boss_name, sr.item_id, sr.item_name, sr.slot, sr.note
  FROM (
    SELECT
      s.*,
      ROW_NUMBER() OVER (PARTITION BY s.bnet_character_id ORDER BY s.created_at ASC) AS rn
    FROM public.soft_reserves s
    WHERE s.week_id = p_from_week_id
      AND s.guild_id = p_guild_id
      AND s.raid_id = ANY(v_to_week.enabled_raids)
      AND NOT (s.item_id = ANY(COALESCE(v_to_week.hard_reserved_item_ids, ARRAY[]::BIGINT[])))
  ) AS sr
  WHERE sr.rn <= v_to_week.max_reserves;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted;
END;
$$;

-- Manual officer copy/carry-over button if creating a week by hand
CREATE OR REPLACE FUNCTION public.carry_over_sr_from_previous_week(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_target_week_id UUID
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_target RECORD;
  v_prev_id UUID;
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  SELECT * INTO v_target
  FROM public.sr_weeks
  WHERE id = p_target_week_id AND guild_id = v_guild_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target week not found.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.soft_reserves WHERE week_id = p_target_week_id AND guild_id = v_guild_id) THEN
    RAISE EXCEPTION 'Target week already has soft reserves — carry-over only runs on an empty week.';
  END IF;

  SELECT id INTO v_prev_id
  FROM public.sr_weeks
  WHERE guild_id = v_guild_id
    AND id <> p_target_week_id
    AND week_start < v_target.week_start
  ORDER BY week_start DESC, created_at DESC
  LIMIT 1;

  IF v_prev_id IS NULL THEN
    RETURN 0;
  END IF;

  RETURN public._carry_over_soft_reserves(v_guild_id, v_prev_id, p_target_week_id);
END;
$$;

-- 5. Internal Discord SR Reminder Sender (uses stored guild webhook) ---------

CREATE OR REPLACE FUNCTION public._send_sr_discord_reminder(
  p_guild_id TEXT,
  p_week_id UUID,
  p_carried_count INTEGER DEFAULT 0
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, net
AS $$
DECLARE
  v_guild RECORD;
  v_week RECORD;
  v_webhook_url TEXT;
  v_route_slug TEXT;
  v_link TEXT;
  v_mention TEXT := '';
  v_lock_text TEXT := '';
  v_raids_text TEXT;
  v_desc TEXT;
  v_payload JSONB;
  v_req_id BIGINT;
BEGIN
  SELECT * INTO v_guild FROM public.guilds WHERE id = p_guild_id;
  SELECT * INTO v_week FROM public.sr_weeks WHERE id = p_week_id AND guild_id = p_guild_id;
  SELECT discord_webhook_url INTO v_webhook_url FROM public.guild_secrets WHERE guild_id = p_guild_id LIMIT 1;

  IF v_week.id IS NULL OR v_webhook_url IS NULL OR length(trim(v_webhook_url)) = 0 THEN
    RETURN NULL;
  END IF;

  IF v_webhook_url !~ '^https://(discord|discordapp)\.com/api/webhooks/' THEN
    RETURN NULL;
  END IF;

  v_route_slug := CASE WHEN p_guild_id = 'smilers' THEN 'smiler' ELSE p_guild_id END;
  v_link := 'https://raidplanner.blackl1st.com/g/' || v_route_slug || '?tab=sr&week=' || v_week.id::TEXT;

  IF v_guild.sr_discord_role_id IS NOT NULL AND length(trim(v_guild.sr_discord_role_id)) > 0 THEN
    IF trim(v_guild.sr_discord_role_id) ~ '^\d+$' THEN
      v_mention := '<@&' || trim(v_guild.sr_discord_role_id) || '> ';
    ELSE
      v_mention := trim(v_guild.sr_discord_role_id) || ' ';
    END IF;
  END IF;

  SELECT string_agg(
    CASE r
      WHEN 'hyjal-summit' THEN 'Hyjal Summit'
      WHEN 'barrow-deeps' THEN 'Barrow Deeps'
      WHEN 'onyxias-lair' THEN 'Onyxia''s Lair'
      ELSE r
    END,
    ', '
  )
  INTO v_raids_text
  FROM unnest(COALESCE(v_week.enabled_raids, ARRAY[]::TEXT[])) AS r;

  IF v_week.lock_at IS NOT NULL THEN
    v_lock_text := 'Locks <t:' || floor(extract(epoch from v_week.lock_at))::BIGINT::TEXT || ':F> (<t:' || floor(extract(epoch from v_week.lock_at))::BIGINT::TEXT || ':R>)';
  ELSE
    v_lock_text := 'Locks at raid time';
  END IF;

  v_desc := 'Weekly Soft-Reserves are open for **' || COALESCE(v_raids_text, 'this week') || '** (' || v_week.max_reserves || ' SR' ||
    CASE WHEN v_week.allow_double_reserve THEN ', double-res allowed' ELSE '' END || ').' || E'\n' ||
    CASE WHEN p_carried_count > 0
      THEN E'\n' || '✅ **' || p_carried_count || ' soft reserves** were carried over from last week — update yours before lock!'
      ELSE E'\n' || 'Make sure your picks are locked in before raid!'
    END ||
    E'\n\n**🔗 Direct Reserve Link:** ' || v_link ||
    E'\n**🔒 Lock Time:** ' || v_lock_text;

  v_payload := jsonb_build_object(
    'content', v_mention || 'Soft-Reserves for **' || v_week.label || '** are now open! ' || v_link,
    'embeds', jsonb_build_array(
      jsonb_build_object(
        'title', '📋 ' || COALESCE(v_guild.name, p_guild_id) || ' — ' || v_week.label,
        'description', v_desc,
        'url', v_link,
        'color', 9131818
      )
    )
  );

  SELECT net.http_post(
    url := v_webhook_url,
    body := v_payload,
    headers := '{"Content-Type": "application/json"}'::jsonb
  ) INTO v_req_id;

  RETURN v_req_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.send_sr_discord_reminder(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_week_id UUID
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, net
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);
  RETURN public._send_sr_discord_reminder(v_guild_id, p_week_id, 0);
END;
$$;

-- 6. Automatic Tuesday Week Creation + Carry-Over + Discord Ping -------------

CREATE OR REPLACE FUNCTION public.auto_create_tuesday_sr_weeks()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, net
AS $$
DECLARE
  v_guild RECORD;
  v_tuesday DATE;
  v_label TEXT;
  v_prev RECORD;
  v_new_week_id UUID;
  v_lock_at TIMESTAMPTZ;
  v_lock_date DATE;
  v_day_offset INTEGER;
  v_carried INTEGER := 0;
  v_created JSONB := '[]'::jsonb;
BEGIN
  -- Compute most recent Tuesday (date_trunc('week', ...) is Monday; +1 day = Tuesday)
  v_tuesday := (date_trunc('week', (NOW() AT TIME ZONE 'America/New_York')::date + 1)::date) + 1;
  -- If today is Monday in NY, date_trunc('week', Tue) jumps to next week — handle safely:
  IF extract(isodow from (NOW() AT TIME ZONE 'America/New_York')::date) = 1 THEN
    v_tuesday := ((NOW() AT TIME ZONE 'America/New_York')::date) - 6;
  ELSE
    v_tuesday := date_trunc('week', (NOW() AT TIME ZONE 'America/New_York')::date)::date + 1;
  END IF;

  v_label := 'Week of ' || to_char(v_tuesday, 'Mon DD, YYYY');

  FOR v_guild IN
    SELECT * FROM public.guilds WHERE sr_auto_create_enabled = TRUE
  LOOP
    -- Skip if this week already exists
    IF EXISTS (
      SELECT 1 FROM public.sr_weeks
      WHERE guild_id = v_guild.id AND week_start = v_tuesday
    ) THEN
      CONTINUE;
    END IF;

    -- Grab most recent previous week
    SELECT * INTO v_prev
    FROM public.sr_weeks
    WHERE guild_id = v_guild.id AND week_start < v_tuesday
    ORDER BY week_start DESC, created_at DESC
    LIMIT 1;

    -- Compute default lock_at timestamp in guild timezone relative to Tuesday
    -- sr_default_lock_day: 2=Tue (offset 0), 3=Wed (+1), ..., 0=Sun (+5), 1=Mon (+6)
    v_day_offset := (COALESCE(v_guild.sr_default_lock_day, 2) - 2 + 7) % 7;
    v_lock_date := v_tuesday + v_day_offset;
    v_lock_at := (v_lock_date::text || ' ' || COALESCE(NULLIF(trim(v_guild.sr_default_lock_time), ''), '20:00') || ':00')::timestamp
      AT TIME ZONE COALESCE(NULLIF(trim(v_guild.sr_default_timezone), ''), 'America/New_York');

    INSERT INTO public.sr_weeks (
      guild_id, label, week_start, max_reserves, allow_double_reserve,
      enabled_raids, hard_reserved_item_ids, hard_reserve_meta,
      hide_reserves_from_raiders, locked, lock_at,
      carried_over_from_week_id, created_by
    )
    VALUES (
      v_guild.id,
      v_label,
      v_tuesday,
      COALESCE(v_guild.sr_default_max_reserves, 2),
      COALESCE(v_guild.sr_default_allow_double, TRUE),
      COALESCE(v_guild.sr_default_enabled_raids, ARRAY['hyjal-summit', 'onyxias-lair']::TEXT[]),
      COALESCE(v_prev.hard_reserved_item_ids, ARRAY[]::BIGINT[]),
      COALESCE(v_prev.hard_reserve_meta, '{}'::jsonb),
      COALESCE(v_guild.sr_default_hide_reserves, TRUE),
      FALSE,
      v_lock_at,
      v_prev.id,
      'Auto-Reset'
    )
    RETURNING id INTO v_new_week_id;

    v_carried := 0;
    IF v_guild.sr_carry_over_enabled AND v_prev.id IS NOT NULL THEN
      v_carried := public._carry_over_soft_reserves(v_guild.id, v_prev.id, v_new_week_id);
    END IF;

    PERFORM public._send_sr_discord_reminder(v_guild.id, v_new_week_id, v_carried);

    v_created := v_created || jsonb_build_array(
      jsonb_build_object(
        'guild_id', v_guild.id,
        'week_id', v_new_week_id,
        'label', v_label,
        'carried_over', v_carried
      )
    );
  END LOOP;

  RETURN jsonb_build_object('created', v_created);
END;
$$;

-- Flip locked = TRUE for any weeks whose lock_at has passed
CREATE OR REPLACE FUNCTION public.auto_lock_due_sr_weeks()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER := 0;
BEGIN
  UPDATE public.sr_weeks
  SET locked = TRUE, updated_at = NOW()
  WHERE locked = FALSE
    AND lock_at IS NOT NULL
    AND NOW() >= lock_at;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

-- Grants
REVOKE ALL ON FUNCTION public.set_sr_week_lock_at(TEXT, TEXT, UUID, TIMESTAMPTZ) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_sr_week_lock_at(TEXT, TEXT, UUID, TIMESTAMPTZ) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.update_guild_sr_automation(TEXT, TEXT, BOOLEAN, BOOLEAN, TEXT, INTEGER, TEXT, TEXT, TEXT[], INTEGER, BOOLEAN, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_guild_sr_automation(TEXT, TEXT, BOOLEAN, BOOLEAN, TEXT, INTEGER, TEXT, TEXT, TEXT[], INTEGER, BOOLEAN, BOOLEAN) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.carry_over_sr_from_previous_week(TEXT, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.carry_over_sr_from_previous_week(TEXT, TEXT, UUID) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.send_sr_discord_reminder(TEXT, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.send_sr_discord_reminder(TEXT, TEXT, UUID) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public._carry_over_soft_reserves(TEXT, UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._carry_over_soft_reserves(TEXT, UUID, UUID) TO service_role;

REVOKE ALL ON FUNCTION public._send_sr_discord_reminder(TEXT, UUID, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._send_sr_discord_reminder(TEXT, UUID, INTEGER) TO service_role;

REVOKE ALL ON FUNCTION public.auto_create_tuesday_sr_weeks() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auto_create_tuesday_sr_weeks() TO service_role;

REVOKE ALL ON FUNCTION public.auto_lock_due_sr_weeks() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auto_lock_due_sr_weeks() TO service_role;

-- Optional pg_cron jobs (safe no-op if pg_cron isn't enabled)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('raidplanner-tuesday-sr-create')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'raidplanner-tuesday-sr-create');

    PERFORM cron.unschedule('raidplanner-sr-autolock')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'raidplanner-sr-autolock');

    -- Tuesday 15:00 UTC (10:00 AM EST / 11:00 AM EDT) — create new week, carry over SRs, ping Discord
    PERFORM cron.schedule(
      'raidplanner-tuesday-sr-create',
      '0 15 * * 2',
      $cron$SELECT public.auto_create_tuesday_sr_weeks();$cron$
    );

    -- Every 15 minutes — flip locked = TRUE on weeks past lock_at
    PERFORM cron.schedule(
      'raidplanner-sr-autolock',
      '*/15 * * * *',
      $cron$SELECT public.auto_lock_due_sr_weeks();$cron$
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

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

-- ============================================================================
-- Per-Officer Battle.net-Tied Desktop Sync Tokens (Gargul)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.officer_sync_tokens (
  guild_id TEXT NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  label TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_used_at TIMESTAMPTZ,
  PRIMARY KEY (guild_id, user_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_officer_sync_tokens_guild_hash
  ON public.officer_sync_tokens(guild_id, token_hash);

ALTER TABLE public.officer_sync_tokens ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.officer_sync_tokens FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.officer_sync_tokens TO service_role;

CREATE OR REPLACE FUNCTION public.get_my_bnet_sync_token_status(
  p_guild_id TEXT DEFAULT 'smilers'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_uid UUID := auth.uid();
  v_is_officer BOOLEAN := FALSE;
  v_created TIMESTAMPTZ := NULL;
  v_last_used TIMESTAMPTZ := NULL;
  v_has BOOLEAN := FALSE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object(
      'is_officer', FALSE,
      'has_token', FALSE,
      'created_at', NULL,
      'last_used_at', NULL
    );
  END IF;

  v_is_officer := public._is_bnet_officer(v_guild_id, v_uid);

  SELECT TRUE, ost.created_at, ost.last_used_at
  INTO v_has, v_created, v_last_used
  FROM public.officer_sync_tokens ost
  WHERE ost.guild_id = v_guild_id
    AND ost.user_id = v_uid;

  RETURN jsonb_build_object(
    'is_officer', COALESCE(v_is_officer, FALSE),
    'has_token', COALESCE(v_has, FALSE),
    'created_at', v_created,
    'last_used_at', v_last_used
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_my_bnet_sync_token(
  p_guild_id TEXT
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_uid UUID := auth.uid();
  v_label TEXT;
  v_token TEXT;
  v_hash TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in with Battle.net to generate a personal sync token.';
  END IF;

  IF NOT public._is_bnet_officer(v_guild_id, v_uid) THEN
    RAISE EXCEPTION 'Only verified Battle.net officers can generate a Desktop Sync Token.';
  END IF;

  SELECT ubl.battletag INTO v_label
  FROM public.user_bnet_links ubl
  WHERE ubl.user_id = v_uid
  LIMIT 1;

  v_token := 'rp_sync_' || encode(extensions.gen_random_bytes(24), 'hex');
  v_hash := encode(extensions.digest(convert_to(v_token, 'UTF8'), 'sha256'), 'hex');

  INSERT INTO public.officer_sync_tokens (
    guild_id, user_id, token_hash, label, created_at, last_used_at
  )
  VALUES (
    v_guild_id, v_uid, v_hash, NULLIF(trim(COALESCE(v_label, '')), ''), NOW(), NULL
  )
  ON CONFLICT (guild_id, user_id) DO UPDATE SET
    token_hash = EXCLUDED.token_hash,
    label = EXCLUDED.label,
    created_at = NOW(),
    last_used_at = NULL;

  RETURN v_token;
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_my_bnet_sync_token(
  p_guild_id TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in with Battle.net to manage your sync token.';
  END IF;

  DELETE FROM public.officer_sync_tokens
  WHERE guild_id = v_guild_id
    AND user_id = v_uid;
END;
$$;

CREATE OR REPLACE FUNCTION public._verify_guild_sync_token(
  p_guild_id TEXT,
  p_token TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_candidate_hash TEXT;
  v_owner_uid UUID;
  v_stored_hash TEXT;
BEGIN
  IF p_token IS NULL OR length(trim(p_token)) < 16 THEN
    RETURN FALSE;
  END IF;

  v_candidate_hash := encode(extensions.digest(convert_to(trim(p_token), 'UTF8'), 'sha256'), 'hex');

  SELECT ost.user_id INTO v_owner_uid
  FROM public.officer_sync_tokens ost
  WHERE ost.guild_id = v_guild_id
    AND ost.token_hash = v_candidate_hash
  LIMIT 1;

  IF v_owner_uid IS NOT NULL THEN
    IF public._is_bnet_officer(v_guild_id, v_owner_uid) THEN
      UPDATE public.officer_sync_tokens
      SET last_used_at = NOW()
      WHERE guild_id = v_guild_id
        AND user_id = v_owner_uid;
      RETURN TRUE;
    END IF;
    RETURN FALSE;
  END IF;

  SELECT sync_token_hash INTO v_stored_hash
  FROM public.guild_secrets
  WHERE guild_id = v_guild_id
  LIMIT 1;

  IF v_stored_hash IS NOT NULL AND length(v_stored_hash) > 0 THEN
    RETURN v_candidate_hash = v_stored_hash;
  END IF;

  RETURN FALSE;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.generate_guild_sync_token(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.revoke_guild_sync_token(TEXT, TEXT) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_my_bnet_sync_token_status(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_bnet_sync_token_status(TEXT) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.generate_my_bnet_sync_token(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_my_bnet_sync_token(TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.revoke_my_bnet_sync_token(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_my_bnet_sync_token(TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public._verify_guild_sync_token(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._verify_guild_sync_token(TEXT, TEXT) TO service_role;

-- ============================================================================
-- Automatic Hourly Battle.net Roster Sync (pg_cron + pg_net)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.system_cron_secrets (
  name TEXT PRIMARY KEY,
  secret TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.system_cron_secrets ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.system_cron_secrets FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.system_cron_secrets TO service_role;

INSERT INTO public.system_cron_secrets (name, secret)
VALUES ('bnet_roster_sync', encode(extensions.gen_random_bytes(32), 'hex'))
ON CONFLICT (name) DO NOTHING;

CREATE OR REPLACE FUNCTION public.trigger_hourly_bnet_roster_sync()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_secret TEXT;
  v_url TEXT := 'https://hskoqnufzjysevkwvkpd.supabase.co/functions/v1/bnet-sync-roster';
BEGIN
  SELECT secret INTO v_secret
  FROM public.system_cron_secrets
  WHERE name = 'bnet_roster_sync'
  LIMIT 1;

  IF v_secret IS NULL OR length(v_secret) < 16 THEN
    RETURN;
  END IF;

  PERFORM net.http_post(
    url := v_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'X-Cron-Secret', v_secret
    ),
    body := jsonb_build_object('scheduled', TRUE)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.trigger_hourly_bnet_roster_sync() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trigger_hourly_bnet_roster_sync() TO service_role;

-- ============================================================================
-- SR Rollover Loot History Check, 1-Hour Missing SR Ping & Non-Raider Filter
-- ============================================================================

ALTER TABLE public.sr_weeks
  ADD COLUMN IF NOT EXISTS missing_sr_pinged_at TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION public._carry_over_soft_reserves(
  p_guild_id TEXT,
  p_from_week_id UUID,
  p_to_week_id UUID
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_to_week RECORD;
  v_inserted INTEGER := 0;
BEGIN
  SELECT * INTO v_to_week
  FROM public.sr_weeks
  WHERE id = p_to_week_id AND guild_id = p_guild_id;

  IF NOT FOUND OR p_from_week_id IS NULL THEN
    RETURN 0;
  END IF;

  INSERT INTO public.soft_reserves (
    week_id, guild_id, user_id, bnet_character_id, character_name, character_slug,
    class_id, raid_id, boss_name, item_id, item_name, slot, note
  )
  SELECT
    p_to_week_id, sr.guild_id, sr.user_id, sr.bnet_character_id, sr.character_name, sr.character_slug,
    sr.class_id, sr.raid_id, sr.boss_name, sr.item_id, sr.item_name, sr.slot, sr.note
  FROM (
    SELECT
      s.*,
      ROW_NUMBER() OVER (PARTITION BY s.bnet_character_id ORDER BY s.created_at ASC) AS rn
    FROM public.soft_reserves s
    WHERE s.week_id = p_from_week_id
      AND s.guild_id = p_guild_id
      AND s.raid_id = ANY(v_to_week.enabled_raids)
      AND NOT (s.item_id = ANY(COALESCE(v_to_week.hard_reserved_item_ids, ARRAY[]::BIGINT[])))
      AND NOT EXISTS (
        SELECT 1
        FROM public.loot_awards la
        WHERE la.guild_id = p_guild_id
          AND (
            (la.bnet_character_id IS NOT NULL AND s.bnet_character_id IS NOT NULL AND la.bnet_character_id = s.bnet_character_id)
            OR (COALESCE(la.character_slug, '') <> '' AND lower(la.character_slug) = lower(COALESCE(s.character_slug, '')))
            OR lower(COALESCE(la.character_name, '')) = lower(COALESCE(s.character_name, ''))
          )
          AND (
            (la.item_id IS NOT NULL AND la.item_id > 0 AND s.item_id IS NOT NULL AND s.item_id > 0 AND la.item_id = s.item_id)
            OR lower(trim(COALESCE(la.item_name, ''))) = lower(trim(COALESCE(s.item_name, '')))
          )
      )
  ) AS sr
  WHERE sr.rn <= v_to_week.max_reserves;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted;
END;
$$;

CREATE OR REPLACE FUNCTION public._send_missing_sr_discord_ping(
  p_guild_id TEXT,
  p_week_id UUID
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, net
AS $$
DECLARE
  v_guild RECORD;
  v_week RECORD;
  v_webhook_url TEXT;
  v_route_slug TEXT;
  v_link TEXT;
  v_mention TEXT := '';
  v_missing_list TEXT;
  v_missing_count INTEGER := 0;
  v_desc TEXT;
  v_payload JSONB;
  v_req_id BIGINT;
BEGIN
  SELECT * INTO v_guild FROM public.guilds WHERE id = p_guild_id;
  SELECT * INTO v_week FROM public.sr_weeks WHERE id = p_week_id AND guild_id = p_guild_id;
  SELECT discord_webhook_url INTO v_webhook_url FROM public.guild_secrets WHERE guild_id = p_guild_id LIMIT 1;

  IF v_week.id IS NULL OR v_webhook_url IS NULL OR length(trim(v_webhook_url)) = 0 THEN
    RETURN NULL;
  END IF;

  IF v_webhook_url !~ '^https://(discord|discordapp)\.com/api/webhooks/' THEN
    RETURN NULL;
  END IF;

  WITH active_raiders AS (
    SELECT DISTINCT ON (COALESCE(r.bnet_character_id::TEXT, lower(trim(r.name))))
      r.name,
      r.bnet_character_id,
      regexp_replace(regexp_replace(lower(trim(r.name)), '\s+', '-', 'g'), '[^a-z0-9-]', '', 'g') AS slug
    FROM public.raiders r
    WHERE r.guild_id = p_guild_id
      AND COALESCE(r.is_non_raider, FALSE) = FALSE
      AND NULLIF(trim(COALESCE(r.main_id, '')), '') IS NULL
      AND length(trim(COALESCE(r.name, ''))) > 0
    ORDER BY COALESCE(r.bnet_character_id::TEXT, lower(trim(r.name))), r.updated_at DESC
  ),
  raider_counts AS (
    SELECT
      ar.name,
      (
        SELECT COUNT(*)
        FROM public.soft_reserves sr
        WHERE sr.guild_id = p_guild_id
          AND sr.week_id = p_week_id
          AND (
            (ar.bnet_character_id IS NOT NULL AND sr.bnet_character_id = ar.bnet_character_id)
            OR (ar.slug <> '' AND lower(COALESCE(sr.character_slug, '')) = ar.slug)
            OR lower(trim(COALESCE(sr.character_name, ''))) = lower(trim(ar.name))
          )
      )::INTEGER AS sr_count
    FROM active_raiders ar
  ),
  missing AS (
    SELECT name, sr_count
    FROM raider_counts
    WHERE sr_count < v_week.max_reserves
    ORDER BY name ASC
  )
  SELECT
    COUNT(*),
    string_agg('**' || name || '** (' || sr_count || '/' || v_week.max_reserves || ')', ', ')
  INTO v_missing_count, v_missing_list
  FROM missing;

  IF v_missing_count = 0 OR v_missing_list IS NULL THEN
    RETURN NULL;
  END IF;

  IF length(v_missing_list) > 3200 THEN
    v_missing_list := left(v_missing_list, 3190) || '...';
  END IF;

  v_route_slug := CASE WHEN p_guild_id = 'smilers' THEN 'smiler' ELSE p_guild_id END;
  v_link := 'https://raidplanner.blackl1st.com/g/' || v_route_slug || '?tab=sr&week=' || v_week.id::TEXT;

  IF v_guild.sr_discord_role_id IS NOT NULL AND length(trim(v_guild.sr_discord_role_id)) > 0 THEN
    IF trim(v_guild.sr_discord_role_id) ~ '^\d+$' THEN
      v_mention := '<@&' || trim(v_guild.sr_discord_role_id) || '> ';
    ELSE
      v_mention := trim(v_guild.sr_discord_role_id) || ' ';
    END IF;
  END IF;

  v_desc := 'Locks ' ||
    CASE
      WHEN v_week.lock_at IS NOT NULL THEN '<t:' || floor(extract(epoch from v_week.lock_at))::BIGINT::TEXT || ':R>'
      ELSE 'soon'
    END ||
    ' — **' || v_missing_count || '** ' ||
    CASE WHEN v_missing_count = 1 THEN 'raider is' ELSE 'raiders are' END ||
    ' still missing soft reserves:' || E'\n\n' ||
    v_missing_list ||
    E'\n\n**🔗 Update Soft Reserves:** ' || v_link;

  v_payload := jsonb_build_object(
    'content', v_mention || '⏰ Soft-Reserves lock in ~1 hour for **' || v_week.label || '**! ' || v_link,
    'embeds', jsonb_build_array(
      jsonb_build_object(
        'title', '⏰ Missing Soft-Reserves — ' || COALESCE(v_guild.name, p_guild_id) || ' (' || v_week.label || ')',
        'description', v_desc,
        'url', v_link,
        'color', 15105570
      )
    )
  );

  SELECT net.http_post(
    url := v_webhook_url,
    body := v_payload,
    headers := '{"Content-Type": "application/json"}'::jsonb
  ) INTO v_req_id;

  RETURN v_req_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.auto_ping_missing_sr_before_lock()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, net
AS $$
DECLARE
  v_week RECORD;
  v_pinged INTEGER := 0;
BEGIN
  FOR v_week IN
    SELECT w.id, w.guild_id
    FROM public.sr_weeks w
    WHERE w.lock_at IS NOT NULL
      AND w.locked = FALSE
      AND w.missing_sr_pinged_at IS NULL
      AND w.lock_at > NOW()
      AND w.lock_at <= NOW() + INTERVAL '65 minutes'
  LOOP
    PERFORM public._send_missing_sr_discord_ping(v_week.guild_id, v_week.id);
    UPDATE public.sr_weeks
    SET missing_sr_pinged_at = NOW(),
        updated_at = NOW()
    WHERE id = v_week.id;
    v_pinged := v_pinged + 1;
  END LOOP;

  RETURN jsonb_build_object('pinged_weeks', v_pinged);
END;
$$;

CREATE OR REPLACE FUNCTION public.send_missing_sr_discord_ping(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_week_id UUID
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, net
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);
  RETURN public._send_missing_sr_discord_ping(v_guild_id, p_week_id);
END;
$$;

REVOKE ALL ON FUNCTION public._carry_over_soft_reserves(TEXT, UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._carry_over_soft_reserves(TEXT, UUID, UUID) TO service_role;

REVOKE ALL ON FUNCTION public._send_missing_sr_discord_ping(TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._send_missing_sr_discord_ping(TEXT, UUID) TO service_role;

REVOKE ALL ON FUNCTION public.auto_ping_missing_sr_before_lock() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auto_ping_missing_sr_before_lock() TO service_role;

REVOKE ALL ON FUNCTION public.send_missing_sr_discord_ping(TEXT, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.send_missing_sr_discord_ping(TEXT, TEXT, UUID) TO anon, authenticated, service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('raidplanner-missing-sr-1hr-ping')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'raidplanner-missing-sr-1hr-ping');

    PERFORM cron.schedule(
      'raidplanner-missing-sr-1hr-ping',
      '*/10 * * * *',
      $cron$SELECT public.auto_ping_missing_sr_before_lock();$cron$
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('raidplanner-hourly-bnet-roster-sync')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'raidplanner-hourly-bnet-roster-sync');

    PERFORM cron.schedule(
      'raidplanner-hourly-bnet-roster-sync',
      '0 * * * *',
      $cron$SELECT public.trigger_hourly_bnet_roster_sync();$cron$
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- ============================================================================
-- Raid-Helper Discord Signup Integration (Option A: Permanent userId Matching)
-- ============================================================================

ALTER TABLE public.guild_secrets
  ADD COLUMN IF NOT EXISTS raid_helper_api_key TEXT;

ALTER TABLE public.raid_plans
  ADD COLUMN IF NOT EXISTS raid_helper_event_id TEXT;

ALTER TABLE public.raid_plans
  ADD COLUMN IF NOT EXISTS raid_helper_signups JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS public.discord_user_links (
  guild_id TEXT NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  discord_user_id TEXT NOT NULL,
  raider_id TEXT NOT NULL REFERENCES public.raiders(id) ON DELETE CASCADE,
  discord_name TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (guild_id, discord_user_id)
);

CREATE INDEX IF NOT EXISTS idx_discord_user_links_raider
  ON public.discord_user_links(guild_id, raider_id);

ALTER TABLE public.discord_user_links ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read discord_user_links" ON public.discord_user_links;
CREATE POLICY "Public read discord_user_links"
  ON public.discord_user_links FOR SELECT
  USING (true);

REVOKE ALL ON TABLE public.discord_user_links FROM PUBLIC;
GRANT SELECT ON TABLE public.discord_user_links TO anon, authenticated, service_role;
GRANT INSERT, UPDATE, DELETE ON TABLE public.discord_user_links TO service_role;

CREATE OR REPLACE FUNCTION public.has_raid_helper_api_key(
  p_guild_id TEXT DEFAULT 'smilers'
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_has BOOLEAN := FALSE;
BEGIN
  SELECT (raid_helper_api_key IS NOT NULL AND length(trim(raid_helper_api_key)) > 0)
  INTO v_has
  FROM public.guild_secrets
  WHERE guild_id = v_guild_id
  LIMIT 1;

  RETURN COALESCE(v_has, FALSE);
END;
$$;

CREATE OR REPLACE FUNCTION public.set_raid_helper_api_key(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_api_key TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_cleaned TEXT := NULLIF(trim(COALESCE(p_api_key, '')), '');
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  UPDATE public.guild_secrets
  SET raid_helper_api_key = v_cleaned,
      updated_at = NOW()
  WHERE guild_id = v_guild_id;

  RETURN v_cleaned IS NOT NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_discord_user_links(
  p_guild_id TEXT DEFAULT 'smilers'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_res JSONB;
BEGIN
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'discord_user_id', l.discord_user_id,
        'raider_id', l.raider_id,
        'discord_name', l.discord_name
      )
      ORDER BY l.updated_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_res
  FROM public.discord_user_links l
  WHERE l.guild_id = v_guild_id;

  RETURN v_res;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_discord_user_link(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_discord_user_id TEXT,
  p_raider_id TEXT,
  p_discord_name TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_discord_id TEXT := trim(COALESCE(p_discord_user_id, ''));
  v_raider_id TEXT := NULLIF(trim(COALESCE(p_raider_id, '')), '');
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  IF length(v_discord_id) = 0 THEN
    RAISE EXCEPTION 'discord_user_id is required.';
  END IF;

  IF v_raider_id IS NULL THEN
    DELETE FROM public.discord_user_links
    WHERE guild_id = v_guild_id
      AND discord_user_id = v_discord_id;
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.raiders
    WHERE id = v_raider_id AND guild_id = v_guild_id
  ) THEN
    RAISE EXCEPTION 'Raider not found in this guild.';
  END IF;

  INSERT INTO public.discord_user_links (
    guild_id, discord_user_id, raider_id, discord_name, updated_at
  )
  VALUES (
    v_guild_id, v_discord_id, v_raider_id, NULLIF(trim(COALESCE(p_discord_name, '')), ''), NOW()
  )
  ON CONFLICT (guild_id, discord_user_id) DO UPDATE SET
    raider_id = EXCLUDED.raider_id,
    discord_name = COALESCE(EXCLUDED.discord_name, public.discord_user_links.discord_name),
    updated_at = NOW();
END;
$$;

REVOKE ALL ON FUNCTION public.has_raid_helper_api_key(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_raid_helper_api_key(TEXT) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.set_raid_helper_api_key(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_raid_helper_api_key(TEXT, TEXT, TEXT) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_discord_user_links(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_discord_user_links(TEXT) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.set_discord_user_link(TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_discord_user_link(TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated, service_role;

-- ============================================================================
-- Raid-Helper Auto Event -> Draft Sync (Every 30 Minutes via pg_cron)
-- ============================================================================

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS raid_helper_server_id TEXT;

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS raid_helper_channel_id TEXT;

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS raid_helper_auto_sync_enabled BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS raid_helper_last_synced_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS idx_raid_plans_guild_rh_event
  ON public.raid_plans(guild_id, raid_helper_event_id)
  WHERE raid_helper_event_id IS NOT NULL;

INSERT INTO public.system_cron_secrets (name, secret)
VALUES ('raid_helper_sync', encode(extensions.gen_random_bytes(32), 'hex'))
ON CONFLICT (name) DO NOTHING;

CREATE OR REPLACE FUNCTION public.update_raid_helper_settings(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_server_id TEXT DEFAULT NULL,
  p_channel_id TEXT DEFAULT NULL,
  p_auto_sync_enabled BOOLEAN DEFAULT NULL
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
  SET raid_helper_server_id = CASE
        WHEN p_server_id IS NULL THEN raid_helper_server_id
        ELSE NULLIF(regexp_replace(trim(p_server_id), '[^0-9]', '', 'g'), '')
      END,
      raid_helper_channel_id = CASE
        WHEN p_channel_id IS NULL THEN raid_helper_channel_id
        ELSE NULLIF(regexp_replace(trim(p_channel_id), '[^0-9]', '', 'g'), '')
      END,
      raid_helper_auto_sync_enabled = COALESCE(p_auto_sync_enabled, raid_helper_auto_sync_enabled),
      updated_at = NOW()
  WHERE id = v_guild_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.trigger_raid_helper_auto_sync()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_secret TEXT;
  v_url TEXT := 'https://hskoqnufzjysevkwvkpd.supabase.co/functions/v1/raid-helper-sync';
BEGIN
  SELECT secret INTO v_secret
  FROM public.system_cron_secrets
  WHERE name = 'raid_helper_sync'
  LIMIT 1;

  IF v_secret IS NULL OR length(v_secret) < 16 THEN
    RETURN;
  END IF;

  PERFORM net.http_post(
    url := v_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'X-Cron-Secret', v_secret
    ),
    body := jsonb_build_object('scheduled', TRUE)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_raid_helper_settings(TEXT, TEXT, TEXT, TEXT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_raid_helper_settings(TEXT, TEXT, TEXT, TEXT, BOOLEAN) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.trigger_raid_helper_auto_sync() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trigger_raid_helper_auto_sync() TO service_role;

GRANT SELECT ON public.guild_secrets TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.raid_plans TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.raid_groups TO service_role;

-- ============================================================================
-- WarcraftLogs v2 GraphQL Integration (Reports, Attendance, Parses, Consumables)
-- ============================================================================

ALTER TABLE public.guild_secrets
  ADD COLUMN IF NOT EXISTS wcl_client_id TEXT;

ALTER TABLE public.guild_secrets
  ADD COLUMN IF NOT EXISTS wcl_client_secret TEXT;

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS wcl_guild_name TEXT;

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS wcl_server_slug TEXT;

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS wcl_server_region TEXT DEFAULT 'us';

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS wcl_endpoint_host TEXT DEFAULT 'classic.warcraftlogs.com';

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS wcl_show_parses_public BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS wcl_show_consumables_public BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS wcl_last_synced_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS public.wcl_reports (
  code TEXT NOT NULL,
  guild_id TEXT NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  zone_name TEXT NOT NULL DEFAULT '',
  endpoint_host TEXT NOT NULL DEFAULT 'classic.warcraftlogs.com',
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ,
  duration_sec INTEGER NOT NULL DEFAULT 0,
  boss_kills INTEGER NOT NULL DEFAULT 0,
  boss_wipes INTEGER NOT NULL DEFAULT 0,
  fights JSONB NOT NULL DEFAULT '[]'::jsonb,
  actors JSONB NOT NULL DEFAULT '[]'::jsonb,
  rankings JSONB NOT NULL DEFAULT '[]'::jsonb,
  consumables JSONB NOT NULL DEFAULT '[]'::jsonb,
  attendance_synced_count INTEGER NOT NULL DEFAULT 0,
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (guild_id, code)
);

CREATE INDEX IF NOT EXISTS idx_wcl_reports_guild_start
  ON public.wcl_reports(guild_id, start_time DESC);

ALTER TABLE public.wcl_reports ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.wcl_reports FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.wcl_reports TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.raid_attendance TO service_role;

CREATE OR REPLACE FUNCTION public.has_wcl_credentials(
  p_guild_id TEXT DEFAULT 'smilers'
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_has BOOLEAN := FALSE;
BEGIN
  SELECT (
    wcl_client_id IS NOT NULL AND length(trim(wcl_client_id)) > 0
    AND wcl_client_secret IS NOT NULL AND length(trim(wcl_client_secret)) > 0
  )
  INTO v_has
  FROM public.guild_secrets
  WHERE guild_id = v_guild_id
  LIMIT 1;

  RETURN COALESCE(v_has, FALSE);
END;
$$;

CREATE OR REPLACE FUNCTION public.set_wcl_credentials(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_client_id TEXT,
  p_client_secret TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_id TEXT := NULLIF(trim(COALESCE(p_client_id, '')), '');
  v_secret TEXT := NULLIF(trim(COALESCE(p_client_secret, '')), '');
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  UPDATE public.guild_secrets
  SET wcl_client_id = v_id,
      wcl_client_secret = v_secret,
      updated_at = NOW()
  WHERE guild_id = v_guild_id;

  RETURN (v_id IS NOT NULL AND v_secret IS NOT NULL);
END;
$$;

CREATE OR REPLACE FUNCTION public.update_wcl_settings(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_guild_name TEXT DEFAULT NULL,
  p_server_slug TEXT DEFAULT NULL,
  p_server_region TEXT DEFAULT NULL,
  p_endpoint_host TEXT DEFAULT NULL,
  p_show_parses_public BOOLEAN DEFAULT NULL,
  p_show_consumables_public BOOLEAN DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_host TEXT;
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  v_host := CASE
    WHEN p_endpoint_host IS NULL THEN NULL
    ELSE NULLIF(regexp_replace(lower(trim(p_endpoint_host)), '^https?://|/.*$', '', 'g'), '')
  END;

  UPDATE public.guilds
  SET wcl_guild_name = CASE
        WHEN p_guild_name IS NULL THEN wcl_guild_name
        ELSE NULLIF(trim(p_guild_name), '')
      END,
      wcl_server_slug = CASE
        WHEN p_server_slug IS NULL THEN wcl_server_slug
        ELSE NULLIF(lower(trim(p_server_slug)), '')
      END,
      wcl_server_region = CASE
        WHEN p_server_region IS NULL THEN wcl_server_region
        ELSE NULLIF(lower(trim(p_server_region)), '')
      END,
      wcl_endpoint_host = COALESCE(v_host, wcl_endpoint_host),
      wcl_show_parses_public = COALESCE(p_show_parses_public, wcl_show_parses_public),
      wcl_show_consumables_public = COALESCE(p_show_consumables_public, wcl_show_consumables_public),
      updated_at = NOW()
  WHERE id = v_guild_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_wcl_reports(
  p_guild_id TEXT DEFAULT 'smilers',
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
  v_guild RECORD;
  v_is_officer BOOLEAN := FALSE;
  v_can_see_parses BOOLEAN := FALSE;
  v_can_see_consumables BOOLEAN := FALSE;
  v_reports JSONB;
BEGIN
  SELECT wcl_show_parses_public, wcl_show_consumables_public
  INTO v_guild
  FROM public.guilds
  WHERE id = v_guild_id;

  BEGIN
    PERFORM public._assert_officer_passcode(v_guild_id, COALESCE(p_passcode, ''));
    v_is_officer := TRUE;
  EXCEPTION WHEN OTHERS THEN
    v_is_officer := FALSE;
  END;

  v_can_see_parses := v_is_officer OR COALESCE(v_guild.wcl_show_parses_public, FALSE);
  v_can_see_consumables := v_is_officer OR COALESCE(v_guild.wcl_show_consumables_public, FALSE);

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'code', r.code,
        'title', r.title,
        'zoneName', r.zone_name,
        'endpointHost', r.endpoint_host,
        'startTime', r.start_time,
        'endTime', r.end_time,
        'durationSec', r.duration_sec,
        'bossKills', r.boss_kills,
        'bossWipes', r.boss_wipes,
        'fights', r.fights,
        'actors', r.actors,
        'rankings', CASE WHEN v_can_see_parses THEN r.rankings ELSE '[]'::jsonb END,
        'consumables', CASE WHEN v_can_see_consumables THEN r.consumables ELSE '[]'::jsonb END,
        'attendanceSyncedCount', r.attendance_synced_count,
        'syncedAt', r.synced_at
      )
      ORDER BY r.start_time DESC
    ),
    '[]'::jsonb
  )
  INTO v_reports
  FROM (
    SELECT * FROM public.wcl_reports
    WHERE guild_id = v_guild_id
    ORDER BY start_time DESC
    LIMIT 25
  ) AS r;

  RETURN jsonb_build_object(
    'isOfficer', v_is_officer,
    'canSeeParses', v_can_see_parses,
    'canSeeConsumables', v_can_see_consumables,
    'reports', v_reports
  );
END;
$$;

REVOKE ALL ON FUNCTION public.has_wcl_credentials(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_wcl_credentials(TEXT) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.set_wcl_credentials(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_wcl_credentials(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.update_wcl_settings(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_wcl_settings(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_wcl_reports(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_wcl_reports(TEXT, TEXT) TO anon, authenticated, service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('raidplanner-raid-helper-sync')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'raidplanner-raid-helper-sync');

    PERFORM cron.schedule(
      'raidplanner-raid-helper-sync',
      '*/30 * * * *',
      $cron$SELECT public.trigger_raid_helper_auto_sync();$cron$
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

NOTIFY pgrst, 'reload schema';
