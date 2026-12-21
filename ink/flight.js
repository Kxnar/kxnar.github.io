// Fly the Ink link itself so the landing spot never leaves an invisible target.
// Coordinates are the position of the nib, in viewport pixels.
(() => {
  'use strict';
  const term=document.getElementById('term');
  const quill=document.getElementById('enter-ink');
  const feather=quill.querySelector('.quill');
  const scroll=document.getElementById('scroll');
  const trail=document.createElement('canvas');
  trail.id='quill-trail';
  trail.setAttribute('aria-hidden','true');
  term.prepend(trail);
  const ctx=trail.getContext('2d');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const pointer={x:-500,y:-500,at:0};
  let animation,timer,home,size,points,started,elapsed,previous,lap=0,pressed=false,hovered=false,dark=true;
  let dirty={x0:0,y0:0,x1:0,y1:0,valid:false};
  const motes=[];
  const stroke=[];
  const trailLife=720;
  let tick=0;
  const starCos=new Float64Array(8),starSin=new Float64Array(8);
  for(let j=0;j<8;j++){
    const a=j*Math.PI/4,m=j%2?.25:1;
    starCos[j]=Math.cos(a)*m;starSin[j]=Math.sin(a)*m;
  }

  // Soft, looping paths through the open part of the window. The controls
  // beneath it are kept clear even when the terminal is quite short.
  function course(){
    const box=quill.offsetParent.getBoundingClientRect();
    size=quill.offsetWidth;
    home={x:box.left+quill.offsetLeft+size*.08,y:box.top+quill.offsetTop+size*.93};
    const area=scroll.getBoundingClientRect();
    const reach=Math.max(size,Math.min(innerWidth*.19,88));
    const left=area.left+18,top=area.top+reach;
    const w=area.width-reach-44,h=area.height-reach-32;
    const loop=lap%2===0?
      [[.7,.04],[.45,.12],[.32,.39],[.18,.49],[.06,.27],[.04,.52],[.25,.88],[.52,.78],[.67,.57],[.82,.84],[.94,.6],[.85,.3]]:
      [[.88,.28],[.84,.71],[.61,.89],[.4,.7],[.24,.81],[.06,.59],[.19,.33],[.43,.5],[.57,.31],[.42,.1],[.25,.16],[.53,.03]];
    return [home,...loop.map(([x,y])=>({x:left+w*x,y:top+h*y})),home];
  }
  function spline(t){
    const n=points.length-1;
    const i=Math.min(n-1,Math.floor(t*n)),u=t*n-i;
    const [a,b,c,d]=[-1,0,1,2].map(j=>points[Math.min(n,Math.max(0,i+j))]);
    const value=(a,b,c,d)=>b+.5*u*(c-a+u*(2*a-5*b+4*c-d+u*(3*(b-c)+d-a)));
    return {x:value(a.x,b.x,c.x,d.x),y:value(a.y,b.y,c.y,d.y)};
  }

  function dust(x,y,now,writing){
    if(dirty.valid){
      ctx.clearRect(dirty.x0,dirty.y0,dirty.x1-dirty.x0,dirty.y1-dirty.y0);
      dirty.valid=false;
    }
    if(writing){
      stroke.push({x,y,now});
      if((++tick&1)===0){
        motes.push({x,y,now,vx:Math.random()*44-22,vy:Math.random()*44+8,
          r:Math.random()<.2?Math.random()*3.5+2.8:Math.random()*1.6+.6,life:700+Math.random()*700});
      }
    }
    while(stroke.length && now-stroke[0].now>trailLife)stroke.shift();
    let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
    const expand=(px,py,pad)=>{
      if(px-pad<minX)minX=px-pad;
      if(py-pad<minY)minY=py-pad;
      if(px+pad>maxX)maxX=px+pad;
      if(py+pad>maxY)maxY=py+pad;
    };
    const n=stroke.length;
    if(n>1){
      ctx.strokeStyle=dark?'#ffd883':'#a6592a';
      const bands=4;
      for(let b=0;b<bands;b++){
        const i0=Math.max(1,Math.floor(b*(n-1)/bands)+1);
        const i1=Math.floor((b+1)*(n-1)/bands)+1;
        if(i0>=i1)continue;
        const mid=stroke[(i0+i1)>>1];
        const strength=Math.max(0,1-(now-mid.now)/trailLife);
        ctx.globalAlpha=strength*.84;
        ctx.lineWidth=.35+1.8*strength;
        ctx.beginPath();
        const first=stroke[i0-1];
        ctx.moveTo(first.x,first.y);
        expand(first.x,first.y,4);
        for(let i=i0;i<i1;i++){
          const p=stroke[i];
          ctx.lineTo(p.x,p.y);
          expand(p.x,p.y,4);
        }
        ctx.stroke();
      }
    }
    for(let i=motes.length-1;i>=0;i--){
      const s=motes[i],f=(now-s.now)/s.life;
      if(f>=1){motes.splice(i,1);continue}
      const xx=s.x+f*s.vx,yy=s.y+f*s.vy;
      const radius=s.r*(1-f*.75);
      expand(xx,yy,radius+2);
      ctx.globalAlpha=(1-f)*(.8+.2*Math.sin(f*20));
      ctx.fillStyle=dark ? (i%3?'#ffdf93':'#deb065') : (i%3?'#ad5b24':'#843c60');
      if(s.r<3)ctx.fillRect(xx,yy,radius,radius);
      else{
        ctx.beginPath();
        ctx.moveTo(xx+starCos[0]*radius,yy+starSin[0]*radius);
        for(let j=1;j<8;j++)ctx.lineTo(xx+starCos[j]*radius,yy+starSin[j]*radius);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.globalAlpha=1;
    if(minX<maxX){
      dirty.x0=Math.max(0,Math.floor(minX));
      dirty.y0=Math.max(0,Math.floor(minY));
      dirty.x1=Math.min(innerWidth,Math.ceil(maxX));
      dirty.y1=Math.min(innerHeight,Math.ceil(maxY));
      dirty.valid=true;
    }
  }
  function glide(now){
    animation=requestAnimationFrame(glide);
    if(now-previous<33)return;
    const dt=Math.min(60,now-previous);
    previous=now;
    const t=Math.min(1,elapsed/(innerWidth<720?11800:15600));
    const eased=t-Math.sin(t*Math.PI*2)*.047;
    const f=spline(eased);
    const lift=Math.min(1,t*12,(1-t)*12);
    const bob=Math.sin(elapsed*.004)*lift;
    const x=f.x,y=f.y+bob*6;
    const scale=1+lift*(Math.max(1,Math.min(innerWidth*.19,88)/size)-1);
    // Estimate feather centre without forcing layout via getBoundingClientRect().
    const distance=Math.hypot(x+size*scale*.42-pointer.x,y-size*scale*.43-pointer.y);
    const close=now-pointer.at<2000 ? Math.max(0,Math.min(1,(distance-48)/90)) : 1;
    const over=hovered&&now-pointer.at<2400;
    const pace=pressed||over||document.activeElement===quill ? 0 : close;
    elapsed+=dt*pace;
    const tilt=(Math.sin(elapsed*.00164)*17+bob*5)*lift;
    quill.style.transform=`translate3d(${(x-home.x).toFixed(1)}px,${(y-home.y).toFixed(1)}px,0) rotate(${tilt.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
    dust(x,y,now,pace>.1);
    if(t>=1){
      lap++;
      elapsed=0;
      points=course();
    }
  }
  function onMove(event){
    pointer.x=event.clientX;pointer.y=event.clientY;pointer.at=performance.now();
  }
  function dock(){
    cancelAnimationFrame(animation);
    clearTimeout(timer);
    if(started)document.removeEventListener('pointermove',onMove);
    started=false;
    hovered=false;
    dirty.valid=false;
    motes.length=stroke.length=0;
    trail.width=trail.height=1;
    quill.classList.remove('flying');
    quill.style.translate=quill.style.transform='';
  }
  function launch(){
    if(started||reduced.matches||document.hidden||document.documentElement.dataset.design==='ink'||
      term.dataset.page==='games'||scroll.clientHeight<180||document.querySelector('dialog[open]')||
      document.activeElement===document.getElementById('cmd'))return;
    if(pressed||document.activeElement===quill){
      timer=setTimeout(launch,800);
      return;
    }
    started=true;
    dark=document.documentElement.dataset.theme==='dark';
    trail.width=Math.round(innerWidth);trail.height=Math.round(innerHeight);
    ctx.setTransform(1,0,0,1,0,0);
    points=course();
    previous=performance.now();elapsed=0;
    quill.classList.add('flying');
    document.addEventListener('pointermove',onMove,{passive:true});
    animation=requestAnimationFrame(glide);
  }
  function restart(){
    dock();
    if(document.documentElement.dataset.design==='ink'||document.hidden)return;
    timer=setTimeout(launch,360);
  }
  feather.addEventListener('pointerenter',()=>{hovered=true});
  feather.addEventListener('pointerleave',()=>{hovered=false});
  quill.addEventListener('pointerdown',()=>{pressed=true});
  for(const event of ['pointerup','pointercancel','blur'])window.addEventListener(event,()=>{pressed=false});
  document.getElementById('cmd').addEventListener('focus',dock);
  document.getElementById('cmd').addEventListener('blur',restart);
  window.addEventListener('resize',restart);
  reduced.addEventListener('change',restart);
  document.addEventListener('visibilitychange',restart);
  const changes=new MutationObserver(records=>{
    dark=document.documentElement.dataset.theme==='dark';
    if(records.some(r=>r.attributeName!=='data-theme'))restart();
  });
  changes.observe(document.documentElement,{attributes:true,attributeFilter:['data-design','data-theme']});
  changes.observe(term,{attributes:true,attributeFilter:['data-page']});
  changes.observe(document.getElementById('astral'),{attributes:true,attributeFilter:['open']});
  restart();
})();
