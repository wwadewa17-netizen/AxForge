/* AxForge — serverless voice rooms ("p2p" mode).  FREE FOREVER, nothing to deploy, nothing to pay.

   Why it exists: voice rooms normally need a small server that lists rooms and relays WebRTC signaling.
   Here that server is replaced by free PUBLIC MQTT brokers (wss) that already exist for exactly this kind of use.
   The app talks to several of them at once (any one alive is enough), so no single provider can take it down.
   The audio itself never touches them: it travels directly between players (WebRTC, encrypted).

   This file exposes AXP2P.Socket, which behaves like the WebSocket of the AxForge voice server and speaks the SAME messages
   (welcome / rooms / stats / joined / peer-joined / signal ...), so voice.js uses it exactly like a real server.

   Topics (all under short prefixes so they never clash with anything else):
     axf1/<game>/<room>/<client>   retained   presence of one member (name, mic state, join time, room info)  — heartbeat every 10 s
     axf1s/<client>                live       WebRTC signaling inbox of one client (encrypted in private rooms)
     axf1k/<client>                live       "you were kicked" notice from the room owner
     axf1x/<client>                MQTT will  sent by the broker when a client disappears without saying goodbye

   Rooms: no server decides anything, so every client applies the same deterministic rules:
     owner = member who joined first · for every pair the LATER joiner starts the call (no clash) · capacity and codes are checked on join.
   Private rooms: the code is never published; only a PBKDF2 hash of it is, and the signaling inside is AES-GCM encrypted with it.        */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api; else root.AXP2P = api;
})(typeof self !== 'undefined' ? self : globalThis, function (root) {
  'use strict';

  const VERSION = 'p2p-1';
  const NS = 'axf1', NS_SIG = 'axf1s', NS_KICK = 'axf1k', NS_BYE = 'axf1x';
  const MAX_ROOM = 10, DEF_ROOM = 5;
  const HEARTBEAT = 10000;            // a member re-announces itself this often
  const TTL = 35000;                  // a member that was silent this long is gone
  const SUSPECT = 12000;              // after a broker "will" / clear, wait this long for a sign of life before dropping someone
  const READY_MS = 1200;              // after the first broker answers, wait for the retained room list to arrive
  const DOWN_MS = 10000;              // every broker unreachable this long -> report the connection as lost (voice.js reconnects)
  const SKEW = 60000;                 // a retained message whose timestamp is further than this from our clock is not trusted until a live update arrives
  const MAX_TABLE = 6000;

  /* Free public MQTT brokers over secure WebSocket. Several at once = no single point of failure.
     (The list can be replaced without an app update: "voiceBrokers" in app/package.json on GitHub.) */
  const DEFAULT_BROKERS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt',
    'wss://test.mosquitto.org:8081/mqtt',
    'wss://mqtt.eclipseprojects.io/mqtt'
  ];
  /* STUN finds the direct route between two players (works for most home networks); the free public relay is a best-effort fallback for strict networks.
     (Replaceable the same way: "voiceIce" in app/package.json.) */
  const DEFAULT_ICE = [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
    { urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turns:openrelay.metered.ca:443?transport=tcp'], username: 'openrelayproject', credential: 'openrelayproject' }
  ];

  const te = new TextEncoder(), td = new TextDecoder();
  const now = () => Date.now();
  const hex = (n) => { const b = new Uint8Array(n); root.crypto.getRandomValues(b); return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join(''); };
  const strip = (s) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim();
  const cleanName = (s) => strip(s).slice(0, 22) || ('Player' + Math.floor(1000 + Math.random() * 9000));
  const cleanGame = (s) => { s = String(s || '').toLowerCase(); return /^[a-z0-9_-]{1,32}$/.test(s) ? s : null; };
  const cleanRoomName = (s) => strip(s).slice(0, 32);
  const cleanCode = (s) => String(s == null ? '' : s).replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 12);
  const validCode = (s) => s.length >= 4 && s.length <= 12;
  const cleanMax = (n) => Math.max(2, Math.min(MAX_ROOM, parseInt(n, 10) || DEF_ROOM));
  const isCid = (s) => typeof s === 'string' && /^[0-9a-f]{16}$/.test(s);
  const isRid = (s) => typeof s === 'string' && /^[0-9a-f]{10}$/.test(s);
  const cleanState = (s) => { s = s && typeof s === 'object' ? s : {}; return { muted: !!s.muted, deafened: !!s.deafened, noMic: !!s.noMic }; };
  const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

  /* ====================================================== MQTT 3.1.1 (just what we need, QoS 0) ====================================================== */
  const cat = (parts) => { let n = 0; for (const p of parts) n += p.length; const o = new Uint8Array(n); let k = 0; for (const p of parts) { o.set(p, k); k += p.length; } return o; };
  const u16 = (n) => Uint8Array.of(n >> 8 & 255, n & 255);
  const mstr = (s) => { const b = te.encode(s); return cat([u16(b.length), b]); };
  const varLen = (n) => { const o = []; do { let d = n % 128; n = Math.floor(n / 128); if (n > 0) d |= 128; o.push(d); } while (n > 0); return Uint8Array.from(o); };
  const pkt = (first, body) => cat([Uint8Array.of(first), varLen(body.length), body]);
  const PINGREQ = Uint8Array.of(0xC0, 0), DISCONNECT = Uint8Array.of(0xE0, 0);

  class MqttConn {
    constructor(url, h, WS) {
      this.url = url; this.h = h; this.WS = WS; this.ws = null; this.up = false; this.subs = new Set(); this.pid = 1;
      this.buf = new Uint8Array(0); this.tries = 0; this.rtt = null; this.pingAt = 0; this.lastRx = 0; this.closed = false;
      this.timers = []; this.retryT = null; this.readyOnce = false;
      this.id = 'axf-' + h.cid;
    }
    open() {
      if (this.closed || this.ws) return;
      let ws;
      try { ws = new this.WS(this.url, 'mqtt'); } catch (e) { this.retry(); return; }
      ws.binaryType = 'arraybuffer'; this.ws = ws; this.buf = new Uint8Array(0);
      const guard = setTimeout(() => { if (!this.up) this.kill(ws); }, 12000);
      this.timers.push(guard);
      ws.onopen = () => {
        const flags = 0x02 | 0x04;                                        // clean session + will (QoS 0, not retained)
        const body = cat([mstr('MQTT'), Uint8Array.of(4, flags), u16(25), mstr(this.id), mstr(NS_BYE + '/' + this.h.cid), u16(1), te.encode('0')]);
        this.raw(pkt(0x10, body));
      };
      ws.onmessage = (ev) => { try { const d = ev.data; if (d && typeof d === 'object' && d.byteLength != null) this.feed(new Uint8Array(d)); } catch (e) { this.kill(ws); } };
      ws.onclose = ws.onerror = () => this.down(ws);
    }
    raw(u8) { try { if (this.ws && this.ws.readyState === 1) { this.ws.send(u8); return true; } } catch (e) { /* ignore */ } return false; }
    kill(ws) { try { ws.onopen = ws.onmessage = null; ws.close(); } catch (e) { /* ignore */ } this.down(ws); }
    down(ws) {
      if (ws !== this.ws) return;
      this.ws = null; this.clearTimers();
      const was = this.up; this.up = false; this.pingAt = 0;
      if (was) this.h.onDown(this);
      this.retry();
    }
    clearTimers() { this.timers.forEach((t) => { clearTimeout(t); clearInterval(t); }); this.timers = []; }
    retry() {
      if (this.closed) return;
      clearTimeout(this.retryT);
      const d = Math.min(30000, 1500 * Math.pow(1.7, this.tries++)) * (0.7 + Math.random() * 0.6);
      this.retryT = setTimeout(() => this.open(), d);
    }
    feed(chunk) {
      this.lastRx = now();
      this.buf = this.buf.length ? cat([this.buf, chunk]) : chunk;
      for (;;) {
        const b = this.buf; if (b.length < 2) return;
        let len = 0, mul = 1, i = 1, c;
        do { if (i >= b.length) return; c = b[i++]; len += (c & 127) * mul; mul *= 128; if (mul > 128 * 128 * 128 * 128) throw new Error('bad length'); } while (c & 128);
        if (b.length < i + len) return;
        const first = b[0], body = b.subarray(i, i + len); this.buf = b.subarray(i + len);
        this.packet(first, body);
      }
    }
    packet(first, body) {
      const type = first >> 4;
      if (type === 2) {                                                   // CONNACK
        if (body[1] !== 0) { this.kill(this.ws); return; }
        this.up = true; this.tries = 0; this.lastRx = now();
        this.flushSubs();
        this.timers.push(setInterval(() => {
          if (now() - this.lastRx > 40000) { this.kill(this.ws); return; }
          this.pingAt = now(); this.raw(PINGREQ);
        }, 10000));
        this.pingAt = now(); this.raw(PINGREQ);
        this.h.onUp(this);
      } else if (type === 3) {                                            // PUBLISH
        const qos = (first >> 1) & 3, retain = !!(first & 1);
        const tl = (body[0] << 8) | body[1]; let p = 2 + tl;
        const topic = td.decode(body.subarray(2, p));
        let id = 0; if (qos > 0) { id = (body[p] << 8) | body[p + 1]; p += 2; }
        if (qos === 1) this.raw(Uint8Array.of(0x40, 2, id >> 8, id & 255));
        this.h.onMsg(this, topic, body.subarray(p), retain);
      } else if (type === 9) {                                            // SUBACK
        if (!this.readyOnce) { this.readyOnce = true; this.h.onReady(this); }
      } else if (type === 13) {                                           // PINGRESP
        if (this.pingAt) { this.rtt = Math.max(1, now() - this.pingAt); this.pingAt = 0; }
      }
    }
    flushSubs() {
      const all = [...this.subs];
      for (let i = 0; i < all.length; i += 20) {
        const part = all.slice(i, i + 20);
        this.raw(pkt(0x82, cat([u16(this.pid++ & 0xffff || 1)].concat(part.map((t) => cat([mstr(t), Uint8Array.of(0)]))))));
      }
    }
    sub(topic) { if (this.subs.has(topic)) return; this.subs.add(topic); if (this.up) this.raw(pkt(0x82, cat([u16(this.pid++ & 0xffff || 1), mstr(topic), Uint8Array.of(0)]))); }
    unsub(topic) { if (!this.subs.delete(topic)) return; if (this.up) this.raw(pkt(0xA2, cat([u16(this.pid++ & 0xffff || 1), mstr(topic)]))); }
    pub(topic, payload, retain) {
      if (!this.up) return false;
      const pl = typeof payload === 'string' ? te.encode(payload) : payload;
      return this.raw(pkt(0x30 | (retain ? 1 : 0), cat([mstr(topic), pl])));
    }
    close() {
      this.closed = true; clearTimeout(this.retryT); this.clearTimers();
      const ws = this.ws; this.ws = null; this.up = false;
      if (ws) { try { if (ws.readyState === 1) ws.send(DISCONNECT); } catch (e) { /* ignore */ } try { ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null; ws.close(); } catch (e) { /* ignore */ } }
    }
  }

  /* ====================================================== key derivation for private rooms ====================================================== */
  const subtle = () => root.crypto && root.crypto.subtle;
  async function pbkdf2(code, salt, bits, usage) {
    const s = subtle(); const km = await s.importKey('raw', te.encode(code), 'PBKDF2', false, ['deriveBits', 'deriveKey']);
    const p = { name: 'PBKDF2', hash: 'SHA-256', salt: te.encode(salt), iterations: 60000 };
    if (usage) return s.deriveKey(p, km, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    const out = new Uint8Array(await s.deriveBits(p, km, bits));
    return Array.from(out, (x) => x.toString(16).padStart(2, '0')).join('');
  }
  const chOf = (game, code) => pbkdf2(code, 'axforge:ch:' + game, 128);
  const keyOf = (rid, code) => pbkdf2(code, 'axforge:sig:' + rid, 0, true);
  async function seal(key, obj) {
    const iv = new Uint8Array(12); root.crypto.getRandomValues(iv);
    const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, key, te.encode(JSON.stringify(obj))));
    return b64(cat([iv, ct]));
  }
  async function unseal(key, s) {
    const all = unb64(s); const pt = await subtle().decrypt({ name: 'AES-GCM', iv: all.subarray(0, 12) }, key, all.subarray(12));
    return JSON.parse(td.decode(pt));
  }

  /* ====================================================== the socket ====================================================== */
  class Socket {
    /* o: { brokers?:[wss urls], ice?:[...], WebSocket?:class (tests) } */
    constructor(o) {
      o = o || {};
      this.readyState = 0; this.onopen = this.onmessage = this.onclose = this.onerror = null;
      this.cid = hex(8); this.name = cleanName('');
      this.ice = Array.isArray(o.ice) && o.ice.length ? o.ice : DEFAULT_ICE;
      const urls = (Array.isArray(o.brokers) && o.brokers.length ? o.brokers : DEFAULT_BROKERS).filter((u) => /^wss?:\/\//i.test(u)).slice(0, 6);
      this.WS = o.WebSocket || root.WebSocket;
      this.members = new Map();            // cid -> {cid,g,rid,name,st,jt,q,seen,unc,susp,meta}
      this.room = null;                    // {g,id,name,max,ch,code,created,key}
      this.me = { jt: 0, q: 0, st: cleanState({}) };
      this.watch = null; this.dirty = true;
      this.announced = new Map();          // cid -> {name,st}   (members of my room that voice.js already knows)
      this.pendingSig = new Map();         // cid -> [{at,data}] signals that arrived before the member was announced
      this.seenSig = []; this.seenSet = new Set();
      this.bans = new Map();               // rid -> until   (rooms I was kicked from)  ·  owner side: 'k:'+cid -> until
      this.lastKick = new Map(); this.bad = [];
      this.sigChain = Promise.resolve(); this.outChain = Promise.resolve(); this.joining = false;
      this.ready = false; this.downSince = 0; this.timers = []; this.closed = false;
      this.brokerCount = urls.length;
      const h = { cid: this.cid, onUp: (c) => this.brokerUp(c), onDown: (c) => this.brokerDown(c), onMsg: (c, t, p, r) => this.onMqtt(c, t, p, r), onReady: (c) => this.brokerReady(c) };
      this.conns = urls.map((u) => new MqttConn(u, h, this.WS));
      for (const c of this.conns) { c.sub(NS + '/+/+/+'); c.sub(NS_BYE + '/+'); c.sub(NS_SIG + '/' + this.cid); c.sub(NS_KICK + '/' + this.cid); }
      this.timers.push(setInterval(() => this.tick(), 1000));
      this.timers.push(setInterval(() => this.beat(), HEARTBEAT));
      this.unload = () => { try { this.leaveRoom(true); } catch (e) { /* ignore */ } };
      try { root.addEventListener && root.addEventListener('pagehide', this.unload); } catch (e) { /* ignore */ }
      this.t0 = now();
      this.conns.forEach((c) => c.open());
    }

    /* ---------- messages to voice.js ---------- */
    emit(obj) { if (this.readyState !== 1 || !this.onmessage) return; try { this.onmessage({ data: JSON.stringify(obj) }); } catch (e) { /* ignore */ } }
    send(raw) {
      if (this.readyState !== 1) return;
      let m; try { m = JSON.parse(raw); } catch (e) { return; }
      if (!m || typeof m.t !== 'string') return;
      this.handle(m).catch(() => { /* a bad message must never break the socket */ });
    }
    close() {
      if (this.readyState === 3) return;
      const was = this.readyState; this.readyState = 2;
      try { this.leaveRoom(true); } catch (e) { /* ignore */ }
      this.timers.forEach((t) => clearInterval(t)); this.timers = [];
      try { root.removeEventListener && root.removeEventListener('pagehide', this.unload); } catch (e) { /* ignore */ }
      this.conns.forEach((c) => c.close());
      this.readyState = 3; this.closed = true;
      const f = this.onclose; if (f) { try { f({ code: 1000, was }); } catch (e) { /* ignore */ } }
    }
    fail() { if (this.readyState === 3) return; this.close(); }

    /* ---------- brokers ---------- */
    upCount() { return this.conns.reduce((n, c) => n + (c.up ? 1 : 0), 0); }
    brokerUp(c) {
      this.downSince = 0;
      if (this.room) c.pub(this.presTopic(), this.presPayload(false), true);           // a broker came back: say again that we are here
    }
    brokerDown() { if (!this.upCount()) this.downSince = now(); }
    brokerReady() {
      if (this.ready) return; this.ready = true;
      setTimeout(() => {                                                                 // let the retained room list arrive first
        if (this.readyState !== 0) return;
        this.readyState = 1; this.expire(); this.reconcileTable();
        if (this.onopen) { try { this.onopen({}); } catch (e) { /* ignore */ } }
        this.emit({ t: 'welcome', id: this.cid, v: VERSION, ice: this.ice, maxRoom: MAX_ROOM, stats: this.stats() });
      }, READY_MS);
    }
    pubAll(topic, payload, retain) { let n = 0; for (const c of this.conns) if (c.pub(topic, payload, retain)) n++; return n; }
    rtt() { let r = null; for (const c of this.conns) if (c.up && c.rtt != null && (r == null || c.rtt < r)) r = c.rtt; return r == null ? 40 : r; }

    /* ---------- table of everyone we can see ---------- */
    order(a, b) { return a.jt !== b.jt ? a.jt - b.jt : (a.cid < b.cid ? -1 : 1); }       // total order: earlier joiner first
    alive(m) { return !m.unc && now() - m.seen < TTL; }
    meOrd() { return { cid: this.cid, jt: this.me.jt }; }
    roomMembers(rid) { const l = []; for (const m of this.members.values()) if (m.rid === rid && this.alive(m)) l.push(m); return l; }
    ownerOf(rid) {
      let best = this.room && this.room.id === rid ? this.meOrd() : null;
      for (const m of this.roomMembers(rid)) if (!best || this.order(m, best) < 0) best = m;
      return best ? best.cid : null;
    }
    roomsMap() {
      const map = new Map();
      for (const m of this.members.values()) {
        if (!this.alive(m)) continue;
        let r = map.get(m.rid); if (!r) { r = { rid: m.rid, g: m.g, list: [] }; map.set(m.rid, r); }
        r.list.push(m);
      }
      for (const r of map.values()) {
        r.list.sort((a, b) => this.order(a, b));
        const first = r.list[0]; r.meta = first.meta; r.owner = first.cid;
      }
      return map;
    }
    roomView(r, mine) {
      const v = { id: r.rid, game: r.g, name: r.meta.n, max: r.meta.m, n: r.list.length, owner: r.owner, private: !!r.meta.c, members: r.list.slice(0, 4).map((m) => m.name) };
      if (mine && this.room && this.room.code) v.code = this.room.code;
      return v;
    }
    listRooms(game) {
      return [...this.roomsMap().values()].filter((r) => r.g === game)
        .sort((a, b) => ((a.list.length >= a.meta.m) - (b.list.length >= b.meta.m)) || b.list.length - a.list.length || b.meta.o - a.meta.o)
        .slice(0, 100).map((r) => this.roomView(r));
    }
    stats() {
      const g = {}; let players = 0;
      for (const r of this.roomsMap().values()) { const e = g[r.g] || (g[r.g] = { p: 0, r: 0 }); e.p += r.list.length; e.r++; players += r.list.length; }
      return { g, players, online: Math.max(players, 1) };
    }

    parsePresence(g, rid, cid, p) {
      if (!p || typeof p !== 'object' || !p.r || typeof p.r !== 'object') return null;
      const jt = Number(p.j), q = Number(p.q), t = Number(p.t);
      if (!isFinite(jt) || !isFinite(q) || !isFinite(t)) return null;
      const s = p.s | 0;
      return {
        cid, g, rid, name: cleanName(p.n), jt, q, t, st: { muted: !!(s & 1), deafened: !!(s & 2), noMic: !!(s & 4) },
        meta: { n: cleanRoomName(p.r.n) || 'Room', m: cleanMax(p.r.m), c: /^[0-9a-f]{32}$/.test(String(p.r.c || '')) ? String(p.r.c) : '', o: Number(p.r.o) || 0 }
      };
    }
    onPresence(g, rid, cid, payload, retain) {
      const cur = this.members.get(cid);
      if (!payload.length) { if (cur && cur.rid === rid && cur.g === g) cur.susp = now(); return; }       // cleared / will: maybe gone, give it a moment
      let p; try { p = JSON.parse(td.decode(payload)); } catch (e) { return; }
      if (p && p.b) {                                                                                     // explicit goodbye
        if (cur && cur.rid === rid && cur.jt === Number(p.j)) this.removeMember(cid);
        return;
      }
      p = this.parsePresence(g, rid, cid, p); if (!p) return;
      if (this.room && this.room.id === rid && (this.bans.get('k:' + rid + ':' + cid) || 0) > now()) { this.rekick(cid); return; }
      const t = now();
      if (cur) {
        if (p.jt < cur.jt) return;                                                                        // an older visit of the same client
        if (p.jt === cur.jt && p.rid === cur.rid) {
          if (p.q < cur.q) return;
          if (p.q === cur.q) { if (!retain) { cur.seen = t; cur.susp = 0; } return; }                      // same news from another broker: only a live copy proves life
        }
      } else if (this.members.size >= MAX_TABLE) return;
      const wasAlive = cur && this.alive(cur);
      const trusted = !retain || Math.abs(t - p.t) <= SKEW || (wasAlive && cur.jt === p.jt);             // a stale-looking retained leftover (far-off clock) is not trusted until a live update arrives
      const rec = Object.assign(p, { seen: t, unc: !trusted, susp: 0 });
      this.members.set(cid, rec);
      if (!cur || !wasAlive || cur.name !== rec.name || cur.rid !== rec.rid || cur.meta.n !== rec.meta.n || cur.st.muted !== rec.st.muted || cur.st.deafened !== rec.st.deafened || cur.st.noMic !== rec.st.noMic) this.dirty = true;
      this.reconcileRoom();
    }
    removeMember(cid) { if (this.members.delete(cid)) { this.dirty = true; this.reconcileRoom(); } }
    expire() {
      const t = now(); let ch = false;
      for (const [cid, m] of this.members) {
        if (t - m.seen > TTL || (m.susp && t - m.susp > SUSPECT && m.seen < m.susp)) { this.members.delete(cid); ch = true; }
      }
      if (ch) { this.dirty = true; this.reconcileRoom(); }
    }

    /* ---------- keep voice.js informed about the people in MY room ---------- */
    reconcileTable() { this.reconcileRoom(); }
    reconcileRoom() {
      if (!this.room || this.readyState !== 1) return;
      const rid = this.room.id, mine = this.meOrd();
      const cur = new Map(); for (const m of this.roomMembers(rid)) if (m.cid !== this.cid) cur.set(m.cid, m);
      for (const [cid, m] of cur) {
        const a = this.announced.get(cid);
        if (!a) {
          this.announced.set(cid, { name: m.name, st: m.st });
          this.emit({ t: 'peer-joined', peer: { id: cid, name: m.name, state: m.st }, n: this.announced.size + 1, init: this.order(m, mine) < 0 });
          this.flushSig(cid);
        } else {
          if (a.name !== m.name) { a.name = m.name; this.emit({ t: 'peer-name', id: cid, name: m.name }); }
          if (a.st.muted !== m.st.muted || a.st.deafened !== m.st.deafened || a.st.noMic !== m.st.noMic) { a.st = m.st; this.emit({ t: 'peer-state', id: cid, state: m.st }); }
        }
      }
      for (const cid of [...this.announced.keys()]) {
        if (!cur.has(cid)) { this.announced.delete(cid); this.emit({ t: 'peer-left', id: cid, owner: this.ownerOf(rid) }); }
      }
      /* two people took the last seat at the same moment: the later ones step out (same decision on every machine) */
      const all = this.roomMembers(rid).concat([{ cid: this.cid, jt: this.me.jt }]).sort((a, b) => this.order(a, b));
      if (all.length > this.room.max) {
        const idx = all.findIndex((x) => x.cid === this.cid);
        if (idx >= this.room.max) { this.leaveRoom(true); this.emit({ t: 'kicked', code: 'room_full' }); }
      }
    }

    /* ---------- publishing my own presence ---------- */
    presTopic() { return NS + '/' + this.room.g + '/' + this.room.id + '/' + this.cid; }
    presPayload(bump) {
      const r = this.room; const st = this.me.st;
      if (bump) this.me.q++;
      return JSON.stringify({ n: this.name, s: (st.muted ? 1 : 0) | (st.deafened ? 2 : 0) | (st.noMic ? 4 : 0), q: this.me.q, t: now(), j: this.me.jt, r: { n: r.name, m: r.max, c: r.ch, o: r.created } });
    }
    announce() { if (this.room) this.pubAll(this.presTopic(), this.presPayload(true), true); }
    beat() { if (this.room && this.readyState === 1) this.announce(); }
    tick() {
      if (this.readyState === 3) return;
      const t = now();
      if (this.readyState === 0) { return; }
      if (!this.upCount() && this.downSince && t - this.downSince > DOWN_MS) { this.fail(); return; }
      this.expire();
      for (const [k, v] of this.bans) if (v < t) this.bans.delete(k);
      for (const [cid, list] of this.pendingSig) { const l = list.filter((x) => t - x.at < 20000); if (l.length) this.pendingSig.set(cid, l); else this.pendingSig.delete(cid); }
      if (this.dirty) {
        this.dirty = false;
        this.emit({ t: 'stats', stats: this.stats() });
        if (this.watch) this.emit({ t: 'rooms', game: this.watch, rooms: this.listRooms(this.watch) });
      }
    }

    /* ---------- incoming MQTT ---------- */
    onMqtt(conn, topic, payload, retain) {
      const parts = topic.split('/');
      if (parts[0] === NS && parts.length === 4) {
        const [, g, rid, cid] = parts;
        if (!cleanGame(g) || !isRid(rid) || !isCid(cid) || cid === this.cid) return;
        this.onPresence(g, rid, cid, payload, retain);
      } else if (parts[0] === NS_BYE && parts.length === 2) {
        const m = this.members.get(parts[1]); if (m && isCid(parts[1]) && parts[1] !== this.cid) m.susp = now();
      } else if (parts[0] === NS_SIG && parts[1] === this.cid) {
        this.onSignalRaw(payload);
      } else if (parts[0] === NS_KICK && parts[1] === this.cid) {
        this.onKick(payload);
      }
    }
    onSignalRaw(payload) {
      let p; try { p = JSON.parse(td.decode(payload)); } catch (e) { return; }
      if (!p || !isCid(p.f) || typeof p.i !== 'string' || p.i.length > 32) return;
      if (this.seenSet.has(p.i)) return;                                                                   // same message from another broker
      this.seenSet.add(p.i); this.seenSig.push(p.i);
      if (this.seenSig.length > 600) this.seenSet.delete(this.seenSig.shift());
      const room = this.room; if (!room) return;
      this.sigChain = this.sigChain.then(async () => {                                                     // sequential: keeps offer / candidates in order even when decrypting
        let data = p.d;
        if (p.e) { if (!room.key) return; try { data = await unseal(room.key, p.e); } catch (e) { return; } }
        if (!data || typeof data !== 'object' || this.room !== room) return;
        if (this.announced.has(p.f)) this.emit({ t: 'signal', from: p.f, data });
        else { const l = this.pendingSig.get(p.f) || []; if (l.length < 40) l.push({ at: now(), data }); this.pendingSig.set(p.f, l); }
      }).catch(() => {});
    }
    flushSig(cid) { const l = this.pendingSig.get(cid); if (!l) return; this.pendingSig.delete(cid); for (const x of l) if (now() - x.at < 20000) this.emit({ t: 'signal', from: cid, data: x.data }); }
    onKick(payload) {
      let p; try { p = JSON.parse(td.decode(payload)); } catch (e) { return; }
      if (!p || !this.room || p.r !== this.room.id || !isCid(p.f)) return;
      if (this.ownerOf(this.room.id) !== p.f) return;                                                      // only the room's owner may kick
      this.bans.set(this.room.id, now() + 10 * 60 * 1000);
      this.leaveRoom(true); this.emit({ t: 'kicked' });
    }
    rekick(cid) { const t = now(); if ((this.lastKick.get(cid) || 0) + 4000 > t) return; this.lastKick.set(cid, t); this.pubAll(NS_KICK + '/' + cid, JSON.stringify({ f: this.cid, r: this.room.id, i: hex(4) }), false); }

    /* ---------- commands from voice.js ---------- */
    err(code, extra) { this.emit(Object.assign({ t: 'error', code }, extra || {})); }
    badLimited() { const t = now(); this.bad = this.bad.filter((x) => t - x < 60000); return this.bad.length >= 6; }

    async handle(m) {
      switch (m.t) {
        case 'hello': { this.name = cleanName(m.name); if (this.room) this.announce(); break; }
        case 'watch': { this.watch = cleanGame(m.game); if (this.watch) this.emit({ t: 'rooms', game: this.watch, rooms: this.listRooms(this.watch) }); break; }
        case 'ping': this.emit({ t: 'pong', ts: now() - Math.round(this.rtt()) }); break;
        case 'leave': this.leaveRoom(false); break;
        case 'state': { if (!this.room) return; this.me.st = cleanState(m.state); this.announce(); break; }
        case 'signal': return this.sendSignal(m);
        case 'kick': return this.doKick(m);
        case 'create': return this.doCreate(m);
        case 'join': return this.doJoin(m);
        default: break;
      }
    }
    async doCreate(m) {
      if (this.joining) return; this.joining = true;
      try {
        const game = cleanGame(m.game); if (!game) return;
        let code = '', ch = '';
        if (m.private) {
          code = cleanCode(m.code);
          if (!validCode(code)) return this.err('bad_code_format');
          ch = await chOf(game, code);
          for (const r of this.roomsMap().values()) if (r.g === game && r.meta.c === ch) return this.err('code_taken');
        }
        if (this.roomsMap().size >= 3000) return this.err('busy');
        const rid = hex(5);
        const room = { g: game, id: rid, name: cleanRoomName(m.name) || (this.name + '’s room'), max: cleanMax(m.max), ch, code, created: now(), key: code ? await keyOf(rid, code) : null };
        this.enter(room);
      } finally { this.joining = false; }
    }
    async doJoin(m) {
      if (this.joining) return; this.joining = true;
      try {
        let target = null, code = '';
        if (typeof m.code === 'string' && !m.room) {                                                      // by code, inside a game page
          const game = cleanGame(m.game); code = cleanCode(m.code);
          if (!game) return;
          if (this.badLimited()) return this.err('rate');
          if (!validCode(code)) { this.bad.push(now()); return this.err('bad_code'); }
          const ch = await chOf(game, code);
          for (const r of this.roomsMap().values()) if (r.g === game && r.meta.c && r.meta.c === ch) { target = r; break; }
          if (!target) { this.bad.push(now()); return this.err('bad_code'); }
        } else if (typeof m.room === 'string') {
          target = this.roomsMap().get(m.room);
          if (!target) return this.err('not_found');
          if (target.meta.c) {
            if (this.badLimited()) return this.err('rate');
            code = cleanCode(m.code);
            if (!code) return this.err('need_code', { room: target.rid });
            if ((await chOf(target.g, code)) !== target.meta.c) { this.bad.push(now()); return this.err('bad_code', { room: target.rid }); }
          }
        } else return;
        if (this.room && this.room.id === target.rid) return;
        const ban = this.bans.get(target.rid); if (ban && ban > now()) return this.err('banned');
        if (target.list.length >= target.meta.m) return this.err('room_full');
        const room = { g: target.g, id: target.rid, name: target.meta.n, max: target.meta.m, ch: target.meta.c, code, created: target.meta.o, key: code ? await keyOf(target.rid, code) : null };
        this.enter(room);
      } finally { this.joining = false; }
    }
    enter(room) {
      this.leaveRoom(true);
      this.room = room; this.me = { jt: now(), q: 0, st: cleanState({}) };
      this.announced = new Map();
      this.announce();
      const mine = this.meOrd();
      const earlier = this.roomMembers(room.id).filter((m) => m.cid !== this.cid && this.order(m, mine) < 0);     // I start the call to people who were here before me
      earlier.forEach((m) => this.announced.set(m.cid, { name: m.name, st: m.st }));
      const owner = this.ownerOf(room.id);
      this.emit({
        t: 'joined', you: this.cid, peers: earlier.map((m) => ({ id: m.cid, name: m.name, state: m.st })),
        room: { id: room.id, game: room.g, name: room.name, max: room.max, n: earlier.length + 1, owner, private: !!room.ch, members: [], code: room.code || undefined }
      });
      earlier.forEach((m) => this.flushSig(m.cid));
      this.dirty = true; this.reconcileRoom();
    }
    leaveRoom(silent) {
      const r = this.room; if (!r) return;
      this.room = null; this.announced = new Map(); this.pendingSig.clear();
      const topic = NS + '/' + r.g + '/' + r.id + '/' + this.cid;
      this.pubAll(topic, JSON.stringify({ b: 1, j: this.me.jt, q: this.me.q + 1 }), false);                  // "I left" (live) …
      this.pubAll(topic, new Uint8Array(0), true);                                                            // … and wipe the retained copy
      this.dirty = true;
      if (!silent) this.emit({ t: 'left' });
    }
    sendSignal(m) {
      const r = this.room; if (!r || !isCid(m.to) || !m.data || typeof m.data !== 'object') return;
      if (!this.announced.has(m.to)) return;
      const body = { i: hex(8), f: this.cid };
      if (!r.key) { body.d = m.data; this.pubAll(NS_SIG + '/' + m.to, JSON.stringify(body), false); return; }
      this.outChain = this.outChain.then(async () => {                                                      // sequential, so encrypted messages leave in the order they were sent
        body.e = await seal(r.key, m.data);
        if (this.room === r) this.pubAll(NS_SIG + '/' + m.to, JSON.stringify(body), false);
      }).catch(() => {});
    }
    doKick(m) {
      const r = this.room; if (!r || !isCid(m.id) || m.id === this.cid) return;
      if (this.ownerOf(r.id) !== this.cid) return;
      const t = this.members.get(m.id); if (!t || t.rid !== r.id) return;
      this.bans.set('k:' + r.id + ':' + m.id, now() + 10 * 60 * 1000);
      this.lastKick.set(m.id, now());
      this.pubAll(NS_KICK + '/' + m.id, JSON.stringify({ f: this.cid, r: r.id, i: hex(4) }), false);
      this.members.delete(m.id); this.dirty = true; this.reconcileRoom();
    }
  }

  return { Socket, DEFAULT_BROKERS, DEFAULT_ICE, VERSION, MqttConn, _t: { chOf, keyOf, seal, unseal } };
});
