'use strict';
const { app, BrowserWindow, ipcMain, shell, Menu, Tray, nativeImage, session, clipboard, Notification, desktopCapturer } = require('electron');
const path = require('path');
const settings = require('./settings');
const http = require('./http');
const epic = require('./epic');
const updater = require('./updater');
const newgames = require('./newgames');
const steamfree = require('./steamfree');
const usage = require('./usage');
const games = require('./games');
const os = require('os');

const DEV = process.argv.includes('--dev');
const ICON = path.join(__dirname, '..', 'build', 'icon.png');
const OVERLAY = {
  dark: { color: '#070b14', symbolColor: '#cfd6f2', height: 44 },
  light: { color: '#f2f4fb', symbolColor: '#26304f', height: 44 },
  xmas: { color: '#07150f', symbolColor: '#ffe9c2', height: 44 }
};
const BG = { dark: '#070b14', light: '#f3f5fb', xmas: '#07150f' };
const themeOf = (v) => (v === 'light' || v === 'xmas' ? v : 'dark');

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.setAppUserModelId('com.axforge.desktop');

if (!app.requestSingleInstanceLock()) { app.quit(); }

let win = null, tray = null, quitting = false;

/* ---- built-in voice server: starts only when no shared server is reachable (see voice:host below) ---- */
const VOICE_PORT = 8787;
let voiceHosting = false, voiceSrv = null;
function lanIps() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) for (const i of list || []) if (i.family === 'IPv4' && !i.internal) out.push(i.address);
  return out;
}
function startVoiceServer() {
  if (voiceSrv) return Promise.resolve(voiceHosting);
  return new Promise((resolve) => {
    try {
      const { server } = require('../server/server.js');
      voiceSrv = server;
      server.once('error', (e) => { voiceHosting = e.code === 'EADDRINUSE'; console.warn('voice server:', e.code || e.message); resolve(voiceHosting); });   // EADDRINUSE: another copy already hosts it — fine
      server.listen(VOICE_PORT, () => { voiceHosting = true; resolve(true); });
    } catch (e) { console.warn('voice server unavailable', e.message); resolve(false); }
  });
}

function isTrusted(e) {
  try { return e.senderFrame && e.senderFrame.url.startsWith('file://'); } catch (err) { return false; }
}
function safeExternal(url) {
  try {
    const u = new URL(url);
    if (['https:', 'http:', 'steam:', 'com.epicgames.launcher:'].includes(u.protocol)) { shell.openExternal(url); return true; }
  } catch (e) { /* ignore */ }
  return false;
}

function createWindow() {
  const s = settings.get();
  const theme = themeOf(s.theme);
  const opts = {
    width: (s.bounds && s.bounds.width) || 1360,
    height: (s.bounds && s.bounds.height) || 860,
    x: s.bounds && s.bounds.x, y: s.bounds && s.bounds.y,
    minWidth: 980, minHeight: 640,
    show: false, title: 'AxForge', icon: ICON,
    backgroundColor: BG[theme],
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true, sandbox: true, nodeIntegration: false,
      spellcheck: false, devTools: DEV,
      backgroundThrottling: false                 // keep the voice noise-gate running while the window is minimised (you are in a game)
    }
  };
  if (process.platform === 'darwin') opts.titleBarStyle = 'hiddenInset';
  else {
    opts.titleBarStyle = 'hidden';
    const tb = s.tbOverlay;   // last colour the page reported (keeps a custom tint from flashing at start-up)
    opts.titleBarOverlay = (tb && /^#[0-9a-f]{6}$/i.test(tb.color) && /^#[0-9a-f]{6}$/i.test(tb.symbolColor)) ? { color: tb.color, symbolColor: tb.symbolColor, height: 44 } : OVERLAY[theme];
  }

  win = new BrowserWindow(opts);
  if (s.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  win.webContents.setWindowOpenHandler(({ url }) => { safeExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  if (DEV) win.webContents.on('before-input-event', (e, i) => { if (i.key === 'F12') win.webContents.toggleDevTools(); });

  let t = null;
  const saveBounds = () => {
    clearTimeout(t);
    t = setTimeout(() => {
      if (!win || win.isDestroyed()) return;
      const max = win.isMaximized();
      settings.set(max ? { maximized: true } : { maximized: false, bounds: win.getBounds() });
    }, 500);
  };
  win.on('resize', saveBounds); win.on('move', saveBounds);
  win.on('close', (e) => {
    if (!quitting && settings.get().closeToTray) { e.preventDefault(); win.hide(); }
  });
  win.on('closed', () => { win = null; });
}

function showWindow(view) {
  if (!win) createWindow();
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
  if (view) win.webContents.send('app:navigate', view);
}

function createTray() {
  try {
    const img = nativeImage.createFromPath(ICON).resize({ width: 18, height: 18 });
    tray = new Tray(img);
    tray.setToolTip('AxForge');
    const L = () => (settings.get().lang === 'en'
      ? { open: 'Open AxForge', free: 'Free games on Epic', quit: 'Quit' }
      : { open: 'فتح AxForge', free: 'ألعاب Epic المجانية', quit: 'إنهاء' });
    const build = () => {
      const l = L();
      tray.setContextMenu(Menu.buildFromTemplate([
        { label: l.open, click: () => showWindow() },
        { label: l.free, click: () => showWindow('epic') },
        { type: 'separator' },
        { label: l.quit, click: () => { quitting = true; app.quit(); } }
      ]));
    };
    build();
    tray.on('click', () => showWindow());
    ipcMain.on('app:lang-changed', build);
  } catch (e) { /* tray is optional */ }
}

/* ---------------- IPC ---------------- */
function handle(ch, fn) {
  ipcMain.handle(ch, (e, ...a) => {
    if (!isTrusted(e)) throw new Error('untrusted sender');
    return fn(...a);
  });
}
handle('settings:get', () => settings.get());
handle('settings:set', (patch) => {
  const s = settings.set(patch);
  if (patch && patch.theme && win && !win.isDestroyed() && process.platform !== 'darwin') {
    try { win.setBackgroundColor(BG[themeOf(patch.theme)]); } catch (e) { /* ignore */ }   // the native buttons' colour is set only by the page (win:titlebar), so a custom tint can never be overwritten by a preset
  }
  return s;
});
// The page tells us its exact titlebar colour (theme + custom tint) so the native minimise/maximise/close area always matches the site.
handle('win:titlebar', (color, symbolColor) => {
  const hex = (v) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : null);
  const c = hex(color), sc = hex(symbolColor);
  if (!c || !sc || !win || win.isDestroyed() || process.platform === 'darwin') return false;
  try { win.setTitleBarOverlay({ color: c, symbolColor: sc, height: 44 }); win.setBackgroundColor(c); settings.set({ tbOverlay: { color: c, symbolColor: sc } }); } catch (e) { return false; }
  return true;
});
handle('games:get', () => games.get());
handle('net:request', (req) => http.request(req));
handle('epic:search', (vars) => epic.search(vars));
handle('epic:free', (force) => epic.freeGames(!!force));
handle('epic:deals', (force) => epic.deals(!!force));
handle('shell:open', (url) => safeExternal(String(url || '')));
handle('clipboard:write', (text) => { clipboard.writeText(String(text || '')); return true; });
updater.register(handle, () => win);          // update:check · update:run (+ event update:progress) — see main/updater.js
handle('notify:test', () => {
  if (!Notification.isSupported()) return false;
  const m = settings.get().lang === 'en'
    ? { t: 'Notification test', b: 'Notifications are working on your device ✓' }
    : { t: 'تجربة الإشعارات', b: 'الإشعارات تعمل بشكل ممتاز على جهازك ✓' };
  const n = new Notification({ title: m.t, body: m.b, icon: ICON });
  n.on('click', () => showWindow());
  n.show();
  return true;
});
// Screen share: the renderer lists screens/windows, the user picks one (share:pick), then getDisplayMedia() is answered by the handler in whenReady below.
let shareSrcId = null;
handle('share:sources', async () => {
  const list = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 320, height: 180 }, fetchWindowIcons: false });
  return list.filter((x) => x.name).map((x) => ({ id: x.id, name: x.name, screen: x.id.startsWith('screen:'), thumb: x.thumbnail && !x.thumbnail.isEmpty() ? x.thumbnail.toDataURL() : '' }));
});
handle('share:pick', (id) => { shareSrcId = typeof id === 'string' ? id : null; return true; });
handle('app:info', () => ({ version: updater.APP_VERSION, releaseDate: updater.APP_DATE, electron: process.versions.electron, chrome: process.versions.chrome, platform: process.platform, voicePort: VOICE_PORT }));

