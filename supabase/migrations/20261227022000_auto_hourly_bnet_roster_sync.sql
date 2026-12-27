-- ============================================================================
-- Automatic Hourly Battle.net Roster Sync (pg_cron + pg_net)
-- ============================================================================
-- Zero-downtime additive migration:
--   - Stores an internal cron secret in public.system_cron_secrets (RLS locked,
--     service_role / SECURITY DEFINER only — never exposed to browsers).
--   - Schedules pg_cron to call bnet-sync-roster every 60 minutes ('0 * * * *')
--     for every guild with bnet_guild_slug configured, using each guild's saved
--     bnet_import_ranks and bnet_min_level.
-- Safe to re-run (idempotent).

CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

CREATE TABLE IF NOT EXISTS public.system_cron_secrets (
  name TEXT PRIMARY KEY,
  secret TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.system_cron_secrets ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.system_cron_secrets FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.system_cron_secrets TO service_role;

INSERT INTO public.system_cron_secrets (name, secret)
VALUES ('bnet_roster_sync', encode(extensions.gen_random_bytes(32), 'hex'))
ON CONFLICT (name) DO NOTHING;

CREATE OR REPLACE FUNCTION public.trigger_hourly_bnet_roster_sync()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_secret TEXT;
  v_url TEXT := 'https://hskoqnufzjysevkwvkpd.supabase.co/functions/v1/bnet-sync-roster';
BEGIN
  SELECT secret INTO v_secret
  FROM public.system_cron_secrets
  WHERE name = 'bnet_roster_sync'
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

REVOKE ALL ON FUNCTION public.trigger_hourly_bnet_roster_sync() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trigger_hourly_bnet_roster_sync() TO service_role;

-- Optional pg_cron job (safe no-op if pg_cron isn't enabled)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('raidplanner-hourly-bnet-roster-sync')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'raidplanner-hourly-bnet-roster-sync');

    -- Every 60 minutes on the hour
    PERFORM cron.schedule(
      'raidplanner-hourly-bnet-roster-sync',
      '0 * * * *',
      $cron$SELECT public.trigger_hourly_bnet_roster_sync();$cron$
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

NOTIFY pgrst, 'reload schema';
