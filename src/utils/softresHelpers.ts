import type {
  HardReserveRule,
  Raider,
  RaidGroup,
  SoftResConfig,
  SoftResEntry,
} from '../types';
import { createId } from './raidHelpers';

export interface ClassicItemMeta {
  name: string;
  boss: string;
  slot: string;
}

/** Built-in Classic raid loot lookup so numeric IDs from Gargul strings display real names & bosses */
export const CLASSIC_RAID_ITEMS: Record<number, ClassicItemMeta> = {
  // Onyxia's Lair
  16908: { name: 'Bloodfang Hood', boss: 'Onyxia', slot: 'Head' },
  16900: { name: 'Stormrage Cover', boss: 'Onyxia', slot: 'Head' },
  16914: { name: 'Netherwind Crown', boss: 'Onyxia', slot: 'Head' },
  16921: { name: 'Halo of Transcendence', boss: 'Onyxia', slot: 'Head' },
  16929: { name: 'Nemesis Skullcap', boss: 'Onyxia', slot: 'Head' },
  16939: { name: 'Dragonstalker\'s Helm', boss: 'Onyxia', slot: 'Head' },
  16947: { name: 'Helmet of Ten Storms', boss: 'Onyxia', slot: 'Head' },
  16955: { name: 'Judgement Crown', boss: 'Onyxia', slot: 'Head' },
  16963: { name: 'Helm of Wrath', boss: 'Onyxia', slot: 'Head' },
  17064: { name: 'Shard of the Scale', boss: 'Onyxia', slot: 'Trinket' },
  17067: { name: 'Ancient Cornerstone Grimoire', boss: 'Onyxia', slot: 'Off-Hand' },
  17068: { name: 'Deathbringer', boss: 'Onyxia', slot: 'One-Hand Axe' },
  17069: { name: 'Striker\'s Mark', boss: 'Magmadar', slot: 'Bow' },
  17075: { name: 'Vis\'kag the Bloodletter', boss: 'Onyxia', slot: 'One-Hand Sword' },
  18205: { name: 'Eskhandar\'s Collar', boss: 'Onyxia', slot: 'Neck' },
  18422: { name: 'Head of Onyxia', boss: 'Onyxia', slot: 'Quest / Head' },
  18423: { name: 'Head of Onyxia (Horde)', boss: 'Onyxia', slot: 'Quest / Head' },
  18705: { name: 'Mature Black Dragon Sinew', boss: 'Onyxia', slot: 'Quest' },
  18813: { name: 'Ring of Binding', boss: 'Onyxia', slot: 'Finger' },
  // Molten Core
  17063: { name: 'Band of Accuria', boss: 'Ragnaros', slot: 'Finger' },
  17065: { name: 'Medallion of Steadfast Might', boss: 'Magmadar', slot: 'Neck' },
  17066: { name: 'Drillborer Disk', boss: 'Garr', slot: 'Shield' },
  17071: { name: 'Gutgore Ripper', boss: 'Garr', slot: 'Dagger' },
  17072: { name: 'Blastershot Launcher', boss: 'Golemagg', slot: 'Gun' },
  17073: { name: 'Earthshaker', boss: 'Magmadar', slot: 'Two-Hand Mace' },
  17074: { name: 'Shadowstrike', boss: 'Sulfuron', slot: 'Polearm' },
  17076: { name: 'Bonereaver\'s Edge', boss: 'Ragnaros', slot: 'Two-Hand Sword' },
  17077: { name: 'Crimson Shocker', boss: 'MC Boss', slot: 'Wand' },
  17082: { name: 'Shard of the Flame', boss: 'Ragnaros', slot: 'Trinket' },
  17102: { name: 'Cloak of the Shrouded Mists', boss: 'Ragnaros', slot: 'Back' },
  17103: { name: 'Azuresong Mageblade', boss: 'Golemagg', slot: 'Main Hand' },
  17104: { name: 'Spinal Reaper', boss: 'Ragnaros', slot: 'Two-Hand Axe' },
  17105: { name: 'Aurastone Hammer', boss: 'Garr', slot: 'Main Hand' },
  17106: { name: 'Malistar\'s Defender', boss: 'Ragnaros', slot: 'Shield' },
  17107: { name: 'Dragon\'s Blood Cape', boss: 'Ragnaros', slot: 'Back' },
  17109: { name: 'Choker of Enlightenment', boss: 'Lucifron', slot: 'Neck' },
  17110: { name: 'Seal of the Archmagus', boss: 'MC Boss', slot: 'Finger' },
  17182: { name: 'Sulfuras, Hand of Ragnaros', boss: 'Ragnaros', slot: 'Two-Hand Mace' },
  17204: { name: 'Eye of Sulfuras', boss: 'Ragnaros', slot: 'Quest / Legendary' },
  18203: { name: 'Eskhandar\'s Right Claw', boss: 'Magmadar', slot: 'Fist' },
  18563: { name: 'Bindings of the Windseeker (Left)', boss: 'Baron Geddon', slot: 'Quest / Legendary' },
  18564: { name: 'Bindings of the Windseeker (Right)', boss: 'Garr', slot: 'Quest / Legendary' },
  18803: { name: 'Finkle\'s Lava Dredger', boss: 'Majordomo', slot: 'Two-Hand Mace' },
  18805: { name: 'Core Hound Tooth', boss: 'Majordomo', slot: 'Dagger' },
  18814: { name: 'Choker of the Fire Lord', boss: 'Ragnaros', slot: 'Neck' },
  18815: { name: 'Essence of the Pure Flame', boss: 'Ragnaros', slot: 'Trinket' },
  18816: { name: 'Perdition\'s Blade', boss: 'Ragnaros', slot: 'Dagger' },
  18817: { name: 'Crown of Destruction', boss: 'Ragnaros', slot: 'Head' },
  18820: { name: 'Talisman of Ephemeral Power', boss: 'MC Boss', slot: 'Trinket' },
  18821: { name: 'Quick Strike Ring', boss: 'MC Trash / Boss', slot: 'Finger' },
  18822: { name: 'Obsidian Edged Blade', boss: 'MC Boss', slot: 'Two-Hand Sword' },
  18823: { name: 'Aged Core Leather Gloves', boss: 'MC Boss', slot: 'Hands' },
  18824: { name: 'Magma Tempered Boots', boss: 'MC Boss', slot: 'Feet' },
  18829: { name: 'Deep Earth Spaulders', boss: 'MC Boss', slot: 'Shoulder' },
  18832: { name: 'Brutality Blade', boss: 'Garr', slot: 'One-Hand Sword' },
  18842: { name: 'Staff of Dominance', boss: 'Golemagg', slot: 'Staff' },
  18861: { name: 'Firemaw\'s Clutch', boss: 'MC / BWL', slot: 'Waist' },
  18870: { name: 'Helm of the Lifegiver', boss: 'MC', slot: 'Head' },
  18872: { name: 'Manastorm Leggings', boss: 'MC', slot: 'Legs' },
  18875: { name: 'Salamander Scale Pants', boss: 'MC', slot: 'Legs' },
  18878: { name: 'Sorcerous Dagger', boss: 'MC', slot: 'Dagger' },
  18879: { name: 'Heavy Dark Iron Ring', boss: 'MC', slot: 'Finger' },
  19019: { name: 'Thunderfury, Blessed Blade of the Windseeker', boss: 'MC', slot: 'One-Hand Sword' },
  19136: { name: 'Mana Igniting Cord', boss: 'MC', slot: 'Waist' },
  19137: { name: 'Onslaught Girdle', boss: 'Ragnaros', slot: 'Waist' },
  19138: { name: 'Band of Sulfuras', boss: 'Ragnaros', slot: 'Finger' },
  19139: { name: 'Fireguard Shoulders', boss: 'MC', slot: 'Shoulder' },
  19140: { name: 'Cauterizing Band', boss: 'Majordomo', slot: 'Finger' },
  19142: { name: 'Fire Runed Grimoire', boss: 'MC', slot: 'Off-Hand' },
  19143: { name: 'Flameguard Gauntlets', boss: 'MC', slot: 'Hands' },
  19144: { name: 'Sabatons of the Flamewalker', boss: 'MC', slot: 'Feet' },
  19145: { name: 'Robe of Volatile Power', boss: 'MC', slot: 'Chest' },
  19146: { name: 'Wristguards of Stability', boss: 'MC', slot: 'Wrist' },
  19147: { name: 'Ring of Spell Power', boss: 'MC', slot: 'Finger' },
  // Blackwing Lair
  19002: { name: 'Head of Nefarian', boss: 'Nefarian', slot: 'Quest / Head' },
  19334: { name: 'The Untamed Blade', boss: 'Razorgore', slot: 'Two-Hand Sword' },
  19335: { name: 'Spineshatter', boss: 'Razorgore', slot: 'One-Hand Mace' },
  19336: { name: 'Arcane Infused Gem', boss: 'Razorgore', slot: 'Trinket' },
  19337: { name: 'The Black Book', boss: 'Razorgore', slot: 'Trinket' },
  19339: { name: 'Mind Quickening Gem', boss: 'Vaelastrasz', slot: 'Trinket' },
  19340: { name: 'Rune of Metamorphosis', boss: 'Vaelastrasz', slot: 'Trinket' },
  19341: { name: 'Lifegiving Gem', boss: 'BWL Trash / Boss', slot: 'Trinket' },
  19342: { name: 'Venomous Totem', boss: 'BWL', slot: 'Trinket' },
  19343: { name: 'Scrolls of Blinding Light', boss: 'BWL', slot: 'Trinket' },
  19344: { name: 'Natural Alignment Crystal', boss: 'BWL', slot: 'Trinket' },
  19345: { name: 'Aegis of Preservation', boss: 'BWL', slot: 'Trinket' },
  19346: { name: 'Dragonfang Blade', boss: 'Vaelastrasz', slot: 'Dagger' },
  19347: { name: 'Claw of Chromaggus', boss: 'Chromaggus', slot: 'Dagger' },
  19348: { name: 'Red Dragonscale Protector', boss: 'Vaelastrasz', slot: 'Shield' },
  19349: { name: 'Elementium Reinforced Bulwark', boss: 'Chromaggus', slot: 'Shield' },
  19350: { name: 'Heartstriker', boss: 'Broodlord', slot: 'Bow' },
  19351: { name: 'Maladath, Runed Blade of the Black Flight', boss: 'Broodlord', slot: 'One-Hand Sword' },
  19352: { name: 'Chromatically Tempered Sword', boss: 'Chromaggus', slot: 'One-Hand Sword' },
  19353: { name: 'Drake Talon Cleaver', boss: 'Firemaw / Ebonroc / Flamegor', slot: 'Two-Hand Axe' },
  19354: { name: 'Draconic Avenger', boss: 'BWL Trash', slot: 'Two-Hand Axe' },
  19355: { name: 'Shadow Wing Focus Staff', boss: 'BWL', slot: 'Staff' },
  19356: { name: 'Staff of the Shadow Flame', boss: 'Nefarian', slot: 'Staff' },
  19357: { name: 'Herald of Woe', boss: 'Flamegor', slot: 'Two-Hand Mace' },
  19358: { name: 'Draconic Maul', boss: 'BWL Trash', slot: 'Two-Hand Mace' },
  19360: { name: 'Lok\'amir il Romathis', boss: 'Nefarian', slot: 'Main Hand' },
  19361: { name: 'Ashjre\'thul, Crossbow of Smiting', boss: 'Chromaggus', slot: 'Crossbow' },
  19362: { name: 'Doom\'s Edge', boss: 'BWL Trash', slot: 'One-Hand Axe' },
  19363: { name: 'Crul\'shorukh, Edge of Chaos', boss: 'Nefarian', slot: 'One-Hand Axe' },
  19364: { name: 'Ashkandi, Greatsword of the Brotherhood', boss: 'Nefarian', slot: 'Two-Hand Sword' },
  19365: { name: 'Claw of the Black Drake', boss: 'Firemaw', slot: 'Fist' },
  19367: { name: 'Dragon\'s Touch', boss: 'BWL', slot: 'Wand' },
  19370: { name: 'Mantle of the Blackwing Cabal', boss: 'Razorgore', slot: 'Shoulder' },
  19371: { name: 'Pendant of the Fallen Dragon', boss: 'Vaelastrasz', slot: 'Neck' },
  19372: { name: 'Helm of Endless Rage', boss: 'Vaelastrasz', slot: 'Head' },
  19373: { name: 'Black Brood Pauldrons', boss: 'Ebonroc', slot: 'Shoulder' },
  19374: { name: 'Bracers of Arcane Accuracy', boss: 'Broodlord', slot: 'Wrist' },
  19375: { name: 'Mish\'undare, Circlet of the Mind Flayer', boss: 'Nefarian', slot: 'Head' },
  19376: { name: 'Archimtiros\' Ring of Reckoning', boss: 'Nefarian', slot: 'Finger' },
  19377: { name: 'Prestor\'s Talisman of Connivery', boss: 'Nefarian', slot: 'Neck' },
  19378: { name: 'Cloak of the Brood Lord', boss: 'Nefarian', slot: 'Back' },
  19379: { name: 'Neltharion\'s Tear', boss: 'Nefarian', slot: 'Trinket' },
  19380: { name: 'Therazane\'s Link', boss: 'Nefarian', slot: 'Waist' },
  19381: { name: 'Boots of the Shadow Flame', boss: 'Nefarian', slot: 'Feet' },
  19382: { name: 'Pure Elementium Band', boss: 'Nefarian', slot: 'Finger' },
  19394: { name: 'Drake Talon Pauldrons', boss: 'Broodlord', slot: 'Shoulder' },
  19395: { name: 'Rejuvenating Gem', boss: 'Firemaw / Ebonroc / Flamegor', slot: 'Trinket' },
  19397: { name: 'Ring of Blackrock', boss: 'BWL', slot: 'Finger' },
  19398: { name: 'Cloak of Firemaw', boss: 'Firemaw', slot: 'Back' },
  19399: { name: 'Black Ash Robe', boss: 'Firemaw', slot: 'Chest' },
  19400: { name: 'Firemaw\'s Clutch', boss: 'Firemaw', slot: 'Waist' },
  19401: { name: 'Primalist\'s Linked Legguards', boss: 'BWL', slot: 'Legs' },
  19403: { name: 'Band of Forced Concentration', boss: 'Ebonroc', slot: 'Finger' },
  19405: { name: 'Malfurion\'s Blessed Bulwark', boss: 'Ebonroc', slot: 'Chest' },
  19406: { name: 'Drake Fang Talisman', boss: 'Ebonroc', slot: 'Trinket' },
  19407: { name: 'Ebony Flame Gloves', boss: 'Ebonroc', slot: 'Hands' },
  19430: { name: 'Shroud of Pure Thought', boss: 'BWL Trash', slot: 'Back' },
  19431: { name: 'Styleen\'s Impending Scarab', boss: 'Flamegor', slot: 'Trinket' },
  19432: { name: 'Circle of Applied Force', boss: 'Flamegor', slot: 'Finger' },
  19434: { name: 'Band of Dark Dominion', boss: 'BWL Trash', slot: 'Finger' },
  19436: { name: 'Cloak of Draconic Might', boss: 'BWL Trash', slot: 'Back' },
  19437: { name: 'Boots of Pure Thought', boss: 'BWL Trash', slot: 'Feet' },
  19438: { name: 'Ringo\'s Blizzard Boots', boss: 'BWL Trash', slot: 'Feet' },
  19439: { name: 'Interlaced Shadow Jerkin', boss: 'BWL Trash', slot: 'Chest' },
  // Zul'Gurub / AQ20 / AQ40 / Naxx highlights
  19854: { name: 'Zin\'rokh, Destroyer of Worlds', boss: 'Hakkar', slot: 'Two-Hand Sword' },
  19856: { name: 'The Eye of Hakkar', boss: 'Hakkar', slot: 'Neck' },
  19859: { name: 'Fang of the Faceless', boss: 'Hakkar', slot: 'Dagger' },
  19861: { name: 'Touch of Chaos', boss: 'Hakkar', slot: 'Wand' },
  19862: { name: 'Aegis of the Blood God', boss: 'Hakkar', slot: 'Shield' },
  19865: { name: 'Warblade of the Hakkari (MH)', boss: 'Hakkar', slot: 'One-Hand Sword' },
  19866: { name: 'Warblade of the Hakkari (OH)', boss: 'Hakkar', slot: 'One-Hand Sword' },
  19867: { name: 'Bloodlord\'s Defender', boss: 'Mandokir', slot: 'One-Hand Sword' },
  19872: { name: 'Swift Razzashi Raptor', boss: 'Mandokir', slot: 'Mount' },
  19902: { name: 'Swift Zulian Tiger', boss: 'Thekal', slot: 'Mount' },
  19949: { name: 'Zandalarian Hero Medallion', boss: 'Hakkar', slot: 'Trinket' },
  19950: { name: 'Zandalarian Hero Charm', boss: 'Hakkar', slot: 'Trinket' },
  19951: { name: 'Gri\'lek\'s Charm of Might', boss: 'ZG Edge of Madness', slot: 'Trinket' },
  21126: { name: 'Death\'s Sting', boss: 'C\'Thun', slot: 'Dagger' },
  21134: { name: 'Dark Edge of Insanity', boss: 'C\'Thun', slot: 'Two-Hand Axe' },
  21581: { name: 'Gauntlets of Annihilation', boss: 'C\'Thun', slot: 'Hands' },
  21625: { name: 'Scarab Brooch', boss: 'Viscidus', slot: 'Trinket' },
  21647: { name: 'Fetish of the Sand Reaver', boss: 'Fankriss', slot: 'Trinket' },
  21670: { name: 'Badge of the Swarmguard', boss: 'Sartura', slot: 'Trinket' },
  21685: { name: 'Petrified Scarab', boss: 'Bug Trio', slot: 'Trinket' },
  21715: { name: 'Sand Polished Hammer', boss: 'Ossirian', slot: 'Main Hand' },
  22798: { name: 'Might of Menethil', boss: 'Kel\'Thuzad', slot: 'Two-Hand Mace' },
  22802: { name: 'Kingsfall', boss: 'Kel\'Thuzad', slot: 'Dagger' },
  22954: { name: 'Kiss of the Spider', boss: 'Maexxna', slot: 'Trinket' },
  23001: { name: 'Eye of Diminution', boss: 'Gothik', slot: 'Trinket' },
  23041: { name: 'Slayer\'s Crest', boss: 'Sapphiron', slot: 'Trinket' },
  23046: { name: 'The Restrained Essence of Sapphiron', boss: 'Sapphiron', slot: 'Trinket' },
  23054: { name: 'Gressil, Dawn of Ruin', boss: 'Kel\'Thuzad', slot: 'One-Hand Sword' },
};

