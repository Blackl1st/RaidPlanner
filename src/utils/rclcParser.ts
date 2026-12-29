import type { LcWishlistEntry, LootCategory } from '../types';

export interface ParsedRclcAward {
  characterName: string;
  itemName: string;
  itemId?: number | null;
  bossName?: string;
  instanceName?: string;
  category: LootCategory;
  rclcResponse?: string;
  awardNote?: string;
  awardedAt: string;
  slot?: string;
}

function cleanName(raw: string): string {
  // Strip "-RealmName" suffix used by RCLootCouncil exports (e.g. "Cornelius-Forever")
  return raw.trim().replace(/^["']|["']$/g, '').split('-')[0].trim();
}

function classifyCategory(response: string, isAwardReason = ''): LootCategory {
  const combined = `${response} ${isAwardReason}`.toLowerCase();
  if (
    combined.includes('offspec') ||
    combined.includes('off spec') ||
    combined.includes('os') ||
    combined.includes('greed') ||
    combined.includes('minor') && combined.includes('os') ||
    combined.includes('tmog') ||
    combined.includes('transmog') ||
    combined.includes('disenchant') ||
    combined.includes('bank')
  ) {
    return 'offspec';
  }
  return 'mainspec';
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function extractItemId(raw: string): number | null {
  const m = /item[:=](\d+)|^(\d{3,6})$/.exec(raw.trim());
  if (!m) return null;
  const n = Number(m[1] || m[2]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function parseDateSafe(dateStr?: string, timeStr?: string): string {
  if (!dateStr) return new Date().toISOString();
  const raw = `${dateStr.trim()} ${timeStr?.trim() ?? ''}`.trim();
  const parsed = Date.parse(raw);
  if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
  // Handle DD/MM/YY common in EU RCLC exports
  const dmy = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})(?:\s+(\d{1,2}:\d{2}(?::\d{2})?))?/.exec(raw);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    let year = Number(dmy[3]);
    if (year < 100) year += 2000;
    const t = dmy[4] ?? '00:00:00';
    const d = new Date(Date.UTC(year, month - 1, day));
    if (Number.isFinite(d.getTime())) {
      const iso = d.toISOString().slice(0, 10);
      const full = Date.parse(`${iso}T${t}Z`);
      return Number.isFinite(full) ? new Date(full).toISOString() : d.toISOString();
    }
  }
  return new Date().toISOString();
}

/**
 * Parses RCLootCouncil history exports in JSON, CSV, or TSV format.
 */
export function parseRclcInput(rawInput: string): ParsedRclcAward[] {
  const trimmed = rawInput.trim();
  if (!trimmed) return [];

  // 1. JSON array or object with entries
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const arr = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object'
          ? (Object.values(parsed).find((v) => Array.isArray(v)) as unknown[] | undefined) ?? []
          : [];
      const out: ParsedRclcAward[] = [];
      for (const row of arr) {
        if (!row || typeof row !== 'object') continue;
        const r = row as Record<string, unknown>;
        const player = cleanName(String(r.player ?? r.character ?? r.winner ?? r.name ?? ''));
        const item = String(r.itemName ?? r.item ?? r.lootWon ?? '').replace(/\[|\]/g, '').trim();
        if (!player || !item) continue;
        const response = String(r.response ?? r.reason ?? r.type ?? '').trim();
        const note = String(r.note ?? r.awardNote ?? r.votes ?? '').trim();
        const boss = String(r.boss ?? r.encounter ?? '').trim();
        const inst = String(r.instance ?? r.raid ?? '').trim();
        const itemId = extractItemId(String(r.itemID ?? r.itemId ?? r.itemString ?? ''));
        const dateVal = String(r.date ?? r.awardedAt ?? '');
        const timeVal = String(r.time ?? '');
        const slot = String(r.equipLoc ?? r.slot ?? 'Other').trim() || 'Other';
        out.push({
          characterName: player,
          itemName: item,
          itemId,
          bossName: boss,
          instanceName: inst,
          category: classifyCategory(response, String(r.isAwardReason ?? '')),
          rclcResponse: response || undefined,
          awardNote: note || undefined,
          awardedAt: parseDateSafe(dateVal, timeVal),
          slot,
        });
      }
      if (out.length > 0) return out;
    } catch {
      // fall through to CSV/TSV parser
    }
  }

  // 2. CSV / TSV export from RCLootCouncil History window
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const delimiter = lines[0].includes('\t') ? '\t' : lines[0].includes(';') ? ';' : ',';
  const headers = parseCsvLine(lines[0], delimiter).map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));

  const findCol = (...names: string[]) => headers.findIndex((h) => names.includes(h));
  const playerCol = findCol('player', 'character', 'winner', 'name');
  const itemCol = findCol('item', 'itemname', 'lootwon');
  const itemIdCol = findCol('itemid', 'itemstring');
  const bossCol = findCol('boss', 'encounter');
  const instCol = findCol('instance', 'raid', 'zone');
  const dateCol = findCol('date', 'awardedat', 'timestamp');
  const timeCol = findCol('time');
  const respCol = findCol('response', 'reason', 'type', 'awardreason');
  const noteCol = findCol('note', 'awardnote', 'comment');
  const slotCol = findCol('equiploc', 'slot', 'gear1');

  if (playerCol === -1 || itemCol === -1) {
    throw new Error(
      'Could not find "player" and "item" columns. Export CSV/TSV/JSON from RCLootCouncil → Loot History.',
    );
  }

  const results: ParsedRclcAward[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i], delimiter);
    const player = cleanName(cols[playerCol] ?? '');
    const item = (cols[itemCol] ?? '').replace(/^["'[]+|["'\]]+$/g, '').trim();
    if (!player || !item) continue;
    const response = respCol >= 0 ? (cols[respCol] ?? '').trim() : '';
    const note = noteCol >= 0 ? (cols[noteCol] ?? '').trim() : '';
    results.push({
      characterName: player,
      itemName: item,
      itemId: itemIdCol >= 0 ? extractItemId(cols[itemIdCol] ?? '') : null,
      bossName: bossCol >= 0 ? (cols[bossCol] ?? '').trim() : '',
      instanceName: instCol >= 0 ? (cols[instCol] ?? '').trim() : '',
      category: classifyCategory(response),
      rclcResponse: response || undefined,
      awardNote: note || undefined,
      awardedAt: parseDateSafe(
        dateCol >= 0 ? cols[dateCol] : undefined,
        timeCol >= 0 ? cols[timeCol] : undefined,
      ),
      slot: slotCol >= 0 && cols[slotCol]?.trim() ? cols[slotCol].trim() : 'Other',
    });
  }

  return results;
}

export function formatRclcWishlistNotes(wishlists: LcWishlistEntry[]): string {
  const byChar = new Map<string, LcWishlistEntry[]>();
  for (const w of wishlists) {
    const list = byChar.get(w.characterName) ?? [];
    list.push(w);
    byChar.set(w.characterName, list);
  }
  const lines: string[] = [];
  for (const [name, entries] of Array.from(byChar.entries()).sort((a, b) => a[0].localeCompare(b[0]))) {
    const sorted = [...entries].sort((a, b) => a.priorityRank - b.priorityRank);
    const itemsText = sorted
      .map((e) => `#${e.priorityRank} ${e.itemName}${e.note ? ` (${e.note})` : ''}`)
      .join(' | ');
    lines.push(`${name}: ${itemsText}`);
  }
  return lines.join('\n');
}
