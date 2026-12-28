-- Remember deleted loot_awards dedupe_keys so the Gargul desktop app
-- never re-inserts a mistake an officer already removed on the website.

CREATE TABLE IF NOT EXISTS public.loot_award_tombstones (
  guild_id TEXT NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  dedupe_key TEXT NOT NULL,
  deleted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (guild_id, dedupe_key)
);

ALTER TABLE public.loot_award_tombstones ENABLE ROW LEVEL SECURITY;

-- Internal only (written via SECURITY DEFINER RPC, read by gargul-sync service_role).
GRANT SELECT, INSERT, DELETE ON TABLE public.loot_award_tombstones TO service_role;

CREATE OR REPLACE FUNCTION public.delete_loot_award(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_award_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_dedupe_key TEXT;
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);

  SELECT dedupe_key INTO v_dedupe_key
  FROM public.loot_awards
  WHERE id = p_award_id AND guild_id = v_guild_id;

  IF v_dedupe_key IS NOT NULL AND length(trim(v_dedupe_key)) > 0 THEN
    INSERT INTO public.loot_award_tombstones (guild_id, dedupe_key, deleted_at)
    VALUES (v_guild_id, trim(v_dedupe_key), NOW())
    ON CONFLICT (guild_id, dedupe_key) DO UPDATE SET deleted_at = NOW();
  END IF;

  DELETE FROM public.loot_awards WHERE id = p_award_id AND guild_id = v_guild_id;
END;
$$;

-- One-time cleanup: remove Cornelius Slimecheeks' misassigned Corrupted Chestguard
-- of the Sentinel (already logged to Black List) and tombstone its Gargul checksum.
INSERT INTO public.loot_award_tombstones (guild_id, dedupe_key, deleted_at)
VALUES ('smilers', '19535780728169945950', NOW())
ON CONFLICT (guild_id, dedupe_key) DO NOTHING;

DELETE FROM public.loot_awards
WHERE id = '70cde489-65f4-43a1-a1bf-15dca420d1e8'
  AND guild_id = 'smilers'
  AND item_id = 279025;
