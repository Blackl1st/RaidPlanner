'use strict';

const fs = require('fs');
const { LuaParser } = require('./gargulParser');

function parseAttendanceFromText(luaText) {
  if (typeof luaText !== 'string' || luaText.trim().length === 0) return [];
  const marker = /RaidPlannerSyncDB\s*=\s*\{/.exec(luaText);
  if (!marker) return [];

  const openBraceIdx = luaText.indexOf('{', marker.index);
  if (openBraceIdx === -1) return [];

  const parser = new LuaParser(luaText.slice(openBraceIdx));
  const db = parser.parseTable();
  const list = db && db.attendance;
  if (!list || typeof list !== 'object') return [];

  const rawEntries = Array.isArray(list) ? list : Object.values(list);
  const out = [];

  for (const entry of rawEntries) {
    if (!entry || typeof entry !== 'object') continue;
    const rawMembers = entry.members;
    const membersArr = Array.isArray(rawMembers)
      ? rawMembers
      : rawMembers && typeof rawMembers === 'object'
        ? Object.values(rawMembers)
        : [];
    const members = membersArr
      .map((m) => ({
        name: typeof m?.name === 'string' ? m.name.trim() : '',
        class: typeof m?.class === 'string' ? m.class.trim().toLowerCase() : '',
      }))
      .filter((m) => m.name.length > 0);

    if (members.length === 0) continue;

    const ts = Number(entry.timestamp);
    out.push({
      dedupe_key: typeof entry.dedupeKey === 'string' ? entry.dedupeKey.trim() : undefined,
      timestamp: Number.isFinite(ts) && ts > 0 ? Math.floor(ts) : undefined,
      recorded_at:
        Number.isFinite(ts) && ts > 0 ? new Date(ts * 1000).toISOString() : undefined,
      instance_name: typeof entry.instanceName === 'string' ? entry.instanceName.trim() : '',
      encounter_name: typeof entry.encounterName === 'string' ? entry.encounterName.trim() : '',
      member_count: members.length,
      members,
    });
  }

  return out;
}

function parseAttendanceFile(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return [];
  const text = fs.readFileSync(filePath, 'utf8');
  return parseAttendanceFromText(text);
}

module.exports = {
  parseAttendanceFromText,
  parseAttendanceFile,
};