export function createDefaultSoftResConfig(): SoftResConfig {
  return {
    softresUrl: '',
    raidUrls: {},
    locked: false,
    cutoffNote: 'Locks 15m before pull · Import to Gargul (/gl sr)',
    entries: [],
    rawGargulPayload: null,
    bonusRolls: {},
    lootRules: {
      systemTitle: '2 Soft-Reserves + MS > OS (+1)',
      hardReserves: [
        {
          id: 'hr_ony_head',
          itemName: 'Head of Onyxia',
          recipient: 'Tank Prio (1st kill)',
          note: 'Raid progression priority',
        },
        {
          id: 'hr_boe_gbank',
          itemName: 'BoE Patterns & Recipes',
          recipient: 'Guild Bank',
          note: 'Crafted mats for raid use',
        },
      ],
      tieBreakerNote:
        'Softres.it Raid Series tracks Bad-Luck Protection bonus rolls across runs. Main > Alt priority on contested BiS; late arrivals lock after first pull.',
    },
    externalLinks: [
      {
        id: 'link_softres',
        label: 'Softres.it Raid Series Hub',
        url: 'https://softres.it/',
      },
      {
        id: 'link_gargul',
        label: 'Gargul Loot Addon (/gl sr)',
        url: 'https://www.curseforge.com/wow/addons/gargul',
      },
    ],
  };
}

