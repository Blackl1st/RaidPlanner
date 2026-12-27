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

NOTIFY pgrst, 'reload schema';
