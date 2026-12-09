/* AxForge — Pro Chat (الدردشة الاحترافية): text chat inside a voice room.
   Messages travel PEER-TO-PEER over the same WebRTC connection as the voice (an encrypted data channel):
   no server stores or sees them, they vanish when you leave the room. If a data channel is not open yet for
   someone, the message is relayed through the room's signalling path instead (so it still arrives).
   Wired by voice.js:  CHAT.init(ctx)  ·  CHAT.attach(peer, dc?)  ·  CHAT.reset()  ·  CHAT.sys(kind, name)  ·  CHAT.onSignal(from, obj)
   Uses the globals of app.js ($, esc, ic, t, toast, SFX, lang). */
const CHAT=(()=>{
  const MAX_LEN=500, MAX_MSGS=300, GROUP_MS=120000, TYPING_MS=3500;
  const EMOJI=['😀','😂','🤣','😍','😎','🤩','😅','😭','😡','🥶','🤝','👍','👎','👏','🙏','💪','🔥','❤️','💔','⭐','🎮','🏆','💀','👀','✅','❌','🎯','🚀','⚡','🎉','😴','🤔'];
  const REACT=['👍','❤️','😂','🔥','😮'];
  let ctx=null;                                       // {me(), id(), room(), peers(), cfg(), setCfg(), relay(to,obj), canTalk()}
  let msgs=[], open=false, unread=0, typers=new Map(), lastTyping=0, ratePast=[], inRate=new Map();
  let emojiOn=false, draft='', stickBottom=true;

  const uid=()=>Math.random().toString(36).slice(2,10);
  const hueOf=s=>{ let h=0; for(const ch of String(s)) h=(h*31+ch.codePointAt(0))%360; return h; };
  const ini=n=>Array.from(String(n||'?').trim()).slice(0,2).join('').toUpperCase()||'?';
  const clock=ts=>{ const d=new Date(ts); return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'); };
  const soundOn=()=>{ try{ return ctx.cfg().chatSound!==false; }catch(e){ return true; } };
  const $c=sel=>document.querySelector(sel);

  function init(c){ ctx=c; }
  function reset(){ msgs=[]; unread=0; typers.clear(); ratePast=[]; inRate.clear(); open=false; emojiOn=false; draft=''; badge(); }

  /* ---------- sending / receiving ---------- */
  function wire(p,dc){
    if(!dc) return;
    p.dc=dc;
    dc.onmessage=e=>{ if(typeof e.data==='string'&&e.data.length<4000) onRaw(p.id,e.data); };
    dc.onopen=()=>{ render(); };
    dc.onclose=()=>{ if(p.dc===dc) p.dc=null; };
  }
  function attach(p,dc){
    if(dc){ wire(p,dc); return; }
    try{ wire(p,p.pc.createDataChannel('chat',{ordered:true})); }catch(e){}
  }
  function listen(p){ try{ p.pc.ondatachannel=e=>{ if(e.channel&&e.channel.label==='chat') wire(p,e.channel); }; }catch(e){} }

  function broadcast(o){
    if(!ctx) return 0; let n=0; const raw=JSON.stringify(o);
    ctx.peers().forEach(p=>{
      if(p.dc&&p.dc.readyState==='open'){ try{ p.dc.send(raw); n++; return; }catch(e){} }
      try{ ctx.relay(p.id,o); n++; }catch(e){}
    });
    return n;
  }
  function onSignal(from,o){ onRaw(from,JSON.stringify(o)); }                       // relayed fallback arrives as an object
  function onRaw(from,raw){
    let o; try{ o=JSON.parse(raw); }catch(e){ return; }
    if(!o||typeof o!=='object') return;
    const p=ctx&&ctx.peers().find(x=>x.id===from); if(!p) return;
    const now=Date.now(), r=(inRate.get(from)||[]).filter(x=>now-x<3000); r.push(now); inRate.set(from,r);
    if(r.length>10) return;                                                          // flood protection
    if(o.k==='m'){
      const txt=clean(o.x); if(!txt||typeof o.i!=='string'||o.i.length>24) return;
      if(msgs.some(m=>m.id===o.i)) return;
      typers.delete(from);
      push({id:o.i,from,name:p.name,txt,ts:now,rx:{}});
      if(!(open&&isVisible())){ unread++; badge(); }
      if(soundOn()){ try{ SFX.play(mentions(txt)?'toast':'tick'); }catch(e){} }
    } else if(o.k==='ty'){
      typers.set(from,now+TYPING_MS); setTimeout(typingUi,TYPING_MS+50); typingUi();
    } else if(o.k==='r'){
      if(typeof o.m!=='string'||REACT.indexOf(o.e)<0) return;
      toggleReact(o.m,o.e,p.name,false);
    }
  }
  const clean=s=>String(s==null?'':s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u202A-\u202E\u2066-\u2069]/g,'').replace(/\n{3,}/g,'\n\n').trim().slice(0,MAX_LEN);
  const mentions=txt=>{ const me=(ctx&&ctx.me()||'').toLowerCase(); return !!me&&txt.toLowerCase().split(/\s+/).some(w=>w==='@'+me); };

  function send(txt){
    txt=clean(txt); if(!txt) return false;
    const now=Date.now(); ratePast=ratePast.filter(x=>now-x<4000);
    if(ratePast.length>=6){ toast(t('chat_limit'),'bad'); return false; }
    ratePast.push(now);
    const m={id:uid(),from:'me',name:ctx.me(),txt,ts:now,rx:{}};
    lastTyping=0; push(m); broadcast({k:'m',i:m.id,x:txt});
    stickBottom=true; render(); return true;
  }
  function typingPing(){
    const now=Date.now(); if(now-lastTyping<2500) return; lastTyping=now; broadcast({k:'ty'});
  }
  function toggleReact(mid,e,who,mine){
    const m=msgs.find(x=>x.id===mid); if(!m) return;
    const arr=m.rx[e]||(m.rx[e]=[]), i=arr.indexOf(who);
    if(i>=0) arr.splice(i,1); else arr.push(who);
    if(!arr.length) delete m.rx[e];
    if(mine) broadcast({k:'r',m:mid,e});
    render();
  }

  function push(m){ msgs.push(m); if(msgs.length>MAX_MSGS) msgs.splice(0,msgs.length-MAX_MSGS); render(); }
  function sys(kind,name){ if(!ctx) return; push({id:uid(),sys:kind,name,ts:Date.now(),rx:{}}); }
  function isVisible(){ const v=$c('#viewVoice'); return !!v&&!v.classList.contains('hidden'); }

  /* ---------- rendering ---------- */
  function rich(txt){
    const me=(ctx&&ctx.me()||'').toLowerCase();
    return String(txt).split(/(https?:\/\/[^\s<>"']+|@[^\s@]{1,24})/g).map((s,i)=>{
      if(i%2===0) return esc(s).replace(/\n/g,'<br>');
      if(s[0]==='@') return '<span class="cm-men'+(s.slice(1).toLowerCase()===me?' me':'')+'">'+esc(s)+'</span>';
      let u=s, tail=''; const mt=/[.,;:!?)\]]+$/.exec(u); if(mt){ tail=mt[0]; u=u.slice(0,-tail.length); }
      return '<a class="cm-link" href="#" data-url="'+esc(u)+'" title="'+esc(u)+'">'+esc(u.length>46?u.slice(0,44)+'…':u)+'</a>'+esc(tail);
    }).join('');
  }
  function bubbles(){
    if(!msgs.length) return '<div class="cm-empty"><i class="ico">'+ICONS.chat+'</i><b>'+esc(t('chat_empty_h'))+'</b><p>'+esc(t('chat_empty_p'))+'</p></div>';
    let h='', prev=null, day='';
    msgs.forEach(m=>{
      const dk=new Date(m.ts).toDateString();
      if(dk!==day){ day=dk; h+='<div class="cm-day"><span>'+esc(new Date(m.ts).toLocaleDateString(lang==='ar'?'ar':'en',{weekday:'long',day:'numeric',month:'long'}))+'</span></div>'; prev=null; }
      if(m.sys){ h+='<div class="cm-sys">'+esc(t(m.sys==='join'?'chat_joined':'chat_left',{n:m.name}))+' · '+clock(m.ts)+'</div>'; prev=null; return; }
      const mine=m.from==='me', first=!prev||prev.from!==m.from||m.ts-prev.ts>GROUP_MS;
      const rx=Object.keys(m.rx).map(e=>'<button class="cm-rx'+(m.rx[e].indexOf(ctx.me())>=0?' on':'')+'" data-rx="'+esc(m.id)+'|'+e+'" title="'+esc(m.rx[e].join('، '))+'">'+e+'<b>'+m.rx[e].length+'</b></button>').join('');
      h+='<div class="cm-row'+(mine?' mine':'')+(first?' first':'')+(mentions(m.txt)&&!mine?' ping':'')+'" data-mid="'+esc(m.id)+'">'
        +(mine?'':'<div class="cm-av" style="--h:'+hueOf(m.name)+'">'+(first?'<span>'+esc(ini(m.name))+'</span>':'')+'</div>')
        +'<div class="cm-col">'
        +(first?'<div class="cm-meta">'+(mine?'':'<b>'+esc(m.name)+'</b>')+'<time>'+clock(m.ts)+'</time></div>':'')
        +'<div class="cm-bub">'+rich(m.txt)+'<div class="cm-tools">'+REACT.map(e=>'<button data-rx="'+esc(m.id)+'|'+e+'">'+e+'</button>').join('')+'<button data-cpy="'+esc(m.id)+'" title="'+esc(t('chat_copy'))+'">'+ic('copy')+'</button></div></div>'
        +(rx?'<div class="cm-rxs">'+rx+'</div>':'')
        +'</div></div>';
      prev=m;
    });
    return h;
  }
  function typingUi(){
    const el=$c('#cmTyping'); if(!el) return;
    const now=Date.now(), names=[];
    typers.forEach((until,id)=>{ if(until>now){ const p=ctx.peers().find(x=>x.id===id); if(p) names.push(p.name); } else typers.delete(id); });
    el.innerHTML=names.length?'<i class="cm-dots"><i></i><i></i><i></i></i><span>'+esc(names.length===1?t('chat_typing1',{n:names[0]}):t('chat_typingN',{n:names.length}))+'</span>':'';
  }
  function badge(){
    document.querySelectorAll('[data-chatbadge]').forEach(b=>{ b.textContent=unread>9?'9+':String(unread); b.classList.toggle('hidden',!unread); });
  }
  function shell(){
    const el=$c('#vChat'); if(!el) return;
    el.innerHTML='<header class="cm-h"><div class="cm-hi">'+ic('chat')+'</div><div class="grow"><b>'+esc(t('chat_title'))+'</b><small id="cmSub"></small></div>'
      +'<button class="cm-hb'+(soundOn()?'':' off')+'" data-cact="sound" title="'+esc(t('chat_sound'))+'">'+ic('bell')+'</button>'
      +'<button class="cm-hb" data-cact="clear" title="'+esc(t('chat_clear'))+'">'+ic('refresh')+'</button>'
      +'<button class="cm-hb cm-x" data-cact="close" title="'+esc(t('chat_close'))+'">'+ic('close')+'</button></header>'
      +'<div class="cm-list" id="cmList"></div>'
      +'<div class="cm-typing" id="cmTyping"></div>'
      +'<div class="cm-quick" id="cmQuick">'+['chat_q1','chat_q2','chat_q3','chat_q4','chat_q5'].map(k=>'<button data-q="'+k+'">'+esc(t(k))+'</button>').join('')+'</div>'
      +'<div class="cm-emoji hidden" id="cmEmoji">'+EMOJI.map(e=>'<button data-em="'+e+'">'+e+'</button>').join('')+'</div>'
      +'<div class="cm-comp"><button class="cm-eb" data-cact="emoji" title="'+esc(t('chat_emoji'))+'">😊</button>'
      +'<textarea id="cmInput" rows="1" maxlength="'+MAX_LEN+'" spellcheck="false" placeholder="'+esc(t('chat_ph'))+'"></textarea>'
      +'<button class="cm-share'+(ctx&&ctx.sharing&&ctx.sharing()?' on':'')+'" data-cact="share" title="'+esc(t('chat_share'))+'">'+ic('share')+'</button>'
      +'<button class="cm-send" data-cact="send" title="'+esc(t('chat_send'))+'">'+ic('send')+'</button></div>'
      +'<div class="cm-foot"><span>'+esc(t('chat_e2e'))+'</span><span id="cmCnt"></span></div>';
    const inp=$c('#cmInput'); if(inp){ inp.value=draft; autosize(inp); }
    el.dataset.lang=lang;
  }
  function autosize(i){ i.style.height='auto'; i.style.height=Math.min(120,i.scrollHeight)+'px'; }
  function render(){
    const el=$c('#vChat'); if(!el||el.classList.contains('hidden')||!ctx||!ctx.room()) return;
    if(el.dataset.lang!==lang||!$c('#cmList')) shell();
    const list=$c('#cmList'); if(!list) return;
    const near=list.scrollHeight-list.scrollTop-list.clientHeight<80;
    list.innerHTML=bubbles();
    if(stickBottom||near){ list.scrollTop=list.scrollHeight; stickBottom=false; }
    const n=ctx.peers().length+1, sub=$c('#cmSub'); if(sub) sub.textContent=t('chat_sub',{n:n});
    typingUi();
  }

  /* ---------- open / close ---------- */
  function setOpen(v){
    open=!!v; const el=$c('#vChat'), call=$c('#vCall'); if(!el) return;
    el.classList.toggle('hidden',!open); if(call) call.classList.toggle('chat-on',open);
    if(open){ unread=0; badge(); stickBottom=true; render(); const i=$c('#cmInput'); if(i) setTimeout(()=>i.focus(),60); }
    document.querySelectorAll('[data-act="chat"]').forEach(b=>b.classList.toggle('on',open));
  }
  const toggle=()=>setOpen(!open);
  const isOpen=()=>open;
  function afterBuild(){ const el=$c('#vChat'); if(!el) return; if(!open){ open=true; unread=0; stickBottom=true; } el.classList.toggle('hidden',!open); const call=$c('#vCall'); if(call) call.classList.toggle('chat-on',open); if(open) render(); badge(); }
  function unreadCount(){ return unread; }

  /* ---------- delegated events (bound once on document; the chat markup is rebuilt freely) ---------- */
  function sendFromInput(){
    const i=$c('#cmInput'); if(!i) return;
    if(send(i.value)){ i.value=''; draft=''; autosize(i); const c=$c('#cmCnt'); if(c) c.textContent=''; }
    i.focus();
  }
  function bindOnce(){
    document.addEventListener('click',e=>{
      const root=e.target.closest&&e.target.closest('#vChat'); if(!root) return;
      const a=e.target.closest('[data-cact]');
      if(a){
        const k=a.dataset.cact;
        if(k==='send') sendFromInput();
        else if(k==='share'){ try{ ctx.share&&ctx.share(); }catch(err){} }
        else if(k==='close') setOpen(false);
        else if(k==='emoji'){ emojiOn=!emojiOn; const em=$c('#cmEmoji'); if(em) em.classList.toggle('hidden',!emojiOn); }
        else if(k==='sound'){ const v=!soundOn(); ctx.setCfg({chatSound:v}); a.classList.toggle('off',!v); }
        else if(k==='clear'){ msgs=[]; render(); }
        return;
      }
      const em=e.target.closest('[data-em]');
      if(em){ const i=$c('#cmInput'); if(i){ const s=i.selectionStart==null?i.value.length:i.selectionStart; i.value=i.value.slice(0,s)+em.dataset.em+i.value.slice(i.selectionEnd==null?s:i.selectionEnd); i.focus(); const pos=s+em.dataset.em.length; try{ i.setSelectionRange(pos,pos); }catch(err){} draft=i.value; autosize(i); } return; }
      const q=e.target.closest('[data-q]'); if(q){ send(t(q.dataset.q)); return; }
      const rx=e.target.closest('[data-rx]'); if(rx){ const [mid,emo]=rx.dataset.rx.split('|'); toggleReact(mid,emo,ctx.me(),true); return; }
      const cp=e.target.closest('[data-cpy]'); if(cp){ const m=msgs.find(x=>x.id===cp.dataset.cpy); if(m){ try{ gv.copy(m.txt); }catch(err){} toast(t('chat_copied'),'ok'); } return; }
      const ln=e.target.closest('a.cm-link'); if(ln){ e.preventDefault(); const u=ln.dataset.url; if(/^https?:\/\//i.test(u)){ try{ gv.openExternal(u); }catch(err){} } return; }
    });
    document.addEventListener('input',e=>{
      if(e.target.id!=='cmInput') return;
      draft=e.target.value; autosize(e.target);
      const c=$c('#cmCnt'); if(c) c.textContent=draft.length>MAX_LEN-80?draft.length+'/'+MAX_LEN:'';
      if(draft.trim()) typingPing();
    });
    document.addEventListener('keydown',e=>{
      if(e.target.id==='cmInput'&&e.key==='Enter'&&!e.shiftKey&&!e.isComposing){ e.preventDefault(); sendFromInput(); }
    });
  }
  bindOnce();

  return {init,reset,attach,listen,onSignal,sys,setOpen,toggle,isOpen,afterBuild,unreadCount,render,badge};
})();
