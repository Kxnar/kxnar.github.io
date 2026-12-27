// node experiments/check-frame.cjs [--mode gpu,webgl,cpu] [--only text] [--keep dir]
// Compares the settled frame the viewer really shows with a reference frame: escape counts from double
// perturbation about a BigInt orbit (100% of stable truth samples) coloured by shade-reference.cjs.
// Smooth pixels, where the count changes slowly, must match closely. Dense ones must match as 12x12 block
// averages, because their single samples are chaotic and a settled frame may be supersampled.
// Reference frames are kept in ~/.cache/fractal-frames under a hash of all they depend on.
const {Worker,isMainThread,parentPort}=require('node:worker_threads');
const fs=require('node:fs'),crypto=require('node:crypto');
const {slopeOf,shade,iterationLimit,MAX_LIMIT}=require('./shade-reference.cjs');
const W=640,H=360,kinds=['mandelbrot','dendrite','julia','burning-ship','tricorn'];
const source=file=>fs.readFileSync(__dirname+'/../ink/'+file,'utf8').split('window.KX')[0];
const parse=s=>{const neg=s[0]==='-',[i,f='']=s.replace('-','').split('.');const v=BigInt(i+f)*(1n<<448n)/10n**BigInt(f.length);return neg?-v:v};
if(!isMainThread){
  const {deepEvaluator,fieldPalette}=Function(source('astral.js')+';return {deepEvaluator,fieldPalette}')();
  parentPort.on('message',({i,scene:s})=>{
    const unit=s.span/H,at=deepEvaluator(kinds.indexOf(s.id),parse(s.x),parse(s.y),MAX_LIMIT,Math.hypot(W,H)*unit/2);
    const probes=[];
    for(let y=0;y<18;y++)for(let x=0;x<32;x++)probes.push(at(((x+.5)*20-W/2)*unit,((y+.5)*20-H/2)*unit));
    const limit=iterationLimit(probes),counts=new Float64Array(W*H),smooth=new Uint8Array(W*H),rgb=new Float32Array(W*H*3);
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){
      const c=at((x-W/2)*unit,(y-H/2)*unit);
      counts[y*W+x]=c>limit?-1:c;
    }
    const palette=fieldPalette(s.id),cx=Number(parse(s.x))/2**448,cy=Number(parse(s.y))/2**448;
    for(let y=0,k=0;y<H;y++)for(let x=0;x<W;x++,k++){
      const near=[];
      if(x)near.push(counts[k-1]);if(x<W-1)near.push(counts[k+1]);
      if(y)near.push(counts[k-W]);if(y<H-1)near.push(counts[k+W]);
      const slope=slopeOf(counts[k],near);
      smooth[k]=counts[k]<0?near.every(c=>c<0):slope<.25;
      rgb.set(shade(counts[k],slope,palette,x,y,cx+(x-W/2)*unit,cy+(y-H/2)*unit),k*3);
    }
    parentPort.postMessage({i,limit,smooth,rgb});
  });
  return;
}
const {chromium}=require('playwright');
// Pass --browser firefox or --browser webkit to run the same comparisons there.
const arg=(k,d)=>{const i=process.argv.indexOf('--'+k);return i<0?d:process.argv[i+1]};
const scenes=require('./truth.json').filter(s=>s.name!=='fixture'||s.zoom===1e3||s.zoom===1e12)
  .map(s=>({name:s.name+' '+s.id+' '+s.zoom.toExponential(0),id:s.id,x:s.x,y:s.y,span:s.span,zoom:s.zoom}))
  .filter(s=>s.name.includes(arg('only','')));
