'use strict';
/* ================= Remote content (no app update needed) =================
   app/content.json on GitHub holds things that can change WITHOUT a new version:
     games    = the voice-lobby game list (add / remove / reorder games)
     strings  = text overrides  { ar:{ key:'new text' }, en:{ ... } }   (only existing keys, plain text)
   Edit that file on GitHub, raise "rev" by 1, commit: every running app picks it up by itself within ~15 minutes
   (and at every start). The "version" in app/package.json is only for real code updates (the update screen).
   Order of use: newest valid copy from GitHub  ->  last copy saved on this PC  ->  the copy bundled with the app.

   SIMPLE (live) UPDATE rules:
     - it is NEVER applied under the user's hands: if it touches the page the user is looking at, it waits until they change page
       (e.g. on Games -> go Home -> come back: the new data is there).  A page it does not touch is updated silently.
     - "apply":"now"  in content.json = important: the app warns "we will move you to Home because of an update", then moves the user to Home and applies it.
     - which pages a change touches is computed here by comparing old and new content:  games -> 'voice',  strings -> 'all'. */
const { app, net } = require('electron');
const path = require('path');
const fs = require('fs');
const { GH_REPO } = require('./updater');

const GH_BRANCH = 'main';
const EVERY = 15 * 60 * 1000;
const bundledFile = path.join(__dirname, '..', 'content.json');
const coversDir = path.join(__dirname, '..', 'renderer', 'img', 'games');
let cacheFile = null, current = null, timer = null, onChange = null;

const txt = (v, max) => String(v == null ? '' : v).replace(/[<>]/g, '').trim().slice(0, max);
const hex = (v) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : null);

function cleanGame(g) {
  if (!g || typeof g !== 'object') return null;
  const id = String(g.id || '');
  if (!/^[a-z0-9]{2,24}$/.test(id) || ['talk', 'chatting', 'other'].includes(id)) return null;
  const n = txt(g.n, 60), ar = txt(g.ar, 60) || n;
  if (!n) return null;
  const c = Array.isArray(g.c) ? g.c.map(hex) : [];
  const steam = Array.isArray(g.steam) ? g.steam.map(Number).filter((x) => Number.isInteger(x) && x > 0).slice(0, 4) : [];
  const epic = txt(g.epic, 60);
  const out = {
    id, n, ar, c: [c[0] || '#6366f1', c[1] || '#0f172a'], e: txt(g.e, 8) || '🎮',
    src: ['s', 'e', 'm'].includes(g.src) ? g.src : 's', r: Math.max(1, Math.min(999, parseInt(g.r, 10) || 99))
  };
  if (steam.length) out.steam = steam;
  if (epic) out.epic = epic;
  if (/^[0-9.]{1,5}[KkMm]$/.test(String(g.k || ''))) out.k = String(g.k).toUpperCase();
  // "loc" / "img" only when that cover file really ships with the app
  if (fs.existsSync(path.join(coversDir, id + '.svg'))) out.loc = 1;
  if (g.img && fs.existsSync(path.join(coversDir, id + '.jpg'))) { out.img = 1; out.loc = 1; }
  if (!out.steam && !out.epic && !out.loc) return null;     // no way to get a picture
  return out;
}
function clean(j) {
  if (!j || typeof j !== 'object' || !Array.isArray(j.games)) return null;
  const seen = new Set(), games = [];
  for (const g of j.games.slice(0, 120)) { const x = cleanGame(g); if (x && !seen.has(x.id)) { seen.add(x.id); games.push(x); } }
  if (games.length < 3) return null;
  const strings = { ar: {}, en: {} };
  for (const l of ['ar', 'en']) {
    const s = j.strings && j.strings[l];
    if (s && typeof s === 'object') for (const k of Object.keys(s).slice(0, 300)) if (/^[A-Za-z0-9_]{1,40}$/.test(k) && typeof s[k] === 'string') strings[l][k] = txt(s[k], 400);
  }
  const apply = j.apply === 'now' ? 'now' : 'next';
  return { rev: Math.max(0, parseInt(j.rev, 10) || 0), apply, games, strings };
}
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { return null; } };

function load() {
  if (current) return current;
  const bundled = clean(readJson(bundledFile)) || { rev: 0, apply: 'next', games: [], strings: { ar: {}, en: {} } };
  cacheFile = path.join(app.getPath('userData'), 'content-cache.json');
  const saved = clean(readJson(cacheFile));
  current = saved && saved.rev > bundled.rev ? saved : bundled;
  return current;
}

const SOURCES = () => [
  `https://raw.githubusercontent.com/${GH_REPO}/${GH_BRANCH}/app/content.json?t=${Date.now()}`,
  `https://cdn.jsdelivr.net/gh/${GH_REPO}@${GH_BRANCH}/app/content.json?t=${Date.now()}`,
  `https://fastly.jsdelivr.net/gh/${GH_REPO}@${GH_BRANCH}/app/content.json?t=${Date.now()}`
];
async function fetchOne(url) {
  const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await net.fetch(url, { signal: ctl.signal, headers: { 'Cache-Control': 'no-cache', 'User-Agent': 'AxForge-Content' } });
    clearTimeout(to);
    if (!r.ok) return null;
    return clean(JSON.parse((await r.text()).replace(/^\uFEFF/, '')));
  } catch (e) { clearTimeout(to); return null; }
}
/* which pages does the difference between two copies touch?  ['voice'] · ['all'] · ['voice','all'] · [] (only the rev changed) */
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function diffPages(a, b) {
  const out = [];
  if (!same(a.games, b.games)) out.push('voice');
  if (!same(a.strings, b.strings)) out.push('all');
  return out;
}
async function refresh() {
  load();
  const all = (await Promise.all(SOURCES().map(fetchOne))).filter(Boolean);
  if (!all.length) return false;
  const best = all.reduce((a, b) => (b.rev > a.rev ? b : a));
  if (best.rev <= current.rev) return false;          // nothing newer (a stale CDN copy can never roll things back)
  const affects = diffPages(current, best);
  current = best;
  try { fs.writeFileSync(cacheFile, JSON.stringify(best)); } catch (e) { /* ignore */ }
  // the page decides WHEN to apply it (see "simple updates" in renderer/js/app.js): { content, affects, apply, rev }
  if (onChange) try { onChange({ content: current, affects, apply: current.apply, rev: current.rev }); } catch (e) { /* ignore */ }
  return true;
}
function start(cb) { onChange = cb; load(); refresh(); timer = setInterval(refresh, EVERY); }
function stop() { clearInterval(timer); timer = null; }
const get = () => load();

module.exports = { start, stop, get, refresh };
