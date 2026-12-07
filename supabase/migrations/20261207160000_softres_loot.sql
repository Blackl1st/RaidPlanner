-- Soft-Res & Loot Rules configuration stored per raid night preset

ALTER TABLE public.raid_plans
  ADD COLUMN IF NOT EXISTS softres_config JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE OR REPLACE FUNCTION public.save_softres_config(
  p_plan_id TEXT,
  p_passcode TEXT,
  p_officer_name TEXT,
  p_softres_config JSONB
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  PERFORM public._assert_officer_passcode('default', p_passcode);

  UPDATE public.raid_plans
  SET softres_config = COALESCE(p_softres_config, '{}'::jsonb),
      updated_by = COALESCE(NULLIF(trim(p_officer_name), ''), 'Officer'),
      updated_at = NOW()
  WHERE id = COALESCE(NULLIF(trim(p_plan_id), ''), 'default');
END;
$$;

GRANT EXECUTE ON FUNCTION public.save_softres_config(TEXT, TEXT, TEXT, JSONB) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
