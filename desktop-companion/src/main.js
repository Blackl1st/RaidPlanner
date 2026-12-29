'use strict';

const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  ipcMain,
  dialog,
  clipboard,
  Notification,
  nativeImage,
} = require('electron');
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const zlib = require('zlib');

const { parseGargulFile } = require('./gargulParser');
const { parseAttendanceFile } = require('./attendanceParser');
const { encodeGargulPayload } = require('./gargulExporter');
const { checkAddonStatus, installOrUpdateAddon } = require('./updater');

const DEFAULT_CONFIG = {
  supabaseUrl: 'https://hskoqnufzjysevkwvkpd.supabase.co',
  guildId: 'smilers',
  syncToken: '',
  gargulPath: '',
  addonPath: '',
  autoUpload: true,
  pullOnLaunch: false,
  filterByWeekRaids: true,
  selectedWeekId: '',
};

const RAID_LABELS = {
  'hyjal-summit': 'Hyjal Summit',
  'barrow-deeps': 'Barrow Deeps',
  'onyxias-lair': "Onyxia's Lair",
};

const MAX_LOG_ENTRIES = 120;
const WATCH_DEBOUNCE_MS = 2000;

let mainWindow = null;
let tray = null;
let fileWatcher = null;
let watchDebounceTimer = null;
let watchedPath = '';
let activityLog = [];
let config = { ...DEFAULT_CONFIG };
let isQuitting = false;
let isUploading = false;
let autoUpdater = null;
let lastAppUpdateState = {
  status: 'idle',
  currentVersion: app.getVersion(),
  availableVersion: null,
  percent: 0,
  message: '',
};

function sendUpdateStatus(partial) {
  lastAppUpdateState = { ...lastAppUpdateState, ...partial };
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('update-status', lastAppUpdateState);
  }
}

function resolveAddonDir() {
  return (
    (config.addonPath || '').trim() ||
    detectAddonPathFromGargul(config.gargulPath) ||
    'C:\\Program Files (x86)\\World of Warcraft\\_forever_\\Interface\\AddOns\\RaidPlannerSync'
  );
}

function initAutoUpdater() {
  if (!app.isPackaged) {
    sendUpdateStatus({
      status: 'dev',
      currentVersion: app.getVersion(),
      message: 'Dev build (auto-update runs in installed app).',
    });
    return;
  }
  try {
    ({ autoUpdater } = require('electron-updater'));
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;

    autoUpdater.on('checking-for-update', () => {
      sendUpdateStatus({ status: 'checking', message: 'Checking for app updates...' });
    });
    autoUpdater.on('update-available', (info) => {
      const ver = info && info.version ? info.version : 'new version';
      pushLog('info', `App update v${ver} available — downloading in background...`);
      sendUpdateStatus({
        status: 'downloading',
        availableVersion: ver,
        percent: 0,
        message: `Downloading v${ver}...`,
      });
    });
    autoUpdater.on('download-progress', (prog) => {
      const pct = Math.round(prog && prog.percent ? prog.percent : 0);
      sendUpdateStatus({
        status: 'downloading',
        percent: pct,
        message: `Downloading v${lastAppUpdateState.availableVersion || ''} (${pct}%)...`,
      });
    });
    autoUpdater.on('update-not-available', () => {
      sendUpdateStatus({
        status: 'up-to-date',
        availableVersion: null,
        message: `App is up to date (v${app.getVersion()}).`,
      });
    });
    autoUpdater.on('update-downloaded', (info) => {
      const ver = info && info.version ? info.version : 'latest';
      pushLog('success', `App update v${ver} ready! Click Restart & Update to install.`);
      sendUpdateStatus({
        status: 'downloaded',
        availableVersion: ver,
        percent: 100,
        message: `v${ver} ready to install.`,
      });
      showNotification(
        'RaidPlanner Update Ready',
        `Version ${ver} downloaded. Restart the app to finish updating.`,
      );
    });
    autoUpdater.on('error', (err) => {
      const msg = err && err.message ? err.message : String(err);
      pushLog('warn', `App update check failed: ${msg}`);
      sendUpdateStatus({ status: 'error', message: msg });
    });

    autoUpdater.checkForUpdates().catch(() => {});
  } catch (err) {
    pushLog('warn', `Auto-updater unavailable: ${err.message}`);
  }
}

