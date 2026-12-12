"use strict";
/* AxForge renderer. All network access goes through the preload bridge (window.gv). */
const $=(s,r)=>(r||document).querySelector(s);
const $$=(s,r)=>Array.from((r||document).querySelectorAll(s));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>Number(n).toLocaleString('en-US');
const ic=n=>'<i class="ico">'+(ICONS[n]||'')+'</i>';

let SET={theme:'dark',bgHue:null,lang:'ar',sound:{enabled:true,volume:.6,hover:true},notifyFree:true,notifyNew:true,closeToTray:false};
let lang='ar', theme='dark';
const saveSet=patch=>{ try{ return gv.settings.set(patch); }catch(e){ return null; } };
function t(k,v){ let s=(I18N[lang]&&I18N[lang][k]); if(s==null) s=I18N.ar[k]; if(s==null) s=k; if(v) Object.keys(v).forEach(x=>{s=s.split('{'+x+'}').join(v[x]);}); return s; }

/* ================= network (via main process) ================= */
function httpErr(r){ const e=new Error(r.error||('HTTP '+r.status)); e.status=r.status; return e; }
async function apiGet(url){ const r=await gv.net.request({url,method:'GET'}); if(!r.ok) throw httpErr(r); return r; }
const apiJson=async u=>JSON.parse((await apiGet(u)).text);
function openExternal(url){ gv.openExternal(url); }
function toast(msg,kind,sfx){
  if($$('#toasts .toast').some(x=>x.textContent===msg)) return;
  const el=document.createElement('div');el.className='toast'+(kind?' '+kind:'');el.textContent=msg;$('#toasts').appendChild(el);
  if(sfx!==false) SFX.play(kind==='bad'?'error':(kind==='ok'?'success':'toast'));
  setTimeout(()=>{el.style.opacity='0';el.style.transition='.4s';setTimeout(()=>el.remove(),400);},4800);
}
// graceful image fallback (no inline handlers: CSP forbids them)
const BADIMG=new Set();                                  // game keys whose picture failed everywhere: they are removed from every list
function dropBroken(i){
  const c=i.closest&&i.closest('.card,.free-card,.art-card'); if(!c) return;
  if(c.dataset.k) BADIMG.add(c.dataset.k);
  const inGrid=c.classList.contains('card');
  c.remove();
  if(inGrid){ if(state&&state.items) state.items=state.items.filter(x=>!BADIMG.has(x.key)); clearTimeout(dropBroken.t); dropBroken.t=setTimeout(()=>{ try{ refreshMeta(); }catch(e){} },120); }
  else if(c.classList.contains('free-card')){ try{ epicFree.now=epicFree.now.filter(x=>!BADIMG.has(x.key)); epicFree.soon=epicFree.soon.filter(x=>!BADIMG.has(x.key)); $('#freeSec').classList.toggle('hidden',!epicFree.now.length); badges(); }catch(e){} }
}
function imgFailed(i){
  if(!i||i.tagName!=='IMG') return;
  if(i.dataset.fb&&!i.dataset.fbd){ i.dataset.fbd='1'; i.src=i.dataset.fb; return; }
  dropBroken(i);
}
document.addEventListener('error',e=>imgFailed(e.target),true);
document.addEventListener('load',e=>{ const i=e.target; if(i&&i.tagName==='IMG'&&i.naturalWidth<=2&&i.closest&&i.closest('.card,.free-card,.art-card')) imgFailed(i); },true);   // 1x1 placeholders count as 'no picture'

/* ================= i18n / theme ================= */
function paintIcons(){ $$('[data-ic]').forEach(e=>{ if(!e.dataset.done){ e.innerHTML=ICONS[e.dataset.ic]||''; e.dataset.done='1'; } }); }
function applyStatic(){
  $$('[data-ta]').forEach(e=>{e.setAttribute('aria-label',t(e.dataset.ta)); e.title=t(e.dataset.ta);});
  $$('[data-t]').forEach(e=>{e.title=t(e.dataset.t); e.setAttribute('aria-label',t(e.dataset.t));});
  $$('[data-i]').forEach(e=>{e.textContent=t(e.dataset.i);});
  $$('[data-ih]').forEach(e=>{e.innerHTML=t(e.dataset.ih);});
  $$('[data-ph]').forEach(e=>{e.placeholder=t(e.dataset.ph);});
}
function applyTheme(){ try{ syncSetNav(); }catch(e){} document.documentElement.dataset.theme=theme; try{ XMAS.set(theme==='xmas'); }catch(e){} $$('#optTheme .opt,#qTheme button').forEach(b=>b.classList.toggle('on',b.dataset.th===theme)); applyBg(); syncOverlay(); }
/* window-control buttons (minimise / maximise / close) are drawn by Windows: give them exactly the titlebar colour of the page, whatever theme or tint is active */
let _ovT=[], _ovCv=null, _ovLast='';
/* any CSS colour (rgb / hsl / color() / named) -> [r,g,b], via a 1px canvas so the result never depends on how the browser prints it */
function cssToRgb(css){
  try{
    _ovCv=_ovCv||document.createElement('canvas'); _ovCv.width=_ovCv.height=1;
    const c=_ovCv.getContext('2d',{willReadFrequently:true}); c.clearRect(0,0,1,1);
    c.fillStyle='#000'; c.fillStyle=css; c.fillRect(0,0,1,1);
    const d=c.getImageData(0,0,1,1).data; return [d[0],d[1],d[2]];
  }catch(e){ return null; }
}
function pushOverlay(force){
  try{
    const tb=document.querySelector('.titlebar'); if(!tb||!window.gv||!gv.setTitlebar) return;
    const rgb=cssToRgb(getComputedStyle(tb).backgroundColor)||cssToRgb(getComputedStyle(document.body).backgroundColor); if(!rgb) return;
    const [r,g,b]=rgb, hex='#'+rgb.map(x=>x.toString(16).padStart(2,'0')).join('');
    const lum=(0.2126*r+0.7152*g+0.0722*b)/255;
    const sym=lum>0.55?'#26304f':(theme==='xmas'?'#ffe9c2':'#cfd6f2');
    const key=hex+sym; if(!force&&key===_ovLast) return; _ovLast=key;
    gv.setTitlebar(hex,sym);
  }catch(e){}
}
/* window-control buttons (minimise / maximise / close) are drawn by Windows: give them exactly the page's colour whatever theme or tint is active.
   Called several times after a change: the first call can race with the main process's own fallback colour, the later ones always win. */
function syncOverlay(){
  _ovT.forEach(clearTimeout); _ovT=[]; _ovLast='';
  pushOverlay(true);
  requestAnimationFrame(()=>pushOverlay(true));
  [60,200,500,1200].forEach(ms=>_ovT.push(setTimeout(()=>{ _ovLast=''; pushOverlay(true); },ms)));
}
/* custom background tint: derives every background surface from one hue, adapting to day/night */
const BG_VARS=['--tbc','--bg','--bg2','--panel','--panel2','--elev','--splash','--glass','--scrim','--ska','--skb','--glow1','--glow2','--line','--line2','--hov'];
function applyBg(){
  const st=document.documentElement.style, h=SET.bgHue;
  if(h===null||h===undefined||isNaN(h)){ BG_VARS.forEach(v=>st.removeProperty(v)); }
  else{
    const L=theme==='light', hs=(s,l,a)=>a===undefined?`hsl(${h},${s}%,${l}%)`:`hsla(${h},${s}%,${l}%,${a})`;
    const m={
      '--tbc':L?hs(70,94):hs(55,6), '--bg':L?hs(70,94):hs(55,6), '--bg2':L?hs(65,90):hs(50,9), '--panel':L?hs(70,98):hs(45,11),
      '--panel2':L?hs(70,96):hs(42,13), '--elev':L?hs(60,93):hs(40,17),
      '--splash':L?hs(70,95):hs(55,5), '--glass':L?hs(70,96,.78):hs(55,6,.72), '--scrim':L?hs(50,20,.42):hs(60,4,.68),
      '--ska':L?hs(55,89):hs(45,13), '--skb':L?hs(65,95):hs(42,18),
      '--glow1':hs(L?85:90,L?60:50,L?.22:.28), '--glow2':`hsla(${(h+40)%360},${L?85:90}%,${L?60:50}%,${L?.16:.18})`,
      '--line':L?hs(50,30,.10):hs(70,75,.12), '--line2':L?hs(50,30,.18):hs(70,75,.22), '--hov':L?hs(60,40,.07):hs(70,75,.09)
    };
    for(const k in m) st.setProperty(k,m[k]);
  }
  $$('#bgSwatches .swc').forEach(b=>{ const bh=b.dataset.hue===''?null:+b.dataset.hue; b.classList.toggle('on',bh===(h??null)); });
  const r=$('#bgHue'); if(r) r.value=(h===null||h===undefined)?0:h;
}
function setBgHue(h){ SET.bgHue=h; const sv=saveSet({bgHue:h}); applyBg(); syncOverlay(); try{ Promise.resolve(sv).then(syncOverlay,syncOverlay); }catch(e){} }
function applyLang(){ try{ syncSetNav(); }catch(e){}
  const h=document.documentElement; h.lang=lang; h.dir=lang==='ar'?'rtl':'ltr'; document.title=t('title');
  applyStatic(); $$('#optLang .opt,#qLang button').forEach(b=>b.classList.toggle('on',b.dataset.lg===lang));
  $('#diagBtn').textContent=t('diag_run');
}
const gName=g=>lang==='ar'?g.ar:g.n;
const rl=raw=>lang==='ar'?(SLAB[raw]||raw):raw;

/* ================= state ================= */
const state={q:'',genres:[],mp:false,mode:'any',players:0,online:false,onPlayers:0,source:'all',price:'all',deals:false,budget:15,sort:'rel',
  steam:{start:0,total:0,done:false},epic:{start:0,total:0,done:false},
  items:[],seen:new Set(),loading:false,rid:0,searched:false,errors:{},pqGenres:[],pqTerm:'',limited:false,cur:null,view:'home',tab:'all',epicVia:''};
const conn={steam:null,epic:null};
let homeTrend=[];
const reg=new Map(), detailCache=new Map();
const epicFree={now:[],soon:[],dnow:[],dsoon:[],ts:0,cached:false,stale:false,error:null,loading:false};
const epicDeals={now:[],soon:[],ts:0,cached:false,stale:false,error:null,loading:false};
const steamDeals={free:[],deals:[],ts:0,error:null,loading:false};
const PAGE=36;

function parseQuery(raw){
  let s=(raw||'').trim().toLowerCase().replace(/[\u064B-\u0652]/g,'').replace(/عالم\s+مفتوح/g,'open world');
  const genres=state.genres.map(k=>GENRES.find(g=>g.k===k)).filter(Boolean);
  const addG=g=>{ if(g&&!genres.some(x=>x.k===g.k)) genres.push(g); };
  const rest=[];
  if(/open world/.test(s)){ s=s.replace(/open world/g,' '); addG(GENRES.find(g=>g.k==='openworld')); }
  s.split(/\s+/).filter(Boolean).forEach(t0=>{
    if(['العاب','ألعاب','لعبة','لعب','games','game'].indexOf(t0)>=0) return;
    const tt=t0.replace(/^ال/,'');
    const en=AR[t0]||AR[tt]||null;
    const g=en?GENRES.find(x=>x.en===en):GENRES.find(x=>x.en===t0);
    if(g) addG(g); else rest.push(en||t0);
  });
  return {term:rest.join(' ').trim(),genres:genres};
}
/* multiplayer -> verified Steam tag ids: Multiplayer 3859, Online Co-Op 3843, Local Multiplayer 7368, Co-op 1685, 4 Player Local 4840 */
function mpTags(){
  if(!state.mp) return [];
  const t=[];
  if(state.mode==='local') t.push(7368);
  else if(state.mode==='coop') t.push(1685);
  else t.push(3859);
  if(state.players>=4&&state.mode==='local') t.push(4840);
  return t;
}
function mpLabel(){
  if(!state.mp) return '';
  const m={any:t('mp_title'),local:t('mp_local'),coop:t('mp_coop')}[state.mode]||t('mp_title');
  return m+(state.players?' · '+(state.players>=5?'5+':state.players)+' '+t('players_u'):'');
}

/* online games: Steam "Online PvP" (category 36) or "Online Co-op" (category 38). Steam has no max-players data, so the chosen count only labels the filter. */
function onLabel(){
  if(!state.online) return '';
  return t('mp_online')+(state.onPlayers?' · '+(state.onPlayers>=5?'5+':state.onPlayers)+' '+t('players_u'):'');
}
function resetMp(){ state.mp=false; state.mode='any'; state.players=0; }
function resetOnline(){ state.online=false; state.onPlayers=0; }

