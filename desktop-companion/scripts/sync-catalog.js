'use strict';

const fs = require('fs');
const path = require('path');

const SOURCE_FILE = path.resolve(__dirname, '../../src/data/foreverLootCatalog.ts');
const OUTPUT_FILE = path.resolve(__dirname, '../src/catalog.json');

function normalizeSlotCategory(slot) {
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

function extractCatalogArray(tsSource) {
  const marker = 'export const FOREVER_RAID_LOOT_CATALOG';
  const markerIdx = tsSource.indexOf(marker);
  if (markerIdx === -1) {
    throw new Error(`Could not find "${marker}" in ${SOURCE_FILE}`);
  }
  const eqIdx = tsSource.indexOf('=', markerIdx);
  const startIdx = tsSource.indexOf('[', eqIdx);
  if (eqIdx === -1 || startIdx === -1) {
    throw new Error('Could not locate start of FOREVER_RAID_LOOT_CATALOG array.');
  }

  let depth = 0;
  let inString = false;
  let escaped = false;
  let endIdx = -1;

  for (let i = startIdx; i < tsSource.length; i++) {
    const ch = tsSource[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '[') {
      depth += 1;
    } else if (ch === ']') {
      depth -= 1;
      if (depth === 0) {
        endIdx = i;
        break;
      }
    }
  }

  if (endIdx === -1) {
    throw new Error('Could not locate end of FOREVER_RAID_LOOT_CATALOG array.');
  }

  return JSON.parse(tsSource.slice(startIdx, endIdx + 1));
}

function main() {
  const tsSource = fs.readFileSync(SOURCE_FILE, 'utf8');
  const raids = extractCatalogArray(tsSource);

  const byItemId = {};
  let totalEntries = 0;
  for (const raid of raids) {
    for (const boss of raid.bosses || []) {
      for (const item of boss.items || []) {
        const key = String(item.id);
        if (!byItemId[key]) {
          byItemId[key] = {
            name: item.name,
            raidId: raid.id,
            raidName: raid.name,
            bossName: boss.name,
            slot: normalizeSlotCategory(item.slot),
          };
          totalEntries += 1;
        }
      }
    }
  }

  fs.mkdirSync(path.dirname(OUTPUT_FILE), { recursive: true });
  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(byItemId, null, 2) + '\n', 'utf8');
  console.log(`Wrote ${totalEntries} items from ${raids.length} raids to ${OUTPUT_FILE}`);
}

main();
