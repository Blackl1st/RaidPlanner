'use strict';

const fs = require('fs');
const path = require('path');

let catalogCache = null;

function getCatalog() {
  if (catalogCache) return catalogCache;
  try {
    const catalogPath = path.join(__dirname, 'catalog.json');
    const raw = fs.readFileSync(catalogPath, 'utf8');
    catalogCache = JSON.parse(raw);
  } catch {
    catalogCache = {};
  }
  return catalogCache;
}

/**
 * Lightweight, deterministic recursive-descent Lua literal parser.
 * Supports tables (array & map entries), strings (quoted with escapes & long brackets),
 * numbers (int/float/scientific/hex), booleans, nil, and Lua comments.
 */
class LuaParser {
  constructor(src) {
    this.src = src;
    this.len = src.length;
    this.pos = 0;
  }

  skipWhitespaceAndComments() {
    const src = this.src;
    const len = this.len;
    while (this.pos < len) {
      const ch = src.charCodeAt(this.pos);
      // space, tab, \n, \v, \f, \r
      if (ch === 32 || ch === 9 || ch === 10 || ch === 11 || ch === 12 || ch === 13) {
        this.pos += 1;
        continue;
      }
      // '--' comment
      if (ch === 45 && this.pos + 1 < len && src.charCodeAt(this.pos + 1) === 45) {
        this.pos += 2;
        const eqCount = this.matchLongBracketOpen();
        if (eqCount >= 0) {
          this.skipLongBracketBody(eqCount);
        } else {
          while (this.pos < len && src.charCodeAt(this.pos) !== 10) {
            this.pos += 1;
          }
        }
        continue;
      }
      break;
    }
  }

  matchLongBracketOpen() {
    if (this.pos >= this.len || this.src.charCodeAt(this.pos) !== 91 /* [ */) {
      return -1;
    }
    let idx = this.pos + 1;
    let eqCount = 0;
    while (idx < this.len && this.src.charCodeAt(idx) === 61 /* = */) {
      eqCount += 1;
      idx += 1;
    }
    if (idx < this.len && this.src.charCodeAt(idx) === 91 /* [ */) {
      this.pos = idx + 1;
      return eqCount;
    }
    return -1;
  }

  skipLongBracketBody(eqCount) {
    const closeToken = ']' + '='.repeat(eqCount) + ']';
    const closeIdx = this.src.indexOf(closeToken, this.pos);
    if (closeIdx === -1) {
      this.pos = this.len;
      return '';
    }
    let start = this.pos;
    if (this.src.charCodeAt(start) === 13 && this.src.charCodeAt(start + 1) === 10) {
      start += 2;
    } else if (this.src.charCodeAt(start) === 10) {
      start += 1;
    }
    const content = this.src.slice(start, closeIdx);
    this.pos = closeIdx + closeToken.length;
    return content;
  }

  parseString(quoteChar) {
    this.pos += 1; // consume opening quote
    const src = this.src;
    const len = this.len;
    let out = '';
    while (this.pos < len) {
      const ch = src.charCodeAt(this.pos);
      if (ch === quoteChar) {
        this.pos += 1;
        return out;
      }
      if (ch === 92 /* \ */) {
        this.pos += 1;
        if (this.pos >= len) break;
        const esc = src.charCodeAt(this.pos);
        this.pos += 1;
        switch (esc) {
          case 110: out += '\n'; break; // \n
          case 114: out += '\r'; break; // \r
          case 116: out += '\t'; break; // \t
          case 98: out += '\b'; break;  // \b
          case 102: out += '\f'; break; // \f
          case 118: out += '\v'; break; // \v
          case 97: out += '\x07'; break;// \a
          case 92: out += '\\'; break;  // \\
          case 34: out += '"'; break;   // \"
          case 39: out += "'"; break;   // \'
          case 10: out += '\n'; break;  // \<newline>
          case 13:                      // \r\n line continuation
            if (this.pos < len && src.charCodeAt(this.pos) === 10) this.pos += 1;
            out += '\n';
            break;
          default:
            // Decimal escape \ddd
            if (esc >= 48 && esc <= 57) {
              let digits = String.fromCharCode(esc);
              for (let k = 0; k < 2 && this.pos < len; k++) {
                const d = src.charCodeAt(this.pos);
                if (d >= 48 && d <= 57) {
                  digits += String.fromCharCode(d);
                  this.pos += 1;
                } else {
                  break;
                }
              }
              out += String.fromCharCode(parseInt(digits, 10));
            } else {
              out += String.fromCharCode(esc);
            }
        }
      } else {
        out += src[this.pos];
        this.pos += 1;
      }
    }
    throw new Error(`Unterminated Lua string at offset ${this.pos}`);
  }

