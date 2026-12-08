'use strict';
/* Christmas theme extras: falling snow (canvas) + twinkling string of lights. */
const XMAS=(()=>{
  const cv=document.getElementById('snow'); const ctx=cv.getContext('2d');
  const still=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  let flakes=[], raf=0, on=false, W=0, H=0, dpr=1, last=0;

  function size(){
    dpr=Math.min(window.devicePixelRatio||1,2); W=innerWidth; H=innerHeight;
    cv.width=W*dpr; cv.height=H*dpr; cv.style.width=W+'px'; cv.style.height=H+'px'; ctx.setTransform(dpr,0,0,dpr,0,0);
    const n=Math.round(Math.min(160,Math.max(70,W*H/9500)));
    while(flakes.length<n) flakes.push(make(true));
    flakes.length=n;
  }
  function make(anywhere){
    const r=Math.random()*2.6+.8;
    return {x:Math.random()*W, y:anywhere?Math.random()*H:-8, r:r, v:r*14+10, a:Math.random()*.5+.35, ph:Math.random()*6.28, sw:Math.random()*.9+.3};
  }
  function draw(ts){
    raf=requestAnimationFrame(draw);
    const dt=Math.min((ts-last)/1000||0.016,.05); last=ts;
    ctx.clearRect(0,0,W,H);
    for(const f of flakes){
      f.y+=f.v*dt; f.ph+=dt*f.sw; f.x+=Math.sin(f.ph)*22*dt+6*dt;
      if(f.y>H+6){ Object.assign(f,make(false)); f.x=Math.random()*W; }
      if(f.x>W+6) f.x=-6;
      ctx.beginPath(); ctx.arc(f.x,f.y,f.r,0,6.283);
      ctx.fillStyle='rgba(255,255,255,'+f.a+')'; ctx.shadowColor='rgba(255,255,255,.8)'; ctx.shadowBlur=f.r*2.2; ctx.fill();
    }
  }
  function paintStatic(){ ctx.clearRect(0,0,W,H); for(const f of flakes){ ctx.beginPath(); ctx.arc(f.x,f.y,f.r,0,6.283); ctx.fillStyle='rgba(255,255,255,'+f.a+')'; ctx.fill(); } }

  /* professional garland: sagging wire in swags, glass bulbs hanging from sockets */
  const COLS=['#ff3b4e','#ffc83d','#35e08a','#3fa7ff','#ff6ad5'];
  function lights(){
    const box=document.getElementById('lights'); if(!box) return;
    const W=box.clientWidth||innerWidth; if(box.dataset.w===String(W)) return; box.dataset.w=String(W);
    const swagW=Math.max(120,Math.min(190,W/Math.round(W/165))), n=Math.max(1,Math.round(W/swagW)), sw=W/n, sag=15, per=W<860?3:4;
    let wire='', bulbs='', k=0;
    for(let i=0;i<n;i++){
      const x0=i*sw, x1=x0+sw, xm=x0+sw/2, cy=3+sag*2;
      wire+='M'+x0.toFixed(1)+' 3Q'+xm.toFixed(1)+' '+cy+' '+x1.toFixed(1)+' 3';
      for(let j=0;j<per;j++){
        const t=(j+.5)/per, x=x0+sw*t, y=3+2*t*(1-t)*(cy-3);
        const slope=2*(1-2*t)*(cy-3)/sw, ang=Math.atan(slope)*57.3;
        const c=COLS[k%COLS.length], d=((k*0.53)%3.6).toFixed(2); k++;
        bulbs+='<b style="left:'+x.toFixed(1)+'px;top:'+y.toFixed(1)+'px;--c:'+c+';--d:'+d+'s;--r:'+(-ang*0.6).toFixed(1)+'deg"><i></i></b>';
      }
    }
    box.innerHTML='<svg class="wire" width="'+W+'" height="'+(sag*2+8)+'" viewBox="0 0 '+W+' '+(sag*2+8)+'" preserveAspectRatio="none" aria-hidden="true"><path d="'+wire+'" fill="none" stroke="#1d3d2b" stroke-width="3.4" stroke-linecap="round"/><path d="'+wire+'" fill="none" stroke="#4f9a6b" stroke-width="1.3" stroke-linecap="round" opacity=".85"/></svg>'+bulbs;
  }

  function set(v){
    if(v===on) return; on=v; if(v) lights();
    document.documentElement.classList.toggle('xmas-on',v);
    if(v){ size(); if(still) paintStatic(); else { last=performance.now(); raf=requestAnimationFrame(draw); } }
    else { cancelAnimationFrame(raf); raf=0; ctx.clearRect(0,0,W,H); }
  }
  let rz=0; addEventListener('resize',()=>{ if(on){ size(); if(still) paintStatic(); clearTimeout(rz); rz=setTimeout(lights,120); } });
  document.addEventListener('visibilitychange',()=>{ if(!on||still) return; if(document.hidden){ cancelAnimationFrame(raf); raf=0; } else if(!raf){ last=performance.now(); raf=requestAnimationFrame(draw); } });
  return {set};
})();
