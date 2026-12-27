// node experiments/check-gpu.cjs [--backends webgpu,webgl2] [--js astral-gpu.js] [--force] [--strict-all] [--json out.json]
// Runs the real shader over the sample points of truth.json and compares escape counts.
// Needs Playwright (NODE_PATH) and a Chromium with a real GPU (CHROME). --force also tries views
// the renderer would hand to the CPU. Only the pixel position and the output colour are patched.
const {chromium}=require('playwright');
const fs=require('node:fs');
const arg=(k,d)=>{const i=process.argv.indexOf('--'+k);return i<0?d:process.argv[i+1]};
const force=process.argv.includes('--force'),strictAll=process.argv.includes('--strict-all');
const truth=JSON.parse(fs.readFileSync(__dirname+'/truth.json','utf8'));
const S=2**448,B=448n;
const parse=s=>{const neg=s[0]==='-',[i,f='']=s.replace('-','').split('.');const v=BigInt(i+f)*(1n<<B)/10n**BigInt(f.length);return neg?-v:v};
let source=fs.readFileSync(arg('js','ink/astral-gpu.js'),'utf8');
function patch(from,to){
  if(!source.includes(from))throw Error('shader changed, cannot find '+from);
  source=source.replaceAll(from,to);
}
// 256 offsets in pixels travel behind the ordinary uniforms, two to a vec4.
patch('SLOTS=17','SLOTS=17+128');
patch('const data=new Float32Array(4*SLOTS)','const data=window.probeData=new Float32Array(4*SLOTS)');
patch('fn place(pixel:vec2f)->vec2f{return (pixel-u[0].xy*0.5)*u[1].x+u[1].yz;}',`
    fn place(pixel:vec2f)->vec2f{
      var k:i32=i32(pixel.x)+i32(pixel.y)*16;
      var o:vec2f=u[17+(k>>1u)].xy;
      if((k&1)==1){o=u[17+(k>>1u)].zw;}
      return o*u[1].x+u[1].yz;
    }`);
// Show the count as a 24-bit number with 8 fractional bits, offset by 4 so that zero means interior.
patch('if(c.x< -8.0){return paint(pixel,0.0,0.0,vec3f(0.0));}',`
      var v:f32=0.0;
      if(c.x> -8.0){v=floor((c.x+4.0+c.y)*256.0+0.5);}
      var hi:f32=floor(v/65536.0);var mid:f32=floor((v-hi*65536.0)/256.0);
      if(u[0].x>0.0){return vec3f(hi,mid,v-hi*65536.0-mid*256.0)/255.0;}`);
// Samples need the full 16x16 frame.
patch('const cost=k=>known?steps*k*k/known:k>.5?Infinity:0;','const cost=k=>0;');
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
      const rows=await page.evaluate(async({scenes,palette,force,backend})=>{
        const read=document.createElement('canvas');read.width=read.height=16;
        const ctx=read.getContext('2d',{willReadFrequently:true});
        const all=[];
        for(const s of scenes)all.push(await one(s));
        return all;
        async function one(s){
          const job={...s,w:16,h:16,fx:BigInt(s.fx),fy:BigInt(s.fy)};
          if(s.zoom<=1e5){delete job.fx;delete job.fy}
          await KX.fieldGPU.prepare(s.id);
          await new Promise(done=>KX.fieldGPU.after(done));
          if(!force&&!KX.fieldGPU.canRender(job))return null;
          probeData.set(s.points.flat().map(v=>v*16),68);
          const out=KX.fieldGPU.render(job,palette);
          if(!out)return null;
          // Adapter or device failure can silently switch the renderer to WebGL2.
          if(!out.getContext(backend))throw Error('Expected a '+backend+' canvas for '+s.id+' at '+s.zoom);
          ctx.drawImage(out,0,0);
          const d=ctx.getImageData(0,0,16,16).data,counts=[];
          for(let i=0;i<256;i++){
            const v=d[i*4]*65536+d[i*4+1]*256+d[i*4+2];
            counts.push(v?v/256-4:-9);
          }
          return counts;
        }
      },{palette,force,backend,scenes:truth.map(s=>({id:s.id,zoom:s.zoom,span:s.span,points:s.points,
        cx:Number(parse(s.x))/S,cy:Number(parse(s.y))/S,fx:String(parse(s.x)),fy:String(parse(s.y))}))});
      console.log('\n'+backend);
      // A stable sample is one whose true count hardly changes within a twentieth of a pixel.
      let good=0,total=0,firm=0,firmAll=0,skipped=0;
      report[backend]=rows.map((got,i)=>{
        const s=truth[i],name=`${s.id} ${s.name} ${s.zoom.toExponential(1)}`;
        if(!got){skipped++;process.exitCode=1;console.log(name.padEnd(44),'not rendered on the GPU');return {name,ok:null}}
        let ok=0,black=0,ghost=0,held=0,stable=0,conv=0;
        got.forEach((v,k)=>{
          if(s.converged&&s.converged[k]!=='1')return;
          conv++;
          const t=s.counts[k],right=t<0?v===-9:v!==-9&&Math.abs(v-t)<.05;
          ok+=right;
          if(s.stable[k]==='1'){stable++;held+=right}
          if(v===-9&&t>=0)black++;
          if(v!==-9&&t<0)ghost++;
        });
        good+=ok;total+=conv;firm+=held;firmAll+=stable;
        // Every stable point is mandatory. --strict-all also gates on subpixel-chaotic points.
        if(!stable||held!==stable||got.length!==s.counts.length||strictAll&&ok!==conv)process.exitCode=1;
        console.log(name.padEnd(40),'stable',(held/stable*100).toFixed(1).padStart(5)+'% of',String(stable).padEnd(4),
          'all',(ok/conv*100).toFixed(1).padStart(5)+'%',black?` ${black} black but escaping`:'',ghost?` ${ghost} escaped but interior`:'');
        return {name,stable:held/stable,all:ok/conv,black,ghost};
      });
      console.log(`${backend}: ${firm} of ${firmAll} stable samples (${(100*firm/firmAll).toFixed(2)}%), ${good} of ${total} samples (${(100*good/total).toFixed(2)}%), ${skipped} of ${rows.length} scenes not rendered`);
      await page.close();
    }
    if(arg('json'))fs.writeFileSync(arg('json'),JSON.stringify(report,null,1));
  }finally{await browser.close()}
})();
