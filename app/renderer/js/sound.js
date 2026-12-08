"use strict";
/* AxForge SFX — fully synthesized with WebAudio (no audio files).
   Signal chain: voice -> master gain -> soft compressor -> (dry + light reverb) -> output. */
const SFX = (() => {
  let ctx = null, master = null, wet = null;
  const cfg = { enabled: true, volume: 0.6, hover: true };
  let lastHover = 0;

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC({ latencyHint: 'interactive' });
      master = ctx.createGain();
      master.gain.value = cfg.volume;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.12;
      // tiny generated reverb tail
      const len = Math.floor(ctx.sampleRate * 0.9);
      const ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = ir.getChannelData(c);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
      }
      const conv = ctx.createConvolver(); conv.buffer = ir;
      wet = ctx.createGain(); wet.gain.value = 0.22;
      master.connect(comp);
      comp.connect(ctx.destination);
      comp.connect(conv); conv.connect(wet); wet.connect(ctx.destination);
      return true;
    } catch (e) { ctx = null; return false; }
  }

  const ok = () => cfg.enabled && cfg.volume > 0 && init();

  /** one enveloped oscillator */
  function tone(o) {
    const t0 = ctx.currentTime + (o.at || 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f, t0);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t0 + (o.glide || o.d));
    const a = o.a == null ? 0.004 : o.a, peak = o.v == null ? 0.25 : o.v;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.d);
    let node = osc;
    if (o.lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; osc.connect(f); node = f; }
    node.connect(g); g.connect(master);
    osc.start(t0); osc.stop(t0 + o.d + 0.05);
  }
  /** filtered noise burst (swooshes) */
  function noise(o) {
    const t0 = ctx.currentTime + (o.at || 0);
    const len = Math.floor(ctx.sampleRate * o.d);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = o.q || 1.2;
    f.frequency.setValueAtTime(o.f, t0);
    f.frequency.exponentialRampToValueAtTime(o.to || o.f, t0 + o.d);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(o.v || 0.2, t0 + o.d * 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.d);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t0);
  }

  const N = { C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880, C6: 1046.5, E6: 1318.5, G6: 1568, A4: 440, E4: 329.63 };

  const SOUNDS = {
    hover() { tone({ f: 2400, to: 3000, d: 0.035, v: 0.045, type: 'sine' }); },
    click() { tone({ f: 620, to: 420, d: 0.07, v: 0.2, type: 'triangle', lp: 3200 }); tone({ f: 1240, d: 0.04, v: 0.06, at: 0.004 }); },
    nav() { tone({ f: N.E5, d: 0.16, v: 0.16, type: 'triangle', lp: 4000 }); tone({ f: N.A5, d: 0.2, v: 0.1, at: 0.045, type: 'sine' }); },
    open() { noise({ f: 500, to: 3600, d: 0.28, v: 0.1, q: 0.9 }); tone({ f: 300, to: 760, d: 0.22, v: 0.12, type: 'sine' }); tone({ f: N.G5, d: 0.3, v: 0.1, at: 0.12 }); },
    close() { noise({ f: 3000, to: 420, d: 0.22, v: 0.08, q: 0.9 }); tone({ f: 640, to: 260, d: 0.2, v: 0.1, type: 'sine' }); },
    search() { noise({ f: 700, to: 5200, d: 0.2, v: 0.09, q: 1.4 }); tone({ f: N.C6, d: 0.1, v: 0.08, at: 0.12 }); },
    success() { [N.C5, N.E5, N.G5, N.C6].forEach((f, i) => tone({ f, d: 0.4, v: 0.14, at: i * 0.07, type: 'triangle', lp: 5200 })); },
    error() { tone({ f: 180, to: 130, d: 0.22, v: 0.22, type: 'sawtooth', lp: 900 }); tone({ f: 170, to: 120, d: 0.22, v: 0.2, at: 0.13, type: 'sawtooth', lp: 900 }); },
    toast() { tone({ f: N.G5, d: 0.2, v: 0.12, type: 'sine' }); tone({ f: N.C6, d: 0.28, v: 0.1, at: 0.08, type: 'sine' }); },
    free() { [N.E5, N.G5, N.C6, N.E6, N.G6].forEach((f, i) => tone({ f, d: 0.5, v: 0.1, at: i * 0.06, type: 'sine' }));
             noise({ f: 6000, to: 9000, d: 0.5, v: 0.03, q: 3, at: 0.1 }); },
    on() { tone({ f: 520, d: 0.09, v: 0.16, type: 'triangle' }); tone({ f: 780, d: 0.14, v: 0.16, at: 0.07, type: 'triangle' }); },
    off() { tone({ f: 780, d: 0.09, v: 0.14, type: 'triangle' }); tone({ f: 480, d: 0.14, v: 0.14, at: 0.07, type: 'triangle' }); },
    tick() { tone({ f: 1700, d: 0.03, v: 0.09, type: 'square', lp: 4200 }); },
    startup() { [N.A4 * 0.75, N.E4 * 1.5, N.A4, N.E5, N.A5].forEach((f, i) => tone({ f, d: 0.7, v: 0.11, at: i * 0.09, type: 'sine' }));
                noise({ f: 300, to: 4200, d: 0.6, v: 0.06, q: 0.8 }); }
  };

  function play(name) {
    if (!ok()) return;
    if (name === 'hover') {
      if (!cfg.hover) return;
      const n = performance.now(); if (n - lastHover < 70) return; lastHover = n;
    }
    const fn = SOUNDS[name]; if (!fn) return;
    try { fn(); } catch (e) { /* audio must never break the UI */ }
  }

  function configure(c) {
    Object.assign(cfg, c || {});
    if (master) master.gain.setTargetAtTime(cfg.volume, ctx.currentTime, 0.02);
  }

  /** Wire delegated UI sounds. */
  function bind(root) {
    const R = root || document;
    R.addEventListener('pointerover', (e) => {
      const el = e.target.closest && e.target.closest('.card,.rail-item,.chip,.btn,.seg button,.tgl,.opt,.sub-item,.free-card');
      if (!el || el.disabled || (e.relatedTarget && el.contains(e.relatedTarget))) return;
      play('hover');
    });
    R.addEventListener('click', (e) => {
      const el = e.target.closest && e.target.closest('button,.card,select,.chip,.opt');
      if (!el || el.dataset.silent) return;
      if (el.classList.contains('rail-item')) play('nav');
      else if (el.classList.contains('card') || el.classList.contains('free-card')) play('open');
      else play(el.dataset.sfx || 'click');
    });
  }

  return { play, configure, bind, init, get cfg() { return cfg; } };
})();