  parseNumber() {
    const start = this.pos;
    const src = this.src;
    const len = this.len;
    if (src.charCodeAt(this.pos) === 45 /* - */) this.pos += 1;

    // Hex number
    if (
      this.pos + 1 < len &&
      src.charCodeAt(this.pos) === 48 &&
      (src.charCodeAt(this.pos + 1) === 120 || src.charCodeAt(this.pos + 1) === 88)
    ) {
      this.pos += 2;
      while (this.pos < len && /[0-9a-fA-F]/.test(src[this.pos])) this.pos += 1;
      return Number(src.slice(start, this.pos));
    }

    while (this.pos < len) {
      const c = src.charCodeAt(this.pos);
      if (c >= 48 && c <= 57) this.pos += 1;
      else break;
    }
    if (this.pos < len && src.charCodeAt(this.pos) === 46 /* . */) {
      this.pos += 1;
      while (this.pos < len) {
        const c = src.charCodeAt(this.pos);
        if (c >= 48 && c <= 57) this.pos += 1;
        else break;
      }
    }
    if (
      this.pos < len &&
      (src.charCodeAt(this.pos) === 101 || src.charCodeAt(this.pos) === 69)
    ) {
      this.pos += 1;
      if (
        this.pos < len &&
        (src.charCodeAt(this.pos) === 43 || src.charCodeAt(this.pos) === 45)
      ) {
        this.pos += 1;
      }
      while (this.pos < len) {
        const c = src.charCodeAt(this.pos);
        if (c >= 48 && c <= 57) this.pos += 1;
        else break;
      }
    }
    const num = Number(src.slice(start, this.pos));
    return Number.isNaN(num) ? null : num;
  }

  parseIdentifier() {
    const start = this.pos;
    while (this.pos < this.len && /[A-Za-z0-9_]/.test(this.src[this.pos])) {
      this.pos += 1;
    }
    return this.src.slice(start, this.pos);
  }

  parseValue(collect = true) {
    this.skipWhitespaceAndComments();
    if (this.pos >= this.len) {
      throw new Error(`Unexpected end of Lua input at offset ${this.pos}`);
    }
    const ch = this.src.charCodeAt(this.pos);
    if (ch === 34 /* " */ || ch === 39 /* ' */) {
      return this.parseString(ch);
    }
    if (ch === 91 /* [ */) {
      const saved = this.pos;
      const eqCount = this.matchLongBracketOpen();
      if (eqCount >= 0) {
        return this.skipLongBracketBody(eqCount);
      }
      this.pos = saved;
    }
    if (ch === 123 /* { */) {
      return collect ? this.parseTable() : (this.skipTable(), null);
    }
    if ((ch >= 48 && ch <= 57) || ch === 45 /* - */ || ch === 46 /* . */) {
      return this.parseNumber();
    }
    const ident = this.parseIdentifier();
    if (ident === 'true') return true;
    if (ident === 'false') return false;
    if (ident === 'nil') return null;
    throw new Error(`Unexpected token "${ident || this.src[this.pos]}" at offset ${this.pos}`);
  }

  skipTable() {
    // Assumes current char is '{'
    this.pos += 1;
    let depth = 1;
    const src = this.src;
    const len = this.len;
    while (this.pos < len && depth > 0) {
      const ch = src.charCodeAt(this.pos);
      if (ch === 34 || ch === 39) {
        this.parseString(ch);
        continue;
      }
      if (ch === 45 && this.pos + 1 < len && src.charCodeAt(this.pos + 1) === 45) {
        this.skipWhitespaceAndComments();
        continue;
      }
      if (ch === 91) {
        const eqCount = this.matchLongBracketOpen();
        if (eqCount >= 0) {
          this.skipLongBracketBody(eqCount);
          continue;
        }
      }
      if (ch === 123 /* { */) depth += 1;
      else if (ch === 125 /* } */) depth -= 1;
      this.pos += 1;
    }
  }

