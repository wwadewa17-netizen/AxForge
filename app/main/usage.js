'use strict';
// Open / close reports to the owner's Discord webhook (requested by the owner).
// Sends ONLY: event (open / close / first install), app version, OS, language, session length and a random
// anonymous install id. No IP is read by the app, no username, no computer name, no files.
// Users can switch it off in Settings -> App (setting: usageReport).
const { net } = require('electron');
const crypto = require('crypto');
const os = require('os');
const settings = require('./settings');
const updater = require('./updater');

const HOOK = 'https://discord.com/api/webhooks/1490129896419102910/owzhN5jeIaTxKxKom2Ue83-6JaJkdyfLhYLnK_s9iirx9kyMbrIgJf5pE4bMmeg_7_5A';
const STARTED = Date.now();
const COLORS = { open: 0x34d399, first: 0x60a5fa, close: 0xfb7185 };
const TITLES = { open: '🟢 Someone opened AxForge', first: '🆕 New install — first launch', close: '🔴 Someone closed AxForge' };

function installId() {
  let id = settings.get().installId;
  if (!id) { id = crypto.randomBytes(4).toString('hex'); settings.set({ installId: id }); }
  return id;
}
const dur = (ms) => { const m = Math.round(ms / 60000); return m < 1 ? '< 1 min' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; };

async function send(kind, first) {
  const s = settings.get();
  if (s.usageReport === false) return;
  const fields = [
    { name: 'Version', value: String(updater.APP_VERSION), inline: true },
    { name: 'System', value: os.platform() + ' ' + os.arch(), inline: true },
    { name: 'Language', value: String(s.lang || ''), inline: true }
  ];
  if (kind === 'close') fields.push({ name: 'Session', value: dur(Date.now() - STARTED), inline: true });
  const body = { username: 'AxForge', embeds: [{ title: TITLES[first ? 'first' : kind], color: COLORS[first ? 'first' : kind], fields, footer: { text: 'Install ' + installId() }, timestamp: new Date().toISOString() }] };
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 4000);
  try {
    await net.fetch(HOOK, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal });
  } catch (e) { /* offline: ignore */ } finally { clearTimeout(tm); }
}

function opened() {
  const first = !settings.get().installId;
  installId();
  return send('open', first);
}
let closing = false;
/** call from before-quit; resolves when the report is sent (max ~4 s) */
function closed() { if (closing) return Promise.resolve(); closing = true; return send('close'); }

module.exports = { opened, closed };
