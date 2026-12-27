// Verify a second opening actually reuses the first image without keeping
// WebGPU resources alive. Use the same Chromium and Playwright as check-gpu.
const {chromium}=require('playwright');
const fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--enable-unsafe-webgpu',
    '--ignore-gpu-blocklist','--enable-features=Vulkan','--use-angle=vulkan','--enable-gpu']});
  try{
    const page=await browser.newPage({viewport:{width:641,height:361},reducedMotion:'reduce'});
    const errors=[],kernels=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{
      Object.defineProperty(navigator,'hardwareConcurrency',{value:8});
      Object.defineProperty(navigator,'deviceMemory',{value:8});
      const buffers=new Set(),textures=new Set();
      window.seen={buffers,textures,hits:0,copies:0};
      function wrap(proto,key,fn){
        const old=proto[key];
        proto[key]=function(...args){return fn(this,old.bind(this),args)};
      }
      wrap(GPUDevice.prototype,'createBuffer',(_,call,args)=>{
        const b=call(...args);
        if(b.usage&GPUBufferUsage.MAP_READ){buffers.add(b);seen.copies++}
        return b;
      });
      wrap(GPUBuffer.prototype,'destroy',(b,call)=>{buffers.delete(b);call()});
      wrap(GPUDevice.prototype,'createTexture',(_,call,args)=>{
        const t=call(...args);
        if(t.format==='rg32float')textures.add(t);
        return t;
      });
      wrap(GPUTexture.prototype,'destroy',(t,call)=>{textures.delete(t);call()});
      wrap(GPUQueue.prototype,'writeTexture',(_,call,args)=>{seen.hits++;call(...args)});
    });
    await page.route('**/*',r=>{
      const url=new URL(r.request().url()),file='.'+url.pathname;
      if(url.origin!=='https://local.test'||!fs.existsSync(file))return r.abort();
      if(file.endsWith('.wasm'))kernels.push(file);
      if(file!=='./ink/astral.js')return r.fulfill({path:file});
      const body=fs.readFileSync(file,'utf8').replace('return {open,stop,reach,',`
        window.ready=()=>cached?.gpu&&!cached.preview&&cached.request===request&&!inFlight;
        window.other=()=>{view.cx+=.05;cached=sharp=null;draw(true,true)};
        return {open,stop,reach,`);
      return r.fulfill({body,contentType:'text/javascript'});
    });
    await page.goto('https://local.test/index.html');
    await page.evaluate(async()=>{
      await KX.fieldGPU.start();
      await KX.fieldGPU.prepare('julia');
      await KX.fieldGPU.prepare('mandelbrot');
    });
    async function open(id){
      await page.evaluate(id=>KX.astral.open(id),id);
      await page.waitForFunction(()=>ready()&&!seen.buffers.size,null,{timeout:8000});
      return page.evaluate(()=>{
        const c=document.querySelector('#field'),ctx=c.getContext('2d');
        const pixels=ctx.getImageData(0,0,c.width,c.height).data;
        const same=window.previous?.length===pixels.length&&pixels.every((v,i)=>v===previous[i]);
        window.previous=pixels;
        return {hits:seen.hits,copies:seen.copies,same,nonblank:new Set(pixels).size>80};
      });
    }
    async function close(){
      await page.evaluate(()=>KX.astral.stop());
      assert.deepEqual(await page.evaluate(()=>[seen.buffers.size,seen.textures.size]),[0,0]);
    }
    assert.deepEqual(await open('julia'),{hits:0,copies:1,same:false,nonblank:true});
    await close();
    assert.deepEqual(await open('julia'),{hits:1,copies:1,same:true,nonblank:true});
    await page.evaluate(()=>other());
    await page.waitForFunction(()=>ready()&&!seen.buffers.size);
    assert.equal(await page.evaluate(()=>seen.hits),1,'camera changed');
    await close();
    assert.equal((await open('mandelbrot')).hits,1,'plate changed');
    await close();
    await page.setViewportSize({width:677,height:361});
    assert.equal((await open('mandelbrot')).hits,1,'viewport changed');
    await close();
    await page.setViewportSize({width:2048,height:1025});
    const before=await page.evaluate(()=>seen.copies);
    assert.equal((await open('julia')).copies,before,'over 8 MiB');
    await close();
    assert.deepEqual(kernels,[]);
    assert.deepEqual(errors,[]);
    console.log('Exact repeat, camera and size changes, 8 MiB cap, texture release and lazy WASM passed');
  }finally{await browser.close()}
})();