/* ----- Steam ----- */
function steamItem(a){
  const id=a.getAttribute('data-ds-appid')||'';
  if(!id||id.indexOf(',')>=0) return null;
  const title=((a.querySelector('.title')||{}).textContent||'').trim();
  if(!title) return null;
  const capsule=(a.querySelector('.search_capsule img')||{}).src||'';
  const pc=a.querySelector('.search_price_discount_combined');
  const ca=pc?pc.getAttribute('data-price-final'):null;
  let cents=ca!==null&&ca!==''?parseInt(ca,10):null;
  const finalTxt=((a.querySelector('.discount_final_price')||{}).textContent||'').trim();
  const origTxt=((a.querySelector('.discount_original_price')||{}).textContent||'').trim();
  const pct=((a.querySelector('.discount_pct')||{}).textContent||'').trim();
  const free=cents===0||/^free/i.test(finalTxt);
  if(free) cents=0;
  const tipEl=a.querySelector('.search_review_summary');
  const tip=tipEl?(tipEl.getAttribute('data-tooltip-html')||''):'';
  let rating=null;
  if(tip){
    const parts=tip.split(/<br\s*\/?>/i);
    const pm=/(\d+)%/.exec(parts[1]||tip), cm=/([\d,\.]+)\s+user reviews/i.exec(parts[1]||tip);
    if(pm) rating={pct:+pm[1],total:cm?parseInt(cm[1].replace(/[,\.]/g,''),10):0,raw:parts[0].trim()};
  }
  return {key:'steam:'+id,store:'steam',id:id,title:title,
    img:'https://cdn.akamai.steamstatic.com/steam/apps/'+id+'/header.jpg',img2:capsule,
    free:free,promo:false,priceVal:cents===null?null:cents/100,priceText:free?'':finalTxt,origText:origTxt,disc:pct,rating:rating,
    released:((a.querySelector('.search_released')||{}).textContent||'').trim(),url:'https://store.steampowered.com/app/'+id+'/'};
}
const SORT_STEAM={price:'Price_ASC',rating:'Reviews_DESC',new:'Released_DESC'};
async function steamPage(pq,start,count,cat){
  let url='https://store.steampowered.com/search/results/?query&start='+start+'&count='+count+'&infinite=1&category1=998&cc=us&l=english&snr=1_7_7_151_7';
  if(pq.term) url+='&term='+encodeURIComponent(pq.term);
  const tg=pq.genres.map(g=>g.tag).concat(mpTags()); if(tg.length) url+='&tags='+tg.join(',');
  if(cat) url+='&category3='+cat;
  if(state.price==='free') url+='&maxprice=free';
  else if(state.price==='budget') url+='&maxprice='+Math.max(1,Math.round(state.budget));
  if(state.deals) url+='&specials=1';
  if(SORT_STEAM[state.sort]) url+='&sort_by='+SORT_STEAM[state.sort];
  const j=await apiJson(url);
  const doc=new DOMParser().parseFromString(j.results_html||'','text/html');
  const rows=$$('a.search_result_row',doc);
  return {items:rows.map(steamItem).filter(Boolean),total:j.total_count||0,n:rows.length};
}
async function loadSteam(pq){
  const s=state.steam;
  if(!state.online){
    const r=await steamPage(pq,s.start,PAGE,'');
    s.start+=PAGE; s.total=r.total; s.done=r.n===0||s.start>=s.total;
    return r.items;
  }
  // Online = PvP *or* Co-op: the two categories are fetched separately and merged (one request with both would mean "both at once")
  const half=Math.ceil(PAGE/2);
  s.parts=s.parts||[{cat:'36',start:0,total:0,done:false},{cat:'38',start:0,total:0,done:false}];
  const live=s.parts.filter(p=>!p.done);
  let lastErr=null;
  const res=await Promise.all(live.map(p=>steamPage(pq,p.start,half,p.cat).then(r=>({p,r}),e=>{ lastErr=e; return {p,r:null}; })));
  const lists=[];
  res.forEach(o=>{ if(!o.r){ o.p.done=true; return; } o.p.start+=half; o.p.total=o.r.total; o.p.done=o.r.n===0||o.p.start>=o.p.total; lists.push(o.r.items); });
  if(live.length&&!lists.length&&lastErr) throw lastErr;
  s.total=s.parts.reduce((a,p)=>a+p.total,0); s.done=s.parts.every(p=>p.done);
  const out=[];
  for(let i=0;i<Math.max.apply(null,lists.map(l=>l.length).concat([0]));i++) lists.forEach(l=>{ if(l[i]) out.push(l[i]); });
  return out;
}

/* ----- Epic ----- */
const IMG_PREF=['OfferImageWide','DieselStoreFrontWide','Thumbnail','OfferImageTall','DieselStoreFrontTall'];
const epicUrl=slug=>'https://store.epicgames.com/'+(lang==='ar'?'ar':'en-US')+'/p/'+slug;
function epicItem(el,lenient){
  const mystery=/mystery/i.test(el.title||'');
  const m=(el.catalogNs&&el.catalogNs.mappings&&el.catalogNs.mappings[0]&&el.catalogNs.mappings[0].pageSlug)
        ||(el.offerMappings&&el.offerMappings[0]&&el.offerMappings[0].pageSlug)||el.productSlug||el.urlSlug||'';
  let slug=String(m).replace(/\/home$/,'');
  if(!slug||/[\[\]]/.test(slug)||slug==='about'){ if(!lenient) return null; slug=''; }
  let img=''; const ki=el.keyImages||[];
  for(const tp of IMG_PREF){ const f=ki.find(x=>x.type===tp); if(f){img=f.url;break;} }
  if(!img&&ki[0]) img=ki[0].url;
  const tp=el.price&&el.price.totalPrice;
  let free=false,promo=false,fin=null,disc='',ptxt='',otxt='';
  if(tp){
    const dec=(tp.currencyInfo&&tp.currencyInfo.decimals!=null)?tp.currencyInfo.decimals:2, k=Math.pow(10,dec);
    fin=tp.discountPrice/k; const orig=tp.originalPrice/k;
    free=tp.discountPrice===0; promo=free&&tp.originalPrice>0;
    const f=tp.fmtPrice||{};
    ptxt=f.discountPrice||('$'+fin.toFixed(2));
    if(orig>fin&&!free){ disc='-'+Math.round(100-fin/orig*100)+'%'; otxt=f.originalPrice||('$'+orig.toFixed(2)); }
    if(promo) otxt=f.originalPrice||('$'+orig.toFixed(2));
  }
  return {key:'epic:'+el.id,store:'epic',id:el.id,slug:slug,title:el.title,img:img,img2:img,mystery:mystery,
    free:free,promo:promo,priceVal:fin,priceText:ptxt,origText:otxt,disc:disc,rating:null,rawDesc:el.description||'',seller:(el.seller&&el.seller.name)||'',
    url:slug?epicUrl(slug):'https://store.epicgames.com/'+(lang==='ar'?'ar':'en-US')+'/free-games'};
}
function epicDomItem(d){
  const nums=(d.prices||[]).map(p=>parseFloat(String(p).replace(/[^0-9.]/g,''))).filter(n=>!isNaN(n));
  let fin=null,orig=null;
  if(nums.length===1) fin=nums[0]; else if(nums.length>1){ fin=Math.min.apply(null,nums); orig=Math.max.apply(null,nums); }
  const free=!!d.free||fin===0;
  return {key:'epic:'+d.slug,store:'epic',id:d.slug,slug:d.slug,title:d.title,img:d.img,img2:d.img,
    free:free,promo:false,priceVal:free?0:fin,priceText:free?'':(fin!=null?'$'+fin.toFixed(2):''),
    origText:(orig&&fin!=null&&orig>fin)?'$'+orig.toFixed(2):'',disc:d.disc||'',rating:null,rawDesc:'',seller:'',url:epicUrl(d.slug)};
}
async function epicSearchRaw(vars){
  const r=await gv.epic.search(vars);
  if(!r||!r.ok){ const e=new Error((r&&r.error)||'failed'); e.detail=r&&r.errors; throw e; }
  state.epicVia=r.via; return r;
}
/* one parser for every Epic promotion list: free now / free soon / discount now / discount soon, each with its start and end date */
function epicPromoParse(list,undated){
  const out={now:[],soon:[],dnow:[],dsoon:[]}, seen=new Set(), T=Date.now();
  const offers=g=>{ const out=[]; (g||[]).forEach(x=>(x.promotionalOffers||[]).forEach(o=>out.push(o))); return out; };
  // discountPercentage is the percent still PAID: 0 means 100% off (free), 75 means 25% off
  const isFree=o=>!!o&&(!o.discountSetting||Number(o.discountSetting.discountPercentage)===0);
  const pctOf=o=>{ const p=100-Number(o&&o.discountSetting&&o.discountSetting.discountPercentage); return p>0&&p<100?Math.round(p):0; };
  list.forEach(el=>{
    if(!el||!el.title||seen.has(el.id)) return;
    const pr=el.promotions||{};
    const cur=offers(pr.promotionalOffers).filter(o=>new Date(o.startDate).getTime()<=T&&new Date(o.endDate).getTime()>T);
    const up=offers(pr.upcomingPromotionalOffers).filter(o=>new Date(o.startDate).getTime()>T).sort((a,b)=>new Date(a.startDate)-new Date(b.startDate));
    const cf=cur.find(isFree), uf=up.find(isFree);
    if(cf){ const it=epicItem(el,true); if(it){ it.free=true; it.promo=true; it.priceText=it.priceText||''; it.from=cf.startDate; it.until=cf.endDate; seen.add(el.id); out.now.push(it); } return; }
    if(uf){ const it=epicItem(el,true); if(it){ it.soon=true; it.free=false; it.startsAt=uf.startDate; it.until=uf.endDate; seen.add(el.id); out.soon.push(it); } return; }
    const cd=cur.find(o=>o.discountSetting&&!isFree(o)), ud=up.find(o=>o.discountSetting&&!isFree(o));
    if(cd){ const it=epicItem(el,true); if(it&&!it.free){ const p=pctOf(cd); if(p&&!it.disc) it.disc='-'+p+'%'; it.from=cd.startDate; it.until=cd.endDate; if(it.disc) out.dnow.push(it); } }
    if(ud){ const it=epicItem(el,true); if(it){ const p=pctOf(ud); it.soon=true; it.free=false; it.promo=false; it.startsAt=ud.startDate; it.until=ud.endDate; it.disc=p?'-'+p+'%':''; it.origText=it.origText||it.priceText||''; it.priceText=''; if(it.disc) out.dsoon.push(it); } }
    if(!cd&&!ud&&undated){ const it=epicItem(el,true); if(it&&it.disc&&!it.free) out.dnow.push(it); }   // on sale, dates unknown
  });
  out.now.sort((a,b)=>new Date(a.until)-new Date(b.until));
  out.soon.sort((a,b)=>new Date(a.startsAt)-new Date(b.startsAt));
  out.dsoon.sort((a,b)=>new Date(a.startsAt)-new Date(b.startsAt));
  return out;
}
function parseEpicFree(json){
  const ss=(((json||{}).data||{}).Catalog||{}).searchStore, list=(ss&&ss.elements)||[];
  return epicPromoParse(list,false);
}
async function loadEpicFree(force){
  epicFree.loading=true;
  try{
    const r=await gv.epic.free(!!force);
    if(!r||!r.ok) throw new Error((r&&r.error)||'failed');
    const p=parseEpicFree(r.data);
    epicFree.now=p.now; epicFree.soon=p.soon; epicFree.dnow=p.dnow; epicFree.dsoon=p.dsoon; epicFree.ts=r.ts||Date.now(); epicFree.cached=!!r.cached; epicFree.stale=!!r.stale; epicFree.error=null; if(r.via) state.epicVia=r.via;
    p.now.concat(p.soon,p.dnow,p.dsoon).forEach(it=>reg.set(it.key,it));
    return p.now;
  }catch(e){ epicFree.error=e.message||'error'; throw e; }
  finally{ epicFree.loading=false; }
}
async function loadEpicDeals(force){
  epicDeals.loading=true;
  try{
    const r=await gv.epic.deals(!!force);
    if(!r||!r.ok) throw new Error((r&&r.error)||'failed');
    const ss=(((r.data||{}).data||{}).Catalog||{}).searchStore, els=(ss&&ss.elements)||[];
    const p=epicPromoParse(els,true);
    epicDeals.now=p.dnow; epicDeals.soon=p.dsoon; epicDeals.ts=r.ts||Date.now(); epicDeals.cached=!!r.cached; epicDeals.stale=!!r.stale; epicDeals.error=null;
    p.dnow.concat(p.dsoon).forEach(it=>{ if(!reg.has(it.key)) reg.set(it.key,it); });
  }catch(e){ epicDeals.error=e.message||'error'; throw e; }
  finally{ epicDeals.loading=false; }
}
const dealPct=i=>parseInt(String(i.disc||'').replace(/\D/g,''),10)||0;
/* deal filters shared by the Epic and Steam hubs: minimum discount / maximum price / sort */
const dealF={min:0,max:0,sort:'pct'};
function dealApply(list){
  let l=list.filter(i=>(!dealF.min||dealPct(i)>=dealF.min)&&(!dealF.max||(i.priceVal!=null&&i.priceVal<=dealF.max)));
  const cmp={pct:(a,b)=>dealPct(b)-dealPct(a),low:(a,b)=>(a.priceVal==null?1e9:a.priceVal)-(b.priceVal==null?1e9:b.priceVal),end:(a,b)=>(a.until?new Date(a.until):8e15)-(b.until?new Date(b.until):8e15)}[dealF.sort]||null;
  return cmp?l.slice().sort(cmp):l;
}
function dealBar(){
  const chip=(k,v,lbl)=>'<button class="chip'+(dealF[k]===v?' on':'')+'" data-df="'+k+':'+v+'">'+esc(lbl)+'</button>';
  return chip('min',0,t('df_all'))+chip('min',50,'50%+')+chip('min',75,'75%+')+chip('max',5,t('df_under',{p:5}))+chip('max',10,t('df_under',{p:10}))
    +'<span class="dfsep"></span>'+chip('sort','pct',t('df_s_pct'))+chip('sort','low',t('df_s_low'))+chip('sort','end',t('df_s_end'));
}
function renderDealBars(){ ['#eDealBar','#sDealBar'].forEach(id=>{ const e=$(id); if(e) setHTML(e,dealBar()); }); }
function mergeKey(a,b){
  const m=new Map();
  a.concat(b).forEach(i=>{ const o=m.get(i.key); if(!o) m.set(i.key,i); else { if(!o.until&&i.until) o.until=i.until; if(!o.from&&i.from) o.from=i.from; } });
  return Array.from(m.values());
}
function epicDealLists(){
  const free=new Set(epicFree.now.concat(epicFree.soon).map(i=>i.key));
  const ok=i=>!free.has(i.key)&&!BADIMG.has(i.key)&&(i.img||i.img2);
  return {
    now:mergeKey(epicFree.dnow,epicDeals.now).filter(ok).sort((a,b)=>dealPct(b)-dealPct(a)).slice(0,60),
    soon:mergeKey(epicFree.dsoon,epicDeals.soon).filter(ok).sort((a,b)=>new Date(a.startsAt)-new Date(b.startsAt)).slice(0,40)
  };
}
function epicFilter(items){
  if(state.price==='free') items=items.filter(i=>i.free);
  if(state.price==='budget') items=items.filter(i=>i.priceVal!==null&&i.priceVal<=state.budget);
  if(state.deals) items=items.filter(i=>i.disc||i.promo);
  return items;
}
async function loadEpic(pq){
  const s=state.epic;
  const kw=(pq.genres.map(g=>g.en).join(' ')+' '+(state.online?'online multiplayer':(state.mp?(state.mode==='coop'?'co-op':'multiplayer'):''))+' '+pq.term).replace(/\s+/g,' ').trim();
  let sortBy='relevancy,viewableDate',sortDir='DESC,DESC';
  if(state.sort==='price'){sortBy='currentPrice';sortDir='ASC';}
  else if(state.sort==='new'){sortBy='releaseDate';sortDir='DESC';}
  const vars={allowCountries:'US',category:'games/edition/base|bundles/games|editors',count:PAGE,country:'US',keywords:kw,locale:'en-US',sortBy:sortBy,sortDir:sortDir,start:s.start,withPrice:true};
  if(state.price==='free') vars.freeGame=true;
  if(state.deals) vars.onSale=true;
  try{
    const r=await epicSearchRaw(vars);
    if(r.mode==='dom'){
      s.done=true; s.total=r.items.length;
      return epicFilter(r.items.map(epicDomItem));
    }
    const ss=r.data.data.Catalog.searchStore, els=ss.elements||[];
    s.start+=PAGE; s.total=(ss.paging&&ss.paging.total)||0; s.done=els.length===0||s.start>=s.total;
    return epicFilter(els.map(epicItem).filter(Boolean));
  }catch(e){
    // last resort: filter the free-games feed locally
    if(!epicFree.now.length&&!epicFree.soon.length) await loadEpicFree(false);   // throws if that fails too
    s.done=true; state.limited=true;
    const words=kw.toLowerCase().split(/\s+/).filter(Boolean);
    return epicFilter(epicFree.now.filter(i=>words.every(w=>i.title.toLowerCase().indexOf(w)>=0)));
  }
}

