-- Add hybrid 'softres_plus1' loot mode: Soft-Res + BLP for reserved items, MS > OS (+1) for non-SR items.

DO $$
DECLARE
  v_conname TEXT;
BEGIN
  SELECT conname INTO v_conname
  FROM pg_constraint
  WHERE conrelid = 'public.guilds'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%loot_mode%';
  IF v_conname IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.guilds DROP CONSTRAINT %I', v_conname);
  END IF;
END $$;

ALTER TABLE public.guilds
  ADD CONSTRAINT guilds_loot_mode_check
    CHECK (loot_mode IN ('softres', 'softres_plus1', 'loot_council', 'ms_os_plus1', 'history_only'));

CREATE OR REPLACE FUNCTION public.set_guild_loot_mode(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_loot_mode TEXT,
  p_plus_one_reset_mode TEXT DEFAULT NULL,
  p_plus_one_os_counts BOOLEAN DEFAULT NULL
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
      plus_one_os_counts = COALESCE(p_plus_one_os_counts, plus_one_os_counts)
  WHERE id = v_guild_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_guild_loot_mode(TEXT, TEXT, TEXT, TEXT, BOOLEAN) TO anon, authenticated;

-- Enable hybrid Soft-Res + BLP + MS>OS(+1) for <Smilers>
UPDATE public.guilds
SET loot_mode = 'softres_plus1',
    enable_softres = TRUE
WHERE id = 'smilers';
