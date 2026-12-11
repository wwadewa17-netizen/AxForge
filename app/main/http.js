'use strict';
// Network layer. All store requests go through Chromium's network stack (session.fetch)
// from the main process: real TLS fingerprint, no CORS, host allow-list, small cache, retry.
const { app, session } = require('electron');

const PARTITION = 'persist:gv-net';
const ALLOWED = new Set([
  'store.steampowered.com',
  'api.steampowered.com',
  'store.epicgames.com',
  'graphql.epicgames.com',
  'store-content.ak.epicgames.com',
  'store-site-backend-static.ak.epicgames.com',
  'store-site-backend-static-ipv4.ak.epicgames.com'
]);

function chromeUA() {
  return 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/' +
    process.versions.chrome + ' Safari/537.36';
}

let ses = null;
function getSession() {
  if (ses) return ses;
  ses = session.fromPartition(PARTITION);
  ses.setUserAgent(chromeUA());
  // Steam age-gate cookies so mature games are not hidden behind a prompt.
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 365;
  [['birthtime', '568022401'], ['lastagecheckage', '1-0-1988'], ['wants_mature_content', '1']].forEach(([name, value]) => {
    ses.cookies.set({ url: 'https://store.steampowered.com', name, value, expirationDate: exp }).catch(() => {});
  });
  return ses;
}

function hostAllowed(u) {
  try { const x = new URL(u); return x.protocol === 'https:' && ALLOWED.has(x.hostname.toLowerCase()); }
  catch (e) { return false; }
}

const cache = new Map();           // url -> {t, v}
const CACHE_MS = 3 * 60 * 1000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function once(url, opts, timeout) {
  const ctl = new AbortController();
  const tm = setTimeout(() => ctl.abort(), timeout);
  try {
    const res = await getSession().fetch(url, Object.assign({ signal: ctl.signal }, opts));
    const text = await res.text();
    return { ok: res.ok, status: res.status, text, type: res.headers.get('content-type') || '' };
  } finally { clearTimeout(tm); }
}

/** request({url, method, body, headers, timeout, noCache}) -> {ok,status,text,type,error?} */
async function request(req) {
  const url = req && req.url;
  if (!hostAllowed(url)) return { ok: false, status: 403, text: '', error: 'blocked host' };
  const method = (req.method || 'GET').toUpperCase();
  const key = method === 'GET' && !req.noCache ? url : null;
  if (key) {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.t < CACHE_MS) return hit.v;
  }
  const headers = Object.assign({
    'Accept': 'application/json, text/plain, */*',
    'Accept-Language': 'en-US,en;q=0.9'
  }, req.headers || {});
  const opts = { method, headers };
  if (method === 'POST') {
    opts.body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {});
    headers['Content-Type'] = 'application/json;charset=UTF-8';
  }
  let last = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await once(url, opts, req.timeout || 25000);
      if (r.status >= 500 && attempt === 0) { await sleep(600); continue; }
      if (key && r.ok) cache.set(key, { t: Date.now(), v: r });
      return r;
    } catch (e) {
      last = e;
      if (attempt === 0) await sleep(600);
    }
  }
  return { ok: false, status: 0, text: '', error: (last && (last.name === 'AbortError' ? 'timeout' : last.message)) || 'network error' };
}

module.exports = { request, hostAllowed, getSession, chromeUA, ALLOWED };
