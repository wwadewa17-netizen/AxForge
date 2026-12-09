'use strict';
/* ================= نظام التحديث (GitHub) — منقول من StreamExtra =================
   - يقرأ app/package.json من GitHub (الفرع main) ويقارن الإصدار.
   - عند الضغط على "تحديث": يشغّل AxForge.exe (المشغّل/السيتب) بوضع --update ثم يقفل البرنامج؛
     المشغّل يحمّل الملفات الجديدة إلى مجلد التثبيت الذي اخترته ويفتح البرنامج من جديد.
   Update system (ported from StreamExtra):
   - reads app/package.json from GitHub (branch main) and compares the version.
   - "Update now": starts AxForge.exe (the Setup/launcher) with --update and quits the app;
     the launcher downloads the new files into the install folder chosen in Setup and re-opens the app. */
const { app, net } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

const GH_REPO = 'wwadewa17-netizen/AxForge';
const GH_BRANCH = 'main';
const APP_PKG = (() => { try { return require('../package.json'); } catch (e) { return {}; } })();
const APP_VERSION = String(APP_PKG.version || '0');
const APP_DATE = String(APP_PKG.releaseDate || '');

// نفس مجلد بيانات السيتب (install.json + update-progress.json)
const dataDir = path.join(app.getPath('appData'), 'AxForge');
const installDirPath = path.dirname(process.execPath);
const launcherPath = path.join(installDirPath, 'AxForge.exe');
const isSetupInstall = () => path.basename(process.execPath).toLowerCase() === 'axforgeapp.exe' && fs.existsSync(launcherPath);

function cmpVer(a, b) {
  const pa = String(a).split('.').map(x => parseInt(x, 10) || 0), pb = String(b).split('.').map(x => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d > 0 ? 1 : -1; }
  return 0;
}

// يفحص كل المصادر بالتوازي ويأخذ "أعلى" إصدار موجود: هيك لو مصدر (مثل jsDelivr أو كاش GitHub) رجّع نسخة قديمة، ما بنخدع فيها.
// أول مصدر "commit": بنسأل GitHub API عن آخر commit بالفرع ثم بنقرأ package.json بالـ SHA مباشرة، وهذا بتجاوز أي كاش للفرع.
const UPD_SOURCES = () => [
  { name: 'GitHub', url: `https://raw.githubusercontent.com/${GH_REPO}/${GH_BRANCH}/app/package.json?t=${Date.now()}` },
  { name: 'GitHub API', url: `https://api.github.com/repos/${GH_REPO}/contents/app/package.json?ref=${GH_BRANCH}&t=${Date.now()}`, headers: { Accept: 'application/vnd.github.raw' } },
  { name: 'GitHub commit', sha: true },
  { name: 'jsDelivr', url: `https://cdn.jsdelivr.net/gh/${GH_REPO}@${GH_BRANCH}/app/package.json?t=${Date.now()}` },
  { name: 'jsDelivr-2', url: `https://fastly.jsdelivr.net/gh/${GH_REPO}@${GH_BRANCH}/app/package.json?t=${Date.now()}` }
];
async function fetchText(url, headers) {
  const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 7000);
  try {
    const r = await net.fetch(url, { signal: ctl.signal, headers: Object.assign({ 'Cache-Control': 'no-cache', Pragma: 'no-cache', 'User-Agent': 'AxForge-Updater' }, headers || {}) });
    clearTimeout(to);
    if (!r.ok) return { err: r.status === 404 ? 'notfound' : 'http' + r.status };
    return { text: await r.text() };
  } catch (e) { clearTimeout(to); return { err: (e && e.name === 'AbortError') ? 'timeout' : 'offline' }; }
}
async function fetchFromSource(src) {
  let lastErr = 'offline';
  for (let attempt = 0; attempt < 2; attempt++) {
    let url = src.url;
    if (src.sha) {
      const c = await fetchText(`https://api.github.com/repos/${GH_REPO}/commits/${GH_BRANCH}?t=${Date.now()}`, { Accept: 'application/vnd.github.sha' });
      if (c.err) { lastErr = c.err; if (c.err === 'notfound') break; continue; }
      const sha = String(c.text || '').trim();
      if (!/^[0-9a-f]{40}$/i.test(sha)) { lastErr = 'badjson'; break; }
      url = `https://raw.githubusercontent.com/${GH_REPO}/${sha}/app/package.json`;
    }
    const r = await fetchText(url, src.headers);
    if (r.err) { lastErr = r.err; if (r.err === 'notfound') break; continue; }
    try {
      const j = JSON.parse(String(r.text).replace(/^﻿/, ''));
      if (j && j.version) return { pkg: j, source: src.name };
      lastErr = 'badjson'; break;
    } catch (e) { lastErr = 'badjson'; break; }
  }
  return { error: lastErr, source: src.name };
}
async function fetchRemotePkg() {
  const results = await Promise.all(UPD_SOURCES().map(fetchFromSource));
  let best = null, lastErr = 'offline';
  for (const r of results) {
    if (r.pkg) { if (!best || cmpVer(r.pkg.version, best.pkg.version) > 0) best = r; }
    else if (r.error && r.error !== 'offline') lastErr = r.error;
  }
  const tried = results.map(r => ({ name: r.source, v: r.pkg ? String(r.pkg.version) : '', err: r.pkg ? '' : (r.error || '') }));
  try { console.log('[update] ' + tried.map(t => t.name + ':' + (t.v || t.err)).join(' | ')); } catch (e) {}
  return best ? Object.assign(best, { tried }) : { error: lastErr, tried };
}
async function checkUpdate() {
  const out = { current: APP_VERSION, currentDate: APP_DATE, latest: APP_VERSION, latestDate: APP_DATE, available: false, canUpdate: isSetupInstall(), checkedAt: Date.now(), notes: null, source: '', repo: GH_REPO, tried: [] };
  const r = await fetchRemotePkg();
  out.tried = r.tried || [];
  if (r.error) { out.error = r.error; return out; }
  const j = r.pkg;
  out.source = r.source;
  out.latest = String(j.version); out.latestDate = String(j.releaseDate || '');
  out.notes = (j.notes && typeof j.notes === 'object') ? j.notes : null;
  out.available = cmpVer(out.latest, out.current) > 0;
  return out;
}

