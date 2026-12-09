'use strict';
/* AxForge audio engine (1.3)
   Mic   : getUserMedia -> high-pass -> low-pass -> [noise gate] -> voice leveler -> mic volume -> limiter -> processed stream (sent to the room)
   Others: each person -> own volume (0-200 %) -> master "others" volume -> limiter -> speakers (chosen device)
   The pure parts (Gate, calibrate, PRESETS, migrate) have no browser dependencies, so tests/audio.test.js runs them in Node. */
const AXA = (() => {
  const DEF = {
    migrated: false,
    micId: '', outId: '',
    echo: true, noise: true, agc: true,        // browser DSP (echo = remove the "repetition" of the other person coming back through your mic)
    voiceOnly: false,                           // strict "only my voice" mode
    gate: true, gateAuto: true, gateThr: -50,   // noise gate: auto = follows the room noise, manual = fixed threshold (dB)
    leveler: true,                              // evens out loud/quiet speech + limiter
    micGain: 100,                               // my voice volume, % (0-300)
    monitor: false,                             // hear myself (headphones only!)
    outVol: 100,                                // everybody else, % (0-200)
    peerVol: {},                                // remembered volume per person name, % (0-200)
    profile: 'balanced'
  };
  const PRESETS = {
    balanced: { voiceOnly: false, noise: true, echo: true, agc: true, gate: true, gateAuto: true, leveler: true },
    strict:   { voiceOnly: true,  noise: true, echo: true, agc: true, gate: true, gateAuto: true, leveler: true },
    open:     { voiceOnly: false, noise: false, echo: true, agc: false, gate: false, gateAuto: true, leveler: false }
  };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const dbOf = (rms) => 20 * Math.log10(Math.max(rms, 1e-5));
  const pct = (arr, p) => { if (!arr.length) return NaN; const s = arr.slice().sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.max(0, Math.round((s.length - 1) * p)))]; };
  const peerKey = (n) => String(n || '').trim().slice(0, 40);

  /* ---------- pure: noise gate ---------- */
  class Gate {
    constructor() { this.floor = -60; this.openT = 0; this.isOpen = false; this.thr = -50; this.init = false; }
    /* db: current level of the (filtered) mic, now: ms, c: config -> true when sound should pass */
    step(db, now, c) {
      const vo = !!c.voiceOnly;
      /* noise floor = slow-rising / fast-falling follower of the quietest level (keeps following even while the gate is open, so steady noise can never lock the gate open) */
      if (!this.init) { this.floor = db; this.init = true; }
      else if (db < this.floor) this.floor += (db - this.floor) * 0.3;
      else this.floor += (db - this.floor) * (this.isOpen ? 0.0004 : 0.0015);
      this.floor = clamp(this.floor, -90, -25);
      const auto = c.gateAuto !== false;
      this.thr = auto ? clamp(this.floor + (vo ? 15 : 10), vo ? -58 : -62, vo ? -28 : -34) : clamp(+c.gateThr || -50, -80, -10);
      const lvl = this.isOpen ? this.thr - 3 : this.thr;            // 3 dB hysteresis: no chattering at the edge
      if (db > lvl) { this.openT = now + (vo ? 220 : 320); this.isOpen = true; }
      else if (now > this.openT) this.isOpen = false;
      return this.isOpen;
    }
  }

  /* ---------- pure: calibration ("learn my voice") ---------- */
  function calibrate(silence, speech) {
    const floor = pct(silence, 0.9);
    const talk = speech.filter((d) => d > floor + 6);
    if (!isFinite(floor) || talk.length < 20) return { ok: false, reason: 'quiet' };
    const loud = pct(talk, 0.75);
    if (loud - floor < 10) return { ok: false, reason: 'close' };
    return { ok: true, floor, speech: loud, thr: Math.round(clamp(floor + (loud - floor) * 0.4, -65, -25)) };
  }

  /* ---------- pure: settings ---------- */
  function normalize(a) {
    const o = Object.assign({}, DEF, a || {});
    o.peerVol = Object.assign({}, (a && a.peerVol) || {});
    o.micGain = clamp(+o.micGain || 0, 0, 300); o.outVol = clamp(+o.outVol || 0, 0, 200); o.gateThr = clamp(+o.gateThr || -50, -80, -10);
    return o;
  }
  /* first run of 1.3: take the mic / speaker / filters the user already chose in the old voice settings */
  function migrate(set) {
    const a = Object.assign({}, DEF, set.audio || {});
    if (!a.migrated) {
      const v = set.voice || {};
      ['micId', 'outId', 'noise', 'echo', 'agc'].forEach((k) => { if (v[k] !== undefined && v[k] !== '') a[k] = v[k]; });
      a.migrated = true;
    }
    return normalize(a);
  }
  function profileOf(c) {
    for (const k of Object.keys(PRESETS)) { if (Object.keys(PRESETS[k]).every((x) => !!c[x] === !!PRESETS[k][x])) return k; }
    return 'custom';
  }

  /* ================= browser side ================= */
  let C = normalize(), store = { save: () => {} }, ctx = null, bus = null, outEl = null, callChain = null, prevChain = null, deaf = false;
  const listeners = new Set(), peers = new Map();
  const fire = (patch) => listeners.forEach((f) => { try { f(patch, C); } catch (e) { /* ignore */ } });

  function init(opts) {
    store = opts || store;
    const set = (store.get && store.get()) || {};
    const had = set.audio && set.audio.migrated;
    C = migrate(set);
    if (!had) { try { store.save({ audio: C }); } catch (e) { /* ignore */ } }
  }
  const cfg = () => C;
  function set(patch) {
    const keys = Object.keys(patch);
    C = normalize(Object.assign({}, C, patch, patch.peerVol ? { peerVol: Object.assign({}, C.peerVol, patch.peerVol) } : {}));
    if (!('profile' in patch)) C.profile = profileOf(C);
    const save = Object.assign({}, patch); save.profile = C.profile;
    try { store.save({ audio: save }); } catch (e) { /* ignore */ }
    applyAll(keys);
    fire(patch);
  }
  function applyProfile(name) {
    const p = PRESETS[name]; if (!p) return;
    const patch = Object.assign({}, p, { profile: name }); if (name === 'open') patch.voiceOnly = false;
    set(patch);
  }

  function getCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
      try { ctx = new AC({ latencyHint: 'interactive', sampleRate: 48000 }); } catch (e) { try { ctx = new AC(); } catch (e2) { return null; } }
      ensureBus();
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  /* ---- speakers: one bus for everybody ---- */
  function ensureBus() {
    if (bus || !ctx) return;
    const g = ctx.createGain(), lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -2; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.1;
    g.connect(lim);
    bus = { in: g, lim };
    if (ctx.setSinkId) { lim.connect(ctx.destination); }
    else {                                                       // older engines: route through an <audio> element that can pick a device
      const d = ctx.createMediaStreamDestination(); lim.connect(d);
      outEl = document.createElement('audio'); outEl.autoplay = true; outEl.srcObject = d.stream; (document.getElementById('vAudio') || document.body).appendChild(outEl); outEl.play().catch(() => {});
    }
    applyOut();
  }
  function applyOut() {
    if (!ctx || !bus) return;
    const id = C.outId || '';
    const done = (p) => { if (p && p.catch) p.catch(() => { try { (ctx.setSinkId ? ctx.setSinkId('') : outEl.setSinkId('')).catch(() => {}); } catch (e) { /* ignore */ } }); };
    try { if (ctx.setSinkId) done(ctx.setSinkId(id)); else if (outEl && outEl.setSinkId) done(outEl.setSinkId(id)); } catch (e) { /* ignore */ }
    bus.in.gain.setTargetAtTime(deaf ? 0 : C.outVol / 100, ctx.currentTime, 0.02);
  }

  /* ---- other people ---- */
  const volOf = (name) => { const v = C.peerVol[peerKey(name)]; return v == null ? 100 : clamp(+v, 0, 200); };
  function attachPeer(id, stream, name) {
    const c = getCtx(); if (!c || !stream) return false;
    detachPeer(id);
    try {
      const keep = document.createElement('audio'); keep.muted = true; keep.srcObject = stream;     // Chromium only feeds WebAudio from a remote stream that is also attached to an element
      (document.getElementById('vAudio') || document.body).appendChild(keep); keep.play().catch(() => {});
      const src = c.createMediaStreamSource(stream), g = c.createGain();
      const an = c.createAnalyser(); an.fftSize = 512; an.smoothingTimeConstant = 0;
      g.gain.value = volOf(name) / 100; src.connect(g); g.connect(bus.in); g.connect(an);
      peers.set(id, { src, g, an, buf: new Float32Array(512), keep, name });
      return true;
    } catch (e) { return false; }
  }
  function detachPeer(id) {
    const p = peers.get(id); if (!p) return;
    try { p.src.disconnect(); p.g.disconnect(); p.an.disconnect(); } catch (e) { /* ignore */ }
    try { p.keep.pause(); p.keep.srcObject = null; p.keep.remove(); } catch (e) { /* ignore */ }
    peers.delete(id);
  }
  function setPeerVol(id, v, name) {                                 // v: % (0-200) — remembered per person name
    const p = peers.get(id); v = clamp(Math.round(+v), 0, 200);
    if (name) { const o = {}; o[peerKey(name)] = v; C.peerVol = Object.assign({}, C.peerVol, o); clearTimeout(setPeerVol.t); setPeerVol.t = setTimeout(() => { try { store.save({ audio: { peerVol: o } }); } catch (e) { /* ignore */ } }, 400); }
    if (!p) return false;
    p.g.gain.setTargetAtTime(v / 100, ctx.currentTime, 0.02); return true;
  }
  const peerPct = (name) => volOf(name);
  /* level (dB) of one person after their volume, i.e. what you actually hear from them */
  function peerDb(id) { const p = peers.get(id); if (!p) return null; p.an.getFloatTimeDomainData(p.buf); let q = 0; for (let i = 0; i < p.buf.length; i++) q += p.buf[i] * p.buf[i]; return dbOf(Math.sqrt(q / p.buf.length)); }
  function setDeaf(b) { deaf = !!b; applyOut(); }
  function resetPeers() {
    const o = {}; Object.keys(C.peerVol).forEach((k) => { o[k] = 100; }); C.peerVol = {};
    try { store.save({ audio: { peerVol: o } }); } catch (e) { /* ignore */ }
    if (ctx) peers.forEach((p) => p.g.gain.setTargetAtTime(1, ctx.currentTime, 0.02));
    fire({ peerVol: o });
  }

  /* ---- microphone chain ---- */
  function constraints() {
    const vo = C.voiceOnly;
    const base = { echoCancellation: C.echo, noiseSuppression: vo ? true : C.noise, autoGainControl: C.agc, channelCount: 1, sampleRate: 48000 };
    return C.micId ? Object.assign({ deviceId: { exact: C.micId } }, base) : base;
  }
  function build(raw, kind) {
    const c = getCtx(); if (!c) return null;
    const src = c.createMediaStreamSource(raw);
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.Q.value = 0.7;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.7;
    const an = c.createAnalyser(); an.fftSize = 1024; an.smoothingTimeConstant = 0;
    const gate = c.createGain(), comp = c.createDynamicsCompressor(), vol = c.createGain();
    const lim = c.createDynamicsCompressor(), an2 = c.createAnalyser(); an2.fftSize = 1024; an2.smoothingTimeConstant = 0;
    lim.threshold.value = -1.5; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.08;
    const dest = c.createMediaStreamDestination(), mon = c.createGain(); mon.gain.value = 0;
    src.connect(hp); hp.connect(lp); lp.connect(an); lp.connect(gate); gate.connect(comp); comp.connect(vol); vol.connect(lim); lim.connect(dest); lim.connect(an2); lim.connect(mon); mon.connect(bus.in);
    const buf = new Float32Array(an.fftSize), buf2 = new Float32Array(an2.fftSize), g = new Gate();
    const ch = { kind, raw, stream: dest.stream, track: dest.stream.getAudioTracks()[0], st: { inDb: -90, outDb: -90, open: true, thr: -50, floor: -60 }, onDb: null, dead: false };
    const rmsDb = (node, b) => { node.getFloatTimeDomainData(b); let s = 0; for (let i = 0; i < b.length; i++) s += b[i] * b[i]; return dbOf(Math.sqrt(s / b.length)); };
    ch.apply = () => {
      const t = c.currentTime, vo = C.voiceOnly;
      hp.frequency.setTargetAtTime(vo ? 120 : 70, t, 0.02); lp.frequency.setTargetAtTime(vo ? 7000 : 18000, t, 0.02);
      if (C.leveler) { comp.threshold.value = -26; comp.knee.value = 24; comp.ratio.value = 3.5; comp.attack.value = 0.008; comp.release.value = 0.25; }
      else { comp.threshold.value = 0; comp.knee.value = 0; comp.ratio.value = 1; }
      vol.gain.setTargetAtTime(C.micGain / 100, t, 0.03);
      mon.gain.setTargetAtTime(C.monitor ? 1 : 0, t, 0.03);
    };
    const gateOn = () => C.gate || C.voiceOnly;
    ch.tick = () => {
      if (ch.dead) return;
      const now = Date.now(), db = rmsDb(an, buf);
      const open = g.step(db, now, C), pass = gateOn() ? open : true;
      if (pass !== ch.st.open || ch.st.first === undefined) { ch.st.first = 1; gate.gain.setTargetAtTime(pass ? 1 : 0, c.currentTime, pass ? 0.004 : 0.05); }
      ch.st.inDb = db; ch.st.open = pass; ch.st.thr = g.thr; ch.st.floor = g.floor; ch.st.outDb = pass ? rmsDb(an2, buf2) : -90; ch.st.gateOn = gateOn();
      if (ch.onDb) ch.onDb(db);
    };
    ch.timer = setInterval(ch.tick, 20);
    ch.stop = () => {
      ch.dead = true; clearInterval(ch.timer);
      try { [src, hp, lp, an, gate, comp, vol, lim, an2, mon].forEach((n) => n.disconnect()); } catch (e) { /* ignore */ }
      try { raw.getTracks().forEach((x) => { x.onended = null; x.stop(); }); } catch (e) { /* ignore */ }
      if (callChain === ch) callChain = null; if (prevChain === ch) prevChain = null;
    };
    ch.apply();
    return ch;
  }
  /* the room's mic: returns the processed stream to send (raw stream is kept inside the chain and stopped with it) */
  function processMic(raw) {
    stopPreview();
    if (callChain) callChain.stop();
    const ch = build(raw, 'call'); if (!ch) return null;
    callChain = ch; return ch;
  }
  function releaseCall() { if (callChain) callChain.stop(); }
  async function startPreview() {
    if (callChain || prevChain) return true;
    let raw = null;
    try { raw = await navigator.mediaDevices.getUserMedia({ audio: constraints() }); }
    catch (e) { if (C.micId) { try { raw = await navigator.mediaDevices.getUserMedia({ audio: Object.assign({}, constraints(), { deviceId: undefined }) }); } catch (e2) { raw = null; } } }
    if (!raw) return false;
    if (callChain) { raw.getTracks().forEach((x) => x.stop()); return true; }
    prevChain = build(raw, 'preview'); return !!prevChain;
  }
  function stopPreview() { if (prevChain) prevChain.stop(); }
  const active = () => callChain || prevChain;
  const meter = () => { const a = active(); return a ? a.st : null; };
  const isPreview = () => !!prevChain && !callChain;
  function applyAll(keys) {
    const a = active(); if (a) a.apply();
    if (keys && (keys.includes('outId') || keys.includes('outVol'))) applyOut();
  }

  /* calibrate: 2 s silence + 4 s talking -> threshold between my voice and the room */
  function calibrateMic(stage) {
    return new Promise((resolve) => {
      const a = active(); if (!a) { resolve({ ok: false, reason: 'nomic' }); return; }
      const sil = [], talk = [];
      let cur = sil; stage && stage('silence');
      a.onDb = (db) => cur.push(db);
      setTimeout(() => { cur = talk; stage && stage('speak'); }, 2000);
      setTimeout(() => { a.onDb = null; stage && stage('done'); resolve(calibrate(sil, talk)); }, 6000);
    });
  }

  /* mic test: records ~ms of what the room would hear (with my volume applied), then plays it back on the chosen speakers */
  function recordTest(ms) {
    return new Promise((resolve) => {
      const a = active(), c = getCtx();
      if (!a || !c || !bus || typeof MediaRecorder === 'undefined') { resolve(null); return; }
      let rec; try { rec = new MediaRecorder(a.stream); } catch (e) { resolve(null); return; }
      const parts = [];
      rec.ondataavailable = (e) => { if (e.data && e.data.size) parts.push(e.data); };
      rec.onstop = async () => {
        try {
          const buf = await c.decodeAudioData(await new Blob(parts, { type: rec.mimeType || 'audio/webm' }).arrayBuffer());
          const src = c.createBufferSource(); src.buffer = buf; src.connect(bus.in); src.start();
          resolve({ ms: Math.round(buf.duration * 1000) });
        } catch (e) { resolve(null); }
      };
      rec.start();
      setTimeout(() => { try { rec.stop(); } catch (e) { resolve(null); } }, ms);
    });
  }

  /* little two-tone chime to check the speakers */
  function testTone() {
    const c = getCtx(); if (!c) return;
    const t = c.currentTime;
    [[660, 0], [880, 0.22]].forEach(([f, d]) => {
      const o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(0.28, t + d + 0.03); g.gain.exponentialRampToValueAtTime(0.001, t + d + 0.5);
      o.connect(g); g.connect(bus.in); o.start(t + d); o.stop(t + d + 0.55);
    });
  }
  async function devices() {
    let l = []; try { l = await navigator.mediaDevices.enumerateDevices(); } catch (e) { /* ignore */ }
    const ok = (d) => d.deviceId !== 'default' && d.deviceId !== 'communications';
    return { mics: l.filter((d) => d.kind === 'audioinput' && ok(d)), outs: l.filter((d) => d.kind === 'audiooutput' && ok(d)) };
  }

  const api = { DEF, PRESETS, Gate, calibrate, migrate, normalize, profileOf, dbOf, init, cfg, set, applyProfile, onChange: (f) => { listeners.add(f); return () => listeners.delete(f); },
    getCtx, constraints, processMic, releaseCall, startPreview, stopPreview, isPreview, meter, calibrateMic, attachPeer, detachPeer, setPeerVol, peerPct, peerDb, setDeaf, resetPeers, testTone, recordTest, devices,
    hasCall: () => !!callChain };
  return api;
})();
if (typeof module !== 'undefined' && module.exports) module.exports = AXA;
