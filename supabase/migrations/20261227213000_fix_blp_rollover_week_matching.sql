-- Fix BLP rollover to also match loot_awards and raid_attendance whose week_id is NULL
-- (e.g. uploaded before the sr_week existed) using the week's Tue->Mon America/New_York window,
-- keeping Hyjal-only, offspec-ignored, and excluded-item rules intact.
-- Also backfills week_id, fixes Black List's manual slug, and re-runs Week of Dec 22, 2026.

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
  v_start_ts TIMESTAMPTZ;
  v_end_ts TIMESTAMPTZ;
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

  v_start_ts := v_week.week_start::timestamp AT TIME ZONE 'America/New_York';
  v_end_ts := (v_week.week_start + 7)::timestamp AT TIME ZONE 'America/New_York';

  -- Check if we have real raid attendance recorded for this week's enabled raids
  SELECT EXISTS (
    SELECT 1
    FROM public.raid_attendance ra
    WHERE ra.guild_id = v_guild_id
      AND (
        ra.week_id = p_week_id
        OR (ra.week_id IS NULL AND ra.recorded_at >= v_start_ts AND ra.recorded_at < v_end_ts)
      )
      AND (
        array_length(v_week.enabled_raids, 1) IS NULL
        OR ra.raid_id = ''
        OR ra.raid_id = ANY(v_week.enabled_raids)
      )
  ) INTO v_has_attendance;

  -- Evaluate every distinct character who SR'd, won counted Hyjal loot, or attended this week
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
      WHERE la.guild_id = v_guild_id
        AND (
          la.week_id = p_week_id
          OR (la.week_id IS NULL AND la.awarded_at >= v_start_ts AND la.awarded_at < v_end_ts)
        )
        AND la.bnet_character_id IS NOT NULL
        AND (
          lower(trim(COALESCE(la.raid_id, ''))) = 'hyjal-summit'
          OR lower(COALESCE(la.instance_name, '')) LIKE '%hyjal%'
        )
        AND COALESCE(la.item_id, 0) <> 17966
        AND lower(trim(COALESCE(la.item_name, ''))) NOT IN (
          'unsullied owl statue',
          'onyxia hide backpack'
        )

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
        AND (
          ra.week_id = p_week_id
          OR (ra.week_id IS NULL AND ra.recorded_at >= v_start_ts AND ra.recorded_at < v_end_ts)
        )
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
      COUNT(*) FILTER (WHERE la.category IN ('soft_reserve', 'mainspec'))
    INTO v_sr_wins, v_total_wins
    FROM public.loot_awards la
    WHERE la.guild_id = v_guild_id
      AND (
        la.week_id = p_week_id
        OR (la.week_id IS NULL AND la.awarded_at >= v_start_ts AND la.awarded_at < v_end_ts)
      )
      AND (
        lower(trim(COALESCE(la.raid_id, ''))) = 'hyjal-summit'
        OR lower(COALESCE(la.instance_name, '')) LIKE '%hyjal%'
      )
      AND COALESCE(la.item_id, 0) <> 17966
      AND lower(trim(COALESCE(la.item_name, ''))) NOT IN (
        'unsullied owl statue',
        'onyxia hide backpack'
      )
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
          AND (
            ra.week_id = p_week_id
            OR (ra.week_id IS NULL AND ra.recorded_at >= v_start_ts AND ra.recorded_at < v_end_ts)
          )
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
        v_week.blp_bonus_amount, p_week_id, 'Attended ' || v_week.label || ' with 0 MS/SR loot (+' || v_week.blp_bonus_amount || ')', NOW()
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

-- Normalize manual 'blacklist' slug on Black List's Corrupted Chestguard entry
UPDATE public.loot_awards la
SET character_slug = gr.character_slug,
    bnet_character_id = COALESCE(la.bnet_character_id, gr.bnet_character_id)
FROM public.bnet_guild_roster gr
WHERE la.guild_id = 'smilers'
  AND gr.guild_id = 'smilers'
  AND lower(la.character_slug) = 'blacklist'
  AND lower(gr.character_slug) = 'black-list';

-- Backfill week_id on any NULL loot_awards rows matching a week's Tue->Mon NY window
UPDATE public.loot_awards la
SET week_id = w.id
FROM public.sr_weeks w
WHERE la.guild_id = w.guild_id
  AND la.week_id IS NULL
  AND la.awarded_at >= (w.week_start::timestamp AT TIME ZONE 'America/New_York')
  AND la.awarded_at < ((w.week_start + 7)::timestamp AT TIME ZONE 'America/New_York');

-- Re-finalize Week of Dec 22, 2026 once against the corrected baseline + linked loot
UPDATE public.sr_weeks
SET blp_finalized_at = NULL
WHERE id = 'f51f0882-426d-4eaa-93c2-098e8b3266aa'
  AND guild_id = 'smilers';

SELECT public._finalize_sr_week_blp_internal('smilers', 'f51f0882-426d-4eaa-93c2-098e8b3266aa');