// ---------------------------------------------------------------------------
// Tiny pure-Node PNG generator for crisp inline tray/window icon (no binary assets)
// ---------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function createAppIcon(size = 32) {
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  const half = (size - 1) / 2;
  const corner = size * 0.24;

  for (let y = 0; y < size; y++) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter byte: None
    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;
      const dx = Math.max(Math.abs(x - half) - (half - corner), 0);
      const dy = Math.max(Math.abs(y - half) - (half - corner), 0);
      const dist = Math.hypot(dx, dy);

      if (dist > corner + 0.5) {
        // Transparent outside rounded square
        raw[idx] = 0;
        raw[idx + 1] = 0;
        raw[idx + 2] = 0;
        raw[idx + 3] = 0;
        continue;
      }

      // Normalized coords inside icon [-1, 1]
      const nx = (x - half) / half;
      const ny = (y - half) / half;

      // Draw crisp white diamond/sync emblem in center on Discord blurple #5865f2
      const diamond = Math.abs(nx) + Math.abs(ny);
      const inRing = diamond >= 0.34 && diamond <= 0.62;
      const inGreenDot = Math.hypot(nx - 0.58, ny + 0.58) <= 0.24;

      if (inGreenDot) {
        // Online sync green dot (#23a559)
        raw[idx] = 0x23;
        raw[idx + 1] = 0xa5;
        raw[idx + 2] = 0x59;
        raw[idx + 3] = 0xff;
      } else if (inRing) {
        // White emblem
        raw[idx] = 0xff;
        raw[idx + 1] = 0xff;
        raw[idx + 2] = 0xff;
        raw[idx + 3] = 0xff;
      } else {
        // Subtle gradient blurple (#5865f2 -> #4752c4)
        const shade = Math.max(0, Math.min(1, (nx + ny + 2) / 4));
        raw[idx] = Math.round(0x58 - shade * 0x11);
        raw[idx + 1] = Math.round(0x65 - shade * 0x13);
        raw[idx + 2] = Math.round(0xf2 - shade * 0x2e);
        const alpha = dist > corner - 0.5 ? Math.round((corner + 0.5 - dist) * 255) : 255;
        raw[idx + 3] = Math.max(0, Math.min(255, alpha));
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const png = Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);

  return nativeImage.createFromBuffer(png);
}

// ---------------------------------------------------------------------------
// Config & Logging
// ---------------------------------------------------------------------------

function getConfigPath() {
  return path.join(app.getPath('userData'), 'config.json');
}

function loadConfig() {
  try {
    const raw = fs.readFileSync(getConfigPath(), 'utf8');
    const parsed = JSON.parse(raw);
    config = { ...DEFAULT_CONFIG, ...parsed };
  } catch {
    config = { ...DEFAULT_CONFIG };
  }

  if (!config.gargulPath) {
    const detected = detectGargulPaths();
    if (detected.length > 0) {
      config.gargulPath = detected[0];
    }
  }
  return config;
}

function saveConfigToDisk(partial) {
  config = { ...config, ...partial };
  const cfgPath = getConfigPath();
  fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
  fs.writeFileSync(cfgPath, JSON.stringify(config, null, 2) + '\n', 'utf8');
  return config;
}

function pushLog(level, message) {
  const entry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    time: new Date().toLocaleTimeString([], { hour12: false }),
    level, // 'info' | 'success' | 'warn' | 'error'
    message: String(message),
  };
  activityLog.unshift(entry);
  if (activityLog.length > MAX_LOG_ENTRIES) {
    activityLog = activityLog.slice(0, MAX_LOG_ENTRIES);
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('log-updated', entry);
  }
}

function showNotification(title, body) {
  try {
    if (Notification.isSupported()) {
      new Notification({ title, body }).show();
    }
  } catch {
    // Notifications are best-effort on Windows
  }
}

// ---------------------------------------------------------------------------
// Gargul.lua Auto-Detection & File Watching
// ---------------------------------------------------------------------------

