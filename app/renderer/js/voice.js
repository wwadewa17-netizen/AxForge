"use strict";
/* AxForge — Voice rooms for every game.
   Lobby (all games)  ->  one game's rooms  ->  inside a room.
   WebSocket (server/ folder) = room lists + signaling.   WebRTC = the audio itself, peer-to-peer (mesh).
   Uses the globals of app.js ($, esc, ic, t, toast, SFX, SET, saveSet, lang, showView). */
const VOICE=(()=>{
  /* >>> Put YOUR deployed server here before building the EXE (players can still change it in Voice settings). <<< */
  const DEFAULT_SERVER='ws://localhost:8787';

  /* Add a game by adding one line here: id (letters/digits), English name, Arabic name, two colours, emoji. */
  const GAMES=[
    {id:'fortnite',    n:'Fortnite',            ar:'فورتنايت',            c:['#7c3aed','#22d3ee'],e:'🪂'},
    {id:'rocketleague',n:'Rocket League',       ar:'روكت ليق',            c:['#0a5bff','#ff8a1f'],e:'🚀'},
    {id:'valorant',    n:'Valorant',            ar:'فالورانت',            c:['#ff4655','#7a1c2a'],e:'🎯'},
    {id:'cs2',         n:'Counter-Strike 2',    ar:'كاونتر سترايك 2',     c:['#f59e0b','#1f2937'],e:'💣'},
    {id:'cod',         n:'Call of Duty',        ar:'كول أوف ديوتي',       c:['#16a34a','#0f172a'],e:'🎖️'},
    {id:'apex',        n:'Apex Legends',        ar:'أبكس ليجندز',         c:['#ef4444','#7f1d1d'],e:'🦅'},
    {id:'pubg',        n:'PUBG',                ar:'ببجي',                c:['#f59e0b','#92400e'],e:'🪖'},
    {id:'lol',         n:'League of Legends',   ar:'ليج أوف ليجندز',      c:['#0ea5e9','#1e3a8a'],e:'⚔️'},
    {id:'overwatch',   n:'Overwatch 2',         ar:'أوفرواتش 2',          c:['#f97316','#1d4ed8'],e:'🦸'},
    {id:'r6',          n:'Rainbow Six Siege',   ar:'رينبو سيكس سيج',      c:['#3b82f6','#0f172a'],e:'🛡️'},
    {id:'minecraft',   n:'Minecraft',           ar:'ماين كرافت',          c:['#22c55e','#78350f'],e:'⛏️'},
    {id:'gta',         n:'GTA V',               ar:'جي تي أي 5',          c:['#84cc16','#047857'],e:'🚓'},
    {id:'roblox',      n:'Roblox',              ar:'روبلوكس',             c:['#ef4444','#374151'],e:'🧱'},
    {id:'fc',          n:'EA FC',               ar:'إي إيه إف سي',        c:['#10b981','#065f46'],e:'⚽'},
    {id:'amongus',     n:'Among Us',            ar:'أمونج أس',            c:['#f43f5e','#4c1d95'],e:'🛸'},
    {id:'other',       n:'Other games',         ar:'ألعاب أخرى',          c:['#7c6cff','#22d3ee'],e:'🎮'}
  ];
  const gOf=id=>GAMES.find(g=>g.id===id)||GAMES[GAMES.length-1];
  const gName=g=>lang==='ar'?g.ar:g.n;
  const gStyle=g=>'--c1:'+g.c[0]+';--c2:'+g.c[1];

  /* ---------- state ---------- */
  let ws=null, rt=null, backoff=1000, conn='off', myId=null, started=false;
  let ICE=[{urls:'stun:stun.l.google.com:19302'}], MAXR=10;
  let stats={g:{},players:0,online:0};
  let rooms=[], room=null, busy=null;
  const peers=new Map();                              // id -> peer
  const local={stream:null,muted:false,deafened:false,wasMuted:false,noMic:false,warned:false};
  const ui={mode:'lobby',game:null,filter:'',t0:0,drag:false,dirty:false};
  let actx=null, tickT=null, speakT=null, clockT=null, modalCleanup=null;
  const levels=new Map();                             // 'me' | peerId -> analyser info

  const cfg=()=>Object.assign({server:DEFAULT_SERVER,name:'',micId:'',outId:'',noise:true,echo:true,agc:true},SET.voice||{});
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
  const initials=n=>Array.from(String(n||'?').trim()).slice(0,2).join('').toUpperCase()||'?';
  const hueOf=s=>{ let h=0; for(const ch of String(s)) h=(h*31+ch.codePointAt(0))%360; return h; };
  const fmtTime=ms=>{ const s=Math.max(0,Math.floor(ms/1000)); const m=Math.floor(s/60), h=Math.floor(m/60); const mm=String(m%60).padStart(2,'0'), ss=String(s%60).padStart(2,'0'); return h?h+':'+mm+':'+ss:mm+':'+ss; };
  const wsOpen=()=>ws&&ws.readyState===1;
  function send(o){ if(wsOpen()){ try{ ws.send(JSON.stringify(o)); return true; }catch(e){} } return false; }
  const cleanCode=s=>String(s||'').replace(/[^A-Za-z0-9]/g,'').toUpperCase().slice(0,12);
  const genCode=()=>{ const a='ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let c=''; const b=crypto.getRandomValues(new Uint8Array(6)); for(const x of b) c+=a[x%a.length]; return c; };

  /* ================= connection ================= */
  function setConn(c){ conn=c; renderStatus(); renderNotice(); }
  function connect(){
    clearTimeout(rt);
    if(ws&&ws.readyState<2) return;
    const url=normUrl(cfg().server);
    if(!url){ setConn('off'); return; }
    setConn('conn');
    let mine;
    try{ mine=ws=new WebSocket(url); }catch(e){ ws=null; setConn('off'); schedule(); return; }
    mine.onmessage=ev=>{ if(mine!==ws) return; let m; try{ m=JSON.parse(ev.data); }catch(e){ return; } onMsg(m); };
    mine.onclose=()=>{
      if(mine!==ws) return;
      ws=null; myId=null; busy=null;
      const hadRoom=!!room;
      if(hadRoom){ teardownCall(); ui.mode=ui.game?'game':'lobby'; toast(t('v_conn_lost'),'bad'); }
      setConn('off'); renderMain(); schedule();
    };
    mine.onerror=()=>{};
  }
  function schedule(){ clearTimeout(rt); if(!started) return; rt=setTimeout(connect,backoff); backoff=Math.min(Math.round(backoff*1.7),15000); }
  function reconnectNow(){ backoff=1000; if(ws){ const old=ws; ws=null; try{ old.close(); }catch(e){} } clearTimeout(rt); connect(); }

  function onMsg(m){
    switch(m.t){
      case 'welcome':
        myId=m.id; backoff=1000; if(Array.isArray(m.ice)&&m.ice.length) ICE=m.ice; if(m.maxRoom) MAXR=m.maxRoom;
        stats=m.stats||stats; setConn('on');
        send({t:'hello',name:myName()});
        if(ui.mode==='game'&&ui.game) send({t:'watch',game:ui.game});
        renderMain(); break;
      case 'stats': stats=m.stats||stats; renderStatus(); if(ui.mode==='lobby') renderLobby(); else if(ui.mode==='game') renderGameSub(); break;
      case 'rooms': if(m.game===ui.game){ rooms=m.rooms||[]; if(ui.mode==='game') renderRooms(); } break;
      case 'joined': busy=null; closeModal(); enterRoom(m); break;
      case 'kicked': if(room){ teardownCall(); ui.mode='game'; if(ui.game) send({t:'watch',game:ui.game}); renderMain(); toast(t('v_kicked'),'bad'); } break;
      case 'peer-joined': if(room&&m.peer){ const p=makePeer(m.peer,false); toast(t('v_j',{n:p.name}),'',false); SFX.play('on'); renderCall(); } break;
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
  function mark(key,on,now){
    let l=spk.get(key); if(!l){ l={on:false,hold:0}; spk.set(key,l); }
    if(on) l.hold=now+280;
    const sp=on||l.hold>now;
    if(sp!==l.on){ l.on=sp; const el=document.querySelector('.vt[data-k="'+key+'"]'); if(el) el.classList.toggle('speaking',sp); }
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
  function applySink(el){ const id=cfg().outId; if(el&&el.setSinkId&&id){ el.setSinkId(id).catch(()=>{}); } }

  /* ================= microphone ================= */
  async function ensureMic(force){
    const cur=local.stream&&local.stream.getAudioTracks()[0];
    if(cur&&cur.readyState==='live'&&!force) return true;
    const c=cfg();
    const base={echoCancellation:c.echo,noiseSuppression:c.noise,autoGainControl:c.agc,channelCount:1};
    let s=null;
    try{ s=await navigator.mediaDevices.getUserMedia({audio:Object.assign({},base,c.micId?{deviceId:{exact:c.micId}}:{})}); }
    catch(e){ if(c.micId){ try{ s=await navigator.mediaDevices.getUserMedia({audio:base}); }catch(e2){ s=null; } } }
    if(!s){ local.noMic=true; if(!local.warned){ local.warned=true; toast(t('v_mic_denied'),'bad'); } return false; }
    if(local.stream) local.stream.getTracks().forEach(x=>x.stop());
    local.stream=s; local.noMic=false; local.warned=false;
    const tr=s.getAudioTracks()[0]; tr.enabled=!local.muted;
    addLevel('me',s);
    peers.forEach(p=>{ try{ p.sender&&p.sender.replaceTrack(tr); }catch(e){} });
    return true;
  }
  function releaseMic(){ if(local.stream){ local.stream.getTracks().forEach(x=>x.stop()); local.stream=null; } removeLevel('me'); }
  function applyMute(){
    const tr=local.stream&&local.stream.getAudioTracks()[0]; if(tr) tr.enabled=!local.muted;
    peers.forEach(p=>{ if(p.audio) p.audio.muted=local.deafened; });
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
    SFX.play(local.deafened?'off':'on'); applyMute();
  }

  /* ================= peers (WebRTC mesh) ================= */
  function makePeer(info,initiator){
    const old=peers.get(info.id); if(old) closePeer(old);
    const p={id:info.id,name:info.name||'?',state:info.state||{},initiator,conn:'wait',vol:1,pending:[],restarted:false,audio:null};
    const pc=p.pc=new RTCPeerConnection({iceServers:ICE});
    if(initiator){                                    // the answering side gets its transceiver from the incoming offer (see onSignal)
      const tr=pc.addTransceiver('audio',{direction:'sendrecv'});
      p.sender=tr.sender;
      const track=local.stream&&local.stream.getAudioTracks()[0];
      if(track) tr.sender.replaceTrack(track).catch(()=>{});
    }
    pc.onicecandidate=e=>{ if(e.candidate) send({t:'signal',to:p.id,data:{c:e.candidate}}); };
    pc.ontrack=e=>{
      const stream=(e.streams&&e.streams[0])||new MediaStream([e.track]);
      p.receiver=e.receiver;
      if(!p.audio){
        const a=document.createElement('audio'); a.autoplay=true; a.srcObject=stream; a.volume=p.vol; a.muted=local.deafened;
        applySink(a); $('#vAudio').appendChild(a); p.audio=a;
        a.play().catch(()=>{});
      }
    };
    pc.onconnectionstatechange=()=>{
      const s=pc.connectionState;
      p.conn=s==='connected'?'ok':(s==='failed'||s==='closed'?'bad':'wait');
      if(s==='failed'&&p.initiator&&!p.restarted){ p.restarted=true; negotiate(p,true); }
      if(ui.mode==='call') renderCall();
    };
    peers.set(p.id,p);
    if(initiator) negotiate(p,false);
    return p;
  }
  async function negotiate(p,restart){
    try{
      const offer=await p.pc.createOffer(restart?{iceRestart:true}:undefined);
      await p.pc.setLocalDescription(offer);
      send({t:'signal',to:p.id,data:{desc:p.pc.localDescription}});
    }catch(e){ p.conn='bad'; }
  }
  async function onSignal(from,data){
    const p=peers.get(from); if(!p||!data) return;
    try{
      if(data.desc){
        await p.pc.setRemoteDescription(data.desc);
        for(const c of p.pending.splice(0)) await p.pc.addIceCandidate(c).catch(()=>{});
        if(data.desc.type==='offer'){
          if(!p.sender){                              // answerer: use the transceiver created by the offer, make it send our mic too
            const tr=p.pc.getTransceivers().find(x=>x.receiver&&x.receiver.track&&x.receiver.track.kind==='audio');
            if(tr){ tr.direction='sendrecv'; p.sender=tr.sender; const track=local.stream&&local.stream.getAudioTracks()[0]; if(track) await tr.sender.replaceTrack(track).catch(()=>{}); }
          }
          const ans=await p.pc.createAnswer(); await p.pc.setLocalDescription(ans);
          send({t:'signal',to:from,data:{desc:p.pc.localDescription}});
        }
      } else if(data.c){
        if(p.pc.remoteDescription) await p.pc.addIceCandidate(data.c).catch(()=>{}); else p.pending.push(data.c);
      }
    }catch(e){ p.conn='bad'; renderCall(); }
  }
  function closePeer(p){
    try{ p.pc.onconnectionstatechange=null; p.pc.close(); }catch(e){}
    if(p.audio){ try{ p.audio.pause(); p.audio.srcObject=null; p.audio.remove(); }catch(e){} p.audio=null; }
    spk.delete(p.id);
  }
  function dropPeer(id){ const p=peers.get(id); if(p){ closePeer(p); peers.delete(id); } }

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
    SFX.play('on'); renderMain(); renderBar(); setBadge();
  }
  function teardownCall(keepMic){
    [...peers.keys()].forEach(dropPeer); peers.clear();
    clearInterval(clockT); clearInterval(speakT); clockT=speakT=null; spk.clear();
    room=null; local.muted=local.deafened=false;
    if(!keepMic){ releaseMic(); local.noMic=false; }
    renderBar(); setBadge();
  }
  function leave(){
    send({t:'leave'}); teardownCall();
    ui.mode=ui.game?'game':'lobby';
    if(ui.game) send({t:'watch',game:ui.game});
    SFX.play('off'); renderMain();
  }
  function tickClock(){
    const el=$('#vcClock'); if(el) el.textContent=fmtTime(Date.now()-ui.t0);
    const b=$('#vbSub'); if(b) b.textContent=t('v_g_players',{n:peers.size+1})+' · '+fmtTime(Date.now()-ui.t0);
  }
  function setBadge(){ const b=$('#voiceBadge'); if(b) b.classList.toggle('hidden',!room); }

  /* ================= rendering: header + notice ================= */
  function renderStatus(){
    const d=$('#vDot'), s=$('#vStatTxt'); if(!d||!s) return;
    d.className='dot '+(conn==='on'?'':(conn==='conn'?'wait':'bad'));
    s.textContent=conn==='on'?t('v_st_on',{n:stats.players||0}):(conn==='conn'?t('v_st_conn'):t('v_st_off'));
  }
  function renderNotice(){
    const n=$('#vNotice'); if(!n) return;
    if(conn==='on'||conn==='conn'){ n.innerHTML=''; return; }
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

  /* ---- lobby: every game ---- */
  function renderLobby(){
    const el=$('#vLobby'); if(!el) return;
    el.innerHTML='<div class="sec-h"><i class="bar"></i><h3>'+esc(t('v_lobby_h'))+'</h3><span class="mt">'+esc(t('v_lobby_d'))+'</span></div><section class="vgrid">'
      +GAMES.map(g=>{
        const s=(stats.g&&stats.g[g.id])||{p:0,r:0};
        const live=s.p>0;
        return '<button class="vg" data-g="'+g.id+'" style="'+gStyle(g)+'">'
          +'<div class="vg-cover"><span class="vg-emoji">'+g.e+'</span><span class="vg-count"><i class="dot'+(live?'':' idle')+'"></i>'+esc(live?t('v_g_players',{n:s.p}):t('v_g_quiet'))+'</span></div>'
          +'<div class="vg-body"><h4>'+esc(gName(g))+'</h4><p>'+esc(t('v_g_rooms',{n:s.r}))+'</p></div></button>';
      }).join('')+'</section>';
  }
  function openGame(id){
    ui.game=id; ui.mode='game'; ui.filter=''; rooms=[];
    send({t:'watch',game:id}); renderMain(); $('#stage').scrollTo({top:0,behavior:'instant'});
  }
  function backToLobby(){ ui.mode='lobby'; ui.game=null; rooms=[]; send({t:'watch',game:'-'}); renderMain(); }

  /* ---- one game: its rooms ---- */
  function buildGame(){
    const g=gOf(ui.game), el=$('#vGame');
    el.innerHTML='<button class="btn ghost sm vback" id="vgBack">'+ic('arrow')+'<span>'+esc(t('v_back'))+'</span></button>'
      +'<section class="vgh" style="'+gStyle(g)+'"><span class="vgh-emoji">'+g.e+'</span><div class="vgh-in"><div class="grow"><h3>'+esc(gName(g))+'</h3><p id="vgSub"></p></div>'
      +'<div class="vgh-acts"><button class="btn pri lg" id="vgCreate">'+ic('plus')+'<span>'+esc(t('v_create'))+'</span></button></div></div></section>'
      +'<div class="vtools"><label class="vsearch">'+ic('search')+'<input id="vgFilter" type="text" autocomplete="off" spellcheck="false" placeholder="'+esc(t('v_filter_ph'))+'" value="'+esc(ui.filter)+'"></label>'
      +'<div class="vcode">'+ic('lock')+'<input id="vgCode" type="text" maxlength="14" autocomplete="off" spellcheck="false" placeholder="'+esc(t('v_code_ph'))+'"><button class="btn pri sm" id="vgJoinCode">'+esc(t('v_join_code'))+'</button></div></div>'
      +'<div class="sec-h"><i class="bar"></i><h3>'+esc(t('v_rooms_title'))+'</h3><span class="mt" id="vgMeta"></span></div><div id="vgRooms"></div>';
    renderGameSub(); renderRooms();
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
    el.innerHTML='<div class="vcall"><div class="vc-top"><div class="vc-title"><div class="vc-game" style="'+gStyle(g)+'">'+g.e+'</div>'
      +'<div><b>'+esc(room.name)+'</b><small>'+esc(gName(g))+' · '+esc(room.code?t('v_private'):t('v_public'))+'</small></div></div>'
      +'<div class="vc-right"><span class="vc-clock" id="vcClock">00:00</span>'
      +(room.code?'<button class="btn ghost sm" data-act="copy">'+ic('copy')+'<span>'+esc(t('v_room_code'))+': '+esc(room.code)+'</span></button>':'')+'</div></div>'
      +'<div class="vc-tiles" id="vcTiles"></div>'
      +'<div class="vc-ctl" id="vcCtl"></div></div>';
    renderCall(true); tickClock();
  }
  function members(){
    const me={id:'me',name:myName(),state:{muted:local.muted,deafened:local.deafened,noMic:local.noMic},me:true,owner:room.owner===myId};
    return [me].concat([...peers.values()].map(p=>({id:p.id,name:p.name,state:p.state||{},conn:p.conn,vol:p.vol,owner:room.owner===p.id})));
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
      return '<div class="vt'+(muted?' muted':'')+(speaking?' speaking':'')+'" data-k="'+(m.me?'me':esc(m.id))+'">'
        +'<div class="vt-ic">'+(deaf?'<i class="bad" title="'+esc(t('v_deaf_on'))+'">'+ic('deaf')+'</i>':(muted?'<i class="bad" title="'+esc(m.state.noMic?t('v_nomic'):t('v_mic_off'))+'">'+ic('micoff')+'</i>':''))+'</div>'
        +(iOwn&&!m.me?'<div class="vt-acts"><button class="bad" data-kick="'+esc(m.id)+'" title="'+esc(t('v_kick'))+'">'+ic('close')+'</button></div>':'')
        +'<div class="vt-av" style="--h:'+hueOf(m.name)+'"><span>'+esc(initials(m.name))+'</span><i class="vt-ring"></i></div>'
        +'<div class="vt-name">'+(m.owner?'<span class="crown" title="'+esc(t('v_owner'))+'">'+ic('crown')+'</span>':'')+esc(m.name)+(m.me?' <small>('+esc(t('v_you'))+')</small>':'')+'</div>'
        +'<div class="vt-st">'+(m.me?'':(m.conn==='wait'?'<span class="wait">'+esc(t('v_linking'))+'</span>':(m.conn==='bad'?'<span class="bad">!</span>':'')))+'</div>'
        +(m.me?'':'<label class="vt-vol" title="'+esc(t('v_vol'))+'">'+ic('speaker')+'<input type="range" min="0" max="100" value="'+Math.round(m.vol*100)+'" data-vol="'+esc(m.id)+'"></label>')
        +'</div>';
    }).join('');
    ctl.innerHTML='<button class="vcb'+(local.muted?' off':'')+'" data-act="mute">'+ic(local.muted?'micoff':'mic')+'<span>'+esc(local.muted?t('v_unmute'):t('v_mute'))+'</span></button>'
      +'<button class="vcb'+(local.deafened?' off':'')+'" data-act="deaf">'+ic(local.deafened?'deaf':'headset')+'<span>'+esc(local.deafened?t('v_undeafen'):t('v_deafen'))+'</span></button>'
      +'<button class="vcb leave" data-act="leave">'+ic('phoneoff')+'<span>'+esc(t('v_leave'))+'</span></button>';
  }

  /* ---- mini bar (visible while you are in a room and browsing other pages) ---- */
  function renderBar(){
    const b=$('#vcBar'); if(!b) return;
    const show=!!room&&!(state.view==='voice');
    b.classList.toggle('hidden',!show);
    if(!show){ b.innerHTML=''; return; }
    b.innerHTML='<button class="vb-t" data-act="open"><b>'+esc(room.name)+'</b><small id="vbSub"></small></button>'
      +'<button class="vbb'+(local.muted?' off':'')+'" data-act="mute" title="'+esc(local.muted?t('v_unmute'):t('v_mute'))+'">'+ic(local.muted?'micoff':'mic')+'</button>'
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

  /* ---- settings ---- */
  async function openSettings(){
    const c=cfg(); let info={ips:[],voicePort:8787};
    try{ info=await gv.info(); }catch(e){}
    const lan=(info.ips&&info.ips[0])?'ws://'+info.ips[0]+':'+(info.voicePort||8787):'ws://IP:8787';
    openModal('<h3>'+ic('cog')+esc(t('v_settings'))+'</h3>'
      +'<div class="vf"><label>'+esc(t('v_set_name'))+'</label><input id="vsName" maxlength="22" value="'+esc(c.name)+'"></div>'
      +'<div class="vf"><label>'+esc(t('v_set_mic'))+'</label><select id="vsMic"></select></div>'
      +'<div class="vf"><label>'+esc(t('v_set_level'))+'</label><div class="meter"><i id="vsMeter"></i></div></div>'
      +'<div class="vf"><label>'+esc(t('v_set_out'))+'</label><select id="vsOut"></select></div>'
      +'<div class="vf"><label>'+esc(t('v_set_server'))+'</label><input id="vsSrv" dir="ltr" value="'+esc(c.server)+'" spellcheck="false"><small>'+esc(t('v_set_server_d',{a:lan}))+'</small></div>'
      +'<div class="vm-foot"><button class="btn ghost" data-vm="close">'+esc(t('v_cancel'))+'</button><button class="btn pri" id="vsSave">'+esc(t('v_set_save'))+'</button></div>',()=>{
        let tmp=null, raf=0, an=null, src=null, dead=false;
        const stopTest=()=>{ cancelAnimationFrame(raf); try{ src&&src.disconnect(); }catch(e){} an=src=null; if(tmp){ tmp.getTracks().forEach(x=>x.stop()); tmp=null; } };
        const fill=async()=>{
          let devs=[]; try{ devs=await navigator.mediaDevices.enumerateDevices(); }catch(e){}
          if(dead) return;
          const opt=(d,sel)=>'<option value="'+esc(d.deviceId)+'"'+(d.deviceId===sel?' selected':'')+'>'+esc(d.label||d.deviceId.slice(0,8))+'</option>';
          const def='<option value="">'+esc(t('v_set_def'))+'</option>';
          $('#vsMic').innerHTML=def+devs.filter(d=>d.kind==='audioinput'&&d.deviceId!=='default'&&d.deviceId!=='communications').map(d=>opt(d,c.micId)).join('');
          $('#vsOut').innerHTML=def+devs.filter(d=>d.kind==='audiooutput'&&d.deviceId!=='default'&&d.deviceId!=='communications').map(d=>opt(d,c.outId)).join('');
        };
        const test=async()=>{
          stopTest();
          const id=$('#vsMic').value;
          try{
            tmp=await navigator.mediaDevices.getUserMedia({audio:id?{deviceId:{exact:id}}:true});
            if(dead){ stopTest(); return; }
            const cx=getCtx(); src=cx.createMediaStreamSource(tmp); an=cx.createAnalyser(); an.fftSize=512; src.connect(an);
            const buf=new Uint8Array(an.fftSize);
            const loop=()=>{ if(!an) return; an.getByteTimeDomainData(buf); let s=0; for(const v of buf){ const x=(v-128)/128; s+=x*x; }
              const m=$('#vsMeter'); if(m) m.style.width=Math.min(100,Math.sqrt(s/buf.length)*340)+'%'; raf=requestAnimationFrame(loop); };
            loop();
          }catch(e){}
          fill();
        };
        fill().then(test); $('#vsMic').onchange=test;
        $('#vsSave').onclick=async()=>{
          const old=cfg(); const patch={name:$('#vsName').value.trim()||old.name,micId:$('#vsMic').value,outId:$('#vsOut').value,server:$('#vsSrv').value.trim()||DEFAULT_SERVER};
          setCfg(patch); stopTest(); closeModal();
          if(wsOpen()&&patch.name!==old.name) send({t:'hello',name:myName()});
          if(patch.server!==old.server) reconnectNow();
          peers.forEach(p=>applySink(p.audio));
          if(room&&patch.micId!==old.micId) await ensureMic(true);
          renderCall();
        };
        return ()=>{ dead=true; stopTest(); };
      });
  }

  /* ================= events ================= */
  function bind(){
    $('#vOpenSet').onclick=openSettings;
    const root=$('#viewVoice');
    root.addEventListener('click',e=>{
      const g=e.target.closest('[data-g]'); if(g&&ui.mode==='lobby'){ openGame(g.dataset.g); return; }
      if(e.target.closest('#vgBack')){ backToLobby(); return; }
      if(e.target.closest('#vgCreate')){ openCreate(); return; }
      const j=e.target.closest('[data-join]'); if(j){ joinFromList(j.dataset.join); return; }
      if(e.target.closest('#vgJoinCode')){ const c=cleanCode($('#vgCode').value); if(c) requestJoin({game:ui.game,code:c}); else $('#vgCode').focus(); return; }
      const k=e.target.closest('[data-kick]'); if(k){ send({t:'kick',id:k.dataset.kick}); return; }
      const a=e.target.closest('[data-act]'); if(a) act(a.dataset.act);
    });
    root.addEventListener('input',e=>{
      if(e.target.id==='vgFilter'){ ui.filter=e.target.value; renderRooms(); }
      else if(e.target.id==='vgCode'){ e.target.value=cleanCode(e.target.value); }
      else if(e.target.dataset&&e.target.dataset.vol){ const p=peers.get(e.target.dataset.vol); if(p){ p.vol=e.target.value/100; if(p.audio) p.audio.volume=p.vol; } }
    });
    root.addEventListener('keydown',e=>{ if(e.target.id==='vgCode'&&e.key==='Enter') $('#vgJoinCode').click(); });
    root.addEventListener('pointerdown',e=>{ if(e.target.dataset&&e.target.dataset.vol) ui.drag=true; });
    window.addEventListener('pointerup',()=>{ if(ui.drag){ ui.drag=false; if(ui.dirty) renderCall(); } });
    $('#vcBar').addEventListener('click',e=>{ const a=e.target.closest('[data-act]'); if(a) act(a.dataset.act); });
    $('#vModal').addEventListener('click',e=>{ if(e.target.id==='vModal'||e.target.closest('[data-vm="close"]')) closeModal(); });
    document.addEventListener('keydown',e=>{ if(e.key==='Escape') closeModal(); });
  }
  function act(a){
    if(a==='mute') toggleMute();
    else if(a==='deaf') toggleDeafen();
    else if(a==='leave') leave();
    else if(a==='open') showView('voice');
    else if(a==='copy'&&room&&room.code){ try{ gv.copy(room.code); }catch(e){} toast(t('v_copied'),'ok'); }
  }

  /* ================= public API (called by app.js) ================= */
  function init(){ bind(); renderMain(); }
  function onView(v){
    if(v==='voice'&&!started){ started=true; connect(); }
    if(v==='voice'&&ui.mode==='game'&&wsOpen()) send({t:'watch',game:ui.game});
    renderBar();
    if(v==='voice') renderMain();
  }
  function rerender(){ renderMain(); }
  return {init,onView,rerender,inRoom:()=>!!room};
})();
