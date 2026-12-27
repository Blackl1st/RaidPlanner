-- ============================================================================
-- Phase 1: Additive Battle.net OAuth & Guild Roster Sync Schema
-- ============================================================================
-- Zero-downtime / backward-compatible migration:
--   - Does NOT modify, drop, or tighten any existing table column or RPC.
--   - Keeps auth_mode = 'passcode' by default so existing officer passcode
--     editing continues working identically for every guild.
--   - Keeps BattleTags and full guild roster snapshots private behind RLS.
-- Safe to re-run (idempotent).

-- 1. Optional Battle.net config columns on public.guilds ----------------------

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS auth_mode TEXT NOT NULL DEFAULT 'passcode';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'guilds_auth_mode_check'
      AND conrelid = 'public.guilds'::regclass
  ) THEN
    ALTER TABLE public.guilds
      ADD CONSTRAINT guilds_auth_mode_check
      CHECK (auth_mode IN ('passcode', 'hybrid', 'bnet'));
  END IF;
END $$;

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS bnet_region TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'guilds_bnet_region_check'
      AND conrelid = 'public.guilds'::regclass
  ) THEN
    ALTER TABLE public.guilds
      ADD CONSTRAINT guilds_bnet_region_check
      CHECK (bnet_region IS NULL OR bnet_region IN ('us', 'eu', 'kr', 'tw'));
  END IF;
END $$;

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS bnet_namespace TEXT;

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS bnet_guild_slug TEXT;

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS bnet_guild_id BIGINT;

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS bnet_officer_ranks INTEGER[] NOT NULL DEFAULT ARRAY[0, 1]::INTEGER[];

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS bnet_import_ranks INTEGER[] NOT NULL DEFAULT ARRAY[0, 1, 3]::INTEGER[];

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS bnet_min_level INTEGER NOT NULL DEFAULT 60;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'guilds_bnet_min_level_check'
      AND conrelid = 'public.guilds'::regclass
  ) THEN
    ALTER TABLE public.guilds
      ADD CONSTRAINT guilds_bnet_min_level_check
      CHECK (bnet_min_level BETWEEN 1 AND 60);
  END IF;
END $$;

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS bnet_rank_labels JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS bnet_last_synced_at TIMESTAMPTZ;

-- Keep manual officer BattleTag/character whitelist private on guild_secrets
-- (guild_secrets has RLS enabled with no public SELECT policy).
ALTER TABLE public.guild_secrets
  ADD COLUMN IF NOT EXISTS bnet_officer_whitelist TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Populate verified WoW: Forever metadata for <Smilers> without changing auth_mode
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

-- 2. Optional Battle.net metadata columns on public.raiders -------------------

ALTER TABLE public.raiders
  ADD COLUMN IF NOT EXISTS bnet_character_id BIGINT;

ALTER TABLE public.raiders
  ADD COLUMN IF NOT EXISTS bnet_character_slug TEXT;

ALTER TABLE public.raiders
  ADD COLUMN IF NOT EXISTS bnet_guild_rank INTEGER;

ALTER TABLE public.raiders
  ADD COLUMN IF NOT EXISTS bnet_level INTEGER;

ALTER TABLE public.raiders
  ADD COLUMN IF NOT EXISTS bnet_synced_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS idx_raiders_guild_plan_bnet_char
  ON public.raiders(guild_id, plan_id, bnet_character_id)
  WHERE bnet_character_id IS NOT NULL;

-- 3. Full Blizzard guild roster snapshot (server-side / officer checks) -------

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

-- 4. Battle.net account link per Supabase Auth user ---------------------------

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

-- 5. Verified Battle.net characters owned by each signed-in user --------------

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

-- 6. Row-Level Security (Strict Least Privilege) ------------------------------

ALTER TABLE public.bnet_guild_roster ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_bnet_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_bnet_characters ENABLE ROW LEVEL SECURITY;

-- Explicitly grant authenticated users read access only to their OWN Battle.net data.
-- All writes (and full guild roster syncs) happen via server-side Edge Functions
-- using the service_role key or future SECURITY DEFINER RPCs.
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

-- 7. Read-Only Helper RPCs (Not wired into write enforcement yet) -------------

-- Internal helper: returns whether a specific user is a verified officer
-- (by guild rank OR private whitelist) for a guild. Restricted from direct
-- client calls so callers cannot probe other users' UUIDs.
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

  -- Check BattleTag whitelist (case-insensitive)
  IF v_whitelist IS NOT NULL AND EXISTS (
    SELECT 1
    FROM unnest(v_whitelist) AS w
    WHERE NULLIF(trim(w), '') IS NOT NULL
      AND lower(trim(w)) = lower(trim(v_battletag))
  ) THEN
    RETURN TRUE;
  END IF;

  -- Check verified character whitelist (by slug)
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

  -- Check verified character in guild roster with an allowed officer rank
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

-- Public-to-authenticated status check for the currently signed-in user ONLY.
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

NOTIFY pgrst, 'reload schema';