function detectGargulPaths() {
  const drives = ['C:', 'D:', 'E:'];
  const bases = [
    'Program Files (x86)\\World of Warcraft\\_forever_\\WTF\\Account',
    'Program Files\\World of Warcraft\\_forever_\\WTF\\Account',
    'World of Warcraft\\_forever_\\WTF\\Account',
  ];
  const found = [];

  for (const drive of drives) {
    for (const relBase of bases) {
      const accountRoot = path.join(drive + '\\', relBase);
      if (!fs.existsSync(accountRoot)) continue;

      let entries = [];
      try {
        entries = fs.readdirSync(accountRoot, { withFileTypes: true });
      } catch {
        continue;
      }

      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const candidate = path.join(accountRoot, entry.name, 'SavedVariables', 'Gargul.lua');
        if (fs.existsSync(candidate) && !found.includes(candidate)) {
          found.push(candidate);
        }
      }
    }
  }

  // Sort most recently modified first
  found.sort((a, b) => {
    try {
      return fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs;
    } catch {
      return 0;
    }
  });

  return found;
}

function stopFileWatcher() {
  if (watchDebounceTimer) {
    clearTimeout(watchDebounceTimer);
    watchDebounceTimer = null;
  }
  if (fileWatcher) {
    try {
      fileWatcher.close();
    } catch {
      // ignore
    }
    fileWatcher = null;
  }
  watchedPath = '';
}

function startFileWatcher() {
  stopFileWatcher();
  const target = (config.gargulPath || '').trim();
  if (!target || !fs.existsSync(target)) {
    return;
  }

  const dir = path.dirname(target);
  const fileNameLower = path.basename(target).toLowerCase();

  try {
    // Watch the SavedVariables directory so WoW's atomic save/replace triggers cleanly
    fileWatcher = fs.watch(dir, (eventType, filename) => {
      const lower = filename ? filename.toLowerCase() : '';
      if (lower && lower !== fileNameLower && lower !== 'raidplannersync.lua') return;
      if (watchDebounceTimer) clearTimeout(watchDebounceTimer);
      watchDebounceTimer = setTimeout(() => {
        watchDebounceTimer = null;
        handleWatchedFileChange();
      }, WATCH_DEBOUNCE_MS);
    });
    fileWatcher.on('error', (err) => {
      pushLog('warn', `File watcher error: ${err.message}`);
    });
    watchedPath = target;
    pushLog('info', `Watching ${target}`);
  } catch (err) {
    pushLog('warn', `Could not watch Gargul.lua: ${err.message}`);
  }
}

async function handleWatchedFileChange() {
  if (!config.gargulPath || !fs.existsSync(config.gargulPath)) return;

  let localCount = 0;
  try {
    const awards = parseGargulFile(config.gargulPath);
    localCount = awards.length;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('local-count-updated', { count: localCount, path: config.gargulPath });
    }
  } catch (err) {
    pushLog('error', `Failed to parse updated Gargul.lua: ${err.message}`);
    return;
  }

  if (!config.autoUpload) {
    pushLog('info', `Gargul.lua updated (${localCount} awards detected; auto-upload off).`);
    return;
  }
  if (!config.syncToken.trim()) {
    pushLog('warn', 'Gargul.lua changed, but Sync Token is empty — skipping auto-upload.');
    return;
  }

  pushLog('info', `Detected Gargul.lua change (${localCount} awards) — auto-uploading...`);
  try {
    const result = await uploadAwardsAction();
    if (result.inserted > 0) {
      showNotification(
        'RaidPlanner Gargul Sync',
        `Uploaded ${result.inserted} new loot award${result.inserted === 1 ? '' : 's'} (${result.skipped} already synced).`,
      );
    }
  } catch (err) {
    showNotification('RaidPlanner Sync Failed', err.message);
  }
}

// ---------------------------------------------------------------------------
// Supabase Edge Function HTTP Client (zero runtime dependencies)
// ---------------------------------------------------------------------------

function postGargulSync(payload) {
  const baseUrl = (config.supabaseUrl || '').trim().replace(/\/+$/, '');
  const token = (config.syncToken || '').trim();
  const guildId = (config.guildId || '').trim();

  if (!baseUrl) {
    return Promise.reject(new Error('Supabase URL is required.'));
  }
  if (!guildId) {
    return Promise.reject(new Error('Guild ID is required.'));
  }
  if (!token) {
    return Promise.reject(new Error('Sync Token is required.'));
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(`${baseUrl}/functions/v1/gargul-sync`);
  } catch {
    return Promise.reject(new Error(`Invalid Supabase URL: ${baseUrl}`));
  }

  const bodyStr = JSON.stringify({ ...payload, guild_id: guildId });
  const bodyBuf = Buffer.from(bodyStr, 'utf8');
  const client = parsedUrl.protocol === 'http:' ? http : https;

  return new Promise((resolve, reject) => {
    const req = client.request(
      parsedUrl,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': bodyBuf.length,
          'X-Guild-Sync-Token': token,
        },
        timeout: 25000,
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          let data = null;
          try {
            data = raw ? JSON.parse(raw) : {};
          } catch {
            return reject(
              new Error(`Server returned non-JSON response (HTTP ${res.statusCode}).`),
            );
          }
          if (res.statusCode < 200 || res.statusCode >= 300) {
            return reject(
              new Error((data && data.error) || `Request failed with HTTP ${res.statusCode}.`),
            );
          }
          resolve(data);
        });
      },
    );

    req.on('timeout', () => {
      req.destroy(new Error('Request timed out after 25s.'));
    });
    req.on('error', (err) => reject(err));
    req.write(bodyBuf);
    req.end();
  });
}

