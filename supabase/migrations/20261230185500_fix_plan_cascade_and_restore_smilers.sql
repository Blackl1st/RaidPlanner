-- Prevent deleting a raid_plans event from ever cascading into guild-level
-- rosters or guild secrets. Both tables are scoped to guild_id (raiders
-- already has raiders_guild_id_fkey ON DELETE CASCADE).
ALTER TABLE public.raiders
  DROP CONSTRAINT IF EXISTS raiders_plan_id_fkey;

ALTER TABLE public.guild_secrets
  DROP CONSTRAINT IF EXISTS guild_secrets_plan_id_fkey;

-- Restore <Smilers> raiders from intact bnet_guild_roster + wcl_character_parses
-- specs, and recreate a placeholder guild_secrets row so officer secret-saving
-- RPCs work again immediately after Battle.net Officer sign-in.
DO $$
DECLARE
  v_plan_id CONSTANT TEXT := 'rh_smilers_1586549217592352870';
  v_guild_id CONSTANT TEXT := 'smilers';
BEGIN
  IF EXISTS (SELECT 1 FROM public.guilds WHERE id = v_guild_id)
     AND EXISTS (SELECT 1 FROM public.raid_plans WHERE id = v_plan_id AND guild_id = v_guild_id) THEN

    WITH draft_ids AS (
      SELECT DISTINCT jsonb_array_elements_text(rg.slots) AS raider_id
      FROM public.raid_groups rg
      WHERE rg.guild_id = v_guild_id
    ),
    wcl_specs AS (
      SELECT DISTINCT ON (lower(character_name))
        lower(character_name) AS name_key,
        lower(regexp_replace(spec, '\s+', '', 'g')) AS spec_norm
      FROM public.wcl_character_parses
      WHERE guild_id = v_guild_id
        AND spec IS NOT NULL
        AND btrim(spec) <> ''
      ORDER BY lower(character_name), synced_at DESC NULLS LAST
    ),
    roster_candidates AS (
      SELECT
        'bnet_' || v_guild_id || '_' || b.bnet_character_id::text AS id,
        b.bnet_character_id,
        b.character_slug,
        b.display_name,
        b.guild_rank,
        b.level,
        b.last_synced_at,
        CASE b.playable_class_id
          WHEN 1 THEN 'warrior'
          WHEN 2 THEN 'paladin'
          WHEN 3 THEN 'hunter'
          WHEN 4 THEN 'rogue'
          WHEN 5 THEN 'priest'
          WHEN 7 THEN 'shaman'
          WHEN 8 THEN 'mage'
          WHEN 9 THEN 'warlock'
          WHEN 11 THEN 'druid'
          ELSE NULL
        END AS class_id,
        ws.spec_norm
      FROM public.bnet_guild_roster b
      LEFT JOIN wcl_specs ws
        ON ws.name_key = lower(b.display_name)
      WHERE b.guild_id = v_guild_id
        AND (
          (b.in_guild = TRUE AND b.level >= 60 AND b.guild_rank = ANY (ARRAY[0, 1, 2, 3, 4, 5, 6]))
          OR ('bnet_' || v_guild_id || '_' || b.bnet_character_id::text) IN (SELECT raider_id FROM draft_ids)
        )
    )
    INSERT INTO public.raiders (
      id,
      plan_id,
      guild_id,
      name,
      class_id,
      spec_id,
      status,
      ony_attuned,
      is_non_raider,
      bnet_character_id,
      bnet_character_slug,
      bnet_guild_rank,
      bnet_level,
      bnet_synced_at,
      updated_at
    )
    SELECT
      rc.id,
      v_plan_id,
      v_guild_id,
      rc.display_name,
      rc.class_id,
      CASE
        WHEN rc.class_id = 'warrior' AND rc.spec_norm IN ('protection', 'fury', 'arms') THEN rc.spec_norm
        WHEN rc.class_id = 'paladin' AND rc.spec_norm IN ('holy', 'protection', 'retribution') THEN rc.spec_norm
        WHEN rc.class_id = 'hunter' AND rc.spec_norm IN ('beastmastery', 'beast_mastery') THEN 'beast_mastery'
        WHEN rc.class_id = 'hunter' AND rc.spec_norm IN ('marksmanship', 'survival') THEN rc.spec_norm
        WHEN rc.class_id = 'rogue' AND rc.spec_norm IN ('combat', 'assassination', 'subtlety') THEN rc.spec_norm
        WHEN rc.class_id = 'priest' AND rc.spec_norm IN ('holy', 'discipline', 'shadow') THEN rc.spec_norm
        WHEN rc.class_id = 'shaman' AND rc.spec_norm IN ('restoration', 'enhancement', 'elemental') THEN rc.spec_norm
        WHEN rc.class_id = 'mage' AND rc.spec_norm IN ('fire', 'frost', 'arcane') THEN rc.spec_norm
        WHEN rc.class_id = 'warlock' AND rc.spec_norm IN ('affliction', 'destruction', 'demonology') THEN rc.spec_norm
        WHEN rc.class_id = 'druid' AND rc.spec_norm = 'feral' THEN 'feral_dps'
        WHEN rc.class_id = 'druid' AND rc.spec_norm IN ('restoration', 'feral_tank', 'feral_dps', 'balance') THEN rc.spec_norm
        WHEN rc.class_id = 'warrior' THEN 'fury'
        WHEN rc.class_id = 'paladin' THEN 'holy'
        WHEN rc.class_id = 'hunter' THEN 'marksmanship'
        WHEN rc.class_id = 'rogue' THEN 'combat'
        WHEN rc.class_id = 'priest' THEN 'holy'
        WHEN rc.class_id = 'shaman' THEN 'restoration'
        WHEN rc.class_id = 'mage' THEN 'frost'
        WHEN rc.class_id = 'warlock' THEN 'affliction'
        WHEN rc.class_id = 'druid' THEN 'restoration'
        ELSE 'fury'
      END AS spec_id,
      'confirmed',
      FALSE,
      FALSE,
      rc.bnet_character_id,
      rc.character_slug,
      rc.guild_rank,
      rc.level,
      rc.last_synced_at,
      NOW()
    FROM roster_candidates rc
    WHERE rc.class_id IS NOT NULL
    ON CONFLICT (id) DO NOTHING;

    IF NOT EXISTS (SELECT 1 FROM public.guild_secrets WHERE guild_id = v_guild_id) THEN
      INSERT INTO public.guild_secrets (
        plan_id,
        guild_id,
        passcode_hash,
        bnet_officer_whitelist,
        updated_at
      )
      VALUES (
        v_plan_id,
        v_guild_id,
        extensions.crypt(gen_random_uuid()::text || '-' || gen_random_uuid()::text, extensions.gen_salt('bf')),
        ARRAY[]::TEXT[],
        NOW()
      );
    END IF;
  END IF;
END $$;
