-- Site-Admin Support Dashboard (strictly gated server-side by auth.uid() in public.app_admins).
-- Read-only health checks + non-secret guild settings editor with audit logging.
-- NEVER exposes secrets and NEVER touches loot_awards, soft_reserves, or blp_balances.

CREATE TABLE IF NOT EXISTS public.app_admins (
  user_id UUID PRIMARY KEY,
  label TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.app_admins ENABLE ROW LEVEL SECURITY;

INSERT INTO public.app_admins (user_id, label)
VALUES ('c55e4b8f-3726-44a9-a10b-008bea8c50b5', 'Black List (Site Owner)')
ON CONFLICT (user_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.admin_audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id UUID NOT NULL,
  target_guild_id TEXT NOT NULL,
  action TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_log_created
  ON public.admin_audit_log (created_at DESC);

ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, DELETE ON TABLE public.app_admins TO service_role;
GRANT SELECT, INSERT ON TABLE public.admin_audit_log TO service_role;

CREATE OR REPLACE FUNCTION public._assert_site_admin()
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT EXISTS (SELECT 1 FROM public.app_admins WHERE user_id = v_uid) THEN
    RAISE EXCEPTION 'Forbidden: site admin access required.';
  END IF;
  RETURN v_uid;
END;
$$;

CREATE OR REPLACE FUNCTION public.is_site_admin()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN FALSE;
  END IF;
  RETURN EXISTS (SELECT 1 FROM public.app_admins WHERE user_id = auth.uid());
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_get_guilds_health()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public, cron
AS $$
DECLARE
  v_guilds JSONB;
  v_crons JSONB := '[]'::jsonb;
  v_audit JSONB := '[]'::jsonb;
BEGIN
  PERFORM public._assert_site_admin();

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', g.id,
        'name', g.name,
        'tagline', COALESCE(g.tagline, ''),
        'authMode', COALESCE(g.auth_mode, 'hybrid'),
        'enableSoftres', COALESCE(g.enable_softres, TRUE),
        'bnetRegion', COALESCE(g.bnet_region, 'us'),
        'bnetNamespace', COALESCE(g.bnet_namespace, 'profile-forever-us'),
        'bnetGuildSlug', COALESCE(g.bnet_guild_slug, ''),
        'bnetGuildId', g.bnet_guild_id,
        'bnetOfficerMaxRank', COALESCE(g.bnet_officer_max_rank, 1),
        'bnetImportRanks', COALESCE(g.bnet_import_ranks, ARRAY[0, 1, 3]::INTEGER[]),
        'bnetMinLevel', COALESCE(g.bnet_min_level, 60),
        'bnetLastSyncedAt', g.bnet_last_synced_at,
        'raidHelperServerId', COALESCE(g.raid_helper_server_id, ''),
        'raidHelperChannelId', COALESCE(g.raid_helper_channel_id, ''),
        'raidHelperAutoSync', COALESCE(g.raid_helper_auto_sync, FALSE),
        'raidHelperLastSyncedAt', g.raid_helper_last_synced_at,
        'wclGuildName', COALESCE(g.wcl_guild_name, ''),
        'wclServerSlug', COALESCE(g.wcl_server_slug, ''),
        'wclServerRegion', COALESCE(g.wcl_server_region, 'us'),
        'wclEndpointHost', COALESCE(g.wcl_endpoint_host, 'forever.warcraftlogs.com'),
        'wclShowParsesPublic', COALESCE(g.wcl_show_parses_public, FALSE),
        'wclShowConsumablesPublic', COALESCE(g.wcl_show_consumables_public, FALSE),
        'wclLastSyncedAt', g.wcl_last_synced_at,
        'srAutoCreateEnabled', COALESCE(g.sr_auto_create_enabled, FALSE),
        'srCarryOverEnabled', COALESCE(g.sr_carry_over_enabled, TRUE),
        'srDiscordRoleId', COALESCE(g.sr_discord_role_id, ''),
        'srDefaultLockDay', COALESCE(g.sr_default_lock_day, 2),
        'srDefaultLockTime', COALESCE(g.sr_default_lock_time, '20:00'),
        'srDefaultEnabledRaids', COALESCE(g.sr_default_enabled_raids, ARRAY['hyjal-summit']::TEXT[]),
        'hasDiscordWebhook', COALESCE(length(trim(gs.discord_webhook_url)) > 0, FALSE),
        'hasRaidHelperKey', COALESCE(length(trim(gs.raid_helper_api_key)) > 0, FALSE),
        'hasWclCredentials', COALESCE(length(trim(gs.wcl_client_id)) > 0 AND length(trim(gs.wcl_client_secret)) > 0, FALSE),
        'rosterTotal', (SELECT COUNT(*) FROM public.raiders r WHERE r.guild_id = g.id),
        'activeRaiders', (SELECT COUNT(*) FROM public.raiders r WHERE r.guild_id = g.id AND COALESCE(r.is_non_raider, FALSE) = FALSE),
        'bnetMembersCount', (SELECT COUNT(*) FROM public.bnet_guild_roster gr WHERE gr.guild_id = g.id AND gr.in_guild = TRUE),
        'professionsCount', (SELECT COUNT(*) FROM public.bnet_character_professions cp WHERE cp.guild_id = g.id),
        'srWeeksCount', (SELECT COUNT(*) FROM public.sr_weeks sw WHERE sw.guild_id = g.id),
        'latestSrWeekLabel', (SELECT sw.label FROM public.sr_weeks sw WHERE sw.guild_id = g.id ORDER BY sw.week_start DESC LIMIT 1),
        'latestSrWeekLocked', (SELECT sw.locked FROM public.sr_weeks sw WHERE sw.guild_id = g.id ORDER BY sw.week_start DESC LIMIT 1),
        'wclReportsCount', (SELECT COUNT(*) FROM public.wcl_reports wr WHERE wr.guild_id = g.id),
        'attendanceCount', (SELECT COUNT(*) FROM public.raid_attendance ra WHERE ra.guild_id = g.id)
      )
      ORDER BY g.id ASC
    ),
    '[]'::jsonb
  )
  INTO v_guilds
  FROM public.guilds g
  LEFT JOIN public.guild_secrets gs ON gs.guild_id = g.id;

  BEGIN
    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'jobname', j.jobname,
          'schedule', j.schedule,
          'active', j.active,
          'lastStatus', lr.status,
          'lastRunAt', lr.start_time
        )
        ORDER BY j.jobname ASC
      ),
      '[]'::jsonb
    )
    INTO v_crons
    FROM cron.job j
    LEFT JOIN LATERAL (
      SELECT d.status, d.start_time
      FROM cron.job_run_details d
      WHERE d.jobid = j.jobid
      ORDER BY d.start_time DESC
      LIMIT 1
    ) lr ON TRUE;
  EXCEPTION WHEN OTHERS THEN
    v_crons := '[]'::jsonb;
  END;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', a.id,
        'targetGuildId', a.target_guild_id,
        'action', a.action,
        'details', a.details,
        'createdAt', a.created_at
      )
      ORDER BY a.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_audit
  FROM (
    SELECT * FROM public.admin_audit_log ORDER BY created_at DESC LIMIT 12
  ) a;

  RETURN jsonb_build_object(
    'guilds', v_guilds,
    'crons', v_crons,
    'auditLogs', v_audit
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_guild_settings(
  p_target_guild_id TEXT,
  p_settings JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_uid UUID;
  v_guild_id TEXT := lower(trim(COALESCE(p_target_guild_id, '')));
  v_changed_keys JSONB;
BEGIN
  v_admin_uid := public._assert_site_admin();

  IF v_guild_id = '' OR NOT EXISTS (SELECT 1 FROM public.guilds WHERE id = v_guild_id) THEN
    RAISE EXCEPTION 'Guild "%" not found.', v_guild_id;
  END IF;

  IF p_settings IS NULL OR jsonb_typeof(p_settings) <> 'object' THEN
    RAISE EXCEPTION 'Settings payload must be a JSON object.';
  END IF;

  UPDATE public.guilds SET
    name = CASE WHEN p_settings ? 'name' THEN COALESCE(NULLIF(trim(p_settings->>'name'), ''), name) ELSE name END,
    tagline = CASE WHEN p_settings ? 'tagline' THEN COALESCE(trim(p_settings->>'tagline'), '') ELSE tagline END,
    auth_mode = CASE
      WHEN p_settings ? 'authMode' AND (p_settings->>'authMode') IN ('passcode', 'hybrid', 'bnet_only')
        THEN p_settings->>'authMode'
      ELSE auth_mode
    END,
    enable_softres = CASE WHEN p_settings ? 'enableSoftres' THEN (p_settings->>'enableSoftres')::BOOLEAN ELSE enable_softres END,
    bnet_region = CASE WHEN p_settings ? 'bnetRegion' THEN COALESCE(NULLIF(lower(trim(p_settings->>'bnetRegion')), ''), 'us') ELSE bnet_region END,
    bnet_namespace = CASE WHEN p_settings ? 'bnetNamespace' THEN COALESCE(NULLIF(trim(p_settings->>'bnetNamespace'), ''), 'profile-forever-us') ELSE bnet_namespace END,
    bnet_guild_slug = CASE WHEN p_settings ? 'bnetGuildSlug' THEN NULLIF(lower(trim(p_settings->>'bnetGuildSlug')), '') ELSE bnet_guild_slug END,
    bnet_officer_max_rank = CASE WHEN p_settings ? 'bnetOfficerMaxRank' THEN GREATEST(0, LEAST(10, (p_settings->>'bnetOfficerMaxRank')::INTEGER)) ELSE bnet_officer_max_rank END,
    bnet_min_level = CASE WHEN p_settings ? 'bnetMinLevel' THEN GREATEST(1, LEAST(80, (p_settings->>'bnetMinLevel')::INTEGER)) ELSE bnet_min_level END,
    raid_helper_server_id = CASE WHEN p_settings ? 'raidHelperServerId' THEN NULLIF(trim(p_settings->>'raidHelperServerId'), '') ELSE raid_helper_server_id END,
    raid_helper_channel_id = CASE WHEN p_settings ? 'raidHelperChannelId' THEN NULLIF(trim(p_settings->>'raidHelperChannelId'), '') ELSE raid_helper_channel_id END,
    raid_helper_auto_sync = CASE WHEN p_settings ? 'raidHelperAutoSync' THEN (p_settings->>'raidHelperAutoSync')::BOOLEAN ELSE raid_helper_auto_sync END,
    wcl_guild_name = CASE WHEN p_settings ? 'wclGuildName' THEN NULLIF(trim(p_settings->>'wclGuildName'), '') ELSE wcl_guild_name END,
    wcl_server_slug = CASE WHEN p_settings ? 'wclServerSlug' THEN NULLIF(lower(trim(p_settings->>'wclServerSlug')), '') ELSE wcl_server_slug END,
    wcl_server_region = CASE WHEN p_settings ? 'wclServerRegion' THEN COALESCE(NULLIF(lower(trim(p_settings->>'wclServerRegion')), ''), 'us') ELSE wcl_server_region END,
    wcl_endpoint_host = CASE WHEN p_settings ? 'wclEndpointHost' THEN COALESCE(NULLIF(trim(p_settings->>'wclEndpointHost'), ''), 'forever.warcraftlogs.com') ELSE wcl_endpoint_host END,
    wcl_show_parses_public = CASE WHEN p_settings ? 'wclShowParsesPublic' THEN (p_settings->>'wclShowParsesPublic')::BOOLEAN ELSE wcl_show_parses_public END,
    wcl_show_consumables_public = CASE WHEN p_settings ? 'wclShowConsumablesPublic' THEN (p_settings->>'wclShowConsumablesPublic')::BOOLEAN ELSE wcl_show_consumables_public END,
    sr_auto_create_enabled = CASE WHEN p_settings ? 'srAutoCreateEnabled' THEN (p_settings->>'srAutoCreateEnabled')::BOOLEAN ELSE sr_auto_create_enabled END,
    sr_carry_over_enabled = CASE WHEN p_settings ? 'srCarryOverEnabled' THEN (p_settings->>'srCarryOverEnabled')::BOOLEAN ELSE sr_carry_over_enabled END,
    sr_discord_role_id = CASE WHEN p_settings ? 'srDiscordRoleId' THEN NULLIF(trim(p_settings->>'srDiscordRoleId'), '') ELSE sr_discord_role_id END,
    sr_default_lock_day = CASE WHEN p_settings ? 'srDefaultLockDay' THEN GREATEST(0, LEAST(6, (p_settings->>'srDefaultLockDay')::INTEGER)) ELSE sr_default_lock_day END,
    sr_default_lock_time = CASE WHEN p_settings ? 'srDefaultLockTime' THEN COALESCE(NULLIF(trim(p_settings->>'srDefaultLockTime'), ''), '20:00') ELSE sr_default_lock_time END,
    updated_at = NOW()
  WHERE id = v_guild_id;

  SELECT COALESCE(jsonb_agg(k ORDER BY k), '[]'::jsonb)
  INTO v_changed_keys
  FROM jsonb_object_keys(p_settings) AS k;

  INSERT INTO public.admin_audit_log (admin_user_id, target_guild_id, action, details)
  VALUES (v_admin_uid, v_guild_id, 'update_guild_settings', jsonb_build_object('fields', v_changed_keys));

  RETURN jsonb_build_object('ok', TRUE, 'guildId', v_guild_id, 'fields', v_changed_keys);
END;
$$;

REVOKE ALL ON FUNCTION public._assert_site_admin() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_site_admin() TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_get_guilds_health() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_get_guilds_health() TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_update_guild_settings(TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_guild_settings(TEXT, JSONB) TO authenticated, service_role;
