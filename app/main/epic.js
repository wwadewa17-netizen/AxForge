'use strict';
// Epic Games integration.
// Epic's public GraphQL endpoint rejects plain server-side requests (HTTP 404/403), so the search runs
// through several strategies, the first one executing *inside* a hidden store.epicgames.com page
// (same origin, real browser cookies). Free-games feed is cached on disk and refreshed in the background.
const { app, BrowserWindow, Notification } = require('electron');
const fs = require('fs');
const path = require('path');
const http = require('./http');
const settings = require('./settings');

const STORE = 'https://store.epicgames.com';
const FREE_URL = 'https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=en-US&country=US&allowCountries=US';
const GQL = STORE + '/graphql';
const CATEGORY = 'games/edition/base|bundles/games|editors';
const PROMO_FIELDS = 'promotions(category:$category){promotionalOffers{promotionalOffers{startDate endDate discountSetting{discountType discountPercentage}}}upcomingPromotionalOffers{promotionalOffers{startDate endDate discountSetting{discountType discountPercentage}}}}';
const EPIC_Q_BASE = 'query searchStoreQuery($allowCountries:String,$category:String,$count:Int,$country:String!,$keywords:String,$locale:String,$sortBy:String,$sortDir:String,$start:Int,$freeGame:Boolean,$onSale:Boolean,$withPrice:Boolean=false){Catalog{searchStore(allowCountries:$allowCountries,category:$category,count:$count,country:$country,keywords:$keywords,locale:$locale,sortBy:$sortBy,sortDir:$sortDir,start:$start,freeGame:$freeGame,onSale:$onSale){elements{title id namespace description keyImages{type url}seller{name}__PROMO__productSlug urlSlug offerMappings{pageSlug pageType}catalogNs{mappings(pageType:"productHome"){pageSlug pageType}}price(country:$country)@include(if:$withPrice){totalPrice{discountPrice originalPrice currencyCode currencyInfo{decimals}fmtPrice(locale:$locale){originalPrice discountPrice intermediatePrice}}}}paging{count total}}}}';

const EPIC_Q = EPIC_Q_BASE.replace('__PROMO__', '');
const EPIC_Q_PROMO = EPIC_Q_BASE.replace('__PROMO__', PROMO_FIELDS + ' ');

let bridge = null, bridgeReady = null, idleTimer = null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function touchIdle() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(destroyBridge, 8 * 60 * 1000);
}
function destroyBridge() {
  clearTimeout(idleTimer);
  try { if (bridge && !bridge.isDestroyed()) bridge.destroy(); } catch (e) { /* ignore */ }
  bridge = null; bridgeReady = null;
}

function ensureBridge() {
  touchIdle();
  if (bridge && !bridge.isDestroyed() && bridgeReady) return bridgeReady;
  bridge = new BrowserWindow({
    show: false, width: 1280, height: 900,
    webPreferences: { partition: 'persist:gv-epic', sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false }
  });
  const wc = bridge.webContents;
  wc.setUserAgent(http.chromeUA());
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.session.setPermissionRequestHandler((_w, _p, cb) => cb(false));
  wc.setAudioMuted(true);
  bridgeReady = new Promise((resolve, reject) => {
    const to = setTimeout(() => reject(new Error('store page timeout')), 25000);
    wc.once('did-finish-load', () => { clearTimeout(to); resolve(bridge); });
    wc.once('did-fail-load', (_e, code, desc) => { clearTimeout(to); reject(new Error('store page failed: ' + desc + ' (' + code + ')')); });
    wc.loadURL(STORE + '/en-US/browse').catch((e) => { clearTimeout(to); reject(e); });
  });
  bridgeReady.catch(() => { destroyBridge(); });
  return bridgeReady;
}