/* ----- orchestration ----- */
function score(i){ return i.rating?(i.rating.pct+Math.min(i.rating.total,5000)/5000):-1; }
function sortItems(a){
  if(state.sort==='price') a.sort((x,y)=>(x.priceVal==null?1e9:x.priceVal)-(y.priceVal==null?1e9:y.priceVal));
  else if(state.sort==='rating') a.sort((x,y)=>score(y)-score(x));
  return a;
}
async function doSearch(reset){
  if(state.loading&&!reset) return;
  const pq=parseQuery(state.q);
  if(reset){
    state.items=[];state.seen=new Set();state.limited=false;
    state.steam={start:0,total:0,done:false};state.epic={start:0,total:0,done:false};
    state.searched=!!(state.q.trim()||pq.genres.length||state.mp||state.online||state.price!=='all'||state.deals||state.source!=='all');
    state.pqGenres=pq.genres.map(g=>g.k); state.pqTerm=pq.term;
  }
  const rid=++state.rid; state.loading=true; state.errors={};
  render();
  const jobs=[];
  if(state.source!=='epic'&&!state.steam.done) jobs.push(loadSteam(pq).then(r=>({s:'steam',r:r}),e=>({s:'steam',e:e})));
  if(state.source!=='steam'&&!state.epic.done) jobs.push(loadEpic(pq).then(r=>({s:'epic',r:r}),e=>({s:'epic',e:e})));
  const out=await Promise.all(jobs);
  if(rid!==state.rid) return;
  const st=[],ep=[];
  out.forEach(o=>{
    if(o.e){ state.errors[o.s]=o.e; (o.s==='steam'?state.steam:state.epic).done=true; }
    else (o.s==='steam'?st:ep).push.apply(o.s==='steam'?st:ep,o.r);
  });
  const mixed=[];
  for(let i=0;i<Math.max(st.length,ep.length);i++){ if(st[i]) mixed.push(st[i]); if(ep[i]) mixed.push(ep[i]); }
  mixed.forEach(it=>{ if(!(it.img||it.img2)||BADIMG.has(it.key)) return; if(!state.seen.has(it.key)){ state.seen.add(it.key); state.items.push(it); reg.set(it.key,it); } });
  state.loading=false; render();
  if(!state.searched&&state.source==='all'&&state.items.length&&!homeTrend.length) homeTrend=state.items.slice(0,8);
  renderHome(); renderGNotice();
  const names={steam:'Steam',epic:'Epic Games'};
  Object.keys(state.errors).forEach(k=>toast(t('t_fail',{s:names[k],d:(state.errors[k]&&state.errors[k].message)||'?'}),'bad'));
  if(state.limited&&reset!==false&&!state.errors.epic) toast(t('t_limited'),'',false);
  if(reset!==false&&mixed.length&&state.booted) SFX.play('search');
  if(state.source!=='epic') setDot('dSteam',!state.errors.steam);
  if(state.source!=='steam') setDot('dEpic',!state.errors.epic);
}
function setDot(id,ok){ const d=$('#'+id); d.classList.remove('wait'); d.classList.toggle('bad',!ok); conn[id==='dSteam'?'steam':'epic']=!!ok; renderHome(); }

/* ----- rendering ----- */
const rateCls=p=>p>=70?'pos':(p>=40?'mix':'neg');
function storeBadge(it,full){ return it.store==='steam'?'<span class="st steam"><i></i>Steam</span>':'<span class="st epic"><i></i>'+(full?'Epic Games':'Epic')+'</span>'; }
function card(it,i){
  const pt=it.free?(it.promo?t('free_now'):t('free_w')):(it.priceText||t('price_na'));
  const price=it.free
    ?'<span class="price free">'+esc(pt)+(it.promo&&it.origText?' <s>'+esc(it.origText)+'</s>':'')+'</span>'
    :'<span class="price">'+(it.origText?'<s>'+esc(it.origText)+'</s>':'')+esc(pt)+'</span>';
  const rate=it.rating?'<span class="rate '+rateCls(it.rating.pct)+'">'+it.rating.pct+'% · '+esc(rl(it.rating.raw))+'</span>':'<span class="rate none">'+(it.store==='steam'?t('no_rate'):'—')+'</span>';
  const until=it.until&&!it.soon?'<div class="until">⏳ '+t('ends')+' '+new Date(it.until).toLocaleDateString(lang==='ar'?'ar':'en-US',{day:'numeric',month:'long'})+'</div>':'';
  return '<button class="card" data-k="'+esc(it.key)+'">'
   +'<div class="cimg">'+storeBadge(it)+(it.disc?'<span class="disc">'+esc(it.disc)+'</span>':'')
   +'<img loading="lazy" src="'+esc(it.img)+'" data-fb="'+esc(it.img2||'')+'" alt=""></div>'
   +'<div class="cb"><div class="ct">'+esc(it.title)+'</div>'+until+'<div class="cf">'+price+rate+'</div></div></button>';
}
const fullDate=iso=>{ const d=new Date(iso); return isNaN(d)?'':d.toLocaleString(lang==='ar'?'ar':'en-US',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}); };
const dayFmt=d=>new Date(d).toLocaleDateString(lang==='ar'?'ar':'en-US',{day:'numeric',month:'short'});
function leftTxt(iso){
  const ms=new Date(iso)-Date.now(); if(!(ms>0)) return t('expired');
  const m=Math.floor(ms/60000), d=Math.floor(m/1440), h=Math.floor(m%1440/60), mm=m%60;
  if(d>0) return t('left_d',{d:d,h:h}); if(h>0) return t('left_h',{h:h,m:mm}); return t('left_m',{m:mm});
}
/* "came / comes on … · ends on …" line shown on free and discount cards */
function whenLine(it){
  const p=[];
  if(it.soon){ if(it.startsAt) p.push('<span>'+t('w_starts')+' <b>'+esc(fullDate(it.startsAt))+'</b></span>'); }
  else if(it.from) p.push('<span>'+t('w_from')+' <b>'+esc(fullDate(it.from))+'</b></span>');
  if(it.until) p.push('<span>'+t('w_until')+' <b>'+esc(fullDate(it.until))+'</b></span>');
  if(!p.length) p.push('<span class="dim">'+t('w_unknown')+'</span>');
  return '<div class="when">'+p.join('')+'</div>';
}
function dealCard(it){
  const soon=!!it.soon, free=!!it.free&&!soon;
  const tag=free?'<span class="tagfree">'+t('free_now')+'</span>':(soon?'<span class="tagsoon">'+t('deal_soon')+'</span>':'<span class="tagdeal">'+esc(it.disc||t('f_deals'))+'</span>');
  const iso=soon?it.startsAt:it.until;
  const cd=iso?'<span class="cd" data-until="'+esc(iso)+'"'+(soon?' data-mode="start"':'')+'>'+ic('clock')+(soon?t('starts')+' '+dayFmt(iso):leftTxt(iso))+'</span>':'';
  const store='<span class="cd">'+(it.store==='steam'?'Steam':'Epic')+'</span>';
  const was=it.origText?'<s>'+esc(it.origText)+'</s>':'';
  const now=free?esc(t('free_w')):(soon?(it.disc?'<span class="tagdeal">'+esc(it.disc)+'</span>':''):esc(it.priceText||''));
  const claim=free?'<button class="btn pri sm claim" data-act="open" data-url="'+esc(it.url)+'">'+ic('gift')+t('b_claim')+'</button>':'';
  return '<div class="free-card deal'+(soon?' soon':'')+'" role="button" tabindex="0" data-k="'+esc(it.key)+'">'
    +'<img loading="lazy" src="'+esc(it.img)+'" data-fb="'+esc(it.img2||'')+'" alt="">'
    +'<div class="fc-in"><div class="row">'+tag+cd+store+'</div><h4>'+esc(it.title)+'</h4>'+whenLine(it)
    +'<div class="row"><span class="pr">'+was+now+'</span>'+claim+'</div></div></div>';
}
function freeCard(it,i){
  const soon=!!it.soon;
  const tag=(it.mystery?'<span class="tagdeal">🎁 '+t('mystery')+'</span>':'')+(soon?'<span class="tagsoon">'+t('epic_soon')+'</span>':'<span class="tagfree">'+t('free_now')+'</span>');
  const cd=soon
    ?(it.startsAt?'<span class="cd" data-until="'+esc(it.startsAt)+'" data-mode="start">'+ic('clock')+t('starts')+' '+dayFmt(it.startsAt)+'</span>':'')
    :(it.until?'<span class="cd" data-until="'+esc(it.until)+'">'+ic('clock')+leftTxt(it.until)+'</span>':'');
  const claim=soon?'':'<button class="btn pri sm claim" data-act="open" data-url="'+esc(it.url)+'">'+ic('gift')+t('b_claim')+'</button>';
  return '<div class="free-card'+(soon?' soon':'')+'" role="button" tabindex="0" data-k="'+esc(it.key)+'">'
    +'<img loading="lazy" src="'+esc(it.img)+'" data-fb="'+esc(it.img2||'')+'" alt="">'
    +'<div class="fc-in"><div class="row">'+tag+cd+'</div><h4>'+esc(it.title)+'</h4>'+whenLine(it)
    +'<div class="row"><span class="price free" style="color:#fff">'+(it.origText?'<s style="color:rgba(255,255,255,.65)">'+esc(it.origText)+'</s>':'')+(soon?'':esc(t('free_w')))+'</span>'+claim+'</div></div></div>';
}
function skel(n){ let h=''; for(let i=0;i<n;i++) h+='<div class="card skel"><div class="cimg sk"></div><div class="cb"><div class="l sk" style="width:85%"></div><div class="l sk" style="width:55%"></div><div class="l sk" style="width:40%;margin-top:6px"></div></div></div>'; return h; }
function resTitle(){
  const gn=state.pqGenres.map(k=>gName(GENRES.find(g=>g.k===k))).join(' + ');
  const tl=[gn,mpLabel(),onLabel()].filter(Boolean).join(' · ');
  if(state.q.trim()) return t('res_search')+(tl||state.pqTerm?' — '+[tl,state.pqTerm].filter(Boolean).join(' · '):'');
  if(tl) return tl;
  if(state.deals) return t('res_deals');
  if(state.price==='free') return t('res_free');
  if(state.searched) return t('res_search');
  return t('res_trending');
}
function renderFree(){
  setHTML($('#freeRow'),epicFree.now.filter(i=>!BADIMG.has(i.key)&&(i.img||i.img2)).map(freeCard).join(''));
  $('#freeSec').classList.toggle('hidden',state.searched||!epicFree.now.length||state.source==='steam');
  badges(); renderHome();
}
function badges(){ ['#epicBadge','#tabBadge'].forEach(id=>{ const b=$(id); b.textContent=epicFree.now.length; b.classList.toggle('hidden',!epicFree.now.length); });
  const sb=$('#sTabBadge'); if(sb){ sb.textContent=steamDeals.free.length; sb.classList.toggle('hidden',!steamDeals.free.length); } }
