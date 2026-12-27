// node experiments/bench-opening.cjs [--ids mandelbrot,julia,burning-ship] [--ref aa8853e] [--read] [--json file]
// Run each plate first in a fresh Chromium process, then reopen it. With --read,
// measure a synchronous read instead of capturing compositor frames.
const {chromium}=require('playwright');
const fs=require('node:fs'),os=require('node:os'),{execFileSync}=require('node:child_process');
const arg=(k,d)=>{const i=process.argv.indexOf('--'+k);return i<0?d:process.argv[i+1]};
const ref=arg('ref',''),read=process.argv.includes('--read');
const assets=new Map();
for(const file of ['index.html','ink/astral.js','ink/astral-gpu.js','ink/astral-kernels.wasm']){
  const body=ref?execFileSync('git',['show',ref+':'+file]):fs.readFileSync(file);
  assets.set('/'+file,body);
}
const marker='return {open,stop,reach,';
const viewer=assets.get('/ink/astral.js').toString();
if(!viewer.includes(marker))throw Error('Missing viewer probe');
assets.set('/ink/astral.js',viewer.replace(marker,`
  window.finished=()=>cached&&!cached.preview&&cached.request===request&&!inFlight;
  window.size=()=>[cached.w,cached.h];
  ${marker}`));
async function measure(id){
  const browser=await chromium.launch({executablePath:process.env.CHROME,
    env:{...process.env,MESA_SHADER_CACHE_DISABLE:'true'},args:['--enable-unsafe-webgpu',
    '--ignore-gpu-blocklist','--enable-features=Vulkan','--use-angle=vulkan','--enable-gpu']});
  try{
    const page=await browser.newPage({viewport:{width:1920,height:1080},reducedMotion:'reduce'});
    page.on('pageerror',e=>{console.error(e.message);process.exitCode=1});
    await page.route('**/*',r=>{
      const u=new URL(r.request().url()),path=u.pathname;
      if(u.origin!=='https://local.test')return r.abort();
      if(assets.has(path))return r.fulfill({body:assets.get(path),contentType:path.endsWith('.wasm')?'application/wasm':
        path.endsWith('.js')?'text/javascript':'text/html'});
      return fs.existsSync('.'+path)?r.fulfill({path:'.'+path}):r.abort();
    });
    await page.addInitScript(()=>{
      window.events=[];
      for(const [proto,key] of [[GPU.prototype,'requestAdapter'],[GPUAdapter.prototype,'requestDevice'],
        [GPUDevice.prototype,'createRenderPipelineAsync'],[GPUDevice.prototype,'createComputePipelineAsync']]){
        const call=proto[key];
        proto[key]=async function(...args){
          const t=performance.now(),v=await call.apply(this,args);
          if(key==='requestAdapter')window.vendor=v?.info.vendor;
          if(key==='requestDevice')window.device=v;
          events.push([key,t,performance.now()]);
          return v;
        };
      }
      const types=new WeakMap(),context=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(type,...args){
        const ctx=context.call(this,type,...args);
        if(ctx)types.set(this,type);
        return ctx;
      };
      const draw=CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage=function(img,...args){
        if(this.canvas.id==='field')events.push(['field',performance.now(),img.width,img.height,
          types.get(img)||'offscreen']);
        return draw.call(this,img,...args);
      };
    });
    await page.goto('https://local.test/index.html');
    const cdp=await page.context().newCDPSession(page);
    let frames;
    cdp.on('Page.screencastFrame',f=>{
      frames.push({ts:f.metadata.timestamp*1000,received:Date.now(),data:f.data});
      cdp.send('Page.screencastFrameAck',{sessionId:f.sessionId}).catch(()=>{});
    });
    for(const visit of ['cold','repeat']){
      frames=[];
      if(!read)await cdp.send('Page.startScreencast',{format:'png',maxWidth:480,maxHeight:270,everyNthFrame:1});
      await page.waitForTimeout(120);
      const load=os.loadavg();
      const result=await page.evaluate(async({id,read})=>{
        const frame=()=>new Promise(requestAnimationFrame);
        events.length=0;
        const start=performance.now(),elapsed=()=>performance.now()-start;
        KX.astral.open(id);
        while(!finished()){await frame();if(elapsed()>12000)throw Error('Opening stalled')}
        const sharp=elapsed();
        await window.device?.queue.onSubmittedWorkDone();
        const drain=elapsed();
        if(read)document.querySelector('#field').getContext('2d').getImageData(0,0,1,1);
        const pixel=read?elapsed():null;
        return {start,epoch:performance.timeOrigin+start,sharp,drain,pixel,size:size()};
      },{id,read});
      await page.waitForTimeout(200);
      if(!read){
        // Damage only the controls, so another copy of the settled field is
        // available for comparison. No readPixels or getImageData on the field.
        await page.evaluate(()=>document.querySelector('#sky-return').style.opacity='.91');
        await page.waitForTimeout(150);
        await cdp.send('Page.stopScreencast');
        // PNGs can arrive out of order when the earlier frame takes longer to encode.
        const shots=frames.filter(f=>f.ts>=result.epoch).sort((a,b)=>a.ts-b.ts);
        const same=await page.evaluate(async images=>{
          const c=document.createElement('canvas');c.width=320;c.height=160;
          const ctx=c.getContext('2d',{willReadFrequently:true});
          const crops=[];
          for(const data of images){
            const bytes=Uint8Array.from(atob(data),x=>x.charCodeAt(0));
            const img=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
            ctx.drawImage(img,-80,-55);img.close();
            crops.push(ctx.getImageData(0,0,320,160).data);
          }
          const final=crops.at(-1);
          return crops.map(d=>d.every((v,i)=>v===final[i]));
        },shots.map(f=>f.data));
        result.frames=shots.map((f,i)=>[f.ts-result.epoch,f.received-result.epoch,same[i]]);
        const first=same.lastIndexOf(false)+1;
        if(first>=shots.length||!same.at(-2))throw Error('Missing settled compositor frames '+JSON.stringify(result.frames));
        [result.visible,result.received]=result.frames[first];
      }
      const {events,vendor}=await page.evaluate(()=>({events,vendor:window.vendor}));
      const row={id,ref:ref||'worktree',visit,load,vendor,events,...result};
      if(arg('json'))fs.appendFileSync(arg('json'),JSON.stringify(row)+'\n');
      console.log(id,visit,load[0],vendor,events.filter(e=>e[0]==='field').at(-1)?.[4],
        ...[result.sharp,result.drain,result.visible??result.pixel,result.received].map(n=>n?.toFixed(1)??'-'));
      await page.evaluate(async()=>{
        document.querySelector('#sky-return').style.opacity='';
        KX.astral.stop();
        while(document.querySelector('#astral').open)await new Promise(requestAnimationFrame);
      });
    }
  }finally{await browser.close()}
}
(async()=>{for(const id of arg('ids','mandelbrot,julia,burning-ship').split(','))await measure(id)})();
