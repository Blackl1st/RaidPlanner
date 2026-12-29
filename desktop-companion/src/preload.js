'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('raidPlannerApi', {
  getConfig: () => ipcRenderer.invoke('get-config'),
  saveConfig: (partial) => ipcRenderer.invoke('save-config', partial),
  detectGargulPaths: () => ipcRenderer.invoke('detect-gargul-paths'),
  browseGargulFile: () => ipcRenderer.invoke('browse-gargul-file'),
  scanLocalFile: (filePath) => ipcRenderer.invoke('scan-local-file', filePath),
  uploadAwards: () => ipcRenderer.invoke('upload-awards'),
  pullSrToClipboard: (options) => ipcRenderer.invoke('pull-sr-to-clipboard', options),
  finalizeWeek: (weekId) => ipcRenderer.invoke('finalize-week', weekId),
  getLog: () => ipcRenderer.invoke('get-log'),
  getUpdateStatus: () => ipcRenderer.invoke('get-update-status'),
  checkAppUpdate: () => ipcRenderer.invoke('check-app-update'),
  installAppUpdate: () => ipcRenderer.invoke('install-app-update'),
  checkAddonStatus: () => ipcRenderer.invoke('check-addon-status'),
  installAddon: (zipUrl) => ipcRenderer.invoke('install-addon', zipUrl),
  onUpdateStatus: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('update-status', listener);
    return () => ipcRenderer.removeListener('update-status', listener);
  },
  onLogUpdated: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, entry) => callback(entry);
    ipcRenderer.on('log-updated', listener);
    return () => ipcRenderer.removeListener('log-updated', listener);
  },
  onLocalCountUpdated: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('local-count-updated', listener);
    return () => ipcRenderer.removeListener('local-count-updated', listener);
  },
});