function refreshMeta(n){
  if(n==null) n=document.querySelectorAll('#grid .card:not(.skel)').length;
  const total=(state.source!=='epic'?state.steam.total:0)+(state.source!=='steam'?state.epic.total:0);
  setText($('#meta'),total?t('shown_of',{n:fmt(n),t:fmt(Math.max(total,n))}):t('shown',{n:fmt(n)}));
}
function render(){
  const g=$('#grid'),more=$('#moreBtn');
  setText($('#resTitle'),resTitle());
  $('#freeSec').classList.toggle('hidden',state.searched||!epicFree.now.length||state.source==='steam');
  syncNav();
  if(state.loading&&!state.items.length){ setHTML(g,skel(12)); $('#meta').textContent=t('searching'); more.classList.add('hidden'); return; }
  if(!state.items.length){
    const bad=Object.keys(state.errors).length;
    setHTML(g,bad?'<div class="state" style="grid-column:1/-1"><div class="big">📡</div><h4>'+t('err_t')+'</h4><p>'+t('err_m')+'</p><br><button class="btn pri" id="retry">'+t('retry')+'</button></div>'
      :'<div class="state" style="grid-column:1/-1"><div class="big">🔎</div><h4>'+t('empty_t')+'</h4><p>'+t('empty_m')+'</p></div>');
    $('#meta').textContent='';more.classList.add('hidden');return;
  }
  const list=sortItems(state.items.filter(i=>!BADIMG.has(i.key)));
  setHTML(g,list.map(card).join(''));
  refreshMeta(list.length);
  const can=!((state.source==='epic'||state.steam.done)&&(state.source==='steam'||state.epic.done));
  more.classList.toggle('hidden',!can); more.disabled=state.loading;
  setHTML(more,state.loading?'<span class="spin"></span> '+t('loading'):t('more'));
}

/* ----- Epic hub ----- */
function renderEpicHub(){
  const now=epicFree.now, soon=epicFree.soon;
  setHTML($('#eFreeRow'),now.length?now.map(freeCard).join(''):'<div class="state" style="grid-column:1/-1;padding:30px"><div class="big">🎁</div><p>'+t('epic_none')+'</p></div>');
  setHTML($('#eSoonRow'),soon.length?soon.map(freeCard).join(''):'<div class="state" style="grid-column:1/-1;padding:30px"><p>'+t('epic_none_soon')+'</p></div>');
  const dl=epicDealLists(), emptyBox=m=>'<div class="state" style="grid-column:1/-1;padding:30px"><p>'+m+'</p></div>';
  const dnow=dealApply(dl.now);
  setHTML($('#eDealRow'),dnow.length?dnow.map(dealCard).join(''):emptyBox(epicDeals.loading?'<span class="spin"></span> '+t('loading'):(dl.now.length?t('df_none'):t('deals_none'))));
  renderDealBars();
  setHTML($('#eDealSoonRow'),dl.soon.length?dl.soon.map(dealCard).join(''):emptyBox(t('deals_none_soon')));
  renderSales('#eSaleRow','epic');
  const upd=epicFree.ts?new Date(epicFree.ts).toLocaleTimeString(lang==='ar'?'ar':'en-US',{hour:'2-digit',minute:'2-digit'}):'—';
  setHTML($('#eStats'),
    '<div class="stat"><span class="si">'+ic('gift')+'</span><div><b>'+now.length+'</b><small>'+t('st_now')+'</small></div></div>'
   +'<div class="stat"><span class="si">'+ic('clock')+'</span><div><b>'+soon.length+'</b><small>'+t('st_soon')+'</small></div></div>'
   +'<div class="stat"><span class="si">'+ic('tag')+'</span><div><b>'+dl.now.length+'</b><small>'+t('st_deals')+'</small></div></div>'
   +'<div class="stat"><span class="si">'+ic('refresh')+'</span><div><b>'+esc(upd)+'</b><small>'+t('st_updated')+' · '+(epicFree.cached?t('st_cache'):t('st_live'))+'</small></div></div>'
   +'<div class="stat"><span class="si">'+ic('signal')+'</span><div><b style="font-size:15px">'+esc(state.epicVia||'—')+'</b><small>'+t('st_via')+'</small></div></div>');
  let n='';
  if(epicFree.error&&!now.length&&!soon.length) n='<div class="notice bad">'+t('epic_fail')+'</div>';
  else if(epicFree.stale) n='<div class="notice">'+t('epic_stale')+'</div>';
  setHTML($('#eNotice'),n);
  $('#eClaimAll').classList.toggle('hidden',!now.length);
  badges();
}
async function refreshEpic(force){
  const btn=$('#eRefresh'); btn.disabled=true; const old=btn.innerHTML; btn.innerHTML='<span class="spin"></span>';
  const r=await Promise.allSettled([loadEpicFree(force),loadEpicDeals(force)]);
  const ok=r[0].status==='fulfilled'||r[1].status==='fulfilled';
  setDot('dEpic',ok); if(force) toast(ok?t('st_updated')+' ✓':t('epic_fail'),ok?'ok':'bad');
  btn.disabled=false; btn.innerHTML=old; renderEpicHub(); renderFree();
}

/* ----- store sale calendar (js/sales.js) ----- */
function saleList(store){
  const T=new Date(), today=new Date(T.getFullYear(),T.getMonth(),T.getDate());
  const day=s=>{ const p=s.split('-'); return new Date(+p[0],+p[1]-1,+p[2]); };
  return (SALES[store]||[]).map(x=>{ const s=day(x.s), e=day(x.e); return {x:x,s:s,e:e,live:s<=today&&today<=e,d:Math.round((s-today)/864e5),de:Math.round((e-today)/864e5)}; })
    .filter(o=>o.e>=today).sort((a,b)=>a.s-b.s);
}
function saleStatus(o){
  if(o.live) return o.de===0?t('sale_last'):t('sale_live_in',{d:o.de});
  return o.d===1?t('sale_tom'):t('sale_in',{d:o.d});
}
function renderSales(sel,store){
  const el=$(sel); if(!el) return;
  const list=saleList(store).slice(0,store==='steam'?10:6);
  const fd=d=>d.toLocaleDateString(lang==='ar'?'ar':'en-US',{day:'numeric',month:'short',year:'numeric'});
  setHTML(el,list.length?list.map(o=>'<div class="sale'+(o.live?' live':'')+'"><span class="sb">'+esc(saleStatus(o))+'</span><h4>'+esc(lang==='ar'?o.x.ar:o.x.n)+'</h4>'
    +'<div class="sd">'+ic('clock')+'<span>'+esc(fd(o.s))+' → '+esc(fd(o.e))+'</span></div><div class="sk2">'+t(o.x.k==='sale'?'kind_sale':'kind_fest')+'</div></div>').join('')
    :'<div class="state" style="grid-column:1/-1;padding:30px"><p>'+t('sales_none')+'</p></div>');
}

/* ----- Steam free games & deals hub ----- */
function steamRows(j){ const doc=new DOMParser().parseFromString((j&&j.results_html)||'','text/html'); return $$('a.search_result_row',doc).map(steamItem).filter(Boolean); }
function steamFromFeatured(x){
  const id=String(x.id||''); if(!/^\d+$/.test(id)||!x.name) return null;
  const fin=Number(x.final_price), orig=Number(x.original_price), free=fin===0;
  return {key:'steam:'+id,store:'steam',id:id,title:x.name,img:'https://cdn.akamai.steamstatic.com/steam/apps/'+id+'/header.jpg',img2:x.header_image||x.large_capsule_image||x.small_capsule_image||'',
    free:free,promo:free,priceVal:isNaN(fin)?null:fin/100,priceText:free||isNaN(fin)?'':'$'+(fin/100).toFixed(2),origText:isNaN(orig)?'':'$'+(orig/100).toFixed(2),
    disc:x.discount_percent?'-'+x.discount_percent+'%':'',rating:null,released:'',url:'https://store.steampowered.com/app/'+id+'/'};
}
/* discount end time per game (Steam store API); Steam does not publish when a discount started */
async function steamExpiry(ids){
  const input={ids:ids.filter(id=>/^\d+$/.test(id)).map(id=>({appid:+id})),context:{language:'english',country_code:'US',steam_realm:1},data_request:{include_basic_info:false}};
  const j=await apiJson('https://api.steampowered.com/IStoreBrowseService/GetItems/v1?input_json='+encodeURIComponent(JSON.stringify(input)));
  const m=new Map();
  ((((j||{}).response||{}).store_items)||[]).forEach(x=>{
    const bo=x.best_purchase_option, d=bo&&bo.active_discounts&&bo.active_discounts[0], id=String(x.appid||x.id||'');
    if(id&&d&&d.discount_end_date) m.set(id,new Date(d.discount_end_date*1000).toISOString());
  });
  return m;
}
async function loadSteamDeals(){
  steamDeals.loading=true;
  const base='https://store.steampowered.com/search/results/?query&start=0&count=50&infinite=1&category1=998&cc=us&l=english&snr=1_7_7_151_7&specials=1';
  try{
    const res=await Promise.allSettled([apiJson(base+'&maxprice=free'),apiJson(base),apiJson('https://store.steampowered.com/api/featuredcategories?cc=us&l=english')]);
    if(res[0].status!=='fulfilled'&&res[1].status!=='fulfilled') throw (res[1].reason||res[0].reason||new Error('Steam'));
    const free=res[0].status==='fulfilled'?steamRows(res[0].value).filter(i=>i.free&&(i.disc||i.origText)):[];
    const deals=res[1].status==='fulfilled'?steamRows(res[1].value).filter(i=>!i.free&&i.disc):[];
    const feat=new Map();
    if(res[2].status==='fulfilled'){ ((((res[2].value||{}).specials)||{}).items||[]).forEach(x=>{ if(x&&x.id!=null) feat.set(String(x.id),x); }); }
    const have=new Set(free.concat(deals).map(i=>i.id));
    feat.forEach((x,id)=>{ if(have.has(id)||!x.discounted) return; const it=steamFromFeatured(x); if(it) (it.free?free:deals).push(it); });
    const all=free.concat(deals);
    all.forEach(i=>{ const f=feat.get(i.id); if(f&&f.discount_expiration) i.until=new Date(f.discount_expiration*1000).toISOString(); });
    const need=all.filter(i=>!i.until).map(i=>i.id).slice(0,100);
    if(need.length){ try{ const m=await steamExpiry(need); all.forEach(i=>{ if(!i.until&&m.has(i.id)) i.until=m.get(i.id); }); }catch(e){ /* end time is optional */ } }
    free.forEach(i=>{ i.free=true; i.promo=true; });
    deals.sort((a,b)=>dealPct(b)-dealPct(a));
    steamDeals.free=free; steamDeals.deals=deals.slice(0,60); steamDeals.ts=Date.now(); steamDeals.error=null;
    all.forEach(i=>reg.set(i.key,i));
  }catch(e){ steamDeals.error=(e&&e.message)||'error'; throw e; }
  finally{ steamDeals.loading=false; }
}
function renderSteamHub(){
  if(!$('#sFreeRow')) return;
  const f=steamDeals.free.filter(i=>!BADIMG.has(i.key)&&(i.img||i.img2)), dAll=steamDeals.deals.filter(i=>!BADIMG.has(i.key)&&(i.img||i.img2)), d=dealApply(dAll);
  renderDealBars(); $('#sClaimAll').classList.toggle('hidden',!f.length);
  const box=m=>'<div class="state" style="grid-column:1/-1;padding:30px"><p>'+m+'</p></div>', wait=steamDeals.loading&&!steamDeals.ts;
  setHTML($('#sFreeRow'),f.length?f.map(dealCard).join(''):box(wait?'<span class="spin"></span> '+t('loading'):t('s_none_free')));
  setHTML($('#sDealRow'),d.length?d.map(dealCard).join(''):box(wait?'<span class="spin"></span> '+t('loading'):(dAll.length?t('df_none'):t('s_none_deals'))));
  renderSales('#sSaleRow','steam');
  const nx=saleList('steam')[0], upd=steamDeals.ts?new Date(steamDeals.ts).toLocaleTimeString(lang==='ar'?'ar':'en-US',{hour:'2-digit',minute:'2-digit'}):'—';
  setHTML($('#sStats'),
    '<div class="stat"><span class="si">'+ic('gift')+'</span><div><b>'+f.length+'</b><small>'+t('st_now')+'</small></div></div>'
   +'<div class="stat"><span class="si">'+ic('tag')+'</span><div><b>'+d.length+'</b><small>'+t('st_deals')+'</small></div></div>'
   +'<div class="stat"><span class="si">'+ic('clock')+'</span><div><b style="font-size:15px">'+esc(nx?(lang==='ar'?nx.x.ar:nx.x.n):'—')+'</b><small>'+t('st_next_sale')+(nx?' · '+esc(saleStatus(nx)):'')+'</small></div></div>'
   +'<div class="stat"><span class="si">'+ic('refresh')+'</span><div><b>'+esc(upd)+'</b><small>'+t('st_updated')+'</small></div></div>');
  setHTML($('#sNotice'),(steamDeals.error&&!steamDeals.ts)?'<div class="notice bad">'+t('s_fail')+'</div>':'<div class="notice">'+t('s_note')+'</div>');
  badges();
}
async function refreshSteamDeals(force){
  const btn=$('#sRefresh'); btn.disabled=true; const old=btn.innerHTML; btn.innerHTML='<span class="spin"></span>';
  renderSteamHub();
  try{ await loadSteamDeals(); setDot('dSteam',true); if(force) toast(t('st_updated')+' ✓','ok'); }
  catch(e){ setDot('dSteam',false); if(force) toast(t('s_fail'),'bad'); }
  btn.disabled=false; btn.innerHTML=old; renderSteamHub();
}
setInterval(()=>{ $$('.cd[data-until]').forEach(e=>{ if(e.dataset.mode==='start') return; e.innerHTML=ic('clock')+leftTxt(e.dataset.until); }); },30000);

