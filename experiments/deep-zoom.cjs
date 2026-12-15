// Run with node experiments/deep-zoom.cjs. Standalone CPU experiment only.
const fs = require('node:fs');
const source = fs.readFileSync(__dirname+'/../ink/astral.js','utf8').split('window.KX')[0];
const compile = s => Function(s+'\nreturn renderField')();
const baseline = compile(source);
// Keep offsets separate all the way into the evaluator. Restore absolute
// coordinates only for the decorative wave in the full-resolution pass.
const candidate = compile(source
  .replace('function renderField({','function renderField({evaluate,')
  .replace('if(kind===0)return evalMandel','if(evaluate)return evaluate(px,py);if(kind===0)return evalMandel')
  .replaceAll('(pixels,w,h,cx,cy,unit,max,kind,cScale,tbl)', '(pixels,w,h,0,0,unit,max,kind,cScale,tbl)')
  .replaceAll('py8=py*8','py8=(py+evaluate.cy)*8')
  .replaceAll('px0=cx-hw','px0=evaluate.cx-hw').replaceAll('px1=cx+(nx','px1=evaluate.cx+(nx'));

// Seahorse boundary fixture, solved for Z60 = Z59 with mpmath.
const X=process.env.STICKY?'-0.743643887037151':'-0.7442134270891177097253402003829949479965143544243385935171712520323742463877803347334864890973344435359265898584191263624303177237';
const Y=process.env.STICKY?'0.13182590420533':'0.1316051607737802589577463990618796995011003579780285624017947161279777387236011536758642560286434431146348022426934552356661721975';
const bits=512n, Q=1n<<bits;
const fixed=s=>BigInt(s.replace('.',''))*Q/10n**BigInt(s.split('.')[1].length);
const CX=fixed(X), CY=fixed(Y);
const num=x=>Number(x)/Number(Q);
const smooth=(n,r)=>n+1-Math.log(.5*Math.log(r))*Math.LOG2E;
function orbit(cx,cy,end,rx,ry){
  let x=0n,y=0n;
  for(let n=1;n<=end;n++){
    [x,y]=[((x*x-y*y)>>bits)+cx,((2n*x*y)>>bits)+cy];
    const u=num(x),v=num(y),r=u*u+v*v;
    if(rx){rx[n]=u;ry[n]=v;}
    if(r>=256)return rx?n:smooth(n,r);
  }
  return rx?end:-1;
}
function setup({w,h,span,zoom},skip=true){
  const end=99+Math.round(Math.log2(zoom)*18);
  const rx=new Float64Array(end+1),ry=new Float64Array(end+1);
  const last=orbit(CX,CY,end,rx,ry);
  // First-order Taylor prefix. Heuristic only, no certified error bound.
  const radius=Math.hypot(w,h)*span/(2*Math.min(w,h));
  let a=1,b=0,start=1;
  while(skip && start<last-1){
    const u=rx[start],v=ry[start];
    if(Math.hypot(a,b)*radius>1e-12*Math.hypot(u,v))break;
    [a,b]=[2*(u*a-v*b)+1,2*(u*b+v*a)];
    start++;
  }
  function evaluate(dx,dy){
    let x=a*dx-b*dy,y=a*dy+b*dx,m=start;
    for(let n=start+1;n<=end;n++){
      const p=2*rx[m]+x,q=2*ry[m]+y;
      const t=p*x-q*y+dx;
      y=p*y+q*x+dy;x=t;m++;
      const u=rx[m]+x,v=ry[m]+y,r=u*u+v*v;
      if(r>=256)return smooth(n,r);
      if(r<x*x+y*y||m===last){x=u;y=v;m=0;}
    }
    return -1;
  }
  return Object.assign(evaluate,{cx:+X,cy:+Y,start,end});
}
function verify(job){
  const f=setup(job), step=job.span/Math.min(job.w,job.h);
  const direct=Function(source.slice(source.indexOf('function evalMandel'),source.indexOf('function evalJulia'))+';return evalMandel')();
  let bad=0,oldBad=0,escaped=0,total=0;
  for(let i=-8;i<=8;i++)for(let j=-8;j<=8;j++){
    const x=i*step*12,y=j*step*7;
    const truth=orbit(CX+BigInt(Math.round(x*Number(Q))),CY+BigInt(Math.round(y*Number(Q))),f.end);
    const wrong=v=>(v<0)!==(truth<0)||Math.abs(v-truth)>.01;
    bad+=wrong(f(x,y));oldBad+=wrong(direct(+X+x,+Y+y,f.end+1));escaped+=truth>=0;total++;
  }
  console.log({zoom:job.zoom,start:f.start,total,escaped,oldBad,bad});
}
const methods=[j=>baseline(j),j=>candidate({...j,evaluate:setup(j)})];
if(process.env.PLAIN)methods.push(j=>candidate({...j,evaluate:setup(j,false)}));
const rounds=+(process.env.ROUNDS||6);
for(const zoom of process.env.STICKY?[1e5,1e9,1e15]:[1e5,1e9,1e15,1e30,1e90]){
  const job={id:'mandelbrot',cx:+X,cy:+Y,zoom,span:.005/zoom,w:240,h:150,preview:true};
  verify(job);
  for(const preview of [true,false]){
    const j=preview?job:{...job,w:640,h:400,preview};
    const test=methods[1](j), old=methods[0](j);
    let different=0;
    for(let i=0;i<test.length;i+=4)if(Math.abs(test[i]-old[i])>2)different++;
    console.log('red channel differs >2:',(100*different/(j.w*j.h)).toFixed(2)+'%');
    const times=methods.map(()=>[]);
    for(let r=-2;r<rounds;r++){
      for(let k=0;k<methods.length;k++){
        const i=r%2?methods.length-1-k:k;
        const t=performance.now(),pixels=methods[i](j),ms=performance.now()-t;
        if(pixels.length!==j.w*j.h*4)throw Error('size');
        if(r>=0)times[i].push(ms);
      }
    }
    console.log(zoom,preview?'preview':'full',times.map(t=>{
      t.sort((a,b)=>a-b);
      return [t[0],(t[(rounds-1)>>1]+t[rounds>>1])/2,t.at(-1)].map(x=>+x.toFixed(2));
    }));
  }
}
