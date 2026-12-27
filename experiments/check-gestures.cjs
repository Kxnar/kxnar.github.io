// Does the picture on screen belong to the camera during a gesture? Run from the site root, with Playwright:
//   node experiments/check-gestures.cjs [--mode gpu,webgl,cpu] [--size phone,desktop] [--only text] [--keep dir] [--js astral.js] [--next-only] [--preview-delay ms]
// Pinches in, out and back, pans, and zooms out fast, on a phone and a desktop viewport. Every painted frame is
// recorded with its camera. Afterwards the same viewer settles on a sample of those cameras, and the two pictures
// are compared as averages over 24 CSS pixel blocks: blurry previews pass; stale frames, a wrong scale, unpainted
// borders and rectangles of another view do not. check-frame.cjs is the check that settled frames are right.
const {chromium}=require('playwright');
const fs=require('node:fs');
const arg=(k,d)=>{const i=process.argv.indexOf('--'+k);return i<0?d:process.argv[i+1]};
const truth=require('./truth.json');
const pick=(name,id,zoom)=>truth.find(s=>s.name===name&&s.id===id&&s.zoom===zoom);
const scenes=[pick('opening','dendrite',1),pick('opening','mandelbrot',400),pick('descent','julia',1e8),pick('descent','mandelbrot',1e50),
  pick('opening','burning-ship',1),pick('opening','tricorn',1),
  ...[['fern',3.15,'0.0'],['tree',3.15,'0.05'],['sierpinski',3.25,'0.0'],['newton',2.05,'0.0']]
    .map(([id,span,y])=>({id,span,x:'0.0',y,zoom:1}))]
  .filter(s=>(s.id+' '+s.zoom).includes(arg('only','')));
const order=['dendrite','mandelbrot','fern','julia','burning-ship','tree','tricorn','sierpinski','newton'];
const sizes={phone:[393,680,3],desktop:[1440,900,1]};
// Repeat the two most demanding boundary gestures on desktop. --only includes the selected view on either size.
const desktop=s=>s.zoom>1&&s.zoom<1e9;
const parse=(s,bits=448n)=>{
  const neg=s[0]==='-',[i,f='']=s.replace('-','').split('.');
  const v=(BigInt(i+f)<<bits)/10n**BigInt(f.length);return neg?-v:v;
};

