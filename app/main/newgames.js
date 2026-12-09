'use strict';
// New-game notifications. While AxForge is running (open, minimised, or in the tray / Task Manager) it checks Steam's
// "popular new releases" list every 30 minutes and shows a Windows notification for games it has not announced yet.
// Turn it on/off in Settings -> App (setting: notifyNew). The first check only remembers what exists (no spam).
const { Notification } = require('electron');
const path = require('path');
const http = require('./http');
const settings = require('./settings');

const EVERY = 30 * 60 * 1000;
const URL = 'https://store.steampowered.com/search/results/?query&start=0&count=40&infinite=1&category1=998&cc=us&l=english&filter=popularnew&snr=1_7_7_151_7';
const MSG = {
  ar: { one: 'لعبة جديدة نزلت', many: 'ألعاب جديدة نزلت', more: (n) => ' و' + n + ' أخرى' },
  en: { one: 'New game released', many: 'New games released', more: (n) => ' +' + n + ' more' }
};
const decode = (s) => String(s || '').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&trade;|&reg;/g, '').trim();

async function fetchNew() {
  const r = await http.request({ url: URL, noCache: true });
  if (!r || !r.ok) return null;
  let j; try { j = JSON.parse(r.text); } catch (e) { return null; }
  const html = String((j && j.results_html) || '');
  const out = [];
  const rows = html.split(/<a\b/).slice(1);
  for (const row of rows) {
    const id = (/data-ds-appid="(\d+)"/.exec(row) || [])[1];
    const title = decode((/<span class="title">([^<]+)<\/span>/.exec(row) || [])[1]);
    if (id && title && !out.some((x) => x.id === id)) out.push({ id, title });
  }
  return out;
}

async function check(onClick) {
  const s = settings.get();
  if (s.notifyNew === false) return;
  const list = await fetchNew().catch(() => null);
  if (!list || !list.length) return;
  const known = new Set(s.seenNew || []);
  const fresh = list.filter((g) => !known.has(g.id));
  if (!fresh.length) return;
  const first = !known.size;
  settings.set({ seenNew: Array.from(new Set(fresh.map((g) => g.id).concat(Array.from(known)))).slice(0, 400) });
  if (first || !Notification.isSupported()) return;             // first run: just remember the list
  const m = MSG[s.lang] || MSG.ar;
  const shown = fresh.slice(0, 3).map((g) => g.title).join(' • ') + (fresh.length > 3 ? m.more(fresh.length - 3) : '');
  const n = new Notification({ title: fresh.length === 1 ? m.one : m.many, body: shown, icon: path.join(__dirname, '..', 'build', 'icon.png') });
  n.on('click', () => onClick && onClick());
  n.show();
}

let timer = null, first = null;
function start(onClick) {
  first = setTimeout(() => check(onClick).catch(() => {}), 45 * 1000);
  timer = setInterval(() => check(onClick).catch(() => {}), EVERY);
}
function stop() { clearTimeout(first); clearInterval(timer); }
module.exports = { start, stop, check };
