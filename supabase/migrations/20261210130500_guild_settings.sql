-- Guild visibility & feature flags: hide draft from read-only raiders + toggle Loot & Soft-Res tab

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS hide_draft_public BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS enable_softres BOOLEAN NOT NULL DEFAULT TRUE;

DROP FUNCTION IF EXISTS public.update_guild_profile(TEXT, TEXT, TEXT, TEXT);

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

GRANT EXECUTE ON FUNCTION public.update_guild_profile(TEXT, TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
