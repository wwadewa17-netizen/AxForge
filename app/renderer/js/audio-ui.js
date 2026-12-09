'use strict';
/* Settings > Audio (1.6, simple): choose microphone + speakers, my volume, others' volume, test microphone, test speakers.
   Engine lives in audio.js (AXA). Uses helpers from app.js ($, $$, esc, t, toast, SFX) at call time. */
const AXUI = (() => {
  let raf = 0, bound = false, devT = 0, testing = false, msg = '';
  const A = () => AXA.cfg();
  const on = () => state.view === 'settings' && curSec === 'audio';

  /* ---------- paint ---------- */
  function paintRange(id, v, max, out, txt) {
    const r = $(id); if (!r) return; r.value = v; r.style.setProperty('--v', (v / max * 100) + '%');
    const o = $(out); if (o) o.textContent = txt;
  }
  function sync() {
    const c = A();
    paintRange('#aMicGain', c.micGain, 300, '#aMicGainV', Math.round(c.micGain) + '%');
    paintRange('#aOutVol', c.outVol, 200, '#aOutVolV', Math.round(c.outVol) + '%');
    const tm = $('#aTestMicTxt'); if (tm && !testing) tm.textContent = t('a_tm_btn');
    fillDevs();
    const sn = $('#snAudio'); if (sn) { sn.textContent = ''; sn.className = 'sn-st'; }
  }

  /* ---------- devices ---------- */
  async function fillDevs() {
    const d = await AXA.devices(), c = A();
    const opt = (x, sel) => '<option value="' + esc(x.deviceId) + '"' + (x.deviceId === sel ? ' selected' : '') + '>' + esc(x.label || x.deviceId.slice(0, 8)) + '</option>';
    const def = '<option value="">' + esc(t('v_set_def')) + '</option>';
    const m = $('#aMic'), o = $('#aOut'); if (!m || !o) return;
    m.innerHTML = def + d.mics.map((x) => opt(x, c.micId)).join('');
    o.innerHTML = def + d.outs.map((x) => opt(x, c.outId)).join('');
    o.disabled = !d.outs.length;
  }

  /* ---------- live level meter ---------- */
  function loop() {
    cancelAnimationFrame(raf);
    const tick = () => {
      if (!on()) { raf = 0; return; }
      const m = AXA.meter(), fill = $('#aMeter'), st = $('#aMeterTxt');
      const pos = (db) => Math.max(0, Math.min(100, (db + 80) / 80 * 100));
      if (m && fill) {
        fill.style.width = pos(m.inDb) + '%';
        if (st) { st.textContent = msg || t('a_s_live'); st.dataset.s = 'ok'; }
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

  /* ---------- mic test: record 4 s, then hear it back ---------- */
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function testMic() {
    if (testing) return;
    if (!AXA.meter()) await startPreview();
    if (!AXA.meter()) { toast(t('v_mic_denied'), 'bad'); return; }
    testing = true; const btn = $('#aTestMic'), tm = $('#aTestMicTxt'); btn.disabled = true; SFX.play('click');
    msg = t('a_tm_rec'); if (tm) tm.textContent = t('a_tm_recbtn');
    const r = await AXA.recordTest(4000);
    if (!r) { msg = ''; testing = false; btn.disabled = false; sync(); toast(t('a_tm_fail'), 'bad'); return; }
    msg = t('a_tm_play'); if (tm) tm.textContent = t('a_tm_playbtn');
    await wait(r.ms + 300);
    msg = ''; testing = false; btn.disabled = false; sync();
  }

  /* ---------- events ---------- */
  function range(id, key) {
    const r = $(id); if (!r) return;
    r.addEventListener('input', () => { AXA.set({ [key]: +r.value }); sync(); });
  }
  function bind() {
    if (bound) return; bound = true;
    range('#aMicGain', 'micGain'); range('#aOutVol', 'outVol');
    $('#aMic').addEventListener('change', async (e) => { AXA.set({ micId: e.target.value }); if (!AXA.hasCall()) { AXA.stopPreview(); await startPreview(); } });
    $('#aOut').addEventListener('change', (e) => AXA.set({ outId: e.target.value }));
    $('#aTestOut').addEventListener('click', () => { AXA.testTone(); });
    $('#aTestMic').addEventListener('click', testMic);
    try { navigator.mediaDevices.addEventListener('devicechange', () => { clearTimeout(devT); devT = setTimeout(() => { if (on()) fillDevs(); }, 300); }); } catch (e) { /* ignore */ }
    AXA.onChange(() => { try { sync(); } catch (e) { /* ignore */ } });
  }

  /* ---------- hooks from app.js ---------- */
  function init() {
    bind();
    // the advanced options (profiles, noise gate, monitor...) are gone from the UI: put everybody on the default, balanced setup
    try { const c = A(); if (c.profile !== 'balanced' || c.monitor) { AXA.applyProfile('balanced'); AXA.set({ monitor: false }); } } catch (e) { /* ignore */ }
    sync();
  }
  function onSec(id) {
    if (id === 'audio' && state.view === 'settings') { sync(); if (!AXA.hasCall()) startPreview(); else loop(); }
    else { AXA.stopPreview(); cancelAnimationFrame(raf); }
  }
  function onView(v) { if (v !== 'settings') { AXA.stopPreview(); cancelAnimationFrame(raf); } }
  return { init, sync, onSec, onView };
})();
