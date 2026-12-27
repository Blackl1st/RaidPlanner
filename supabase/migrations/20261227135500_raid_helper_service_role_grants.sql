-- ============================================================================
-- Fix: Explicit service_role grants required by raid-helper-sync Edge Function
-- ============================================================================
-- On this Supabase project, service_role requires explicit table grants:
--   - guild_secrets SELECT (to read raid_helper_api_key)
--   - raid_plans SELECT, INSERT, UPDATE (to create auto-drafts)
--   - raid_groups SELECT, INSERT, UPDATE (to create empty Raid 1 / Raid 2 slots)
-- Safe & idempotent.

GRANT SELECT ON public.guild_secrets TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.raid_plans TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.raid_groups TO service_role;

NOTIFY pgrst, 'reload schema';