// التحديث الصامت: المشغّل (AxForge.exe --update) بلا نافذة؛ يحمّل الملفات الجديدة إلى مجلد التثبيت الذي اخترته ويكتب التقدّم في ملف،
// وبرنامجنا يعرض التقدّم، وعند "ready" يقفل نفسه، فيبدّل المشغّل الملفات ويفتح البرنامج من جديد.
const UPD_PROG = path.join(dataDir, 'update-progress.json');
let updPoll = null;

function register(handle, getWin) {
  const sendUpd = (p) => { try { const w = getWin(); if (w && !w.isDestroyed()) w.webContents.send('update:progress', p); } catch (e) {} };
  handle('update:check', () => checkUpdate());
  handle('update:run', () => {
    if (!isSetupInstall()) return { ok: false, error: 'not-installed-by-setup' };
    if (updPoll) return { ok: true, already: true };
    try {
      try { fs.unlinkSync(UPD_PROG); } catch (e) {}
      const child = spawn(launcherPath, ['--update', '--pid', String(process.pid)], { detached: true, stdio: 'ignore', cwd: installDirPath, windowsHide: true });
      child.on('error', () => { sendUpd({ state: 'error', msg: 'launcher' }); clearInterval(updPoll); updPoll = null; });
      child.unref();
      const t0 = Date.now(); let lastPct = 0;
      updPoll = setInterval(() => {
        let j = null;
        try { j = JSON.parse(fs.readFileSync(UPD_PROG, 'utf8').replace(/^﻿/, '')); } catch (e) {}
        if (!j) {
          if (Date.now() - t0 > 45000) { clearInterval(updPoll); updPoll = null; sendUpd({ state: 'error', msg: 'launcher' }); }
          return;
        }
        lastPct = Math.max(lastPct, Number(j.pct) || 0);
        sendUpd({ state: j.state, pct: lastPct, msg: j.msg || '' });
        if (j.state === 'ready') { clearInterval(updPoll); updPoll = null; setTimeout(() => app.quit(), 900); }
        else if (j.state === 'error') { clearInterval(updPoll); updPoll = null; }
      }, 350);
      return { ok: true };
    } catch (e) { return { ok: false, error: e.message }; }
  });
}

function stop() { try { clearInterval(updPoll); } catch (e) {} updPoll = null; }

// تفضيلات السيتب (الثيم واللغة): تُقرأ مرة واحدة عند أول تشغيل (قبل وجود settings.json)
function firstRunPrefs() {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(dataDir, 'install.json'), 'utf8').replace(/^﻿/, ''));
    const out = {};
    if (j && j.lang) out.lang = j.lang === 'en' ? 'en' : 'ar';
    if (j && j.theme) out.theme = (j.theme === 'light' || j.theme === 'xmas') ? j.theme : 'dark';
    return out;
  } catch (e) { return {}; }
}

// إعدادات الصوت القابلة للتغيير بدون تحديث البرنامج (من app/package.json على GitHub، مخزّنة 10 دقائق):
//   voiceServer  = عنوان خادم مشترك (اختياري؛ الوضع المباشر المجاني يعمل بدونه)
//   voiceBrokers = قائمة وسطاء MQTT العامّين (wss://...) للوضع المباشر    voiceIce = خوادم STUN/TURN
// Voice settings that can change without an app update ("voiceServer" / "voiceBrokers" / "voiceIce" in app/package.json on GitHub, cached 10 min).
let vsCache = null;
const okBrokers = (a) => Array.isArray(a) ? a.map(String).filter((u) => /^wss:\/\/[\w.-]+(:\d+)?(\/[\w./-]*)?$/i.test(u)).slice(0, 6) : null;
const okIce = (a) => Array.isArray(a) ? a.filter((s) => s && typeof s === 'object' && (typeof s.urls === 'string' || Array.isArray(s.urls)) && JSON.stringify(s.urls).match(/stuns?:|turns?:/)).slice(0, 8) : null;
async function voiceRemote() {
  if (vsCache && Date.now() - vsCache.t < 10 * 60 * 1000) return vsCache.v;
  let pkg = null;
  for (const src of UPD_SOURCES().slice(0, 4)) {
    const r = await fetchFromSource(src);
    if (r.pkg) { pkg = r.pkg; break; }
  }
  if (!pkg) pkg = APP_PKG;
  const v = {
    url: String(pkg.voiceServer || APP_PKG.voiceServer || '').trim(),
    brokers: okBrokers(pkg.voiceBrokers) || okBrokers(APP_PKG.voiceBrokers),
    ice: okIce(pkg.voiceIce) || okIce(APP_PKG.voiceIce)
  };
  vsCache = { t: Date.now(), v };
  return v;
}
const voiceServerUrl = async () => (await voiceRemote()).url;

module.exports = { register, stop, firstRunPrefs, checkUpdate, voiceServerUrl, voiceRemote, APP_VERSION, APP_DATE, GH_REPO };
