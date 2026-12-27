-- ============================================================================
-- Phase 3: Dual-Auth ("Hybrid" & "Battle.net Only") + Guild BNet Settings RPC
-- ============================================================================
-- Zero-downtime / backward-compatible migration:
--   - Keeps exact parameter signature on _assert_officer_passcode(TEXT, TEXT)
--     so zero existing RPCs need to be dropped or recreated.
--   - auth_mode = 'passcode': exact existing passcode behavior.
--   - auth_mode = 'hybrid'  : verified Battle.net officer OR passcode works.
--   - auth_mode = 'bnet'    : verified Battle.net officer ONLY (passcode disabled).
--   - Adds update_guild_bnet_settings RPC with lockout-prevention checks.
-- Safe to re-run (idempotent).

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

  -- In hybrid or bnet mode, allow verified Battle.net officers directly via auth.uid()
  IF v_auth_mode IN ('hybrid', 'bnet')
     AND auth.uid() IS NOT NULL
     AND public._is_bnet_officer(v_guild_id, auth.uid()) THEN
    RETURN;
  END IF;

  -- In bnet-only mode, reject passcode-only edits even if the old passcode matches
  IF v_auth_mode = 'bnet' THEN
    RAISE EXCEPTION 'Battle.net officer verification required (passcode editing is disabled for this guild)';
  END IF;

  -- In passcode or hybrid mode, fall back to officer passcode check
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

  -- Safety guardrail: prevent accidental lockout when switching to bnet-only mode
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
