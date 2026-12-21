// Run from the site root with Playwright installed. Optionally pass an older astral.js.
const {chromium}=require('playwright');
const fs=require('node:fs');
const assert=require('node:assert/strict');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME});
  try{
    const page=await browser.newPage({viewport:{width:393,height:680},deviceScaleFactor:3,reducedMotion:'reduce'});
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
    await page.addInitScript(()=>{
      const draw=CanvasRenderingContext2D.prototype.drawImage;
      window.paints=[];
      CanvasRenderingContext2D.prototype.drawImage=function(image,x,y,w,h,...rest){
        if(this.canvas.id==='field'){
          const {clientWidth:width,clientHeight:height}=this.canvas;
          const partial=x>.5||y>.5||x+w<width-.5||y+h<height-.5;
          paints.push({partial,columns:width*image.width/w});
        }
        return draw.call(this,image,x,y,w,h,...rest);
      };
      window.Worker=class extends Worker{
        set onmessage(fn){
          super.onmessage=fn&&(e=>{
            if(e.data.job?.preview)setTimeout(()=>{if(super.onmessage)fn(e)},45);
            else fn(e);
          });
        }
        get onmessage(){return super.onmessage}
      };
    });
    await page.goto('https://local.test/index.html');
    await page.evaluate(()=>{KX.fieldGPU=null});
    const results=[];
    for(const id of ['dendrite','mandelbrot']){
      await page.evaluate(id=>KX.astral.open(id),id);
      await page.waitForFunction(()=>settled());
      await page.evaluate(async()=>{
        const field=document.querySelector('#field');
        for(let i=0;i<10;i++){
          field.dispatchEvent(new WheelEvent('wheel',{deltaY:-240,clientX:196,clientY:340,cancelable:true}));
          await new Promise(requestAnimationFrame);
        }
      });
      await page.waitForFunction(()=>settled());
      const result=await page.evaluate(async()=>{
        const field=document.querySelector('#field');
        field.setPointerCapture=()=>{};
        const touch=(type,x,y)=>field.dispatchEvent(new PointerEvent(type,{pointerId:1,pointerType:'touch',clientX:x,clientY:y}));
        paints.length=0;
        touch('pointerdown',195,340);
        let updates=0;
        for(let i=1;i<=60;i++){
          const n=paints.length;
          touch('pointermove',195+145*Math.sin(i*.14),340+210*Math.sin(i*.09));
          await new Promise(requestAnimationFrame);
          if(paints.length>n)updates++;
        }
        touch('pointerup',195,340);
        return {updates,partial:paints.filter(p=>p.partial).length,minColumns:Math.floor(Math.min(...paints.map(p=>p.columns)))};
      });
      console.log(id,result);
      results.push(result);
      await page.waitForFunction(()=>settled());
      await page.evaluate(()=>KX.astral.stop());
      await page.waitForFunction(()=>!document.querySelector('#astral').open);
    }
    assert.deepEqual(errors,[]);
    for(const r of results){
      assert.equal(r.partial,0,'Partial frame exposed during pan');
      assert(r.updates>=30,'Pan stalled');
    }
  }finally{await browser.close()}
})();
