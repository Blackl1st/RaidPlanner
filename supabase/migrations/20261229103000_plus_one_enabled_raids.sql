-- Per-guild raid filter for MS > OS (+1) loot tracking.
-- Defaults to all raids for broad guild compatibility; sets <Smilers> to Hyjal Summit only.

ALTER TABLE public.guilds
  ADD COLUMN IF NOT EXISTS plus_one_enabled_raids TEXT[] NOT NULL
    DEFAULT ARRAY['hyjal-summit', 'barrow-deeps', 'onyxias-lair']::TEXT[];

UPDATE public.guilds
SET plus_one_enabled_raids = ARRAY['hyjal-summit']::TEXT[]
WHERE id = 'smilers';

DROP FUNCTION IF EXISTS public.set_guild_loot_mode(TEXT, TEXT, TEXT, TEXT, BOOLEAN);

CREATE OR REPLACE FUNCTION public.set_guild_loot_mode(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_loot_mode TEXT,
  p_plus_one_reset_mode TEXT DEFAULT NULL,
  p_plus_one_os_counts BOOLEAN DEFAULT NULL,
  p_plus_one_enabled_raids TEXT[] DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_mode TEXT := lower(trim(COALESCE(p_loot_mode, 'softres')));
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, COALESCE(p_passcode, ''));

  IF v_mode NOT IN ('softres', 'softres_plus1', 'loot_council', 'ms_os_plus1', 'history_only') THEN
    RAISE EXCEPTION 'Invalid loot mode: %', v_mode;
  END IF;

  IF p_plus_one_reset_mode IS NOT NULL AND p_plus_one_reset_mode NOT IN ('weekly', 'per_raid', 'manual') THEN
    RAISE EXCEPTION 'Invalid +1 reset mode: %', p_plus_one_reset_mode;
  END IF;

  UPDATE public.guilds
  SET loot_mode = v_mode,
      enable_softres = (v_mode IN ('softres', 'softres_plus1')),
      plus_one_reset_mode = COALESCE(p_plus_one_reset_mode, plus_one_reset_mode),
      plus_one_os_counts = COALESCE(p_plus_one_os_counts, plus_one_os_counts),
      plus_one_enabled_raids = CASE
        WHEN p_plus_one_enabled_raids IS NULL THEN plus_one_enabled_raids
        ELSE p_plus_one_enabled_raids
      END
  WHERE id = v_guild_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_guild_loot_mode(TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT[]) TO anon, authenticated;