  parseTable(skipKeys = null) {
    this.skipWhitespaceAndComments();
    if (this.src.charCodeAt(this.pos) !== 123 /* { */) {
      throw new Error(`Expected '{' at offset ${this.pos}`);
    }
    this.pos += 1;
    const result = {};
    let arrayIdx = 1;

    while (this.pos < this.len) {
      this.skipWhitespaceAndComments();
      if (this.pos >= this.len) break;
      const ch = this.src.charCodeAt(this.pos);
      if (ch === 125 /* } */) {
        this.pos += 1;
        return result;
      }
      if (ch === 44 /* , */ || ch === 59 /* ; */) {
        this.pos += 1;
        continue;
      }

      if (ch === 91 /* [ */) {
        const saved = this.pos;
        const eqCount = this.matchLongBracketOpen();
        if (eqCount >= 0) {
          // Long bracket string as positional value
          const strVal = this.skipLongBracketBody(eqCount);
          result[arrayIdx++] = strVal;
          continue;
        }
        this.pos = saved + 1;
        const key = this.parseValue(true);
        this.skipWhitespaceAndComments();
        if (this.src.charCodeAt(this.pos) !== 93 /* ] */) {
          throw new Error(`Expected ']' at offset ${this.pos}`);
        }
        this.pos += 1;
        this.skipWhitespaceAndComments();
        if (this.src.charCodeAt(this.pos) !== 61 /* = */) {
          throw new Error(`Expected '=' at offset ${this.pos}`);
        }
        this.pos += 1;
        const shouldSkip = skipKeys && skipKeys.has(String(key));
        const val = this.parseValue(!shouldSkip);
        if (!shouldSkip) {
          result[String(key)] = val;
        }
      } else {
        // Check if bare identifier assignment: foo = val
        const saved = this.pos;
        if ((ch >= 65 && ch <= 90) || (ch >= 97 && ch <= 122) || ch === 95) {
          const ident = this.parseIdentifier();
          this.skipWhitespaceAndComments();
          if (this.pos < this.len && this.src.charCodeAt(this.pos) === 61 /* = */) {
            this.pos += 1;
            const shouldSkip = skipKeys && skipKeys.has(ident);
            const val = this.parseValue(!shouldSkip);
            if (!shouldSkip) {
              result[ident] = val;
            }
            continue;
          }
          // Not an assignment; backtrack and parse as value (true/false/nil)
          this.pos = saved;
        }
        const val = this.parseValue(true);
        result[arrayIdx++] = val;
      }
    }
    throw new Error('Unterminated Lua table');
  }
}

/**
 * Finds the opening `{` of `["AwardHistory"] = {` strictly at depth 1 inside
 * `GargulDB = { ... }`, properly ignoring strings, comments, and nested tables.
 */
function findAwardHistoryTableOffset(luaText) {
  const dbMatch = /\bGargulDB\s*=\s*\{/.exec(luaText);
  if (!dbMatch) return -1;

  const dbStart = dbMatch.index + dbMatch[0].length - 1;
  const len = luaText.length;
  let pos = dbStart + 1;
  let depth = 1;

  const parser = new LuaParser(luaText);

  while (pos < len && depth > 0) {
    parser.pos = pos;
    parser.skipWhitespaceAndComments();
    pos = parser.pos;
    if (pos >= len) break;

    const ch = luaText.charCodeAt(pos);
    if (ch === 34 || ch === 39) {
      parser.parseString(ch);
      pos = parser.pos;
      continue;
    }
    if (ch === 91 /* [ */) {
      const eqCount = parser.matchLongBracketOpen();
      if (eqCount >= 0) {
        parser.skipLongBracketBody(eqCount);
        pos = parser.pos;
        continue;
      }
      if (depth === 1) {
        // Attempt to match ["AwardHistory"] = {
        parser.pos = pos + 1;
        parser.skipWhitespaceAndComments();
        const kch = luaText.charCodeAt(parser.pos);
        if (kch === 34 || kch === 39) {
          const key = parser.parseString(kch);
          parser.skipWhitespaceAndComments();
          if (luaText.charCodeAt(parser.pos) === 93 /* ] */) {
            parser.pos += 1;
            parser.skipWhitespaceAndComments();
            if (luaText.charCodeAt(parser.pos) === 61 /* = */) {
              parser.pos += 1;
              parser.skipWhitespaceAndComments();
              if (
                key === 'AwardHistory' &&
                luaText.charCodeAt(parser.pos) === 123 /* { */
              ) {
                return parser.pos;
              }
            }
          }
        }
      }
      pos += 1;
      continue;
    }
    if (ch === 123 /* { */) {
      depth += 1;
    } else if (ch === 125 /* } */) {
      depth -= 1;
    } else if (
      depth === 1 &&
      ((ch >= 65 && ch <= 90) || (ch >= 97 && ch <= 122) || ch === 95)
    ) {
      const ident = parser.parseIdentifier();
      parser.skipWhitespaceAndComments();
      if (
        ident === 'AwardHistory' &&
        luaText.charCodeAt(parser.pos) === 61 /* = */
      ) {
        parser.pos += 1;
        parser.skipWhitespaceAndComments();
        if (luaText.charCodeAt(parser.pos) === 123 /* { */) {
          return parser.pos;
        }
      }
      pos = parser.pos;
      continue;
    }
    pos += 1;
  }

  return -1;
}

function extractItemNameFromLink(itemLink) {
  if (typeof itemLink !== 'string') return '';
  const m = /\[([^\]]+)\]/.exec(itemLink);
  return m ? m[1].trim() : '';
}

const SKIP_ENTRY_SUBTABLES = new Set(['Rolls']);

/**
 * Parses `GargulDB["AwardHistory"]` from raw `Gargul.lua` text and returns
 * normalized award records ready for RaidPlanner's `gargul-sync` Edge Function.
 *
 * @param {string} luaText
 * @returns {Array<object>}
 */
