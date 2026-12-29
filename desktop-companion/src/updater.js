'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const https = require('https');
const { execFile } = require('child_process');

const GITHUB_OWNER = 'Blackl1st';
const GITHUB_REPO = 'RaidPlanner';
const LATEST_RELEASE_API = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;
const FALLBACK_ADDON_ZIP_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest/download/RaidPlannerSync.zip`;

function normalizeVersion(raw) {
  const m = /(\d+\.\d+\.\d+)/.exec(String(raw || ''));
  return m ? m[1] : String(raw || '').trim().replace(/^companion-v|^v/i, '');
}

function compareSemver(a, b) {
  const pa = normalizeVersion(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = normalizeVersion(b).split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function readLocalAddonVersion(addonDir) {
  if (!addonDir) return null;
  const tocPath = path.join(addonDir, 'RaidPlannerSync.toc');
  if (!fs.existsSync(tocPath)) return null;
  try {
    const content = fs.readFileSync(tocPath, 'utf8');
    const m = /^##\s*Version:\s*(.+)$/m.exec(content);
    return m ? m[1].trim() : 'installed';
  } catch {
    return null;
  }
}

function fetchJson(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        headers: {
          'User-Agent': 'RaidPlanner-Companion-Updater',
          Accept: 'application/vnd.github+json',
        },
        timeout: 12000,
      },
      (res) => {
        if (
          res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.headers.location &&
          redirects < 5
        ) {
          res.resume();
          resolve(fetchJson(res.headers.location, redirects + 1));
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`GitHub API HTTP ${res.statusCode}`));
          return;
        }
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          try {
            resolve(JSON.parse(body));
          } catch (err) {
            reject(err);
          }
        });
      },
    );
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('Request timed out')));
  });
}

function downloadFile(url, destPath, redirects = 0) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        headers: { 'User-Agent': 'RaidPlanner-Companion-Updater' },
        timeout: 30000,
      },
      (res) => {
        if (
          res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.headers.location &&
          redirects < 6
        ) {
          res.resume();
          resolve(downloadFile(res.headers.location, destPath, redirects + 1));
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`Download failed (HTTP ${res.statusCode})`));
          return;
        }
        const file = fs.createWriteStream(destPath);
        res.pipe(file);
        file.on('finish', () => file.close(() => resolve(destPath)));
        file.on('error', (err) => {
          file.close();
          try {
            fs.unlinkSync(destPath);
          } catch {
            // ignore
          }
          reject(err);
        });
      },
    );
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('Download timed out')));
  });
}

function expandZipWindows(zipPath, extractDir) {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${extractDir.replace(/'/g, "''")}' -Force`,
      ],
      { windowsHide: true, timeout: 30000 },
      (err, _stdout, stderr) => {
        if (err) {
          reject(new Error(stderr ? stderr.trim() : err.message));
          return;
        }
        resolve(extractDir);
      },
    );
  });
}

function copyDirPreservingSyncData(srcDir, destDir) {
  if (!fs.existsSync(destDir)) {
    fs.mkdirSync(destDir, { recursive: true });
  }
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirPreservingSyncData(srcPath, destPath);
    } else {
      // Never wipe pending local SR data written by the desktop companion!
      if (entry.name.toLowerCase() === 'syncdata.lua' && fs.existsSync(destPath)) {
        continue;
      }
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

async function fetchLatestReleaseInfo() {
  const rel = await fetchJson(LATEST_RELEASE_API);
  const tag = String(rel.tag_name || '').trim();
  const version = normalizeVersion(tag);
  const assets = Array.isArray(rel.assets) ? rel.assets : [];
  const addonAsset = assets.find((a) =>
    String(a.name || '').toLowerCase() === 'raidplannersync.zip',
  );
  return {
    tag,
    version,
    addonZipUrl: addonAsset ? addonAsset.browser_download_url : FALLBACK_ADDON_ZIP_URL,
  };
}

async function checkAddonStatus(addonDir) {
  const installedVersion = readLocalAddonVersion(addonDir);
  let latestVersion = null;
  let addonZipUrl = FALLBACK_ADDON_ZIP_URL;
  let error = null;

  try {
    const rel = await fetchLatestReleaseInfo();
    latestVersion = rel.version || rel.tag || null;
    addonZipUrl = rel.addonZipUrl || FALLBACK_ADDON_ZIP_URL;
  } catch (err) {
    error = err.message;
  }

  const updateAvailable =
    !installedVersion ||
    (Boolean(latestVersion) &&
      installedVersion !== 'installed' &&
      compareSemver(latestVersion, installedVersion) > 0);

  return {
    addonDir,
    installed: Boolean(installedVersion),
    installedVersion,
    latestVersion,
    addonZipUrl,
    updateAvailable,
    error,
  };
}

async function installOrUpdateAddon(addonDir, zipUrlOverride) {
  if (!addonDir) {
    throw new Error('Addon path is not configured.');
  }
  const zipUrl = zipUrlOverride || FALLBACK_ADDON_ZIP_URL;
  const stamp = Date.now();
  const tmpZip = path.join(os.tmpdir(), `raidplannersync-${stamp}.zip`);
  const tmpExtract = path.join(os.tmpdir(), `raidplannersync-extract-${stamp}`);

  try {
    await downloadFile(zipUrl, tmpZip);
    fs.mkdirSync(tmpExtract, { recursive: true });
    await expandZipWindows(tmpZip, tmpExtract);

    // Handle zip containing either RaidPlannerSync/ subfolder or flat files
    const nested = path.join(tmpExtract, 'RaidPlannerSync');
    const sourceRoot = fs.existsSync(nested) && fs.statSync(nested).isDirectory()
      ? nested
      : tmpExtract;

    copyDirPreservingSyncData(sourceRoot, addonDir);
    const newVersion = readLocalAddonVersion(addonDir) || 'latest';
    return { ok: true, addonDir, installedVersion: newVersion };
  } finally {
    try {
      fs.rmSync(tmpZip, { force: true });
    } catch {
      // ignore
    }
    try {
      fs.rmSync(tmpExtract, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

module.exports = {
  readLocalAddonVersion,
  checkAddonStatus,
  installOrUpdateAddon,
  fetchLatestReleaseInfo,
};
