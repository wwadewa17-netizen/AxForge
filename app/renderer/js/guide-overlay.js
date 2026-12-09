'use strict';
/* The overlay window: shows the hint, then the lesson of the chosen game.  Main process sends {mode:'hint'|'lesson'|'hidden', key:'next'|'prev'|undefined, step, lang, keys}. */
(function () {
  const root = document.getElementById('root');
  let game = 'gta5', lang = 'ar', mode = 'hidden', idx = 0, keys = { next: 'F1', close: 'F2', prev: 'F3' };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const L = (ar, en) => (lang === 'ar' ? ar : en);
  const flat = () => {
    const g = GUIDE_DATA[game]; const out = [];
    g.chapters.forEach((c) => c.steps.forEach((s) => out.push({ chap: c.t[lang], s })));
    return out;
  };
  const head = (sub) => '<div class="gp-h"><div class="gp-logo">A</div><div><b>' + esc(L('تعليم ', 'Guide · ') + GUIDE_DATA[game].name[lang]) + '</b><small>AxForge' + (sub ? ' · ' + esc(sub) : '') + '</small></div><span class="gp-live">' + esc(L('مفعّل', 'ON')) + '</span></div>';
  function hint() {
    root.innerHTML = '<div class="gp compact">' + head() + '<div class="gp-body"><p class="gp-hint">'
      + esc(L('إذا بدك أشغّل التعليم اكبس', 'To start the guide press')) + ' <kbd>' + keys.next + '</kbd><br>' + esc(L('لإغلاق هذه القائمة اكبس', 'To close this box press')) + ' <kbd>' + keys.close + '</kbd></p></div></div>';
  }
  function lesson() {
    const list = flat(); if (idx < 0) idx = 0;
    if (idx >= list.length) {
      root.innerHTML = '<div class="gp">' + head() + '<div class="gp-body"><p class="gp-done">' + esc(L('🎉 خلّصت كل خطوات التعليم! تقدر ترجع للبداية بالضغط على', '🎉 You finished every step! Press')) + ' <kbd>' + keys.prev + '</kbd> ' + esc(L('للرجوع، أو', 'to go back, or')) + ' <kbd>' + keys.close + '</kbd> ' + esc(L('للإغلاق.', 'to close.')) + '</p></div></div>';
      return;
    }
    const it = list[idx], pct = Math.round((idx + 1) / list.length * 100);
    const chips = (it.s.k || []).map((k) => '<kbd>' + esc(k) + '</kbd>').join('');
    root.innerHTML = '<div class="gp">' + head(L('خطوة ', 'Step ') + (idx + 1) + '/' + list.length)
      + '<div class="gp-body"><div class="gp-chap">' + esc(it.chap) + '</div><div class="gp-t">' + esc(it.s.t[lang]) + '</div><div class="gp-d">' + esc(it.s.d[lang]) + '</div>'
      + (chips ? '<div class="gp-keys">' + chips + '</div>' : '') + '</div>'
      + '<div class="gp-prog"><i style="width:' + pct + '%"></i></div><div class="gp-n"><span>' + (idx + 1) + ' / ' + list.length + '</span><span>' + pct + '%</span></div>'
      + '<div class="gp-f"><span><kbd>' + keys.next + '</kbd>' + esc(L('الخطوة التالية', 'Next step')) + '</span><span><kbd>' + keys.prev + '</kbd>' + esc(L('السابقة', 'Previous')) + '</span><span><kbd>' + keys.close + '</kbd>' + esc(L('إغلاق', 'Close')) + '</span></div></div>';
  }
  function paint() {
    document.documentElement.lang = lang; document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    if (mode === 'hint') hint(); else if (mode === 'lesson') lesson(); else root.innerHTML = '';
  }
  window.guideOverlay.onMessage((m) => {
    if (!m || !GUIDE_DATA[m.game || game]) return;
    game = m.game || game; lang = m.lang || lang; keys = m.keys || keys;
    if (typeof m.step === 'number' && m.mode !== 'hidden' && !m.key) idx = m.step;
    if (m.mode === 'lesson' && m.key) {
      const max = flat().length;                     // one past the last step = the "finished" screen
      if (mode !== 'lesson') { /* just opened: show the saved step */ }
      else if (m.key === 'next') idx = Math.min(idx + 1, max);
      else if (m.key === 'prev') idx = Math.max(idx - 1, 0);
      window.guideOverlay.saveStep(game, Math.min(idx, max - 1));
    }
    mode = m.mode; paint();
  });
  window.guideOverlay.state().then((s) => { if (s) { lang = s.lang || lang; idx = s.step || 0; game = GUIDE_DATA[s.game] ? s.game : game; } });
})();