function parseGargulAwardHistory(luaText) {
  if (typeof luaText !== 'string' || !luaText.trim()) {
    return [];
  }

  const tableOffset = findAwardHistoryTableOffset(luaText);
  if (tableOffset === -1) {
    return [];
  }

  const parser = new LuaParser(luaText);
  parser.pos = tableOffset;
  parser.pos += 1; // consume opening '{'

  const catalog = getCatalog();
  const awards = [];

  while (parser.pos < parser.len) {
    parser.skipWhitespaceAndComments();
    if (parser.pos >= parser.len) break;
    const ch = parser.src.charCodeAt(parser.pos);
    if (ch === 125 /* } */) {
      break;
    }
    if (ch === 44 /* , */ || ch === 59 /* ; */) {
      parser.pos += 1;
      continue;
    }

    let entryKey = null;
    if (ch === 91 /* [ */) {
      parser.pos += 1;
      entryKey = String(parser.parseValue(true));
      parser.skipWhitespaceAndComments();
      if (parser.src.charCodeAt(parser.pos) !== 93 /* ] */) {
        throw new Error(`Expected ']' in AwardHistory at offset ${parser.pos}`);
      }
      parser.pos += 1;
      parser.skipWhitespaceAndComments();
      if (parser.src.charCodeAt(parser.pos) !== 61 /* = */) {
        throw new Error(`Expected '=' in AwardHistory at offset ${parser.pos}`);
      }
      parser.pos += 1;
    } else if ((ch >= 65 && ch <= 90) || (ch >= 97 && ch <= 122) || ch === 95) {
      entryKey = parser.parseIdentifier();
      parser.skipWhitespaceAndComments();
      if (parser.src.charCodeAt(parser.pos) !== 61 /* = */) {
        throw new Error(`Expected '=' in AwardHistory at offset ${parser.pos}`);
      }
      parser.pos += 1;
    }

    parser.skipWhitespaceAndComments();
    if (parser.src.charCodeAt(parser.pos) !== 123 /* { */) {
      parser.parseValue(false);
      continue;
    }

    const entry = parser.parseTable(SKIP_ENTRY_SUBTABLES);
    if (!entry || entry.received === false) continue;

    const awardedTo = typeof entry.awardedTo === 'string' ? entry.awardedTo.trim() : '';
    // Skip non-player Gargul special buckets (e.g. ||de|| disenchant, ||bank||, ||gbank||)
    if (!awardedTo || /^\|+.*\|+$/.test(awardedTo)) continue;
    const itemIdNum = Number(entry.itemID);
    if (!Number.isFinite(itemIdNum) || itemIdNum <= 0) continue;

    const itemId = Math.round(itemIdNum);
    const catalogMeta = catalog[String(itemId)] || null;
    const itemName =
      extractItemNameFromLink(entry.itemLink) ||
      (catalogMeta && catalogMeta.name) ||
      `Item #${itemId}`;

    const timestampNum = Number(entry.timestamp);
    const hasValidTimestamp = Number.isFinite(timestampNum) && timestampNum > 0;
    const timestamp = hasValidTimestamp ? Math.floor(timestampNum) : Math.floor(Date.now() / 1000);
    const awardedAt = new Date(timestamp * 1000).toISOString();

    const checksum =
      (typeof entry.checksum === 'string' && entry.checksum.trim()) ||
      entryKey ||
      `${awardedTo.toLowerCase().replace(/\s+/g, '-')}:${itemId}:${timestamp}`;

    awards.push({
      checksum,
      character_name: awardedTo,
      winner_class_id:
        typeof entry.winnerClass === 'number' && Number.isFinite(entry.winnerClass)
          ? entry.winnerClass
          : null,
      item_id: itemId,
      item_name: itemName,
      slot: (catalogMeta && catalogMeta.slot) || 'Other',
      raid_id: (catalogMeta && catalogMeta.raidId) || '',
      instance_name: (catalogMeta && catalogMeta.raidName) || '',
      boss_name: (catalogMeta && catalogMeta.bossName) || '',
      is_sr: entry.SR === true,
      is_os: entry.OS === true,
      timestamp,
      awarded_at: awardedAt,
    });
  }

  awards.sort((a, b) => b.timestamp - a.timestamp);
  return awards;
}

/**
 * Reads a `Gargul.lua` file from disk and parses its `AwardHistory`.
 *
 * @param {string} filePath
 * @returns {Array<object>}
 */
function parseGargulFile(filePath) {
  const text = fs.readFileSync(filePath, 'utf8');
  return parseGargulAwardHistory(text);
}

module.exports = {
  LuaParser,
  parseGargulAwardHistory,
  parseGargulFile,
  extractItemNameFromLink,
};