// ---------------------------------------------------------------------------
// Core Sync Actions
// ---------------------------------------------------------------------------

function scanLocalFileAction(customPath) {
  const filePath = (customPath || config.gargulPath || '').trim();
  if (!filePath) {
    return { ok: false, error: 'No Gargul.lua path configured.', count: 0, sample: [] };
  }
  if (!fs.existsSync(filePath)) {
    return { ok: false, error: `File not found: ${filePath}`, count: 0, sample: [] };
  }
  const awards = parseGargulFile(filePath);
  const stats = fs.statSync(filePath);
  return {
    ok: true,
    path: filePath,
    count: awards.length,
    mtime: stats.mtime.toISOString(),
    sample: awards.slice(0, 5),
  };
}

async function uploadAwardsAction() {
  if (isUploading) {
    throw new Error('An upload is already in progress.');
  }
  const filePath = (config.gargulPath || '').trim();
  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error('Gargul.lua file not found. Check your path settings.');
  }

  isUploading = true;
  try {
    const allAwards = parseGargulFile(filePath);
    if (allAwards.length === 0) {
      pushLog('info', 'No eligible loot awards found in Gargul.lua.');
      return { inserted: 0, skipped: 0, total_received: 0, localCount: 0, filteredOut: 0 };
    }

    let awardsToSend = allAwards;
    let filteredOut = 0;
    let targetWeekId = config.selectedWeekId || undefined;

    if (config.filterByWeekRaids !== false) {
      const pullPayload = { action: 'pull_sr' };
      if (targetWeekId) pullPayload.week_id = targetWeekId;
      const weekRes = await postGargulSync(pullPayload);
      const activeWeek = weekRes && weekRes.week ? weekRes.week : null;
      const enabledRaids =
        activeWeek && Array.isArray(activeWeek.enabled_raids)
          ? activeWeek.enabled_raids.map((r) => String(r).toLowerCase())
          : [];

      if (activeWeek && activeWeek.id) {
        targetWeekId = activeWeek.id;
      }

      if (enabledRaids.length > 0) {
        const enabledSet = new Set(enabledRaids);
        awardsToSend = allAwards.filter(
          (a) => a.raid_id && enabledSet.has(String(a.raid_id).toLowerCase()),
        );
        filteredOut = allAwards.length - awardsToSend.length;
        const raidNames = enabledRaids.map((r) => RAID_LABELS[r] || r).join(', ');
        pushLog(
          'info',
          `Filtering loot to ${activeWeek.label || 'selected week'} (${raidNames}): ${awardsToSend.length} matched, ${filteredOut} skipped from other raids.`,
        );
        if (awardsToSend.length === 0) {
          pushLog('info', `No awards in Gargul.lua matched ${raidNames}.`);
          return {
            inserted: 0,
            skipped: 0,
            total_received: 0,
            localCount: allAwards.length,
            filteredOut,
          };
        }
      }
    }

    const uploadPayload = {
      action: 'upload_awards',
      awards: awardsToSend,
    };
    if (targetWeekId) uploadPayload.week_id = targetWeekId;

    const res = await postGargulSync(uploadPayload);

    // Also upload real boss-kill attendance snapshots from SavedVariables\RaidPlannerSync.lua if present
    let attendanceInserted = 0;
    try {
      const attendancePath = path.join(path.dirname(filePath), 'RaidPlannerSync.lua');
      const snapshots = parseAttendanceFile(attendancePath);
      if (snapshots.length > 0) {
        const attPayload = { action: 'upload_attendance', attendance: snapshots };
        if (targetWeekId) attPayload.week_id = targetWeekId;
        const attRes = await postGargulSync(attPayload);
        attendanceInserted = Number(attRes.inserted || 0);
        if (attendanceInserted > 0) {
          pushLog(
            'success',
            `Uploaded ${attendanceInserted} new raid attendance snapshot${attendanceInserted === 1 ? '' : 's'} (${attRes.skipped || 0} already synced).`,
          );
        }
      }
    } catch (attErr) {
      pushLog('warn', `Attendance upload skipped: ${attErr.message}`);
    }

    pushLog(
      'success',
      `Uploaded awards: ${res.inserted} new, ${res.skipped} duplicate${filteredOut > 0 ? `, ${filteredOut} filtered (other raids)` : ''}.`,
    );
    return { ...res, localCount: allAwards.length, filteredOut, attendanceInserted };
  } catch (err) {
    pushLog('error', `Upload failed: ${err.message}`);
    throw err;
  } finally {
    isUploading = false;
  }
}

