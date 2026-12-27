-- ============================================================================
-- Raid-Helper Auto Event -> Draft Sync (Every 30 Minutes via pg_cron)
-- ============================================================================
-- Zero-downtime additive migration:
--   - Adds server ID, optional channel ID filter, auto-sync toggle, and last
--     sync timestamp on public.guilds.
--   - Adds unique partial index on raid_plans(guild_id, raid_helper_event_id)
--     so concurrent syncs never create duplicate drafts for the same event.
--   - Adds update_raid_helper_settings RPC (officer-gated).
--   - Adds trigger_raid_helper_auto_sync() + pg_cron job (*/30 * * * *).
-- Safe to re-run (idempotent).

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

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('raidplanner-raid-helper-sync')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'raidplanner-raid-helper-sync');

    -- Every 30 minutes: create drafts for new upcoming Raid-Helper events & refresh signups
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
