-- ============================================================================
-- Per-Officer Battle.net-Tied Desktop Sync Tokens (Gargul)
-- ============================================================================
-- Zero-downtime additive migration:
--   - Stores one SHA-256 hashed desktop sync token per (guild_id, auth.user).
--   - Only verified Battle.net officers (auth.uid() + _is_bnet_officer) can
--     generate, rotate, or revoke their own personal token.
--   - Rotating or revoking one officer's token never affects other officers.
--   - _verify_guild_sync_token re-checks _is_bnet_officer live, so demoted or
--     departed officers automatically lose sync access.
--   - Keeps legacy guild_secrets.sync_token_hash read fallback so existing
--     desktop apps keep working until each officer swaps to a personal token.
--   - Revokes public/anon/authenticated EXECUTE on legacy shared token minting
--     RPCs so tokens can only be generated per verified Battle.net officer.
-- Safe to re-run (idempotent).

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

  -- 1. Check per-officer Battle.net-tied tokens and live-verify officer status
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

  -- 2. Backward-compatible fallback for any existing legacy guild token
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

-- Tighten legacy shared token minting RPCs so only per-officer Battle.net tokens can be created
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

NOTIFY pgrst, 'reload schema';
