// Render a single field. This function also runs in a self-contained worker so
// that opening the site directly from disk needs neither CORS nor a server.
function renderField({id,w,h,span,cx,cy,zoom}) {
  const pixels=new Uint8ClampedArray(w*h*4);
  const unit=span/Math.min(w,h);
  let seed=14739;
  const roll=()=> (seed=seed*16807%2147483647)/2147483647;
  const geometry=['tree','sierpinski','fern'].includes(id);
  const julia=id==='julia'||id==='dendrite';
  const ship=id==='burning-ship', conj=id==='tricorn', newton=id==='newton';
  const jx=id==='julia'?-.4:-.8, jy=id==='julia' ? .6 : .156;
  const max=100+Math.round(Math.log2(zoom)*18);
  const pigments={
    julia:[[12,17,40],[49,50,96],[161,92,100],[243,171,94],[255,239,190]],
    'burning-ship':[[25,9,20],[85,26,32],[172,49,32],[231,127,56],[255,245,184]],
    tricorn:[[10,16,32],[28,63,93],[69,123,156],[146,194,189],[254,243,201]],
    mandelbrot:[[16,11,31],[48,25,68],[95,61,130],[212,136,103],[255,237,182]],
    dendrite:[[6,15,24],[16,52,64],[44,98,92],[203,145,70],[255,239,174]]
  };
  const colors=pigments[id]||pigments.dendrite;
  const lut=[];
  for(let i=0;i<1024;i++){
    const p=i/256,a=Math.floor(p);
    lut.push(colors[a].map((c,k)=>c+(colors[a+1][k]-c)*(p-a)));
  }
  // Smooth escape counts give the spirals a continuous surface. Thin contour
  // lines pick out the repeated folds, like the hatching of an engraved plate.
  for(let y=0;y<h;y++){
    const py=cy+(y-h/2)*unit;
    for(let x=0;x<w;x++){
      const px=cx+(x-w/2)*unit,k=(y*w+x)*4;
      let value=0, level=0, hue=0;
      if(!geometry){
        let u=julia||newton?px:0, v=julia||newton?py:0, n=0;
        if(newton){
          // Newton iteration for z³ = 1, expressed using 1/z².
          for(;n<39;n++){
            const a=u*u-v*v,b=2*u*v,d=a*a+b*b+1e-20;
            const du=(a/d-u)/3,dv=(-b/d-v)/3;
            u+=du;v+=dv;
            if(du*du+dv*dv<1e-9)break;
          }
          hue=u>0?0:v>0?1:2;
          value=.5+.5*Math.cos(n*1.33);
          level=Math.min(1,(n+1)*.084);
        }else{
          const a=julia?jx:px,b=julia?jy:py;
          for(;n<max && u*u+v*v<256;n++){
            let next=2*u*v;
            if(ship)next=Math.abs(next);
            if(conj)next=-next;
            u=u*u-v*v+a;
            v=next+b;
          }
          if(n<max){
            const count=n+1-Math.log2(.5*Math.log(u*u+v*v));
            const angle=2.82*Math.sqrt(Math.max(.01,count))-.18;
            const band=Math.cos(angle);
            value=.4+.34*band+.17*Math.cos(angle*2.8)+.085*Math.cos(count*6.283);
            value+=.23*Math.pow(.5+.5*Math.cos(count*3.14),14);
            level=1-Math.exp(-Math.max(count,0)*.135);
          }
        }
      }
      const grain=(roll()-.5)*10;
      const c=lut[Math.round(Math.max(0,Math.min(1,value))*1023)];
      const base=7+grain+3*Math.sin(px*7+Math.sin(py*8+px));
      pixels[k]=base+c[0]*level;
      pixels[k+1]=base+3+c[1]*level*(hue===1 ? .47 : 1);
      pixels[k+2]=base+10+c[2]*level*(hue===2?1.75:1);
      pixels[k+3]=255;
    }
  }

  if(geometry){
    // Accumulate actual point visits before applying the logarithmic exposure.
    const hits=new Float32Array(w*h);
    function dot(x,y,strength){
      const i=Math.floor((x-cx)/unit+w/2),j=Math.floor((y-cy)/unit+h/2);
      if(i>=0&&j>=0&&i<w&&j<h)hits[j*w+i]+=strength;
    }
    if(id==='tree'){
      const branch=(x,y,angle,len,depth)=>{
        const dx=Math.sin(angle)*len,dy=-Math.cos(angle)*len;
        const count=Math.ceil(len/unit*3);
        for(let i=0;i<count;i++){
          const offset=(roll()-.5)*len*.035;
          dot(x+dx*i/count+offset,y+dy*i/count+offset,.9);
        }
        if(depth>0){
          const s=(28+depth*2)*Math.PI/180;
          branch(x+dx,y+dy,angle+s,len*.685,depth-1);
          branch(x+dx,y+dy,angle-s,len*.685,depth-1);
        }
      };
      branch(0,1.2,0,.86,12);
    }else{
      let x=0,y=0;
      const count=Math.min(8000000,w*h*5*zoom);
      for(let step=0;step<count;step++){
        const r=roll();
        if(id==='fern'){
          const old=x;
          if(r<.01){x=0;y*=.16}
          else if(r<.86){x=.85*x+.04*y;y=-.04*old+.85*y+1.6}
          else if(r<.93){x=.2*x-.26*y;y=.23*old+.22*y+1.6}
          else {x=-.15*x+.28*y;y=.26*old+.24*y+.44}
          dot((x-.16)*.245,(5-y)*.245,.7);
        }else{
          x=x/2+(r<1/3?-.68:r<2/3 ? .68 : 0);
          y=y/2+(r<2/3 ? .56 : -.62);
          dot(x,y,.3);
        }
      }
    }
    for(let i=0;i<hits.length;i++){
      if(!hits[i])continue;
      const exposure=Math.log1p(hits[i]);
      const glow=Math.min(1,exposure*.34);
      const color=lut[Math.floor(450+570*glow)];
      for(let j=0;j<3;j++)pixels[4*i+j]+=color[j]*glow;
    }
  }
  return pixels;
}

