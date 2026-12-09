'use strict';
/* AxForge — screen sharing (1.7): the sharer picks a screen / window, the stream is sent over the same WebRTC links as the voice
   to EVERYONE in the room, and every member sees it in a viewer panel above the tiles (fullscreen, volume, hide, switch between sharers).
   Wiring (voice.js):  SHARE.init(ctx)  ·  SHARE.mount()  ·  SHARE.remoteOn(id,name,stream)  ·  SHARE.remoteOff(id)  ·  SHARE.setDeaf(bool)  ·  SHARE.reset()
   ctx = { open, close, inRoom, name(id), onStart(stream), onStop(), sink(el), changed() }
   Main-process side: main/main.js (share:sources, share:pick, setDisplayMediaRequestHandler).                                                    */
const SHARE=(()=>{
  const $=s=>document.querySelector(s);
  let ctx=null, stream=null, aTrack=null, busy=false, deaf=false;
  const views=new Map();                       // key ('me' or a peer id) -> {key,name,stream,local,video,vol,muted}
  let sel=null, hidden=false;
  /* quality presets: shown in the picker, applied to the capture and to the sender bitrate (voice.js asks SHARE.quality()) */
  const QS={smooth:{id:'smooth',h:720,w:1280,fps:30,br:2500000,l:'720p · 30fps'},balanced:{id:'balanced',h:1080,w:1920,fps:30,br:4500000,l:'1080p · 30fps'},ultra:{id:'ultra',h:1080,w:1920,fps:60,br:8000000,l:'1080p · 60fps'}};
  let qid='ultra'; try{ const v=localStorage.getItem('axf_shq'); if(QS[v]) qid=v; }catch(e){}
  const quality=()=>QS[qid];
  const setQ=id=>{ if(!QS[id]) return; qid=id; try{ localStorage.setItem('axf_shq',id); }catch(e){} };
  const L=(ar,en)=>(typeof lang!=='undefined'&&lang==='ar')?ar:en;
  const QN={smooth:[L('سلس','Smooth'),L('للنت الضعيف','Weak connection')],balanced:[L('متوازن','Balanced'),L('وضوح عالٍ بثبات','Sharp and steady')],ultra:[L('فائق','Ultra'),L('الأفضل للألعاب','Best for games')]};

  function init(c){ ctx=c; }
  const changed=()=>{ try{ ctx&&ctx.changed&&ctx.changed(); }catch(e){} };      // the room tiles show a LIVE badge on whoever is sharing
  const active=()=>!!stream;
  const mediaStream=()=>stream;
  const has=k=>views.has(k);
  const toggle=()=>{ if(stream) stop(); else start(); };

  /* ---------- 1) pick what to share ---------- */
  async function start(){
    if(stream||busy||!ctx||!ctx.inRoom()) return;
    busy=true;
    let list=[]; try{ list=await gv.share.sources(); }catch(e){}
    busy=false;
    if(!list.length){ toast(t('sh_none'),'bad'); return; }
    let n=0;
    const card=x=>'<button class="sh-src" data-sid="'+esc(x.id)+'"><span class="sh-th">'+(x.thumb?'<img alt="" src="'+x.thumb+'">':ic('screen'))+'</span><b>'+esc(x.screen?t('sh_screen_n',{n:++n}):x.name)+'</b></button>';
    const screens=list.filter(x=>x.screen), wins=list.filter(x=>!x.screen);
    ctx.open('<h3>'+ic('screen')+esc(t('sh_title'))+'</h3><p class="vm-p">'+esc(t('sh_pick'))+'</p>'
      +(screens.length?'<div class="sh-sec">'+esc(t('sh_screens'))+'</div><div class="sh-grid">'+screens.map(card).join('')+'</div>':'')
      +(wins.length?'<div class="sh-sec">'+esc(t('sh_windows'))+'</div><div class="sh-grid">'+wins.map(card).join('')+'</div>':'')
      +'<div class="sh-sec">'+esc(t('sh_q'))+'</div><div class="sh-qs">'+Object.keys(QS).map(k=>'<button type="button" class="sh-qb'+(k===qid?' on':'')+'" data-q="'+k+'"><b>'+esc(QN[k][0])+'</b><span>'+QS[k].l+'</span><small>'+esc(QN[k][1])+'</small></button>').join('')+'</div>'
      +'<label class="sh-opt"><input type="checkbox" id="shAudChk"><span><b id="shAudT"></b><small id="shAudH"></small></span></label>'
      +'<div class="vm-foot"><button class="btn ghost" data-vm="close">'+esc(t('v_cancel'))+'</button><button class="btn pri" id="shGo" disabled>'+ic('screen')+esc(t('sh_go'))+'</button></div>',()=>{
        const body=$('#vModalBody'), chk=$('#shAudChk'), ttl=$('#shAudT'), hint=$('#shAudH'), go=$('#shGo');
        let sid=null;
        const choose=id=>{
          sid=id; body.querySelectorAll('[data-sid]').forEach(b=>b.classList.toggle('on',b.dataset.sid===id));
          const src=list.find(x=>x.id===id), win=!!(src&&!src.screen);
          ttl.textContent=t(win?'sh_aud_win':'sh_aud_scr'); hint.textContent=t(win?'sh_aud_win_h':'sh_aud_scr_h'); go.disabled=!src;
        };
        const go1=()=>{ if(!sid) return; body.removeEventListener('click',h); body.removeEventListener('dblclick',dh); pick(sid,!!chk.checked); };
        const h=e=>{ const qb=e.target.closest('[data-q]'); if(qb){ setQ(qb.dataset.q); body.querySelectorAll('[data-q]').forEach(x=>x.classList.toggle('on',x===qb)); return; } const b=e.target.closest('[data-sid]'); if(b){ choose(b.dataset.sid); return; } if(e.target.closest('#shGo')) go1(); };
        const dh=e=>{ if(e.target.closest('[data-sid]')) go1(); };
        body.addEventListener('click',h); body.addEventListener('dblclick',dh);
        choose((screens[0]||wins[0]).id);
        return ()=>{ body.removeEventListener('click',h); body.removeEventListener('dblclick',dh); };
      });
  }

  /* ---------- 2) capture ---------- */
  async function pick(id,withAudio){
    ctx.close();
    if(busy) return; busy=true;
    try{
      await gv.share.pick(id);
      const s=await navigator.mediaDevices.getDisplayMedia({video:{width:{ideal:QS[qid].w,max:QS[qid].w},height:{ideal:QS[qid].h,max:QS[qid].h},frameRate:{ideal:QS[qid].fps,max:QS[qid].fps}},audio:!!withAudio});
      begin(s);
      if(withAudio&&!s.getAudioTracks().length) toast(t('sh_aud_fail'),'bad');
    }catch(e){ toast(t('sh_err'),'bad'); }
    finally{ busy=false; }
  }
  function begin(s){
    if(!ctx.inRoom()){ s.getTracks().forEach(x=>x.stop()); return; }
    if(stream) stop(true);
    stream=s; aTrack=s.getAudioTracks()[0]||null;
    const v=s.getVideoTracks()[0];
    if(v){ try{ v.contentHint='motion'; }catch(e){} v.addEventListener('ended',()=>stop()); }
    addView('me',ctx.name('me'),s,true);
    sel='me'; hidden=false;
    render(); SFX.play('on'); toast(t('sh_started'),'ok');
    try{ ctx.onStart(s); }catch(e){}                       // voice.js adds the tracks to every connection in the room
  }

  /* ---------- 3) what the room sees ---------- */
  function addView(key,name,s,local){
    let e=views.get(key);
    if(e&&e.stream===s){ e.name=name; return e; }
    if(e) dropView(key,true);
    const v=document.createElement('video');
    v.autoplay=true; v.playsInline=true; v.muted=!!local; v.setAttribute('playsinline','');
    e={key,name,stream:s,local:!!local,video:v,vol:1,muted:false};
    v.srcObject=s;
    if(!local){ try{ ctx.sink&&ctx.sink(v); }catch(err){} v.muted=deaf; }
    v.play().catch(()=>{ if(!local){ v.muted=true; v.play().catch(()=>{}); } });    // autoplay blocked: at least show the picture
    views.set(key,e); return e;
  }
  function dropView(key,quiet){
    const e=views.get(key); if(!e) return;
    try{ e.video.pause(); e.video.srcObject=null; e.video.remove(); }catch(err){}
    views.delete(key);
    if(sel===key) sel=null;
    if(!quiet) render();
  }
  function remoteOn(id,name,s){
    const was=views.has(id)&&views.get(id).stream===s;
    addView(id,name,s,false);
    if(!was){
      if(!sel||sel==='me') sel=id;
      hidden=false;
      toast(t('sh_x_started',{n:name}),'',false); SFX.play('on');
    }
    render(); changed();
  }
  function remoteOff(id){
    const e=views.get(id); if(!e) return;
    const nm=e.name;
    dropView(id,true); render(); changed();
    toast(t('sh_x_stopped',{n:nm}),'',false); SFX.play('off');
  }
  function setDeaf(v){
    deaf=!!v;
    views.forEach(e=>{ if(!e.local) e.video.muted=deaf||e.muted; });
    render();
  }
  function reset(){ [...views.keys()].forEach(k=>dropView(k,true)); sel=null; hidden=false; render(); }

  /* ---------- 4) the panel (lives in #vcShare, built by voice.js; the <video> elements are kept alive between renders) ---------- */
  function mount(){ render(); }
  function pickSel(){
    if(sel&&views.has(sel)) return views.get(sel);
    const remote=[...views.values()].find(x=>!x.local);
    const e=remote||views.get('me')||null; sel=e?e.key:null; return e;
  }
  function render(){
    mark();
    const host=$('#vcShare'); if(!host) return;
    const vc=host.closest('.vcall'); if(vc) vc.classList.toggle('has-share',views.size>0);
    if(!views.size){ if(document.fullscreenElement===host){ try{ document.exitFullscreen(); }catch(e){} } host.classList.add('hidden'); host.innerHTML=''; return; }
    host.classList.remove('hidden');
    const cur=pickSel(), all=[...views.values()];
    if(hidden){
      views.forEach(e=>{ try{ e.video.remove(); }catch(err){} });
      host.innerHTML='<div class="shs-chip"><i class="sh-live"></i><div class="grow"><b>'+esc(all.length>1?t('sh_n_live',{n:all.length}):(cur.local?t('sh_live_you'):t('sh_of',{n:cur.name})))+'</b></div>'
        +'<button class="shs-b acc" data-sh="show">'+ic('screen')+esc(t('sh_show'))+'</button></div>';
      return;
    }
    const self=cur.local&&all.length===1;
    const aud=cur.stream.getAudioTracks().length>0;
    let bar='<div class="shs-who"><i class="sh-live"></i><div class="grow"><b>'+esc(cur.local?t('sh_live_you'):t('sh_of',{n:cur.name}))+'</b><small>'+esc(cur.local?t('sh_live_you_s')+' · '+liveInfo(cur):(aud?t('sh_hint_aud'):t('sh_noaudio')))+'</small></div></div>';
    bar+='<div class="shs-ctl">';
    if(cur.local){
      bar+='<button class="shs-b'+(aTrack&&!aTrack.enabled?' off':'')+'" data-sh="amute"'+(aTrack?'':' disabled')+'>'+(aTrack?ic(aTrack.enabled?'volx':'vol')+esc(t(aTrack.enabled?'sh_mute':'sh_unmute')):ic('volx')+esc(t('sh_noaudio')))+'</button>';
      bar+='<button class="shs-b bad" data-sh="stop">'+ic('close')+esc(t('sh_stop'))+'</button>';
    } else {
      if(aud) bar+='<label class="shs-vol" title="'+esc(t('sh_vol'))+'"><button class="shs-ib'+(cur.muted||deaf?' off':'')+'" data-sh="vmute" title="'+esc(cur.muted?t('sh_unmute'):t('sh_mute'))+'">'+ic(cur.muted||deaf?'volx':'vol')+'</button><input type="range" min="0" max="100" value="'+Math.round(cur.vol*100)+'" data-shvol="1"></label>';
    }
    bar+='<button class="shs-b'+(fsOn()?' acc':'')+'" data-sh="fs">'+ic('expand')+esc(t(fsOn()?'sh_fs_exit':'sh_fs'))+'</button>';
    if(!fsOn()) bar+='<button class="shs-b" data-sh="hide">'+esc(t('sh_hide'))+'</button>';
    bar+='</div>';
    const tabs=all.length>1?'<div class="shs-tabs">'+all.map(e=>'<button class="shs-tab'+(e===cur?' on':'')+'" data-sh="tab" data-k="'+esc(e.key)+'"><i class="sh-live"></i>'+esc(e.local?t('v_you'):e.name)+'</button>').join('')+'</div>':'';
    host.innerHTML='<div class="shs'+(self?' self':'')+'"><div class="shs-v" id="shsV"></div><div class="shs-bar">'+bar+'</div>'+tabs+'</div>';
    const slot=$('#shsV');
    views.forEach(e=>{ if(e!==cur){ try{ e.video.remove(); }catch(err){} } });
    slot.appendChild(cur.video);
    if(cur.local){ const tg=document.createElement('span'); tg.className='shs-tag'; tg.innerHTML=ic('screen')+esc(t('sh_preview')); slot.appendChild(tg); }
    cur.video.play().catch(()=>{});
  }
  function liveInfo(e){ try{ const st=e.stream.getVideoTracks()[0].getSettings(); return (st.height?st.height+'p':QS[qid].l)+(st.frameRate?' · '+Math.round(st.frameRate)+'fps':''); }catch(err){ return QS[qid].l; } }
  function mark(){ document.querySelectorAll('[data-act="share"]').forEach(b=>b.classList.toggle('on',!!stream)); }

  /* ---------- panel events (delegated, bound once) ---------- */
  document.addEventListener('click',e=>{
    const b=e.target.closest&&e.target.closest('#vcShare [data-sh]'); if(!b) return;
    const k=b.dataset.sh, cur=pickSel();
    if(k==='stop') stop();
    else if(k==='amute'){ if(aTrack){ aTrack.enabled=!aTrack.enabled; SFX.play(aTrack.enabled?'on':'off'); render(); } }
    else if(k==='vmute'){ if(cur){ cur.muted=!cur.muted; cur.video.muted=deaf||cur.muted; render(); } }
    else if(k==='fs') fullscreen();
    else if(k==='hide'){ hidden=true; render(); }
    else if(k==='show'){ hidden=false; render(); }
    else if(k==='tab'){ if(views.has(b.dataset.k)){ sel=b.dataset.k; render(); } }
  });
  document.addEventListener('input',e=>{
    if(!e.target.dataset||!e.target.dataset.shvol) return;
    const cur=pickSel(); if(!cur) return;
    cur.vol=e.target.value/100; cur.video.volume=cur.vol;
  });
  document.addEventListener('dblclick',e=>{ if(e.target.closest&&e.target.closest('#shsV video')) fullscreen(); });
  const fsOn=()=>{ const h=$('#vcShare'); return !!(h&&document.fullscreenElement===h); };
  function fullscreen(){ const h=$('#vcShare'); if(!h) return; try{ if(document.fullscreenElement) document.exitFullscreen(); else h.requestFullscreen({navigationUI:'hide'}); }catch(err){} }
  let idleT=null;
  function wake(){ const h=$('#vcShare'); if(!h) return; h.classList.remove('idle'); clearTimeout(idleT); if(fsOn()) idleT=setTimeout(()=>h.classList.add('idle'),2600); }
  document.addEventListener('fullscreenchange',()=>{ const h=$('#vcShare'); if(h) h.classList.toggle('fs',fsOn()); wake(); render(); });
  document.addEventListener('mousemove',()=>{ if(fsOn()) wake(); });
  document.addEventListener('keydown',e=>{ if((e.key==='f'||e.key==='F')&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&views.size&&!/^(INPUT|TEXTAREA|SELECT)$/.test((e.target&&e.target.tagName)||'')){ fullscreen(); } });

  /* ---------- stop ---------- */
  function stop(quiet){
    const was=!!stream;
    if(stream){ try{ stream.getTracks().forEach(x=>{ x.onended=null; x.stop(); }); }catch(e){} }
    stream=null; aTrack=null;
    dropView('me',true);
    if(was){ try{ ctx.onStop(); }catch(e){} }
    render();
    if(was&&!quiet){ SFX.play('off'); toast(t('sh_stopped')); }
  }

  return {init,toggle,start,stop,active,quality,stream:mediaStream,has,mount,render,remoteOn,remoteOff,setDeaf,reset,_begin:begin};
})();
