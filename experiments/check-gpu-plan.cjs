// Run from the site root. Exercise plan reuse away from the boundary scenes in truth.json.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const source=fs.readFileSync('ink/astral-gpu.js','utf8').split('window.KX')[0];
const fieldPlan=Function(source+';return fieldPlan')();
for(const kind of [2,3,4]){
  const p=fieldPlan(kind),R=1e-12;
  p.anchor(-(1n<<445n),1n<<444n);
  // This view contracts to a fixed point. The common prefix used to run forever.
  const grow=p.ref.grow;
  p.ref.grow=n=>{assert(n<51000,'unbounded orbit');grow(n)};
  const s=p.prefix(R);
  assert(s.n<1000);
  assert(p.trace(s,R/2,0,50000)<0);
}
const plan=fieldPlan(2);
for(const x of [1n,2n]){
  plan.anchor(-x*(1n<<446n),1n<<443n);
  plan.zero.grow(1000);
  assert(plan.skips(1e-12),'a new orbit needs its own table, even at the same zoom and version');
  assert(!plan.skips(1e-12));
  const s=plan.prefix(1e-12);
  assert(plan.survey(s,640,360,1e-15,0,0,Infinity).complete);
  assert(plan.survey(s,640,360,1e-15,0,0,Infinity).work>0);
}
console.log('Interior prefixes, survey reset and skip table reuse passed');
const S=2**448;
// Changing only the long side leaves pixel spacing unchanged, but moves the probes.
function mandelbrotPlan(){
  const p=fieldPlan(2);
  p.anchor(BigInt(-.74365*S),BigInt(.13183*S));
  return p;
}
function surveySize(p,w,h){
  const step=.005/Math.min(w,h),radius=Math.hypot(w,h)*step/2;
  const s=p.prefix(radius);
  p.ref.grow(s.n+768);p.zero.grow(1000);p.skips(radius);
  return p.survey(s,w,h,step,0,0,Infinity);
}
for(const portrait of [false,true]){
  const dims=side=>portrait?[600,side]:[side,600];
  const reused=mandelbrotPlan();
  surveySize(reused,...dims(801));
  const expected=surveySize(mandelbrotPlan(),...dims(1700));
  assert.deepEqual(surveySize(reused,...dims(1700)),expected);
  assert.deepEqual(surveySize(reused,...dims(1700)),expected);
}
for(const span of [1e-12,1e-30,1e-50,1e-96,1e-100]){
  const ship=fieldPlan(3);
  ship.anchor(-2n<<448n,0n);
  const s=ship.prefix(span);
  assert(s.n>1);
  ship.zero.grow(1000);
  ship.skips(span);
  let max=0;
  for(let i=-4;i<=4;i++)for(let j=-4;j<=4;j++){
    const dx=i*span/8,dy=j*span/8;
    const cr=ship.fx+BigInt(dx*S),ci=BigInt(dy*S);
    let x=0n,y=0n,expected=-1;
    for(let n=1;n<512;n++){
      const p=x*y;
      [x,y]=[((x*x-y*y)>>448n)+cr,((p<0n?-p:p)>>447n)+ci];
      const r=Number(x*x+y*y)/S/S;
      if(r>=256){expected=n+1-Math.log2(.5*Math.log(r));break}
    }
    const actual=ship.trace(s,dx,dy,512);
    if(expected<0)assert(actual<0);
    else{
      max=Math.max(max,Math.abs(actual-expected));
      assert(Math.abs(actual-expected)<.05);
    }
  }
  console.log('Burning Ship axis',span,s.n,max);
}

// Recompute each cached opening with the independent fixed-point reference.
const {iterationLimit,MAX_LIMIT}=require('./shade-reference.cjs');
const viewer=fs.readFileSync('ink/astral.js','utf8').split('window.KX')[0];
const deepEvaluator=Function(viewer+';return deepEvaluator')();
const gpu=fs.readFileSync('ink/astral-gpu.js','utf8').replace('if(KX.gpuWarm)start();','return openingSurvey;');
const lookup=Function('window','KX',gpu+';return KX.fieldGPU')({},{});
const parse=s=>{
  const [i,f='']=s.replace('-','').split('.');
  return (s[0]==='-'?-1n:1n)*(BigInt(i+f)<<448n)/10n**BigInt(f.length);
};
for(const s of require('./truth.json').filter(s=>s.name==='opening'&&s.zoom===1)){
  const kind=['dendrite','julia','mandelbrot','burning-ship','tricorn'].indexOf(s.id);
  for(const [w,h] of [[16,9],[16,10],[4,3],[3,2],[9,16]]){
    const job={...s,w,h,cx:+s.x,cy:+s.y},unit=s.span/Math.min(w,h);
    const at=deepEvaluator([1,2,0,3,4][kind],parse(s.x),parse(s.y),MAX_LIMIT,Math.hypot(w,h)*unit/2);
    const counts=[];
    for(let y=0;y<18;y++)for(let x=0;x<32;x++){
      counts.push(at(((x+.5)*w/32-w/2)*unit,((y+.5)*h/18-h/2)*unit));
    }
    const limit=iterationLimit(counts);
    const work=Math.ceil(counts.reduce((a,b)=>a+(b<0?limit:Math.min(limit,b)),0)/counts.length);
    assert.deepEqual(lookup(kind,job),{limit,work,complete:true});
    assert.equal(lookup(kind,{...job,cx:job.cx+unit}),undefined);
    assert.equal(lookup(kind,{...job,w:w+.01}),undefined);
  }
}
console.log('Opening surveys match the reference');