(async()=>{
  const gpu=['--enable-unsafe-webgpu','--ignore-gpu-blocklist','--enable-features=Vulkan','--use-angle=vulkan','--enable-gpu'];
  const browser=await chromium.launch({executablePath:process.env.CHROME,args:gpu});
  let failed=0;
  try{
    await Promise.all(arg('mode','gpu,webgl,cpu').split(',').map(async mode=>{
      for(const size of arg('size','phone,desktop').split(',')){
        const [width,height,deviceScaleFactor]=sizes[size];
        const page=await browser.newPage({viewport:{width,height},deviceScaleFactor,reducedMotion:'reduce'});
        page.on('pageerror',e=>{console.error('page error',e.message);failed++});
        if(mode==='webgl')await page.addInitScript(()=>Object.defineProperty(navigator,'gpu',{value:undefined}));
        // Force a slow worker at a pinch reversal without delaying the settled reference.
        if(arg('preview-delay'))await page.addInitScript(delay=>{
          window.Worker=class extends Worker{
            set onmessage(fn){
              super.onmessage=fn&&(e=>{
                if(e.data.job?.preview)setTimeout(()=>{if(super.onmessage)fn(e)},delay);
                else fn(e);
              });
            }
            get onmessage(){return super.onmessage}
          };
        },Number(arg('preview-delay')));
        await page.route('**/*',route=>{
          const url=new URL(route.request().url()),file='.'+url.pathname;
          if(url.origin!=='https://local.test'||!fs.existsSync(file))return route.abort();
          if(file!=='./ink/astral.js')return route.fulfill({path:file});
          return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(arg('js',file),'utf8').replace('return {open,stop,reach,',`
            window.probe={settled:()=>cached&&!cached.preview&&cached.request===request&&!inFlight,view:()=>({...view}),
              jump(v){
                delete view.fx;delete view.fy;Object.assign(view,v);
                cached=sharp=null;cachedInField=false;overviews.length=0;shown=lastDrawn=null;draw(true,true);
              }};
            return {open,stop,reach,`)});
        });
        await page.goto('https://local.test/index.html');
        if(mode==='cpu')await page.evaluate(()=>{KX.fieldGPU=null});
        else await page.evaluate(()=>KX.fieldGPU.start());
        if(!arg('only')){
          // Leave the watchdog outside the page. A microtask loop can starve all in-page timers.
          for(const [i,id] of [...order,'return'].entries()){
            let timer;
            try{
              await Promise.race([
                new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(mode+' '+size+' stalled at '+id)),15000)}),
                page.evaluate(async({i,id})=>{
                  const sky=document.querySelector('#astral'),next=()=>new Promise(requestAnimationFrame);
                  if(id==='return'){
                    document.querySelector('#sky-return').click();
                    while(sky.open)await next();
                    return;
                  }
                  if(i===0)KX.astral.open(id);
                  else document.querySelector('#next-plate').click();
                  while(!probe.settled())await next();
                  if(!sky.open||probe.view().id!==id)throw Error('wrong plate at '+id);
                  const c=new OffscreenCanvas(40,24).getContext('2d',{willReadFrequently:true});
                  c.drawImage(document.querySelector('#field'),0,0,40,24);
                  if(new Set(c.getImageData(0,0,40,24).data).size<16)throw Error('blank '+id);
                },{i,id})
              ]);
            }finally{clearTimeout(timer)}
          }
          console.log(mode,size,'nine plates and Return ok');
        }
        for(const s of process.argv.includes('--next-only')?[]:scenes){
          if(size==='desktop'&&!desktop(s)&&!arg('only'))continue;
          const rows=await page.evaluate(async({s,x,y,keep})=>{
            const sky=document.querySelector('#astral'),field=document.querySelector('#field');
            const frame=()=>new Promise(requestAnimationFrame);
            const settle=async()=>{
              const end=performance.now()+20000;
              while(!probe.settled()){if(performance.now()>end)throw Error('did not settle');await frame()}
              await frame();
            };
            if(sky.open){KX.astral.stop();while(sky.open)await frame()}
            KX.astral.open(s.id);await settle();
            field.setPointerCapture=()=>{};
            const W=field.clientWidth,H=field.clientHeight,w=Math.round(W/24),h=Math.round(H/24);
            const small=new OffscreenCanvas(w*4,h*4).getContext('2d',{willReadFrequently:true});
            small.imageSmoothingQuality='high';
            const shot=()=>{
              small.drawImage(field,0,0,w*4,h*4);
              const d=small.getImageData(0,0,w*4,h*4).data,out=new Float32Array(w*h*3);
              for(let y=0;y<h*4;y++)for(let x=0;x<w*4;x++)for(let c=0;c<3;c++)out[((y>>2)*w+(x>>2))*3+c]+=d[(y*w*4+x)*4+c]/16;
              return out;
            };
            const touch=(type,id,x,y)=>field.dispatchEvent(new PointerEvent(type,{pointerId:id,pointerType:'touch',clientX:x,clientY:y}));
            const pinch=async(steps,gap)=>{
              for(let i=0;i<=steps;i++){
                const g=gap(i/steps)/2,x=W*.5+W*.1*Math.sin(i*.1),y=H*.45;
                touch(i?'pointermove':'pointerdown',1,x-g,y-g*.6);touch(i?'pointermove':'pointerdown',2,x+g,y+g*.6);
                if(i)await record();
              }
              touch('pointerup',1,0,0);touch('pointerup',2,0,0);
            };
            let frames;
            const record=async()=>{await frame();frames.push({view:probe.view(),got:shot()})};
            const far=Math.min(W,H)*.8,near=far/9;
            const gestures={
              'pinch in, out, in':()=>pinch(72,t=>near*9**(.5-.5*Math.cos(t*Math.PI*3))),
              pan:async()=>{
                touch('pointerdown',1,W/2,H/2);
                for(let i=1;i<=60;i++){touch('pointermove',1,W*(.5+.37*Math.sin(i*.14)),H*(.5+.31*Math.sin(i*.09)));await record()}
                touch('pointerup',1,0,0);
              },
              'fast zoom out':async()=>{
                for(let i=0;i<24;i++){
                  field.dispatchEvent(new WheelEvent('wheel',{deltaY:90,clientX:W*.4,clientY:H*.6,cancelable:true}));await record();
                }
              }};
            const rows=[],fx=BigInt(x),fy=BigInt(y);
            const start={zoom:s.zoom,span:s.span,cx:Number(fx)/2**448,cy:Number(fy)/2**448};
            if(s.zoom>1e5){start.fx=fx;start.fy=fy}
            for(const [name,play] of Object.entries(gestures)){
              // The slow way in builds the frames a visitor would have when the gesture starts.
              probe.jump(start);await settle();
              frames=[];await play();await settle();
              const step=Math.ceil(frames.length/8),picked=frames.filter((_,i)=>i%step===step-1);
              let worst={share:0},sum=0;
              for(const [i,f] of picked.entries()){
                probe.jump(f.view);await settle();
                const want=shot();let off=0,dark=0;
                for(let k=0;k<want.length;k+=3){
                  const far=Math.max(...[0,1,2].map(c=>Math.abs(want[k+c]-f.got[k+c])));
                  off+=far>48;dark+=f.got[k]+f.got[k+1]+f.got[k+2]<45&&far>24;
                }
                const share=off/(w*h);sum+=share;
                if(share>=worst.share)worst={share,at:(i+1)*step-1,dark:dark/(w*h),got:keep&&[...f.got],want:keep&&[...want]};
              }
              rows.push({name,frames:frames.length,mean:sum/picked.length,worst,w,h});
            }
            return rows;
          },{s,x:String(parse(s.x)),y:String(parse(s.y)),keep:Boolean(arg('keep'))});
          for(const r of rows){
            const ok=r.worst.share<=.12;
            if(!ok)failed++;
            console.log(mode.padEnd(5),size.padEnd(7),ok?'ok  ':'FAIL',(s.id+' '+s.zoom.toExponential(0)).padEnd(17),r.name.padEnd(18),
              'blocks off: mean',(r.mean*100).toFixed(1).padStart(5)+'%','worst',(r.worst.share*100).toFixed(1).padStart(5)+'%','at frame',String(r.worst.at??'-').padStart(2),
              'dark',((r.worst.dark??0)*100).toFixed(1)+'%');
            if(arg('keep')&&r.worst.got){
              fs.mkdirSync(arg('keep'),{recursive:true});
              const both=Buffer.alloc(r.w*r.h*6);
              for(let y=0;y<r.h;y++)for(let x=0;x<r.w*3;x++){both[y*r.w*6+x]=r.worst.want[y*r.w*3+x];both[y*r.w*6+r.w*3+x]=r.worst.got[y*r.w*3+x]}
              fs.writeFileSync(`${arg('keep')}/${mode}-${size}-${s.id}-${s.zoom.toExponential(0)}-${r.name.replace(/[ ,]+/g,'-')}.ppm`,
                Buffer.concat([Buffer.from(`P6 ${r.w*2} ${r.h} 255\n`),both]));
            }
          }
        }
        await page.close();
      }
    }));
  }finally{await browser.close()}
  if(failed)console.log(failed,'failures');
  process.exitCode=failed?1:0;
})();
