-- Add validated selective Discord @mention pings to Guild Craft Requests.
-- Only numeric Discord user IDs already linked in public.discord_user_links
-- for the target guild can be mentioned (prevents arbitrary ping / @everyone injection).

DROP FUNCTION IF EXISTS public.submit_craft_request(
  TEXT, TEXT, TEXT, INTEGER, BOOLEAN, TEXT, BIGINT, TEXT
);

CREATE OR REPLACE FUNCTION public.submit_craft_request(
  p_guild_id TEXT,
  p_recipe_name TEXT,
  p_profession_name TEXT,
  p_recipe_id INTEGER DEFAULT NULL,
  p_mats_ready BOOLEAN DEFAULT FALSE,
  p_note TEXT DEFAULT NULL,
  p_requester_bnet_char_id BIGINT DEFAULT NULL,
  p_requester_name TEXT DEFAULT NULL,
  p_mention_discord_ids TEXT[] DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, net
AS $$
DECLARE
  v_guild_id TEXT := COALESCE(NULLIF(lower(trim(p_guild_id)), ''), 'smilers');
  v_uid UUID := auth.uid();
  v_recipe TEXT := trim(COALESCE(p_recipe_name, ''));
  v_prof TEXT := trim(COALESCE(p_profession_name, ''));
  v_note TEXT := NULLIF(trim(COALESCE(p_note, '')), '');
  v_req_name TEXT;
  v_req_char_id BIGINT := p_requester_bnet_char_id;
  v_new_id UUID;
  v_webhook TEXT;
  v_guild_name TEXT;
  v_valid_ids TEXT[] := ARRAY[]::TEXT[];
  v_mention_text TEXT := '';
  v_payload JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in with Battle.net to submit a craft request.';
  END IF;
  IF v_recipe = '' OR v_prof = '' THEN
    RAISE EXCEPTION 'Recipe name and profession are required.';
  END IF;

  -- Verify character name from Battle.net linkage when possible
  IF p_requester_bnet_char_id IS NOT NULL THEN
    SELECT gr.display_name, gr.bnet_character_id
    INTO v_req_name, v_req_char_id
    FROM public.user_bnet_characters uc
    JOIN public.bnet_guild_roster gr
      ON gr.guild_id = v_guild_id
     AND gr.bnet_character_id = uc.bnet_character_id
     AND gr.in_guild = TRUE
    WHERE uc.user_id = v_uid
      AND uc.bnet_character_id = p_requester_bnet_char_id
    LIMIT 1;
  END IF;

  IF v_req_name IS NULL THEN
    SELECT gr.display_name, gr.bnet_character_id
    INTO v_req_name, v_req_char_id
    FROM public.user_bnet_characters uc
    JOIN public.bnet_guild_roster gr
      ON gr.guild_id = v_guild_id
     AND gr.bnet_character_id = uc.bnet_character_id
     AND gr.in_guild = TRUE
    WHERE uc.user_id = v_uid
    ORDER BY gr.guild_rank ASC, gr.level DESC, gr.display_name ASC
    LIMIT 1;
  END IF;

  v_req_name := COALESCE(
    NULLIF(trim(COALESCE(v_req_name, '')), ''),
    NULLIF(trim(COALESCE(p_requester_name, '')), ''),
    'Guild Member'
  );

  INSERT INTO public.craft_requests (
    guild_id, recipe_id, recipe_name, profession_name,
    requester_user_id, requester_bnet_char_id, requester_name,
    mats_ready, note, status
  )
  VALUES (
    v_guild_id, p_recipe_id, v_recipe, v_prof,
    v_uid, v_req_char_id, v_req_name,
    COALESCE(p_mats_ready, FALSE), v_note, 'open'
  )
  RETURNING id INTO v_new_id;

  -- Ping dedicated Craft Discord webhook if configured
  SELECT gs.craft_discord_webhook_url, g.name
  INTO v_webhook, v_guild_name
  FROM public.guilds g
  LEFT JOIN public.guild_secrets gs ON gs.guild_id = g.id
  WHERE g.id = v_guild_id;

  IF v_webhook IS NOT NULL AND v_webhook ~ '^https://(discord|discordapp)\.com/api/webhooks/' THEN
    -- Validate requested Discord mentions: numeric snowflake + linked in this guild, max 10
    IF p_mention_discord_ids IS NOT NULL AND array_length(p_mention_discord_ids, 1) > 0 THEN
      SELECT COALESCE(array_agg(sub.discord_id), ARRAY[]::TEXT[])
      INTO v_valid_ids
      FROM (
        SELECT DISTINCT trim(raw_id) AS discord_id
        FROM unnest(p_mention_discord_ids) AS raw_id
        WHERE trim(COALESCE(raw_id, '')) ~ '^\d{5,32}$'
          AND EXISTS (
            SELECT 1
            FROM public.discord_user_links dul
            WHERE dul.guild_id = v_guild_id
              AND dul.discord_user_id = trim(raw_id)
          )
        LIMIT 10
      ) sub;
    END IF;

    IF array_length(v_valid_ids, 1) > 0 THEN
      SELECT string_agg('<@' || id || '>', ' ')
      INTO v_mention_text
      FROM unnest(v_valid_ids) AS id;
    END IF;

    v_payload := jsonb_build_object(
      'allowed_mentions', jsonb_build_object(
        'parse', '[]'::jsonb,
        'users', to_jsonb(v_valid_ids)
      ),
      'embeds', jsonb_build_array(
        jsonb_build_object(
          'title', '🔨 Craft Request: ' || v_recipe,
          'description',
            '**Requested by:** ' || v_req_name || E'\n' ||
            '**Profession:** ' || v_prof || E'\n' ||
            '**Materials:** ' || CASE WHEN COALESCE(p_mats_ready, FALSE) THEN '✅ Ready' ELSE '⏳ Gathering / Needed' END ||
            CASE WHEN v_note IS NOT NULL THEN E'\n**Note:** ' || v_note ELSE '' END,
          'url', 'https://raidplanner.blackl1st.com/g/' || (CASE WHEN v_guild_id = 'smilers' THEN 'smiler' ELSE v_guild_id END) || '?tab=recipes',
          'color', 16098851,
          'footer', jsonb_build_object('text', COALESCE(v_guild_name, v_guild_id) || ' · Craft Queue')
        )
      )
    );

    IF COALESCE(v_mention_text, '') <> '' THEN
      v_payload := v_payload || jsonb_build_object('content', v_mention_text || ' New craft request!');
    END IF;

    PERFORM net.http_post(
      url := v_webhook,
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := v_payload
    );
  END IF;

  RETURN v_new_id;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_craft_request(
  TEXT, TEXT, TEXT, INTEGER, BOOLEAN, TEXT, BIGINT, TEXT, TEXT[]
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_craft_request(
  TEXT, TEXT, TEXT, INTEGER, BOOLEAN, TEXT, BIGINT, TEXT, TEXT[]
) TO authenticated, service_role;
