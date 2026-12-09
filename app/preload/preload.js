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
  share: {
    sources: () => ipcRenderer.invoke('share:sources'),
    pick: (id) => ipcRenderer.invoke('share:pick', id)
  },
  guide: {
    status: () => ipcRenderer.invoke('guide:status'),
    set: (id, on) => ipcRenderer.invoke('guide:set', id, !!on),
    step: (id, n) => ipcRenderer.invoke('guide:step', id, n),
    test: (id) => ipcRenderer.invoke('guide:test', id),
    onStatus: (cb) => ipcRenderer.on('guide:status', (_e, s) => cb(s))
  },
  notifyTest: () => ipcRenderer.invoke('notify:test'),
  info: () => ipcRenderer.invoke('app:info'),
  langChanged: () => ipcRenderer.send('app:lang-changed'),
  onNavigate: (cb) => ipcRenderer.on('app:navigate', (_e, view) => cb(view))
});
