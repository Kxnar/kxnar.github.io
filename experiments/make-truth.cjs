// node experiments/make-truth.cjs   (about a minute, eight threads) writes experiments/truth.json
// stable[k] is 1 when moving the sample by a twentieth of a 1080p pixel in each direction changes its count
// by less than 0.05. The other samples are chaotic within a pixel, so no single count is the right colour.
// converged[k] requires matching six-decimal counts at all three precisions.
// A zero excludes the stored 640-bit result even from the all-sample score.
// Reference escape counts from direct iteration with 640 fractional bits. No perturbation, no skipping,
// no floating point until the escape test, so it shares no shortcut with the renderer it judges.
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const fs=require('node:fs');
const {fixtures}=require('./fractal-fixtures.cjs');
const S448=2**448,LIMIT=20000,N=16;
const parse=s=>{const neg=s[0]==='-',[i,f='']=s.replace('-','').split('.');const v=BigInt(i+f)*(1n<<448n)/10n**BigInt(f.length);return neg?-v:v};
const kinds=['mandelbrot','dendrite','julia','burning-ship','tricorn'];
function direct(kind,x0,y0,B=640n){
  // x0,y0 hold 448 fractional bits, the precision the viewer stores its camera in.
  const px=x0<<(B-448n),py=y0<<(B-448n),mandel=kind===0||kind>2;
  const c=v=>BigInt(v*S448)<<(B-448n);
  const cr=mandel?px:c(kind===1?-.8:-.4),ci=mandel?py:c(kind===1?.156:.6);
  let x=mandel?0n:px,y=mandel?0n:py;
  const bail=256n<<(2n*B),one=2**640;
  for(let n=0;n<=LIMIT;n++){
    const xx=x*x,yy=y*y;
    if(xx+yy>=bail){
      const u=Number(x>>(B-640n))/one,v=Number(y>>(B-640n))/one;
      return n+1-Math.log2(.5*Math.log(u*u+v*v));
    }
    let p=2n*x*y;
    if(kind===4||kind===3&&p<0n)p=-p;
    y=(p>>B)+ci;x=((xx-yy)>>B)+cr;
  }
  return -1;
}
if(!isMainThread){
  parentPort.on('message',({i,scene})=>{
    const fx=parse(scene.x),fy=parse(scene.y),kind=kinds.indexOf(scene.id),out=[],stable=[],converged=[];
    const nudge=BigInt(Math.round(scene.span/21600*S448));
    for(const [a,b] of scene.points){
      const x=fx+BigInt(Math.round(a*scene.span*S448)),y=fy+BigInt(Math.round(b*scene.span*S448));
      const count=direct(kind,x,y);
      const stored=+count.toFixed(6);
      out.push(stored);
      const agrees=[768n,1024n].every(bits=>+direct(kind,x,y,bits).toFixed(6)===stored);
      converged.push(+agrees);
      stable.push(+(agrees&&[[nudge,0n],[-nudge,0n],[0n,nudge],[0n,-nudge]].every(([p,q])=>{
        const near=direct(kind,x+p,y+q);
        return near<0?count<0:count>=0&&Math.abs(near-count)<.05;
      })));
    }
    parentPort.postMessage({i,out,stable:stable.join(''),converged:converged.join('')});
  });
}else{
  const minis=[ // Nuclei found by period detection and Newton's method near the Seahorse fixture.
    ['period 60',-10.05,'-0.74421069271457817855009869127127382754846444611498700822759930347532068107835053596319817678455638214741676231760857747571257631851270512465','0.13160278035625949984443395967130086940108698646575074806861171863056152746596452341004948159207430520471525136827800806160842075464967500298'],
    ['period 81',-30.25,'-0.74421342708911739923780621991179572886656576530153921066491592536810917516169216898798117441998503065377150503288994809606220916030811275376','0.13160516077378030765516928507379094307453067633237580210856927880977814341294848321757799873234151642379052034599873116215421071682360444792'],
    ['period 148',-94.21,'-0.74421342708911770972534020038299494799651435442761796177712487795435126346555871225104043221871607330692680866624191290553466857299091303186','0.13160516077378025895774639906187969950110035797817679104474842514182878132610781675659969828244279807969819714199091015122982860899837560115']];
  const scenes=[];
  const add=(name,id,x,y,initial,zoom)=>scenes.push({name,id,x,y,zoom,span:initial/zoom});
  for(const [id,x,y,span] of [['mandelbrot','-.74365','.13183',.005],['dendrite','0.0','0.0',1.72],['julia','0.0','0.0',2.06],
    ['burning-ship','-1.755','-.027',.069],['tricorn','-.12','0.0',2.94]])for(const zoom of [1,400])add('opening',id,x,y,span,zoom);
  for(const [id,span,x,y] of [...fixtures,['burning-ship',.069,'-2.0','0.0'],['tricorn',2.94,'-2.0','0.0']])
    for(const zoom of [1e3,1e6,1e12,1e30,1e100])add('fixture',id,x,y,span,zoom);
  for(const [name,size,x,y] of minis)for(const width of [40,4])
    add(name+' x'+width,'mandelbrot',x,y,.005,.005/(width*10**size));
  // Points found by repeatedly zooming tenfold into the busiest escaping part of the view.
  for(const d of JSON.parse(fs.readFileSync(__dirname+'/descents.json')))for(const zoom of [1e4,1e8,1e20,1e50,1e90])
    add('descent',d.id,d.x,d.y,d.span,zoom);
  let seed=1;
  const random=()=>(seed=Math.imul(seed,48271)>>>0)/2**32;
  for(const s of scenes){
    s.points=[];
    for(let j=0;j<N;j++)for(let i=0;i<N;i++)s.points.push([+((i+random())/N-.5).toFixed(4),+((j+random())/N-.5).toFixed(4)]);
  }
  let next=0,left=scenes.length;
  for(let t=0;t<8;t++){
    const w=new Worker(__filename);
    const give=()=>{if(next<scenes.length){w.postMessage({i:next,scene:scenes[next]});next++}else w.terminate()};
    w.on('message',({i,out,stable,converged})=>{
      scenes[i].counts=out;scenes[i].stable=stable;scenes[i].converged=converged;give();
      if(--left===0){
        fs.writeFileSync(__dirname+'/truth.json','[\n'+scenes.map(s=>JSON.stringify(s)).join(',\n')+'\n]\n');
        console.log(scenes.length,'scenes,',scenes.length*N*N,'points');
      }
    });
    give();
  }
}
