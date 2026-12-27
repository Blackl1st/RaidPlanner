// Auto-extracted from AtlasLootClassic_DungeonsAndRaids/data.lua (WoW: Forever)
// Exact Blizzard numeric item IDs for Gargul export & Wowhead Forever tooltips.

export interface ForeverLootItem {
  id: number;
  name: string;
  slot: string;
  armorType?: string;
  isToken?: boolean;
}

export interface ForeverBossLoot {
  name: string;
  items: ForeverLootItem[];
}

export interface ForeverRaidCatalog {
  id: string;
  name: string;
  size: 10 | 20 | 40;
  wowheadZoneId: number | null;
  bosses: ForeverBossLoot[];
}

export const FOREVER_RAID_LOOT_CATALOG: ForeverRaidCatalog[] = [
  {
    "id": "hyjal-summit",
    "name": "Hyjal Summit",
    "size": 20,
    "wowheadZoneId": 16597,
    "bosses": [
      {
        "name": "Bandalar",
        "items": [
          {
            "id": 278210,
            "name": "Moonwake Bands",
            "slot": "wrist",
            "armorType": "cloth"
          },
          {
            "id": 278203,
            "name": "Moonwoven Leggings",
            "slot": "legs",
            "armorType": "cloth"
          },
          {
            "id": 278212,
            "name": "Mantle of the Greatstag",
            "slot": "shoulder",
            "armorType": "leather"
          },
          {
            "id": 278509,
            "name": "Vest of the Lightless Sky",
            "slot": "chest",
            "armorType": "leather"
          },
          {
            "id": 278204,
            "name": "Wildkeeper's Cord",
            "slot": "waist",
            "armorType": "leather"
          },
          {
            "id": 278211,
            "name": "Grovewalker Treads",
            "slot": "feet",
            "armorType": "leather"
          },
          {
            "id": 278206,
            "name": "Dreamcaller's Visage",
            "slot": "head",
            "armorType": "mail"
          },
          {
            "id": 278213,
            "name": "Stormroot Bindings",
            "slot": "wrist",
            "armorType": "mail"
          },
          {
            "id": 278205,
            "name": "Longwatch Handguards",
            "slot": "hands",
            "armorType": "mail"
          },
          {
            "id": 278496,
            "name": "Starbreaker Gauntlets",
            "slot": "hands",
            "armorType": "mail"
          },
          {
            "id": 278207,
            "name": "Ironoak Breastplate",
            "slot": "chest",
            "armorType": "plate"
          },
          {
            "id": 278513,
            "name": "Belt of Fallen Kingdoms",
            "slot": "waist",
            "armorType": "plate"
          },
          {
            "id": 278214,
            "name": "Rootbreaker Boots",
            "slot": "feet",
            "armorType": "plate"
          },
          {
            "id": 278215,
            "name": "Drape of the Black Thorn",
            "slot": "back",
            "armorType": "cloth"
          },
          {
            "id": 278519,
            "name": "Votive Ring",
            "slot": "finger"
          },
          {
            "id": 278208,
            "name": "Seed of Eternity",
            "slot": "trinket"
          },
          {
            "id": 278209,
            "name": "Bandalar's Grasp",
            "slot": "one-hand",
            "armorType": "fist weapon"
          },
          {
            "id": 278202,
            "name": "Dreampiercer",
            "slot": "two-hand",
            "armorType": "polearm"
          },
          {
            "id": 18202,
            "name": "Eskhandar's Left Claw",
            "slot": "off hand",
            "armorType": "fist weapon"
          }
        ]
      },
      {
        "name": "Ancient of Decay",
        "items": [
          {
            "id": 278247,
            "name": "Hood of Twisted Renewal",
            "slot": "head",
            "armorType": "cloth"
          },
          {
            "id": 279484,
            "name": "Shawl of the Seventh Vision",
            "slot": "head",
            "armorType": "cloth"
          },
          {
            "id": 278236,
            "name": "Robe of Withered Boughs",
            "slot": "chest",
            "armorType": "cloth"
          },
          {
            "id": 278237,
            "name": "Mask of Festering Madness",
            "slot": "head",
            "armorType": "leather"
          },
          {
            "id": 278250,
            "name": "Sporebloom Bracers",
            "slot": "wrist",
            "armorType": "leather"
          },
          {
            "id": 279485,
            "name": "Gloves of Unbound Thought",
            "slot": "hands",
            "armorType": "leather"
          },
          {
            "id": 278497,
            "name": "Cord of Ancient Burden",
            "slot": "waist",
            "armorType": "leather"
          },
          {
            "id": 278248,
            "name": "Leggings of Forgotten Duty",
            "slot": "legs",
            "armorType": "leather"
          },
          {
            "id": 278251,
            "name": "Blightbark Hauberk",
            "slot": "chest",
            "armorType": "mail"
          },
          {
            "id": 278511,
            "name": "Kaldorei Resistance Leggings",
            "slot": "legs",
            "armorType": "mail"
          },
          {
            "id": 278238,
            "name": "Thornrot Treads",
            "slot": "feet",
            "armorType": "mail"
          },
          {
            "id": 279486,
            "name": "Dynastic Breastplate",
            "slot": "chest",
            "armorType": "plate"
          },
          {
            "id": 278239,
            "name": "Grips of Fading Life",
            "slot": "hands",
            "armorType": "plate"
          },
          {
            "id": 278240,
            "name": "Rootbound Girdle",
            "slot": "waist",
            "armorType": "plate"
          },
          {
            "id": 272403,
            "name": "Valiant's Waistguard",
            "slot": "waist",
            "armorType": "plate"
          },
          {
            "id": 278253,
            "name": "Fallen Grove Sabatons",
            "slot": "feet",
            "armorType": "plate"
          },
          {
            "id": 278271,
            "name": "Seed of Unreason",
            "slot": "neck"
          },
          {
            "id": 278270,
            "name": "Decayer's Drape",
            "slot": "back",
            "armorType": "cloth"
          },
          {
            "id": 278217,
            "name": "Wyr'raendor, the Rotcleaver",
            "slot": "two-hand",
            "armorType": "axe"
          },
          {
            "id": 278216,
            "name": "Bulwark of Lost Seasons",
            "slot": "off hand",
            "armorType": "shield"
          }
        ]
      },
      {
        "name": "Time-Lost Battalion",
        "items": [
          {
            "id": 278263,
            "name": "Spritewing Mantle",
            "slot": "shoulder",
            "armorType": "cloth"
          },
          {
            "id": 278520,
            "name": "Moonscribe Trousers",
            "slot": "legs",
            "armorType": "cloth"
          },
          {
            "id": 278254,
            "name": "Footwraps of the Fallen Watch",
            "slot": "feet",
            "armorType": "cloth"
          },
          {
            "id": 278255,
            "name": "Echoesworn Brigandine",
            "slot": "chest",
            "armorType": "leather"
          },
          {
            "id": 278264,
            "name": "Vaelorian's Clutches",
            "slot": "hands",
            "armorType": "leather"
          },
          {
            "id": 278257,
            "name": "Spiritbound Wristguards",
            "slot": "wrist",
            "armorType": "mail"
          },
          {
            "id": 278256,
            "name": "Belt of Endless Marches",
            "slot": "waist",
            "armorType": "mail"
          },
          {
            "id": 279489,
            "name": "Starcaller Cord",
            "slot": "waist",
            "armorType": "mail"
          },
          {
            "id": 278266,
            "name": "Legionstriders",
            "slot": "feet",
            "armorType": "mail"
          },
          {
            "id": 278258,
            "name": "Greathelm of the Colossus",
            "slot": "head",
            "armorType": "plate"
          },
          {
            "id": 278526,
            "name": "Pauldrons of Zin-Azshari",
            "slot": "shoulder",
            "armorType": "plate"
          },
          {
            "id": 278268,
            "name": "Girdle of Living Granite",
            "slot": "waist",
            "armorType": "plate"
          },
          {
            "id": 278267,
            "name": "Legguards of the Last Stand",
            "slot": "legs",
            "armorType": "plate"
          },
          {
            "id": 278539,
            "name": "Astral Veil",
            "slot": "back",
            "armorType": "cloth"
          },
          {
            "id": 278259,
            "name": "Phantom Commander Cloak",
            "slot": "back",
            "armorType": "cloth"
          },
          {
            "id": 278498,
            "name": "Astraea's Promise",
            "slot": "finger"
          },
          {
            "id": 278269,
            "name": "Basaltus' Seal",
            "slot": "finger"
          },
          {
            "id": 278218,
            "name": "Rumination",
            "slot": "one-hand",
            "armorType": "sword"
          },
          {
            "id": 278260,
            "name": "Wraithfang Knives",
            "slot": "thrown",
            "armorType": "thrown"
          }
        ]
      },
      {
        "name": "Sylvestris Dusksong",
        "items": [
          {
            "id": 278280,
            "name": "Tempestwing Circlet",
            "slot": "head",
            "armorType": "cloth"
          },
          {
            "id": 278272,
            "name": "Belt of Restorative Gales",
            "slot": "waist",
            "armorType": "cloth"
          },
          {
            "id": 278273,
            "name": "Roostkeeper's Visage",
            "slot": "head",
            "armorType": "leather"
          },
          {
            "id": 278294,
            "name": "Dusksong Dungarees",
            "slot": "legs",
            "armorType": "leather"
          },
          {
            "id": 278274,
            "name": "Summitrider Footpads",
            "slot": "feet",
            "armorType": "leather"
          },
          {
            "id": 278275,
            "name": "Cuirass of the Broken Oath",
            "slot": "chest",
            "armorType": "mail"
          },
          {
            "id": 278499,
            "name": "Kindred Bands",
            "slot": "wrist",
            "armorType": "mail"
          },
          {
            "id": 278295,
            "name": "Girdle of Soothing Winds",
            "slot": "waist",
            "armorType": "mail"
          },
          {
            "id": 278297,
            "name": "Thundercrest Pauldrons",
            "slot": "shoulder",
            "armorType": "plate"
          },
          {
            "id": 278296,
            "name": "Aerieguard Breastplate",
            "slot": "chest",
            "armorType": "plate"
          },
          {
            "id": 278537,
            "name": "Great-Horn Gauntlets",
            "slot": "hands",
            "armorType": "plate"
          },
          {
            "id": 278277,
            "name": "Huntmaster's Gauntlets",
            "slot": "hands",
            "armorType": "plate"
          },
          {
            "id": 278546,
            "name": "Shockseed Amulet",
            "slot": "neck"
          },
          {
            "id": 278298,
            "name": "Skywarden Pendant",
            "slot": "neck"
          },
          {
            "id": 278547,
            "name": "Nighthunt Signet",
            "slot": "finger"
          },
          {
            "id": 18203,
            "name": "Eskhandar's Right Claw",
            "slot": "main hand",
            "armorType": "fist weapon"
          },
          {
            "id": 278220,
            "name": "Stormwraith's Talon",
            "slot": "one-hand",
            "armorType": "fist weapon"
          },
          {
            "id": 278219,
            "name": "Featherstorm Longbow",
            "slot": "ranged",
            "armorType": "bow"
          },
          {
            "id": 278278,
            "name": "Libram of the Wild Sky",
            "slot": "relic",
            "armorType": "libram"
          }
        ]
      },
      {
        "name": "Old Gloomlurker",
        "items": [
          {
            "id": 278420,
            "name": "Robe of Unseen Whispers",
            "slot": "chest",
            "armorType": "cloth"
          },
          {
            "id": 278508,
            "name": "Last Seer's Handwraps",
            "slot": "hands",
            "armorType": "cloth"
          },
          {
            "id": 278413,
            "name": "Mirewoven Mitts",
            "slot": "hands",
            "armorType": "cloth"
          },
          {
            "id": 278421,
            "name": "Spaulders of Lost Paths",
            "slot": "shoulder",
            "armorType": "leather"
          },
          {
            "id": 278414,
            "name": "Miststalker Leggings",
            "slot": "legs",
            "armorType": "leather"
          },
          {
            "id": 278503,
            "name": "Boots of Hidden Tracks",
            "slot": "feet",
            "armorType": "leather"
          },
          {
            "id": 278417,
            "name": "Helm of the Murkwatch",
            "slot": "head",
            "armorType": "mail"
          },
          {
            "id": 278422,
            "name": "Gloomhide Chestguard",
            "slot": "chest",
            "armorType": "mail"
          },
          {
            "id": 278510,
            "name": "Thunderwake Handguards",
            "slot": "hands",
            "armorType": "mail"
          },
          {
            "id": 278416,
            "name": "Belt of Faded Steps",
            "slot": "waist",
            "armorType": "mail"
          },
          {
            "id": 278425,
            "name": "Patient Terror Pauldrons",
            "slot": "shoulder",
            "armorType": "plate"
          },
          {
            "id": 278418,
            "name": "Suffocating Gauntlets",
            "slot": "hands",
            "armorType": "plate"
          },
          {
            "id": 278424,
            "name": "Girdle of the Drowned",
            "slot": "waist",
            "armorType": "plate"
          },
          {
            "id": 278514,
            "name": "Shroud of Bygone Thrones",
            "slot": "back",
            "armorType": "cloth"
          },
          {
            "id": 278426,
            "name": "Gloomrunner's Ring",
            "slot": "finger"
          },
          {
            "id": 278419,
            "name": "Old Gloomlurker Eye",
            "slot": "trinket"
          },
          {
            "id": 278227,
            "name": "Dreadmire Hatchet",
            "slot": "one-hand",
            "armorType": "axe"
          },
          {
            "id": 278226,
            "name": "Wand of Forgotten Wails",
            "slot": "ranged",
            "armorType": "wand"
          }
        ]
      },
      {
        "name": "Gharalis the Abyssal",
        "items": [
          {
            "id": 278434,
            "name": "Specterskin Bracers",
            "slot": "wrist",
            "armorType": "cloth"
          },
          {
            "id": 278428,
            "name": "Cincture of Possession",
            "slot": "waist",
            "armorType": "cloth"
          },
          {
            "id": 279491,
            "name": "Stagspeaker Sash",
            "slot": "waist",
            "armorType": "cloth"
          },
          {
            "id": 278442,
            "name": "Sunken Spaulders",
            "slot": "shoulder",
            "armorType": "leather"
          },
          {
            "id": 278435,
            "name": "Bands of the Abyss",
            "slot": "wrist",
            "armorType": "leather"
          },
          {
            "id": 278430,
            "name": "Rothide Handguards",
            "slot": "hands",
            "armorType": "leather"
          },
          {
            "id": 278431,
            "name": "Pauldrons of the Hollow God",
            "slot": "shoulder",
            "armorType": "mail"
          },
          {
            "id": 278438,
            "name": "Soulwake Gauntlets",
            "slot": "hands",
            "armorType": "mail"
          },
          {
            "id": 278436,
            "name": "Leggings of Borrowed Flesh",
            "slot": "legs",
            "armorType": "mail"
          },
          {
            "id": 279492,
            "name": "Boots of Gentle Rain",
            "slot": "feet",
            "armorType": "mail"
          },
          {
            "id": 278432,
            "name": "Helm of the Empty Vessel",
            "slot": "head",
            "armorType": "plate"
          },
          {
            "id": 278545,
            "name": "Dawnbloom Bracers",
            "slot": "wrist",
            "armorType": "plate"
          },
          {
            "id": 278439,
            "name": "Monolith Sabatons",
            "slot": "feet",
            "armorType": "plate"
          },
          {
            "id": 278504,
            "name": "Gharalis' Nightmare",
            "slot": "neck"
          },
          {
            "id": 278433,
            "name": "Loop of Lingering Echoes",
            "slot": "finger"
          },
          {
            "id": 280206,
            "name": "Abysswalker Greathammer",
            "slot": "two-hand",
            "armorType": "mace"
          },
          {
            "id": 278228,
            "name": "Halberd of Regret",
            "slot": "two-hand",
            "armorType": "polearm"
          },
          {
            "id": 278440,
            "name": "Totem of The Undergrove",
            "slot": "relic",
            "armorType": "totem"
          }
        ]
      },
      {
        "name": "Kathris the Haunted",
        "items": [
          {
            "id": 279028,
            "name": "Corrupted Pauldrons of the Warden",
            "slot": "token",
            "isToken": true
          },
          {
            "id": 279029,
            "name": "Corrupted Pauldrons of the Sentinel",
            "slot": "token",
            "isToken": true
          },
          {
            "id": 279030,
            "name": "Corrupted Pauldrons of the Harbinger",
            "slot": "token",
            "isToken": true
          },
          {
            "id": 278505,
            "name": "Shackles of Lost Sisters",
            "slot": "wrist",
            "armorType": "cloth"
          },
          {
            "id": 278463,
            "name": "Shriekstep Slippers",
            "slot": "feet",
            "armorType": "cloth"
          },
          {
            "id": 278449,
            "name": "Tunic of the Restless",
            "slot": "chest",
            "armorType": "leather"
          },
          {
            "id": 278450,
            "name": "Phantomspeaker Mask",
            "slot": "head",
            "armorType": "mail"
          },
          {
            "id": 278445,
            "name": "Vambraces of Bound Spirit",
            "slot": "wrist",
            "armorType": "plate"
          },
          {
            "id": 278474,
            "name": "Legplates of Mourning",
            "slot": "legs",
            "armorType": "plate"
          },
          {
            "id": 278453,
            "name": "Whisperchain Amulet",
            "slot": "neck"
          },
          {
            "id": 278229,
            "name": "Soulrip Staff",
            "slot": "two-hand",
            "armorType": "staff"
          }
        ]
      },
      {
        "name": "Elder Minderel",
        "items": [
          {
            "id": 278318,
            "name": "Headdress of Enduring Faith",
            "slot": "head",
            "armorType": "cloth"
          },
          {
            "id": 278312,
            "name": "Frozen Shoulderpads",
            "slot": "shoulder",
            "armorType": "cloth"
          },
          {
            "id": 278541,
            "name": "Vest of Unshackled Beasts",
            "slot": "chest",
            "armorType": "cloth"
          },
          {
            "id": 278501,
            "name": "Blackthorne Boots",
            "slot": "feet",
            "armorType": "cloth"
          },
          {
            "id": 278313,
            "name": "Cowl of Winter's Grace",
            "slot": "head",
            "armorType": "leather"
          },
          {
            "id": 278542,
            "name": "Dreamsap Wristguards",
            "slot": "wrist",
            "armorType": "leather"
          },
          {
            "id": 278319,
            "name": "Leggings of the White Summit",
            "slot": "legs",
            "armorType": "leather"
          },
          {
            "id": 278480,
            "name": "Foreststalker Treads",
            "slot": "feet",
            "armorType": "leather"
          },
          {
            "id": 278314,
            "name": "Chain of the Dark Elder",
            "slot": "chest",
            "armorType": "mail"
          },
          {
            "id": 278320,
            "name": "Waistband of Ala'ro",
            "slot": "waist",
            "armorType": "mail"
          },
          {
            "id": 278315,
            "name": "Helm of the Unbreakable",
            "slot": "head",
            "armorType": "plate"
          },
          {
            "id": 278316,
            "name": "Froststride Sabatons",
            "slot": "feet",
            "armorType": "plate"
          },
          {
            "id": 278323,
            "name": "Great Bear's Mark",
            "slot": "neck"
          },
          {
            "id": 278317,
            "name": "Shroud of Vitality",
            "slot": "back",
            "armorType": "cloth"
          },
          {
            "id": 278222,
            "name": "Beastbreaker",
            "slot": "one-hand",
            "armorType": "mace"
          },
          {
            "id": 278223,
            "name": "Fang of the Forlorn",
            "slot": "main hand",
            "armorType": "dagger"
          },
          {
            "id": 278544,
            "name": "Wildfang Chainmail",
            "slot": "chest",
            "armorType": "mail"
          },
          {
            "id": 278321,
            "name": "Snowdrift Bindings",
            "slot": "wrist",
            "armorType": "mail"
          },
          {
            "id": 278322,
            "name": "Bearclaw Bracers",
            "slot": "wrist",
            "armorType": "plate"
          }
        ]
      },
      {
        "name": "Anara Chillwind",
        "items": [
          {
            "id": 278299,
            "name": "Robe of Veiled Stars",
            "slot": "chest",
            "armorType": "cloth"
          },
          {
            "id": 278306,
            "name": "Moonstep Slippers",
            "slot": "feet",
            "armorType": "cloth"
          },
          {
            "id": 278307,
            "name": "Starshaper Vestments",
            "slot": "chest",
            "armorType": "leather"
          },
          {
            "id": 278300,
            "name": "Astral Bindings",
            "slot": "wrist",
            "armorType": "leather"
          },
          {
            "id": 278308,
            "name": "Moonsplitter Cord",
            "slot": "waist",
            "armorType": "leather"
          },
          {
            "id": 278302,
            "name": "Crown of the Crescent Hunt",
            "slot": "head",
            "armorType": "mail"
          },
          {
            "id": 278524,
            "name": "Moon Guard Warhelm",
            "slot": "head",
            "armorType": "mail"
          },
          {
            "id": 278309,
            "name": "Starfall Leggings",
            "slot": "legs",
            "armorType": "mail"
          },
          {
            "id": 278301,
            "name": "Phasewalkers",
            "slot": "feet",
            "armorType": "mail"
          },
          {
            "id": 278500,
            "name": "Convergence Plate",
            "slot": "chest",
            "armorType": "plate"
          },
          {
            "id": 278310,
            "name": "Gauntlets of Lunar Resolve",
            "slot": "hands",
            "armorType": "plate"
          },
          {
            "id": 278303,
            "name": "Shattering Star Girdle",
            "slot": "waist",
            "armorType": "plate"
          },
          {
            "id": 278538,
            "name": "Oath of Elune",
            "slot": "neck"
          },
          {
            "id": 278311,
            "name": "Ring of Last Light",
            "slot": "finger"
          },
          {
            "id": 278304,
            "name": "Prism of Duality",
            "slot": "trinket"
          },
          {
            "id": 278221,
            "name": "Eventide Blade",
            "slot": "main hand",
            "armorType": "sword"
          },
          {
            "id": 278305,
            "name": "Wand of Pale Light",
            "slot": "ranged",
            "armorType": "wand"
          },
          {
            "id": 278540,
            "name": "Starlight Throwing Knives",
            "slot": "thrown",
            "armorType": "thrown"
          },
          {
            "id": 279487,
            "name": "Shoulders of the First Priestess",
            "slot": "shoulder",
            "armorType": "cloth"
          }
        ]
      },
      {
        "name": "Tracker Stillwind",
        "items": [
          {
            "id": 279040,
            "name": "Corrupted Boots of the Warden",
            "slot": "token",
            "isToken": true
          },
          {
            "id": 279041,
            "name": "Corrupted Boots of the Sentinel",
            "slot": "token",
            "isToken": true
          },
          {
            "id": 279042,
            "name": "Corrupted Boots of the Harbinger",
            "slot": "token",
            "isToken": true
          },
          {
            "id": 278389,
            "name": "Wildweave Pants",
            "slot": "legs",
            "armorType": "cloth"
          },
          {
            "id": 278502,
            "name": "Stillwind's Bindings",
            "slot": "wrist",
            "armorType": "leather"
          },
          {
            "id": 278390,
            "name": "Godhunter Grips",
            "slot": "hands",
            "armorType": "leather"
          },
          {
            "id": 278410,
            "name": "Spaulders of the King's Hunt",
            "slot": "shoulder",
            "armorType": "mail"
          },
          {
            "id": 278451,
            "name": "Crown of Vigilance",
            "slot": "head",
            "armorType": "plate"
          },
          {
            "id": 278393,
            "name": "Primeval Beast Girdle",
            "slot": "waist",
            "armorType": "plate"
          },
          {
            "id": 278412,
            "name": "Cloak of the Unerring",
            "slot": "back",
            "armorType": "cloth"
          },
          {
            "id": 278224,
            "name": "Yjn'raathma, Sword of the Still Wind",
            "slot": "one-hand",
            "armorType": "sword"
          },
          {
            "id": 16665,
            "name": "Tome of Tranquilizing Shot",
            "slot": "book"
          }
        ]
      },
      {
        "name": "Council of Thorns",
        "items": [
          {
            "id": 278455,
            "name": "Footwraps of Serenity",
            "slot": "feet",
            "armorType": "cloth"
          },
          {
            "id": 279488,
            "name": "Nightsaber Leggings",
            "slot": "legs",
            "armorType": "leather"
          },
          {
            "id": 278456,
            "name": "Rootbinder's Boots",
            "slot": "feet",
            "armorType": "leather"
          },
          {
            "id": 278443,
            "name": "Leggings of Ancient Council",
            "slot": "legs",
            "armorType": "mail"
          },
          {
            "id": 279490,
            "name": "Vanguard Greathelm",
            "slot": "head",
            "armorType": "plate"
          },
          {
            "id": 278506,
            "name": "Ring of Root and Star",
            "slot": "finger"
          },
          {
            "id": 278407,
            "name": "Gloves of Flourishing Grace",
            "slot": "hands",
            "armorType": "cloth"
          },
          {
            "id": 278457,
            "name": "Starsong Circlet",
            "slot": "head",
            "armorType": "leather"
          },
          {
            "id": 278408,
            "name": "Chaps of Faded Reverie",
            "slot": "legs",
            "armorType": "leather"
          },
          {
            "id": 278409,
            "name": "Ashleaf Treads",
            "slot": "feet",
            "armorType": "leather"
          },
          {
            "id": 278522,
            "name": "Footpads of the Sisterhood",
            "slot": "feet",
            "armorType": "leather"
          },
          {
            "id": 278458,
            "name": "Bracers of Natural Order",
            "slot": "wrist",
            "armorType": "mail"
          },
          {
            "id": 278392,
            "name": "Grovemender's Cinch",
            "slot": "waist",
            "armorType": "mail"
          },
          {
            "id": 278459,
            "name": "Direclaw Greaves",
            "slot": "feet",
            "armorType": "plate"
          },
          {
            "id": 278446,
            "name": "Cloak of the Verdant Conclave",
            "slot": "back",
            "armorType": "cloth"
          },
          {
            "id": 278447,
            "name": "Sacred Glade Talwar",
            "slot": "one-hand",
            "armorType": "sword"
          },
          {
            "id": 278454,
            "name": "Astralthorn Dagger",
            "slot": "main hand",
            "armorType": "dagger"
          },
          {
            "id": 278460,
            "name": "Idol of the Wild Court",
            "slot": "relic",
            "armorType": "idol"
          },
          {
            "id": 278411,
            "name": "Legplates of Predatory Instinct",
            "slot": "legs",
            "armorType": "plate"
          }
        ]
      },
      {
        "name": "The Wild King",
        "items": [
          {
            "id": 279024,
            "name": "Corrupted Chestguard of the Warden",
            "slot": "token",
            "isToken": true
          },
          {
            "id": 279025,
            "name": "Corrupted Chestguard of the Sentinel",
            "slot": "token",
            "isToken": true
          },
          {
            "id": 279026,
            "name": "Corrupted Chestguard of the Harbinger",
            "slot": "token",
            "isToken": true
          },
          {
            "id": 280208,
            "name": "Bracers of the Unmade King",
            "slot": "wrist",
            "armorType": "cloth"
          },
          {
            "id": 278488,
            "name": "Thaloruun, Crown of the Wild King",
            "slot": "head",
            "armorType": "leather"
          },
          {
            "id": 279482,
            "name": "Mantle of Malignant Ascension",
            "slot": "shoulder",
            "armorType": "leather"
          },
          {
            "id": 280209,
            "name": "Gloves of Stolen Divinity",
            "slot": "hands",
            "armorType": "leather"
          },
          {
            "id": 278481,
            "name": "Final Bloom Spaulders",
            "slot": "shoulder",
            "armorType": "mail"
          },
          {
            "id": 280210,
            "name": "Ritualforged Breastplate",
            "slot": "chest",
            "armorType": "mail"
          },
          {
            "id": 280211,
            "name": "Bracers of Borrowed Power",
            "slot": "wrist",
            "armorType": "plate"
          },
          {
            "id": 278486,
            "name": "Mortal King Legguards",
            "slot": "legs",
            "armorType": "plate"
          },
          {
            "id": 278495,
            "name": "King's Covenant",
            "slot": "neck"
          },
          {
            "id": 280205,
            "name": "Cloak of Wild Majesty",
            "slot": "back",
            "armorType": "cloth"
          },
          {
            "id": 280213,
            "name": "Darkened Apotheosis Signet",
            "slot": "finger"
          },
          {
            "id": 278487,
            "name": "Wild God's Favor",
            "slot": "trinket"
          },
          {
            "id": 291869,
            "name": "Wild God's Blessing",
            "slot": "trinket"
          },
          {
            "id": 280207,
            "name": "Amalgamation Splitter",
            "slot": "one-hand",
            "armorType": "axe"
          },
          {
            "id": 278427,
            "name": "Worldspine Maul",
            "slot": "two-hand",
            "armorType": "mace"
          },
          {
            "id": 278477,
            "name": "Sorlandris, Branch of a Thousand Shapes",
            "slot": "two-hand",
            "armorType": "staff"
          },
          {
            "id": 278478,
            "name": "Temerabor, Greatsword of Reckoning",
            "slot": "two-hand",
            "armorType": "sword"
          },
          {
            "id": 280212,
            "name": "Band of Fallen Ambition",
            "slot": "finger"
          }
        ]
      },
      {
        "name": "Nythus the Dreambound",
        "items": [
          {
            "id": 278441,
            "name": "Dreamless Sky Epaulets",
            "slot": "shoulder",
            "armorType": "cloth"
          },
          {
            "id": 278448,
            "name": "Lucid Slumber Leggings",
            "slot": "legs",
            "armorType": "cloth"
          },
          {
            "id": 278429,
            "name": "Dreambound Husk",
            "slot": "chest",
            "armorType": "leather"
          },
          {
            "id": 278464,
            "name": "Gloves of Bitter Service",
            "slot": "hands",
            "armorType": "leather"
          },
          {
            "id": 278473,
            "name": "Sky-Shorn Bracers",
            "slot": "wrist",
            "armorType": "mail"
          },
          {
            "id": 278444,
            "name": "Boots of Emerald Lightning",
            "slot": "feet",
            "armorType": "mail"
          },
          {
            "id": 278394,
            "name": "Drake Root Pauldrons",
            "slot": "shoulder",
            "armorType": "plate"
          },
          {
            "id": 278507,
            "name": "Dream Prison Shackles",
            "slot": "wrist",
            "armorType": "plate"
          },
          {
            "id": 278475,
            "name": "Gorget of Remorse",
            "slot": "neck"
          },
          {
            "id": 278395,
            "name": "Band of the Bound Wyrm",
            "slot": "finger"
          },
          {
            "id": 278476,
            "name": "Bark of the Scale",
            "slot": "trinket"
          },
          {
            "id": 278461,
            "name": "Secare'alas, Edge of Shattering Skies",
            "slot": "one-hand",
            "armorType": "dagger"
          },
          {
            "id": 278405,
            "name": "Despair's End",
            "slot": "held in off-hand"
          },
          {
            "id": 266151,
            "name": "Twisted Bough of the World Tree",
            "slot": "quest"
          },
          {
            "id": 266152,
            "name": "Bough of the World Tree",
            "slot": "two-hand",
            "armorType": "staff"
          },
          {
            "id": 278452,
            "name": "Warplate of Burden",
            "slot": "chest",
            "armorType": "plate"
          }
        ]
      },
      {
        "name": "Trash",
        "items": [
          {
            "id": 279514,
            "name": "Springtide Sash",
            "slot": "waist",
            "armorType": "leather"
          },
          {
            "id": 279515,
            "name": "Howling Peak Helm",
            "slot": "head",
            "armorType": "mail"
          },
          {
            "id": 279516,
            "name": "Overgrowth Leggings",
            "slot": "legs",
            "armorType": "mail"
          },
          {
            "id": 279517,
            "name": "Frost Giant Belt",
            "slot": "waist",
            "armorType": "plate"
          },
          {
            "id": 279518,
            "name": "Nordrassil's Ward",
            "slot": "finger"
          },
          {
            "id": 279513,
            "name": "Dream's Divide",
            "slot": "main hand",
            "armorType": "dagger"
          },
          {
            "id": 279519,
            "name": "Gift of Cenarius",
            "slot": "armor"
          }
        ]
      }
    ]
  },
  {
    "id": "barrow-deeps",
    "name": "Barrow Deeps",
    "size": 10,
    "wowheadZoneId": null,
    "bosses": [
      {
        "name": "Chillhowl",
        "items": [
          {
            "id": 278615,
            "name": "Crown of the Hollow Queen",
            "slot": "head",
            "armorType": "cloth"
          },
          {
            "id": 278607,
            "name": "Auroral Epaulets",
            "slot": "shoulder",
            "armorType": "leather"
          },
          {
            "id": 278616,
            "name": "Winterhide Cinch",
            "slot": "waist",
            "armorType": "leather"
          },
          {
            "id": 278611,
            "name": "Legguards of Bitter Cold",
            "slot": "legs",
            "armorType": "mail"
          },
          {
            "id": 278656,
            "name": "Snowrunners",
            "slot": "feet",
            "armorType": "mail"
          },
          {
            "id": 278657,
            "name": "Deepwell Armguards",
            "slot": "wrist",
            "armorType": "plate"
          },
          {
            "id": 279493,
            "name": "Chillhowl's Dominion",
            "slot": "hands",
            "armorType": "plate"
          },
          {
            "id": 18204,
            "name": "Eskhandar's Pelt",
            "slot": "back",
            "armorType": "cloth"
          },
          {
            "id": 278555,
            "name": "Deepscar Knucklebreaker",
            "slot": "one-hand",
            "armorType": "mace"
          },
          {
            "id": 278666,
            "name": "Crystalstring Hornbow",
            "slot": "ranged",
            "armorType": "bow"
          },
          {
            "id": 277172,
            "name": "Corrupted Chillhowl Shard",
            "slot": "quest"
          }
        ]
      },
      {
        "name": "Khalith the Dreadspinner",
        "items": [
          {
            "id": 278659,
            "name": "Webwoven Sash",
            "slot": "waist",
            "armorType": "cloth"
          },
          {
            "id": 278934,
            "name": "Dreadspun Legwraps",
            "slot": "legs",
            "armorType": "cloth"
          },
          {
            "id": 278936,
            "name": "Mask of the Dreadmother",
            "slot": "head",
            "armorType": "leather"
          },
          {
            "id": 278660,
            "name": "Twin Fang Mantle",
            "slot": "shoulder",
            "armorType": "leather"
          },
          {
            "id": 278935,
            "name": "Scarletfang Vest",
            "slot": "chest",
            "armorType": "leather"
          },
          {
            "id": 278942,
            "name": "Gravesilk Mantle",
            "slot": "shoulder",
            "armorType": "mail"
          },
          {
            "id": 278938,
            "name": "Venomclasp Gauntlets",
            "slot": "hands",
            "armorType": "plate"
          },
          {
            "id": 279496,
            "name": "Broodweaver's Sabatons",
            "slot": "feet",
            "armorType": "plate"
          },
          {
            "id": 278939,
            "name": "The Hanging Thread",
            "slot": "trinket"
          },
          {
            "id": 278664,
            "name": "Gallowsbough",
            "slot": "two-hand",
            "armorType": "staff"
          },
          {
            "id": 277174,
            "name": "Corrupted Dreadspinner Shard",
            "slot": "quest"
          }
        ]
      },
      {
        "name": "Elder Tangleclaw",
        "items": [
          {
            "id": 278947,
            "name": "Hands of the Ancestors",
            "slot": "hands",
            "armorType": "leather"
          },
          {
            "id": 278958,
            "name": "Greatbear Legguards",
            "slot": "legs",
            "armorType": "leather"
          },
          {
            "id": 278959,
            "name": "Skyhowl Spaulder",
            "slot": "shoulder",
            "armorType": "mail"
          },
          {
            "id": 279497,
            "name": "Warbelt of the Wildlord",
            "slot": "waist",
            "armorType": "mail"
          },
          {
            "id": 278960,
            "name": "Crown of the Blackmaw",
            "slot": "head",
            "armorType": "plate"
          },
          {
            "id": 278961,
            "name": "Earthshaker Sabatons",
            "slot": "feet",
            "armorType": "plate"
          },
          {
            "id": 278962,
            "name": "Omenfur Pelt",
            "slot": "back",
            "armorType": "cloth"
          },
          {
            "id": 278668,
            "name": "The Tangleclaw",
            "slot": "main hand",
            "armorType": "fist weapon"
          },
          {
            "id": 278669,
            "name": "Blackmaw Chopper",
            "slot": "two-hand",
            "armorType": "axe"
          },
          {
            "id": 278963,
            "name": "Totem of Elders",
            "slot": "relic",
            "armorType": "totem"
          },
          {
            "id": 277175,
            "name": "Corrupted Tangleclaw Shard",
            "slot": "quest"
          }
        ]
      },
      {
        "name": "Well of Sorrow",
        "items": [
          {
            "id": 278928,
            "name": "Manaflow Bracers",
            "slot": "wrist",
            "armorType": "cloth"
          },
          {
            "id": 279495,
            "name": "Leggings of Overwhelming Power",
            "slot": "legs",
            "armorType": "cloth"
          },
          {
            "id": 278929,
            "name": "Moonmist Mask",
            "slot": "head",
            "armorType": "leather"
          },
          {
            "id": 278930,
            "name": "Stillwater Striders",
            "slot": "feet",
            "armorType": "leather"
          },
          {
            "id": 278931,
            "name": "Breastplate of the Drowned Moon",
            "slot": "chest",
            "armorType": "mail"
          },
          {
            "id": 278932,
            "name": "Undertow Legplates",
            "slot": "legs",
            "armorType": "plate"
          },
          {
            "id": 278933,
            "name": "Riptide Pendant",
            "slot": "neck"
          },
          {
            "id": 278927,
            "name": "Purified Loop",
            "slot": "finger"
          },
          {
            "id": 278661,
            "name": "Hexcalibur",
            "slot": "two-hand",
            "armorType": "sword"
          },
          {
            "id": 278667,
            "name": "Sorrow's Reflection",
            "slot": "ranged",
            "armorType": "wand"
          },
          {
            "id": 277178,
            "name": "Corrupted Sorrowful Shard",
            "slot": "quest"
          }
        ]
      },
      {
        "name": "Amethrax",
        "items": [
          {
            "id": 278662,
            "name": "Garb of Endless Gleam",
            "slot": "chest",
            "armorType": "cloth"
          },
          {
            "id": 278663,
            "name": "Cabochon-Stitched Leggings",
            "slot": "legs",
            "armorType": "leather"
          },
          {
            "id": 278914,
            "name": "Crystalheart Skullcap",
            "slot": "head",
            "armorType": "mail"
          },
          {
            "id": 279494,
            "name": "Vambraces of Echoing Stone",
            "slot": "wrist",
            "armorType": "mail"
          },
          {
            "id": 278918,
            "name": "Gemcutter's Grips",
            "slot": "hands",
            "armorType": "mail"
          },
          {
            "id": 278919,
            "name": "Pulsewalker Boots",
            "slot": "feet",
            "armorType": "mail"
          },
          {
            "id": 278920,
            "name": "Talusguard Legplates",
            "slot": "legs",
            "armorType": "plate"
          },
          {
            "id": 278921,
            "name": "Ring of Violet Diamonds",
            "slot": "finger"
          },
          {
            "id": 278614,
            "name": "Strataspike",
            "slot": "two-hand",
            "armorType": "polearm"
          },
          {
            "id": 278658,
            "name": "Crystalline Rampart",
            "slot": "off hand",
            "armorType": "shield"
          },
          {
            "id": 277179,
            "name": "Corrupted Amethrax Shard",
            "slot": "quest"
          }
        ]
      },
      {
        "name": "Del'lynar Songwood",
        "items": [
          {
            "id": 278941,
            "name": "Songwood Grasps",
            "slot": "hands",
            "armorType": "leather"
          },
          {
            "id": 278937,
            "name": "Flickerstep Treads",
            "slot": "feet",
            "armorType": "mail"
          },
          {
            "id": 278975,
            "name": "Inverted Stopwatch",
            "slot": "trinket"
          },
          {
            "id": 278940,
            "name": "Circlet of Preserved Moments",
            "slot": "head",
            "armorType": "cloth"
          },
          {
            "id": 278971,
            "name": "Gloves of Distant Self",
            "slot": "hands",
            "armorType": "cloth"
          },
          {
            "id": 279499,
            "name": "Paradox Band",
            "slot": "finger"
          },
          {
            "id": 278945,
            "name": "The Uncertain Circle",
            "slot": "finger"
          },
          {
            "id": 278665,
            "name": "Riftbite",
            "slot": "one-hand",
            "armorType": "axe"
          },
          {
            "id": 278671,
            "name": "Parallax",
            "slot": "two-hand",
            "armorType": "staff"
          },
          {
            "id": 278943,
            "name": "Bracers of Elsewhere",
            "slot": "wrist",
            "armorType": "mail"
          }
        ]
      },
      {
        "name": "Ravus and Darlissa",
        "items": [
          {
            "id": 279034,
            "name": "Corrupted Gloves of the Warden",
            "slot": "token",
            "isToken": true
          },
          {
            "id": 279035,
            "name": "Corrupted Gloves of the Sentinel",
            "slot": "token",
            "isToken": true
          },
          {
            "id": 279036,
            "name": "Corrupted Gloves of the Harbinger",
            "slot": "token",
            "isToken": true
          },
          {
            "id": 278964,
            "name": "Darlissa's Embrace",
            "slot": "chest",
            "armorType": "cloth"
          },
          {
            "id": 278965,
            "name": "Lover's Guile",
            "slot": "waist",
            "armorType": "leather"
          },
          {
            "id": 278966,
            "name": "Footpads of Secret Trysts",
            "slot": "feet",
            "armorType": "leather"
          },
          {
            "id": 278967,
            "name": "Kilt of Eternal Devotion",
            "slot": "legs",
            "armorType": "mail"
          },
          {
            "id": 278968,
            "name": "Mantle of Desire",
            "slot": "shoulder",
            "armorType": "plate"
          },
          {
            "id": 278916,
            "name": "Waistguard of Hidden Splendor",
            "slot": "waist",
            "armorType": "plate"
          },
          {
            "id": 279498,
            "name": "Locket of Forbidden Love",
            "slot": "neck"
          },
          {
            "id": 278969,
            "name": "Idol of Primal Attraction",
            "slot": "relic",
            "armorType": "idol"
          },
          {
            "id": 278556,
            "name": "Sayaadstep Sandals",
            "slot": "feet"
          },
          {
            "id": 278670,
            "name": "Edge of Obsession",
            "slot": "one-hand",
            "armorType": "dagger"
          }
        ]
      },
      {
        "name": "Sonya Darkhallow",
        "items": [
          {
            "id": 279037,
            "name": "Corrupted Leggings of the Warden",
            "slot": "token",
            "isToken": true
          },
          {
            "id": 279038,
            "name": "Corrupted Leggings of the Sentinel",
            "slot": "token",
            "isToken": true
          },
          {
            "id": 279039,
            "name": "Corrupted Leggings of the Harbinger",
            "slot": "token",
            "isToken": true
          },
          {
            "id": 278977,
            "name": "Nightwarden Bindings",
            "slot": "wrist",
            "armorType": "leather"
          },
          {
            "id": 278981,
            "name": "Signet of Darkhallow",
            "slot": "finger"
          },
          {
            "id": 269027,
            "name": "Sonya's Darkened Glaive",
            "slot": "one-hand",
            "armorType": "sword"
          },
          {
            "id": 278976,
            "name": "Footpads of Final Judgment",
            "slot": "feet",
            "armorType": "cloth"
          },
          {
            "id": 279503,
            "name": "Talons of the Iron Raven",
            "slot": "hands",
            "armorType": "leather"
          },
          {
            "id": 278978,
            "name": "Bracers of Unending Watch",
            "slot": "wrist",
            "armorType": "mail"
          },
          {
            "id": 278979,
            "name": "Warden's Resolve",
            "slot": "chest",
            "armorType": "plate"
          },
          {
            "id": 278944,
            "name": "Waistguard of the Inexorable",
            "slot": "waist",
            "armorType": "plate"
          },
          {
            "id": 278980,
            "name": "Hunter's Trophy",
            "slot": "neck"
          },
          {
            "id": 276786,
            "name": "Quel'Shalla, the Perfect Darkness",
            "slot": "one-hand",
            "armorType": "sword"
          },
          {
            "id": 278957,
            "name": "Buriza-Do Kyanon",
            "slot": "ranged",
            "armorType": "crossbow"
          },
          {
            "id": 278987,
            "name": "Doomwarden Spaulders",
            "slot": "shoulder",
            "armorType": "leather"
          }
        ]
      },
      {
        "name": "Umbrinoth",
        "items": [
          {
            "id": 278946,
            "name": "Deepburn Mantle",
            "slot": "shoulder",
            "armorType": "cloth"
          },
          {
            "id": 278988,
            "name": "Legionmaster's Handgrips",
            "slot": "hands",
            "armorType": "mail"
          },
          {
            "id": 278913,
            "name": "Umbrinoth's Heart",
            "slot": "neck"
          },
          {
            "id": 278613,
            "name": "Pit Lord Pauldrons",
            "slot": "shoulder"
          },
          {
            "id": 278655,
            "name": "Felclaw Gauntlets",
            "slot": "hands"
          },
          {
            "id": 278924,
            "name": "Mooncrusher Handguards",
            "slot": "hands"
          },
          {
            "id": 278951,
            "name": "Darklash Girdle",
            "slot": "waist"
          },
          {
            "id": 278956,
            "name": "Doomseer Breastplate",
            "slot": "chest"
          },
          {
            "id": 278985,
            "name": "Felbrand",
            "slot": "weapon"
          },
          {
            "id": 278970,
            "name": "Legwraps of Gathering Flame",
            "slot": "legs",
            "armorType": "cloth"
          },
          {
            "id": 278925,
            "name": "Skullforged Pauldrons",
            "slot": "shoulder",
            "armorType": "mail"
          },
          {
            "id": 278678,
            "name": "Drazhuul, Harvester of Empires",
            "slot": "two-hand",
            "armorType": "polearm"
          },
          {
            "id": 278608,
            "name": "Demonhide Harness",
            "slot": "chest",
            "armorType": "leather"
          },
          {
            "id": 278917,
            "name": "Drape of the Black March",
            "slot": "back",
            "armorType": "cloth"
          },
          {
            "id": 278922,
            "name": "Legion Commander Mantle",
            "slot": "shoulder",
            "armorType": "cloth"
          },
          {
            "id": 278923,
            "name": "Grips of Tortured Worlds",
            "slot": "hands",
            "armorType": "cloth"
          },
          {
            "id": 278926,
            "name": "Fallen World Girdle",
            "slot": "waist",
            "armorType": "plate"
          },
          {
            "id": 278973,
            "name": "Warhide Vest",
            "slot": "chest",
            "armorType": "mail"
          },
          {
            "id": 278986,
            "name": "Defiance Waistcord",
            "slot": "waist",
            "armorType": "cloth"
          },
          {
            "id": 278990,
            "name": "Left Tusk of Umbrinoth",
            "slot": "trinket"
          },
          {
            "id": 280573,
            "name": "Right Tusk of Umbrinoth",
            "slot": "trinket"
          },
          {
            "id": 278989,
            "name": "Worldbreaker Belt",
            "slot": "waist",
            "armorType": "plate"
          },
          {
            "id": 278685,
            "name": "Armplates of Dominion",
            "slot": "wrist",
            "armorType": "plate"
          },
          {
            "id": 278915,
            "name": "Pauldrons of Shattered Summits",
            "slot": "shoulder",
            "armorType": "plate"
          },
          {
            "id": 278948,
            "name": "Destructive Bindings",
            "slot": "wrist",
            "armorType": "leather"
          },
          {
            "id": 278972,
            "name": "Hood of Fractured Halls",
            "slot": "head",
            "armorType": "leather"
          },
          {
            "id": 278974,
            "name": "Dreadbound Sabatons",
            "slot": "feet",
            "armorType": "plate"
          }
        ]
      },
      {
        "name": "Trash",
        "items": [
          {
            "id": 279511,
            "name": "Rootsilk Cuffs",
            "slot": "wrist",
            "armorType": "cloth"
          },
          {
            "id": 279512,
            "name": "Ring of Feral Hunger",
            "slot": "finger"
          },
          {
            "id": 278992,
            "name": "Barrow Bastion",
            "slot": "off hand",
            "armorType": "shield"
          },
          {
            "id": 18291,
            "name": "Schematic: Force Reactive Disk",
            "slot": "engineering",
            "armorType": "schematic"
          },
          {
            "id": 278991,
            "name": "Ancient Verdict",
            "slot": "two-hand",
            "armorType": "mace"
          },
          {
            "id": 275985,
            "name": "Unsullied Owl Statuette",
            "slot": "miscellaneous item"
          },
          {
            "id": 279307,
            "name": "Pattern: Wild Leather Armor Kit",
            "slot": "leatherworking pattern"
          }
        ]
      }
    ]
  },
  {
    "id": "onyxias-lair",
    "name": "Onyxia's Lair",
    "size": 40,
    "wowheadZoneId": 2159,
    "bosses": [
      {
        "name": "Onyxia",
        "items": [
          {
            "id": 279031,
            "name": "Corrupted Helm of the Warden",
            "slot": "token",
            "isToken": true
          },
          {
            "id": 279032,
            "name": "Corrupted Helm of the Sentinel",
            "slot": "token",
            "isToken": true
          },
          {
            "id": 279033,
            "name": "Corrupted Helm of the Harbinger",
            "slot": "token",
            "isToken": true
          },
          {
            "id": 279047,
            "name": "Black Court Bindings",
            "slot": "wrist",
            "armorType": "cloth"
          },
          {
            "id": 278548,
            "name": "Sash of the Broodmother",
            "slot": "waist",
            "armorType": "cloth"
          },
          {
            "id": 278552,
            "name": "Grips of Influence",
            "slot": "hands",
            "armorType": "leather"
          },
          {
            "id": 278553,
            "name": "Prestor's Stride",
            "slot": "legs",
            "armorType": "mail"
          },
          {
            "id": 278549,
            "name": "Bracers of Royal Authority",
            "slot": "wrist",
            "armorType": "plate"
          },
          {
            "id": 18205,
            "name": "Eskhandar's Collar",
            "slot": "neck"
          },
          {
            "id": 17078,
            "name": "Sapphiron Drape",
            "slot": "back",
            "armorType": "cloth"
          },
          {
            "id": 278550,
            "name": "Regent's Veil",
            "slot": "back",
            "armorType": "cloth"
          },
          {
            "id": 18813,
            "name": "Ring of Binding",
            "slot": "finger"
          },
          {
            "id": 17064,
            "name": "Shard of the Scale",
            "slot": "trinket"
          },
          {
            "id": 278551,
            "name": "Matron's Call",
            "slot": "main hand",
            "armorType": "mace"
          },
          {
            "id": 17068,
            "name": "Deathbringer",
            "slot": "one-hand",
            "armorType": "axe"
          },
          {
            "id": 17075,
            "name": "Vis'kag the Bloodletter",
            "slot": "one-hand",
            "armorType": "sword"
          },
          {
            "id": 228166,
            "name": "Key to the Kingdom",
            "slot": "two-hand",
            "armorType": "staff"
          },
          {
            "id": 228162,
            "name": "Deceit",
            "slot": "main hand",
            "armorType": "dagger"
          },
          {
            "id": 228165,
            "name": "Dragonslayer's Javelin",
            "slot": "thrown",
            "armorType": "thrown"
          },
          {
            "id": 17067,
            "name": "Ancient Cornerstone Grimoire",
            "slot": "held in off-hand"
          },
          {
            "id": 18403,
            "name": "Dragonslayer's Signet",
            "slot": "finger"
          },
          {
            "id": 18404,
            "name": "Onyxia Tooth Pendant",
            "slot": "neck"
          },
          {
            "id": 18406,
            "name": "Onyxia Blood Talisman",
            "slot": "neck"
          }
        ]
      }
    ]
  }
];

