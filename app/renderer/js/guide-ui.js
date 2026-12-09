'use strict';
/* AxForge — "Game Guide" page (sidebar, under Voice).  The player switches the guide on for a game; while that game is running the overlay
   (see main/guide.js) shows "press F1 to start the lesson".  This page: game list, on/off switch, "try it now", the lesson outline with
   "start from here", progress.  Uses globals of app.js ($, esc, ic, t, toast, lang) at call time and GUIDE_DATA from guide-data.js. */
const GUIDEUI = (() => {
  const CATALOG = [
    { id: 'gta5', n: 'GTA V', ar: 'جي تي أي 5', c: ['#84cc16', '#047857'], e: '🚓', steam: 271590, ready: 1 },
    { id: 're', n: 'Resident Evil', ar: 'ريزدنت إيفل', c: ['#b91c1c', '#1c1917'], e: '🧟' },
    { id: 'rdr2', n: 'Red Dead Redemption 2', ar: 'ريد ديد 2', c: ['#b45309', '#292524'], e: '🤠' },
    { id: 'eldenring', n: 'Elden Ring', ar: 'إلدن رينج', c: ['#ca8a04', '#1c1917'], e: '💍' },
    { id: 'cyberpunk', n: 'Cyberpunk 2077', ar: 'سايبربانك 2077', c: ['#eab308', '#0f172a'], e: '🤖' },
    { id: 'minecraft', n: 'Minecraft', ar: 'ماين كرافت', c: ['#22c55e', '#78350f'], e: '⛏️' }
  ];
  const ART = ['https://cdn.akamai.steamstatic.com/steam/apps/', 'https://cdn.cloudflare.steamstatic.com/steam/apps/'];
  let st = {}, sel = 'gta5', open = -1, bound = false, built = false, q = '';
  const L = (ar, en) => (lang === 'ar' ? ar : en);
  const root = () => document.getElementById('viewGuide');
  const flat = (id) => { const out = []; GUIDE_DATA[id].chapters.forEach((c, ci) => c.steps.forEach((s) => out.push({ ci, s }))); return out; };
  const total = (id) => flat(id).length;
  const cfg = (id) => Object.assign({ on: false, step: 0, running: false, supported: true }, st[id] || {});
  const badge = () => { const b = document.getElementById('guideBadge'); if (!b) return; const any = Object.keys(st).some((k) => st[k].on); b.classList.toggle('hidden', !any); b.textContent = ''; };

  function statusLine(c) {
    if (!c.supported) return { cls: 'bad', txt: L('هذه الميزة تعمل على ويندوز فقط', 'This feature works on Windows only') };
    if (!c.on) return { cls: 'off', txt: L('التعليم متوقف', 'Guide is off') };
    if (c.running) return { cls: 'ok', txt: L('تم اكتشاف اللعبة — اضغط F1 داخل اللعبة', 'Game detected — press F1 inside the game') };
    return { cls: 'wait', txt: L('مفعّل — بانتظار تشغيل اللعبة', 'Enabled — waiting for the game to start') };
  }
  function cardHtml(g) {
    const c = cfg(g.id), on = sel === g.id;
    const art = g.steam ? '<img class="gd-art" alt="" src="' + ART[0] + g.steam + '/library_600x900.jpg" data-i="0" data-id="' + g.steam + '">' : '';
    return '<button class="gd-card' + (on ? ' on' : '') + (g.ready ? '' : ' soon') + '" data-gd="' + g.id + '" style="--c1:' + g.c[0] + ';--c2:' + g.c[1] + '"' + (g.ready ? '' : ' disabled') + '>'
      + '<span class="gd-cov">' + art + '<span class="gd-em">' + g.e + '</span></span>'
      + '<span class="gd-nm">' + esc(lang === 'ar' ? g.ar : g.n) + '</span>'
      + (g.ready ? '<span class="gd-st ' + (c.on ? 'on' : '') + '">' + esc(c.on ? L('مفعّل', 'ON') : L('متوقف', 'OFF')) + '</span>' : '<span class="gd-st soon">' + esc(L('قريبًا', 'Soon')) + '</span>') + '</button>';
  }
  function detailHtml() {
    const g = CATALOG.find((x) => x.id === sel), D = GUIDE_DATA[sel], c = cfg(sel), s = statusLine(c), n = total(sel);
    const done = Math.min(c.step, n), pct = Math.round(done / n * 100);
    const kb = (k, tx) => '<div class="gd-key"><kbd>' + k + '</kbd><span>' + esc(tx) + '</span></div>';
    let idx = 0;
    const chapters = D.chapters.map((ch, ci) => {
      const start = idx, steps = ch.steps.map((st2, si) => { const i = idx++; return '<li class="' + (i === c.step ? 'cur' : (i < c.step ? 'done' : '')) + '"><div class="gd-sn">' + (i + 1) + '</div><div class="gd-sb"><b>' + esc(st2.t[lang]) + '</b><p>' + esc(st2.d[lang]) + '</p>'
        + (st2.k ? '<div class="gd-ks">' + st2.k.map((k) => '<kbd>' + esc(k) + '</kbd>').join('') + '</div>' : '') + '</div><button class="btn ghost sm" data-from="' + i + '">' + esc(L('ابدأ من هنا', 'Start here')) + '</button></li>'; }).join('');
      return '<div class="gd-ch' + (open === ci ? ' open' : '') + '"><button class="gd-chh" data-ch="' + ci + '"><b>' + esc(ch.t[lang]) + '</b><small>' + L(ch.steps.length + ' خطوات', ch.steps.length + ' steps') + '</small>' + ic('arrow') + '</button><ol class="gd-steps">' + steps + '</ol></div>';
    }).join('');
    return '<section class="gd-panel">'
      + '<div class="gd-top"><div class="grow"><h3>' + esc(lang === 'ar' ? g.ar : g.n) + '</h3><div class="gd-stat ' + s.cls + '"><i class="dot"></i><span>' + esc(s.txt) + '</span></div></div>'
      + '<label class="gd-sw"><span>' + esc(c.on ? L('إيقاف التعليم', 'Turn guide off') : L('تفعيل التعليم', 'Turn guide on')) + '</span><button class="sw' + (c.on ? ' on' : '') + '" id="gdSw" role="switch" aria-checked="' + (c.on ? 'true' : 'false') + '"' + (c.supported ? '' : ' disabled') + '></button></label></div>'
      + '<div class="gd-how"><h4>' + esc(L('كيف يعمل؟', 'How it works')) + '</h4>'
      + '<ol><li>' + esc(L('فعّل التعليم من الزر أعلاه.', 'Turn the guide on with the switch above.')) + '</li>'
      + '<li>' + esc(L('شغّل اللعبة. عند اكتشافها تظهر قائمة أعلى يسار الشاشة.', 'Start the game. When it is detected a box appears at the top-left of the screen.')) + '</li>'
      + '<li>' + esc(L('اضغط F1 ليبدأ الشرح، وكرّرها للخطوة التالية. F3 للرجوع وF2 للإغلاق.', 'Press F1 to start the lesson and again for the next step. F3 goes back, F2 closes.')) + '</li></ol>'
      + '<div class="gd-keys">' + kb('F1', L('بدء التعليم / الخطوة التالية', 'Start / next step')) + kb('F3', L('الخطوة السابقة', 'Previous step')) + kb('F2', L('إغلاق القائمة', 'Close the box')) + '</div>'
      + '<p class="gd-warn">' + esc(L('مهم: شغّل اللعبة بوضع «نافذة» أو «نافذة بلا حواف» (Borderless) وإلا لن تظهر القائمة فوق الشاشة الكاملة الحصرية. الاختصارات تعمل فقط أثناء تشغيل اللعبة، فلا تتأثر بقية برامجك.', 'Important: run the game in Windowed or Borderless mode, otherwise the box cannot show above exclusive full screen. The keys work only while the game is running, so your other programs are not affected.')) + '</p>'
      + '<div class="gd-acts"><button class="btn pri sm" id="gdTest"' + (c.on && c.supported ? '' : ' disabled') + '>' + esc(L('جرّبها الآن (25 ثانية)', 'Try it now (25 s)')) + '</button>'
      + '<button class="btn ghost sm" id="gdReset"' + (c.step ? '' : ' disabled') + '>' + esc(L('إعادة التقدّم من البداية', 'Restart progress')) + '</button></div></div>'
      + '<div class="gd-prog"><div class="gd-pt"><b>' + esc(L('تقدّمك في التعليم', 'Your progress')) + '</b><span>' + done + ' / ' + n + ' · ' + pct + '%</span></div><div class="gd-bar"><i style="width:' + pct + '%"></i></div>'
      + '<small>' + esc(L('اختر «ابدأ من هنا» عند أي خطوة لتكمل من نفس المكان داخل اللعبة.', 'Press “Start here” on any step to continue from that point in the game.')) + '</small></div>'
      + '<div class="sec-h"><i class="bar"></i><h3>' + esc(L('فهرس التعليم', 'Lesson outline')) + '</h3><span class="mt">' + esc(L(n + ' خطوة في ' + D.chapters.length + ' أقسام', n + ' steps in ' + D.chapters.length + ' chapters')) + '</span></div>'
      + chapters + '</section>';
  }
  /* ---------- search (offline, see js/guide-search.js) ---------- */
  function resultsHtml() {
    const text = q.trim(); if (!text) return '';
    const r = GUIDESEARCH.search(text), list = r.results || [];
    if (!list.length) return '<div class="gd-empty"><b>' + esc(L('ما لقيت جواب لسؤالك', 'No answer found for that')) + '</b><p>' + esc(L('جرّب كلمات أبسط أو اكتب اسم اللعبة مع السؤال، مثل: «كيف اسرق بيت في ROB RUN».', 'Try simpler words or add the game name, e.g. “how to rob a house in ROB RUN”.')) + '</p></div>';
    const gameOnly = list.every((x) => x.score <= 1);
    return '<div class="gd-rcount">' + esc(L(list.length + ' نتيجة', list.length + ' result' + (list.length > 1 ? 's' : ''))) + '</div>' + list.map((x, i) => {
      const lines = String(x.body[lang] || x.body.en || '').split('\n').filter(Boolean).map((l) => '<p>' + esc(l) + '</p>').join('');
      const chips = x.k ? '<div class="gd-ks">' + x.k.map((k) => '<kbd>' + esc(k) + '</kbd>').join('') + '</div>' : '';
      const chap = x.chap ? '<small class="gd-rchap">' + esc(x.chap[lang]) + '</small>' : '';
      const src = x.src ? '<small class="gd-rsrc">' + esc(x.src[lang]) + '</small>' : '';
      return '<details class="gd-r"' + (i === 0 && !gameOnly ? ' open' : '') + '><summary><span class="gd-rg">' + esc(x.gameName[lang]) + '</span><b>' + esc(x.title[lang]) + '</b></summary><div class="gd-rb">' + chap + lines + chips + src + '</div></details>';
    }).join('');
  }
  function searchHtml() {
    const chips = GUIDESEARCH.SUGGEST.map((s) => '<button class="gd-chip" data-sq="' + esc(s[lang]) + '">' + esc(s[lang]) + '</button>').join('');
    return '<section class="gd-search"><label class="gd-sbox">' + ic('search') + '<input id="gdQ" type="search" autocomplete="off" spellcheck="false" value="' + esc(q) + '" placeholder="' + esc(L('اكتب سؤالك... مثال: كيف اسرق بيت في ROB RUN', 'Ask anything... e.g. how to rob a house in ROB RUN')) + '"></label>'
      + '<div class="gd-sug">' + chips + '</div><div id="gdRes" class="gd-res">' + resultsHtml() + '</div>'
      + '<small class="gd-snote">' + esc(L('البحث يعمل بدون إنترنت وبدون API — الإجابات مكتوبة داخل البرنامج.', 'Search works offline with no API — the answers are written inside the app.')) + '</small></section>';
  }
  function render() {
    const el = root(); if (!el) return;
    const cards = CATALOG.map(cardHtml).join('');
    el.innerHTML = '<section class="ghead vhead"><div class="gh-ic">' + ic('guide') + '</div><div class="grow"><h2>' + esc(L('تعليم اللعبة', 'Game Guide')) + '</h2><p>' + esc(L('شرح خطوة بخطوة فوق اللعبة نفسها، وبحث سريع عن أي سؤال (مثل ROB RUN)، بدون إنترنت وبدون ذكاء اصطناعي.', 'Step-by-step help on top of the game itself, plus instant search for any question (e.g. ROB RUN) — no internet, no AI.')) + '</p></div></section>'
      + searchHtml()
      + '<div class="sec-h"><i class="bar"></i><h3>' + esc(L('الألعاب', 'Games')) + '</h3><span class="mt">' + esc(L('نبدأ بـ GTA V وستُضاف ألعاب أخرى', 'We start with GTA V, more games are coming')) + '</span></div>'
      + '<div class="gd-grid">' + cards + '</div>' + detailHtml();
    el.querySelectorAll('img.gd-art').forEach((im) => {
      im.addEventListener('load', () => im.classList.add('ok'));
      im.addEventListener('error', () => { const i = +im.dataset.i + 1; if (i < ART.length) { im.dataset.i = i; im.src = ART[i] + im.dataset.id + '/library_600x900.jpg'; } else im.remove(); });
    });
    badge();
  }
  async function refresh() { try { st = (await gv.guide.status()) || st; } catch (e) { /* ignore */ } }
  function bind() {
    if (bound) return; bound = true;
    root().addEventListener('click', async (e) => {
      const sq = e.target.closest('[data-sq]'); if (sq) { q = sq.dataset.sq; const i = document.getElementById('gdQ'); if (i) i.value = q; const r = document.getElementById('gdRes'); if (r) r.innerHTML = resultsHtml(); return; }
      const card = e.target.closest('[data-gd]'); if (card && !card.disabled) { sel = card.dataset.gd; render(); return; }
      const chh = e.target.closest('[data-ch]'); if (chh) { const i = +chh.dataset.ch; open = open === i ? -1 : i; render(); return; }
      const from = e.target.closest('[data-from]');
      if (from) { await gv.guide.step(sel, +from.dataset.from); await refresh(); render(); toast(L('تم! ستكمل من هذه الخطوة داخل اللعبة', 'Done! You will continue from this step in the game'), 'ok'); return; }
      if (e.target.closest('#gdSw')) { const c = cfg(sel); st = (await gv.guide.set(sel, !c.on)) || st; render(); toast(cfg(sel).on ? L('تم تفعيل التعليم — شغّل اللعبة', 'Guide enabled — start the game') : L('تم إيقاف التعليم', 'Guide turned off'), cfg(sel).on ? 'ok' : ''); return; }
      if (e.target.closest('#gdTest')) { await gv.guide.test(sel); toast(L('انظر أعلى يسار الشاشة ثم اضغط F1', 'Look at the top-left of your screen and press F1'), 'ok'); return; }
      if (e.target.closest('#gdReset')) { await gv.guide.step(sel, 0); await refresh(); render(); }
    });
    root().addEventListener('input', (e) => { if (e.target.id !== 'gdQ') return; q = e.target.value; const r = document.getElementById('gdRes'); if (r) r.innerHTML = resultsHtml(); });
    try { gv.guide.onStatus((s) => { st = s || st; if (state.view === 'guide') render(); else badge(); }); } catch (e) { /* ignore */ }
  }
  async function init() { bind(); await refresh(); badge(); }
  async function onView(v) { if (v !== 'guide') return; await refresh(); render(); }
  function rerender() { if (state.view === 'guide') render(); }
  return { init, onView, rerender };
})();