/* ----- Home ----- */
function connTxt(v){ return v===null?t('conn_wait'):(v?t('conn_ok'):t('conn_bad')); }
function renderHome(){
  const hs=$('#hStats'); if(!hs) return;
  const now=epicFree.now, soon=epicFree.soon;
  const cs=v=>v===null?'wait':(v?'':'bad');
  setHTML(hs,
    '<div class="stat"><span class="si">'+ic('gift')+'</span><div><b>'+now.length+'</b><small>'+t('hs_free')+'</small></div></div>'
   +'<div class="stat"><span class="si">'+ic('clock')+'</span><div><b>'+soon.length+'</b><small>'+t('hs_soon')+'</small></div></div>'
   +'<div class="stat"><span class="si">'+ic('steam')+'</span><div><b class="cs"><i class="dot '+cs(conn.steam)+'"></i>'+connTxt(conn.steam)+'</b><small>'+t('hs_steam')+'</small></div></div>'
   +'<div class="stat"><span class="si">'+ic('epic')+'</span><div><b class="cs"><i class="dot '+cs(conn.epic)+'"></i>'+connTxt(conn.epic)+'</b><small>'+t('hs_epic')+'</small></div></div>');
  // hero collage
  const pics=[]; now.concat(homeTrend).forEach(i=>{ if(i.img&&pics.length<3&&!pics.some(p=>p.key===i.key)) pics.push(i); });
  const art=$('#hArt');
  const sig=pics.map(p=>p.key+'|'+p.img+'|'+p.title).join('~')+'#'+(now.length?1:0)+'#'+lang;
  if(art.dataset.sig!==sig){ art.dataset.sig=sig;
  art.innerHTML=pics.length
    ?pics.map((p,i)=>'<div class="art-card c'+(i+1)+'"><img src="'+esc(p.img)+'" data-fb="'+esc(p.img2||'')+'" alt=""><span>'+esc(p.title)+'</span></div>').join('')+(now.length?'<div class="art-badge">'+ic('gift')+t('free_now')+'</div>':'')
    :'<div class="art-logo">'+ic('game')+'</div>';
  }
  // free strip
  setHTML($('#hFreeRow'),now.map(freeCard).join(''));
  $('#hFreeSec').classList.toggle('hidden',!now.length);
  // tiles
  const tiles=[['steam','steam','tile_steam','tile_steam_d'],['epic','epic','tile_epic','tile_epic_d'],['free','gift','tile_free','tile_free_d'],['deals','tag','tile_deals','tile_deals_d']];
  setHTML($('#hTiles'),tiles.map(x=>'<button class="tile" data-preset="'+x[0]+'"><span class="ti">'+ic(x[1])+'</span><span class="tx"><b>'+t(x[2])+'</b><small>'+t(x[3])+'</small></span><i class="ico arr">'+ICONS.arrow+'</i></button>').join(''));
  setHTML($('#hGenres'),GENRES.map(g=>'<button class="gtile" data-g="'+g.k+'"><span>'+g.ic+'</span>'+esc(gName(g))+'</button>').join(''));
  // trending preview
  if(homeTrend.length){ setHTML($('#hTrend'),homeTrend.map(card).join('')); }
  else if(state.loading||!state.booted){ setHTML($('#hTrend'),skel(8)); }
  else { $('#hTrendSec').classList.add('hidden'); }
  if(homeTrend.length) $('#hTrendSec').classList.remove('hidden');
}
/* notice shown on the Epic tab when only the free-games fallback was available */
function renderGNotice(){
  const el=$('#gNotice'); if(!el) return;
  if(state.tab==='epic'&&(state.limited||state.errors.epic)){
    setHTML(el,'<div class="notice bad"><b>'+t('epic_limited_t')+'</b><p>'+t('epic_limited_m')+'</p><div class="nact"><button class="btn pri sm" id="nRetry">'+t('epic_limited_retry')+'</button><button class="btn ghost sm" id="nDiag">'+t('epic_limited_diag')+'</button></div></div>');
  } else if(state.tab==='epic'&&state.items.length&&!state.loading){
    setHTML(el,'<div class="notice ok">'+t('epic_tab_note')+'</div>');
  } else setHTML(el,'');
}