export interface FlatForeverLootItem extends ForeverLootItem {
  raidId: string;
  raidName: string;
  bossName: string;
}

export function getFlatLootForRaids(raidIds: string[]): FlatForeverLootItem[] {
  const allowed = new Set(raidIds);
  const list: FlatForeverLootItem[] = [];
  for (const raid of FOREVER_RAID_LOOT_CATALOG) {
    if (!allowed.has(raid.id)) continue;
    for (const boss of raid.bosses) {
      for (const item of boss.items) {
        list.push({
          ...item,
          raidId: raid.id,
          raidName: raid.name,
          bossName: boss.name,
        });
      }
    }
  }
  return list;
}

export const FOREVER_ITEM_BY_ID: Map<number, FlatForeverLootItem> = (() => {
  const map = new Map<number, FlatForeverLootItem>();
  for (const raid of FOREVER_RAID_LOOT_CATALOG) {
    for (const boss of raid.bosses) {
      for (const item of boss.items) {
        if (!map.has(item.id)) {
          map.set(item.id, {
            ...item,
            raidId: raid.id,
            raidName: raid.name,
            bossName: boss.name,
          });
        }
      }
    }
  }
  return map;
})();

export function normalizeSlotCategory(slot: string): string {
  const s = (slot || '').toLowerCase().trim();
  if (!s || s === 'other') return 'Other';
  if (s === 'token') return 'Token';
  if (s === 'head') return 'Head';
  if (s === 'neck') return 'Neck';
  if (s === 'shoulder') return 'Shoulder';
  if (s === 'back') return 'Back';
  if (s === 'chest') return 'Chest';
  if (s === 'wrist') return 'Wrist';
  if (s === 'hands') return 'Hands';
  if (s === 'waist') return 'Waist';
  if (s === 'legs') return 'Legs';
  if (s === 'feet') return 'Feet';
  if (s === 'finger') return 'Finger';
  if (s === 'trinket') return 'Trinket';
  if (s === 'relic') return 'Relic';
  if (s === 'quest' || s === 'book') return 'Quest / Misc';
  if (
    s.includes('hand') ||
    s.includes('ranged') ||
    s.includes('thrown') ||
    s.includes('weapon') ||
    s.includes('sword') ||
    s.includes('axe') ||
    s.includes('mace') ||
    s.includes('dagger') ||
    s.includes('staff') ||
    s.includes('polearm') ||
    s.includes('bow') ||
    s.includes('wand')
  ) {
    return 'Weapon / Off-Hand';
  }
  return s.charAt(0).toUpperCase() + s.slice(1);
}