export function normalizeSoftresUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const codeMatch = /^([a-zA-Z0-9]{4,16})$/.exec(trimmed);
  if (codeMatch) return `https://softres.it/raid/${codeMatch[1]}`;
  return `https://${trimmed}`;
}

export function extractSoftresRaidId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const urlMatch = /softres\.it\/(?:raid|series)\/([a-zA-Z0-9_-]+)/i.exec(trimmed);
  if (urlMatch) return urlMatch[1];
  const bareMatch = /^([a-zA-Z0-9]{4,16})$/.exec(trimmed);
  if (bareMatch) return bareMatch[1];
  return null;
}

function decodeBase64ToBytes(raw: string): Uint8Array {
  let clean = raw.trim().replace(/\s+/g, '');
  // Support URL-safe base64 if encountered
  clean = clean.replace(/-/g, '+').replace(/_/g, '/');
  while (clean.length % 4 !== 0) clean += '=';
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function encodeBytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

async function decompressBytes(
  bytes: Uint8Array,
  format: 'deflate' | 'deflate-raw',
): Promise<string> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This browser does not support DecompressionStream');
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const decompressedStream = new Blob([copy])
    .stream()
    .pipeThrough(new DecompressionStream(format));
  return new Response(decompressedStream).text();
}

async function compressStringZlib(text: string): Promise<Uint8Array> {
  if (typeof CompressionStream === 'undefined') {
    throw new Error('This browser does not support CompressionStream');
  }
  const compressedStream = new Blob([text])
    .stream()
    .pipeThrough(new CompressionStream('deflate'));
  const buf = await new Response(compressedStream).arrayBuffer();
  return new Uint8Array(buf);
}

