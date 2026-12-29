-- Global shared cache of Blizzard recipe details (reagents/mats + crafted item ID)
-- Fetched on-demand once per recipe across all guilds to minimize Blizzard API usage.

CREATE TABLE IF NOT EXISTS public.recipe_details_cache (
  recipe_id INTEGER PRIMARY KEY,
  namespace TEXT NOT NULL DEFAULT 'static-classic1x-us',
  name TEXT NOT NULL DEFAULT '',
  crafted_item_id BIGINT,
  crafted_item_name TEXT,
  crafted_quantity INTEGER,
  description TEXT,
  reagents JSONB NOT NULL DEFAULT '[]'::jsonb,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.recipe_details_cache ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS recipe_details_public_select ON public.recipe_details_cache;
CREATE POLICY recipe_details_public_select
  ON public.recipe_details_cache FOR SELECT
  TO anon, authenticated
  USING (TRUE);

GRANT SELECT ON public.recipe_details_cache TO anon, authenticated;
GRANT ALL ON public.recipe_details_cache TO service_role;
