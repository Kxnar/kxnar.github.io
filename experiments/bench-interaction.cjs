// What a viewer sees while zooming, not just how long a job takes.
// node experiments/bench-interaction.cjs [--mode gpu,cpu] [--ids mandelbrot,julia] [--size 1920x1080]
//   [--dpr 1] [--rounds 1] [--js astral.js] [--gpujs astral-gpu.js] [--wasm kernels.wasm] [--json out.json]
// Needs Playwright (NODE_PATH) and a Chromium with a real GPU for gpu mode (CHROME).
//
// For each start depth, sends one wheel event per frame for 60 frames around a point that keeps
// its detail at every depth, then waits for the settled frame. Reports
//   dt      time between animation frames
//   detail  source texels per CSS pixel in the image actually painted (1 = native at dpr 1)
//   exact   share of frames painted from a render of that exact view, rather than a reprojection
//   settle  last input to the finished full-resolution frame, including the 60 ms debounce
const {chromium}=require('playwright');
const fs=require('node:fs');
const {fixtures,fixed}=require('./fractal-fixtures.cjs');
const arg=(k,d)=>{const i=process.argv.indexOf('--'+k);return i<0?d:process.argv[i+1]};
const rounds=+arg('rounds',1),dpr=+arg('dpr',1);
const [W,H]=arg('size','1920x1080').split('x').map(Number);
const swap={'./ink/astral.js':arg('js'),'./ink/astral-gpu.js':arg('gpujs'),'./ink/astral-kernels.wasm':arg('wasm')};
const scenes=Object.fromEntries([...fixtures,['burning-ship',.069,'-2.0','0.0'],['tricorn',2.94,'-2.0','0.0']].map(s=>[s[0],s]));
const starts=[1,1e3,1e6,1e30,1e96];
const q=(a,p)=>{const s=a.slice().sort((x,y)=>x-y);return s[Math.min(s.length-1,Math.floor(p*s.length))]};
const report=[];
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--enable-unsafe-webgpu',
    '--ignore-gpu-blocklist','--enable-features=Vulkan','--use-angle=vulkan','--enable-gpu']});
  try{
    for(const mode of arg('mode','gpu,cpu').split(',')){
      const page=await browser.newPage({viewport:{width:W,height:H},deviceScaleFactor:dpr,reducedMotion:'reduce'});
      page.on('pageerror',e=>{console.error('page error',e.message);process.exitCode=1});
      await page.route('**/*',route=>{
        const url=new URL(route.request().url()),name='.'+url.pathname,file=swap[name]||name;
        if(url.origin!=='https://local.test'||!fs.existsSync(file))return route.abort();
        if(name!=='./ink/astral.js')return route.fulfill({path:file});
        return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(file,'utf8').replace('return {open,stop,reach,',`
          window.probe={
            settled:()=>cached&&!cached.preview&&cached.request===request&&!inFlight,
            zoom:()=>view.zoom,size:()=>[cached.w,cached.h],
            jump(zoom,span,cx,cy,fx,fy){
              Object.assign(view,{zoom,span:span/zoom,cx,cy});
              if(zoom>1e5){view.fx=fx;view.fy=fy}else{delete view.fx;delete view.fy}
              cached=sharp=null;cachedInField=false;overviews.length=0;shown=lastDrawn=null;
              draw(true,true);
            }};
          return {open,stop,reach,`)});
      });
      await page.addInitScript(()=>{
        // The last paint of each frame is what reaches the screen.
        const draw=CanvasRenderingContext2D.prototype.drawImage;
        CanvasRenderingContext2D.prototype.drawImage=function(image,x,y,w,h,...rest){
          if(this.canvas.id==='field'){
            const width=this.canvas.clientWidth,height=this.canvas.clientHeight;
            window.painted={detail:image.width/w,exact:Math.abs(x)<.01&&Math.abs(y)<.01&&Math.abs(w-width)<.01&&Math.abs(h-height)<.01};
          }
          return draw.call(this,image,x,y,w,h,...rest);
        };
      });
      await page.goto('https://local.test/index.html');
      const backend=mode==='cpu'?await page.evaluate(()=>{KX.fieldGPU=null;return 'none'}):
        await page.evaluate(async()=>(await navigator.gpu?.requestAdapter())?.info.vendor||'no webgpu');
      console.log(`\n${mode} ${W}x${H} dpr ${dpr} adapter ${backend}`);
      for(const id of arg('ids','mandelbrot,julia,burning-ship').split(',')){
        const [,span,sx,sy]=scenes[id];
        const runs=[];
        for(let r=0;r<rounds;r++){
          const opened=await page.evaluate(async id=>{
            const t=performance.now();KX.astral.open(id);
            while(!probe.settled())await new Promise(requestAnimationFrame);
            return performance.now()-t;
          },id);
          const segments=await page.evaluate(async({span,sx,sy,fx,fy,starts})=>{
            const field=document.querySelector('#field'),out=[];
            const frame=()=>new Promise(requestAnimationFrame);
            const settle=async()=>{
              const t=performance.now();
              while(!probe.settled()){
                if(performance.now()-t>20000)throw Error('did not settle');
                await frame();
              }
              return performance.now()-t;
            };
            for(const start of starts){
              probe.jump(start,span,+sx,+sy,BigInt(fx),BigInt(fy));
              await settle();
              const dt=[],detail=[];let exact=0,last=await frame();
              for(let i=0;i<60;i++){
                field.dispatchEvent(new WheelEvent('wheel',{deltaY:-75,clientX:innerWidth/2,clientY:innerHeight/2,cancelable:true}));
                const now=await frame();
                // The renderer paints in its own animation callback, before or after this one.
                await new Promise(r=>setTimeout(r));
                dt.push(now-last);last=now;detail.push(painted.detail);exact+=painted.exact;
              }
              out.push({start,end:probe.zoom(),dt,detail,exact:exact/60,settle:await settle(),size:probe.size()});
            }
            return out;
          },{span,sx,sy,fx:String(fixed(sx)),fy:String(fixed(sy)),starts});
          runs.push({opened,segments});
          await page.evaluate(async()=>{
            KX.astral.stop();
            while(document.querySelector('#astral').open)await new Promise(requestAnimationFrame);
          });
        }
        console.log(id,'open to sharp ms',runs.map(r=>r.opened.toFixed(0)).join(' '));
        starts.forEach((start,i)=>{
          const s=runs.map(r=>r.segments[i]),dt=s.flatMap(x=>x.dt),detail=s.flatMap(x=>x.detail);
          const row={mode,id,start,dt50:q(dt,.5),dt95:q(dt,.95),dtMax:Math.max(...dt),detail10:q(detail,.1),detail50:q(detail,.5),
            exact:s.reduce((a,x)=>a+x.exact,0)/s.length,settle:s.map(x=>x.settle),size:s[0].size};
          report.push(row);
          console.log(' ',('from '+start.toExponential(0)).padEnd(11),'dt p50/p95/max',row.dt50.toFixed(1),row.dt95.toFixed(1),row.dtMax.toFixed(1),
            ' detail p10/p50',row.detail10.toFixed(2),row.detail50.toFixed(2),' exact',(row.exact*100).toFixed(0)+'%',
            ' settle ms',row.settle.map(x=>x.toFixed(0)).join(' '),'at',row.size.join('x'));
        });
      }
      await page.close();
    }
    if(arg('json'))fs.writeFileSync(arg('json'),JSON.stringify({size:[W,H],dpr,rounds,report},null,1));
  }finally{await browser.close()}
})();
