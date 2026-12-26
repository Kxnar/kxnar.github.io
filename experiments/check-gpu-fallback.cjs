// Exercise the real viewer, including the handover from WebGPU to WebGL2 to CPU.
// NODE_PATH and CHROME as for check-gpu.cjs. Optional saved astral-gpu.js as first argument.
const {chromium}=require('playwright');
const fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--enable-unsafe-webgpu',
    '--ignore-gpu-blocklist','--enable-features=Vulkan','--use-angle=vulkan','--enable-gpu']});
  const errors=[];
  try{
    for(const stalled of [false,true]){
      const page=await browser.newPage({viewport:{width:640,height:360},reducedMotion:'reduce'});
      page.on('pageerror',e=>errors.push(e.message));
      await page.addInitScript(stalled=>{
        if(stalled)Object.defineProperty(navigator,'gpu',{value:{requestAdapter:()=>new Promise(()=>{})}});
        else{
          const configure=GPUCanvasContext.prototype.configure;
          GPUCanvasContext.prototype.configure=function(options){window.device=options.device;return configure.call(this,options)};
          const get=HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext=function(type,...args){
            const ctx=get.call(this,type,...args);
            if(type==='webgl2')window.gl=ctx;
            return ctx;
          };
        }
      },stalled);
      await page.route('**/*',route=>{
        const url=new URL(route.request().url()),file='.'+url.pathname;
        if(url.origin!=='https://local.test'||!fs.existsSync(file))return route.abort();
        if(file==='./ink/astral-gpu.js')return route.fulfill({path:process.argv[2]||file});
        if(file!=='./ink/astral.js')return route.fulfill({path:file});
        const body=fs.readFileSync(file,'utf8').replace('return {open,stop,reach,',`
          window.probe={
            settled:()=>cached&&!cached.preview&&cached.request===request&&!inFlight,
            gpu:()=>!!cached.gpu,
            redraw:()=>draw(true,true),
            select(id){
              change(windows.findIndex(w=>w[0]===id));
              return cached?.id;
            },
            jump:(zoom)=>{view.zoom=zoom;view.span/=zoom;draw(true,true)}
          };return {open,stop,reach,`);
        return route.fulfill({body,contentType:'text/javascript'});
      });
      await page.goto('https://local.test/index.html');
      const check=async(name,gpu)=>{
        await page.waitForFunction(()=>probe.settled(),null,{timeout:6000});
        assert.equal(await page.evaluate(()=>probe.gpu()),gpu,name);
        console.log(name,gpu?'GPU':'CPU');
      };
      if(stalled){
        await page.evaluate(()=>KX.astral.open('dendrite'));
        await check('adapter pending',false);
      }else{
        await page.evaluate(async()=>{
          const gpu=KX.fieldGPU;
          await gpu.start();
          const prepare=gpu.prepare;
          window.preparations=0;
          gpu.prepare=id=>{
            // Stop a broken implementation from starving the browser event loop.
            if(++window.preparations>40)return;
            return prepare(id);
          };
          KX.astral.open('fern');
        });
        await check('point field',false);
        console.log('point field preparations',await page.evaluate(()=>window.preparations));
        await page.evaluate(async()=>{
          KX.astral.stop();
          while(document.querySelector('#astral').open)await new Promise(requestAnimationFrame);
          window.preparations=0;
          await KX.fieldGPU.prepare('newton');
          KX.astral.open('newton');
        });
        await check('shallow Newton',true);
        await page.evaluate(()=>probe.jump(1000));
        await check('deep Newton',false);
        const count=await page.evaluate(()=>window.preparations);
        console.log('prepare calls',count);
        assert(count<40,'repeated GPU preparation for a CPU view');
        await page.evaluate(async()=>{
          KX.astral.stop();
          while(document.querySelector('#astral').open)await new Promise(requestAnimationFrame);
          await KX.fieldGPU.prepare('mandelbrot');
          KX.astral.open('mandelbrot');
        });
        await check('WebGPU',true);
        // Changing plates must replace the old picture immediately, even when the
        // new one takes several submissions. Start cold, then repeat with warm programs.
        for(const id of ['burning-ship','mandelbrot','burning-ship','mandelbrot']){
          assert.equal(await page.evaluate(id=>probe.select(id),id),id,'stale plate');
          await check(id,true);
        }
        await page.evaluate(()=>device.destroy());
        await page.waitForFunction(()=>window.gl&&gl.canvas);
        await page.evaluate(()=>probe.redraw());
        await check('WebGPU lost, WebGL2 available',true);
        await page.evaluate(()=>gl.getExtension('WEBGL_lose_context').loseContext());
        await page.waitForFunction(()=>gl.isContextLost()&&!KX.fieldGPU.canRender({id:'mandelbrot',w:640,h:360}));
        await page.evaluate(()=>probe.redraw());
        await check('WebGL2 lost',false);
      }
      await page.close();
    }
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
})();
