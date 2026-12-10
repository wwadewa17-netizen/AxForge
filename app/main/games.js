'use strict';
/* Voice-lobby game list.
   The list ships inside the app (app/games.json) and changes only with a new version.
   Each entry is validated here; a game that has no picture (no Steam id, no Epic name, no bundled cover) is dropped. */
const path = require('path');
const fs = require('fs');

const file = path.join(__dirname, '..', 'games.json');
const coversDir = path.join(__dirname, '..', 'renderer', 'img', 'games');
let cache = null;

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
  if (fs.existsSync(path.join(coversDir, id + '.svg'))) out.loc = 1;
  if (g.img && fs.existsSync(path.join(coversDir, id + '.jpg'))) { out.img = 1; out.loc = 1; }
  if (!out.steam && !out.epic && !out.loc) return null;
  return out;
}

function get() {
  if (cache) return cache;
  let raw = null;
  try { raw = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); } catch (e) { /* fall through to an empty list */ }
  const seen = new Set(), games = [];
  for (const g of (raw && Array.isArray(raw.games) ? raw.games : []).slice(0, 120)) {
    const x = cleanGame(g);
    if (x && !seen.has(x.id)) { seen.add(x.id); games.push(x); }
  }
  cache = games;
  return cache;
}

module.exports = { get };
