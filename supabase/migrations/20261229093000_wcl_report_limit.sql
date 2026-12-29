-- Add adjustable per-guild WarcraftLogs report sync limit (default 5, range 1..25).

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS wcl_report_limit INTEGER NOT NULL DEFAULT 5;

DROP FUNCTION IF EXISTS public.update_wcl_settings(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN
);

CREATE OR REPLACE FUNCTION public.update_wcl_settings(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_guild_name TEXT DEFAULT NULL,
  p_server_slug TEXT DEFAULT NULL,
  p_server_region TEXT DEFAULT NULL,
  p_endpoint_host TEXT DEFAULT NULL,
  p_show_parses_public BOOLEAN DEFAULT NULL,
  p_show_consumables_public BOOLEAN DEFAULT NULL,
  p_report_limit INTEGER DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_host TEXT;
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  v_host := CASE
    WHEN p_endpoint_host IS NULL THEN NULL
    ELSE NULLIF(regexp_replace(lower(trim(p_endpoint_host)), '^https?://|/.*$', '', 'g'), '')
  END;

  UPDATE public.guilds
  SET wcl_guild_name = CASE
        WHEN p_guild_name IS NULL THEN wcl_guild_name
        ELSE NULLIF(trim(p_guild_name), '')
      END,
      wcl_server_slug = CASE
        WHEN p_server_slug IS NULL THEN wcl_server_slug
        ELSE NULLIF(lower(trim(p_server_slug)), '')
      END,
      wcl_server_region = CASE
        WHEN p_server_region IS NULL THEN wcl_server_region
        ELSE NULLIF(lower(trim(p_server_region)), '')
      END,
      wcl_endpoint_host = COALESCE(v_host, wcl_endpoint_host),
      wcl_show_parses_public = COALESCE(p_show_parses_public, wcl_show_parses_public),
      wcl_show_consumables_public = COALESCE(p_show_consumables_public, wcl_show_consumables_public),
      wcl_report_limit = CASE
        WHEN p_report_limit IS NULL THEN wcl_report_limit
        ELSE GREATEST(1, LEAST(25, p_report_limit))
      END,
      updated_at = NOW()
  WHERE id = v_guild_id;
END;
$$;

REVOKE ALL ON FUNCTION public.update_wcl_settings(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN, INTEGER
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_wcl_settings(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN, INTEGER
) TO anon, authenticated, service_role;