const ppm=(file,rgb)=>fs.writeFileSync(file,Buffer.concat([Buffer.from(`P6 ${W} ${H} 255\n`),Buffer.from(Uint8ClampedArray.from(rgb))]));
function references(){
  const dir=require('node:os').homedir()+'/.cache/fractal-frames',out=[],todo=[];
  fs.mkdirSync(dir,{recursive:true});
  const code=Function(source('astral.js')+';return deepEvaluator+""+fieldPalette')()+
    fs.readFileSync(__dirname+'/shade-reference.cjs')+fs.readFileSync(__filename,'utf8').split('const {chromium}')[0];
  const file=s=>dir+'/'+crypto.createHash('sha1').update(code+JSON.stringify(s)).digest('hex');
  scenes.forEach((s,i)=>{
    if(!fs.existsSync(file(s)))return todo.push(i);
    const b=fs.readFileSync(file(s)),f=new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+4+W*H*12));
    out[i]={limit:f[0],rgb:f.subarray(1),smooth:b.subarray(4+W*H*12)};
  });
  if(!todo.length)return Promise.resolve(out);
  return new Promise((resolve,reject)=>{
    let left=todo.length;
    for(let t=Math.min(6,left);t--;){
      const w=new Worker(__filename);
      const give=()=>{const i=todo.shift();if(i===undefined)w.terminate();else w.postMessage({i,scene:scenes[i]})};
      w.on('error',reject);
      w.on('message',r=>{
        out[r.i]=r;
        const part=file(scenes[r.i])+'.'+process.pid;
        fs.writeFileSync(part,Buffer.concat([Buffer.from(Float32Array.of(r.limit).buffer),Buffer.from(r.rgb.buffer),r.smooth]));
        fs.renameSync(part,file(scenes[r.i]));
        give();if(!--left)resolve(out);
      });
      give();
    }
  });
}
function compare(ref,got){
  let smooth=0,wrong=0;
  for(let k=0;k<W*H;k++)if(ref.smooth[k]){
    smooth++;
    for(let c=0;c<3;c++)if(Math.abs(Math.min(255,ref.rgb[k*3+c])-got[k*3+c])>4){wrong++;break}
  }
  let blocks=0,off=0,worst=0;
  for(let y=0;y<H;y+=12)for(let x=0;x+12<=W;x+=12){
    blocks++;let far=0;
    for(let c=0;c<3;c++){
      let a=0,b=0;
      for(let j=0;j<12;j++)for(let i=0;i<12;i++){const k=((y+j)*W+x+i)*3+c;a+=Math.min(255,ref.rgb[k]);b+=got[k]}
      far=Math.max(far,Math.abs(a-b)/144);
    }
    worst=Math.max(worst,far);off+=far>8;
  }
  return {smooth,wrong:smooth?wrong/smooth:0,off:off/blocks,worst};
}
(async()=>{
  const wanted=references();
  const gpu=['--enable-unsafe-webgpu','--ignore-gpu-blocklist','--enable-features=Vulkan','--use-angle=vulkan','--enable-gpu'];
  const engine=arg('browser','chromium');
  const browser=engine==='chromium'?await chromium.launch({executablePath:process.env.CHROME,args:gpu}):
    await require('playwright')[engine].launch({executablePath:engine==='webkit'?process.env.WEBKIT_EXECUTABLE_PATH:undefined});
  let failed=0;
  try{
    // Nothing here is timed, so the backends run side by side.
    await Promise.all(arg('mode','gpu,webgl,cpu').split(',').map(async mode=>{
      const page=await browser.newPage({viewport:{width:W,height:H},reducedMotion:'reduce'});
      page.on('pageerror',e=>{console.error('page error',e.message);failed++});
      if(mode==='webgl')await page.addInitScript(()=>Object.defineProperty(navigator,'gpu',{value:undefined}));
      await page.route(url=>url.protocol==='https:',route=>{
        const url=new URL(route.request().url()),file='.'+url.pathname;
        if(url.origin!=='https://local.test'||!fs.existsSync(file))return route.abort();
        if(file!=='./ink/astral.js')return route.fulfill({path:file});
        return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(file,'utf8').replace('return {open,stop,reach,',`
          window.probe={settled:()=>cached&&!cached.preview&&cached.request===request&&!inFlight,
            jump(zoom,span,fx,fy){
              Object.assign(view,{zoom,span,cx:Number(fx)/2**448,cy:Number(fy)/2**448});
              if(zoom>1e5){view.fx=fx;view.fy=fy}else{delete view.fx;delete view.fy}
              cached=sharp=null;cachedInField=false;overviews.length=0;shown=lastDrawn=null;draw(true,true);
            }};
          return {open,stop,reach,`)});
      });
      await page.goto('https://local.test/index.html');
      if(mode==='cpu')await page.evaluate(()=>{KX.fieldGPU=null});
      else await page.evaluate(()=>KX.fieldGPU.start());
      const refs=await wanted;
      let bad=0,id;
      for(const [i,s] of scenes.entries()){
        if(s.id!==id){
          await page.evaluate(async id=>{
            const sky=document.querySelector('#astral'),frame=()=>new Promise(requestAnimationFrame);
            if(sky.open){KX.astral.stop();while(sky.open)await frame()}
            KX.astral.open(id);
            while(!probe.settled())await frame();
          },id=s.id);
        }
        const text=await page.evaluate(async({s,x,y})=>{
          probe.jump(s.zoom,s.span,BigInt(x),BigInt(y));
          const limit=performance.now()+20000;
          while(!probe.settled()){if(performance.now()>limit)return null;await new Promise(requestAnimationFrame)}
          await new Promise(requestAnimationFrame);
          const field=document.querySelector('#field'),d=field.getContext('2d').getImageData(0,0,field.width,field.height).data;
          if(field.width!==innerWidth||field.height!==innerHeight)return field.width+'x'+field.height;
          let out='';for(let i=0;i<d.length;i+=4)out+=String.fromCharCode(d[i],d[i+1],d[i+2]);
          return btoa(out);
        },{s,x:String(parse(s.x)),y:String(parse(s.y))});
        if(!text||text.length<20){console.log(mode,s.name,text?'wrong size '+text:'did not settle');bad++;continue}
        const got=Buffer.from(text,'base64'),r=compare(refs[i],got),ok=r.wrong<=.005&&r.off<=.01;
        if(!ok)bad++;
        console.log(mode.padEnd(5),ok?'ok  ':'FAIL',s.name.padEnd(34),'limit',String(refs[i].limit).padEnd(6),
          'smooth pixels off',(r.wrong*100).toFixed(2).padStart(6)+'%','blocks off',(r.off*100).toFixed(1).padStart(5)+'%','worst block',r.worst.toFixed(1));
        if(arg('keep')){const base=arg('keep')+'/'+s.name.replaceAll(' ','-');ppm(base+'-ref.ppm',refs[i].rgb);ppm(base+'-'+mode+'.ppm',got)}
      }
      console.log(mode,scenes.length-bad,'of',scenes.length,'scenes match');
      failed+=bad;
      await page.close();
    }));
  }finally{await browser.close()}
  process.exitCode=failed?1:0;
})();
