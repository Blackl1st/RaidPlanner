-- Interactive Discord Bot buttons support for Craft Requests (Claim / Mark Done / Reopen).
-- Cancel remains strictly web-only (never exposed as a Discord button).

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS craft_discord_channel_id TEXT;

ALTER TABLE public.craft_requests
  ADD COLUMN IF NOT EXISTS discord_channel_id TEXT,
  ADD COLUMN IF NOT EXISTS discord_message_id TEXT;

-- Enable live Supabase Realtime updates on craft_requests so Discord button clicks
-- reflect instantly inside the website's right-hand Craft Queue sidebar.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'craft_requests'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.craft_requests;
    END IF;
  END IF;
END $$;

-- Officer RPC to configure the Discord channel ID used for interactive Craft Request buttons.
CREATE OR REPLACE FUNCTION public.set_craft_discord_channel(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_channel_id TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_channel TEXT := NULLIF(trim(COALESCE(p_channel_id, '')), '');
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, COALESCE(p_passcode, ''));

  IF v_channel IS NOT NULL AND v_channel !~ '^\d{5,32}$' THEN
    RAISE EXCEPTION 'Discord Channel ID must be numeric (enable Developer Mode → Copy Channel ID).';
  END IF;

  UPDATE public.guilds
  SET craft_discord_channel_id = v_channel
  WHERE id = v_guild_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_craft_discord_channel(TEXT, TEXT, TEXT) TO anon, authenticated;
