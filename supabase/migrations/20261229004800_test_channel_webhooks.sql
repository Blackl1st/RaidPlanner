-- Officer-only RPC to send a test Discord embed to the separate
-- Craft Requests or Planned Absences webhook channel.

CREATE OR REPLACE FUNCTION public.test_channel_discord_webhook(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_channel TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, net
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_channel TEXT := lower(trim(COALESCE(p_channel, '')));
  v_webhook TEXT;
  v_guild_name TEXT;
  v_title TEXT;
  v_desc TEXT;
  v_color INTEGER;
  v_footer TEXT;
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, COALESCE(p_passcode, ''));

  IF v_channel NOT IN ('craft', 'absence') THEN
    RAISE EXCEPTION 'Invalid webhook channel.';
  END IF;

  SELECT
    CASE
      WHEN v_channel = 'craft' THEN gs.craft_discord_webhook_url
      ELSE gs.absence_discord_webhook_url
    END,
    g.name
  INTO v_webhook, v_guild_name
  FROM public.guilds g
  LEFT JOIN public.guild_secrets gs ON gs.guild_id = g.id
  WHERE g.id = v_guild_id;

  IF v_webhook IS NULL OR v_webhook !~ '^https://(discord|discordapp)\.com/api/webhooks/' THEN
    RAISE EXCEPTION 'Save a valid Discord webhook URL first before testing.';
  END IF;

  IF v_channel = 'craft' THEN
    v_title := '🔨 Craft Requests Webhook Test';
    v_desc := 'Your separate **Craft Requests** channel is connected and ready for guild craft pings!';
    v_color := 16098851;
    v_footer := COALESCE(v_guild_name, v_guild_id) || ' · Craft Queue';
  ELSE
    v_title := '📅 Planned Absences Webhook Test';
    v_desc := 'Your separate **Planned Absences** channel is connected and ready for vacation notices!';
    v_color := 3718648;
    v_footer := COALESCE(v_guild_name, v_guild_id) || ' · Absences';
  END IF;

  PERFORM net.http_post(
    url := v_webhook,
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := jsonb_build_object(
      'allowed_mentions', jsonb_build_object('parse', '[]'::jsonb),
      'embeds', jsonb_build_array(
        jsonb_build_object(
          'title', v_title,
          'description', v_desc,
          'color', v_color,
          'footer', jsonb_build_object('text', v_footer)
        )
      )
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.test_channel_discord_webhook(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.test_channel_discord_webhook(TEXT, TEXT, TEXT) TO anon, authenticated, service_role;