export async function decodeGargulString(
  encoded: string,
): Promise<Record<string, unknown>> {
  const bytes = decodeBase64ToBytes(encoded);
  let jsonText: string;
  try {
    jsonText = await decompressBytes(bytes, 'deflate');
  } catch {
    jsonText = await decompressBytes(bytes, 'deflate-raw');
  }
  const parsed = JSON.parse(jsonText) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Decoded Gargul payload is not a JSON object');
  }
  return parsed as Record<string, unknown>;
}

export async function encodeGargulString(
  payload: Record<string, unknown>,
): Promise<string> {
  const jsonText = JSON.stringify(payload);
  const compressed = await compressStringZlib(jsonText);
  return encodeBytesToBase64(compressed);
}

function resolveItemMetadata(
  itemId: number | undefined,
  rawName: string | undefined,
  itemLookup: Map<number, ClassicItemMeta>,
): { itemName: string; boss?: string; slot?: string } {
  const catalog =
    itemId !== undefined
      ? (itemLookup.get(itemId) ?? CLASSIC_RAID_ITEMS[itemId])
      : undefined;
  const cleanName = rawName?.trim();
  return {
    itemName: cleanName || catalog?.name || (itemId ? `Item #${itemId}` : 'Unknown Item'),
    boss: catalog?.boss,
    slot: catalog?.slot,
  };
}

function parseBonusRollsMap(raw: unknown): Record<string, number> {
  const result: Record<string, number> = {};
  if (!raw) return result;
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const name = String(rec.name ?? rec.player ?? rec.character ?? '').trim();
      const val = Number(rec.bonus ?? rec.amount ?? rec.points ?? rec.plus ?? rec.value ?? 0);
      if (name && Number.isFinite(val) && val !== 0) {
        result[name.toLowerCase()] = val;
      }
    }
    return result;
  }
  if (typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const val = Number(v);
      if (k.trim() && Number.isFinite(val) && val !== 0) {
        result[k.trim().toLowerCase()] = val;
      }
    }
  }
  return result;
}

