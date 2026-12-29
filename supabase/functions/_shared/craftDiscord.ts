export interface CraftRequestDbRow {
  id: string;
  guild_id: string;
  recipe_id: number | null;
  recipe_name: string;
  profession_name: string;
  requester_name: string;
  mats_ready: boolean;
  note: string | null;
  status: 'open' | 'claimed' | 'completed' | 'cancelled';
  claimed_by_name: string | null;
  discord_channel_id: string | null;
  discord_message_id: string | null;
  created_at: string;
}

const SITE_BASE_URL = 'https://raidplanner.blackl1st.com';

export function buildCraftDiscordMessage(params: {
  req: CraftRequestDbRow;
  guildName: string;
  mentionIds?: string[];
  includeMentions?: boolean;
}): {
  content?: string;
  embeds: Array<Record<string, unknown>>;
  components: Array<Record<string, unknown>>;
  allowed_mentions?: { parse: string[]; users: string[] };
} {
  const { req, guildName, mentionIds = [], includeMentions = false } = params;

  const statusMeta: Record<
    CraftRequestDbRow['status'],
    { label: string; color: number }
  > = {
    open: { label: 'Open', color: 0xf59e0b },
    claimed: {
      label: req.claimed_by_name ? `Claimed by ${req.claimed_by_name}` : 'Claimed',
      color: 0x5865f2,
    },
    completed: {
      label: req.claimed_by_name ? `Completed by ${req.claimed_by_name}` : 'Completed',
      color: 0x23a559,
    },
    cancelled: { label: 'Cancelled (on website)', color: 0x6b7280 },
  };

  const meta = statusMeta[req.status] ?? statusMeta.open;
  const fields: Array<{ name: string; value: string; inline?: boolean }> = [
    { name: 'Requester', value: req.requester_name, inline: true },
    { name: 'Profession', value: req.profession_name, inline: true },
    { name: 'Mats', value: req.mats_ready ? '✅ Ready' : '⏳ Gathering', inline: true },
    { name: 'Status', value: meta.label, inline: true },
  ];

  if (req.note && req.note.trim().length > 0) {
    fields.push({ name: 'Note', value: req.note.trim().slice(0, 900), inline: false });
  }

  const embed: Record<string, unknown> = {
    title: `🛠️ Craft Request: ${req.recipe_name}`,
    url: `${SITE_BASE_URL}/g/${encodeURIComponent(req.guild_id)}?tab=crafting`,
    color: meta.color,
    fields,
    footer: {
      text: `${guildName} · Cancel requests on the website`,
    },
    timestamp: req.created_at || new Date().toISOString(),
  };

  // Interactive buttons — Cancel is intentionally WEB-ONLY to prevent drive-by cancels in Discord!
  const buttons: Array<Record<string, unknown>> = [];
  if (req.status === 'open') {
    buttons.push(
      {
        type: 2,
        style: 1, // Primary (Blurple)
        label: 'Claim',
        emoji: { name: '🔨' },
        custom_id: `craft:claim:${req.id}`,
      },
      {
        type: 2,
        style: 3, // Success (Green)
        label: 'Mark Done',
        emoji: { name: '✅' },
        custom_id: `craft:done:${req.id}`,
      },
    );
  } else if (req.status === 'claimed') {
    buttons.push(
      {
        type: 2,
        style: 3, // Success (Green)
        label: 'Mark Done',
        emoji: { name: '✅' },
        custom_id: `craft:done:${req.id}`,
      },
      {
        type: 2,
        style: 2, // Secondary (Gray)
        label: 'Reopen',
        emoji: { name: '↩️' },
        custom_id: `craft:reopen:${req.id}`,
      },
    );
  }

  const components =
    buttons.length > 0 ? [{ type: 1, components: buttons }] : [];

  const payload: {
    content?: string;
    embeds: Array<Record<string, unknown>>;
    components: Array<Record<string, unknown>>;
    allowed_mentions?: { parse: string[]; users: string[] };
  } = {
    embeds: [embed],
    components,
  };

  if (includeMentions && mentionIds.length > 0) {
    payload.content = mentionIds.map((id) => `<@${id}>`).join(' ');
    payload.allowed_mentions = { parse: [], users: mentionIds };
  }

  return payload;
}
