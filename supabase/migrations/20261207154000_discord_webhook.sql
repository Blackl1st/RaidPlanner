-- Secure Discord Webhook storage in guild_secrets + pg_net dispatch RPC

CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

ALTER TABLE public.guild_secrets
  ADD COLUMN IF NOT EXISTS discord_webhook_url TEXT;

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

GRANT EXECUTE ON FUNCTION public.has_discord_webhook(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_discord_webhook(TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.post_discord_webhook(TEXT, TEXT, JSONB) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