function parseSoftResJsonObject(
  data: Record<string, unknown>,
  sourceLabel: string,
  softresUrl?: string,
): {
  entries: SoftResEntry[];
  bonusRolls: Record<string, number>;
  hardReserves: HardReserveRule[];
  rawGargulPayload: Record<string, unknown>;
  sourceLabel: string;
  softresUrl?: string;
} {
  const itemLookup = new Map<number, ClassicItemMeta>();
  const rawItems = data.items;
  if (Array.isArray(rawItems)) {
    for (const it of rawItems) {
      if (!it || typeof it !== 'object') continue;
      const obj = it as Record<string, unknown>;
      const id = Number(obj.id ?? obj.itemId ?? obj.item_id);
      const name = typeof obj.name === 'string' ? obj.name : '';
      if (Number.isFinite(id) && name) {
        itemLookup.set(id, {
          name,
          boss: typeof obj.boss === 'string' ? obj.boss : typeof obj.from === 'string' ? obj.from : '',
          slot: typeof obj.slot === 'string' ? obj.slot : '',
        });
      }
    }
  }

  const bonusRolls = parseBonusRollsMap(data.bonusrolls ?? data.bonusRolls);
  const rawReserves = (
    Array.isArray(data.softreserves)
      ? data.softreserves
      : Array.isArray(data.softReserves)
        ? data.softReserves
        : Array.isArray(data.reserved)
          ? data.reserved
          : []
  ) as Array<Record<string, unknown>>;

  const entries: SoftResEntry[] = [];
  for (const row of rawReserves) {
    if (!row || typeof row !== 'object') continue;
    const playerName = String(
      row.name ?? row.player ?? row.character ?? '',
    ).trim();
    if (!playerName) continue;

    const className = typeof row.class === 'string' ? row.class : undefined;
    const note = typeof row.note === 'string' && row.note.trim() ? row.note.trim() : undefined;
    const bonusFromRow = Number(row.bonus ?? row.plus ?? bonusRolls[playerName.toLowerCase()] ?? 0);
    const bonusRoll = Number.isFinite(bonusFromRow) && bonusFromRow > 0 ? bonusFromRow : undefined;

    // Shape 1: Gargul format -> items: [19379, 19406] or [{ id, name }]
    if (Array.isArray(row.items)) {
      for (const itemToken of row.items) {
        if (typeof itemToken === 'number' || typeof itemToken === 'string') {
          const itemId = Number(itemToken);
          if (!Number.isFinite(itemId)) continue;
          const meta = resolveItemMetadata(itemId, undefined, itemLookup);
          entries.push({
            id: createId('sr'),
            playerName,
            className,
            itemId,
            itemName: meta.itemName,
            boss: meta.boss,
            slot: meta.slot,
            note,
            bonusRoll,
          });
        } else if (itemToken && typeof itemToken === 'object') {
          const itemObj = itemToken as Record<string, unknown>;
          const itemId = Number(itemObj.id ?? itemObj.itemId);
          const validId = Number.isFinite(itemId) ? itemId : undefined;
          const meta = resolveItemMetadata(
            validId,
            typeof itemObj.name === 'string' ? itemObj.name : undefined,
            itemLookup,
          );
          entries.push({
            id: createId('sr'),
            playerName,
            className,
            itemId: validId,
            itemName: meta.itemName,
            boss: (typeof itemObj.boss === 'string' ? itemObj.boss : undefined) || meta.boss,
            slot: (typeof itemObj.slot === 'string' ? itemObj.slot : undefined) || meta.slot,
            note,
            bonusRoll,
          });
        }
      }
      continue;
    }

    // Shape 2: Per-item reservation object -> { player/name, itemId, itemName }
    const singleId = Number(row.itemId ?? row.item_id ?? row.item);
    const validId = Number.isFinite(singleId) ? singleId : undefined;
    const rawName = typeof row.itemName === 'string' ? row.itemName : typeof row.item_name === 'string' ? row.item_name : undefined;
    if (validId !== undefined || rawName) {
      const meta = resolveItemMetadata(validId, rawName, itemLookup);
      entries.push({
        id: createId('sr'),
        playerName,
        className,
        itemId: validId,
        itemName: meta.itemName,
        boss: (typeof row.boss === 'string' ? row.boss : undefined) || meta.boss,
        slot: (typeof row.slot === 'string' ? row.slot : undefined) || meta.slot,
        note,
        bonusRoll,
      });
    }
  }

  const rawHard = (
    Array.isArray(data.hardreserves)
      ? data.hardreserves
      : Array.isArray(data.hardReserves)
        ? data.hardReserves
        : []
  ) as Array<Record<string, unknown>>;
  const hardReserves: HardReserveRule[] = rawHard
    .map((hr) => {
      const itemId = Number(hr.item ?? hr.itemId ?? hr.id);
      const validId = Number.isFinite(itemId) ? itemId : undefined;
      const meta = resolveItemMetadata(
        validId,
        typeof hr.name === 'string' ? hr.name : undefined,
        itemLookup,
      );
      return {
        id: createId('hr'),
        itemName: meta.itemName,
        recipient: typeof hr.recipient === 'string' && hr.recipient.trim()
          ? hr.recipient.trim()
          : hr.guilded
            ? 'Guild Bank'
            : 'Hard Reserved',
        note: typeof hr.note === 'string' ? hr.note.trim() : undefined,
      };
    })
    .filter((hr) => Boolean(hr.itemName));

  // Detect softresId inside metadata if present
  const meta = (data.metadata ?? data.metaData) as Record<string, unknown> | undefined;
  const metaRaidId = typeof meta?.id === 'string'
    ? meta.id
    : typeof meta?.softresId === 'string'
      ? meta.softresId
      : undefined;
  const resolvedUrl = softresUrl || (metaRaidId ? `https://softres.it/raid/${metaRaidId}` : undefined);

  return {
    entries,
    bonusRolls,
    hardReserves,
    rawGargulPayload: data,
    sourceLabel,
    softresUrl: resolvedUrl,
  };
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseSoftResCsv(csvText: string): {
  entries: SoftResEntry[];
  bonusRolls: Record<string, number>;
  hardReserves: HardReserveRule[];
  rawGargulPayload: Record<string, unknown>;
  sourceLabel: string;
} {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) {
    throw new Error('CSV input is empty');
  }

  const headerCells = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const hasHeader = headerCells.some((h) =>
    ['item', 'itemid', 'item id', 'name', 'player', 'character'].includes(h),
  );

  const findCol = (candidates: string[]): number =>
    headerCells.findIndex((h) => candidates.includes(h));

  const itemCol = hasHeader ? findCol(['item', 'item name', 'itemname']) : 0;
  const itemIdCol = hasHeader ? findCol(['itemid', 'item id', 'item_id', 'id']) : 1;
  const bossCol = hasHeader ? findCol(['from', 'boss', 'source']) : -1;
  const slotCol = hasHeader ? findCol(['slot', 'type']) : -1;
  const playerCol = hasHeader ? findCol(['name', 'player', 'character', 'raider']) : 2;
  const classCol = hasHeader ? findCol(['class']) : -1;
  const noteCol = hasHeader ? findCol(['note', 'notes', 'comment']) : -1;
  const bonusCol = hasHeader ? findCol(['plus', 'bonus', 'bonusroll', 'bonusrolls', 'blp']) : -1;

  const dataRows = hasHeader ? lines.slice(1) : lines;
  const entries: SoftResEntry[] = [];
  const bonusRolls: Record<string, number> = {};

  for (const rowLine of dataRows) {
    const cells = splitCsvLine(rowLine);
    if (cells.length < 2) continue;

    // Also support compact "itemId,player1,player2" format when no header & col 0 is numeric
    if (!hasHeader && /^\d+$/.test(cells[0])) {
      const itemId = Number(cells[0]);
      const meta = resolveItemMetadata(itemId, undefined, new Map());
      for (let i = 1; i < cells.length; i++) {
        const player = cells[i].trim();
        if (!player) continue;
        entries.push({
          id: createId('sr'),
          playerName: player,
          itemId,
          itemName: meta.itemName,
          boss: meta.boss,
          slot: meta.slot,
        });
      }
      continue;
    }

    const playerName = (playerCol >= 0 ? cells[playerCol] : '')?.trim();
    const rawItemName = (itemCol >= 0 ? cells[itemCol] : '')?.trim();
    const rawItemId = itemIdCol >= 0 ? Number(cells[itemIdCol]) : NaN;
    const validId = Number.isFinite(rawItemId) && rawItemId > 0 ? rawItemId : undefined;

    if (!playerName || (!rawItemName && validId === undefined)) continue;

    const meta = resolveItemMetadata(validId, rawItemName, new Map());
    const boss = (bossCol >= 0 ? cells[bossCol] : '')?.trim() || meta.boss;
    const slot = (slotCol >= 0 ? cells[slotCol] : '')?.trim() || meta.slot;
    const className = (classCol >= 0 ? cells[classCol] : '')?.trim() || undefined;
    const note = (noteCol >= 0 ? cells[noteCol] : '')?.trim() || undefined;
    const rawBonus = bonusCol >= 0 ? Number(cells[bonusCol]) : NaN;
    const bonusRoll = Number.isFinite(rawBonus) && rawBonus > 0 ? rawBonus : undefined;

    if (bonusRoll !== undefined) {
      bonusRolls[playerName.toLowerCase()] = bonusRoll;
    }

    entries.push({
      id: createId('sr'),
      playerName,
      className,
      itemId: validId,
      itemName: meta.itemName,
      boss,
      slot,
      note,
      bonusRoll,
    });
  }

  if (entries.length === 0) {
    throw new Error('Could not find any soft-reserve rows in CSV text');
  }

  return {
    entries,
    bonusRolls,
    hardReserves: [],
    rawGargulPayload: buildSyntheticGargulPayload(entries, bonusRolls),
    sourceLabel: 'CSV Import',
  };
}

