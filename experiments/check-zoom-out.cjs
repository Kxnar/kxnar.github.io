// Run from the site root with Playwright installed. Optionally pass an older astral.js.
const {chromium}=require('playwright');
const fs=require('node:fs');
const assert=require('node:assert/strict');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME});
  try{
    const page=await browser.newPage({viewport:{width:1280,height:768},reducedMotion:'reduce'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',route=>{
      const url=new URL(route.request().url()),file='.'+url.pathname;
      if(url.origin!=='https://local.test'||!fs.existsSync(file))return route.abort();
      if(file==='./ink/astral.js'){
        const body=fs.readFileSync(process.argv[2]||file,'utf8').replace('return {open,stop,reach,',
          'window.settled=()=>cached&&!cached.preview&&cached.request===request&&!inFlight;return {open,stop,reach,');
        return route.fulfill({body,contentType:'text/javascript'});
      }
      return route.fulfill({path:file});
    });
    await page.goto('https://local.test/index.html');
    // Force the asynchronous renderer, even on machines with hardware acceleration.
    await page.evaluate(()=>{KX.fieldGPU=null});
    const failures=[];
    for(const [id,x,y,steps] of [
      ['dendrite',640,384,12],['dendrite',920,420,26],
      ['burning-ship',733,246,12],['fern',640,384,6]
    ]){
      await page.evaluate(id=>KX.astral.open(id),id);
      await page.waitForFunction(()=>settled());
      const result=await page.evaluate(async({x,y,steps})=>{
        const field=document.querySelector('#field'),ctx=field.getContext('2d');
        const frame=()=>new Promise(requestAnimationFrame);
        const wheel=deltaY=>field.dispatchEvent(new WheelEvent('wheel',{deltaY,clientX:x,clientY:y,cancelable:true}));
        for(let i=0;i<steps;i++){wheel(-250);await frame()}
        const deadline=performance.now()+15000;
        while(!settled()){
          if(performance.now()>deadline)throw Error("Zoom-in did not settle");
          await frame();
        }
        let borders=0;
        const distinct=new Set();
        for(let i=0;i<steps+6;i++){
          if(i<steps)wheel(250);
          await frame();
          const data=ctx.getImageData(0,0,field.width,1).data;
          let blank=0;
          for(let j=0;j<data.length;j+=4){
            if((data[j]===8&&data[j+1]===13&&data[j+2]===20)||!(data[j]|data[j+1]|data[j+2]))blank++;
          }
          if(blank>field.width*.2)borders++;
          if(i<steps)distinct.add(data.join(','));
        }
        return {borders,distinct:distinct.size};
      },{x,y,steps});
      console.log(id,steps,result);
      if(result.borders||result.distinct<2)failures.push(id);
      await page.waitForFunction(()=>settled());
      await page.evaluate(()=>KX.astral.stop());
      await page.waitForFunction(()=>!document.querySelector('#astral').open);
    }
    assert.deepEqual(errors,[]);
    assert.deepEqual(failures,[]);
  }finally{await browser.close()}
})();
