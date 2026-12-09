'use strict';
/* Settings > Audio tab (1.3): devices, my voice, noise gate, others' volume, per-person volume, quick profiles.
   Engine lives in audio.js (AXA). Uses helpers from app.js ($, $$, esc, t, toast, SFX) at call time. */
const AXUI = (() => {
  let raf = 0, bound = false, calib = false, devT = 0;
  const A = () => AXA.cfg();
  const on = () => state.view === 'settings' && curSec === 'audio';

  /* ---------- paint ---------- */
  function paintSw(id, v) { const e = $(id); if (!e) return; e.classList.toggle('on', !!v); e.setAttribute('aria-checked', v ? 'true' : 'false'); }
  function paintRange(id, v, max, out, txt) {
    const r = $(id); if (!r) return; r.value = v; r.style.setProperty('--v', (v / max * 100) + '%');
    const o = $(out); if (o) o.textContent = txt;
  }
  function sync() {
    const c = A();
    paintSw('#swVoiceOnly', c.voiceOnly); paintSw('#swNoise', c.voiceOnly ? true : c.noise); paintSw('#swEcho', c.echo); paintSw('#swAgc', c.agc);
    paintSw('#swGate', c.gate || c.voiceOnly); paintSw('#swLeveler', c.leveler); paintSw('#swMonitor', c.monitor);
    const gl = $('#swNoise'); if (gl) gl.disabled = !!c.voiceOnly;
    const gg = $('#swGate'); if (gg) gg.disabled = !!c.voiceOnly;
    paintRange('#aMicGain', c.micGain, 300, '#aMicGainV', Math.round(c.micGain) + '%');
    paintRange('#aOutVol', c.outVol, 200, '#aOutVolV', Math.round(c.outVol) + '%');
    const thr = c.gateThr; const r = $('#aGateThr'); if (r) { r.value = thr; r.style.setProperty('--v', ((thr + 80) / 70 * 100) + '%'); } const tv = $('#aGateThrV'); if (tv) tv.textContent = Math.round(thr) + ' dB';
    $$('#aGateMode button').forEach((b) => b.classList.toggle('on', (b.dataset.gm === 'auto') === (c.gateAuto !== false)));
    const man = $('#aGateManual'); if (man) man.classList.toggle('hidden', c.gateAuto !== false);
    const gb = $('#aGateBody'); if (gb) gb.classList.toggle('dim', !(c.gate || c.voiceOnly));
    $$('#aProfiles .opt').forEach((b) => b.classList.toggle('on', b.dataset.pf === c.profile));
    const cu = $('#aProfCustom'); if (cu) cu.classList.toggle('hidden', c.profile !== 'custom');
    fillDevs(); syncPeers();
    const sn = $('#snAudio'); if (sn) { const k = c.profile; sn.textContent = t('a_pf_' + k); sn.className = 'sn-st' + (k === 'strict' ? ' ok' : ''); }
  }

  /* ---------- devices ---------- */
  async function fillDevs() {
    const d = await AXA.devices(), c = A();
    const opt = (x, sel) => '<option value="' + esc(x.deviceId) + '"' + (x.deviceId === sel ? ' selected' : '') + '>' + esc(x.label || x.deviceId.slice(0, 8)) + '</option>';
    const def = '<option value="">' + esc(t('v_set_def')) + '</option>';
    const m = $('#aMic'), o = $('#aOut'); if (!m || !o) return;
    m.innerHTML = def + d.mics.map((x) => opt(x, c.micId)).join('');
    o.innerHTML = def + d.outs.map((x) => opt(x, c.outId)).join('');
    if (!d.outs.length) o.disabled = true; else o.disabled = false;
  }

  /* ---------- live meter ---------- */
  function loop() {
    cancelAnimationFrame(raf);
    const tick = () => {
      if (!on()) { raf = 0; return; }
      const m = AXA.meter(), fill = $('#aMeter'), thr = $('#aMeterThr'), st = $('#aMeterTxt'), out = $('#aMeterOut');
      const pos = (db) => Math.max(0, Math.min(100, (db + 80) / 80 * 100));
      if (m && fill) {
        fill.style.width = pos(m.inDb) + '%'; fill.classList.toggle('mute', m.gateOn && !m.open);
        if (out) out.style.width = pos(m.outDb) + '%';
        if (thr) { thr.style.insetInlineStart = pos(m.thr) + '%'; thr.classList.toggle('hidden', !m.gateOn); }
        if (st) { st.textContent = m.gateOn ? t(m.open ? 'a_st_open' : 'a_st_closed') : t('a_st_nogate'); st.dataset.s = m.gateOn ? (m.open ? 'ok' : 'off') : 'off'; }
      } else if (fill) { fill.style.width = '0%'; if (st) { st.textContent = t('a_st_nomic'); st.dataset.s = 'off'; } }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }
  async function startPreview() {
    const ok = await AXA.startPreview();
    if (!on()) { AXA.stopPreview(); return; }
    if (!ok) { const st = $('#aMeterTxt'); if (st) st.textContent = t('v_mic_denied'); }
    fillDevs(); loop();
  }

  /* ---------- people in the room ---------- */
  function syncPeers() {
    const box = $('#aPeers'); if (!box) return;
    const list = (typeof VOICE !== 'undefined' && VOICE.peers) ? VOICE.peers() : [];
    if (!list.length) { box.innerHTML = '<p class="a-hint">' + esc(t(VOICE && VOICE.inRoom && VOICE.inRoom() ? 'a_peers_alone' : 'a_peers_none')) + '</p>'; return; }
    if (box.contains(document.activeElement) && document.activeElement.matches('input[type=range]')) {         // do not rebuild while a slider is being dragged
      list.forEach((p) => { const o = box.querySelector('[data-pv="' + CSS.escape(p.id) + '"]'); if (o && o !== document.activeElement) { o.value = Math.round(p.vol * 100); o.style.setProperty('--v', (o.value / 200 * 100) + '%'); if (o.nextElementSibling) o.nextElementSibling.textContent = o.value + '%'; } });
      return;
    }
    box.innerHTML = list.map((p) => '<div class="srow"><div class="tx"><b>' + esc(p.name) + '</b></div><div class="rng"><input type="range" min="0" max="200" step="1" value="' + Math.round(p.vol * 100) + '" data-pv="' + esc(p.id) + '" style="--v:' + (p.vol * 100 / 2) + '%"><output>' + Math.round(p.vol * 100) + '%</output></div></div>').join('');
  }

  /* ---------- calibration ---------- */
  async function doCalibrate() {
    if (calib) return;
    const btn = $('#aCalib'), msg = $('#aCalibMsg');
    if (!AXA.meter()) { toast(t('v_mic_denied'), 'bad'); return; }
    calib = true; btn.disabled = true; SFX.play('click');
    const r = await AXA.calibrateMic((s) => { if (msg) msg.textContent = t(s === 'silence' ? 'a_cal_silence' : (s === 'speak' ? 'a_cal_speak' : 'a_cal_wait')); });
    calib = false; btn.disabled = false;
    if (r.ok) { AXA.set({ gateAuto: false, gate: true, gateThr: r.thr }); if (msg) msg.textContent = t('a_cal_ok', { n: r.thr }); SFX.play('success'); }
    else { if (msg) msg.textContent = t(r.reason === 'close' ? 'a_cal_close' : 'a_cal_quiet'); SFX.play('error'); }
    sync();
  }

  /* ---------- events ---------- */
  function range(id, key) {
    const r = $(id); if (!r) return;
    r.addEventListener('input', () => { AXA.set({ [key]: +r.value }); sync(); });
  }
  function bind() {
    if (bound) return; bound = true;
    const sw = (id, fn) => { const e = $(id); if (e) e.addEventListener('click', () => { if (e.disabled) return; const v = !e.classList.contains('on'); fn(v); sync(); SFX.play(v ? 'on' : 'off'); }); };
    sw('#swVoiceOnly', (v) => AXA.set(v ? { voiceOnly: true, noise: true, gate: true } : { voiceOnly: false }));
    sw('#swNoise', (v) => AXA.set({ noise: v }));
    sw('#swEcho', (v) => AXA.set({ echo: v }));
    sw('#swAgc', (v) => AXA.set({ agc: v }));
    sw('#swGate', (v) => AXA.set({ gate: v }));
    sw('#swLeveler', (v) => AXA.set({ leveler: v }));
    sw('#swMonitor', (v) => AXA.set({ monitor: v }));
    range('#aMicGain', 'micGain'); range('#aOutVol', 'outVol'); range('#aGateThr', 'gateThr');
    $('#aMic').addEventListener('change', async (e) => { AXA.set({ micId: e.target.value }); if (!AXA.hasCall()) { AXA.stopPreview(); await startPreview(); } });
    $('#aOut').addEventListener('change', (e) => AXA.set({ outId: e.target.value }));
    $('#aGateMode').addEventListener('click', (e) => { const b = e.target.closest('[data-gm]'); if (b) { AXA.set({ gateAuto: b.dataset.gm === 'auto', gate: true }); sync(); SFX.play('click'); } });
    $('#aProfiles').addEventListener('click', (e) => { const b = e.target.closest('[data-pf]'); if (b) { AXA.applyProfile(b.dataset.pf); sync(); SFX.play('click'); } });
    $('#aTestOut').addEventListener('click', () => { AXA.testTone(); });
    $('#aCalib').addEventListener('click', doCalibrate);
    $('#aReset').addEventListener('click', () => { AXA.resetPeers(); syncPeers(); SFX.play('click'); });
    $('#aPeers').addEventListener('input', (e) => {
      const id = e.target.dataset && e.target.dataset.pv; if (!id) return;
      const v = +e.target.value; e.target.style.setProperty('--v', (v / 200 * 100) + '%'); if (e.target.nextElementSibling) e.target.nextElementSibling.textContent = v + '%';
      try { VOICE.setPeerVolume(id, v); } catch (err) { /* ignore */ }
    });
    try { navigator.mediaDevices.addEventListener('devicechange', () => { clearTimeout(devT); devT = setTimeout(() => { if (on()) fillDevs(); }, 300); }); } catch (e) { /* ignore */ }
    AXA.onChange(() => { try { sync(); } catch (e) { /* ignore */ } });
  }

  /* ---------- hooks from app.js ---------- */
  function init() { bind(); sync(); }
  function onSec(id) {
    if (id === 'audio' && state.view === 'settings') { sync(); if (!AXA.hasCall()) startPreview(); else loop(); }
    else { AXA.stopPreview(); cancelAnimationFrame(raf); }
  }
  function onView(v) { if (v !== 'settings') { AXA.stopPreview(); cancelAnimationFrame(raf); } }
  return { init, sync, syncPeers, onSec, onView };
})();
