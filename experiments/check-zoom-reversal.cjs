// Run from the site root with Playwright. Pass a saved astral.js for comparison.
// Delay actual CPU previews. Paint a coordinate ramp into their pixel buffers
// so a stale camera scale is measurable independently of the fractal colours.
const {chromium}=require('playwright');
const fs=require('node:fs');
const assert=require('node:assert/strict');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME});
  try{
    const page=await browser.newPage({viewport:{width:800,height:500},reducedMotion:'reduce'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',route=>{
      const url=new URL(route.request().url()),file='.'+url.pathname;
      if(url.origin!=='https://local.test'||!fs.existsSync(file))return route.abort();
      if(file==='./ink/astral.js'){
        const body=fs.readFileSync(process.argv[2]||file,'utf8')
          .replace('return {open,stop,reach,','window.ready=()=>cached&&!cached.preview&&!inFlight&&cached.request===request;return {open,stop,reach,')
          .replace('function display(job,result){',`function display(job,result){
            const row=new Uint8ClampedArray(job.w*4);
            for(let x=0;x<job.w;x++){
              row[x*4]=128+72*(job.cx+(x-job.w/2)*job.span/Math.min(job.w,job.h));
              row[x*4+1]=130;row[x*4+3]=255;
            }
            for(let y=0;y<job.h;y++)result.set(row,y*row.length);`);
        return route.fulfill({body,contentType:'text/javascript'});
      }
      return route.fulfill({path:file});
    });
    await page.addInitScript(()=>{
      Object.defineProperty(navigator,'hardwareConcurrency',{value:4});
      window.Worker=class extends Worker{
        set onmessage(fn){
          super.onmessage=fn&&((e)=>{
            if(e.data.job?.preview)setTimeout(()=>{if(super.onmessage)fn(e)},45);
            else fn(e);
          });
        }
        get onmessage(){return super.onmessage}
      };
    });
    await page.goto('https://local.test/index.html');
    await page.evaluate(()=>{KX.fieldGPU=null;KX.astral.open('dendrite')});
    await page.waitForFunction(()=>ready());
    const stats=await page.evaluate(async()=>{
      const field=document.querySelector('#field'),ctx=field.getContext('2d');
      const frame=()=>new Promise(requestAnimationFrame);
      function read(){
        const row=ctx.getImageData(0,field.height>>1,field.width,1).data;
        const sample=f=>row[4*Math.floor(f*field.width)];
        return sample(.8)-sample(.2);
      }
      const initial=read();
      let last=initial,reversals=0,updates=0,blank=0,steps=0,wrongScale=0;
      let zoom=1;
      for(let cycle=0;cycle<6;cycle++){
        for(const direction of [-1,1]){
          for(let i=0;i<6;i++){
            zoom*=Math.exp(-direction*.24);
            field.dispatchEvent(new WheelEvent('wheel',{deltaY:direction*120,clientX:cycle%2?550:250,clientY:260,cancelable:true}));
            await frame();
            const width=read(),delta=width-last;
            // Allow quantisation at both sample points and canvas resampling.
            if(Math.abs(width-initial/zoom)>3)wrongScale++;
            if(width<3)blank++;
            if(delta*direction < -3)reversals++;
            if(delta*direction > 1)updates++;
            last=width;steps++;
          }
        }
      }
      return {steps,updates,reversals,blank,wrongScale};
    });
    console.log(stats);
    await page.waitForFunction(()=>ready());
    assert.deepEqual(errors,[]);
    assert.equal(stats.blank,0);
    assert.equal(stats.reversals,0);
    assert.equal(stats.wrongScale,0);
    assert(stats.updates>=stats.steps*.95,'View stalled');
  }finally{await browser.close()}
})();