export interface SyntheticGargulOptions {
  id?: string;
  url?: string;
  instances?: string[];
  maxReservesPerPlayer?: number;
  hardReserves?: Array<{ id: number; for?: string; note?: string }>;
  hidden?: boolean;
  raidStartsAt?: number;
  note?: string | null;
}

const GARGUL_INSTANCE_SLUGS: Record<string, string> = {
  'hyjal-summit': 'hyjalsummit',
  'barrow-deeps': 'barrowdeeps',
  'onyxias-lair': 'onyxiaslair',
};

export function toGargulInstanceSlug(raidId: string): string {
  const key = raidId.trim().toLowerCase();
  return GARGUL_INSTANCE_SLUGS[key] ?? key.replace(/[^a-z0-9]/g, '');
}

export function buildSyntheticGargulPayload(
  entries: SoftResEntry[],
  bonusRolls: Record<string, number> = {},
  options: SyntheticGargulOptions = {},
): Record<string, unknown> {
  const byPlayer = new Map<
    string,
    {
      name: string;
      class: string;
      note: string | null;
      items: Array<{ id: number; note: string; order: number }>;
    }
  >();

  // Collect per-entry bonus rolls too so Native Soft-Res always populates bonusrolls
  const mergedBonus = new Map<string, { name: string; bonus: number }>();
  for (const [k, v] of Object.entries(bonusRolls)) {
    if (typeof v === 'number' && v > 0) {
      mergedBonus.set(k.trim().toLowerCase(), { name: k.trim(), bonus: Math.round(v) });
    }
  }

  for (const e of entries) {
    if (!e.itemId || !Number.isFinite(e.itemId)) continue;
    const displayName = e.playerName.trim();
    const key = displayName.toLowerCase();
    if (!key) continue;

    const existing = byPlayer.get(key) ?? {
      name: displayName,
      class: (e.className ?? 'warrior').trim().toLowerCase(),
      note: null,
      items: [],
    };
    existing.items.push({
      id: Math.round(e.itemId),
      note: (e.note ?? '').trim(),
      order: existing.items.length,
    });
    byPlayer.set(key, existing);

    if (typeof e.bonusRoll === 'number' && e.bonusRoll > 0) {
      mergedBonus.set(key, { name: displayName, bonus: Math.round(e.bonusRoll) });
    } else if (mergedBonus.has(key)) {
      mergedBonus.set(key, {
        name: displayName,
        bonus: mergedBonus.get(key)!.bonus,
      });
    }
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const instances =
    options.instances && options.instances.length > 0
      ? options.instances.map(toGargulInstanceSlug)
      : ['hyjalsummit'];

  const raidLimits: Record<string, number> = {};
  const disabledBosses: Record<string, number[]> = {};
  for (const inst of instances) {
    raidLimits[inst] = 0;
    disabledBosses[inst] = [];
  }

  const maxReservesPerPlayer =
    options.maxReservesPerPlayer ??
    Math.max(
      1,
      ...Array.from(byPlayer.values()).map((p) => p.items.length),
    );

  const hardreserves = (options.hardReserves ?? [])
    .filter((hr) => Number.isFinite(hr.id) && hr.id > 0)
    .map((hr) => ({
      id: Math.round(hr.id),
      for: (hr.for ?? '').trim(),
      note: (hr.note ?? '').trim(),
    }));

  const bonusrolls = Array.from(mergedBonus.values())
    .filter((b) => b.bonus > 0)
    .sort((a, b) => a.name.localeCompare(b.name));

  const code = (options.id ?? 'RPFOREVER').replace(/[^a-zA-Z0-9]/g, '').slice(0, 12) || 'RPFOREVER';

  return {
    metadata: {
      id: code,
      url: options.url ?? `https://softres.it/raid/${code}`,
      instances,
      maxReservesPerPlayer,
      raidLimits,
      disabledBosses,
      hidden: Boolean(options.hidden ?? false),
      created_at: nowSec,
      updated_at: nowSec,
      raidStartsAt: options.raidStartsAt ?? nowSec,
      lockedAt: null,
      discordUrl: '',
      note: options.note ?? null,
      bonusrolls_reserved_only: true,
      bonusrolls_consumed_on_use: false,
    },
    softreserves: Array.from(byPlayer.values()).sort((a, b) =>
      a.name.localeCompare(b.name),
    ),
    hardreserves,
    bonusrolls,
  };
}

export interface ParsedSoftResImportResult {
  entries: SoftResEntry[];
  bonusRolls: Record<string, number>;
  hardReserves: HardReserveRule[];
  rawGargulPayload: Record<string, unknown>;
  sourceLabel: string;
  softresUrl?: string;
}

export async function parseSoftResInput(
  rawInput: string,
): Promise<ParsedSoftResImportResult> {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('Paste a Softres.it link, Gargul export string, JSON, or CSV first.');
  }

  // 1. Softres.it URL or short raid code
  const raidId = extractSoftresRaidId(trimmed);
  if (raidId && (trimmed.includes('softres.it') || trimmed.length <= 16)) {
    const canonicalUrl = `https://softres.it/raid/${raidId}`;
    try {
      const res = await fetch(`https://softres.it/api/raid/${raidId}`, {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) {
        throw new Error(`Softres.it returned HTTP ${res.status}`);
      }
      const json = (await res.json()) as Record<string, unknown>;
      return parseSoftResJsonObject(json, 'Softres.it Live Sync', canonicalUrl);
    } catch {
      throw new Error(
        `Could not fetch directly from Softres.it (browser CORS / access restriction). Open ${canonicalUrl}, click "Gargul" (or "CSV"), and paste the copied string here instead.`,
      );
    }
  }

  // 2. Raw JSON
  if (trimmed.startsWith('{')) {
    const json = JSON.parse(trimmed) as Record<string, unknown>;
    return parseSoftResJsonObject(json, 'Softres.it JSON');
  }

  // 3. CSV (contains comma or header words across lines)
  if (trimmed.includes(',')) {
    return parseSoftResCsv(trimmed);
  }

  // 4. Native Gargul Base64 + Zlib import string
  try {
    const decoded = await decodeGargulString(trimmed);
    return parseSoftResJsonObject(decoded, 'Gargul Export');
  } catch (err) {
    throw new Error(
      err instanceof Error
        ? `Could not decode Gargul string (${err.message}). Make sure you copied the full Gargul or CSV export from Softres.it.`
        : 'Could not decode import string.',
    );
  }
}

export async function exportGargulStringForRoster(
  config: SoftResConfig,
  targetPlayerNames: Set<string> | null,
): Promise<{ gargulString: string; includedCount: number }> {
  const normalizedTarget = targetPlayerNames
    ? new Set(Array.from(targetPlayerNames).map((n) => n.trim().toLowerCase()))
    : null;

  const basePayload =
    config.rawGargulPayload && typeof config.rawGargulPayload === 'object'
      ? ({ ...config.rawGargulPayload } as Record<string, unknown>)
      : buildSyntheticGargulPayload(config.entries, config.bonusRolls);

  // Determine source softreserves array key used in basePayload
  const rawList = (
    Array.isArray(basePayload.softreserves)
      ? basePayload.softreserves
      : Array.isArray(basePayload.softReserves)
        ? basePayload.softReserves
        : []
  ) as Array<Record<string, unknown>>;

  const filteredList = normalizedTarget
    ? rawList.filter((row) => {
        const name = String(row.name ?? row.player ?? row.character ?? '')
          .trim()
          .toLowerCase();
        return name.length > 0 && normalizedTarget.has(name);
      })
    : rawList;

  if (filteredList.length === 0) {
    // Fallback: reconstruct from config.entries if raw list had different player entries
    const syntheticEntries = config.entries.filter((e) => {
      if (!e.itemId) return false;
      if (!normalizedTarget) return true;
      return normalizedTarget.has(e.playerName.trim().toLowerCase());
    });
    if (syntheticEntries.length === 0) {
      throw new Error(
        'No soft-reserves with Wow item IDs match this raid roster yet.',
      );
    }
    const synthetic = buildSyntheticGargulPayload(syntheticEntries, config.bonusRolls);
    const gargulString = await encodeGargulString(synthetic);
    return { gargulString, includedCount: syntheticEntries.length };
  }

  // Filter bonusrolls if present & targeting a specific raid split
  const nextPayload: Record<string, unknown> = { ...basePayload };
  if ('softReserves' in basePayload && !('softreserves' in basePayload)) {
    nextPayload.softReserves = filteredList;
  } else {
    nextPayload.softreserves = filteredList;
  }

  if (normalizedTarget && Array.isArray(basePayload.bonusrolls)) {
    nextPayload.bonusrolls = (basePayload.bonusrolls as Array<Record<string, unknown>>).filter(
      (b) => {
        const name = String(b?.name ?? b?.player ?? b?.character ?? '')
          .trim()
          .toLowerCase();
        return name.length > 0 && normalizedTarget.has(name);
      },
    );
  } else if (normalizedTarget && basePayload.bonusrolls && typeof basePayload.bonusrolls === 'object' && !Array.isArray(basePayload.bonusrolls)) {
    const filteredBonus: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(basePayload.bonusrolls as Record<string, unknown>)) {
      if (normalizedTarget.has(k.trim().toLowerCase())) {
        filteredBonus[k] = v;
      }
    }
    nextPayload.bonusrolls = Object.entries(filteredBonus).map(([name, bonus]) => ({
      name,
      bonus: Number(bonus) || 0,
    }));
  }

  const gargulString = await encodeGargulString(nextPayload);
  return { gargulString, includedCount: filteredList.length };
}

