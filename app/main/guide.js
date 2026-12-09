'use strict';
/* AxForge — Game Guide (1.9).  No AI, no API.
   While a supported game is RUNNING and the guide for it is switched on:
     - a click-through overlay window appears top-left:  "press F1 to start the lesson, F2 to close"
     - F1 = start / next step · F3 = previous step · F2 = close the overlay
   The global keys are registered only while the game is running, so F1/F2/F3 behave normally the rest of the time.
   The lesson text lives in renderer/js/guide-data.js; the overlay window is renderer/guide-overlay.html. */
const { app, BrowserWindow, globalShortcut, screen } = require('electron');
const { execFile } = require('child_process');
const path = require('path');

/* game id -> executable names (lower case).  Windows only (tasklist). */
const GAMES = {
  gta5: { procs: ['gta5.exe', 'gta5_enhanced.exe'] }
};
const POLL_MS = 3000;
const TEST_MS = 25000;
const KEYS = { next: 'F1', close: 'F2', prev: 'F3' };

let settingsMod = null, getMain = () => null;
let overlay = null, timer = null, testUntil = 0, pollBusy = false;
const running = {};                      // game id -> bool (game process found, or test mode)
let active = null;                       // game id currently shown by the overlay
let keysOn = false;

const cfg = () => { const g = (settingsMod.get().guide) || {}; return g; };
const gameCfg = (id) => Object.assign({ on: false, step: 0 }, cfg()[id] || {});
const lang = () => (settingsMod.get().lang === 'en' ? 'en' : 'ar');
function save(id, patch) {
  const cur = gameCfg(id);
  settingsMod.set({ guide: { [id]: Object.assign({}, cur, patch) } });
}

function status() {
  const out = {};
  for (const id of Object.keys(GAMES)) out[id] = Object.assign({}, gameCfg(id), { running: !!running[id], supported: process.platform === 'win32' });
  return out;
}
function pushStatus() {
  const w = getMain();
  try { if (w && !w.isDestroyed()) w.webContents.send('guide:status', status()); } catch (e) { /* ignore */ }
}

function listProcs() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve(null);
    execFile('tasklist', ['/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 6000, maxBuffer: 8 * 1024 * 1024 }, (err, out) => {
      if (err) return resolve(null);
      const names = new Set();
      String(out).split(/\r?\n/).forEach((l) => { const m = /^"([^"]+)"/.exec(l); if (m) names.add(m[1].toLowerCase()); });
      resolve(names);
    });
  });
}