async function pageFetch(win, url, init) {
  const code = '(async()=>{const c=new AbortController();const t=setTimeout(()=>c.abort(),20000);' +
    'try{const r=await fetch(' + JSON.stringify(url) + ',Object.assign(' + JSON.stringify(init || {}) + ',{signal:c.signal,credentials:"include"}));' +
    'const text=await r.text();return {status:r.status,text:text};}' +
    'catch(e){return {status:0,error:String(e&&e.message||e)};}finally{clearTimeout(t);}})()';
  return win.webContents.executeJavaScript(code, true);
}

function parseGql(r) {
  if (!r || r.status !== 200 || !r.text) return null;
  try {
    const j = JSON.parse(r.text);
    if (j && j.data && j.data.Catalog && j.data.Catalog.searchStore) return j;
  } catch (e) { /* not json */ }
  return null;
}
function describe(r) {
  if (!r) return 'no response';
  if (r.error) return r.error;
  let extra = '';
  try { const j = JSON.parse(r.text); if (j && j.errors && j.errors[0]) extra = ' - ' + String(j.errors[0].message).slice(0, 90); } catch (e) { /* ignore */ }
  return 'HTTP ' + r.status + extra;
}

// ---- Strategy D: read the rendered browse page (last resort) ----
async function domSearch(vars) {
  const win = await ensureBridge();
  const p = new URLSearchParams();
  if (vars.keywords) p.set('q', vars.keywords);
  p.set('sortBy', String(vars.sortBy || 'relevancy').split(',')[0]);
  p.set('sortDir', 'DESC');
  p.set('count', '40');
  if (vars.freeGame) p.set('priceTier', 'tierFree');
  if (vars.onSale) p.set('onSale', 'true');
  await win.loadURL(STORE + '/en-US/browse?' + p.toString());
  const probe = 'document.querySelectorAll(\'a[href*="/p/"]\').length';
  let n = 0;
  for (let i = 0; i < 30 && n < 1; i++) { await sleep(500); n = await win.webContents.executeJavaScript(probe, true); }
  if (n < 1) throw new Error('no results rendered');
  const items = await win.webContents.executeJavaScript('(' + function () {
    const seen = new Set(), out = [];
    document.querySelectorAll('a[href*="/p/"]').forEach((a) => {
      const m = /\/p\/([^/?#]+)/.exec(a.getAttribute('href') || '');
      if (!m || seen.has(m[1])) return; seen.add(m[1]);
      const img = a.querySelector('img');
      const text = (a.innerText || '').split('\n').map((s) => s.trim()).filter(Boolean);
      let title = a.getAttribute('aria-label') || (img && img.alt) || '';
      title = title.split(',')[0].trim();
      if (!title) title = text.filter((s) => !/^(base game|edition|add-on|free|\$|-\d+%)/i.test(s))[0] || '';
      if (!title) return;
      const joined = text.join(' ');
      const prices = joined.match(/\$\s?\d[\d,]*(\.\d+)?/g) || [];
      const disc = /-(\d+)%/.exec(joined);
      const free = /\bfree\b/i.test(joined) && !prices.length;
      out.push({ slug: m[1], title: title, img: img ? (img.currentSrc || img.src) : '', prices: prices, disc: disc ? '-' + disc[1] + '%' : '', free: free });
    });
    return out;
  }.toString() + ')()', true);
  if (!items.length) throw new Error('no cards parsed');
  return items;
}

async function search(vars, queryOverride) {
  const errors = [];
  const query = queryOverride || EPIC_Q;
  const body = JSON.stringify({ query: query, variables: vars });
  const jsonHeaders = { 'Content-Type': 'application/json;charset=UTF-8', 'Accept': 'application/json' };

  // A) POST from inside the store page
  try {
    const win = await ensureBridge();
    const r = await pageFetch(win, GQL, { method: 'POST', headers: jsonHeaders, body });
    const j = parseGql(r);
    if (j) return { ok: true, via: 'store-page', mode: 'gql', data: j, errors };
    errors.push('page POST: ' + describe(r));
    // B) GET from inside the store page
    const qs = new URLSearchParams({ operationName: 'searchStoreQuery', query: query, variables: JSON.stringify(vars) });
    const r2 = await pageFetch(win, GQL + '?' + qs.toString(), { method: 'GET', headers: { 'Accept': 'application/json' } });
    const j2 = parseGql(r2);
    if (j2) return { ok: true, via: 'store-page-get', mode: 'gql', data: j2, errors };
    errors.push('page GET: ' + describe(r2));
  } catch (e) { errors.push('page: ' + e.message); }

  // C) main-process request (Chromium stack) to both known hosts
  for (const url of [GQL, 'https://graphql.epicgames.com/graphql']) {
    try {
      const r = await http.request({ url, method: 'POST', body, noCache: true, headers: { Origin: STORE, Referer: STORE + '/en-US/browse' } });
      const j = parseGql(r);
      if (j) return { ok: true, via: 'direct', mode: 'gql', data: j, errors };
      errors.push(new URL(url).hostname + ': ' + describe(r));
    } catch (e) { errors.push(url + ': ' + e.message); }
  }

  // D) scrape the rendered browse page
  try {
    const items = await domSearch(vars);
    return { ok: true, via: 'page-scrape', mode: 'dom', items, errors };
  } catch (e) { errors.push('scrape: ' + e.message); }

  return { ok: false, error: errors.join(' | ') || 'failed', errors };
}

// ---- free games feed ----
let freeFile = null;
function cacheFile() { return freeFile || (freeFile = path.join(app.getPath('userData'), 'epic-free-cache.json')); }
function readCache() { try { return JSON.parse(fs.readFileSync(cacheFile(), 'utf8')); } catch (e) { return null; } }
function writeCache(data, via) { try { fs.writeFileSync(cacheFile(), JSON.stringify({ ts: Date.now(), via: via || '', data })); } catch (e) { /* ignore */ } }

function freeUrls(lang) {
  const loc = lang === 'ar' ? 'ar' : 'en-US';
  const q = (l) => '?locale=' + l + '&country=US&allowCountries=US';
  return [
    'https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions' + q(loc),
    'https://store-site-backend-static-ipv4.ak.epicgames.com/freeGamesPromotions' + q('en-US'),
    'https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions' + q('en-US'),
    'https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions'
  ];
}
function validFree(j) {
  const ss = j && j.data && j.data.Catalog && j.data.Catalog.searchStore;
  return !!(ss && Array.isArray(ss.elements));
}
function tryParse(text) { try { const j = JSON.parse(text); return validFree(j) ? j : null; } catch (e) { return null; } }

async function freeGames(force) {
  const c = readCache();
  if (!force && c && Date.now() - c.ts < 10 * 60 * 1000) return { ok: true, data: c.data, cached: true, ts: c.ts, via: c.via };
  const errors = [];
  const done = (j, via) => { writeCache(j, via); return { ok: true, data: j, ts: Date.now(), via }; };
  const urls = freeUrls(settings.get().lang);

  // 1) main process (Chromium network stack)
  for (const url of urls) {
    const r = await http.request({ url, noCache: true });
    if (r.ok) { const j = tryParse(r.text); if (j) return done(j, 'promotions-feed'); errors.push('feed: bad json'); }
    else errors.push('feed: HTTP ' + r.status + (r.error ? ' ' + r.error : ''));
  }
  // 2) from inside the store page (real cookies / same origin)
  try {
    const win = await ensureBridge();
    for (const url of urls.slice(0, 2)) {
      const pr = await pageFetch(win, url, { method: 'GET', headers: { Accept: 'application/json' } });
      const j = pr && pr.status === 200 ? tryParse(pr.text) : null;
      if (j) return done(j, 'store-page');
      errors.push('page: ' + describe(pr));
    }
    // 3) GraphQL search for free games, with promotion dates
    const vars = { allowCountries: 'US', category: CATEGORY, count: 80, country: 'US', locale: 'en-US', sortBy: 'effectiveDate', sortDir: 'DESC', start: 0, freeGame: true, withPrice: true };
    const g = await search(vars, EPIC_Q_PROMO);
    if (g && g.ok && g.mode === 'gql') return done(g.data, 'graphql-free');
    if (g && g.errors) errors.push('gql: ' + g.errors.slice(-1)[0]);
  } catch (e) { errors.push('page: ' + e.message); }

  if (c) return { ok: true, data: c.data, cached: true, stale: true, ts: c.ts, errors };
  return { ok: false, error: errors.slice(-4).join(' | ') };
}

// ---- games on sale (discounts, with promotion dates) ----
let dealsFile = null;
function dealsCache() { return dealsFile || (dealsFile = path.join(app.getPath('userData'), 'epic-deals-cache.json')); }
function readDeals() { try { return JSON.parse(fs.readFileSync(dealsCache(), 'utf8')); } catch (e) { return null; } }
async function deals(force) {
  const c = readDeals();
  if (!force && c && Date.now() - c.ts < 10 * 60 * 1000) return { ok: true, data: c.data, cached: true, ts: c.ts, via: c.via };
  const vars = { allowCountries: 'US', category: CATEGORY, count: 80, country: 'US', locale: 'en-US', sortBy: 'relevancy,viewableDate', sortDir: 'DESC,DESC', start: 0, onSale: true, withPrice: true };
  let err = '';
  try {
    const g = await search(vars, EPIC_Q_PROMO);
    if (g && g.ok && g.mode === 'gql') {
      try { fs.writeFileSync(dealsCache(), JSON.stringify({ ts: Date.now(), via: g.via, data: g.data })); } catch (e) { /* ignore */ }
      return { ok: true, data: g.data, ts: Date.now(), via: g.via };
    }
    err = (g && g.error) || 'no graphql result';
  } catch (e) { err = e.message; }
  if (c) return { ok: true, data: c.data, cached: true, stale: true, ts: c.ts, via: c.via };
  return { ok: false, error: err };
}

// ---- background notifications for new free games ----
const MSG = {
  ar: { title: 'لعبة مجانية جديدة على Epic Games', many: 'متوفرة الآن مجانًا:' },
  en: { title: 'New free game on Epic Games', many: 'Free to claim now:' }
};
function currentFree(json) {
  const els = (((json || {}).data || {}).Catalog || {}).searchStore;
  const list = (els && els.elements) || [];
  const now = Date.now();
  return list.filter((el) => {
    const groups = (el.promotions && el.promotions.promotionalOffers) || [];
    return groups.some((g) => (g.promotionalOffers || []).some((o) =>
      (!o.discountSetting || Number(o.discountSetting.discountPercentage) === 0) &&
      new Date(o.startDate).getTime() <= now && new Date(o.endDate).getTime() > now));
  });
}
async function checkAndNotify(onClick) {
  const s = settings.get();
  if (!s.notifyFree) return;
  const r = await freeGames(true).catch(() => null);
  if (!r || !r.ok || r.stale) return;
  const now = currentFree(r.data);
  const known = new Set(s.notified || []);
  const fresh = now.filter((el) => !known.has(el.id));
  if (!fresh.length) return;
  settings.set({ notified: Array.from(new Set(now.map((e) => e.id).concat(Array.from(known)))).slice(-60) });
  if (!known.size && !s.firstNotifyDone) { settings.set({ firstNotifyDone: true }); return; } // don't spam on first run
  if (!Notification.isSupported()) return;
  const m = MSG[s.lang] || MSG.ar;
  const n = new Notification({
    title: fresh.length === 1 ? m.title : m.many,
    body: fresh.map((e) => e.title).join(' • '),
    icon: path.join(__dirname, '..', 'build', 'icon.png')
  });
  n.on('click', () => onClick && onClick());
  n.show();
}
let sched = null;
function startScheduler(onClick) {
  setTimeout(() => checkAndNotify(onClick).catch(() => {}), 25000);
  sched = setInterval(() => checkAndNotify(onClick).catch(() => {}), 3 * 60 * 60 * 1000);
}
function stop() { clearInterval(sched); destroyBridge(); }

module.exports = { search, freeGames, deals, startScheduler, stop, destroyBridge };
