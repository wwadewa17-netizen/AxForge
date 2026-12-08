'use strict';
/*
 * AxForge Voice Server 1.2
 * - one lobby for every game (fortnite, rocketleague, ...): each game has its own list of voice rooms
 * - rooms are PUBLIC (anyone can enter) or PRIVATE (the creator sets a code, only people who know it can enter)
 * - room size chosen by the creator (2..MAX_ROOM), owner can kick, mic / deafen state is shared with the room
 * - WebRTC signaling relay (audio travels peer-to-peer between players, NOT through this server)
 *
 * env: PORT (8787) · MAX_PER_IP (12) · TRUST_PROXY=1 (read x-forwarded-for) ·
 *      TURN_URL / TURN_USER / TURN_PASS (your own TURN for strict NATs) · NO_PUBLIC_TURN=1 · ICE_JSON (full override)
 */
const http = require('http');
const crypto = require('crypto');
const { WebSocketServer } = require('./vendor/ws');

const VERSION = '1.2.0';
const PORT = +process.env.PORT || 8787;
const MAX_PER_IP = +process.env.MAX_PER_IP || 12;
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const MAX_ROOM = 10;           // WebRTC mesh (audio only): every member connects to every other one
const DEF_ROOM = 5;
const MAX_ROOMS = 2000;

/* STUN finds the direct route between two players. TURN is the relay used when a strict network blocks it:
   your own (TURN_URL...) goes first, then a free public relay as a best-effort fallback (NO_PUBLIC_TURN=1 removes it). */
