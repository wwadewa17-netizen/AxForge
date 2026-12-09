'use strict';
/*
 * AxForge Voice Server 1.2 - Cloudflare Workers edition (same protocol as app/server/server.js)
 * One Durable Object ("the lobby") holds every room, so all players see the same list.
 * Audio never touches this server: it only relays WebRTC signaling (players talk peer-to-peer).
 * Free plan friendly: no sleeping, no credit card. If a daily free limit is ever hit it just pauses until 00:00 UTC.
 *
 * optional variables (wrangler.toml [vars] or dashboard): TURN_URL / TURN_USER / TURN_PASS · NO_PUBLIC_TURN=1 · ICE_JSON · MAX_PER_IP
 */
const VERSION = '1.2';
const MAX_ROOM = 10;
const DEF_ROOM = 5;
const MAX_ROOMS = 2000;
const DEAD_AFTER = 45000;          // a player that sent nothing for this long is dropped (the app pings every 5 s)

function iceServers(env) {
  if (env.ICE_JSON) { try { return JSON.parse(env.ICE_JSON); } catch (e) { /* fall through */ } }
  const s = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
  if (env.TURN_URL) s.push({ urls: String(env.TURN_URL).split(','), username: env.TURN_USER || '', credential: env.TURN_PASS || '' });
  else if (env.NO_PUBLIC_TURN !== '1') {
    s.push({ urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turn:openrelay.metered.ca:443?transport=tcp'], username: 'openrelayproject', credential: 'openrelayproject' });
  }
  return s;
}

const CORS = { 'access-control-allow-origin': '*', 'cache-control': 'no-store' };

export default {
  async fetch(request, env) {
    const stub = env.LOBBY.get(env.LOBBY.idFromName('main'));
    return stub.fetch(request);
  }
};

const hex = (n) => { const b = new Uint8Array(n); crypto.getRandomValues(b); return [...b].map((x) => (x & 15).toString(16)).join(''); };
const rid = (n = 10) => hex(n);
const strip = (s) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim();
const cleanName = (s) => strip(s).slice(0, 22) || ('Player' + Math.floor(1000 + Math.random() * 9000));
const cleanGame = (s) => { s = String(s || '').toLowerCase(); return /^[a-z0-9_-]{1,32}$/.test(s) ? s : null; };
const cleanRoomName = (s) => strip(s).slice(0, 32);
const cleanCode = (s) => String(s == null ? '' : s).replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 12);
const validCode = (s) => s.length >= 4 && s.length <= 12;
const cleanMax = (n) => Math.max(2, Math.min(MAX_ROOM, parseInt(n, 10) || DEF_ROOM));
const cleanState = (s) => { s = s && typeof s === 'object' ? s : {}; return { muted: !!s.muted, deafened: !!s.deafened, noMic: !!s.noMic }; };
function safeEq(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export class VoiceLobby {
  constructor(state, env) {
    this.env = env;
    this.clients = new Map();   // id -> client
    this.rooms = new Map();     // id -> room
    this.perIp = new Map();
    this.dirty = true;
    this.maxPerIp = +env.MAX_PER_IP || 12;
    this.timer = null;
  }

  /* ---------------- helpers ---------------- */
  send(c, obj) {
    if (c && c.ws.readyState === 1) { try { c.ws.send(JSON.stringify(obj)); } catch (e) { /* ignore */ } }
  }
  sendRoom(room, obj, exceptId) {
    if (!room) return;
    for (const id of room.members) if (id !== exceptId) this.send(this.clients.get(id), obj);
  }
  peerView(c) { return { id: c.id, name: c.name, state: c.state }; }
  roomView(r, mine) {
    const v = {
      id: r.id, game: r.game, name: r.name, max: r.max, n: r.members.size, owner: r.owner,
      private: !!r.code,
      members: [...r.members].slice(0, 4).map((id) => { const c = this.clients.get(id); return c ? c.name : null; }).filter(Boolean)
    };
    if (mine && r.code) v.code = r.code;
    return v;
  }
  stats() {
    const g = {}; let players = 0;
    for (const r of this.rooms.values()) {
      const e = g[r.game] || (g[r.game] = { p: 0, r: 0 });
      e.p += r.members.size; e.r++; players += r.members.size;
    }
    return { g, players, online: this.clients.size };
  }
  listRooms(game) {
    return [...this.rooms.values()].filter((r) => r.game === game)
      .sort((a, b) => ((a.members.size >= a.max) - (b.members.size >= b.max)) || b.members.size - a.members.size || b.created - a.created)
      .slice(0, 100).map((r) => this.roomView(r));
  }

  createRoom(c, { game, name, max, code }) {
    if (this.rooms.size >= MAX_ROOMS) return null;
    const room = { id: rid(10), game, name, max: cleanMax(max), code: code || '', owner: c.id, members: new Set(), created: Date.now(), banned: new Map() };
    this.rooms.set(room.id, room);
    return room;
  }
  joinRoom(c, room) {
    if (c.room === room.id) return true;
    const ban = room.banned.get(c.id);
    if (ban && ban > Date.now()) { this.send(c, { t: 'error', code: 'banned' }); return false; }
    if (room.members.size >= room.max) { this.send(c, { t: 'error', code: 'room_full' }); return false; }
    this.leaveRoom(c, true);
    const others = [...room.members].map((id) => this.clients.get(id)).filter(Boolean);
    room.members.add(c.id); c.room = room.id; c.state = cleanState({});
    this.send(c, { t: 'joined', room: this.roomView(room, true), you: c.id, peers: others.map((o) => this.peerView(o)) });
    this.sendRoom(room, { t: 'peer-joined', peer: this.peerView(c), n: room.members.size }, c.id);
    this.dirty = true;
    return true;
  }
  leaveRoom(c, silent) {
    const room = this.rooms.get(c.room);
    c.room = null;
    if (!room) return;
    room.members.delete(c.id);
    if (!silent) this.send(c, { t: 'left' });
    if (!room.members.size) this.rooms.delete(room.id);
    else {
      if (room.owner === c.id) room.owner = room.members.values().next().value;
      this.sendRoom(room, { t: 'peer-left', id: c.id, owner: room.owner });
    }
    this.dirty = true;
  }
  drop(c) {
    if (!this.clients.has(c.id)) return;
    this.leaveRoom(c, true); this.clients.delete(c.id); this.dirty = true;
    const k = (this.perIp.get(c.ip) || 1) - 1; if (k <= 0) this.perIp.delete(c.ip); else this.perIp.set(c.ip, k);
    try { c.ws.close(1000, 'bye'); } catch (e) { /* ignore */ }
  }

  /* push counters / room lists at most every 1.2 s (only when something changed) + drop silent players */
  startTimer() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      const now = Date.now();
      for (const c of [...this.clients.values()]) if (now - c.seen > DEAD_AFTER) this.drop(c);
      if (!this.clients.size) { clearInterval(this.timer); this.timer = null; return; }
      if (!this.dirty) return;
      this.dirty = false;
      const s = this.stats(); const cache = new Map();
      for (const c of this.clients.values()) {
        this.send(c, { t: 'stats', stats: s });
        if (c.watch) {
          if (!cache.has(c.watch)) cache.set(c.watch, this.listRooms(c.watch));
          this.send(c, { t: 'rooms', game: c.watch, rooms: cache.get(c.watch) });
        }
      }
    }, 1200);
  }

  /* ---------------- http + websocket ---------------- */
  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') {
      const url = new URL(request.url);
      if (url.pathname === '/health' || url.pathname === '/') {
        const s = this.stats();
        return new Response(JSON.stringify({ ok: true, name: 'axforge-voice', version: VERSION, host: 'cloudflare', online: s.online, inVoice: s.players, rooms: this.rooms.size }),
          { headers: Object.assign({ 'content-type': 'application/json' }, CORS) });
      }
      return new Response('not found', { status: 404, headers: CORS });
    }

    const ip = request.headers.get('CF-Connecting-IP') || '?';
    const n = (this.perIp.get(ip) || 0) + 1;
    if (n > this.maxPerIp) return new Response('too many connections', { status: 429 });

    const pair = new WebSocketPair();
    const client = pair[0], ws = pair[1];
    ws.accept();
    this.perIp.set(ip, n);

    const c = { id: rid(10), ws, ip, name: cleanName(''), room: null, watch: null, state: cleanState({}), tokens: 200, ts: Date.now(), seen: Date.now(), badCode: [] };
    this.clients.set(c.id, c); this.dirty = true;
    this.startTimer();
    this.send(c, { t: 'welcome', id: c.id, v: VERSION, ice: iceServers(this.env), maxRoom: MAX_ROOM, stats: this.stats() });

    ws.addEventListener('message', (ev) => this.onMessage(c, ev.data));
    ws.addEventListener('close', () => this.drop(c));
    ws.addEventListener('error', () => this.drop(c));
    return new Response(null, { status: 101, webSocket: client });
  }

  onMessage(c, raw) {
    const now = Date.now();
    c.seen = now;
    c.tokens = Math.min(200, c.tokens + (now - c.ts) * 0.06); c.ts = now;
    if (--c.tokens < 0) { this.send(c, { t: 'error', code: 'rate' }); return; }
    if (typeof raw !== 'string' || raw.length > 64 * 1024) return;
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || typeof m.t !== 'string') return;

    switch (m.t) {
      case 'hello': {
        c.name = cleanName(m.name);
        if (c.room) this.sendRoom(this.rooms.get(c.room), { t: 'peer-name', id: c.id, name: c.name }, c.id);
        this.dirty = true; break;
      }
      case 'watch': {
        c.watch = cleanGame(m.game);
        if (c.watch) this.send(c, { t: 'rooms', game: c.watch, rooms: this.listRooms(c.watch) });
        break;
      }
      case 'create': {
        const game = cleanGame(m.game); if (!game) return;
        let code = '';
        if (m.private) {
          code = cleanCode(m.code);
          if (!validCode(code)) return this.send(c, { t: 'error', code: 'bad_code_format' });
          for (const r of this.rooms.values()) if (r.game === game && r.code === code) return this.send(c, { t: 'error', code: 'code_taken' });
        }
        const room = this.createRoom(c, { game, name: cleanRoomName(m.name) || (c.name + '’s room'), max: m.max, code });
        if (!room) return this.send(c, { t: 'error', code: 'busy' });
        this.joinRoom(c, room); break;
      }
      case 'join': {
        let room = null;
        const needCheck = () => {
          c.badCode = c.badCode.filter((x) => now - x < 60000);
          return c.badCode.length >= 6;
        };
        if (typeof m.code === 'string' && !m.room) {
          const game = cleanGame(m.game), code = cleanCode(m.code);
          if (needCheck()) return this.send(c, { t: 'error', code: 'rate' });
          for (const r of this.rooms.values()) if (r.code && r.game === game && safeEq(r.code, code)) { room = r; break; }
          if (!room) { c.badCode.push(now); return this.send(c, { t: 'error', code: 'bad_code' }); }
        } else if (typeof m.room === 'string') {
          room = this.rooms.get(m.room);
          if (!room) return this.send(c, { t: 'error', code: 'not_found' });
          if (room.code) {
            if (needCheck()) return this.send(c, { t: 'error', code: 'rate' });
            const given = cleanCode(m.code);
            if (!given) return this.send(c, { t: 'error', code: 'need_code', room: room.id });
            if (!safeEq(room.code, given)) { c.badCode.push(now); return this.send(c, { t: 'error', code: 'bad_code', room: room.id }); }
          }
        } else return;
        this.joinRoom(c, room); break;
      }
      case 'ping': this.send(c, { t: 'pong', ts: +m.ts || 0 }); break;
      case 'leave': this.leaveRoom(c); break;
      case 'state': {
        if (!c.room) return;
        c.state = cleanState(m.state);
        this.sendRoom(this.rooms.get(c.room), { t: 'peer-state', id: c.id, state: c.state }, c.id); break;
      }
      case 'kick': {
        const room = this.rooms.get(c.room); const target = this.clients.get(String(m.id || ''));
        if (!room || room.owner !== c.id || !target || target.id === c.id || target.room !== room.id) return;
        room.banned.set(target.id, Date.now() + 10 * 60 * 1000);
        this.send(target, { t: 'kicked' }); this.leaveRoom(target, true); break;
      }
      case 'signal': {
        const room = this.rooms.get(c.room); const to = this.clients.get(String(m.to || ''));
        if (!room || !to || to.room !== c.room || !m.data || typeof m.data !== 'object') return;
        this.send(to, { t: 'signal', from: c.id, data: m.data }); break;
      }
      default: break;
    }
  }
}