function detectAddonPathFromGargul(gargulPath) {
  if (!gargulPath) return '';
  const match = /^(.+?\\_forever_)/i.exec(gargulPath);
  if (match) {
    return path.join(match[1], 'Interface', 'AddOns', 'RaidPlannerSync');
  }
  return '';
}

function escapeLuaString(str) {
  return String(str ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
}

function writeAddonSyncData({ gargulString, week, reserveCount, hardReserveCount, bonusRollCount }) {
  const crypto = require('crypto');
  const addonDir =
    (config.addonPath || '').trim() ||
    detectAddonPathFromGargul(config.gargulPath) ||
    'C:\\Program Files (x86)\\World of Warcraft\\_forever_\\Interface\\AddOns\\RaidPlannerSync';

  if (!fs.existsSync(addonDir)) {
    fs.mkdirSync(addonDir, { recursive: true });
  }
  const bundledAddonDir = path.join(__dirname, '..', '..', 'wow-addon', 'RaidPlannerSync');
  for (const fname of ['RaidPlannerSync.toc', 'RaidPlannerSync.lua']) {
    const target = path.join(addonDir, fname);
    const source = path.join(bundledAddonDir, fname);
    if (!fs.existsSync(target) && fs.existsSync(source)) {
      fs.copyFileSync(source, target);
    }
  }

  const dataHash = crypto.createHash('sha256').update(gargulString).digest('hex').slice(0, 12);
  const exportedAt = Math.floor(Date.now() / 1000);
  const weekId = (week && week.id) || '';
  const weekLabel = (week && week.label) || 'Active Week';

  const lua = [
    '-- Generated automatically by RaidPlanner Gargul Sync desktop app.',
    'RaidPlannerSyncData = {',
    `  weekId = "${escapeLuaString(weekId)}",`,
    `  weekLabel = "${escapeLuaString(weekLabel)}",`,
    `  dataHash = "${dataHash}",`,
    `  exportedAt = ${exportedAt},`,
    `  reserveCount = ${Number(reserveCount) || 0},`,
    `  hardReserveCount = ${Number(hardReserveCount) || 0},`,
    `  bonusRollCount = ${Number(bonusRollCount) || 0},`,
    `  gargulString = "${escapeLuaString(gargulString)}",`,
    '}',
    '',
  ].join('\n');

  const outPath = path.join(addonDir, 'SyncData.lua');
  fs.writeFileSync(outPath, lua, 'utf8');
  return { outPath, addonDir, dataHash };
}

async function pullSrToClipboardAction(options = {}) {
  const weekId = typeof options.weekId === 'string' ? options.weekId : config.selectedWeekId;
  const copy = options.copy !== false;

  const payload = { action: 'pull_sr' };
  if (weekId) payload.week_id = weekId;

  const res = await postGargulSync(payload);
  let encodedLength = 0;
  let addonWrittenPath = null;

  if (copy) {
    if (!res.gargul_payload) {
      throw new Error('No active SR week or payload returned from RaidPlanner.');
    }
    const importString = encodeGargulPayload(res.gargul_payload);
    clipboard.writeText(importString);
    encodedLength = importString.length;

    try {
      const wrote = writeAddonSyncData({
        gargulString: importString,
        week: res.week,
        reserveCount: res.reserve_count || 0,
        hardReserveCount: res.hard_reserve_count || 0,
        bonusRollCount: res.bonus_roll_count || 0,
      });
      addonWrittenPath = wrote.outPath;
    } catch (err) {
      pushLog('error', `Could not write RaidPlannerSync addon file: ${err.message}`);
    }

    const weekLabel = (res.week && res.week.label) || 'Active Week';
    pushLog(
      'success',
      addonWrittenPath
        ? `Synced "${weekLabel}" to RaidPlannerSync addon + clipboard (${res.reserve_count || 0} SRs, ${res.hard_reserve_count || 0} HRs, ${res.bonus_roll_count || 0} BLP). Type /reload or /rpsync in WoW!`
        : `Copied SR string for "${weekLabel}" (${res.reserve_count || 0} SRs, ${res.hard_reserve_count || 0} HRs, ${res.bonus_roll_count || 0} BLP, ${encodedLength} chars).`,
    );
  } else {
    pushLog(
      'info',
      `Connected to "${res.guild_name || config.guildId}" (${(res.weeks || []).length} weeks loaded).`,
    );
  }

  return {
    guild_id: res.guild_id,
    guild_name: res.guild_name,
    weeks: res.weeks || [],
    week: res.week || null,
    reserve_count: res.reserve_count || 0,
    hard_reserve_count: res.hard_reserve_count || 0,
    bonus_roll_count: res.bonus_roll_count || 0,
    copied: copy,
    encodedLength,
    addonWrittenPath,
  };
}

async function finalizeWeekAction(weekId) {
  const targetWeekId = (weekId || config.selectedWeekId || '').trim();
  if (!targetWeekId) {
    throw new Error('Select a week before finalizing.');
  }

  const res = await postGargulSync({
    action: 'finalize_week',
    week_id: targetWeekId,
  });

  pushLog(
    'success',
    `Finalized "${res.week_label}": ${res.boosted_count} boosted (+${res.bonus_amount}), ${res.reset_count} reset, ${res.unchanged_count} unchanged.`,
  );
  showNotification(
    'Week Finalized',
    `${res.week_label}: +${res.bonus_amount} BLP awarded to ${res.boosted_count} raiders.`,
  );
  return res;
}

// ---------------------------------------------------------------------------
// Window & System Tray
// ---------------------------------------------------------------------------

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createTray(icon) {
  const trayIcon = icon.resize({ width: 16, height: 16 });
  tray = new Tray(trayIcon);
  tray.setToolTip('RaidPlanner Gargul Sync');

  const menu = Menu.buildFromTemplate([
    {
      label: 'Open RaidPlanner Sync',
      click: () => showMainWindow(),
    },
    { type: 'separator' },
    {
      label: 'Copy Active SR String',
      click: async () => {
        try {
          const res = await pullSrToClipboardAction({ copy: true });
          showNotification(
            'SR String Copied',
            `${res.week ? res.week.label : 'Active week'} (${res.reserve_count} SRs) ready to paste in Gargul.`,
          );
        } catch (err) {
          pushLog('error', `Tray SR pull failed: ${err.message}`);
          showNotification('SR Pull Failed', err.message);
        }
      },
    },
    {
      label: 'Upload Loot History Now',
      click: async () => {
        try {
          const res = await uploadAwardsAction();
          showNotification(
            'Loot Upload Complete',
            `${res.inserted} new award${res.inserted === 1 ? '' : 's'} uploaded (${res.skipped} skipped).`,
          );
        } catch (err) {
          showNotification('Loot Upload Failed', err.message);
        }
      },
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(menu);
  tray.on('double-click', () => showMainWindow());
}

function createMainWindow(icon) {
  mainWindow = new BrowserWindow({
    width: 680,
    height: 760,
    minWidth: 580,
    minHeight: 620,
    backgroundColor: '#1e1f22',
    autoHideMenuBar: true,
    title: 'RaidPlanner Gargul Sync',
    icon: icon || createAppIcon(32),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
      pushLog('info', 'Minimized to system tray.');
    }
  });
}

// ---------------------------------------------------------------------------
// IPC Handlers
// ---------------------------------------------------------------------------

function registerIpcHandlers() {
  ipcMain.handle('get-config', () => ({ ...config }));

  ipcMain.handle('save-config', (_event, partial) => {
    const prevPath = config.gargulPath;
    const saved = saveConfigToDisk(partial || {});
    if (saved.gargulPath !== prevPath || !watchedPath) {
      startFileWatcher();
    }
    pushLog('info', 'Configuration saved.');
    return { ...saved };
  });

  ipcMain.handle('detect-gargul-paths', () => {
    const paths = detectGargulPaths();
    if (paths.length > 0) {
      pushLog('info', `Detected ${paths.length} Gargul.lua file${paths.length === 1 ? '' : 's'}.`);
    } else {
      pushLog('warn', 'No Gargul.lua files found in standard WoW _forever_ paths.');
    }
    return paths;
  });

  ipcMain.handle('browse-gargul-file', async () => {
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Select Gargul.lua SavedVariables file',
      defaultPath: config.gargulPath ? path.dirname(config.gargulPath) : undefined,
      properties: ['openFile'],
      filters: [{ name: 'Lua SavedVariables', extensions: ['lua'] }],
    });
    if (res.canceled || res.filePaths.length === 0) {
      return null;
    }
    return res.filePaths[0];
  });

  ipcMain.handle('scan-local-file', (_event, filePath) => {
    try {
      return scanLocalFileAction(filePath);
    } catch (err) {
      pushLog('error', `Parse error: ${err.message}`);
      return { ok: false, error: err.message, count: 0, sample: [] };
    }
  });

  ipcMain.handle('upload-awards', async () => {
    try {
      const data = await uploadAwardsAction();
      return { ok: true, ...data };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('pull-sr-to-clipboard', async (_event, options) => {
    try {
      const data = await pullSrToClipboardAction(options || {});
      return { ok: true, ...data };
    } catch (err) {
      pushLog('error', `SR pull failed: ${err.message}`);
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('finalize-week', async (_event, weekId) => {
    try {
      const data = await finalizeWeekAction(weekId);
      return { ok: true, ...data };
    } catch (err) {
      pushLog('error', `Finalize failed: ${err.message}`);
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('get-log', () => activityLog.slice());

  ipcMain.handle('get-update-status', () => ({ ...lastAppUpdateState }));

  ipcMain.handle('check-app-update', async () => {
    if (!app.isPackaged || !autoUpdater) {
      return {
        ok: false,
        dev: true,
        status: 'dev',
        currentVersion: app.getVersion(),
        message: 'Dev build — auto-update runs in the installed Windows app.',
      };
    }
    try {
      await autoUpdater.checkForUpdates();
      return { ok: true, ...lastAppUpdateState };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('install-app-update', () => {
    if (autoUpdater) {
      isQuitting = true;
      autoUpdater.quitAndInstall();
      return { ok: true };
    }
    return { ok: false, error: 'Updater not initialized.' };
  });

  ipcMain.handle('check-addon-status', async () => {
    try {
      return { ok: true, ...(await checkAddonStatus(resolveAddonDir())) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('install-addon', async (_event, zipUrl) => {
    try {
      const addonDir = resolveAddonDir();
      pushLog('info', `Installing/updating RaidPlannerSync addon to ${addonDir}...`);
      const res = await installOrUpdateAddon(addonDir, zipUrl);
      pushLog('success', `RaidPlannerSync addon v${res.installedVersion} installed (SyncData.lua preserved).`);
      return res;
    } catch (err) {
      pushLog('error', `Addon install/update failed: ${err.message}`);
      return { ok: false, error: err.message };
    }
  });
}

// ---------------------------------------------------------------------------
// App Lifecycle
// ---------------------------------------------------------------------------

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainWindow();
  });

  app.whenReady().then(async () => {
    app.setAppUserModelId('com.blackl1st.raidplanner.gargulsync');
    loadConfig();
    registerIpcHandlers();

    const icon = createAppIcon(32);
    createTray(icon);
    createMainWindow(icon);
    startFileWatcher();

    pushLog('info', 'RaidPlanner Gargul Sync ready.');
    initAutoUpdater();

    if (config.pullOnLaunch && config.syncToken.trim()) {
      try {
        const res = await pullSrToClipboardAction({ copy: true });
        showNotification(
          'Active SR String Copied',
          `${res.week ? res.week.label : 'Active week'} ready to paste into Gargul.`,
        );
      } catch (err) {
        pushLog('error', `Launch SR pull failed: ${err.message}`);
      }
    }
  });

  app.on('before-quit', () => {
    isQuitting = true;
    stopFileWatcher();
  });

  app.on('window-all-closed', () => {
    // Keep running in the system tray on Windows until explicitly quit
  });
}
