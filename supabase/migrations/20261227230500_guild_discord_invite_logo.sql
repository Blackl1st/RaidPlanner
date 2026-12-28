-- Add optional Discord invite link and fetched guild icon URL for custom guild branding.

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS discord_invite_url TEXT,
  ADD COLUMN IF NOT EXISTS logo_url TEXT;

GRANT SELECT, UPDATE ON TABLE public.guilds TO service_role;
