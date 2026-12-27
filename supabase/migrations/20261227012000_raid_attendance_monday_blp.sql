-- ============================================================================
-- Raid Attendance Tracking & Monday-End Attendance-Aware +10 Bonus Roll (BLP)
-- ============================================================================
-- WoW raid week runs Tuesday -> Monday.
-- When finalizing a week:
--   - Won >= 1 'soft_reserve' item in that week -> Bonus Roll resets to 0.
--   - Else if attendance snapshots exist for that week:
--       * Attended >= 1 enabled raid encounter AND won 0 total loot -> +10 BLP
--       * Did NOT attend -> unchanged (no +10 for skipping raid!)
--   - Else (no attendance snapshots logged for that week yet):
--       * Falls back to SR participants with 0 loot -> +10 BLP
--   - Won MS/OS only (no SR win) -> unchanged.
-- Safe to re-run (idempotent).

-- 1. Raid Attendance Snapshots (uploaded by RaidPlannerSync addon + desktop app)
CREATE TABLE IF NOT EXISTS public.raid_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id TEXT NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  week_id UUID REFERENCES public.sr_weeks(id) ON DELETE SET NULL,
  raid_id TEXT NOT NULL DEFAULT '',
  instance_name TEXT NOT NULL DEFAULT '',
  encounter_name TEXT NOT NULL DEFAULT '',
  member_count INTEGER NOT NULL DEFAULT 0,
  attendees JSONB NOT NULL DEFAULT '[]'::jsonb,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  source TEXT NOT NULL DEFAULT 'addon',
  dedupe_key TEXT NOT NULL,
  UNIQUE (guild_id, dedupe_key)
);

CREATE INDEX IF NOT EXISTS idx_raid_attendance_guild_week
  ON public.raid_attendance(guild_id, week_id, recorded_at DESC);

ALTER TABLE public.raid_attendance ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.raid_attendance TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.raid_attendance TO service_role;

DROP POLICY IF EXISTS "Public read raid_attendance" ON public.raid_attendance;
CREATE POLICY "Public read raid_attendance" ON public.raid_attendance
  FOR SELECT TO anon, authenticated USING (true);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'raid_attendance'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.raid_attendance;
  END IF;
END $$;

