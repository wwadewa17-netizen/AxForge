'use strict';
// Steam free-game notifications. Every 3 hours (while AxForge is running) it reads Steam's own
// specials feed and shows a notification for games that just became free to keep (100% off).
// Uses the same switch as Epic (Settings -> notifyFree). The first check only remembers what exists.
const { Notification } = require('electron');
const path = require('path');
const http = require('./http');
const settings = require('./settings');

const EVERY = 3 * 60 * 60 * 1000;
const FEED = 'https://store.steampowered.com/api/featuredcategories?cc=us&l=english';
const MSG = {
  ar: { one: 'لعبة مجانية جديدة على Steam', many: 'ألعاب مجانية الآن على Steam' },
  en: { one: 'New free game on Steam', many: 'Free to keep on Steam now' }
};

async function fetchFree() {
  const r = await http.request({ url: FEED, noCache: true });
  if (!r || !r.ok) return null;
  let j; try { j = JSON.parse(r.text); } catch (e) { return null; }
  const items = (((j || {}).specials || {}).items) || [];
  const now = Math.floor(Date.now() / 1000);
  return items.filter((x) => x && x.id != null && x.name && x.discounted && Number(x.final_price) === 0 && Number(x.original_price) > 0 &&
    (!x.discount_expiration || x.discount_expiration > now)).map((x) => ({ id: String(x.id), title: String(x.name) }));
}

async function check(onClick) {
  const s = settings.get();
  if (!s.notifyFree) return;
  const list = await fetchFree().catch(() => null);
  if (!list) return;
  const known = new Set(s.steamFreeSeen || []);
  const fresh = list.filter((g) => !known.has(g.id));
  if (!fresh.length) return;
  const first = !s.steamFreeInit;
  settings.set({ steamFreeInit: true, steamFreeSeen: Array.from(new Set(list.map((g) => g.id).concat(Array.from(known)))).slice(0, 80) });
  if (first || !Notification.isSupported()) return;           // first run: just remember (no spam)
  const m = MSG[s.lang] || MSG.ar;
  const n = new Notification({ title: fresh.length === 1 ? m.one : m.many, body: fresh.map((g) => g.title).join(' • '), icon: path.join(__dirname, '..', 'build', 'icon.png') });
  n.on('click', () => onClick && onClick());
  n.show();
}

let timer = null, first = null;
function start(onClick) {
  first = setTimeout(() => check(onClick).catch(() => {}), 40 * 1000);
  timer = setInterval(() => check(onClick).catch(() => {}), EVERY);
}
function stop() { clearTimeout(first); clearInterval(timer); }
module.exports = { start, stop, check, fetchFree };
