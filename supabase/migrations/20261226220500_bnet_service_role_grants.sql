-- ============================================================================
-- Phase 2 Fix: Explicit service_role grants for Battle.net Edge Functions
-- ============================================================================
-- Safe & idempotent. Required on Supabase projects where service_role does not
-- inherit default table/function grants on public schema objects.

GRANT USAGE ON SCHEMA public TO service_role;

GRANT SELECT, UPDATE ON public.guilds TO service_role;
GRANT SELECT, UPDATE ON public.raid_plans TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.raiders TO service_role;

GRANT SELECT, INSERT, UPDATE ON public.bnet_guild_roster TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.user_bnet_links TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_bnet_characters TO service_role;

GRANT EXECUTE ON FUNCTION public._is_bnet_officer(TEXT, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.verify_officer_passcode(TEXT, TEXT) TO service_role;

NOTIFY pgrst, 'reload schema';