/* ----- details modal ----- */
function clean(h){
  const doc=new DOMParser().parseFromString('<div>'+h+'</div>','text/html');
  $$('script,style,iframe,object,embed,link,meta,form,video,audio',doc).forEach(n=>n.remove());
  $$('*',doc.body).forEach(el=>{
    Array.from(el.attributes).forEach(a=>{
      const n=a.name.toLowerCase();
      if(n.indexOf('on')===0||n==='style'||((n==='href'||n==='src')&&/^\s*javascript:/i.test(a.value))) el.removeAttribute(a.name);
    });
  });
  return doc.body.innerHTML;
}
function mdLite(x){ return esc(x).replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>').replace(/^#+\s*(.+)$/gm,'<h3>$1</h3>').replace(/\n{2,}/g,'</p><p>').replace(/\n/g,'<br>').replace(/^/,'<p>').replace(/$/,'</p>'); }
function parseReq(h){
  if(!h||typeof h!=='string') return [];
  const doc=new DOMParser().parseFromString(h,'text/html'); const rows=[];
  $$('li',doc).forEach(li=>{
    const st=li.querySelector('strong'); let k='',v='';
    if(st){ k=st.textContent.replace(/:\s*$/,'').trim(); const c=li.cloneNode(true); c.querySelector('strong').remove(); v=c.textContent.trim(); }
    else v=li.textContent.trim();
    if(k||v) rows.push([k,v]);
  });
  if(!rows.length){ const x=doc.body.textContent.replace(/^\s*(Minimum|Recommended|الحد الأدنى|موصى به|الموصى به)\s*:?/i,'').trim(); if(x) rows.push(['',x]); }
  return rows;
}
async function steamReview(id){
  const r=await apiJson('https://store.steampowered.com/appreviews/'+id+'?json=1&language=all&purchase_type=all&num_per_page=0');
  const q=r.query_summary; if(!q||!q.total_reviews) return null;
  return {pct:Math.round(q.total_positive/q.total_reviews*100),total:q.total_reviews,raw:q.review_score_desc||'',src:'Steam',note:'note_steam'};
}
async function detailsSteam(it){
  const res=await Promise.allSettled([
    apiJson('https://store.steampowered.com/api/appdetails?appids='+it.id+'&l='+(lang==='ar'?'arabic':'english')+'&cc=us'),
    steamReview(it.id)]);
  const root=res[0].status==='fulfilled'?res[0].value:null;
  const d=root&&root[it.id]&&root[it.id].success?root[it.id].data:null;
  const o={rating:res[1].status==='fulfilled'?res[1].value:null,gallery:[],genres:[],reqMin:[],reqRec:[],platforms:[]};
  if(d){
    o.short=d.short_description||''; o.long=d.about_the_game||d.detailed_description||'';
    o.dev=(d.developers||[]).join(', '); o.pub=(d.publishers||[]).join(', ');
    o.date=(d.release_date&&d.release_date.date)||''; o.genres=(d.genres||[]).map(g=>g.description);
    o.gallery=(d.screenshots||[]).slice(0,14).map(s=>({t:s.path_thumbnail,f:s.path_full}));
    const pr=d.pc_requirements; if(pr&&!Array.isArray(pr)){ o.reqMin=parseReq(pr.minimum); o.reqRec=parseReq(pr.recommended); }
    if(d.metacritic) o.meta=d.metacritic.score;
    if(d.platforms){ if(d.platforms.windows)o.platforms.push('Windows'); if(d.platforms.mac)o.platforms.push('macOS'); if(d.platforms.linux)o.platforms.push('Linux'); }
  } else o.failed=true;
  return o;
}
const norm=s=>String(s||'').toLowerCase().replace(/[™®©:\-–_'’"]/g,' ').replace(/\s+/g,' ').trim();
async function steamMatchRating(title){
  const j=await apiJson('https://store.steampowered.com/api/storesearch/?term='+encodeURIComponent(title.replace(/[™®©]/g,''))+'&l=english&cc=us');
  const hit=(j.items||[]).find(x=>norm(x.name)===norm(title));
  if(!hit) return null;
  const r=await steamReview(hit.id); if(!r) return null;
  r.note='note_match'; return r;
}
async function detailsEpic(it){
  let c=null;
  for(const loc of (lang==='ar'?['ar','en-US']:['en-US'])){
    try{ c=await apiJson('https://store-content.ak.epicgames.com/api/'+loc+'/content/products/'+encodeURIComponent(it.slug)); if(c) break; }catch(e){}
  }
  const pg=c&&((c.pages||[]).find(p=>p&&p.data&&p.data.about)||(c.pages||[])[0]);
  const data=(pg&&pg.data)||(c&&c.data)||{}; const about=data.about||{};
  const o={rating:null,gallery:[],genres:[],reqMin:[],reqRec:[],platforms:[]};
  o.longText=about.description||it.rawDesc||'';
  o.dev=about.developerAttribution||it.seller||''; o.pub=about.publisherAttribution||'';
  const car=(data.carousel&&data.carousel.items)||[];
  o.gallery=car.filter(x=>x&&x.image).slice(0,14).map(x=>({t:x.image,f:x.image}));
  if(!o.gallery.length&&data.hero&&data.hero.backgroundImageUrl) o.gallery=[{t:data.hero.backgroundImageUrl,f:data.hero.backgroundImageUrl}];
  const sys=(data.requirements&&data.requirements.systems)||[];
  const win=sys.find(s=>/windows/i.test(s.systemType||''))||sys[0];
  if(win){
    (win.details||[]).forEach(d=>{ if(d.minimum) o.reqMin.push([d.title||'',d.minimum]); if(d.recommended) o.reqRec.push([d.title||'',d.recommended]); });
    if(win.systemType) o.platforms.push(win.systemType);
  }
  if(!c) o.failed=true;
  return o;
}
function ratingBox(r){
  if(!r) return '<div class="muted">'+t('p_noRating')+'</div>';
  const c=rateCls(r.pct);
  return '<div class="rate-box"><div class="gauge '+(c==='pos'?'':c)+'" style="--p:'+r.pct+'"><span>'+r.pct+'%</span></div>'
    +'<div class="rate-info"><b>'+esc(rl(r.raw)||t('p_user'))+'</b><small>'+t('p_reviews',{n:fmt(r.total),s:r.src})+'</small><small>'+t(r.note)+'</small></div></div>';
}
const reqTable=rows=>!rows.length?'<p class="muted">'+t('p_na')+'</p>':'<table>'+rows.map(r=>'<tr><td>'+esc(r[0])+'</td><td>'+esc(r[1])+'</td></tr>').join('')+'</table>';
function panelHead(it){
  const pt=it.free?(it.promo?t('free_now'):t('free_w')):(it.priceText||t('price_na'));
  const price=it.free?'<span class="price free">'+esc(pt)+'</span>':'<span class="price">'+(it.origText?'<s>'+esc(it.origText)+'</s>':'')+esc(pt)+'</span>';
  const second=it.store==='steam'
    ?'<button class="btn ghost" data-act="open" data-url="steam://store/'+esc(it.id)+'">'+ic('steam')+t('b_steam')+'</button>'
    :'<button class="btn ghost" data-act="open" data-url="'+(it.slug?'com.epicgames.launcher://store/p/'+esc(it.slug):'com.epicgames.launcher://store')+'">'+ic('epic')+t('b_epic')+'</button>';
  const mainLbl=(it.store==='epic'&&it.promo&&!it.soon)?t('b_claim'):t('b_dl');
  return '<div class="phero"><img src="'+esc(it.img)+'" data-fb="'+esc(it.img2||'')+'" alt=""><div class="pgrad"></div>'
   +'<div class="ptitle"><div class="row">'+storeBadge(it,true)+(it.disc?'<span class="rate" style="color:#04130d;background:#34d399;border-color:transparent;direction:ltr;font-weight:800">'+esc(it.disc)+'</span>':'')+'</div><h2>'+esc(it.title)+'</h2></div></div>'
   +'<div class="pbody"><div class="mmain">'
   +'<div class="box" id="sDesc"><h4>'+t('p_desc')+'</h4><div class="sk l" style="width:95%"></div><div class="sk l" style="width:80%;margin-top:8px"></div><div class="sk l" style="width:60%;margin-top:8px"></div></div>'
   +'<div class="box hidden" id="sGal"></div>'
   +'<div class="box" id="sReq"><h4>'+t('p_req')+'</h4><div class="sk" style="height:110px;border-radius:12px"></div></div>'
   +'</div><div class="maside"><div class="buy"><div class="pr">'+price+'</div><div class="acts">'
   +'<button class="btn pri" data-act="open" data-url="'+esc(it.url)+'">'+ic('down')+mainLbl+'</button>'+second
   +'<button class="btn ghost" data-act="copy" data-url="'+esc(it.url)+'">'+ic('check')+t('b_copy')+'</button></div></div>'
   +'<div class="box" id="sRate"><h4>'+t('p_rating')+'</h4><div class="sk" style="height:70px;border-radius:12px"></div></div>'
   +'<div class="box hidden" id="sInfo"></div></div></div>';
}
function fillPanel(it,d){
  if(state.cur!==it) return;
  $('#sRate').innerHTML='<h4>'+t('p_rating')+'</h4>'+ratingBox(d.rating)+(d.meta?'<p class="muted" style="margin-top:10px">Metacritic: <b style="color:var(--txt)">'+d.meta+'/100</b></p>':'');
  let desc='';
  if(d.short) desc+='<div class="rich"><p>'+esc(d.short.replace(/<[^>]+>/g,''))+'</p></div>';
  if(d.long) desc+='<div class="rich clip" id="rich">'+clean(d.long)+'</div><button class="more" id="moreDesc">'+t('p_more')+'</button>';
  else if(d.longText) desc+='<div class="rich clip" id="rich">'+mdLite(d.longText)+'</div><button class="more" id="moreDesc">'+t('p_more')+'</button>';
  if(!desc) desc='<p class="muted">'+t('p_noDesc')+'</p>';
  $('#sDesc').innerHTML='<h4>'+t('p_desc')+'</h4>'+desc;
  const info=[];
  if(d.dev) info.push([t('p_dev'),d.dev]); if(d.pub&&d.pub!==d.dev) info.push([t('p_pub'),d.pub]);
  if(d.date||it.released) info.push([t('p_date'),d.date||it.released]);
  if(d.platforms&&d.platforms.length) info.push([t('p_plat'),d.platforms.join(' · ')]);
  let ih=info.map(x=>'<div><small>'+x[0]+'</small><b>'+esc(x[1])+'</b></div>').join('');
  if(d.genres&&d.genres.length) ih+='<div><small>'+t('p_genres')+'</small>'+d.genres.map(g=>'<span class="tag">'+esc(g)+'</span>').join('')+'</div>';
  if(ih){ $('#sInfo').innerHTML='<h4>'+t('p_info')+'</h4><div class="info">'+ih+'</div>'; $('#sInfo').classList.remove('hidden'); }
  const hasReq=(d.reqMin&&d.reqMin.length)||(d.reqRec&&d.reqRec.length);
  $('#sReq').innerHTML='<h4>'+t('p_req')+'</h4>'+(hasReq
    ?'<div class="req"><div><h5>'+t('p_min')+'</h5>'+reqTable(d.reqMin||[])+'</div><div><h5>'+t('p_rec')+'</h5>'+reqTable(d.reqRec||[])+'</div></div>'
    :'<p class="muted">'+t('p_noReq')+'</p>');
  if(d.gallery&&d.gallery.length){
    $('#sGal').innerHTML='<h4>'+t('p_gal')+'</h4><div class="gal-main"><img id="galImg" src="'+esc(d.gallery[0].f)+'" alt=""></div><div class="thumbs">'
      +d.gallery.map((g,i)=>'<img data-f="'+esc(g.f)+'" class="'+(i?'':'on')+'" src="'+esc(g.t)+'" alt="">').join('')+'</div>';
    $('#sGal').classList.remove('hidden');
  }
}
async function openPanel(it){
  state.cur=it;
  $('#pcontent').innerHTML=panelHead(it);
  $('#panel').scrollTop=0;
  $('#panel').classList.add('open');$('#veil').classList.add('on');
  $('#panel').setAttribute('aria-hidden','false');
  const ck=it.key+'|'+lang;
  let d=detailCache.get(ck);
  if(!d){
    try{ d=it.store==='steam'?await detailsSteam(it):await detailsEpic(it); }
    catch(e){ d={rating:null,gallery:[],genres:[],reqMin:[],reqRec:[],platforms:[],failed:true}; }
    detailCache.set(ck,d);
  }
  if(d.failed&&!d.long&&!d.longText&&it.rawDesc) d.longText=it.rawDesc;
  fillPanel(it,d);
  if(it.store==='epic'&&!d.ratingTried){
    d.ratingTried=true;
    try{ const r=await steamMatchRating(it.title); if(r){ d.rating=r; fillPanel(it,d);} }catch(e){}
  }
}
function closePanel(){
  if(!$('#panel').classList.contains('open')) return;
  $('#panel').classList.remove('open');$('#veil').classList.remove('on');
  $('#panel').setAttribute('aria-hidden','true');state.cur=null; SFX.play('close');
}

/* ================= navigation ================= */
function buildGenres(){
  setHTML($('#chips'),GENRES.map(g=>'<button class="chip'+(state.genres.indexOf(g.k)>=0?' on':'')+'" data-g="'+g.k+'"><span class="ce">'+g.ic+'</span><span class="cn">'+gName(g)+'</span><i class="ck2">'+ic('check')+'</i></button>').join(''));
}
function isHub(tb){ return tb==='free'||tb==='sdeals'; }
function syncNav(){ $$('.rail-item').forEach(b=>b.classList.toggle('on',b.dataset.view===state.view)); }
function syncFilterUI(){
  $$('#gTabs button').forEach(b=>{ const on=b.dataset.tab===state.tab; b.classList.toggle('on',on); b.setAttribute('aria-selected',on?'true':'false'); });
  $$('#segPrice button').forEach(b=>b.classList.toggle('on',b.dataset.v===state.price));
  $('#budgetBox').classList.toggle('hidden',state.price!=='budget');
  $('#dealsBtn').classList.toggle('on',state.deals);
  $('#sort').value=state.sort;
  $$('.chip').forEach(c=>c.classList.toggle('on',state.genres.indexOf(c.dataset.g)>=0));
  $('#mpBtn').classList.toggle('on',state.mp);
  $('#mpOpts').classList.toggle('hidden',!state.mp);
  $('#onBtn').classList.toggle('on',state.online);
  $('#onOpts').classList.toggle('hidden',!state.online);
  $$('#segOnPlayers button').forEach(b=>b.classList.toggle('on',+b.dataset.n===state.onPlayers));
  $$('#segMode button').forEach(b=>b.classList.toggle('on',b.dataset.m===state.mode));
  $$('#segPlayers button').forEach(b=>b.classList.toggle('on',+b.dataset.n===state.players));
  renderActiveFilters();
}
/* active-filter pills + count badge on the Filters button */
function renderActiveFilters(){
  const box=$('#fActive'); if(!box) return;
  const p=[];
  if(state.price==='free') p.push(['price',t('f_free')]);
  else if(state.price==='budget') p.push(['price',t('f_upto')+' '+state.budget+'$']);
  if(state.deals) p.push(['deals',t('f_deals')]);
  state.genres.forEach(k=>{ const g=GENRES.find(x=>x.k===k); if(g) p.push(['g:'+k,g.ic+' '+gName(g)]); });
  if(state.online) p.push(['on',onLabel()]);
  if(state.mp) p.push(['mp',mpLabel()]);
  setHTML(box,p.map(x=>'<button class="fpill" data-x="'+x[0]+'"><span>'+esc(x[1])+'</span>'+ic('close')+'</button>').join(''));
  const c=$('#fCount'); setText(c,String(p.length)); c.classList.toggle('hidden',!p.length);
  $('#fBtn').classList.toggle('has',p.length>0);
}
function toggleFMenu(force){
  const m=$('#fMenu'), open=force===undefined?m.classList.contains('hidden'):force;
  m.classList.toggle('hidden',!open); $('#fBtn').setAttribute('aria-expanded',open?'true':'false'); $('#fBtn').classList.toggle('open',open);
}
function showView(v){
  state.view=v; try{ toggleFMenu(false); }catch(e){}
  $('#viewHome').classList.toggle('hidden',v!=='home');
  $('#viewGames').classList.toggle('hidden',v!=='games');
  $('#viewSettings').classList.toggle('hidden',v!=='settings');
  $('#viewVoice').classList.toggle('hidden',v!=='voice');
  const hub=isHub(state.tab), free=state.tab==='free';
  $('#gBrowse').classList.toggle('hidden',hub); $('#gFree').classList.toggle('hidden',!free); $('#gSteamDeals').classList.toggle('hidden',state.tab!=='sdeals');
  syncNav(); syncFilterUI(); closePanel();
  $('#stage').scrollTo({top:0,behavior:'instant'});
  if(v==='settings'){ showSec(curSec); syncSetNav(); }
  if(v==='home') renderHome();
  try{ VOICE.onView(v); }catch(e){ console.warn(e); }
  try{ AXUI.onView(v); }catch(e){ console.warn(e); }
  if(v==='games'){
    if(free){ renderEpicHub(); if(!epicFree.ts||!epicDeals.ts||Date.now()-Math.min(epicFree.ts,epicDeals.ts)>10*60*1000) refreshEpic(false); }
    else if(state.tab==='sdeals'){ renderSteamHub(); if(!steamDeals.ts||Date.now()-steamDeals.ts>10*60*1000) refreshSteamDeals(false); }
    else { renderGNotice(); if(!state.items.length&&!state.loading) doSearch(true); }
  }
}
/* open the Games page on a given tab: all | steam | epic | free */
function openTab(tab){
  if(tab===state.tab&&state.view==='games') return;
  state.tab=tab;
  if(!isHub(tab)){ state.source=tab; state.q=$('#q').value; }
  showView('games');
  if(!isHub(tab)){ renderFree(); doSearch(true); }
}
/* presets used by the home shortcuts: discover | steam | epic | free | deals | epicfree */
function preset(p,genre){
  state.genres=genre?[genre]:[]; resetMp(); resetOnline(); state.price='all';state.deals=false;state.sort='rel';state.q='';$('#q').value='';
  state.tab=p==='epicfree'?'free':(p==='steamfree'?'sdeals':(p==='steamdeals'?'steam':(p==='steam'||p==='epic'?p:'all')));
  state.source=isHub(state.tab)?'all':state.tab;
  if(p==='free') state.price='free'; else if(p==='deals'||p==='steamdeals') state.deals=true;
  showView('games');
  if(!isHub(state.tab)){ renderFree(); doSearch(true); }
}


/* ================= settings side navigation ================= */
const SN_SECS=['look','sound','audio','app','updates','support'];
let curSec=SN_SECS[0];
function syncSetNav(){
  const set=(id,html,cls)=>{ const e=document.getElementById(id); if(!e) return; e.innerHTML=html; e.className='sn-st'+(cls?' '+cls:''); };
  set('snTheme',esc(t(theme==='dark'?'theme_night':(theme==='light'?'theme_day':'theme_xmas'))));
  const hue=SET.bgHue;
  set('snBg',hue==null?esc(t('bg_default')):'<i class="dotc" style="background:hsl('+Math.round(hue)+',80%,55%)"></i>'+Math.round(hue)+'\u00b0');
  set('snLang',lang==='ar'?'\u0627\u0644\u0639\u0631\u0628\u064a\u0629':'English');
  const so=!!(SET.sound&&SET.sound.enabled);
  set('snSound',esc(t(so?'sn_on':'sn_off')),so?'ok':'off');
  const n=(SET.notifyFree?1:0)+(SET.notifyNew!==false?1:0)+(SET.closeToTray?1:0);
  set('snApp',n+'/3',n?'ok':'off');
  set('snDiag','');
  if(!(UPD&&(UPD.state==='available'||UPD.state==='ready'))) set('snUpdates',esc(($('#railVer')||{}).textContent||''));
}
function markSec(id){ $$('#setNav .sn-item').forEach(b=>b.classList.toggle('on',b.dataset.go===id)); }
/* each tab shows only its own sections */
function showSec(id){
  if(!SN_SECS.includes(id)) id=SN_SECS[0];
  curSec=id;
  try{ AXUI.onSec(id); }catch(e){ console.warn(e); }
  $$('.set-body .sset').forEach(s=>s.classList.toggle('hidden',s.dataset.grp!==id));
  markSec(id);
}
function goSec(id){
  showSec(id);
  try{ $('#stage').scrollTo({top:0,behavior:'instant'}); }catch(e){}
}

/* ================= in-app updater (ported from StreamExtra) =================
   Page (hero + tiles + details) · popup (ask -> progress -> error) · check on start + every 10 min · installs automatically.
   "Update now": the launcher (AxForge.exe --update) downloads the new files into the folder chosen in Setup,
   progress shows here, then the app closes and re-opens by itself. */
let UPD={state:'idle',info:null,percent:0,ready:false,fail:null,checkedAt:0}, updBusy=false, updDismissed=null, updModal=null, updToasted=null, updAutoTried=null;
const UPD_EVERY=10*60*1000;
const locale=()=>lang==='ar'?'ar-u-nu-latn':'en-GB';
function fmtTime(ts){ if(!ts) return '—'; try{ return new Date(ts).toLocaleTimeString(locale(),{hour:'2-digit',minute:'2-digit'}); }catch(e){ return ''; } }
function fmtDay(d){ if(!d) return t('upd_date_unk'); try{ const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(d); const dt=m?new Date(+m[1],+m[2]-1,+m[3]):new Date(d); return isNaN(dt)?String(d):dt.toLocaleDateString(locale(),{year:'numeric',month:'long',day:'numeric'}); }catch(e){ return String(d); } }
const errMsg=c=>{ c=String(c||''); return /^http/.test(c)?t('upd_e_http'):t('upd_e_'+(['offline','timeout','notfound','badjson','launcher'].includes(c)?c:'offline')); };
const notesOf=i=>{ const n=i&&i.notes; if(!n) return []; const a=n[lang]||n.ar||n.en; return Array.isArray(a)?a.slice(0,8):[]; };
const notesList=i=>{ const a=notesOf(i); return a.length?'<ul>'+a.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>':''; };
const inVoice=()=>{ try{ return !!VOICE.inRoom(); }catch(e){ return false; } };
const nextIn=()=>{ if(!UPD.checkedAt) return '—'; const m=Math.max(0,Math.round((UPD.checkedAt+UPD_EVERY-Date.now())/60000)); return m<=0?t('upd_soon'):t('upd_in')+' '+m+' '+t('upd_min'); };

function paintUpdater(){
  const hero=$('#updHero'); if(!hero) return;
  const u=UPD, i=u.info||{}, st=u.state, err=st==='error';
  const cur=i.current?('v'+i.current):'', nw=i.latest?('v'+i.latest):'';
  const attn=(st==='available'||st==='downloading');
  let ic='refresh', title=t('upd_idle'), sub=t('upd_auto_line');
  if(st==='checking'){ title=t('upd_checking'); sub=''; }
  else if(st==='available'){ ic='bolt'; title=t('upd_avail',{v:nw}); sub=i.canUpdate?t('upd_avail_d',{c:cur}):t('upd_noauto'); }
  else if(st==='downloading'){ ic='bolt'; title=t('upd_p_title'); sub=u.ready?t('upd_p_ready'):t('upd_p_dl'); }
  else if(st==='none'){ ic='check'; title=t('upd_uptodate'); sub=i.canUpdate?t('upd_auto_line'):t('upd_noauto'); }
  else if(err){ ic='info'; title=t('upd_err'); sub=errMsg(u.fail); }
  hero.dataset.st=st==='idle'||st==='checking'?'idle':st;
  $('#ubIc').innerHTML=(st==='checking'?'<span class="spin"></span>':ICONS[ic]||'');
  $('#ubTitle').textContent=title; $('#ubSub').textContent=sub;
  const vs=$('#ubVs'); vs.classList.toggle('hidden',!attn); vs.innerHTML=attn?'<i>'+esc(cur)+'</i><u>'+(lang==='ar'?'←':'→')+'</u><i class="n">'+esc(nw)+'</i>':'';
  // tiles
  $('#utCurV').textContent=cur||'—'; $('#utCurD').textContent=cur?fmtDay(i.currentDate):'';
  const hasNew=!!i.latest&&!err;
  $('#utNewV').textContent=hasNew?nw:'—'; $('#utNewD').textContent=hasNew?fmtDay(i.latestDate):'—';
  $('#utNew').className='upd-tile'+(hasNew?(attn?' new':(st==='none'?' ok':'')):'');
  // progress
  const prog=st==='downloading';
  $('#ubProg').classList.toggle('hidden',!prog); $('#ubFill').style.width=(u.percent||0)+'%'; $('#ubPct').textContent=(u.percent||0)+'%';
  // detail rows
  const rows=[[t('upd_checked'),fmtTime(u.checkedAt)],[t('upd_next'),nextIn()]];
  if(i.source&&!err) rows.push([t('upd_source'),i.source]);
  if(i.tried&&i.tried.length&&(err||st==='none')) rows.push([t('upd_details'),i.tried.map(x=>x.name+': '+(x.v||x.err||'-')).join('  |  ')]);
  $('#updRows').innerHTML=rows.map(r=>'<div><span>'+esc(r[0])+'</span><b>'+esc(r[1])+'</b></div>').join('');
  // notes of the new version
  const nb=$('#ubNotes'), nl=notesList(i);
  if(attn&&nl){ nb.classList.remove('hidden'); nb.innerHTML='<b>'+esc(t('upd_new_notes'))+'</b>'+nl; } else nb.classList.add('hidden');
  // buttons
  const chk=$('#ubCheck'), busy=st==='checking'||st==='downloading';
  chk.disabled=busy; chk.classList.toggle('spinning',st==='checking');
  $('#ubCheckT').textContent=st==='checking'?t('upd_checking'):(err?t('upd_retry'):t('upd_check'));
  const go=$('#ubBtn'), showGo=st==='available';
  go.classList.toggle('hidden',!showGo); go.textContent=i.canUpdate?t('upd_now'):t('upd_dl_new'); go.disabled=updBusy;
  // badges: side nav + dot on the Settings rail button
  const sn=$('#snUpdates'); if(sn){ sn.textContent=attn?('● '+nw):(($('#railVer')||{}).textContent||''); sn.className='sn-st'+(attn?' ok':''); }
  const rb=document.querySelector('.rail-item[data-view="settings"]'); if(rb) rb.classList.toggle('has-upd',attn);
  paintModal();
}

/* ---------- popup ---------- */
function openModal(kind){ updModal=kind; paintModal(); }
function closeModal(dismiss){ if(dismiss&&UPD.info&&UPD.info.latest) updDismissed=UPD.info.latest; updModal=null; $('#axUpd').classList.add('hidden'); }
function paintModal(){
  const el=$('#axUpd'); if(!el||!updModal) return;
  const u=UPD, i=u.info||{}, manual=!i.canUpdate;
  let h='';
  if(updModal==='ask'){
    const nl=notesList(i);
    h='<div class="box"><div class="ic">'+ICONS.bolt+'</div><h2>'+esc(t('upd_m_title'))+'</h2><p>'+esc(t('upd_m_sub'))+'</p>'
     +'<div class="vers"><div>'+esc(t('upd_cur_ver'))+'<b>v'+esc(i.current||'')+'</b></div><div class="ar">'+(lang==='ar'?'←':'→')+'</div><div class="n">'+esc(t('upd_latest'))+'<b>v'+esc(i.latest||'')+'</b></div></div>'
     +(nl?'<div class="notes"><b>'+esc(t('upd_new_notes'))+'</b>'+nl+'</div>':'')
     +(inVoice()?'<div class="warn">'+esc(t('upd_live'))+'</div>':'')
     +'<button class="go" id="mGo">'+esc(manual?t('upd_dl_new'):t('upd_now'))+'</button>'
     +'<div><button class="later" id="mLater">'+esc(t('upd_later'))+'</button></div>'
     +'<div class="note">'+esc(manual?t('upd_m_manual'):t('upd_m_note'))+'</div></div>';
  }else if(updModal==='progress'){
    const p=u.percent||0;
    h='<div class="box"><div class="ic pulse">'+ICONS.bolt+'</div><h2>'+esc(t('upd_p_title'))+'</h2><div class="pct">'+p+'%</div>'
     +'<div class="ub-bar"><i style="width:'+p+'%"></i></div>'
     +'<div class="ps">'+esc(u.ready?t('upd_p_ready'):t('upd_p_dl'))+'</div><div class="note">'+esc(t('upd_p_note'))+'</div></div>';
  }else if(updModal==='error'){
    h='<div class="box"><div class="ic bad">!</div><h2>'+esc(t('upd_f_title'))+'</h2><p>'+esc(errMsg(u.fail))+'<br>'+esc(t('upd_f_sub'))+'</p>'
     +'<button class="go" id="mRetry">'+esc(t('upd_retry'))+'</button><button class="sec" id="mClose">'+esc(t('upd_close'))+'</button></div>';
  }
  el.dir=lang==='ar'?'rtl':'ltr';
  const first=el.classList.contains('hidden')||el.dataset.k!==updModal;     // pop-in animation only when the popup first appears, never on each progress tick
  el.dataset.k=updModal; el.classList.toggle('fresh',first);
  if(updModal==='progress'&&!first&&el.querySelector('.pct')){               // progress: update numbers in place (no rebuild = no flicker)
    const p=u.percent||0; setText(el.querySelector('.pct'),p+'%'); const bi=el.querySelector('.ub-bar i'); if(bi) bi.style.width=p+'%';
    setText(el.querySelector('.ps'),u.ready?t('upd_p_ready'):t('upd_p_dl')); return;
  }
  setHTML(el,h); el.classList.remove('hidden');
}
document.addEventListener('click',e=>{
  if(!updModal) return;
  const id=(e.target.closest('button')||{}).id;
  if(id==='mGo') updGo(); else if(id==='mLater') closeModal(true); else if(id==='mClose') closeModal(false);
  else if(id==='mRetry') { closeModal(false); updGo(); }
});

function updFail(code){ updBusy=false; UPD.state='available'; UPD.fail=code||'launcher'; UPD.percent=0; UPD.ready=false; openModal('error'); paintUpdater(); }
async function updGo(){
  const i=UPD.info||{};
  if(updBusy||!i.latest) return;
  if(!i.canUpdate){        // copy not installed with AxForge-Setup.exe: download the Setup file instead
    try{ gv.openExternal('https://github.com/'+(i.repo||'wwadewa17-netizen/AxForge')+'/raw/main/AxForge-Setup.exe'); }catch(e){}
    closeModal(true); return;
  }
  updBusy=true; UPD.state='downloading'; UPD.percent=0; UPD.ready=false; UPD.fail=null; openModal('progress'); paintUpdater();
  let r; try{ r=await gv.updater.run(); }catch(e){ r={ok:false}; }
  if(!r||!r.ok) updFail('launcher');
}
function onUpdProgress(p){
  if(!updBusy||!p) return;
  if(p.state==='error'){ updFail(p.msg==='launcher'?'launcher':'offline'); return; }
  const v=p.state==='ready'?1:Math.min(0.99,(Number(p.pct)||0)/0.95);
  UPD.percent=Math.round(v*100); UPD.ready=p.state==='ready';
  paintUpdater();
}
async function updCheck(manual){
  if(updBusy||UPD.state==='checking'||UPD.state==='downloading') return;
  UPD.state='checking'; UPD.fail=null; paintUpdater();
  let i; try{ i=await gv.updater.check(); }catch(e){ i={error:'offline'}; }
  i=i||{error:'offline'};
  UPD.checkedAt=i.checkedAt||Date.now();
  if(i.current) UPD.info=i;
  if(i.error){ UPD.state='error'; UPD.fail=i.error; }
  else if(i.available){
    UPD.state='available';
    const auto=!manual&&i.canUpdate&&SET.autoUpdate!==false&&updAutoTried!==i.latest;
    if(auto){                                  // fully automatic: no popup, no click — the update downloads and the app re-opens itself
      if(!inVoice()){ updAutoTried=i.latest; try{ SFX.play('on'); }catch(e){} updGo(); }   // inside a voice room: wait, retried at the next check
    }else if(manual||updDismissed!==i.latest){
      if(updToasted!==i.latest){ updToasted=i.latest; try{ SFX.play('on'); }catch(e){} }
      openModal('ask');
    }
  } else { UPD.state='none'; if(updModal==='ask') closeModal(false); }
  paintUpdater();
}
function initUpdater(){
  try{ gv.updater.onProgress(onUpdProgress); }catch(e){ console.warn(e); }
  const auto=()=>{ if(SET.autoUpdate!==false) updCheck(false); };
  const afterSplash=()=>{ if(!state.booted||document.getElementById('splash')) return setTimeout(afterSplash,400); setTimeout(auto,500); };
  setTimeout(afterSplash,1500);             // when the app opens (only once the start-up screen is gone, so the popup never fights with it)
  setInterval(auto,UPD_EVERY);              // and every 10 min while it stays open
  setInterval(()=>{ try{ if($('#sec-updates')&&!$('#sec-updates').classList.contains('hidden')) paintUpdater(); }catch(e){} },30000);
  paintUpdater();
}

/* ================= settings ================= */
function setTheme(v){ theme=v; SET.theme=v; const sv=saveSet({theme:v}); applyTheme(); try{ Promise.resolve(sv).then(syncOverlay,syncOverlay); }catch(e){} }
function setLang(v){
  if(v===lang) return;
  lang=v; SET.lang=v; saveSet({lang:v}); try{gv.langChanged();}catch(e){}
  applyLang(); buildGenres(); syncFilterUI();
  renderFree(); renderEpicHub(); renderSteamHub(); render(); renderHome(); renderGNotice();
  try{ VOICE.rerender(); }catch(e){ console.warn(e); }
  try{ AXUI.sync(); }catch(e){}
  if(state.cur){ const it=state.cur; openPanel(it); }
  if($('#diagOut').children.length) $('#diagOut').innerHTML='';
  try{ paintUpdater(); }catch(e){}
}
function syncSettingsUI(){ try{ syncSetNav(); }catch(e){} try{ AXUI.sync(); }catch(e){}
  const sw=(id,on)=>{ const e=$(id); e.classList.toggle('on',!!on); e.setAttribute('aria-checked',on?'true':'false'); };
  sw('#swSound',SET.sound.enabled); sw('#swHover',SET.sound.hover); sw('#swNotify',SET.notifyFree); sw('#swNotifyNew',SET.notifyNew!==false); sw('#swUsage',SET.usageReport!==false); sw('#swTray',SET.closeToTray); sw('#swUpd',SET.autoUpdate!==false);
  const v=Math.round(SET.sound.volume*100); const r=$('#vol'); r.value=v; r.style.setProperty('--v',v+'%');
}
async function runDiag(){
  const btn=$('#diagBtn'); btn.disabled=true; btn.innerHTML='<span class="spin"></span> '+t('diag_running');
  const out=$('#diagOut'); out.innerHTML='';
  const tests=[
    ['d_steam_s',()=>apiJson('https://store.steampowered.com/api/storesearch/?term=portal&l=english&cc=us')],
    ['d_steam_d',()=>apiJson('https://store.steampowered.com/api/appdetails?appids=620&l=english')],
    ['d_epic_free',async()=>{ const r=await gv.epic.free(true); if(!r.ok) throw new Error(r.error||'failed'); return r.stale?'cache':'ok'; }],
    ['d_epic_gql',async()=>{ const r=await epicSearchRaw({allowCountries:'US',category:'games/edition/base|bundles/games',count:2,country:'US',keywords:'portal',locale:'en-US',sortBy:'relevancy,viewableDate',sortDir:'DESC,DESC',start:0,withPrice:false}); return r; }]
  ];
  for(const tst of tests){
    const row=document.createElement('div'); row.className='drow'; row.innerHTML='<span>'+t(tst[0])+'</span><b>…</b>'; out.appendChild(row);
    const t0=Date.now();
    try{
      const r=await tst[1](); row.classList.add('ok');
      let via=''; if(r&&r.via) via=' · '+r.via;
      row.querySelector('b').textContent='✓ '+(Date.now()-t0)+' ms'+via;
      if(r&&r.errors&&r.errors.length){ const s=document.createElement('small'); s.textContent=r.errors.join(' | '); row.appendChild(s); }
    }catch(e){
      row.classList.add('bad'); row.querySelector('b').textContent='✕ '+((e&&e.message)||'error').slice(0,60);
      const full=(e&&e.message)||''; if(full.length>60){ const s=document.createElement('small'); s.textContent=full; row.appendChild(s); }
    }
  }
  btn.disabled=false; btn.textContent=t('diag_run');
  SFX.play('tick');
}

/* ================= events ================= */
function bind(){
  const toBrowse=()=>{ if(state.view!=='games'||isHub(state.tab)){ if(isHub(state.tab)){ state.tab='all'; state.source='all'; } showView('games'); } };
  const go=()=>{ state.q=$('#q').value; toBrowse(); doSearch(true); };
  $('#q').addEventListener('keydown',e=>{ if(e.key==='Enter') go(); });
  window.addEventListener('keydown',e=>{
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){ e.preventDefault(); toBrowse(); $('#q').focus(); $('#q').select(); }
    if(e.key==='Escape'){ closePanel(); if(document.activeElement===$('#q')) $('#q').blur(); }
  });
  $('#chips').addEventListener('click',e=>{
    const b=e.target.closest('.chip'); if(!b) return;
    { const k=b.dataset.g, i=state.genres.indexOf(k); if(i>=0) state.genres.splice(i,1); else state.genres.push(k); } syncFilterUI(); state.q=$('#q').value; doSearch(true);
  });
  $('#gTabs').addEventListener('click',e=>{ const b=e.target.closest('button[data-tab]'); if(!b) return; if(b.dataset.tab!==state.tab) SFX.play('click'); openTab(b.dataset.tab); });
  $('#segPrice').addEventListener('click',e=>{ const b=e.target.closest('button'); if(!b) return; state.price=b.dataset.v; syncFilterUI(); state.q=$('#q').value; doSearch(true); });
  $('#dealsBtn').onclick=()=>{ state.deals=!state.deals; syncFilterUI(); state.q=$('#q').value; doSearch(true); };
  let bt=null;
  $('#budget').addEventListener('input',e=>{ const v=parseFloat(e.target.value); if(!(v>0)) return; state.budget=v; clearTimeout(bt); bt=setTimeout(()=>{ state.q=$('#q').value; doSearch(true); },600); });
  $('#onBtn').onclick=()=>{ state.online=!state.online; if(!state.online) state.onPlayers=0; syncFilterUI(); state.q=$('#q').value; doSearch(true); };
  $('#segOnPlayers').addEventListener('click',e=>{ const b=e.target.closest('button'); if(!b) return; state.onPlayers=+b.dataset.n; syncFilterUI(); state.q=$('#q').value; doSearch(true); });
  $('#mpBtn').onclick=()=>{ state.mp=!state.mp; if(!state.mp){ state.mode='any'; state.players=0; } syncFilterUI(); state.q=$('#q').value; doSearch(true); };
  $('#segMode').addEventListener('click',e=>{ const b=e.target.closest('button'); if(!b) return; state.mode=b.dataset.m; syncFilterUI(); state.q=$('#q').value; doSearch(true); });
  $('#segPlayers').addEventListener('click',e=>{ const b=e.target.closest('button'); if(!b) return; state.players=+b.dataset.n; syncFilterUI(); state.q=$('#q').value; doSearch(true); });
  $('#fBtn').onclick=e=>{ e.stopPropagation(); toggleFMenu(); };
  $('#fDone').onclick=()=>toggleFMenu(false);
  $('#fClear').onclick=()=>{ state.price='all'; state.deals=false; state.genres=[]; resetMp(); resetOnline(); syncFilterUI(); state.q=$('#q').value; doSearch(true); };
  $('#fActive').addEventListener('click',e=>{ const b=e.target.closest('.fpill'); if(!b) return; const k=b.dataset.x;
    if(k==='price') state.price='all'; else if(k==='deals') state.deals=false; else if(k==='mp'){ resetMp(); } else if(k==='on'){ resetOnline(); } else if(k.indexOf('g:')===0){ const i=state.genres.indexOf(k.slice(2)); if(i>=0) state.genres.splice(i,1); }
    syncFilterUI(); state.q=$('#q').value; doSearch(true); });
  document.addEventListener('click',e=>{ if(!e.target.closest('.fwrap')) toggleFMenu(false); });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape') toggleFMenu(false); });
  $('#sort').onchange=e=>{ state.sort=e.target.value; state.q=$('#q').value; doSearch(true); };
  $('#moreBtn').onclick=()=>doSearch(false);

  const openCard=e=>{
    const a=e.target.closest('[data-act]');
    if(a){ e.stopPropagation(); doAction(a); return; }
    const c=e.target.closest('.card,.free-card'); if(c&&c.dataset.k&&reg.has(c.dataset.k)) openPanel(reg.get(c.dataset.k));
  };
  $('#grid').addEventListener('click',e=>{ if(e.target.id==='retry'){ doSearch(true); return; } openCard(e); });
  $('#gNotice').addEventListener('click',e=>{ if(e.target.id==='nRetry') doSearch(true); if(e.target.id==='nDiag'){ showView('settings'); runDiag(); } });
  ['#freeRow','#eFreeRow','#eSoonRow','#eDealRow','#eDealSoonRow','#sFreeRow','#sDealRow','#hFreeRow','#hTrend'].forEach(s=>{
    $(s).addEventListener('click',openCard);
    $(s).addEventListener('keydown',e=>{ if(e.key==='Enter'||e.key===' '){ const c=e.target.closest('.free-card'); if(c&&e.target===c){ e.preventDefault(); openCard(e); } } });
  });
  $('#pclose').onclick=closePanel; $('#veil').onclick=closePanel;
  $('#panel').addEventListener('click',e=>{
    const a=e.target.closest('[data-act]'); if(a){ doAction(a); return; }
    if(e.target.id==='moreDesc'){ const r=$('#rich'); const c=r.classList.toggle('clip'); e.target.textContent=c?t('p_more'):t('p_less'); return; }
    const th=e.target.closest('.thumbs img');
    if(th){ $('#galImg').src=th.dataset.f; $$('.thumbs img').forEach(x=>x.classList.toggle('on',x===th)); return; }
    const l=e.target.closest('.rich a[href]');
    if(l){ e.preventDefault(); const h=l.getAttribute('href'); if(/^https?:/i.test(h)) openExternal(h); }
  });
  function doAction(a){
    const url=a.dataset.url;
    if(a.dataset.act==='open'){ openExternal(url); toast(t('t_opened'),'',false); }
    else { gv.copy(url).then(()=>toast(t('t_copied'),'ok'),()=>toast(url)); }
  }

  // rail (Home / Games / Settings) + home shortcuts
  $('#rail').addEventListener('click',e=>{ const b=e.target.closest('.rail-item'); if(!b) return; if(b.dataset.view==='games'&&state.view==='games') return; showView(b.dataset.view); });
  $('#hGames').onclick=()=>{ if(state.tab==='all') showView('games'); else openTab('all'); };
  $('#hFree').onclick=()=>preset('epicfree');
  $('#hFreeAll').onclick=()=>preset('epicfree');
  $('#hTrendAll').onclick=()=>{ if(state.tab==='all') showView('games'); else openTab('all'); };
  document.addEventListener('click',e=>{ const x=e.target.closest('[data-ext]'); if(x){ const u=x.dataset.ext; if(/^https:\/\//i.test(u)) openExternal(u); } });
  $('#hTiles').addEventListener('click',e=>{ const b=e.target.closest('[data-preset]'); if(b) preset(b.dataset.preset); });
  $('#hGenres').addEventListener('click',e=>{ const b=e.target.closest('[data-g]'); if(b) preset('discover',b.dataset.g); });
  // epic hub
  $('#eBrowse').onclick=()=>preset('epic');
  $('#eRefresh').onclick=()=>refreshEpic(true);
  // steam hub
  $('#sRefresh').onclick=()=>refreshSteamDeals(true);
  $('#sBrowse').onclick=()=>preset('steamdeals');
  $('#sOpen').onclick=()=>openExternal('https://store.steampowered.com/specials');
  $('#eLauncher').onclick=()=>openExternal('com.epicgames.launcher://store');
  $('#sClaimAll').onclick=async()=>{ SFX.play('free'); for(const it of steamDeals.free){ openExternal(it.url); await sleep(500); } };
  document.addEventListener('click',e=>{ const b=e.target.closest('[data-df]'); if(!b) return; const p=b.dataset.df.split(':'); if(p[0]==='sort') dealF.sort=p[1]; else dealF[p[0]]=(dealF[p[0]]===+p[1]&&+p[1]!==0)?0:+p[1];
    if(p[0]==='min'&&+p[1]===0) dealF.max=0; renderEpicHub(); renderSteamHub(); });
  $('#eClaimAll').onclick=async()=>{ SFX.play('free'); for(const it of epicFree.now){ openExternal(it.url); await sleep(500); } };

  // support tab
  const SUPPORT_URL='https://discord.gg/ZGXqTTqXE';
  const copyTxt=(txt,msg)=>{ gv.copy(txt).then(()=>toast(msg,'ok'),()=>toast(txt)); };
  $('#supportCopy').onclick=()=>copyTxt(SUPPORT_URL,t('t_copied'));
  $('#sysCopy').onclick=()=>copyTxt($('#aboutVer').textContent||'',t('sysinfo_copied'));
  // settings side navigation
  $('#setNav').addEventListener('click',e=>{ const b=e.target.closest('[data-go]'); if(b) goSec(b.dataset.go); });
  // settings
  $('#optTheme').addEventListener('click',e=>{ const b=e.target.closest('.opt'); if(b) setTheme(b.dataset.th); });
  $('#bgSwatches').addEventListener('click',e=>{ const b=e.target.closest('.swc'); if(!b) return; setBgHue(b.dataset.hue===''?null:+b.dataset.hue); syncSetNav(); SFX.play('click'); });
  let bgT=null;
  $('#bgHue').addEventListener('input',e=>{ const h=+e.target.value; SET.bgHue=h; applyBg(); syncSetNav(); clearTimeout(bgT); bgT=setTimeout(()=>saveSet({bgHue:h}),300); });
  $('#optLang').addEventListener('click',e=>{ const b=e.target.closest('.opt'); if(b) setLang(b.dataset.lg); });
  $('#qTheme').addEventListener('click',e=>{ const b=e.target.closest('[data-th]'); if(b) setTheme(b.dataset.th); });
  $('#qLang').addEventListener('click',e=>{ const b=e.target.closest('[data-lg]'); if(b) setLang(b.dataset.lg); });
  const toggle=(id,apply)=>$(id).addEventListener('click',()=>{ const on=!$(id).classList.contains('on'); apply(on); syncSettingsUI(); SFX.play(on?'on':'off'); });
  toggle('#swSound',on=>{ SET.sound.enabled=on; SFX.configure({enabled:on}); saveSet({sound:{enabled:on}}); if(on) SFX.init(); });
  toggle('#swHover',on=>{ SET.sound.hover=on; SFX.configure({hover:on}); saveSet({sound:{hover:on}}); });
  toggle('#swNotify',on=>{ SET.notifyFree=on; saveSet({notifyFree:on}); });
  toggle('#swUsage',on=>{ SET.usageReport=on; saveSet({usageReport:on}); });
  toggle('#swNotifyNew',on=>{ SET.notifyNew=on; saveSet({notifyNew:on}); });
  toggle('#swTray',on=>{ SET.closeToTray=on; saveSet({closeToTray:on}); });
  toggle('#swUpd',on=>{ SET.autoUpdate=on; saveSet({autoUpdate:on}); });
  $('#ubBtn').addEventListener('click',()=>{ if(inVoice()||!(UPD.info&&UPD.info.canUpdate)) openModal('ask'); else updGo(); });
  $('#ubCheck').addEventListener('click',()=>updCheck(true));
  let vt=null, lastTick=0;
  $('#vol').addEventListener('input',e=>{
    const v=+e.target.value; e.target.style.setProperty('--v',v+'%'); SET.sound.volume=v/100; SFX.configure({volume:v/100});
    const n=Date.now(); if(n-lastTick>110){ lastTick=n; SFX.play('tick'); }
    clearTimeout(vt); vt=setTimeout(()=>saveSet({sound:{volume:v/100}}),300);
  });
  $$('[data-test]').forEach(b=>b.addEventListener('click',()=>SFX.play(b.dataset.test)));
  $('#diagBtn').onclick=runDiag;
  $('#notifyTest').addEventListener('click',async()=>{ let ok=false; try{ ok=await gv.notifyTest(); }catch(e){} toast(t(ok?'app_test_ok':'app_test_fail'),ok?'ok':'bad'); });
  gv.onNavigate(v=>{ if(v==='epic'){ state.tab='free'; showView('games'); } else if(v==='sdeals'){ state.tab='sdeals'; showView('games'); } else if(v==='games'||v==='voice'||v==='home'||v==='settings') showView(v); });
}

/* ================= boot ================= */
async function boot(){
  const t0=Date.now();
  try{ SET=Object.assign(SET,await gv.settings.get()); }catch(e){}
  lang=I18N[SET.lang]?SET.lang:'ar'; theme=(SET.theme==='light'||SET.theme==='xmas')?SET.theme:'dark';
  SFX.configure(SET.sound); SFX.bind(document);
  const set=(p,x)=>{ $('#bar').style.width=p+'%'; $('#stat').textContent=t(x); };
  window.addEventListener('focus',syncOverlay); setTimeout(syncOverlay,600);
  paintIcons(); applyTheme(); applyLang(); buildGenres(); bind(); try{ AXA.init({get:()=>SET,save:saveSet}); }catch(e){ console.warn(e); } try{ VOICE.init(); }catch(e){ console.warn(e); } try{ AXUI.init(); }catch(e){ console.warn(e); } syncSettingsUI();
  try{ const i=await gv.info(); $('#aboutVer').textContent='AxForge v'+i.version+' · Electron '+i.electron+' · Chromium '+i.chrome; $('#railVer').textContent='v'+i.version; syncSetNav(); }catch(e){}
  initUpdater();
  set(10,'sp_init'); await sleep(350);
  set(32,'sp_steam');
  let sOk=true,eOk=true;
  const pSteam=apiJson('https://store.steampowered.com/api/storesearch/?term=portal&l=english&cc=us').then(()=>true,()=>false);
  set(60,'sp_epic');
  const pEpic=loadEpicFree(false).then(()=>true,()=>false);
  [sOk,eOk]=await Promise.all([pSteam,pEpic]);
  setDot('dSteam',sOk); setDot('dEpic',eOk);
  set(82,'sp_prep');
  $('#app').classList.remove('hidden');
  showView('home'); syncFilterUI(); renderFree(); renderEpicHub(); renderSteamHub(); renderHome();
  loadEpicDeals(false).then(()=>renderEpicHub(),()=>{});
  await Promise.race([doSearch(true),sleep(9000)]);
  set(100,'sp_ready');
  const wait=2100-(Date.now()-t0); if(wait>0) await sleep(wait);
  $('#splash').classList.add('out'); setTimeout(()=>$('#splash').remove(),700);
  state.booted=true; renderHome(); SFX.play('startup');
  if(!sOk) toast(t('t_fail',{s:'Steam',d:'—'}),'bad');
  if(!eOk) toast(t('t_fail',{s:'Epic Games',d:'—'}),'bad');
}
boot();