-- 2. Internal BLP finalizer (shared by officer RPC + automatic Monday cron)
CREATE OR REPLACE FUNCTION public._finalize_sr_week_blp_internal(
  p_guild_id TEXT,
  p_week_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_week RECORD;
  v_has_attendance BOOLEAN := FALSE;
  v_char RECORD;
  v_sr_wins INTEGER;
  v_total_wins INTEGER;
  v_attended BOOLEAN;
  v_reset_count INTEGER := 0;
  v_boosted_count INTEGER := 0;
  v_skipped_absent INTEGER := 0;
  v_unchanged_count INTEGER := 0;
BEGIN
  SELECT * INTO v_week
  FROM public.sr_weeks
  WHERE id = p_week_id AND guild_id = v_guild_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Raid week not found.';
  END IF;

  IF v_week.blp_finalized_at IS NOT NULL THEN
    RAISE EXCEPTION 'Bonus rolls for "%" were already finalized on %.', v_week.label, v_week.blp_finalized_at;
  END IF;

  -- Check if we have real raid attendance recorded for this week's enabled raids
  SELECT EXISTS (
    SELECT 1
    FROM public.raid_attendance ra
    WHERE ra.guild_id = v_guild_id
      AND ra.week_id = p_week_id
      AND (
        array_length(v_week.enabled_raids, 1) IS NULL
        OR ra.raid_id = ''
        OR ra.raid_id = ANY(v_week.enabled_raids)
      )
  ) INTO v_has_attendance;

  -- Evaluate every distinct character who SR'd, won loot, or attended this week
  FOR v_char IN
    SELECT DISTINCT
      sub.bnet_character_id,
      sub.character_name,
      sub.character_slug
    FROM (
      SELECT sr.bnet_character_id, sr.character_name, sr.character_slug
      FROM public.soft_reserves sr
      WHERE sr.week_id = p_week_id AND sr.guild_id = v_guild_id

      UNION ALL

      SELECT la.bnet_character_id, la.character_name, la.character_slug
      FROM public.loot_awards la
      WHERE la.week_id = p_week_id
        AND la.guild_id = v_guild_id
        AND la.bnet_character_id IS NOT NULL

      UNION ALL

      SELECT
        COALESCE(NULLIF(att->>'bnet_character_id', '')::BIGINT, gr.bnet_character_id) AS bnet_character_id,
        COALESCE(gr.display_name, att->>'character_name') AS character_name,
        COALESCE(gr.character_slug, att->>'character_slug') AS character_slug
      FROM public.raid_attendance ra
      CROSS JOIN LATERAL jsonb_array_elements(COALESCE(ra.attendees, '[]'::jsonb)) AS att
      LEFT JOIN public.bnet_guild_roster gr
        ON gr.guild_id = v_guild_id
       AND (
         lower(gr.display_name) = lower(COALESCE(att->>'character_name', ''))
         OR lower(gr.character_slug) = lower(COALESCE(att->>'character_slug', ''))
       )
      WHERE ra.guild_id = v_guild_id
        AND ra.week_id = p_week_id
        AND COALESCE(NULLIF(att->>'bnet_character_id', '')::BIGINT, gr.bnet_character_id) IS NOT NULL
        AND (
          array_length(v_week.enabled_raids, 1) IS NULL
          OR ra.raid_id = ''
          OR ra.raid_id = ANY(v_week.enabled_raids)
        )
    ) AS sub
    WHERE sub.bnet_character_id IS NOT NULL
  LOOP
    SELECT
      COUNT(*) FILTER (WHERE la.category = 'soft_reserve'),
      COUNT(*)
    INTO v_sr_wins, v_total_wins
    FROM public.loot_awards la
    WHERE la.guild_id = v_guild_id
      AND la.week_id = p_week_id
      AND (
        la.bnet_character_id = v_char.bnet_character_id
        OR lower(la.character_slug) = lower(v_char.character_slug)
      );

    IF v_has_attendance THEN
      SELECT EXISTS (
        SELECT 1
        FROM public.raid_attendance ra
        CROSS JOIN LATERAL jsonb_array_elements(COALESCE(ra.attendees, '[]'::jsonb)) AS att
        WHERE ra.guild_id = v_guild_id
          AND ra.week_id = p_week_id
          AND (
            array_length(v_week.enabled_raids, 1) IS NULL
            OR ra.raid_id = ''
            OR ra.raid_id = ANY(v_week.enabled_raids)
          )
          AND (
            COALESCE(NULLIF(att->>'bnet_character_id', ''), '0')::BIGINT = v_char.bnet_character_id
            OR lower(COALESCE(att->>'character_name', '')) = lower(v_char.character_name)
            OR lower(COALESCE(att->>'character_slug', '')) = lower(v_char.character_slug)
          )
      ) INTO v_attended;
    ELSE
      v_attended := TRUE;
    END IF;

    IF v_sr_wins > 0 THEN
      INSERT INTO public.blp_balances (
        guild_id, bnet_character_id, character_name, character_slug,
        bonus_roll, last_updated_week_id, last_reason, updated_at
      )
      VALUES (
        v_guild_id, v_char.bnet_character_id, v_char.character_name, v_char.character_slug,
        0, p_week_id, 'Won SR item in ' || v_week.label || ' — reset to 0', NOW()
      )
      ON CONFLICT (guild_id, bnet_character_id) DO UPDATE SET
        character_name = EXCLUDED.character_name,
        character_slug = EXCLUDED.character_slug,
        bonus_roll = 0,
        last_updated_week_id = p_week_id,
        last_reason = EXCLUDED.last_reason,
        updated_at = NOW();
      v_reset_count := v_reset_count + 1;
    ELSIF v_total_wins = 0 AND v_attended THEN
      INSERT INTO public.blp_balances (
        guild_id, bnet_character_id, character_name, character_slug,
        bonus_roll, last_updated_week_id, last_reason, updated_at
      )
      VALUES (
        v_guild_id, v_char.bnet_character_id, v_char.character_name, v_char.character_slug,
        v_week.blp_bonus_amount, p_week_id, 'Attended ' || v_week.label || ' with 0 loot (+' || v_week.blp_bonus_amount || ')', NOW()
      )
      ON CONFLICT (guild_id, bnet_character_id) DO UPDATE SET
        character_name = EXCLUDED.character_name,
        character_slug = EXCLUDED.character_slug,
        bonus_roll = public.blp_balances.bonus_roll + v_week.blp_bonus_amount,
        last_updated_week_id = p_week_id,
        last_reason = EXCLUDED.last_reason,
        updated_at = NOW();
      v_boosted_count := v_boosted_count + 1;
    ELSIF v_total_wins = 0 AND NOT v_attended THEN
      v_skipped_absent := v_skipped_absent + 1;
    ELSE
      v_unchanged_count := v_unchanged_count + 1;
    END IF;
  END LOOP;

  UPDATE public.sr_weeks
  SET blp_finalized_at = NOW(),
      locked = TRUE,
      updated_at = NOW()
  WHERE id = p_week_id AND guild_id = v_guild_id;

  RETURN jsonb_build_object(
    'reset_count', v_reset_count,
    'boosted_count', v_boosted_count,
    'skipped_absent', v_skipped_absent,
    'unchanged_count', v_unchanged_count,
    'used_attendance', v_has_attendance,
    'bonus_amount', v_week.blp_bonus_amount
  );
END;
$$;

-- Re-point public officer RPC to use the shared attendance-aware implementation
CREATE OR REPLACE FUNCTION public.finalize_sr_week_blp(
  p_guild_id TEXT,
  p_passcode TEXT,
  p_week_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
BEGIN
  PERFORM public._assert_officer_passcode(v_guild_id, p_passcode);
  RETURN public._finalize_sr_week_blp_internal(v_guild_id, p_week_id);
END;
$$;

-- 3. Automatic Monday-end closeout (Tuesday 04:00 UTC closes prior Tue->Mon week)
CREATE OR REPLACE FUNCTION public.finalize_ended_sr_weeks_auto()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_week RECORD;
  v_results JSONB := '[]'::jsonb;
  v_res JSONB;
BEGIN
  FOR v_week IN
    SELECT id, guild_id, label, week_start
    FROM public.sr_weeks
    WHERE blp_finalized_at IS NULL
      -- Raid week runs Tue (week_start) through Mon (week_start + 6 days).
      -- Once CURRENT_DATE >= week_start + 7 days (next Tuesday reset), finalize!
      AND CURRENT_DATE >= (week_start + 7)
  LOOP
    v_res := public._finalize_sr_week_blp_internal(v_week.guild_id, v_week.id);
    v_results := v_results || jsonb_build_array(
      jsonb_build_object(
        'guild_id', v_week.guild_id,
        'week_id', v_week.id,
        'label', v_week.label,
        'result', v_res
      )
    );
  END LOOP;

  RETURN jsonb_build_object('finalized_weeks', v_results);
END;
$$;

REVOKE ALL ON FUNCTION public._finalize_sr_week_blp_internal(TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._finalize_sr_week_blp_internal(TEXT, UUID) TO service_role;

REVOKE ALL ON FUNCTION public.finalize_ended_sr_weeks_auto() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_ended_sr_weeks_auto() TO service_role;

-- Optional: automatically schedule Monday-night / Tuesday 04:00 UTC closeout via pg_cron if enabled.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('raidplanner-monday-blp-finalize')
    WHERE EXISTS (
      SELECT 1 FROM cron.job WHERE jobname = 'raidplanner-monday-blp-finalize'
    );
    PERFORM cron.schedule(
      'raidplanner-monday-blp-finalize',
      '0 4 * * 2', -- Every Tuesday 04:00 UTC (Monday night after raid week ends)
      $cron$SELECT public.finalize_ended_sr_weeks_auto();$cron$
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  -- Safe no-op if pg_cron extension is not enabled on this Supabase project
  NULL;
END $$;

NOTIFY pgrst, 'reload schema';