export interface GroupedSoftResItem {
  key: string;
  itemId?: number;
  itemName: string;
  boss?: string;
  slot?: string;
  isHardReserved: boolean;
  hardReserveNote?: string;
  reserves: Array<{
    entry: SoftResEntry;
    raider?: Raider;
    raidName?: string;
    raidId?: string;
    bonusRoll?: number;
  }>;
  raidNamesRepresented: string[];
}

export interface SoftResAnalysis {
  playerSrMap: Map<string, SoftResEntry[]>;
  draftedMissingSrByRaid: Map<string, Raider[]>;
  allDraftedMissingSr: Raider[];
  totalDraftedCount: number;
  draftedWithSrCount: number;
  groupedItems: GroupedSoftResItem[];
  topBonusHolders: Array<{ playerName: string; points: number; raider?: Raider; raidName?: string }>;
}

export function computeSoftResAnalysis(
  config: SoftResConfig,
  raidGroups: RaidGroup[],
  raiderMap: Map<string, Raider>,
  raidFilterId: string | 'all' = 'all',
): SoftResAnalysis {
  const playerSrMap = new Map<string, SoftResEntry[]>();
  for (const e of config.entries) {
    const key = e.playerName.trim().toLowerCase();
    if (!key) continue;
    const list = playerSrMap.get(key) ?? [];
    list.push(e);
    playerSrMap.set(key, list);
  }

  // Map lowercased character name -> Raider & which raid split they are in
  const nameToRaider = new Map<string, Raider>();
  for (const r of raiderMap.values()) {
    nameToRaider.set(r.name.trim().toLowerCase(), r);
  }

  const raiderIdToRaid = new Map<string, { id: string; name: string }>();
  const draftedMissingSrByRaid = new Map<string, Raider[]>();
  const allDraftedMissingSr: Raider[] = [];
  let totalDraftedCount = 0;
  let draftedWithSrCount = 0;

  for (const g of raidGroups) {
    const missingInRaid: Raider[] = [];
    for (const id of g.slots) {
      if (!id) continue;
      const raider = raiderMap.get(id);
      if (!raider) continue;
      raiderIdToRaid.set(raider.id, { id: g.id, name: g.name });
      if (raider.isNonRaider) continue;
      const hasSr = (playerSrMap.get(raider.name.trim().toLowerCase())?.length ?? 0) > 0;

      if (raidFilterId === 'all' || raidFilterId === g.id) {
        totalDraftedCount++;
        if (hasSr) draftedWithSrCount++;
        else allDraftedMissingSr.push(raider);
      }

      if (!hasSr) {
        missingInRaid.push(raider);
      }
    }
    draftedMissingSrByRaid.set(g.id, missingInRaid);
  }

  const hardReserveLookup = new Map<string, HardReserveRule>();
  for (const hr of config.lootRules.hardReserves) {
    hardReserveLookup.set(hr.itemName.trim().toLowerCase(), hr);
  }

  const itemGroupMap = new Map<string, GroupedSoftResItem>();
  for (const entry of config.entries) {
    const lowerName = entry.playerName.trim().toLowerCase();
    const raider = nameToRaider.get(lowerName);
    const assignedRaid = raider ? raiderIdToRaid.get(raider.id) : undefined;
    const effectiveRaidId = assignedRaid?.id ?? entry.raidGroupId;

    if (raidFilterId !== 'all' && effectiveRaidId !== raidFilterId) {
      continue;
    }

    const itemKey = entry.itemId
      ? `id_${entry.itemId}`
      : `name_${entry.itemName.trim().toLowerCase()}`;
    const hrRule = hardReserveLookup.get(entry.itemName.trim().toLowerCase());
    const bonusRoll =
      entry.bonusRoll ??
      config.bonusRolls?.[lowerName] ??
      undefined;

    const existing = itemGroupMap.get(itemKey) ?? {
      key: itemKey,
      itemId: entry.itemId,
      itemName: entry.itemName,
      boss: entry.boss,
      slot: entry.slot,
      isHardReserved: Boolean(hrRule),
      hardReserveNote: hrRule ? `${hrRule.recipient}${hrRule.note ? ` · ${hrRule.note}` : ''}` : undefined,
      reserves: [],
      raidNamesRepresented: [],
    };

    const raidName =
      assignedRaid?.name ??
      (entry.raidGroupId
        ? raidGroups.find((g) => g.id === entry.raidGroupId)?.name
        : undefined);

    if (raidName && !existing.raidNamesRepresented.includes(raidName)) {
      existing.raidNamesRepresented.push(raidName);
    }

    existing.reserves.push({
      entry,
      raider,
      raidName,
      raidId: effectiveRaidId,
      bonusRoll,
    });
    itemGroupMap.set(itemKey, existing);
  }

  const groupedItems = Array.from(itemGroupMap.values()).sort((a, b) => {
    if (b.reserves.length !== a.reserves.length) {
      return b.reserves.length - a.reserves.length;
    }
    return a.itemName.localeCompare(b.itemName);
  });

  // Top Bad-Luck Protection bonus roll holders
  const entryCasedNames = new Map<string, string>();
  for (const e of config.entries) {
    const trimmed = e.playerName.trim();
    if (trimmed) entryCasedNames.set(trimmed.toLowerCase(), trimmed);
  }
  const bonusMap = new Map<string, { playerName: string; points: number; raider?: Raider; raidName?: string }>();
  if (config.bonusRolls) {
    for (const [k, points] of Object.entries(config.bonusRolls)) {
      if (!Number.isFinite(points) || points <= 0) continue;
      const lowerKey = k.toLowerCase();
      const raider = nameToRaider.get(lowerKey);
      const assigned = raider ? raiderIdToRaid.get(raider.id) : undefined;
      if (raidFilterId !== 'all' && assigned?.id !== raidFilterId) continue;
      bonusMap.set(lowerKey, {
        playerName: raider?.name ?? entryCasedNames.get(lowerKey) ?? k,
        points,
        raider,
        raidName: assigned?.name,
      });
    }
  }
  for (const e of config.entries) {
    if (!e.bonusRoll || e.bonusRoll <= 0) continue;
    const key = e.playerName.trim().toLowerCase();
    const raider = nameToRaider.get(key);
    const assigned = raider ? raiderIdToRaid.get(raider.id) : undefined;
    if (raidFilterId !== 'all' && assigned?.id !== raidFilterId) continue;
    const prev = bonusMap.get(key);
    if (!prev || e.bonusRoll > prev.points) {
      bonusMap.set(key, {
        playerName: raider?.name ?? e.playerName,
        points: e.bonusRoll,
        raider,
        raidName: assigned?.name,
      });
    }
  }

  const topBonusHolders = Array.from(bonusMap.values()).sort((a, b) => b.points - a.points);

  return {
    playerSrMap,
    draftedMissingSrByRaid,
    allDraftedMissingSr,
    totalDraftedCount,
    draftedWithSrCount,
    groupedItems,
    topBonusHolders,
  };
}
