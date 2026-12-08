'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('gv', {
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    set: (patch) => ipcRenderer.invoke('settings:set', patch)
  },
  net: { request: (req) => ipcRenderer.invoke('net:request', req) },
  epic: {
    search: (vars) => ipcRenderer.invoke('epic:search', vars),
    free: (force) => ipcRenderer.invoke('epic:free', !!force)
  },
  updater: {
    check: () => ipcRenderer.invoke('update:check'),
    run: () => ipcRenderer.invoke('update:run'),
    onProgress: (cb) => ipcRenderer.on('update:progress', (_e, p) => cb(p))
  },
  openExternal: (url) => ipcRenderer.invoke('shell:open', url),
  copy: (text) => ipcRenderer.invoke('clipboard:write', text),
  voice: {
    config: () => ipcRenderer.invoke('voice:config'),
    host: () => ipcRenderer.invoke('voice:host')
  },
  info: () => ipcRenderer.invoke('app:info'),
  langChanged: () => ipcRenderer.send('app:lang-changed'),
  onNavigate: (cb) => ipcRenderer.on('app:navigate', (_e, view) => cb(view))
});