/* ---------- overlay window ---------- */
function ensureOverlay() {
  if (overlay && !overlay.isDestroyed()) return overlay;
  const d = screen.getPrimaryDisplay().bounds;
  overlay = new BrowserWindow({
    x: d.x + 14, y: d.y + 14, width: 500, height: 640,
    transparent: true, frame: false, resizable: false, movable: false, focusable: false, skipTaskbar: true,
    hasShadow: false, show: false, alwaysOnTop: true, fullscreenable: false, backgroundColor: '#00000000',
    webPreferences: { preload: path.join(__dirname, '..', 'preload', 'guide-preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false }
  });
  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlay.setIgnoreMouseEvents(true);               // clicks go to the game
  overlay.loadFile(path.join(__dirname, '..', 'renderer', 'guide-overlay.html'));
  overlay.on('closed', () => { overlay = null; });
  return overlay;
}
function sendOverlay(msg) {
  const w = ensureOverlay();
  const go = () => { try { w.webContents.send('guide:overlay', msg); } catch (e) { /* ignore */ } };
  if (w.webContents.isLoading()) w.webContents.once('did-finish-load', go); else go();
}
function showOverlay(id, mode) {
  active = id;
  const w = ensureOverlay();
  sendOverlay({ game: id, mode, lang: lang(), step: gameCfg(id).step, keys: KEYS });
  if (!w.isVisible()) w.showInactive();
}
function hideOverlay() {
  if (overlay && !overlay.isDestroyed()) { sendOverlay({ game: active, mode: 'hidden' }); overlay.hide(); }
}

/* ---------- keys ---------- */
function activeGame() { return Object.keys(GAMES).find((id) => running[id] && gameCfg(id).on) || null; }
function onKey(k) {
  const id = activeGame(); if (!id) return;
  if (k === 'close') { hideOverlay(); return; }
  if (!overlay || !overlay.isVisible()) { showOverlay(id, 'lesson'); return; }       // F1 / F3 after closing: bring the lesson back
  sendOverlay({ game: id, mode: 'lesson', lang: lang(), key: k, keys: KEYS });
}
function setKeys(on) {
  if (on === keysOn) return;
  keysOn = on;
  const map = [[KEYS.next, 'next'], [KEYS.close, 'close'], [KEYS.prev, 'prev']];
  for (const [acc, k] of map) {
    try { if (on) globalShortcut.register(acc, () => onKey(k)); else globalShortcut.unregister(acc); } catch (e) { /* key taken by another app: ignore */ }
  }
}

/* ---------- loop ---------- */
async function tick() {
  if (pollBusy) return; pollBusy = true;
  try {
    const procs = await listProcs();
    const now = Date.now();
    let changed = false;
    for (const id of Object.keys(GAMES)) {
      let r = !!(procs && GAMES[id].procs.some((n) => procs.has(n)));
      if (testUntil > now && gameCfg(id).on) r = true;                                // "try it now" test
      if (r !== !!running[id]) { running[id] = r; changed = true; }
    }
    const id = activeGame();
    setKeys(!!id);
    if (id && (!overlay || !overlay.isVisible()) && changed) showOverlay(id, 'hint');
    if (!id && overlay && overlay.isVisible()) hideOverlay();
    if (changed) pushStatus();
  } catch (e) { /* ignore */ } finally { pollBusy = false; }
}
function ensureLoop() {
  const anyOn = Object.keys(GAMES).some((id) => gameCfg(id).on);
  if (anyOn && !timer) { timer = setInterval(tick, POLL_MS); tick(); }
  if (!anyOn && timer) {
    clearInterval(timer); timer = null;
    for (const id of Object.keys(GAMES)) running[id] = false;
    setKeys(false); hideOverlay(); pushStatus();
  }
}

/* ---------- public ---------- */
function register(handle, ipcMain, mainWin, settings) {
  settingsMod = settings; getMain = mainWin;
  handle('guide:status', () => status());
  handle('guide:set', (id, on) => {
    if (!GAMES[id]) return status();
    save(id, { on: !!on });
    if (!on) { running[id] = false; testUntil = 0; setKeys(false); hideOverlay(); }
    ensureLoop(); if (on && timer) tick();
    pushStatus(); return status();
  });
  handle('guide:step', (id, step) => { if (GAMES[id]) save(id, { step: Math.max(0, Math.floor(+step || 0)) }); return true; });
  handle('guide:test', (id) => {                                   // show the overlay for a few seconds without the game, so the player sees how it works
    if (!GAMES[id] || !gameCfg(id).on) return false;
    testUntil = Date.now() + TEST_MS; setTimeout(tick, TEST_MS + 400); tick(); return true;
  });
  // the overlay window itself (not file:// of the main window): its own tiny API
  ipcMain.handle('guide:overlay-state', (e) => ({ lang: lang(), step: gameCfg(active || 'gta5').step, game: active || 'gta5' }));
  ipcMain.on('guide:overlay-step', (e, id, step) => { if (GAMES[id]) save(id, { step: Math.max(0, Math.floor(+step || 0)) }); pushStatus(); });
  app.whenReady().then(ensureLoop);
}
function stop() { try { if (timer) clearInterval(timer); globalShortcut.unregisterAll(); if (overlay && !overlay.isDestroyed()) overlay.destroy(); } catch (e) { /* ignore */ } }

module.exports = { register, stop };