// Voice: optional shared-server address / broker list / ICE servers (from GitHub) + a built-in LAN server that only starts if nothing else is reachable. The default serverless mode lives in renderer/js/p2p.js.
handle('voice:config', async () => { const r = await updater.voiceRemote().catch(() => ({})); return { remote: r.url || '', brokers: r.brokers || null, ice: r.ice || null, ips: lanIps(), port: VOICE_PORT }; });
handle('voice:host', async () => ({ ok: await startVoiceServer(), ips: lanIps(), port: VOICE_PORT }));

app.on('second-instance', () => showWindow());
let usageDone = false;
app.on('before-quit', (e) => {
  if (!usageDone) { e.preventDefault(); usageDone = true; quitting = true; usage.closed().finally(() => app.quit()); return; }
  quitting = true; updater.stop(); newgames.stop(); steamfree.stop(); try { voiceSrv && voiceSrv.close(); } catch (e) { /* ignore */ } settings.flush(); epic.stop();
});
app.on('window-all-closed', () => { if (!settings.get().closeToTray || quitting) app.quit(); });
app.on('activate', () => { if (!win) createWindow(); });

app.whenReady().then(() => {
  if (!DEV) Menu.setApplicationMenu(null);
  // Only our own local UI may use the microphone (voice rooms); everything else stays denied.
  const fromApp = (url) => typeof url === 'string' && url.startsWith('file://');
  session.defaultSession.setPermissionRequestHandler((_w, permission, cb, details) => {
    const ok = fromApp(details && details.requestingUrl);
    if (permission === 'display-capture' || permission === 'fullscreen') return cb(ok);
    cb(ok && permission === 'media' && !(details.mediaTypes || []).includes('video'));
  });
  session.defaultSession.setPermissionCheckHandler((_w, permission, origin) => (permission === 'media' || permission === 'display-capture' || permission === 'fullscreen') && fromApp(origin));
  // Screen share: only our own UI, and only the source the user just picked in the in-app picker. System sound (loopback) is available on Windows.
  session.defaultSession.setDisplayMediaRequestHandler(async (request, callback) => {
    const id = shareSrcId; shareSrcId = null;
    try {
      if (!id || !fromApp(request.frame && request.frame.url)) return callback({});
      const src = (await desktopCapturer.getSources({ types: ['screen', 'window'] })).find((x) => x.id === id);
      if (!src) return callback({});
      const out = { video: src };
      if (process.platform === 'win32' && request.audioRequested) out.audio = 'loopback';
      callback(out);
    } catch (e) { callback({}); }
  });

  createWindow();
  createTray();
  epic.startScheduler(() => showWindow('epic'));
  newgames.start(() => showWindow('games'));
  usage.opened().catch(() => {});
  steamfree.start(() => showWindow('sdeals'));
});
