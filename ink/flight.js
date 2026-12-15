// The feather is part of the real Ink button even while flying.
// Coordinates are the position of the nib, in viewport pixels.
(() => {
  'use strict';
  const term=document.getElementById('term');
  const button=document.getElementById('enter-ink');
  const feather=button.querySelector('.quill');
  const sparks=button.querySelector('.pen-sparks');
  const scroll=document.getElementById('scroll');
  const trail=document.createElement('canvas');
  trail.id='quill-trail';
  trail.setAttribute('aria-hidden','true');
  term.prepend(trail);
  const ctx=trail.getContext('2d');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const pointer={x:-500,y:-500,at:0};
  let animation,timer,home,size,points,started,elapsed,previous,lap=0,pressed=false;
  const motes=[];
  const stroke=[];
  const trailLife=980;

  // Soft, looping paths through the open part of the window. The controls
  // beneath it are kept clear even when the terminal is quite short.
  function course(){
    const box=button.getBoundingClientRect();
    size=feather.offsetWidth;
    home={x:box.left+feather.offsetLeft+size*.08,y:box.top+feather.offsetTop+size*.93};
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
    ctx.clearRect(0,0,innerWidth,innerHeight);
    const dark=document.documentElement.dataset.theme==='dark';
    if(writing){
      stroke.push({x,y,now});
      motes.push({x,y,now,vx:Math.random()*48-24,vy:Math.random()*48+8,
        r:Math.random()<.2?Math.random()*4+3:Math.random()*1.7+.6,life:900+Math.random()*1000});
    }
    while(stroke.length && now-stroke[0].now>trailLife)stroke.shift();
    for(let i=1;i<stroke.length;i++){
      const a=stroke[i-1],b=stroke[i];
      const strength=1-(now-b.now)/trailLife;
      ctx.globalAlpha=strength*.84;
      ctx.lineWidth=.35+1.8*strength;
      ctx.strokeStyle=dark?'#ffd883':'#a6592a';
      ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
    }
    for(let i=motes.length-1;i>=0;i--){
      const s=motes[i],f=(now-s.now)/s.life;
      if(f>=1){motes.splice(i,1);continue}
      const xx=s.x+f*s.vx,yy=s.y+f*s.vy;
      const radius=s.r*(1-f*.75);
      ctx.globalAlpha=(1-f)*(.8+.2*Math.sin(f*20));
      ctx.fillStyle=dark ? (i%3?'#ffdf93':'#deb065') : (i%3?'#ad5b24':'#843c60');
      if(s.r<3)ctx.fillRect(xx,yy,radius,radius);
      else{
        ctx.beginPath();
        for(let j=0;j<8;j++){
          const len=radius*(j%2 ? .25 : 1);
          ctx.lineTo(xx+Math.cos(j*Math.PI/4)*len,yy+Math.sin(j*Math.PI/4)*len);
        }
        ctx.fill();
      }
    }
    ctx.globalAlpha=1;
  }
  function glide(now){
    animation=requestAnimationFrame(glide);
    if(now-previous<16)return;
    const dt=Math.min(50,now-previous);
    previous=now;
    // Approach to catch. A forgotten pointer never traps the feather.
    const box=feather.getBoundingClientRect();
    const distance=Math.hypot(box.x+box.width/2-pointer.x,box.y+box.height/2-pointer.y);
    const close=now-pointer.at<2000 ? Math.max(0,Math.min(1,(distance-48)/90)) : 1;
    const hovered=feather.matches(':hover')&&now-pointer.at<2400;
    const pace=pressed||hovered?0:close;
    elapsed+=dt*pace;
    const t=Math.min(1,elapsed/(innerWidth<720?11800:15600));
    const eased=t-Math.sin(t*Math.PI*2)*.047;
    const f=spline(eased);
    const lift=Math.min(1,t*12,(1-t)*12);
    const bob=Math.sin(elapsed*.004)*lift;
    const x=f.x,y=f.y+bob*6;
    const tilt=(Math.sin(elapsed*.00164)*17+bob*5)*lift;
    const scale=1+lift*(Math.max(1,Math.min(innerWidth*.19,88)/size)-1);
    feather.style.translate=sparks.style.translate=(x-home.x)+'px '+(y-home.y)+'px';
    feather.style.transform='rotate('+tilt+'deg) scale('+scale+')';
    dust(x,y,now,pace>.1);
    if(t>=1){
      lap++;
      dock();
      timer=setTimeout(launch,3200);
    }
  }
  function dock(){
    cancelAnimationFrame(animation);
    clearTimeout(timer);
    started=false;
    motes.length=stroke.length=0;
    trail.width=trail.height=1;
    button.classList.remove('flying');
    feather.style.translate=sparks.style.translate=feather.style.transform='';
  }
  function launch(){
    if(started||reduced.matches||document.hidden||document.documentElement.dataset.design==='ink'||
      term.dataset.page==='games'||scroll.clientHeight<180||document.querySelector('dialog[open]')||
      document.activeElement===document.getElementById('cmd'))return;
    if(pressed||button.matches(':focus-visible')){
      timer=setTimeout(launch,800);
      return;
    }
    started=true;
    const dpi=Math.min(1.5,devicePixelRatio);
    trail.width=innerWidth*dpi;trail.height=innerHeight*dpi;
    ctx.scale(dpi,dpi);
    points=course();
    previous=performance.now();elapsed=0;
    button.classList.add('flying');
    animation=requestAnimationFrame(glide);
  }
  function restart(){
    dock();
    timer=setTimeout(launch,2000);
  }
  document.addEventListener('pointermove',event=>{
    pointer.x=event.clientX;pointer.y=event.clientY;pointer.at=performance.now();
  },{passive:true});
  button.addEventListener('pointerdown',()=>{pressed=true});
  for(const event of ['pointerup','pointercancel','blur'])window.addEventListener(event,()=>{pressed=false});
  document.getElementById('cmd').addEventListener('focus',dock);
  document.getElementById('cmd').addEventListener('blur',restart);
  window.addEventListener('resize',restart);
  reduced.addEventListener('change',restart);
  document.addEventListener('visibilitychange',restart);
  const changes=new MutationObserver(restart);
  changes.observe(document.documentElement,{attributes:true,attributeFilter:['data-design']});
  changes.observe(term,{attributes:true,attributeFilter:['data-page']});
  changes.observe(document.getElementById('astral'),{attributes:true,attributeFilter:['open']});
  restart();
})();
