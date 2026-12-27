// node experiments/check-browsers.cjs [firefox|webkit|chromium]
// WebKit fetches worker scripts asynchronously. Check the real page, including
// viewport parsing, worker startup, and a refinement overtaking an opening.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const pw=require('playwright');
const root=path.resolve(__dirname,'..');
const plates=['dendrite','mandelbrot','fern','julia','burning-ship','tree','tricorn','sierpinski','newton'];
async function run(engine,phone){
  const browser=await pw[engine].launch({executablePath:engine==='webkit'?process.env.WEBKIT_EXECUTABLE_PATH:
    engine==='chromium'?process.env.CHROME:undefined});
  try{
    // Playwright doesn't implement isMobile on Firefox. Keep the touch, viewport and DPR settings.
    const profile=phone?{...pw.devices['iPhone 13'],isMobile:engine!=='firefox'}:{viewport:{width:1280,height:720}};
    const page=await browser.newPage({...profile,reducedMotion:'reduce'}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
    await page.route(url=>url.protocol==='https:',route=>{
      const url=new URL(route.request().url()),file=path.resolve(root,'.'+url.pathname);
      if(url.origin!=='https://local.test')return route.fulfill({body:'',contentType:'text/css'});
      if(!file.startsWith(root+path.sep))return route.abort();
      if(url.pathname!=='/ink/astral.js')return route.fulfill({path:file});
      return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(file,'utf8').replace('return {open,stop,reach,',`
        window.probe={
          settled:id=>view?.id===id&&cached&&!cached.preview&&cached.request===request&&!inFlight&&!openingJob&&!viewDirty,
          backend:()=>cached.gpu?'GPU':wasmModule?'WASM':'JS',
          interrupt(){
            if(!cached.gpu)return;
            // A superseded refinement never calls done. Hold back the first callback
            // to force this sequence even on machines that draw in a single band.
            const gpu=KX.fieldGPU,refine=gpu.refine;
            gpu.refine=()=>{};
            try{draw(true,true)}finally{gpu.refine=refine}
            draw(false);
          }
        };
        return {open,stop,reach,`)});
    });
    await page.goto('https://local.test/index.html');
    const viewport=await page.locator('meta[name=viewport]').getAttribute('content');
    assert.equal(viewport.includes('interactive-widget=resizes-content'),engine!=='webkit');
    const click=selector=>phone?page.tap(selector):page.click(selector);
    async function check(id){
      await page.waitForFunction(id=>probe.settled(id),id);
      const colors=await page.evaluate(()=>{
        const c=document.createElement('canvas'),ctx=c.getContext('2d');
        ctx.drawImage(document.querySelector('#field'),0,0,80,48);
        return new Set(ctx.getImageData(0,0,80,48).data).size;
      });
      assert(colors>15,id+' is blank');
      assert.deepEqual(errors,[]);
    }
    await page.evaluate(()=>KX.astral.open('dendrite'));
    await check(plates[0]);
    const backend=await page.evaluate(()=>probe.backend());
    await page.evaluate(()=>probe.interrupt());
    await check(plates[0]);
    for(const id of plates.slice(1)){
      await click('#next-plate');
      await check(id);
    }
    await click('#prev-plate');
    await check('sierpinski');
    await click('#sky-return');
    await page.waitForFunction(()=>!document.querySelector('#astral').open);
    assert.deepEqual(errors,[]);
    console.log(engine,phone?'phone':'desktop',backend,'nine plates, interrupted opening and Return passed');
  }finally{await browser.close()}
}
(async()=>{
  for(const engine of process.argv.length>2?process.argv.slice(2):['firefox','webkit']){
    for(const phone of [false,true])await run(engine,phone);
  }
})();