window.KX = window.KX || {};
KX.astral=(()=>{
  const $=s=>document.querySelector(s);
  const sky=$('#astral'),field=$('#field'),overlay=$('#growth');
  const ctx=field.getContext('2d'), g=overlay.getContext('2d');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  // Each window opens on a different feature of the complex plane.
  const windows=[
    ['dendrite','Julia Dendrite',0,0,1.72],
    ['mandelbrot','Seahorse Valley',-.74365,.13183,.005],
    ['fern','Barnsley Fern',0,0,3.15],
    ['julia','Julia Set',0,0,2.06],
    ['burning-ship','Burning Ship',-1.755,-.027,.069],
    ['tree','Branching Tree',0,.05,3.15],
    ['tricorn','Tricorn',-.12,0,2.94],
    ['sierpinski','Sierpiński Triangle',0,0,3.25],
    ['newton','Newton’s Basins',0,0,2.05]
  ];
  let idx=0,view,worker,inFlight=false,queued,refineTimer,request=0;
  let width,height,paused=false,time=0,frame,previous=0,stars=[],edges=[],blooms=[],dust=[];
  const pointers=new Map();
  const tau=2*Math.PI;
  const cache=document.createElement('canvas');
  let cached,glints=[];

  // A few bright samples on the fractal itself catch the light in succession.
  function lightPoints({w,h},pixels){
    glints=[];
    for(let n=0;n<16000 && glints.length<480;n++){
      const i=Math.floor(Math.random()*w*h);
      if(pixels[i*4]>144&&pixels[i*4+1]>107){
        glints.push({x:(i%w)*width/w,y:Math.floor(i/w)*height/h,phase:Math.random()*tau});
      }
    }
  }

  function startWorker(){
    if(!window.Worker)return;
    const source=renderField.toString()+`
      onmessage=({data})=>{
        const result=renderField(data);
        postMessage({job:data,result},[result.buffer]);
      };`;
    const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
    try{
      worker=new Worker(url);
      worker.onmessage=({data})=>complete(data.job,data.result);
      worker.onerror=()=>{
        worker.terminate();worker=null;
        inFlight=false;queued=null;draw(false);
      };
    }catch{worker=null}
    finally{URL.revokeObjectURL(url)}
  }
  function showCache(){
    ctx.clearRect(0,0,width,height);
    if(!cached||cached.id!==view.id)return;
    const scale=Math.min(width,height)/view.span;
    const w=cached.span*scale*cache.width/Math.min(cache.width,cache.height);
    const h=w*cache.height/cache.width;
    ctx.drawImage(cache,(width-w)/2+(cached.cx-view.cx)*scale,
      (height-h)/2+(cached.cy-view.cy)*scale,w,h);
  }
  // Keep the previous plate visible until the worker delivers the next one.
  let lastPlate, fading;
  function fadePrevious(){
    if(!lastPlate)return;
    const old=lastPlate;
    lastPlate=null;
    if(paused || reduced.matches){old.remove();return}
    fading=old.animate([{opacity:1},{opacity:0}],{duration:410,easing:'ease-out'});
    fading.onfinish=fading.oncancel=()=>old.remove();
  }
  function complete(job,result){
    inFlight=false;
    if(!sky.open)return;
    if(job.id===view.id && (job.request===request||!cached)){
      cache.width=job.w;cache.height=job.h;
      cache.getContext('2d').putImageData(new ImageData(result,job.w,job.h),0,0);
      cached=job;showCache();
      fadePrevious();
      if(job.request===request&&!paused)lightPoints(job,result);
    }
    if(queued)dispatch(queued);
  }
  function dispatch(job){
    queued=null;
    if(worker){inFlight=true;worker.postMessage(job)}
    else complete(job,renderField(job));
  }
  function draw(preview=true){
    clearTimeout(refineTimer);
    const budget=preview?130000:worker?2350000:850000;
    const ratio=Math.min(2,devicePixelRatio,Math.sqrt(budget/(width*height)));
    const job={...view,request:++request,w:Math.round(width*ratio),h:Math.round(height*ratio)};
    if(inFlight)queued=job;
    else dispatch(job);
    if(preview)refineTimer=setTimeout(()=>draw(false),140);
  }
  function change(next){
    idx=(next+windows.length)%windows.length;
    const [id,title,cx,cy,span]=windows[idx];
    if(cached && view.id!==id && !paused && !reduced.matches){
      fading?.cancel();
      lastPlate=document.createElement('canvas');
      lastPlate.setAttribute('aria-hidden','true');
      lastPlate.style.pointerEvents='none';
      lastPlate.width=field.width;
      lastPlate.height=field.height;
      lastPlate.getContext('2d').drawImage(field,0,0);
      field.after(lastPlate);
      $('#sky-name').animate([{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'none'}],
        {duration:280,easing:'ease-out'});
    }
    view={id,cx,cy,span,zoom:1};
    field.setAttribute('aria-label',title+' fractal. Drag to move, pinch or scroll to zoom.');
    $('#sky-name').textContent=title;
    $('#sky-count').textContent=String(idx+1).padStart(2,'0')+'  /  '+windows.length;
    $('#sky-out').disabled=false;
    $('#sky-in').disabled=false;
    blooms=[];dust=[];glints=[];cached=null;
    resetEdges();draw();
    paint();
  }

  // Recursively fork fine, slightly curved filaments. Store their lengths from
  // the seed so that each fork grows only after its parent has reached it.
  function plant(x,y,direction,size,arms,edge=false){
    const lines=Array.from({length:7},()=>[]);
    function fork(x,y,angle,length,depth,delay){
      const bend=(Math.random()-.5)*.84;
      const pieces=5;
      for(let i=0;i<pieces;i++){
        angle+=bend/pieces;
        const x1=x+Math.cos(angle)*length/pieces,y1=y+Math.sin(angle)*length/pieces;
        lines[depth].push({x,y,x1,y1,when:delay+i*length/pieces});
        x=x1;y=y1;
      }
      if(depth>0){
        const step=delay+length;
        fork(x,y,angle+.28+Math.random()*.52,length*.68,depth-1,step);
        fork(x,y,angle-.22-Math.random()*.69,length*.71,depth-1,step);
      }
    }
    for(let i=0;i<arms;i++)fork(x,y,direction+tau*i/arms,size,edge?6:5,0);
    return {x,y,lines,edge,size,born:time-(paused?2500:0)};
  }
  function resetEdges(){
    const d=Math.min(width,height);
    edges=[];
    for(const [x,y,a] of [[0,.08,.66],[1,.14,2.5],[0,.85,-.48],[1,.92,-2.45]]){
      edges.push(plant(width*x,height*y,a,d*.148,1,true));
    }
  }
  function bloom(x,y){
    // Keep the seed in fractal coordinates and the branches local to the seed.
    const d=Math.min(width,height),unit=view.span/d;
    if(blooms.length>=5)blooms.shift();
    blooms.push({
      cx:view.cx+(x-width/2)*unit,cy:view.cy+(y-height/2)*unit,unit,
      vine:plant(0,0,Math.random()*tau,d*.085,6)
    });
    if(paused)paint();
  }
  function star(x,y,size,alpha,brush=g){
    brush.globalAlpha=alpha;
    brush.fillStyle='#ffe2a3';
    brush.beginPath();
    for(let i=0;i<16;i++){
      const r=i%2 ? .14*size : i%4 ? .45*size : size;
      brush.lineTo(x+r*Math.cos(tau*i/16),y+r*Math.sin(tau*i/16));
    }
    brush.fill();
  }
  function filaments(g,v,age,scale=1){
    const fade=v.edge ? .96 : Math.min(1,(10000-age)/2800);
    const head=v.size*age/520;
    const curl=v.edge?Math.sin(age*.00056+v.y)*.028:0;
    g.save();g.translate(v.x,v.y);g.rotate(curl);g.translate(-v.x,-v.y);
    g.strokeStyle='#ffc572';
    g.lineCap='round';
    v.lines.forEach((segments,d)=>{
      g.globalAlpha=fade*(.48+d*.062);
      g.lineWidth=(.52+d*.18)/scale;
      g.beginPath();
      for(const s of segments){
        if(s.when>head)continue;
        g.moveTo(s.x,s.y);g.lineTo(s.x1,s.y1);
      }
      g.stroke();
      for(let i=4;i<segments.length;i+=5){
        const s=segments[i], distance=head-s.when;
        if(distance>=0 && (!d||distance<10))star(s.x1,s.y1,(distance<10?5:2)/scale,fade*.92,g);
      }
    });
    if(!v.edge){
      g.scale(1/scale,1/scale);
      const glow=g.createRadialGradient(0,0,0,0,0,60);
      glow.addColorStop(0,'#ffcb80a8');glow.addColorStop(1,'#fc7e3200');
      g.fillStyle=glow;g.globalAlpha=fade;g.fillRect(-60,-60,120,120);
      star(0,0,24,fade,g);
    }
    g.restore();
  }

  // Let the same branching system escape from The Star's card on the table.
  let previewFrame;
  function reach(card){
    if(reduced.matches)return;
    const preview=$('#tendrils');
    const rect=card.getBoundingClientRect();
    const scene=preview.getBoundingClientRect();
    const x=rect.left-scene.left, y=rect.top-scene.top+rect.height/2;
    const scale=Math.min(2,devicePixelRatio);
    preview.width=scene.width*scale;preview.height=scene.height*scale;
    const brush=preview.getContext('2d');
    brush.scale(scale,scale);
    const len=Math.min(scene.height,scene.width)*.127;
    const roots=[plant(x,y,2.38,len,1,true),plant(x,y,3.86,len,1,true)];
    cancelAnimationFrame(previewFrame);
    const start=performance.now();
    function grow(now){
      const age=now-start;
      brush.clearRect(0,0,scene.width,scene.height);
      if(age>3200)return;
      preview.style.opacity=Math.min(1,(3200-age)/800);
      for(const root of roots)filaments(brush,root,age*1.5);
      previewFrame=requestAnimationFrame(grow);
    }
    previewFrame=requestAnimationFrame(grow);
  }
  function paint(){
    g.clearRect(0,0,width,height);
    g.globalCompositeOperation='lighter';
    for(const s of stars){
      const phase=time*.001*s.speed+s.phase;
      const light=.61+.36*Math.sin(phase);
      const x=s.x+Math.sin(phase*.5)*5,y=s.y+Math.cos(phase*.36)*6;
      if(s.r>2)star(x,y,s.r,light);
      else{
        g.fillStyle=s.color;g.globalAlpha=light*.69;
        g.fillRect(x,y,s.r,s.r);
      }
    }
    for(const edge of edges)filaments(g,edge,time-edge.born);
    blooms=blooms.filter(b=>time-b.vine.born<10000);
    const pixels=Math.min(width,height)/view.span;
    for(const {cx,cy,unit,vine} of blooms){
      const scale=unit*pixels;
      g.save();
      g.translate(width/2+(cx-view.cx)*pixels,height/2+(cy-view.cy)*pixels);
      g.scale(scale,scale);
      filaments(g,vine,time-vine.born,scale);
      g.restore();
    }
    for(const s of glints){
      const shine=Math.sin(time*.0015+s.phase+s.x*.004);
      if(shine>.965)star(s.x,s.y,3+85*(shine-.965),25*(shine-.965));
    }
    dust=dust.filter(s=>time-s.t<980);
    for(const s of dust){
      const f=(time-s.t)/980;
      star(s.x+f*s.vx,s.y-f*31,s.r*(1-f),1-f);
    }
    g.globalAlpha=1;
  }
  function animate(now){
    if(paused||!sky.open)return;
    if(now-previous>=32){
      time+=Math.min(50,now-previous);previous=now;paint();
    }
    frame=requestAnimationFrame(animate);
  }
  function motion(freeze){
    cancelAnimationFrame(frame);paused=freeze;
    $('#sky-motion').textContent=paused?'Resume':'Pause';
    if(!paused){previous=performance.now();frame=requestAnimationFrame(animate)}
    else if(sky.open && view) {
      for(const v of [...edges,...blooms.map(b=>b.vine)])v.born=Math.min(v.born,time-2000);
      paint();
    }
  }
  function resize(){
    if(!sky.open)return;
    width=sky.clientWidth;height=sky.clientHeight;
    const dpi=Math.min(2,devicePixelRatio,Math.sqrt(3500000/(width*height)));
    for(const canvas of [field,overlay]){
      canvas.width=Math.round(width*dpi);canvas.height=Math.round(height*dpi);
      canvas.getContext('2d').scale(dpi,dpi);
    }
    stars=Array.from({length:Math.min(1150,width*height/870)},(_,i)=>({
      x:Math.random()*width,y:Math.random()*height,speed:.55+Math.random()*1.8,phase:Math.random()*tau,
      color:i%3?'#f6c17a':'#7fcac4',r:i%23?Math.random()*1.45+.38:Math.random()*5+2
    }));
    if(view){
      glints=[];resetEdges();showCache();draw();paint();
    }
  }

  function move(x,y,dx,dy,factor=1){
    glints=[];
    const limit=['tree','sierpinski','fern'].includes(view.id)?12:100000;
    const zoom=Math.min(limit,Math.max(.42,view.zoom*factor));
    const size=view.span*view.zoom/zoom;
    const d=Math.min(width,height);
    view.cx+=((x-width/2)*(view.span-size)-dx*view.span)/d;
    view.cy+=((y-height/2)*(view.span-size)-dy*view.span)/d;
    view.span=size;view.zoom=zoom;
    $('#sky-in').disabled=zoom>=limit;
    $('#sky-out').disabled=zoom<=.42;
    showCache();draw();paint();
  }
  let dragged=false;
  function gesture(){
    const [a,b]=pointers.values();
    if(!b)return {...a,gap:1};
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,gap:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
  }
  field.onpointerdown=e=>{
    if(e.button!==0)return;
    field.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    dragged=pointers.size>1;
  };
  field.onpointermove=e=>{
    const x=e.clientX,y=e.clientY;
    if(!paused){
      dust.push({x,y,r:Math.random()*5+2,t:time,vx:(Math.random()-.5)*39});
      if(dust.length>80)dust.shift();
    }
    if(!pointers.has(e.pointerId))return;
    const from=gesture();
    const old=pointers.get(e.pointerId);
    if(!dragged&&Math.hypot(x-old.x,y-old.y)<5)return;
    dragged=true;
    pointers.set(e.pointerId,{x,y});
    const to=gesture();
    move(to.x,to.y,to.x-from.x,to.y-from.y,to.gap/from.gap);
  };
  field.onpointerup=e=>{
    if(pointers.delete(e.pointerId)&&!dragged)bloom(e.clientX,e.clientY);
  };
  field.onlostpointercapture=e=>pointers.delete(e.pointerId);
  field.addEventListener('wheel',e=>{
    e.preventDefault();
    move(e.clientX,e.clientY,0,0,Math.exp(Math.max(-.5,Math.min(.5,-e.deltaY*.002))));
  },{passive:false});
  $('#sky-in').onclick=()=>move(width/2,height/2,0,0,1.65);
  $('#sky-out').onclick=()=>move(width/2,height/2,0,0,1/1.65);
  $('#sky-reset').onclick=()=>change(idx);
  $('#sky-motion').onclick=()=>motion(!paused);
  $('#prev-plate').onclick=()=>change(idx-1);
  $('#next-plate').onclick=()=>change(idx+1);
  function stop(){
    if(!sky.open)return;
    sky.close();
    fading?.cancel();fading=null;
    lastPlate?.remove();lastPlate=null;
    clearTimeout(refineTimer);cancelAnimationFrame(frame);
    worker?.terminate();worker=null;
    queued=cached=view=null;inFlight=false;
    pointers.clear();edges=[];blooms=[];dust=[];
    field.width=overlay.width=cache.width=1;glints=[];
  }
  function leave(){
    stop();
    if(document.documentElement.dataset.design==='ink'){
      location.hash='home';
      requestAnimationFrame(()=>reach(document.querySelector('.hand [href="#fractals"]')));
    }
  }
  function open(id){
    if(sky.open)return;
    sky.showModal();
    startWorker();motion(reduced.matches);resize();
    change(Math.max(0,windows.findIndex(w=>w[0]===id)));
  }
  $('#sky-return').onclick=leave;
  sky.oncancel=e=>{e.preventDefault();leave()};
  sky.onkeydown=e=>{
    if(e.metaKey||e.ctrlKey||e.altKey)return;
    if(e.key==='ArrowRight')change(idx+1);
    else if(e.key==='ArrowLeft')change(idx-1);
    else if(e.key==='+'||e.key==='=')$('#sky-in').click();
    else if(e.key==='-')$('#sky-out').click();
    else if(e.key==='0')change(idx);
    else return;
    e.preventDefault();
  };
  $('#open-sky').onclick=()=>open(KX.fractals.current().id);
  window.addEventListener('resize',resize);
  return {open,stop,reach,visible:()=>sky.open};
})();
