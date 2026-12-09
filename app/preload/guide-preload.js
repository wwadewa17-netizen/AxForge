'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('guideOverlay', {
  state: () => ipcRenderer.invoke('guide:overlay-state'),
  saveStep: (game, step) => ipcRenderer.send('guide:overlay-step', game, step),
  onMessage: (cb) => ipcRenderer.on('guide:overlay', (_e, m) => cb(m))
});