function iceServers() {
  if (process.env.ICE_JSON) { try { return JSON.parse(process.env.ICE_JSON); } catch (e) { /* fall through */ } }
  const s = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
  if (process.env.TURN_URL) s.push({ urls: process.env.TURN_URL.split(','), username: process.env.TURN_USER || '', credential: process.env.TURN_PASS || '' });
  else if (process.env.NO_PUBLIC_TURN !== '1') {
    s.push({ urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turn:openrelay.metered.ca:443?transport=tcp'], username: 'openrelayproject', credential: 'openrelayproject' });
  }
  return s;
}

const clients = new Map();   // id -> client
const rooms = new Map();     // id -> room
const perIp = new Map();
let dirty = true;

const rid = (n = 10) => crypto.randomBytes(n).toString('hex').slice(0, n);
const strip = (s) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim();
const cleanName = (s) => strip(s).slice(0, 22) || ('Player' + Math.floor(1000 + Math.random() * 9000));
const cleanGame = (s) => { s = String(s || '').toLowerCase(); return /^[a-z0-9_-]{1,32}$/.test(s) ? s : null; };
const cleanRoomName = (s) => strip(s).slice(0, 32);
const cleanCode = (s) => String(s == null ? '' : s).replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 12);
const validCode = (s) => s.length >= 4 && s.length <= 12;
const cleanMax = (n) => Math.max(2, Math.min(MAX_ROOM, parseInt(n, 10) || DEF_ROOM));

function safeEq(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function send(c, obj) {
  if (c && c.ws.readyState === 1) { try { c.ws.send(JSON.stringify(obj)); } catch (e) { /* ignore */ } }
}
function sendRoom(room, obj, exceptId) {
  if (!room) return;
  for (const id of room.members) if (id !== exceptId) send(clients.get(id), obj);
}
const cleanState = (s) => { s = s && typeof s === 'object' ? s : {}; return { muted: !!s.muted, deafened: !!s.deafened, noMic: !!s.noMic }; };
const peerView = (c) => ({ id: c.id, name: c.name, state: c.state });
const roomView = (r, mine) => {
  const v = {
    id: r.id, game: r.game, name: r.name, max: r.max, n: r.members.size, owner: r.owner,
    private: !!r.code,
    members: [...r.members].slice(0, 4).map((id) => { const c = clients.get(id); return c ? c.name : null; }).filter(Boolean)
  };
  if (mine && r.code) v.code = r.code;        // the code is only ever shown to people already inside
  return v;
};

function createRoom(c, { game, name, max, code }) {
  if (rooms.size >= MAX_ROOMS) return null;
  const room = { id: rid(10), game, name, max: cleanMax(max), code: code || '', owner: c.id, members: new Set(), created: Date.now(), banned: new Map() };
  rooms.set(room.id, room);
  return room;
}

function joinRoom(c, room) {
  if (c.room === room.id) return true;
  const ban = room.banned.get(c.id);
  if (ban && ban > Date.now()) { send(c, { t: 'error', code: 'banned' }); return false; }
  if (room.members.size >= room.max) { send(c, { t: 'error', code: 'room_full' }); return false; }
  leaveRoom(c, true);
  const others = [...room.members].map((id) => clients.get(id)).filter(Boolean);
  room.members.add(c.id); c.room = room.id; c.state = cleanState({});
  send(c, { t: 'joined', room: roomView(room, true), you: c.id, peers: others.map(peerView) });
  sendRoom(room, { t: 'peer-joined', peer: peerView(c), n: room.members.size }, c.id);
  dirty = true;
  return true;
}

function leaveRoom(c, silent) {
  const room = rooms.get(c.room);
  c.room = null;
  if (!room) return;
  room.members.delete(c.id);
  if (!silent) send(c, { t: 'left' });
  if (!room.members.size) rooms.delete(room.id);
  else {
    if (room.owner === c.id) room.owner = room.members.values().next().value;
    sendRoom(room, { t: 'peer-left', id: c.id, owner: room.owner });
  }
  dirty = true;
}

function stats() {
  const g = {}; let players = 0;
  for (const r of rooms.values()) {
    const e = g[r.game] || (g[r.game] = { p: 0, r: 0 });
    e.p += r.members.size; e.r++; players += r.members.size;
  }
  return { g, players, online: clients.size };
}
function listRooms(game) {
  return [...rooms.values()].filter((r) => r.game === game)
    .sort((a, b) => ((a.members.size >= a.max) - (b.members.size >= b.max)) || b.members.size - a.members.size || b.created - a.created)
    .slice(0, 100).map((r) => roomView(r));
}

/* ---------------- http + ws ---------------- */
const server = http.createServer((req, res) => {
  if (req.url === '/health' || req.url === '/') {
    const s = stats();
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-origin': '*' });
    return res.end(JSON.stringify({ ok: true, name: 'axforge-voice', version: VERSION, online: s.online, inVoice: s.players, rooms: rooms.size }));
  }
  res.writeHead(404); res.end();
});
const wss = new WebSocketServer({ server, maxPayload: 64 * 1024 });

wss.on('connection', (ws, req) => {
  let ip = req.socket.remoteAddress || '?';
  if (TRUST_PROXY && req.headers['x-forwarded-for']) ip = String(req.headers['x-forwarded-for']).split(',')[0].trim();
  const n = (perIp.get(ip) || 0) + 1;
  if (n > MAX_PER_IP) { ws.close(1013, 'too many connections'); return; }
  perIp.set(ip, n);

  const c = { id: rid(10), ws, ip, name: cleanName(''), room: null, watch: null, state: cleanState({}), alive: true, tokens: 200, ts: Date.now(), badCode: [] };
  clients.set(c.id, c); dirty = true;
  ws.on('pong', () => { c.alive = true; });
  send(c, { t: 'welcome', id: c.id, v: VERSION, ice: iceServers(), maxRoom: MAX_ROOM, stats: stats() });

  ws.on('message', (raw) => {
    const now = Date.now();
    c.tokens = Math.min(200, c.tokens + (now - c.ts) * 0.06); c.ts = now;   // ~60 msgs/s refill, burst 200
    if (--c.tokens < 0) { send(c, { t: 'error', code: 'rate' }); return; }
    let m; try { m = JSON.parse(raw.toString()); } catch (e) { return; }
    if (!m || typeof m.t !== 'string') return;

    switch (m.t) {
      case 'hello': {
        c.name = cleanName(m.name);
        if (c.room) sendRoom(rooms.get(c.room), { t: 'peer-name', id: c.id, name: c.name }, c.id);
        dirty = true; break;
      }
      case 'watch': {
        c.watch = cleanGame(m.game);
        if (c.watch) send(c, { t: 'rooms', game: c.watch, rooms: listRooms(c.watch) });
        break;
      }
      case 'create': {
        const game = cleanGame(m.game); if (!game) return;
        let code = '';
        if (m.private) {
          code = cleanCode(m.code);
          if (!validCode(code)) return send(c, { t: 'error', code: 'bad_code_format' });
          for (const r of rooms.values()) if (r.game === game && r.code === code) return send(c, { t: 'error', code: 'code_taken' });
        }
        const room = createRoom(c, { game, name: cleanRoomName(m.name) || (c.name + '’s room'), max: m.max, code });
        if (!room) return send(c, { t: 'error', code: 'busy' });
        joinRoom(c, room); break;
      }
      case 'join': {
        let room = null;
        const needCheck = () => {
          c.badCode = c.badCode.filter((x) => now - x < 60000);
          return c.badCode.length >= 6;
        };
        if (typeof m.code === 'string' && !m.room) {                  // join by code (inside a game page)
          const game = cleanGame(m.game), code = cleanCode(m.code);
          if (needCheck()) return send(c, { t: 'error', code: 'rate' });
          for (const r of rooms.values()) if (r.code && r.game === game && safeEq(r.code, code)) { room = r; break; }
          if (!room) { c.badCode.push(now); return send(c, { t: 'error', code: 'bad_code' }); }
        } else if (typeof m.room === 'string') {
          room = rooms.get(m.room);
          if (!room) return send(c, { t: 'error', code: 'not_found' });
          if (room.code) {                                              // private: the code is required
            if (needCheck()) return send(c, { t: 'error', code: 'rate' });
            const given = cleanCode(m.code);
            if (!given) return send(c, { t: 'error', code: 'need_code', room: room.id });
            if (!safeEq(room.code, given)) { c.badCode.push(now); return send(c, { t: 'error', code: 'bad_code', room: room.id }); }
          }
        } else return;
        joinRoom(c, room); break;
      }
      case 'ping': send(c, { t: 'pong', ts: +m.ts || 0 }); break;
      case 'leave': leaveRoom(c); break;
      case 'state': {
        if (!c.room) return;
        c.state = cleanState(m.state);
        sendRoom(rooms.get(c.room), { t: 'peer-state', id: c.id, state: c.state }, c.id); break;
      }
      case 'kick': {
        const room = rooms.get(c.room); const target = clients.get(String(m.id || ''));
        if (!room || room.owner !== c.id || !target || target.id === c.id || target.room !== room.id) return;
        room.banned.set(target.id, Date.now() + 10 * 60 * 1000);
        send(target, { t: 'kicked' }); leaveRoom(target, true); break;
      }
      case 'signal': {
        const room = rooms.get(c.room); const to = clients.get(String(m.to || ''));
        if (!room || !to || to.room !== c.room || !m.data || typeof m.data !== 'object') return;
        send(to, { t: 'signal', from: c.id, data: m.data }); break;
      }
      default: break;
    }
  });

  ws.on('close', () => {
    leaveRoom(c, true); clients.delete(c.id); dirty = true;
    const k = (perIp.get(ip) || 1) - 1; if (k <= 0) perIp.delete(ip); else perIp.set(ip, k);
  });
  ws.on('error', () => { /* handled by close */ });
});

/* push counters / room lists at most every 1.2 s, only when something changed */
setInterval(() => {
  if (!dirty) return; dirty = false;
  const s = stats(); const cache = new Map();
  for (const c of clients.values()) {
    send(c, { t: 'stats', stats: s });
    if (c.watch) {
      if (!cache.has(c.watch)) cache.set(c.watch, listRooms(c.watch));
      send(c, { t: 'rooms', game: c.watch, rooms: cache.get(c.watch) });
    }
  }
}, 1200);
/* heartbeat: drop dead sockets */
setInterval(() => {
  for (const c of clients.values()) {
    if (!c.alive) { try { c.ws.terminate(); } catch (e) { /* ignore */ } continue; }
    c.alive = false; try { c.ws.ping(); } catch (e) { /* ignore */ }
  }
}, 25000);

if (require.main === module) server.listen(PORT, () => console.log('AxForge voice server ' + VERSION + ' listening on :' + PORT));
module.exports = { server, wss };
