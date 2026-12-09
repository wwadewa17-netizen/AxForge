'use strict';
/* Screen share (step 1): pick a screen/window -> a floating preview box that only YOU see, with a button to mute / unmute the shared sound.
   Nothing is sent to other players yet. Main process side: main/main.js (share:sources, share:pick, setDisplayMediaRequestHandler). */
const SHARE=(()=>{
  const $=s=>document.querySelector(s);
  let ctx=null, stream=null, aTrack=null, box=null, busy=false;

  function init(c){ ctx=c; window.addEventListener('resize',()=>clamp()); }
  const active=()=>!!stream;
  const toggle=()=>{ if(stream) stop(); else start(); };

  function mark(){ document.querySelectorAll('[data-cact="share"]').forEach(b=>b.classList.toggle('on',!!stream)); }

  /* ---------- 1) pick what to share ---------- */
  async function start(){
    if(stream||busy||!ctx||!ctx.inRoom()) return;
    busy=true;
    let list=[]; try{ list=await gv.share.sources(); }catch(e){}
    busy=false;
    if(!list.length){ toast(t('sh_none'),'bad'); return; }
    let n=0;
    const card=s=>'<button class="sh-src" data-sid="'+esc(s.id)+'"><span class="sh-th">'+(s.thumb?'<img alt="" src="'+s.thumb+'">':ic('screen'))+'</span><b>'+esc(s.screen?t('sh_screen_n',{n:++n}):s.name)+'</b></button>';
    const screens=list.filter(x=>x.screen), wins=list.filter(x=>!x.screen);
    ctx.open('<h3>'+ic('screen')+esc(t('sh_title'))+'</h3><p class="vm-p">'+esc(t('sh_pick'))+'</p>'
      +(screens.length?'<div class="sh-sec">'+esc(t('sh_screens'))+'</div><div class="sh-grid">'+screens.map(card).join('')+'</div>':'')
      +(wins.length?'<div class="sh-sec">'+esc(t('sh_windows'))+'</div><div class="sh-grid">'+wins.map(card).join('')+'</div>':'')
      +'<div class="vm-foot"><button class="btn ghost" data-vm="close">'+esc(t('v_cancel'))+'</button></div>',()=>{
        const body=$('#vModalBody');
        const h=e=>{ const b=e.target.closest('[data-sid]'); if(b){ body.removeEventListener('click',h); pick(b.dataset.sid); } };
        body.addEventListener('click',h);
        return ()=>body.removeEventListener('click',h);
      });
  }

  /* ---------- 2) capture ---------- */
  async function pick(id){
    ctx.close();
    if(busy) return; busy=true;
    try{
      await gv.share.pick(id);
      const s=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:{ideal:30,max:60}},audio:true});
      begin(s);
    }catch(e){ toast(t('sh_err'),'bad'); }
    finally{ busy=false; }
  }
  function begin(s){
    if(!ctx.inRoom()){ s.getTracks().forEach(x=>x.stop()); return; }
    stream=s; aTrack=s.getAudioTracks()[0]||null;
    const v=s.getVideoTracks()[0]; if(v) v.addEventListener('ended',()=>stop());
    build(); mark(); SFX.play('on'); toast(t('sh_started'),'ok');
  }

  /* ---------- 3) the preview box (only on this device) ---------- */
  function build(){
    removeBox();
    box=document.createElement('div'); box.className='shbox'; box.id='shBox';
    box.innerHTML='<div class="sh-h" id="shHead"><i class="sh-live"></i><div class="grow"><b>'+esc(t('sh_live'))+'</b><small>'+esc(t('sh_only_you'))+'</small></div></div>'
      +'<div class="sh-v"><video id="shVid" autoplay muted playsinline></video><span class="sh-tag hidden" id="shTag">'+ic('volx')+esc(t('sh_muted_tag'))+'</span></div>'
      +'<div class="sh-f"><button class="btn ghost sh-a" id="shAud" data-sh="audio"></button><button class="btn sh-stop" data-sh="stop">'+ic('close')+esc(t('sh_stop'))+'</button></div>';
    document.body.appendChild(box);
    const vid=box.querySelector('#shVid'); vid.srcObject=stream; vid.play().catch(()=>{});     // preview is always muted here: capturing system sound + playing it again would loop
    box.addEventListener('click',e=>{ const b=e.target.closest('[data-sh]'); if(!b) return; if(b.dataset.sh==='stop') stop(); else toggleAudio(); });
    drag(box.querySelector('#shHead'));
    paintAudio();
  }
  function removeBox(){ if(box){ box.remove(); box=null; } }
  function paintAudio(){
    const b=$('#shAud'); if(!b) return;
    if(!aTrack){ b.disabled=true; b.innerHTML=ic('volx')+esc(t('sh_noaudio')); return; }
    const on=aTrack.enabled;
    b.disabled=false; b.classList.toggle('off',!on);
    b.innerHTML=ic(on?'volx':'vol')+esc(t(on?'sh_mute':'sh_unmute'));
    const tag=$('#shTag'); if(tag) tag.classList.toggle('hidden',on);
  }
  function toggleAudio(){ if(!aTrack) return; aTrack.enabled=!aTrack.enabled; SFX.play(aTrack.enabled?'on':'off'); paintAudio(); }

  /* drag the box by its header */
  function drag(h){
    h.addEventListener('pointerdown',e=>{
      if(e.button!==0) return;
      const r=box.getBoundingClientRect(), dx=e.clientX-r.left, dy=e.clientY-r.top;
      box.style.left=r.left+'px'; box.style.top=r.top+'px'; box.style.right=box.style.bottom='auto'; box.classList.add('moving');
      try{ h.setPointerCapture(e.pointerId); }catch(err){}
      const mv=ev=>{ box.style.left=(ev.clientX-dx)+'px'; box.style.top=(ev.clientY-dy)+'px'; clamp(); };
      const up=()=>{ h.removeEventListener('pointermove',mv); h.removeEventListener('pointerup',up); h.removeEventListener('pointercancel',up); box&&box.classList.remove('moving'); };
      h.addEventListener('pointermove',mv); h.addEventListener('pointerup',up); h.addEventListener('pointercancel',up);
    });
  }
  function clamp(){
    if(!box||box.style.left==='') return;
    const r=box.getBoundingClientRect();
    box.style.left=Math.max(0,Math.min(innerWidth-r.width,r.left))+'px';
    box.style.top=Math.max(0,Math.min(innerHeight-r.height,r.top))+'px';
  }

  /* ---------- stop ---------- */
  function stop(quiet){
    const was=!!stream;
    if(stream){ try{ stream.getTracks().forEach(x=>{ x.onended=null; x.stop(); }); }catch(e){} }
    stream=null; aTrack=null; removeBox(); mark();
    if(was&&!quiet){ SFX.play('off'); toast(t('sh_stopped')); }
  }

  return {init,toggle,start,stop,active};
})();
