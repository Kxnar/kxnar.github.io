// node experiments/check-gpu.cjs [--backends webgpu,webgl2] [--js astral-gpu.js] [--force] [--json out.json]
// Runs the real shader over the sample points of truth.json and compares escape counts.
// Needs Playwright (NODE_PATH) and a Chromium with a real GPU (CHROME). --force also tries views
// the renderer would hand to the CPU. Only the pixel position and the output colour are patched.
const {chromium}=require('playwright');
const fs=require('node:fs');
const arg=(k,d)=>{const i=process.argv.indexOf('--'+k);return i<0?d:process.argv[i+1]};
const force=process.argv.includes('--force');
const truth=JSON.parse(fs.readFileSync(__dirname+'/truth.json','utf8'));
const S=2**448,B=448n;
const parse=s=>{const neg=s[0]==='-',[i,f='']=s.replace('-','').split('.');const v=BigInt(i+f)*(1n<<B)/10n**BigInt(f.length);return neg?-v:v};
let source=fs.readFileSync(arg('js','ink/astral-gpu.js'),'utf8');
function patch(from,to){
  if(!source.includes(from))throw Error('shader changed, cannot find '+from);
  source=source.replaceAll(from,to);
}
// 256 offsets in pixels travel behind the ordinary uniforms, two to a vec4.
patch('array<vec4f,7>','array<vec4f,135>');
patch('vec4 u[7]','vec4 u[135]');
patch('size:112','size:2160');
patch('new Float32Array(28)','(window.probeData=new Float32Array(540))');
patch('p=view.xy+(pixel-size.xy*0.5)*view.z;',`
    let k=i32(pixel.x)+i32(pixel.y)*16;
    let at=u[7+k/2];
    p=view.xy+select(at.zw,at.xy,k%2==0)*view.z;`);
patch('rgb=(vec3f(base,base+3.0,base+10.0)+color*level*tint)/255.0;',`
    count=select(0.0,floor(max(count+2.0,0.0)*256.0),n<view.w);
    rgb=vec3f(floor(count/65536.0),floor(count/256.0)%256.0,count%256.0)/255.0;`);
patch(".replaceAll('vec3f','vec3')",`.replaceAll('vec3f','vec3').replace('let k=i32(pixel.x)+i32(pixel.y)*16','int k=int(pixel.x)+int(pixel.y)*16')
  .replace('let at','vec4 at').replace('select(at.zw,at.xy,k%2==0)','(k%2==0?at.xy:at.zw)').replace('select(0.0,floor(max(count+2.0,0.0)*256.0),n<view.w)','(n<view.w?floor(max(count+2.0,0.0)*256.0):0.0)')
  .replace('floor(count/256.0)%256.0,count%256.0','mod(floor(count/256.0),256.0),mod(count,256.0)')`);
const palette=Array(5).fill([0,0,0]);
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--enable-unsafe-webgpu',
    '--ignore-gpu-blocklist','--enable-features=Vulkan','--use-angle=vulkan','--enable-gpu']});
  const report={};
  try{
    for(const backend of arg('backends','webgpu,webgl2').split(',')){
      const page=await browser.newPage();
      page.on('pageerror',e=>{console.error(e.message);process.exitCode=1});
      page.on('console',m=>console.error(m.text()));
      await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}));
      await page.goto('https://local.test/');
      if(backend==='webgl2')await page.evaluate(()=>Object.defineProperty(navigator,'gpu',{value:undefined}));
      await page.evaluate(body=>{const s=document.createElement('script');s.textContent=body;document.head.append(s)},source);
      await page.evaluate(()=>new Promise(done=>{KX.fieldGPU.start(done);if(!KX.fieldGPU.pending())done()}));
      const rows=await page.evaluate(({scenes,palette,force})=>{
        const read=document.createElement('canvas');read.width=read.height=16;
        const ctx=read.getContext('2d',{willReadFrequently:true});
        return scenes.map(s=>{
          const job={...s,w:16,h:16,fx:BigInt(s.fx),fy:BigInt(s.fy)};
          if(s.zoom<=1e5){delete job.fx;delete job.fy}
          const can=KX.fieldGPU.canRender(job);
          if(!can&&!force)return null;
          probeData.set(s.points.flat().map(v=>v*16),28);
          const out=KX.fieldGPU.render(job,palette);
          if(!out)return null;
          ctx.drawImage(out,0,0);
          const d=ctx.getImageData(0,0,16,16).data,counts=[];
          for(let i=0;i<256;i++){
            const v=d[i*4]*65536+d[i*4+1]*256+d[i*4+2];
            counts.push(v?v/256-2:-1);
          }
          return counts;
        });
      },{palette,force,scenes:truth.map(s=>({id:s.id,zoom:s.zoom,span:s.span,points:s.points,
        cx:Number(parse(s.x))/S,cy:Number(parse(s.y))/S,fx:String(parse(s.x)),fy:String(parse(s.y))}))});
      console.log('\n'+backend);
      let good=0,total=0,skipped=0;
      report[backend]=rows.map((got,i)=>{
        const s=truth[i],name=`${s.id} ${s.name} ${s.zoom.toExponential(1)}`;
        if(!got){skipped++;console.log(name.padEnd(44),'not rendered on the GPU');return {name,ok:null}}
        let ok=0,black=0,ghost=0;
        got.forEach((v,k)=>{
          const t=s.counts[k];
          if(t<0?v<0:v>=-1.5&&v!==-1&&Math.abs(v-t)<.05)ok++;
          else if(v===-1)black++;
          else if(t<0)ghost++;
        });
        good+=ok;total+=got.length;
        console.log(name.padEnd(44),(ok/got.length*100).toFixed(1).padStart(5)+'%',black?`${black} black but escaping`:'',ghost?`${ghost} escaped but interior`:'');
        return {name,ok:ok/got.length,black,ghost};
      });
      console.log(`${backend}: ${good} of ${total} rendered samples (${(100*good/total).toFixed(2)}%), ${skipped} of ${rows.length} scenes not rendered, ${(100*good/(rows.length*256)).toFixed(2)}% of all samples`);
      await page.close();
    }
    if(arg('json'))fs.writeFileSync(arg('json'),JSON.stringify(report,null,1));
  }finally{await browser.close()}
})();
