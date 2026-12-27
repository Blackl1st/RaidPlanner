'use strict';

const assert = require('assert');
const fs = require('fs');
const zlib = require('zlib');

const { parseGargulAwardHistory, parseGargulFile } = require('./src/gargulParser');
const { encodeGargulPayload } = require('./src/gargulExporter');

const REAL_GARGUL_PATH =
  'C:\\Program Files (x86)\\World of Warcraft\\_forever_\\WTF\\Account\\54789785#3\\SavedVariables\\Gargul.lua';

function runSyntheticTests() {
  const sampleLua = [
    'GargulDB = {',
    '  ["Noise"] = "fake [\\"AwardHistory\\"] = { nope }",',
    '  ["AwardHistory"] = {',
    '    ["111"] = {',
    '      ["checksum"] = "111",',
    '      ["OS"] = false,',
    '      ["SR"] = true,',
    '      ["winnerClass"] = 1,',
    '      ["received"] = true,',
    '      ["awardedTo"] = "Tank \\"One\\"",',
    '      ["timestamp"] = 1798085135,',
    '      ["itemID"] = 278207,',
    '      ["itemLink"] = "|cnIQ4:|Hitem:278207::::::::60:1486:::::::::|h[Ironoak Breastplate]|h|r",',
    '      ["note"] = "contains { braces } and [brackets]",',
    '      ["Rolls"] = {',
    '        { ["player"] = "Someone", ["amount"] = 99, ["note"] = "nested {}" },',
    '      },',
    '    },',
    '    ["222"] = {',
    '      ["checksum"] = "222",',
    '      ["received"] = false,',
    '      ["awardedTo"] = "Skipped Guy",',
    '      ["itemID"] = 278210,',
    '      ["timestamp"] = 1798085140,',
    '      ["itemLink"] = "|cnIQ4:|Hitem:278210::::::::60:1486:::::::::|h[Moonwake Bands]|h|r",',
    '    },',
    '  },',
    '}',
  ].join('\r\n');

  const parsed = parseGargulAwardHistory(sampleLua);
  assert.strictEqual(parsed.length, 1, 'Should parse 1 received entry and skip received=false');
  assert.strictEqual(parsed[0].checksum, '111');
  assert.strictEqual(parsed[0].character_name, 'Tank "One"');
  assert.strictEqual(parsed[0].item_id, 278207);
  assert.strictEqual(parsed[0].item_name, 'Ironoak Breastplate');
  assert.strictEqual(parsed[0].is_sr, true);
  assert.strictEqual(parsed[0].is_os, false);
  assert.strictEqual(parsed[0].raid_id, 'hyjal-summit');
  assert.strictEqual(parsed[0].slot, 'Chest');

  // Verify zlib level-9 base64 exporter round-trip
  const testPayload = { metadata: { id: 'TEST1234' }, softreserves: [], hardreserves: [], bonusrolls: [] };
  const encoded = encodeGargulPayload(testPayload);
  const decoded = JSON.parse(zlib.inflateSync(Buffer.from(encoded, 'base64')).toString('utf8'));
  assert.deepStrictEqual(decoded, testPayload, 'Exporter round-trip should match original payload');

  console.log('Synthetic parser & exporter round-trip tests passed.');
}

function runRealFileTest() {
  if (!fs.existsSync(REAL_GARGUL_PATH)) {
    console.log(`Real Gargul.lua not found at ${REAL_GARGUL_PATH} — skipping real file check.`);
    return;
  }

  const awards = parseGargulFile(REAL_GARGUL_PATH);
  const catalogMatched = awards.filter((a) => a.raid_id !== '').length;

  console.log(`Real Gargul.lua: parsed ${awards.length} received award(s) (${catalogMatched} matched catalog).`);
  console.log('Sample entries (up to 5):');
  console.log(JSON.stringify(awards.slice(0, 5), null, 2));
}

runSyntheticTests();
runRealFileTest();
