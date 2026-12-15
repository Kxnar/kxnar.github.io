// Run from the site root with node experiments/check-deep.cjs.
// Compare the actual worker evaluator to direct fixed-point iteration.
// Seahorse Valley uses Z60 = Z59. Julia fixtures are repelling fixed
// points of z²+c, using the same binary64 constants as the shallow path.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {deepEvaluator,renderField}=Function(fs.readFileSync('ink/astral.js','utf8').split('window.KX')[0]+';return {deepEvaluator,renderField}')();
const fixtures=[
['mandelbrot',.005,'-0.7442134270891177097253402003829949479965143544243385935171712520323742463877803347334864890973344435359265898584191263624303177237','0.1316051607737802589577463990618796995011003579780285624017947161279777387236011536758642560286434431146348022426934552356661721975'],
['dendrite',1.72,'1.52750311864353463227460793135191616947531241751173249390572825665856863652569578602042187973133511848014440025709109518655344817770513','-0.0759121783522878653764568658687429427997344025257309526545062431394591595504218065971744205889118132067567697325745860947211586608288011'],
['julia',2.06,'1.3759538517090117375925656142153620200700711348354947167650304384836960124007701830085982261779125845274224193454199403645130433941882','-0.342483795709889467458033646551512181406005968296569084368768249850319086797051902808762597582076846184370985526436141517324179365858514']];
const S=2**448, fixed=s=>BigInt(s.replace('.',''))*(1n<<448n)/10n**BigInt(s.split('.')[1].length);
for(const [kind,[id,initial,sx,sy]] of fixtures.entries())for(const zoom of [1.01e5,1e12,1e30,1e100]){
 const fx=fixed(sx),fy=fixed(sy),span=initial/zoom,end=99+Math.round(Math.log2(zoom)*18);
 const evaluate=deepEvaluator(kind,fx,fy,end,span);
 let err=0,escaped=0,total=0;
 for(let i=-8;i<=8;i++)for(let j=-8;j<=8;j++){
  const dx=i*span/16,dy=j*span/16;
  const px=fx+BigInt(Math.round(dx*S)),py=fy+BigInt(Math.round(dy*S));
  let x=kind?px:0n,y=kind?py:0n;
  const cr=kind?BigInt((kind===1?-.8:-.4)*S):px,ci=kind?BigInt((kind===1?.156:.6)*S):py;
  let v=-1;
  for(let n=0;n<=end;n++){
    const r=Number(x*x+y*y)/S/S;
    if(r>=256){v=n+1-Math.log2(.5*Math.log(r));escaped++;break}
    [x,y]=[((x*x-y*y)>>448n)+cr,((x*y)>>447n)+ci];
  }
  const e=evaluate(dx,dy);
  assert(Number.isFinite(e));
  assert.equal(e<0,v<0);
  if(Math.abs(e-v)>.01)err++;
  total++;
 }
 const job={id,fx,fy,cx:+sx,cy:+sy,zoom,span,w:240,h:150,preview:true};
 // Highly sensitive boundary samples can diverge after hundreds of steps.
 assert(err<=1 && escaped>0, id+' at '+zoom);
 const pixels=renderField(job);
 assert.deepEqual(pixels,renderField(job));
 assert(new Set(pixels.filter((_,i)=>i%4===0)).size>20,'collapsed image');
 console.log(id,zoom,total-err,'of',total,'within 0.01 smooth iterations');
}

// Exact real-axis tip exercises conjugation and the Burning Ship fold.
// Compare the deltas against a direct orbit on both sides of the axis.
for(const kind of [3,4]){
  const id=kind===3?'burning-ship':'tricorn';
  for(const zoom of [1e6,1e30,1e100]){
    const span=(kind===3 ? .069:2.94)/zoom,fx=-2n*(1n<<448n);
    const evalAt=deepEvaluator(kind,fx,0n,600,span);
    for(let i=-3;i<=3;i++)for(const j of [-3,-1,1,3]){
      const dx=span*i/8,dy=span*j/8;
      const cr=fx+BigInt(dx*S),ci=BigInt(dy*S);
      let x=0n,y=0n,expected=-1;
      for(let n=1;n<=600;n++){
        const prod=2n*x*y;
        const im=kind===4||prod<0n?-prod:prod;
        [x,y]=[((x*x-y*y)>>448n)+cr,(im>>448n)+ci];
        const r=Number(x*x+y*y)/S/S;
        if(r>=256){expected=n+1-Math.log2(.5*Math.log(r));break}
      }
      assert(Math.abs(evalAt(dx,dy)-expected)<.01,id+' '+zoom);
    }
  }
}

// Known locations on the actual shapes, with enough precision to stay
// on the feature even when the viewport is narrower than a double ULP.
for(const [id,fx,fy] of [
  ['sierpinski',0n,fixed('-1.24')],
  ['tree',0n,BigInt(1.2*S)-BigInt(.86*S)],
  ['fern',BigInt(-.0392*S),BigInt(1.225*S)],
  ['newton',0n,0n]
]){
  for(const zoom of [1e6,1e100]){
    const job={id,fx,fy,cx:Number(fx)/S,cy:Number(fy)/S,zoom,span:3/zoom,w:180,h:120};
    const pixels=renderField(job);
    assert.deepEqual(pixels,renderField(job));
    assert(pixels.some((v,i)=>i%4===0&&v>25),id+' lost the shape at '+zoom);
    console.log(id,zoom,'visible');
  }
}
