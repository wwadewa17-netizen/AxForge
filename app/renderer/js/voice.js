/* AxForge — Voice rooms for every game.
   Lobby (all games)  ->  one game's rooms  ->  inside a room.
   WebSocket (server/ folder) = room lists + signaling.   WebRTC = the audio itself, peer-to-peer (mesh), Opus tuned for voice.
   Connection, best first: a server typed in Voice settings -> the shared server ("voiceServer" in app/package.json on GitHub, optional)
           -> SERVERLESS mode (js/p2p.js: free public brokers, works for everyone with nothing to deploy) -> the built-in local server (same network only).
   Uses the globals of app.js ($, $$, esc, ic, t, toast, SFX, SET, saveSet, lang, state, showView, apiJson). */
const VOICE=(()=>{
  const LOCAL_URL='ws://localhost:8787', P2P_URL='p2p://axforge';
  let P2P_CFG={brokers:null,ice:null};                 // optional overrides read from GitHub (voiceBrokers / voiceIce in app/package.json)

  /* Add a game: id (letters/digits), English name, Arabic name, two colours, emoji,
     steam = Steam app id(s) (artwork from Steam's CDN), epic = Epic store search word (artwork from Epic when it is not on Steam). */
  /* loc:1 = a bundled cover exists in img/games/.  img:1 = that bundled cover is a real picture (<id>.jpg + <id>-wide.jpg) and is used first.
     A game with no picture at all (no Steam/Epic art and no bundled cover) is never shown. */
  /* Lobby groups (v2.0):  src:'s' = Top 25 on Steam in 2026,  src:'e' = Top 25 on Epic Games in 2026,  src:'m' = extra popular games with their own pictures.
     r = rank inside its group.  Steam: ranked by the highest concurrent-player figure found in Dec 2026 (SteamDB / SteamCharts: 2026 peak, or 30-day peak when no 2026 peak was published).
     Epic publishes no player counts, so Epic is ranked by the order of the Epic Games Store "Most Played" list (a game that is on both stores is listed once, under Steam).
     k = that Steam peak.  A game whose picture can't be loaded is removed from the list automatically. */
  const ALL_GAMES=[
    {id:'talk',        n:'Talk',                ar:'التكلم',              c:['#ec4899','#7c3aed'],e:'🎙️',loc:1,feat:1},
    {id:'chatting',    n:'Just Chatting',       ar:'دردشة',               c:['#14b8a6','#6366f1'],e:'💬',loc:1,feat:1},
    {id:'other',       n:'Other Pro Games',     ar:'ألعاب أخرى احترافية', c:['#f59e0b','#7c2d12'],e:'🏆',loc:1,feat:1,pro:1},
    /* ===== Top 25 Steam 2026 ===== */
    {id:'cs2',         n:'Counter-Strike 2',    ar:'كاونتر سترايك 2',     c:['#f59e0b','#1f2937'],e:'💣',steam:[730],loc:1,src:'s',r:1,k:'1.6M'},
    {id:'dota2',       n:'Dota 2',              ar:'دوتا 2',              c:['#b91c1c','#111827'],e:'🗡️',steam:[570],src:'s',r:2,k:'1.1M'},
    {id:'pubg',        n:'PUBG',                ar:'ببجي',                c:['#f59e0b','#92400e'],e:'🪖',steam:[578080],loc:1,src:'s',r:3,k:'840K'},
    {id:'pbz',         n:'Phantom Blade Zero',  ar:'فانتوم بليد زيرو',    c:['#b91c1c','#0c0a09'],e:'⚔️',steam:[4115450],src:'s',r:4,k:'724K'},
    {id:'robrun',      n:'ROB RUN',             ar:'روب رن',              c:['#f97316','#1c1917'],e:'🦹',steam:[4262460],src:'s',r:5,k:'548K'},
    {id:'arcraiders',  n:'ARC Raiders',         ar:'آرك ريدرز',           c:['#f97316','#1c1917'],e:'🤖',steam:[1808500],src:'s',r:6,k:'466K'},
    {id:'aion2',       n:'AION 2',              ar:'آيون 2',              c:['#6366f1','#0f172a'],e:'🪽',steam:[3393110],src:'s',r:7,k:'398K'},
    {id:'deadlock',    n:'Deadlock',            ar:'ديدلوك',              c:['#6d28d9','#0f172a'],e:'🔒',steam:[1422450],src:'s',r:8,k:'303K'},
    {id:'apex',        n:'Apex Legends',        ar:'أبكس ليجندز',         c:['#ef4444','#7f1d1d'],e:'🦅',steam:[1172470],loc:1,src:'s',r:9,k:'253K'},
    {id:'rust',        n:'Rust',                ar:'راست',                c:['#b45309','#292524'],e:'🏚️',steam:[252490],src:'s',r:10,k:'208K'},
    {id:'cod',         n:'Call of Duty',        ar:'كول أوف ديوتي',       c:['#16a34a','#0f172a'],e:'🎖️',steam:[1962663,2933620],loc:1,src:'s',r:11,k:'177K'},
    {id:'warframe',    n:'Warframe',            ar:'وورفريم',             c:['#0891b2','#1e1b4b'],e:'🥷',steam:[230410],src:'s',r:12,k:'164K'},
    {id:'poe',         n:'Path of Exile',       ar:'باث أوف إكسايل',      c:['#a16207','#1c1917'],e:'🔮',steam:[238960],src:'s',r:13,k:'151K'},
    {id:'gta',         n:'GTA V',               ar:'جي تي أي 5',          c:['#84cc16','#047857'],e:'🚓',steam:[271590],loc:1,src:'s',r:14,k:'147K'},
    {id:'tf2',         n:'Team Fortress 2',     ar:'تيم فورترس 2',        c:['#ea580c','#1e3a8a'],e:'🔫',steam:[440],src:'s',r:15,k:'137K'},
    {id:'deltaforce',  n:'Delta Force',         ar:'دلتا فورس',           c:['#65a30d','#1c1917'],e:'🎖️',steam:[2507950],src:'s',r:16,k:'119K'},
    {id:'rdr2',        n:'Red Dead Redemption 2',ar:'ريد ديد ريدمبشن 2',  c:['#b91c1c','#292524'],e:'🤠',steam:[1174180],src:'s',r:17,k:'105K'},
    {id:'warthunder',  n:'War Thunder',         ar:'وور ثاندر',           c:['#65a30d','#1f2937'],e:'✈️',steam:[236390],src:'s',r:18,k:'100K'},
    {id:'r6',          n:'Rainbow Six Siege',   ar:'رينبو سيكس سيج',      c:['#3b82f6','#0f172a'],e:'🛡️',steam:[359550],loc:1,src:'s',r:19,k:'97K'},
    {id:'marvelrivals',n:'Marvel Rivals',       ar:'مارفل رايفلز',        c:['#dc2626','#1e40af'],e:'🦸',steam:[2767030],src:'s',r:20,k:'93K'},
    {id:'marathon',    n:'Marathon',            ar:'ماراثون',             c:['#84cc16','#1c1917'],e:'🏃',steam:[3065800],src:'s',r:21,k:'77K'},
    {id:'dbd',         n:'Dead by Daylight',    ar:'ديد باي ديلايت',      c:['#991b1b','#0c0a09'],e:'🔪',steam:[381210],src:'s',r:22,k:'74K'},
    {id:'valheim',     n:'Valheim',             ar:'فالهايم',             c:['#0e7490','#1c1917'],e:'🛡️',steam:[892970],src:'s',r:23,k:'70K'},
    {id:'overwatch',   n:'Overwatch 2',         ar:'أوفرواتش 2',          c:['#f97316','#1d4ed8'],e:'🦸',steam:[2357570],loc:1,src:'s',r:24,k:'68K'},
    {id:'helldivers2', n:'Helldivers 2',        ar:'هيل ديفرز 2',         c:['#eab308','#1c1917'],e:'🪂',steam:[553850],src:'s',r:25,k:'65K'},
    /* ===== Top 25 Epic Games 2026 ===== */
    {id:'fortnite',    n:'Fortnite',            ar:'فورتنايت',            c:['#7c3aed','#22d3ee'],e:'🪂',epic:'Fortnite',loc:1,src:'e',r:1},
    {id:'rocketleague',n:'Rocket League',       ar:'روكت ليق',            c:['#0a5bff','#ff8a1f'],e:'🚀',steam:[252950],epic:'Rocket League',loc:1,src:'e',r:2},
    {id:'genshin',     n:'Genshin Impact',      ar:'جينشن إمباكت',        c:['#38bdf8','#7c3aed'],e:'🌬️',epic:'Genshin Impact',src:'e',r:3},
    {id:'valorant',    n:'Valorant',            ar:'فالورانت',            c:['#ff4655','#7a1c2a'],e:'🎯',loc:1,img:1,src:'e',r:4},
    {id:'zzz',         n:'Zenless Zone Zero',   ar:'زينلس زون زيرو',      c:['#facc15','#1c1917'],e:'📺',epic:'Zenless Zone Zero',src:'e',r:5},
    {id:'petitplanet', n:'Petit Planet',        ar:'بيتيت بلانيت',        c:['#34d399','#0ea5e9'],e:'🪐',epic:'Petit Planet',src:'e',r:6},
    {id:'hogwarts',    n:'Hogwarts Legacy',     ar:'هوغورتس ليغسي',       c:['#a16207','#1e1b4b'],e:'🪄',steam:[990080],src:'e',r:7},
    {id:'hsr',         n:'Honkai: Star Rail',   ar:'هونكاي ستار ريل',     c:['#6366f1','#0f172a'],e:'🚂',epic:'Honkai: Star Rail',src:'e',r:8},
    {id:'civ6',        n:'Civilization VI',     ar:'سيفيليزيشن 6',        c:['#0ea5e9','#78350f'],e:'🏛️',steam:[289070],src:'e',r:9},
    {id:'sims4',       n:'The Sims 4',          ar:'ذا سيمز 4',           c:['#22c55e','#0e7490'],e:'💎',steam:[1222670],epic:'The Sims',src:'e',r:10},
    {id:'fallguys',    n:'Fall Guys',           ar:'فول جايز',            c:['#ec4899','#f59e0b'],e:'🫘',steam:[1097150],epic:'Fall Guys',src:'e',r:11},
    {id:'cyberpunk',   n:'Cyberpunk 2077',      ar:'سايبربانك 2077',      c:['#facc15','#0f172a'],e:'🌆',steam:[1091500],src:'e',r:12},
    {id:'fc',          n:'EA SPORTS FC',        ar:'إي إيه سبورتس إف سي', c:['#10b981','#065f46'],e:'⚽',steam:[3405690,2669320,2195250],loc:1,src:'e',r:13},
    {id:'bloons',      n:'Bloons TD 6',         ar:'بلونز تي دي 6',       c:['#f97316','#1d4ed8'],e:'🎈',steam:[960090],src:'e',r:14},
    {id:'wuwa',        n:'Wuthering Waves',     ar:'ووذرينج ويفز',        c:['#22d3ee','#1e1b4b'],e:'🌊',epic:'Wuthering Waves',src:'e',r:15},
    {id:'nikki',       n:'Infinity Nikki',      ar:'إنفينيتي نيكي',       c:['#f472b6','#7c3aed'],e:'👗',epic:'Infinity Nikki',src:'e',r:16},
    {id:'mtga',        n:'Magic: The Gathering Arena',ar:'ماجيك ذا جاذرينج أرينا',c:['#f59e0b','#7f1d1d'],e:'🃏',epic:'Magic: The Gathering Arena',src:'e',r:17},
    {id:'wwm',         n:'Where Winds Meet',    ar:'وير وندز ميت',        c:['#d97706','#14532d'],e:'🏯',epic:'Where Winds Meet',src:'e',r:18},
    {id:'destiny2',    n:'Destiny 2',           ar:'ديستني 2',            c:['#6366f1','#0f172a'],e:'🌌',steam:[1085660],src:'e',r:19},
    {id:'endfield',    n:'Arknights: Endfield', ar:'أركنايتس إندفيلد',    c:['#facc15','#1f2937'],e:'🏭',epic:'Arknights: Endfield',src:'e',r:20},
    {id:'amongus',     n:'Among Us',            ar:'أمونج أس',            c:['#f43f5e','#4c1d95'],e:'🛸',steam:[945360],loc:1,src:'e',r:21},
    {id:'subnautica2', n:'Subnautica 2',        ar:'سبنوتيكا 2',          c:['#0ea5e9','#0f172a'],e:'🐙',epic:'Subnautica 2',src:'e',r:22},
    {id:'squad',       n:'Squad',               ar:'سكواد',               c:['#65a30d','#1c1917'],e:'🎖️',steam:[393380],src:'e',r:23},
    {id:'crimsondesert',n:'Crimson Desert',     ar:'كريمسون ديزرت',       c:['#b91c1c','#1c1917'],e:'🏜️',steam:[3321460],src:'e',r:24},
    {id:'rerequiem',   n:'Resident Evil Requiem',ar:'ريزدنت إيفل ريكويم', c:['#991b1b','#0c0a09'],e:'🧟',epic:'Resident Evil Requiem',src:'e',r:25},
    /* ===== Other popular games (own pictures) ===== */
    {id:'minecraft',   n:'Minecraft',           ar:'ماين كرافت',          c:['#22c55e','#78350f'],e:'⛏️',loc:1,img:1,src:'m'},
    {id:'roblox',      n:'Roblox',              ar:'روبلوكس',             c:['#2f5bff','#1e3a8a'],e:'🧱',loc:1,img:1,src:'m'}
  ];
  const GAMES=ALL_GAMES.filter(g=>g.loc||g.steam||g.epic);   // never list a game that has no picture
  const DEAD=new Set();                                       // games whose picture could not be loaded this session: hidden
  const gOf=id=>ALL_GAMES.find(g=>g.id===id)||ALL_GAMES[2];   // unknown id -> 'Other Pro Games'
  const gName=g=>lang==='ar'?g.ar:g.n;
  const gStyle=g=>'--c1:'+g.c[0]+';--c2:'+g.c[1];

  /* ---------- game artwork: Steam CDN first, then Steam store API, then Epic store, then the coloured cover ---------- */
  const STEAM_CDN=['https://cdn.akamai.steamstatic.com/steam/apps/','https://cdn.cloudflare.steamstatic.com/steam/apps/'];
  const ART_FILES={card:['library_600x900_2x.jpg','library_600x900.jpg','capsule_616x353.jpg','header.jpg'],hero:['library_hero.jpg','page_bg_generated_v6b.jpg','header.jpg']};
  let artOk={}, artDyn={};                              // artOk: 'id|kind' -> url that worked.  artDyn: id -> Promise({card:[],hero:[]})
  try{ artOk=JSON.parse(localStorage.getItem('axf_art2')||'{}')||{}; }catch(e){}
  const artSave=()=>{ try{ localStorage.setItem('axf_art2',JSON.stringify(artOk)); }catch(e){} };
  function artStatic(g,kind){
    const out=[]; const ids=g.steam||[];
    ids.forEach((id,k)=>{
      const files=k===0?ART_FILES[kind]:ART_FILES[kind].slice(0,1);
      files.forEach((f,j)=>{ STEAM_CDN.forEach((h,hi)=>{ if(j<2||hi===0) out.push(h+id+'/'+f); }); });
    });
    return out;
  }
  async function artDynamic(g){
    const out={card:[],hero:[]}; const add=(k,u)=>{ if(u&&/^https:\/\//.test(u)&&!out[k].includes(u)) out[k].push(u); };
    for(const id of (g.steam||[])){
      try{
        const j=await apiJson('https://store.steampowered.com/api/appdetails?appids='+id+'&cc=us&l=english'); const d=j&&j[id]&&j[id].data;
        if(d){ add('card',d.capsule_imagev5); add('card',d.header_image); add('card',d.capsule_image); add('hero',d.background_raw); add('hero',d.header_image); }
      }catch(e){}
      if(out.card.length) break;
    }
    if(g.epic){
      try{
        const r=await gv.epic.search({allowCountries:'US',category:'games/edition/base|bundles/games|editors',count:6,country:'US',keywords:g.epic,locale:'en-US',sortBy:'relevancy,viewableDate',sortDir:'DESC,DESC',start:0,withPrice:false});
        const els=(r&&r.mode==='gql'&&r.data&&r.data.data&&r.data.data.Catalog&&r.data.data.Catalog.searchStore.elements)||[];
        const want=g.epic.toLowerCase();
        const el=els.find(x=>String(x.title).toLowerCase()===want)||els.find(x=>String(x.title).toLowerCase().includes(want));
        if(el){
          const TALL=['OfferImageTall','DieselStoreFrontTall','Thumbnail'], WIDE=['OfferImageWide','DieselStoreFrontWide','featuredMedia'];
          TALL.forEach(tp=>{ const f=(el.keyImages||[]).find(x=>x.type===tp); if(f) add('card',f.url); });
          WIDE.forEach(tp=>{ const f=(el.keyImages||[]).find(x=>x.type===tp); if(f) add('hero',f.url); });
          if(!out.hero.length) out.card.forEach(u=>add('hero',u)); if(!out.card.length) out.hero.forEach(u=>add('card',u));
        }
      }catch(e){}
    }
    return out;
  }
  const artDynOf=g=>artDyn[g.id]||(artDyn[g.id]=artDynamic(g));
  /* bundled covers (img/games/<id>.svg + <id>-wide.svg): every game always has a picture, even offline or when Steam/Epic art is missing */
  const localArt=(g,kind,ext)=>'img/games/'+g.id+(kind==='hero'?'-wide':'')+'.'+(ext||(g.img?'jpg':'svg'));
  function dropGame(img){                              // no picture anywhere -> the game is removed from the list
    const card=img.closest&&img.closest('.vg'); img.remove();
    if(card){ DEAD.add(img.dataset.g); card.remove(); }
  }
  function artLocal(img){                              // last resort: the bundled cover (once), then give up
    if(!gOf(img.dataset.g).loc){ dropGame(img); return; }
    const gg=gOf(img.dataset.g);
    if(gg.img&&!img._svg){ img._svg=true; img.src=localArt(gg,img.dataset.k,'svg'); return; }   // the real picture failed: coloured cover
    if(img._loc){ img.remove(); return; }
    img._loc=true; img.src=localArt(gg,img.dataset.k);
  }
  function artImg(g,kind,cls){
    const first=g.img?localArt(g,kind):(artOk[g.id+'|'+kind]||artStatic(g,kind)[0]||(g.epic?null:localArt(g,kind)));
    if(!first&&!g.epic) return '';
    return '<img class="gart '+(cls||'')+'" data-g="'+g.id+'" data-k="'+kind+'" alt="" decoding="async"'+(first?' src="'+esc(first)+'"':'')+'>';
  }
  function artNext(img){
    const g=gOf(img.dataset.g), kind=img.dataset.k;
    if(!img._l){ img._l=artStatic(g,kind); img._i=img._l.indexOf(img.getAttribute('src')); }
    if(artOk[g.id+'|'+kind]===img.getAttribute('src')){ delete artOk[g.id+'|'+kind]; artSave(); }                        // a remembered url died: forget it
    if(img._i+1<img._l.length){ img._i++; img.src=img._l[img._i]; return; }
    if(img._d){ artLocal(img); return; }
    img._d=true;
    artDynOf(g).then(o=>{
      if(!img.isConnected) return;
      (o[kind]||[]).forEach(u=>{ if(!img._l.includes(u)) img._l.push(u); });
      if(img._i+1<img._l.length){ img._i++; img.src=img._l[img._i]; } else artLocal(img);
    });
  }
  const artKick=el=>el.querySelectorAll('img.gart:not([src])').forEach(artNext);   // images with no static source (Epic-only games) go straight to the lookup
  function artLoaded(img){
    img.classList.add('ok'); if(img.parentElement) img.parentElement.classList.add('has-img');
    const k=img.dataset.g+'|'+img.dataset.k, u=img.currentSrc||img.src;
    if(img._loc||/\/img\/games\//.test(u)) return;                  // the bundled cover needs no remembering
    if(artOk[k]!==u){ artOk[k]=u; artSave(); }
  }


  /* ---------- state ---------- */
  let gen=0, ws=null, rt=null, backoff=1000, conn='off', myId=null, started=false, connecting=false, connT0=0, wakeT=null, upgradeT=null, pingT=null;
  let srv={url:'',kind:''}, lanInfo={ips:[],port:8787}, srvPing=null, resume=null;
  let ICE=[{urls:'stun:stun.l.google.com:19302'}], MAXR=10;
  let stats={g:{},players:0,online:0};
  let rooms=[], room=null, busy=null;
  const peers=new Map();                              // id -> peer
  const local={stream:null,chain:null,muted:false,deafened:false,wasMuted:false,noMic:false,warned:false};
  const ui={mode:'lobby',game:null,filter:'',t0:0,drag:false,dirty:false};
  let actx=null, speakT=null, clockT=null, statT=null, modalCleanup=null;
  const levels=new Map();                             // 'me' | peerId -> analyser info

  const cfg=()=>Object.assign({server:'',name:''},SET.voice||{});
  const sendTrack=()=>{ const tr=local.chain&&local.chain.track; return tr||(local.stream&&local.stream.getAudioTracks()[0])||null; };   // processed mic (gate / filters / volume) when available
  function setCfg(patch){ SET.voice=Object.assign(cfg(),patch); saveSet({voice:patch}); }
  function myName(){
    let n=(cfg().name||'').trim();
    if(!n){ n='Player'+Math.floor(1000+Math.random()*9000); setCfg({name:n}); }
    return n;
  }
  function normUrl(u){
    u=String(u||'').trim(); if(!u) return '';
    if(!/^wss?:\/\//i.test(u)) u=(/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(u)?'ws://':'wss://')+u;
    return u;
  }
  const isLocalUrl=u=>/^wss?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(u||'');
  const initials=n=>Array.from(String(n||'?').trim()).slice(0,2).join('').toUpperCase()||'?';
  const hueOf=s=>{ let h=0; for(const ch of String(s)) h=(h*31+ch.codePointAt(0))%360; return h; };
  const fmtTime=ms=>{ const s=Math.max(0,Math.floor(ms/1000)); const m=Math.floor(s/60), h=Math.floor(m/60); const mm=String(m%60).padStart(2,'0'), ss=String(s%60).padStart(2,'0'); return h?h+':'+mm+':'+ss:mm+':'+ss; };
  const wsOpen=()=>ws&&ws.readyState===1;
  function send(o){ if(wsOpen()){ try{ ws.send(JSON.stringify(o)); return true; }catch(e){} } return false; }
  const cleanCode=s=>String(s||'').replace(/[^A-Za-z0-9]/g,'').toUpperCase().slice(0,12);
  const genCode=()=>{ const a='ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let c=''; const b=crypto.getRandomValues(new Uint8Array(6)); for(const x of b) c+=a[x%a.length]; return c; };

  /* ================= connection ================= */
  function setConn(c){ conn=c; renderStatus(); renderNotice(); }

  /* candidates, best first: the address typed in Voice settings -> the shared server (GitHub) -> the built-in local server */
  async function candidates(){
    const c=cfg(), list=[], custom=normUrl(c.server);
    let remote='';
    try{ const r=await gv.voice.config(); lanInfo={ips:r.ips||[],port:r.port||8787}; remote=normUrl(r.remote); P2P_CFG={brokers:Array.isArray(r.brokers)?r.brokers:null,ice:Array.isArray(r.ice)?r.ice:null}; }catch(e){}
    if(custom&&!isLocalUrl(custom)) list.push({url:custom,kind:'custom'});
    else if(remote) list.push({url:remote,kind:'shared'});
    if(window.AXP2P) list.push({url:P2P_URL,kind:'p2p'});
    list.push({url:LOCAL_URL,kind:'local'});
    return list;
  }
  /* opens one candidate; resolves {w,m} once the server's "welcome" arrives, or null on failure/timeout */
  function tryOpen(cand,ms){
    return new Promise(res=>{
      let done=false,w=null; const tm=setTimeout(()=>fin(null),ms);
      const fin=r=>{ if(done) return; done=true; clearTimeout(tm); if(!r&&w){ try{ w.onopen=w.onclose=w.onerror=w.onmessage=null; w.close(); }catch(e){} } res(r); };
      try{ w=cand.kind==='p2p'?new AXP2P.Socket({brokers:P2P_CFG.brokers,ice:P2P_CFG.ice}):new WebSocket(cand.url); }catch(e){ fin(null); return; }
      w.onerror=()=>fin(null); w.onclose=()=>fin(null);
      w.onmessage=ev=>{ let m; try{ m=JSON.parse(ev.data); }catch(e){ return; } if(m&&m.t==='welcome') fin({w,m}); };
    });
  }
  async function connect(){
    clearTimeout(rt);
    if(connecting||(ws&&ws.readyState<2)) return;
    const my=++gen; connecting=true; connT0=Date.now(); setConn('conn');
    clearTimeout(wakeT); wakeT=setTimeout(renderStatus,6500);
    let got=null;
    try{
      const list=await candidates();
      for(const cand of list){
        if(!started) break;
        if(cand.kind==='local'){ try{ await gv.voice.host(); }catch(e){} }
        const r=await tryOpen(cand,cand.kind==='local'?4000:(cand.kind==='p2p'?16000:14000));
        if(r){ got={cand,r}; break; }
      }
    }catch(e){}
    if(my!==gen){ if(got){ try{ got.r.w.close(); }catch(e){} } return; }     // a newer connect() took over
    connecting=false; clearTimeout(wakeT);
    if(!got){ setConn('off'); schedule(); return; }
    const mine=ws=got.r.w; srv=got.cand;
    mine.onmessage=ev=>{ if(mine!==ws) return; let m; try{ m=JSON.parse(ev.data); }catch(e){ return; } onMsg(m); };
    mine.onclose=()=>{
      if(mine!==ws) return;
      ws=null; myId=null; busy=null; srvPing=null; clearInterval(pingT);
      if(room){
        resume={room:room.id,code:room.code||'',ts:Date.now()};
        teardownCall(); ui.mode=ui.game?'game':'lobby'; toast(t('v_conn_lost'),'bad');
      }
      setConn('off'); renderMain(); schedule();
    };
    mine.onerror=()=>{};
    clearInterval(pingT); pingT=setInterval(()=>send({t:'ping',ts:Date.now()}),5000);
    onMsg(got.r.m);
    /* not on the best option yet (only the serverless / local mode): keep looking for a shared or custom server (e.g. one added later on GitHub) */
    clearInterval(upgradeT);
    if(srv.kind==='local'||srv.kind==='p2p') upgradeT=setInterval(async()=>{
      if(room||connecting) return; const l=await candidates(); const k=l[0].kind;
      if(k!==srv.kind&&(k==='shared'||k==='custom'||(k==='p2p'&&srv.kind==='local'))) reconnectNow();
    },45000);
  }
  function schedule(){ clearTimeout(rt); if(!started) return; rt=setTimeout(connect,backoff); backoff=Math.min(Math.round(backoff*1.7),15000); }
  function reconnectNow(){ backoff=1000; clearInterval(upgradeT); if(ws){ const old=ws; ws=null; try{ old.close(); }catch(e){} } clearTimeout(rt); gen++; connecting=false; connect(); }

  function onMsg(m){
    switch(m.t){
      case 'welcome':
        myId=m.id; backoff=1000; if(Array.isArray(m.ice)&&m.ice.length) ICE=m.ice; if(m.maxRoom) MAXR=m.maxRoom;
        stats=m.stats||stats; setConn('on');
        send({t:'hello',name:myName()}); send({t:'ping',ts:Date.now()});
        if(ui.mode==='game'&&ui.game) send({t:'watch',game:ui.game});
        if(resume&&Date.now()-resume.ts<45000){ const r=resume; resume=null; requestJoin(r.code?{room:r.room,code:r.code}:{room:r.room}); }
        else resume=null;
        renderMain(); break;
      case 'pong': srvPing=Math.max(1,Date.now()-m.ts); renderStatus(); renderPing(); break;
      case 'stats': stats=m.stats||stats; renderStatus(); if(ui.mode==='lobby') renderLobby(); else if(ui.mode==='game') renderGameSub(); break;
      case 'rooms': if(m.game===ui.game){ rooms=m.rooms||[]; if(ui.mode==='game') renderRooms(); } break;
      case 'joined': busy=null; closeModal(); enterRoom(m); break;
      case 'kicked': if(room){ teardownCall(); ui.mode='game'; if(ui.game) send({t:'watch',game:ui.game}); renderMain(); toast(m.code==='room_full'?t('v_e_room_full'):t('v_kicked'),'bad'); } break;
      case 'peer-joined': if(room&&m.peer){ const p=makePeer(m.peer,!!m.init); toast(t('v_j',{n:p.name}),'',false); SFX.play('on'); renderCall(); } break;
      case 'peer-left': {
        const p=peers.get(m.id); if(!p) break;
        toast(t('v_l',{n:p.name}),'',false); SFX.play('off'); dropPeer(m.id);
        if(room&&m.owner) room.owner=m.owner;
        renderCall(); break; }
      case 'peer-state': { const p=peers.get(m.id); if(p){ p.state=m.state||{}; renderCall(); } break; }
      case 'peer-name': { const p=peers.get(m.id); if(p){ p.name=m.name; renderCall(); } break; }
      case 'signal': onSignal(m.from,m.data); break;
      case 'error': {
        busy=null;
        if(m.code==='need_code'&&m.room){ askCode(m.room); break; }
        if(m.code==='bad_code'&&m.room){ toast(t('v_e_bad_code'),'bad'); askCode(m.room); break; }
        const k='v_e_'+m.code; toast(I18N.ar[k]?t(k):t('v_e_busy'),'bad'); break; }
      default: break;
    }
  }

  /* ================= audio plumbing ================= */
  const getCtx=()=>{ if(!actx){ try{ actx=new (window.AudioContext||window.webkitAudioContext)(); }catch(e){ return null; } } if(actx.state==='suspended') actx.resume().catch(()=>{}); return actx; };
  function addLevel(key,stream){
    removeLevel(key);
    const c=getCtx(); if(!c||!stream) return;
    try{
      const src=c.createMediaStreamSource(stream), an=c.createAnalyser(); an.fftSize=512; src.connect(an);
      levels.set(key,{src,an,buf:new Uint8Array(an.fftSize),on:false,hold:0});
    }catch(e){}
  }
  function removeLevel(key){ const l=levels.get(key); if(l){ try{ l.src.disconnect(); }catch(e){} levels.delete(key); } }
  const rms=l=>{ l.an.getByteTimeDomainData(l.buf); let s=0; for(let i=0;i<l.buf.length;i++){ const v=(l.buf[i]-128)/128; s+=v*v; } return Math.sqrt(s/l.buf.length); };
  const spk=new Map();                                // key -> {on,hold}
  let lastSpk=null;                                   // who spoke last: shown big between the shared screen and the control bar
  function mark(key,on,now){
    let l=spk.get(key); if(!l){ l={on:false,hold:0}; spk.set(key,l); }
    if(on) l.hold=now+280;
    const sp=on||l.hold>now;
    if(sp!==l.on){
      l.on=sp; const el=document.querySelector('.vt[data-k="'+key+'"]'); if(el) el.classList.toggle('speaking',sp);
      if(sp&&lastSpk!==key){ lastSpk=key; renderSpot(); }
      else { const se=document.getElementById('vcSpot'); if(se&&se.dataset.k===key) se.classList.toggle('speaking',sp); }
    }
  }
  function renderSpot(){
    const host=document.getElementById('vcSpot'); if(!host||!room) return;
    const ms=members();
    const m=(lastSpk&&ms.find(x=>(x.me?'me':x.id)===lastSpk))||ms.find(x=>!x.me)||ms[0];
    if(!m){ host.innerHTML=''; return; }
    const key=m.me?'me':m.id, sp=spk.get(key), muted=!!(m.state.muted||m.state.noMic);
    host.dataset.k=key;
    host.className='vc-spot'+(muted?' muted':'')+(sp&&sp.on&&!muted?' speaking':'');
    host.innerHTML='<div class="vt-av" style="--h:'+hueOf(m.name)+'"><span>'+esc(initials(m.name))+'</span><i class="vt-ring"></i></div>'
      +'<div class="vt-name">'+esc(m.name)+(m.me?' <small>('+esc(t('v_you'))+')</small>':'')+'</div>';
  }
  function speakTick(){
    const now=Date.now();
    const me=levels.get('me');
    mark('me',!!(me&&!local.muted&&rms(me)>0.04),now);          // my own mic: analyser
    peers.forEach(p=>{                                           // others: level reported by WebRTC itself
      let lv=0;
      try{ const ss=p.receiver&&p.receiver.getSynchronizationSources(); if(ss&&ss[0]) lv=ss[0].audioLevel||0; }catch(e){}
      mark(p.id,lv>0.02&&!(p.state&&p.state.muted),now);
    });
  }
  function applySink(el){ const id=AXA.cfg().outId; if(el&&el.setSinkId&&id){ el.setSinkId(id).catch(()=>{}); } }
  const unlockAudio=()=>{ getCtx(); try{ AXA.getCtx(); }catch(e){} peers.forEach(p=>{ if(p.audio&&p.audio.paused&&p.audio.srcObject) p.audio.play().catch(()=>{}); }); };

  /* Opus tuned for speech: 48 kHz mono, in-band FEC (survives packet loss), continuous transmission, 64 kbps ceiling */
  const OPUS={minptime:10,useinbandfec:1,usedtx:0,stereo:0,'sprop-stereo':0,maxaveragebitrate:64000,maxplaybackrate:48000,cbr:0};
  function tuneSdp(sdp){
    const m=/a=rtpmap:(\d+) opus\/48000\/2/.exec(sdp); if(!m) return sdp;
    const pt=m[1], re=new RegExp('a=fmtp:'+pt+' ([^\\r\\n]*)');
    const merge=old=>{ const o={}; String(old||'').split(';').forEach(kv=>{ const i=kv.indexOf('='); const k=(i<0?kv:kv.slice(0,i)).trim(); if(k) o[k]=i<0?null:kv.slice(i+1); }); Object.assign(o,OPUS); return Object.keys(o).map(k=>o[k]==null?k:k+'='+o[k]).join(';'); };
    if(re.test(sdp)) return sdp.replace(re,(_,old)=>'a=fmtp:'+pt+' '+merge(old));
    return sdp.replace(m[0],m[0]+'\r\na=fmtp:'+pt+' '+merge(''));
  }
  function tuneSender(p){
    try{
      if(!p.sender||!p.sender.getParameters) return;
      const prm=p.sender.getParameters(); if(!prm.encodings||!prm.encodings.length) prm.encodings=[{}];
      prm.encodings[0].maxBitrate=64000; prm.encodings[0].priority='high'; prm.encodings[0].networkPriority='high';
      p.sender.setParameters(prm).catch(()=>{});
    }catch(e){}
  }

  /* ================= microphone ================= */
  async function ensureMic(force){
    const cur=local.stream&&local.stream.getAudioTracks()[0];
    if(cur&&cur.readyState==='live'&&!force) return true;
    const base=AXA.constraints();
    let s=null;
    try{ s=await navigator.mediaDevices.getUserMedia({audio:base}); }
    catch(e){ if(base.deviceId){ try{ const b=Object.assign({},base); delete b.deviceId; s=await navigator.mediaDevices.getUserMedia({audio:b}); }catch(e2){ s=null; } } }
    if(!s){ local.noMic=true; if(!local.warned){ local.warned=true; toast(t('v_mic_denied'),'bad'); } return false; }
    if(local.stream) local.stream.getTracks().forEach(x=>{ x.onended=null; x.stop(); });
    local.stream=s; local.noMic=false; local.warned=false;
    const raw=s.getAudioTracks()[0];
    local.chain=AXA.processMic(s);                    // filters + noise gate + my volume (audio.js); falls back to the raw mic if WebAudio is missing
    const tr=sendTrack(); tr.enabled=!local.muted;
    raw.onended=()=>{ if(local.stream!==s) return; local.noMic=true; if(room){ send({t:'state',state:{muted:local.muted,deafened:local.deafened,noMic:true}}); renderCall(); ensureMic(true).then(ok=>{ if(ok&&room){ send({t:'state',state:{muted:local.muted,deafened:local.deafened,noMic:false}}); renderCall(); } }); } };
    addLevel('me',local.chain?local.chain.stream:s);
    peers.forEach(p=>{ try{ p.sender&&p.sender.replaceTrack(tr); }catch(e){} });
    return true;
  }
  function releaseMic(){ if(local.stream){ local.stream.getTracks().forEach(x=>{ x.onended=null; x.stop(); }); local.stream=null; } try{ AXA.releaseCall(); }catch(e){} local.chain=null; removeLevel('me'); }
  function applyMute(){
    const tr=sendTrack(); if(tr) tr.enabled=!local.muted;
    AXA.setDeaf(local.deafened); peers.forEach(p=>{ if(p.audio) p.audio.muted=local.deafened; });
    send({t:'state',state:{muted:local.muted,deafened:local.deafened,noMic:local.noMic}});
    renderCall(); renderBar();
  }
  async function toggleMute(){
    if(local.noMic){ const ok=await ensureMic(true); if(!ok){ renderCall(); return; } }
    if(local.muted){ local.muted=false; local.deafened=false; } else local.muted=true;
    SFX.play(local.muted?'off':'on'); applyMute();
  }
  function toggleDeafen(){
    if(local.deafened){ local.deafened=false; local.muted=local.wasMuted; }
    else { local.wasMuted=local.muted; local.deafened=true; local.muted=true; }
    SFX.play(local.deafened?'off':'on'); applyMute(); SHARE.setDeaf(local.deafened);
  }

  /* ================= peers (WebRTC mesh, "perfect negotiation": both sides may renegotiate without clashing) ================= */
  function makePeer(info,initiator){
    const old=peers.get(info.id); if(old) closePeer(old);
    const p={id:info.id,name:info.name||'?',state:info.state||{},initiator,polite:!initiator,conn:'wait',vol:AXA.peerPct(info.name||'?')/100,pending:[],audio:null,sender:null,receiver:null,
             shareTrs:[],makingOffer:false,ignoreOffer:false,tries:0,dt:null,ping:null,loss:0,q:0,relay:false,lastLost:0,lastRcv:0};
    const pc=p.pc=new RTCPeerConnection({iceServers:ICE,bundlePolicy:'max-bundle',iceCandidatePoolSize:2});
    const track=sendTrack();
    if(initiator){                                    // the answering side gets its transceiver from the incoming offer (see onSignal)
      const tr=track?pc.addTransceiver(track,{direction:'sendrecv'}):pc.addTransceiver('audio',{direction:'sendrecv'});
      p.sender=tr.sender;
      if(SHARE.active()) addShare(p);                 // I am already sharing my screen: the newcomer gets it in the very first offer
    }
    pc.onnegotiationneeded=()=>makeOffer(p);
    pc.onicecandidate=e=>{ if(e.candidate) send({t:'signal',to:p.id,data:{c:e.candidate}}); };
    pc.ontrack=e=>{
      if(e.streams&&e.streams[0]){                    // a track that carries a stream = the other person's shared screen (the microphone travels without a stream)
        SHARE.remoteOn(p.id,p.name,e.streams[0]);
        return;
      }
      const stream=new MediaStream([e.track]);
      p.receiver=e.receiver;
      if(!p.audio&&!p.web){
        p.vol=AXA.peerPct(p.name)/100;
        if(AXA.attachPeer(p.id,stream,p.name)){ p.web=true; AXA.setDeaf(local.deafened); }     // WebAudio path: volume 0-200 %, master volume, limiter
        else {                                        // fallback: plain <audio>
          const a=document.createElement('audio'); a.autoplay=true; a.srcObject=stream; a.volume=Math.min(1,p.vol); a.muted=local.deafened;
          applySink(a); $('#vAudio').appendChild(a); p.audio=a;
          a.play().catch(()=>{});
        }
        if(ui.mode==='call') renderCall();
      }
    };
    pc.oniceconnectionstatechange=()=>{
      const s=pc.iceConnectionState;
      if(s==='disconnected'){ clearTimeout(p.dt); p.dt=setTimeout(()=>{ if(pc.iceConnectionState==='disconnected') restartPeer(p); },3500); }
      else if(s==='failed') restartPeer(p);
      else if(s==='connected'||s==='completed'){ clearTimeout(p.dt); p.tries=0; tuneSender(p); }
    };
    pc.onconnectionstatechange=()=>{
      const s=pc.connectionState;
      if(s==='connected') p.conn='ok'; else if(s==='closed'||(s==='failed'&&p.tries>=4)) p.conn='bad'; else p.conn='wait';
      if(ui.mode==='call') renderCall();
    };
    peers.set(p.id,p);
    return p;
  }
  async function makeOffer(p){
    const pc=p.pc;
    try{
      p.makingOffer=true;
      const o=await pc.createOffer();
      if(pc.signalingState!=='stable') return;
      await pc.setLocalDescription({type:'offer',sdp:tuneSdp(o.sdp)});
      send({t:'signal',to:p.id,data:{desc:pc.localDescription}});
    }catch(e){ if(p.conn!=='ok') p.conn='bad'; }
    finally{ p.makingOffer=false; }
  }
  /* ---- screen share over the same connections: every member of the room receives my screen (and its sound, if I chose to share it) ---- */
  function shareBitrate(){ const n=Math.max(1,peers.size), q=(typeof SHARE!=='undefined'&&SHARE.quality)?SHARE.quality():{br:8000000}; return Math.round(Math.max(q.br*.35,Math.min(q.br,q.br*2/n))); }      // 1080p60: up to 8 Mbps per viewer, shared out when many watch
  function addShare(p){
    const ms=SHARE.stream(); if(!ms||!p||p.shareTrs.length) return;
    try{
      ms.getTracks().forEach(tr=>{
        const x=p.pc.addTransceiver(tr,{direction:'sendonly',streams:[ms]});       // its own transceivers: the microphone one is never touched
        p.shareTrs.push(x);
      });
      tuneShare(p); setTimeout(()=>tuneShare(p),1200); setTimeout(()=>tuneShare(p),4000);
    }catch(e){}
  }
  function tuneShare(p){
    p.shareTrs.forEach(x=>{
      try{
        if(!x.sender||!x.sender.track||x.sender.track.kind!=='video') return;
        const prm=x.sender.getParameters(); if(!prm.encodings||!prm.encodings.length) prm.encodings=[{}];
        prm.encodings[0].maxBitrate=shareBitrate(); prm.encodings[0].maxFramerate=((typeof SHARE!=='undefined'&&SHARE.quality)?SHARE.quality().fps:60); prm.encodings[0].scaleResolutionDownBy=1; prm.encodings[0].priority='high'; prm.encodings[0].networkPriority='high';
        prm.degradationPreference='maintain-framerate';
        x.sender.setParameters(prm).catch(()=>{});
      }catch(e){}
    });
  }
  function removeShare(p){
    if(!p.shareTrs.length) return;
    p.shareTrs.splice(0).forEach(x=>{ try{ x.stop(); }catch(e){ try{ p.pc.removeTrack(x.sender); }catch(err){} } });
    send({t:'signal',to:p.id,data:{share:{on:false}}});
  }
  function shareAll(){ peers.forEach(p=>{ if(p.initiator||p.sender) addShare(p); }); renderCall(); }
  function unshareAll(){ peers.forEach(removeShare); renderCall(); }

  function restartPeer(p){
    if(!peers.has(p.id)) return;
    if(p.tries>=4){ p.conn='bad'; renderCall(); return; }
    p.tries++; p.conn='wait';
    try{ p.pc.restartIce(); }catch(e){ makeOffer(p); }
    renderCall();
  }
  async function onSignal(from,data){
    const p=peers.get(from); if(!p||!data) return;
    if(data.share){ if(data.share.on===false) SHARE.remoteOff(from); return; }     // the other side stopped sharing
    const pc=p.pc;
    try{
      if(data.desc){
        const d=data.desc;
        const collision=d.type==='offer'&&(p.makingOffer||pc.signalingState!=='stable');
        p.ignoreOffer=!p.polite&&collision;
        if(p.ignoreOffer) return;
        await pc.setRemoteDescription(d);               // the polite side rolls back its own offer implicitly
        for(const c of p.pending.splice(0)) await pc.addIceCandidate(c).catch(()=>{});
        if(d.type==='offer'){
          if(!p.sender){                                // answerer: use the transceiver created by the offer, make it send our mic too
            const tr=pc.getTransceivers().find(x=>x.receiver&&x.receiver.track&&x.receiver.track.kind==='audio');
            if(tr){ tr.direction='sendrecv'; p.sender=tr.sender; const track=sendTrack(); if(track) await tr.sender.replaceTrack(track).catch(()=>{}); }
          }
          const ans=await pc.createAnswer();
          await pc.setLocalDescription({type:'answer',sdp:tuneSdp(ans.sdp)});
          send({t:'signal',to:from,data:{desc:pc.localDescription}});
          if(SHARE.active()&&!p.shareTrs.length) addShare(p);     // I was already sharing when this person arrived: add the screen now that the first answer is out
        }
      } else if(data.c){
        if(pc.remoteDescription) await pc.addIceCandidate(data.c).catch(()=>{}); else p.pending.push(data.c);
      }
    }catch(e){ if(p.conn!=='ok'){ p.conn='bad'; renderCall(); } }
  }
  function closePeer(p){
    clearTimeout(p.dt);
    try{ p.pc.onconnectionstatechange=p.pc.oniceconnectionstatechange=p.pc.onnegotiationneeded=null; p.pc.close(); }catch(e){}
    if(p.audio){ try{ p.audio.pause(); p.audio.srcObject=null; p.audio.remove(); }catch(e){} p.audio=null; }
    if(p.web){ AXA.detachPeer(p.id); p.web=false; }
    spk.delete(p.id); SHARE.remoteOff(p.id);
  }
  function dropPeer(id){ const p=peers.get(id); if(p){ closePeer(p); peers.delete(id); } }

  /* link quality: round-trip time + packet loss read from WebRTC stats every 2 s, shown as 3 bars on each person */
  async function pollStats(){
    for(const p of [...peers.values()]){
      if(p.pc.connectionState!=='connected') continue;
      try{
        const st=await p.pc.getStats(); let rtt=null,lost=0,rcv=0,relay=false;
        st.forEach(r=>{
          if(r.type==='candidate-pair'&&r.nominated&&r.state==='succeeded'){
            if(r.currentRoundTripTime!=null) rtt=r.currentRoundTripTime*1000;
            const lc=st.get(r.localCandidateId); if(lc&&lc.candidateType==='relay') relay=true;
          }
          if(r.type==='inbound-rtp'&&(r.kind==='audio'||r.mediaType==='audio')){ lost=r.packetsLost||0; rcv=r.packetsReceived||0; }
        });
        const dl=Math.max(0,lost-p.lastLost), dr=Math.max(0,rcv-p.lastRcv); p.lastLost=lost; p.lastRcv=rcv;
        const loss=dl+dr>0?dl/(dl+dr)*100:0;
        p.ping=rtt; p.loss=loss; p.relay=relay;
        p.q=rtt==null?0:(rtt<150&&loss<3?3:(rtt<300&&loss<10?2:1));
        paintQ(p);
      }catch(e){}
    }
  }
  function paintQ(p){
    const el=document.querySelector('.vt[data-k="'+p.id+'"] .vt-q'); if(!el) return;
    el.className='vt-q q'+p.q; el.title=qTitle(p);
    const rl=document.querySelector('.vt[data-k="'+p.id+'"] .vt-rl'); if(rl) rl.classList.toggle('hidden',!p.relay);
  }
  const qTitle=p=>p.ping==null?'':t(p.q>=3?'v_q3':(p.q===2?'v_q2':'v_q1'))+' · '+Math.round(p.ping)+'ms'+(p.loss>=1?' · '+p.loss.toFixed(0)+'%':'');

  /* ================= entering / leaving a room ================= */
  async function requestJoin(payload){
    if(busy) return;
    if(!wsOpen()){ toast(t('v_notice_off'),'bad'); return; }
    busy=true; setTimeout(()=>{ if(busy===true) busy=null; },8000);
    getCtx();
    await ensureMic(false);                           // ask for the mic first so peers are created with it
    if(!send(Object.assign({t:'join'},payload))) busy=null;
  }
  function enterRoom(m){
    teardownCall(true);                               // keep the mic we just opened for this room
    room=m.room; myId=m.you; ui.t0=Date.now(); ui.mode='call'; ui.game=room.game;
    local.muted=false; local.deafened=false; local.wasMuted=false;
    (m.peers||[]).forEach(p=>makePeer(p,true));
    send({t:'state',state:{muted:false,deafened:false,noMic:local.noMic}});
    clearInterval(clockT); clockT=setInterval(tickClock,1000);
    clearInterval(speakT); speakT=setInterval(speakTick,100);
    clearInterval(statT); statT=setInterval(pollStats,2000);
    SFX.play('on'); renderMain(); renderBar(); setBadge();
  }
  function teardownCall(keepMic){
    [...peers.keys()].forEach(dropPeer); peers.clear();
    clearInterval(clockT); clearInterval(speakT); clearInterval(statT); clockT=speakT=statT=null; spk.clear(); lastSpk=null;
    room=null; SHARE.stop(true); SHARE.reset(); local.muted=local.deafened=false;
    if(!keepMic){ releaseMic(); local.noMic=false; }
    renderBar(); setBadge();
  }
  function leave(){
    resume=null; send({t:'leave'}); teardownCall();
    ui.mode=ui.game?'game':'lobby';
    if(ui.game) send({t:'watch',game:ui.game});
    SFX.play('off'); renderMain();
  }
  function tickClock(){
    const el=$('#vcClock'); if(el) el.textContent=fmtTime(Date.now()-ui.t0);
    const b=$('#vbSub'); if(b) b.textContent=t('v_g_players',{n:peers.size+1})+' · '+fmtTime(Date.now()-ui.t0);
  }
  function setBadge(){ const b=$('#voiceBadge'); if(b) b.classList.toggle('hidden',!room); }
  function renderPing(){ const e=$('#vcPing'); if(e) e.textContent=srvPing?srvPing+' ms':''; }

  /* ================= rendering: header + notice ================= */
  function renderStatus(){
    const d=$('#vDot'), s=$('#vStatTxt'); if(!d||!s) return;
    d.className='dot '+(conn==='on'?'':(conn==='conn'?'wait':'bad'));
    let txt;
    if(conn==='on') txt=t('v_st_on',{n:stats.players||0})+(srvPing?' · '+srvPing+'ms':'');
    else if(conn==='conn') txt=(Date.now()-connT0>6000)?t('v_st_wake'):t('v_st_conn');
    else txt=t('v_st_off');
    s.textContent=txt;
  }
  function renderNotice(){
    const n=$('#vNotice'); if(!n) return;
    if(conn==='conn'){ n.innerHTML=''; return; }
    if(conn==='on'){
      if(srv.kind==='local'){
        const a=(lanInfo.ips&&lanInfo.ips[0])?'ws://'+lanInfo.ips[0]+':'+lanInfo.port:'ws://localhost:'+lanInfo.port;
        n.innerHTML='<section class="vnote info"><div class="vn-ic">'+ic('globe')+'</div><div class="grow"><b>'+esc(t('v_note_local'))+'</b><p>'+esc(t('v_note_local_d',{a:a}))+'</p></div>'
          +'<button class="btn ghost sm" id="vRetry">'+ic('refresh')+'<span>'+esc(t('v_retry'))+'</span></button></section>';
        $('#vRetry').onclick=reconnectNow;
      } else n.innerHTML='';
      return;
    }
    n.innerHTML='<section class="vnote"><div class="vn-ic">'+ic('phoneoff')+'</div><div class="grow"><b>'+esc(t('v_notice_off'))+'</b><p>'+esc(t('v_notice_off_d'))+'</p></div>'
      +'<button class="btn pri sm" id="vRetry">'+ic('refresh')+'<span>'+esc(t('v_retry'))+'</span></button></section>';
    $('#vRetry').onclick=reconnectNow;
  }

  /* ================= rendering: pages ================= */
  function renderMain(){
    const v=$('#viewVoice'); if(!v) return;
    v.classList.toggle('in-call',ui.mode==='call');
    $('#vLobby').classList.toggle('hidden',ui.mode!=='lobby');
    $('#vGame').classList.toggle('hidden',ui.mode!=='game');
    $('#vCall').classList.toggle('hidden',ui.mode!=='call');
    renderStatus(); renderNotice();
    if(ui.mode==='lobby') renderLobby();
    else if(ui.mode==='game') buildGame();
    else buildCall();
    renderBar();
  }

  /* ---- lobby: every game (cards are built once; live counters are updated in place so the artwork never reloads) ---- */
  function renderLobby(){
    const el=$('#vLobby'); if(!el) return;
    if(el.dataset.lang!==lang||!el.firstChild){
      el.dataset.lang=lang;
      const ar=lang==='ar';
      const peakTxt=g=>g.k?(ar?'ذروة ≈'+g.k+' لاعب':'Peak ≈'+g.k):'';
      const feat=g=>'<button class="vg vg-feat vg-'+g.id+(g.pro?' vg-pro':'')+'" data-g="'+g.id+'" style="'+gStyle(g)+'">'
        +'<div class="vg-cover">'+artImg(g,'hero')+'<span class="vg-emoji">'+g.e+'</span>'
        +'<span class="vg-count"><i class="dot idle"></i><span></span></span>'
        +(g.pro?'<span class="vg-tag">PRO</span>':'<span class="vg-wave"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span>')+'</div>'
        +'<div class="vg-body"><h4>'+esc(gName(g))+'</h4><p></p><small class="vg-sub">'+esc(g.id==='talk'?(ar?'غرفة صوتية مفتوحة بدون لعبة':'An open voice room, no game needed')
          :g.id==='chatting'?(ar?'سوالف ودردشة مع الشلة':'Hang out and chat with friends'):(ar?'بطولات وألعاب تنافسية وأي لعبة غير موجودة بالقائمة':'Tournaments, esports and any game not in the list'))+'</small></div>'
        +'<span class="vg-go">'+ic('arrow')+'</span></button>';
      const card=g=>'<button class="vg" data-g="'+g.id+'" style="'+gStyle(g)+'">'
        +'<div class="vg-cover">'+artImg(g,'card')+'<span class="vg-emoji">'+g.e+'</span><span class="vg-wm">'+esc(gName(g))+'</span>'
        +(g.src==='m'?'':storeTag(g))
        +'<span class="vg-count"><i class="dot idle"></i><span></span></span></div>'
        +'<div class="vg-body"><h4>'+esc(gName(g))+'</h4><p></p>'+(g.k?'<small class="vg-k">'+esc(peakTxt(g))+'</small>':'')+'</div></button>';
      const grp=src=>GAMES.filter(g=>g.src===src&&!DEAD.has(g.id)).sort((x,y)=>(x.r||99)-(y.r||99));
      const merged=()=>{ const a=grp('s'), b=grp('e'), out=[]; for(let i=0;i<Math.max(a.length,b.length);i++){ if(a[i]) out.push(a[i]); if(b[i]) out.push(b[i]); } return out; };   // Steam #1, Epic #1, Steam #2, Epic #2 ...
      const stores=g=>{ const on=[]; if(g.src==='s'||g.steam) on.push('steam'); if(g.src==='e'||g.epic) on.push('epic'); return on; };
      const storeTag=g=>'<span class=\"vg-st\">'+stores(g).map(x=>'<i class=\"vg-s '+x+'\" title=\"'+(x==='steam'?'Steam':'Epic Games')+'\">'+(x==='steam'?'Steam':'Epic')+'</i>').join('')+'</span>';
      const sec=(h,sub,list)=>list.length?'<div class="vsec"><div class="sec-h vtop-h"><i class="bar"></i><h3>'+esc(h)+'</h3><span class="mt">'+esc(sub)+'</span></div>'
        +'<section class="vgrid">'+list.map(card).join('')+'</section></div>':'';
      el.innerHTML='<div class="sec-h"><i class="bar"></i><h3>'+esc(t('v_lobby_h'))+'</h3><span class="mt">'+esc(t('v_lobby_d'))+'</span></div>'
        +'<div class="vtools"><label class="vsearch">'+ic('search')+'<input id="vLobbyFind" type="text" autocomplete="off" spellcheck="false" placeholder="'+esc(ar?'ابحث عن لعبة…':'Search a game…')+'"></label></div>'
        +'<section class="vfeat">'+GAMES.filter(g=>g.feat).map(feat).join('')+'</section>'
        +sec(ar?'أفضل ألعاب 2026 — Steam و Epic Games':'Top games of 2026 — Steam & Epic Games',
             ar?'أشهر ألعاب المتجرين في قائمة واحدة · ذروة اللاعبين من SteamDB / SteamCharts':'The biggest games of both stores in one list · peak players from SteamDB / SteamCharts',merged())
        +sec(ar?'ألعاب شعبية أخرى':'More popular games',
             ar?'ماين كرافت وروبلوكس':'Minecraft and Roblox',grp('m'));
    }
    artKick(el);
    GAMES.forEach(g=>{
      const b=el.querySelector('.vg[data-g="'+g.id+'"]'); if(!b) return;
      const s=(stats.g&&stats.g[g.id])||{p:0,r:0}, live=s.p>0;
      b.querySelector('.vg-count .dot').classList.toggle('idle',!live);
      b.querySelector('.vg-count span').textContent=live?t('v_g_players',{n:s.p}):t('v_g_quiet');
      b.querySelector('.vg-body p').textContent=t('v_g_rooms',{n:s.r});
    });
    lobbyFind();
  }
  function lobbyFind(){                                // search box above the games
    const el=$('#vLobby'), inp=el&&el.querySelector('#vLobbyFind'); if(!inp) return;
    const q=inp.value.trim().toLowerCase();
    el.querySelectorAll('.vg').forEach(b=>{ const g=gOf(b.dataset.g); b.classList.toggle('hidden',!!q&&!(g.n.toLowerCase().includes(q)||g.ar.includes(q))); });
    const vf=el.querySelector('.vfeat'); if(vf) vf.classList.toggle('hidden',!vf.querySelector('.vg:not(.hidden)'));
    el.querySelectorAll('.vsec').forEach(sc=>sc.classList.toggle('hidden',!sc.querySelector('.vg:not(.hidden)')));
  }
  window.addEventListener('online',()=>{ DEAD.clear(); const el=$('#vLobby'); if(el){ el.innerHTML=''; if(ui.mode==='lobby') renderLobby(); } });
  function openGame(id){
    ui.game=id; ui.mode='game'; ui.filter=''; rooms=[];
    send({t:'watch',game:id}); renderMain(); $('#stage').scrollTo({top:0,behavior:'instant'});
  }
  function backToLobby(){ ui.mode='lobby'; ui.game=null; rooms=[]; send({t:'watch',game:'-'}); renderMain(); }

  /* ---- one game: its rooms ---- */
  function buildGame(){
    const g=gOf(ui.game), el=$('#vGame');
    el.innerHTML='<button class="btn ghost sm vback" id="vgBack">'+ic('arrow')+'<span>'+esc(t('v_back'))+'</span></button>'
      +'<section class="vgh" style="'+gStyle(g)+'">'+artImg(g,'hero')+'<span class="vgh-emoji">'+g.e+'</span><div class="vgh-in"><div class="grow"><h3>'+esc(gName(g))+'</h3><p id="vgSub"></p></div>'
      +'<div class="vgh-acts"><button class="btn pri lg" id="vgCreate">'+ic('plus')+'<span>'+esc(t('v_create'))+'</span></button></div></div></section>'
      +'<div class="vtools"><label class="vsearch">'+ic('search')+'<input id="vgFilter" type="text" autocomplete="off" spellcheck="false" placeholder="'+esc(t('v_filter_ph'))+'" value="'+esc(ui.filter)+'"></label>'
      +'<div class="vcode">'+ic('lock')+'<input id="vgCode" type="text" maxlength="14" autocomplete="off" spellcheck="false" placeholder="'+esc(t('v_code_ph'))+'"><button class="btn pri sm" id="vgJoinCode">'+esc(t('v_join_code'))+'</button></div></div>'
      +'<div class="sec-h"><i class="bar"></i><h3>'+esc(t('v_rooms_title'))+'</h3><span class="mt" id="vgMeta"></span></div><div id="vgRooms"></div>';
    renderGameSub(); renderRooms(); artKick(el);
  }
  function renderGameSub(){
    const s=(stats.g&&stats.g[ui.game])||{p:0,r:0}, e=$('#vgSub'); if(!e) return;
    e.textContent=s.p?t('v_g_players',{n:s.p})+' · '+t('v_g_rooms',{n:s.r}):t('v_g_quiet');
  }
  function renderRooms(){
    const box=$('#vgRooms'); if(!box) return;
    const q=ui.filter.trim().toLowerCase();
    const list=rooms.filter(r=>!q||r.name.toLowerCase().includes(q)||(r.members||[]).some(n=>n.toLowerCase().includes(q)));
    $('#vgMeta').textContent=t('v_rooms_meta',{n:list.length});
    if(!list.length){ box.innerHTML='<div class="vempty">'+esc(rooms.length?t('v_none_match'):t('v_no_rooms',{g:gName(gOf(ui.game))}))+'</div>'; return; }
    box.innerHTML=list.map(r=>{
      const full=r.n>=r.max;
      return '<div class="vroom'+(r.private?' lk':'')+'"><div class="vr-ic">'+ic(r.private?'lock':'headset')+'</div>'
        +'<div class="vr-main"><b>'+esc(r.name)+'<span class="vr-tag '+(r.private?'lk':'pub')+'">'+esc(r.private?t('v_private'):t('v_public'))+'</span></b>'
        +'<small>'+esc((r.members||[]).join('، '))+(r.n>(r.members||[]).length?' …':'')+'</small></div>'
        +'<span class="vr-n">'+ic('users')+r.n+'/'+r.max+'</span>'
        +'<button class="btn '+(full?'ghost':'pri')+' sm" data-join="'+esc(r.id)+'"'+(full?' disabled':'')+'>'+esc(full?t('v_full'):t('v_join'))+'</button></div>';
    }).join('');
  }
  function joinFromList(id){
    const r=rooms.find(x=>x.id===id); if(!r||r.n>=r.max) return;
    if(r.private) askCode(id,r.name); else requestJoin({room:id});
  }

  /* ---- inside a room ---- */
  function buildCall(){
    const g=gOf(room.game), el=$('#vCall');
    el.innerHTML='<div class="vcall"><div class="vc-top"><div class="vc-title"><div class="vc-game" style="'+gStyle(g)+'">'+artImg(g,'card')+'<span>'+g.e+'</span></div>'
      +'<div><b>'+esc(room.name)+'</b><small>'+esc(gName(g))+' · '+esc(room.code?t('v_private'):t('v_public'))+'</small></div></div>'
      +'<div class="vc-right"><span class="vc-ping" id="vcPing"></span><span class="vc-clock" id="vcClock">00:00</span>'
      +(room.code?'<button class="btn ghost sm" data-act="copy">'+ic('copy')+'<span>'+esc(t('v_room_code'))+': '+esc(room.code)+'</span></button>':'')+'</div></div>'
      +'<div class="vc-body"><div class="vc-stage"><div class="vc-share hidden" id="vcShare"></div><div class="vc-tiles" id="vcTiles"></div>'
      +'<div class="vc-spot" id="vcSpot"></div>'
      +'<div class="vc-ctl" id="vcCtl"></div></div></div></div>';
    renderCall(true); tickClock(); renderPing(); artKick(el); SHARE.mount();
  }
  function members(){
    const me={id:'me',name:myName(),state:{muted:local.muted,deafened:local.deafened,noMic:local.noMic},me:true,owner:room.owner===myId};
    return [me].concat([...peers.values()].map(p=>({id:p.id,name:p.name,state:p.state||{},conn:p.conn,vol:p.vol,owner:room.owner===p.id,q:p.q,relay:p.relay,tip:qTitle(p)})));
  }
  function renderCall(force){
    if(ui.mode!=='call'||!room) return;
    if(ui.drag&&!force){ ui.dirty=true; return; }
    ui.dirty=false;
    const tiles=$('#vcTiles'), ctl=$('#vcCtl'); if(!tiles||!ctl) return;
    const ms=members(), iOwn=room.owner===myId;
    tiles.dataset.n=Math.min(ms.length,5);
    tiles.innerHTML=ms.map(m=>{
      const muted=!!(m.state.muted||m.state.noMic), deaf=!!m.state.deafened;
      const sp=spk.get(m.me?'me':m.id); const speaking=!!(sp&&sp.on&&!muted);
      const st=m.me?'':(m.conn==='wait'?'<span class="wait">'+esc(t('v_linking'))+'</span>'
        :(m.conn==='bad'?'<button class="vt-retry" data-retry="'+esc(m.id)+'">'+ic('refresh')+'<span>'+esc(t('v_retry_peer'))+'</span></button>'
        :'<span class="vt-q q'+(m.q||0)+'" title="'+esc(m.tip)+'"><i></i><i></i><i></i></span><span class="vt-rl'+(m.relay?'':' hidden')+'" title="'+esc(t('v_relay'))+'">'+esc(t('v_relay'))+'</span>'));
      return '<div class="vt'+(muted?' muted':'')+(speaking?' speaking':'')+'" data-k="'+(m.me?'me':esc(m.id))+'">'
        +'<div class="vt-ic">'+(deaf?'<i class="bad" title="'+esc(t('v_deaf_on'))+'">'+ic('deaf')+'</i>':(muted?'<i class="bad" title="'+esc(m.state.noMic?t('v_nomic'):t('v_mic_off'))+'">'+ic('micoff')+'</i>':''))+'</div>'
        +(SHARE.has(m.me?'me':m.id)?'<span class="vt-live"><i></i>'+esc(t('sh_badge'))+'</span>':'')
        +(iOwn&&!m.me?'<div class="vt-acts"><button class="bad" data-kick="'+esc(m.id)+'" title="'+esc(t('v_kick'))+'">'+ic('close')+'</button></div>':'')
        +'<div class="vt-av" style="--h:'+hueOf(m.name)+'"><span>'+esc(initials(m.name))+'</span><i class="vt-ring"></i></div>'
        +'<div class="vt-name">'+(m.owner?'<span class="crown" title="'+esc(t('v_owner'))+'">'+ic('crown')+'</span>':'')+esc(m.name)+(m.me?' <small>('+esc(t('v_you'))+')</small>':'')+'</div>'
        +'<div class="vt-st">'+st+'</div>'
        +(m.me?'':'<label class="vt-vol" title="'+esc(t('v_vol'))+'">'+ic('speaker')+'<input type="range" min="0" max="200" value="'+Math.round(m.vol*100)+'" data-vol="'+esc(m.id)+'"><b class="vt-pct">'+Math.round(m.vol*100)+'%</b></label>')
        +'</div>';
    }).join('');
    ctl.innerHTML='<button class="vcb'+(local.muted?' off':'')+'" data-act="mute">'+ic(local.muted?'micoff':'mic')+'<span>'+esc(local.muted?t('v_unmute'):t('v_mute'))+'</span></button>'
      +'<button class="vcb'+(local.deafened?' off':'')+'" data-act="deaf">'+ic(local.deafened?'deaf':'headset')+'<span>'+esc(local.deafened?t('v_undeafen'):t('v_deafen'))+'</span></button>'
      +'<button class="vcb share'+(SHARE.active()?' on':'')+'" data-act="share" title="'+esc(t(SHARE.active()?'v_share_stop':'v_share'))+'">'+ic('screen')+'<span>'+esc(t(SHARE.active()?'v_share_stop':'v_share'))+'</span></button>'
      +'<button class="vcb leave" data-act="leave">'+ic('phoneoff')+'<span>'+esc(t('v_leave'))+'</span></button>';
    renderSpot();
  }

  /* ---- mini bar (visible while you are in a room and browsing other pages) ---- */
  function renderBar(){
    const b=$('#vcBar'); if(!b) return;
    const show=!!room&&!(state.view==='voice');
    b.classList.toggle('hidden',!show);
    if(!show){ b.innerHTML=''; return; }
    b.innerHTML='<button class="vb-t" data-act="open"><b>'+esc(room.name)+'</b><small id="vbSub"></small></button>'
      +'<button class="vbb'+(local.muted?' off':'')+'" data-act="mute" title="'+esc(local.muted?t('v_unmute'):t('v_mute'))+'">'+ic(local.muted?'micoff':'mic')+'</button>'
      +'<button class="vbb share'+(SHARE.active()?' on':'')+'" data-act="share" title="'+esc(t(SHARE.active()?'v_share_stop':'v_share'))+'">'+ic('screen')+'</button>'
      +'<button class="vbb leave" data-act="leave" title="'+esc(t('v_leave'))+'">'+ic('phoneoff')+'</button>';
    tickClock();
  }

  /* ================= modals ================= */
  function openModal(html,mount){
    closeModal();
    const m=$('#vModal'); $('#vModalBody').innerHTML=html;
    m.classList.remove('hidden'); requestAnimationFrame(()=>m.classList.add('on'));
    if(mount) modalCleanup=mount()||null;
  }
  function closeModal(){
    const m=$('#vModal'); if(!m||m.classList.contains('hidden')) return;
    if(modalCleanup){ try{ modalCleanup(); }catch(e){} modalCleanup=null; }
    m.classList.remove('on'); m.classList.add('hidden'); $('#vModalBody').innerHTML='';
  }

  function askCode(roomId,name){
    const r=rooms.find(x=>x.id===roomId); const nm=name||(r&&r.name)||'';
    openModal('<h3>'+ic('lock')+esc(t('v_code_title'))+'</h3><p class="vm-p">'+esc(t('v_code_ask',{n:nm}))+'</p>'
      +'<div class="vf"><input id="vmCode" class="vcode-in" maxlength="14" autocomplete="off" spellcheck="false" placeholder="'+esc(t('v_code_ph'))+'"></div>'
      +'<div class="vm-foot"><button class="btn ghost" data-vm="close">'+esc(t('v_cancel'))+'</button><button class="btn pri" id="vmGo">'+esc(t('v_join'))+'</button></div>',()=>{
        const i=$('#vmCode'); setTimeout(()=>i.focus(),30);
        const go=()=>{ const c=cleanCode(i.value); if(!c){ i.focus(); return; } requestJoin({room:roomId,code:c}); };
        $('#vmGo').onclick=go; i.onkeydown=e=>{ if(e.key==='Enter') go(); };
      });
  }

  function openCreate(){
    const g=gOf(ui.game); let priv=false;
    openModal('<h3>'+ic('plus')+esc(t('v_create'))+' — '+esc(gName(g))+'</h3>'
      +'<div class="vf"><label>'+esc(t('v_room_name'))+'</label><input id="vcName" maxlength="32" autocomplete="off" placeholder="'+esc(t('v_room_name_ph'))+'"></div>'
      +'<div class="vf"><label>'+esc(t('v_room_size'))+': <b id="vcSizeV">5</b></label><input id="vcSize" type="range" min="2" max="'+MAXR+'" value="5"></div>'
      +'<div class="vf"><label>'+esc(t('v_room_type'))+'</label><div class="vtype" id="vcType">'
        +'<button class="on" data-p="0">'+ic('users')+'<span><b>'+esc(t('v_public'))+'</b><small>'+esc(t('v_public_d'))+'</small></span></button>'
        +'<button data-p="1">'+ic('lock')+'<span><b>'+esc(t('v_private'))+'</b><small>'+esc(t('v_private_d'))+'</small></span></button></div></div>'
      +'<div class="vf hidden" id="vcCodeBox"><label>'+esc(t('v_room_code'))+'</label><div class="vrow"><input id="vcCode" class="vcode-in" maxlength="14" autocomplete="off" spellcheck="false"><button class="btn ghost sm" id="vcGen">'+ic('refresh')+'<span>'+esc(t('v_gen'))+'</span></button></div><small>'+esc(t('v_code_hint'))+'</small></div>'
      +'<div class="vm-foot"><button class="btn ghost" data-vm="close">'+esc(t('v_cancel'))+'</button><button class="btn pri" id="vcGo">'+esc(t('v_create_go'))+'</button></div>',()=>{
        const size=$('#vcSize'); size.oninput=()=>{ $('#vcSizeV').textContent=size.value; };
        $$('#vcType button').forEach(b=>b.onclick=()=>{
          priv=b.dataset.p==='1'; $$('#vcType button').forEach(x=>x.classList.toggle('on',x===b));
          $('#vcCodeBox').classList.toggle('hidden',!priv);
          if(priv&&!$('#vcCode').value) $('#vcCode').value=genCode();
        });
        $('#vcGen').onclick=()=>{ $('#vcCode').value=genCode(); };
        $('#vcCode').oninput=e=>{ e.target.value=cleanCode(e.target.value); };
        setTimeout(()=>$('#vcName').focus(),30);
        $('#vcGo').onclick=()=>{
          const code=cleanCode($('#vcCode').value);
          if(priv&&(code.length<4||code.length>12)){ toast(t('v_e_bad_code_format'),'bad'); $('#vcCode').focus(); return; }
          requestCreate({game:ui.game,name:$('#vcName').value.trim(),max:+size.value,private:priv,code:priv?code:''});
        };
      });
  }
  async function requestCreate(o){
    if(busy) return;
    if(!wsOpen()){ toast(t('v_notice_off'),'bad'); return; }
    busy=true; setTimeout(()=>{ if(busy===true) busy=null; },8000);
    getCtx(); await ensureMic(false);
    if(!send(Object.assign({t:'create'},o))) busy=null;
  }

  /* ---- settings (name + server; microphone / speakers / filters live in Settings > Audio) ---- */
  async function openSettings(){
    const c=cfg(); let ips=lanInfo.ips||[], port=lanInfo.port||8787;
    try{ const r=await gv.voice.config(); ips=r.ips||ips; port=r.port||port; }catch(e){}
    const lan=ips[0]?'ws://'+ips[0]+':'+port:'ws://IP:'+port;
    const kind=conn==='on'?t(srv.kind==='shared'?'v_srv_shared':(srv.kind==='custom'?'v_srv_custom':(srv.kind==='p2p'?'v_srv_p2p':'v_srv_local'))):t('v_st_off');
    openModal('<h3>'+ic('cog')+esc(t('v_settings'))+'</h3>'
      +'<div class="vf"><label>'+esc(t('v_set_name'))+'</label><input id="vsName" maxlength="22" value="'+esc(c.name)+'"></div>'
      +'<div class="vf"><label>'+esc(t('a_title'))+'</label><button class="btn ghost" id="vsAudio" type="button">'+ic('mic')+'<span>'+esc(t('a_open'))+'</span></button><small>'+esc(t('a_open_d'))+'</small></div>'
      +'<div class="vf"><label>'+esc(t('v_set_server'))+' <b class="vsrv">'+esc(kind)+'</b></label><input id="vsSrv" dir="ltr" value="'+esc(isLocalUrl(normUrl(c.server))?'':c.server)+'" placeholder="'+esc(t('v_set_server_ph'))+'" spellcheck="false"><small>'+esc(t('v_set_server_d',{a:lan}))+'</small></div>'
      +'<div class="vm-foot"><button class="btn ghost" data-vm="close">'+esc(t('v_cancel'))+'</button><button class="btn pri" id="vsSave">'+esc(t('v_set_save'))+'</button></div>',()=>{
        $('#vsAudio').onclick=()=>{ closeModal(); try{ showView('settings'); goSec('audio'); }catch(e){} };
        $('#vsSave').onclick=()=>{
          const old=cfg();
          const patch={name:$('#vsName').value.trim()||old.name,server:$('#vsSrv').value.trim()};
          setCfg(patch); closeModal();
          if(wsOpen()&&patch.name!==old.name) send({t:'hello',name:myName()});
          if(normUrl(patch.server)!==normUrl(old.server)) reconnectNow();
          renderCall();
        };
        return ()=>{};
      });
  }

  /* ================= events ================= */
  function bind(){
    $('#vOpenSet').onclick=openSettings;
    const root=$('#viewVoice');
    root.addEventListener('click',e=>{
      unlockAudio();
      const g=e.target.closest('.vg'); if(g&&ui.mode==='lobby'){ openGame(g.dataset.g); return; }
      if(e.target.closest('#vgBack')){ backToLobby(); return; }
      if(e.target.closest('#vgCreate')){ openCreate(); return; }
      const j=e.target.closest('[data-join]'); if(j){ joinFromList(j.dataset.join); return; }
      if(e.target.closest('#vgJoinCode')){ const c=cleanCode($('#vgCode').value); if(c) requestJoin({game:ui.game,code:c}); else $('#vgCode').focus(); return; }
      const k=e.target.closest('[data-kick]'); if(k){ send({t:'kick',id:k.dataset.kick}); return; }
      const rt=e.target.closest('[data-retry]'); if(rt){ const p=peers.get(rt.dataset.retry); if(p){ p.tries=0; restartPeer(p); } return; }
      const a=e.target.closest('[data-act]'); if(a) act(a.dataset.act);
    });
    /* artwork: <img> events do not bubble, so listen while capturing */
    root.addEventListener('error',e=>{ const i=e.target; if(i&&i.classList&&i.classList.contains('gart')) artNext(i); },true);
    root.addEventListener('load',e=>{ const i=e.target; if(i&&i.classList&&i.classList.contains('gart')) artLoaded(i); },true);
    root.addEventListener('input',e=>{
      if(e.target.id==='vgFilter'){ ui.filter=e.target.value; renderRooms(); }
      else if(e.target.id==='vLobbyFind') lobbyFind();
      else if(e.target.id==='vgCode'){ e.target.value=cleanCode(e.target.value); }
      else if(e.target.dataset&&e.target.dataset.vol){ const p=peers.get(e.target.dataset.vol); if(p){ p.vol=e.target.value/100; if(!AXA.setPeerVol(p.id,e.target.value,p.name)&&p.audio) p.audio.volume=Math.min(1,p.vol); const o=e.target.nextElementSibling; if(o) o.textContent=Math.round(e.target.value)+'%'; try{ AXUI.syncPeers(); }catch(err){} } }
    });
    root.addEventListener('keydown',e=>{ if(e.target.id==='vgCode'&&e.key==='Enter') $('#vgJoinCode').click(); });
    root.addEventListener('pointerdown',e=>{ if(e.target.dataset&&e.target.dataset.vol) ui.drag=true; });
    window.addEventListener('pointerup',()=>{ if(ui.drag){ ui.drag=false; if(ui.dirty) renderCall(); } });
    $('#vcBar').addEventListener('click',e=>{ const a=e.target.closest('[data-act]'); if(a) act(a.dataset.act); });
    $('#vModal').addEventListener('click',e=>{ if(e.target.id==='vModal'||e.target.closest('[data-vm="close"]')) closeModal(); });
    document.addEventListener('keydown',e=>{ if(e.key==='Escape') closeModal(); });
    /* plugging a headset in/out: re-open the mic if the old one vanished, re-apply the speaker choice */
    try{ navigator.mediaDevices.addEventListener('devicechange',()=>{
      const tr=local.stream&&local.stream.getAudioTracks()[0];
      if(room&&(!tr||tr.readyState!=='live')) ensureMic(true);
      peers.forEach(p=>applySink(p.audio));
    }); }catch(e){}
    /* audio settings changed (Settings > Audio): re-open the mic only when a setting that needs a new capture changed; everything else is live */
    AXA.onChange(patch=>{
      if(room&&['micId','echo','noise','agc','voiceOnly'].some(k=>k in patch)) ensureMic(true);
      if(room) renderCall();
    });
  }
  function act(a){
    if(a==='mute') toggleMute();
    else if(a==='deaf') toggleDeafen();
    else if(a==='leave') leave();
    else if(a==='open') showView('voice');
    else if(a==='share'){ if(room) SHARE.toggle(); }
    else if(a==='copy'&&room&&room.code){ try{ gv.copy(room.code); }catch(e){} toast(t('v_copied'),'ok'); }
  }

  /* ================= public API (called by app.js) ================= */
  function init(){
    SHARE.init({open:openModal,close:closeModal,inRoom:()=>!!room,name:id=>id==='me'?myName():((peers.get(id)||{}).name||'?'),sink:applySink,
      onStart:()=>shareAll(),onStop:()=>unshareAll(),changed:()=>renderCall()});
    bind(); renderMain();
  }
  function onView(v){
    if(v==='voice'&&!started){ started=true; connect(); }
    if(v==='voice'&&ui.mode==='game'&&wsOpen()) send({t:'watch',game:ui.game});
    renderBar();
    if(v==='voice') renderMain();
  }
  function rerender(){ const l=$('#vLobby'); if(l) l.dataset.lang=''; renderMain(); }
  function setPeerVolume(id,v){
    const p=peers.get(id); if(!p) return; p.vol=v/100;
    if(!AXA.setPeerVol(id,v,p.name)&&p.audio) p.audio.volume=Math.min(1,p.vol);
    const el=document.querySelector('[data-vol="'+(window.CSS&&CSS.escape?CSS.escape(id):id)+'"]');          // keep the slider in the room view in step
    if(el){ el.value=v; const o=el.nextElementSibling; if(o) o.textContent=Math.round(v)+'%'; }
  }
  return {init,onView,rerender,inRoom:()=>!!room,peers:()=>[...peers.values()].map(p=>({id:p.id,name:p.name,vol:p.vol})),setPeerVolume};
})();
