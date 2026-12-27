-- ============================================================================
-- Raid-Helper Discord Signup Integration (Option A: Permanent userId Matching)
-- ============================================================================
-- Zero-downtime additive migration:
--   - Stores optional per-guild Raid-Helper API key privately in guild_secrets.
--   - Stores linked Raid-Helper Event ID & cached signup snapshot on raid_plans.
--   - Stores permanent discord_user_id -> raider_id mappings per guild so once
--     an officer matches a Discord user from a dropdown, they auto-match forever.
-- Safe to re-run (idempotent).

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

NOTIFY pgrst, 'reload schema';
