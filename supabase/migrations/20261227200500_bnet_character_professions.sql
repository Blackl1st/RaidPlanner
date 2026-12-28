-- Store Battle.net WoW: Forever character professions, skill levels, and
-- known recipes synced from /profile/wow/character/{slug}/professions?namespace=profile-forever-{region}.

CREATE TABLE IF NOT EXISTS public.bnet_character_professions (
  guild_id TEXT NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  bnet_character_id BIGINT NOT NULL DEFAULT 0,
  character_slug TEXT NOT NULL,
  character_name TEXT NOT NULL,
  profession_id INTEGER NOT NULL,
  profession_name TEXT NOT NULL,
  is_primary BOOLEAN NOT NULL DEFAULT TRUE,
  skill_points INTEGER NOT NULL DEFAULT 0,
  max_skill_points INTEGER NOT NULL DEFAULT 0,
  known_recipes JSONB NOT NULL DEFAULT '[]'::jsonb,
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (guild_id, character_slug, profession_id)
);

CREATE INDEX IF NOT EXISTS idx_bnet_char_prof_guild_prof
  ON public.bnet_character_professions (guild_id, profession_name);

CREATE INDEX IF NOT EXISTS idx_bnet_char_prof_guild_slug
  ON public.bnet_character_professions (guild_id, character_slug);

ALTER TABLE public.bnet_character_professions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "bnet_character_professions_public_read"
  ON public.bnet_character_professions;
CREATE POLICY "bnet_character_professions_public_read"
  ON public.bnet_character_professions
  FOR SELECT
  USING (true);

GRANT SELECT ON TABLE public.bnet_character_professions TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.bnet_character_professions TO service_role;
