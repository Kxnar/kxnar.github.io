// Run with Playwright installed. Optional arguments: rounds, baseline JS, baseline WASM.
// Append --parallel-baseline after the two baseline paths to compare two worker pools.
// Measure dispatch through final assembly in Chromium, excluding display and hashing.
const {chromium}=require('playwright');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const {fixtures,fixed}=require('./fractal-fixtures.cjs');
const rounds=Number(process.argv[2]||7);
// --width=1920 --scenes=10,14,36,40,43,45 select truth fixtures at 16:9.
// --legacy runs the old shader (hashes differ), --equal-limit gives both
// versions the same precomputed limit, excluding the survey from both.
const option=(key,fallback)=>process.argv.find(a=>a.startsWith('--'+key+'='))?.split('=')[1]||fallback;
const w=Number(option('width',801)),h=Math.round(w*9/16);
const legacy=process.argv.includes('--legacy'),equal=process.argv.includes('--equal-limit');
const parallelBaseline=process.argv.includes('--parallel-baseline');
if(parallelBaseline)assert(process.argv[4]&&!process.argv[4].startsWith('--'),'Provide both baseline paths');
async function setup(browser,baseline){
  const serial=baseline&&!parallelBaseline;
  const page=await browser.newPage();
  page.on('pageerror',e=>console.error(e));
  const js=baseline&&process.argv[3]||option('candidate','ink')+'/astral.js';
  const wasm=baseline&&process.argv[4]||option('candidate','ink')+'/astral-kernels.wasm';
  let src=fs.readFileSync(js,'utf8');
  if(baseline&&equal&&legacy){
    assert(src.includes('const max=100+Math.round(Math.log2(zoom)*18);'));
    src=src.replace('const max=100+Math.round(Math.log2(zoom)*18);','const max=arguments[0].limit+2;')
      .replace('fx,fy};\n    batch=', 'fx,fy,limit:job.limit};\n    batch=');
    assert(src.includes('limit:job.limit'));
  }
  const source=src
    .replace('thread.onmessage=receive;',`thread.onmessage=e=>{
      if(e.data.__p)window.finished.set(thread,performance.now());
      receive(e);
    };`)
    .replace('function complete(job,result,ms){','function complete(job,result,ms){if(window.finish)return window.finish(result);')
    .replace('return {open,stop,reach,',`
      window.runFrame=async job=>{
        window.finished=new Map();
        const start=performance.now();
        const pixels=await new Promise(resolve=>{
          window.finish=resolve;
          if(!worker)startWorker();
          ${serial?'worker.postMessage(job)':'dispatch(job)'};
        });
        const ms=performance.now()-start;
        const end=performance.now();
        const idle=Array.from(window.finished.values(),t=>end-t);
        const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',pixels))).join(',');
        return {ms,hash,idle};
      };
      startWasm();
      return {open,stop,reach,`);
  await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.pathname==='/index.html')return route.fulfill({contentType:'text/html',body:fs.readFileSync('index.html','utf8').replace(/<script[^>]*>[\s\S]*?<\/script>/g,'')+'<script src="/ink/astral.js"></script>'});
    if(url.pathname==='/ink/astral.js')return route.fulfill({contentType:'text/javascript',body:source});
    if(url.pathname.endsWith('.wasm'))return route.fulfill({contentType:'application/wasm',path:wasm});
    return route.abort();
  });
  await page.goto('https://local.test/index.html');
  await page.waitForFunction(()=>Boolean(renderField._w));
  return page;
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME});
  try{
    const pages=[await setup(browser,true),await setup(browser,false)];
    const jobs=[];
    if(option('scenes')){
      const truth=require('./truth.json');
      for(const index of option('scenes').split(',')){
        const {id,x,y,zoom,span}=truth[index];
        const job={id,w,h,zoom,cx:+x,cy:+y,span,index};
        const fp=v=>fixed(v.includes('.')?v:v+'.0');
        if(zoom>1e5)Object.assign(job,{fx:fp(x),fy:fp(y)});
        jobs.push(job);
      }
    }else{
      for(const [id,initial,x,y] of [...fixtures,['burning-ship',.069,'-2.0','0.0'],['tricorn',2.94,'-2.0','0.0']]){
        for(const zoom of [1024,1e100]){
          const job={id,w,h,zoom,cx:+x,cy:+y,span:initial/zoom};
          if(zoom>1e5)Object.assign(job,{fx:fixed(x),fy:fixed(y)});
          jobs.push(job);
        }
      }
    }
    for(const job of jobs){
      const {id,zoom}=job;
      if(equal)job.limit=await pages[1].evaluate(j=>renderField({...j,probeOnly:true}),job);
      const idle=[[],[]];
      const times=[[],[]];
      for(let i=-1;i<rounds;i++){
        const pair=[];
        for(const k of [i&1,1-(i&1)]){
          pair[k]=await pages[k].evaluate(j=>runFrame(j),job);
          if(i>=0){
            times[k].push(pair[k].ms);
            idle[k].push(pair[k].idle);
          }
        }
        if(!legacy)assert.equal(pair[0].hash,pair[1].hash,id+' '+zoom);
        if(i===-1&&id==='mandelbrot'&&zoom===1024)console.log('Cold workers (ms)',pair.map(p=>p.ms),'worker counts',pages.map(p=>p.workers().length));
      }
      if(!legacy&&!option('scenes')&&!option('width')&&!option('candidate')){
        const [a,b]=times.map(t=>t.sort((u,v)=>u-v)[rounds>>1]);
        const tails=rounds>=100?times.map(t=>t[Math.ceil(rounds*.99)-1].toFixed(1)):[];
        console.log(id,zoom,a.toFixed(1),b.toFixed(1),(a/b).toFixed(2)+'x',...(tails.length?['p99 ms',...tails]:[]));
        continue;
      }
      const summary=t=>{
        const sorted=t.slice().sort((a,b)=>a-b);
        return [sorted[rounds>>1],sorted[0],sorted.at(-1)].map(x=>+x.toFixed(2));
      };
      const results=times.map((t,k)=>({
        ms:summary(t),idle:summary(idle[k].map(a=>a.reduce((sum,x)=>sum+x,0)/(a.length||1))),
        workers:idle[k].map(a=>a.map(x=>+x.toFixed(2)))
      }));
      console.log(JSON.stringify({id,zoom,w,h,index:job.index,limit:job.limit,results}));
    }
  }finally{await browser.close()}
})();
