'use strict';
// Tiny persistent JSON settings store (userData/settings.json).
const { app } = require('electron');
const fs = require('fs');
const path = require('path');

const DEFAULTS = {
  theme: 'dark',
  bgHue: null,
  lang: 'ar',
  sound: { enabled: true, volume: 0.6, hover: true },
  voice: { server: '', name: '', micId: '', outId: '', noise: true, echo: true, agc: true },
  audio: { migrated: false, micId: '', outId: '', echo: true, noise: true, agc: true, voiceOnly: false, gate: true, gateAuto: true, gateThr: -50, leveler: true, micGain: 100, monitor: false, outVol: 100, peerVol: {}, profile: 'balanced' },
  notifyFree: true,
  notifyNew: true,
  analytics: true,
  seenNew: [],
  autoUpdate: true,
  closeToTray: false,
  bounds: { width: 1360, height: 860 },
  maximized: false,
  notified: []
};

let file = null;
let data = null;
let timer = null;

function merge(base, patch) {
  const out = Array.isArray(base) ? base.slice() : Object.assign({}, base);
  for (const k of Object.keys(patch || {})) {
    const v = patch[k];
    if (v && typeof v === 'object' && !Array.isArray(v) && base && typeof base[k] === 'object' && !Array.isArray(base[k])) out[k] = merge(base[k], v);
    else out[k] = v;
  }
  return out;
}

function load() {
  if (data) return data;
  file = path.join(app.getPath('userData'), 'settings.json');
  try { data = merge(DEFAULTS, JSON.parse(fs.readFileSync(file, 'utf8'))); }
  catch (e) { data = merge(DEFAULTS, require('./updater').firstRunPrefs()); }   // first run: language + theme chosen in Setup
  return data;
}

function flush() {
  clearTimeout(timer); timer = null;
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(data, null, 2)); } catch (e) { /* ignore */ }
}

function get() { return load(); }

function set(patch) {
  load();
  data = merge(data, patch || {});
  clearTimeout(timer);
  timer = setTimeout(flush, 400);
  return data;
}

module.exports = { get, set, flush };
