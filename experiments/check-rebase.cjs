// At y=0 all three maps reduce to the real quadratic. Exercise the exact
// interval [-2,1/4] and its exterior even when the reference is off axis.
const fs=require('node:fs'),assert=require('node:assert/strict');
const src=fs.readFileSync('ink/astral.js','utf8').split('window.KX')[0];
const load=()=>Function(src+';return {renderField,deepEvaluator,fieldPalette}')();
const {renderField:js,deepEvaluator,fieldPalette}=load(),wasm=load().renderField;
assert(wasm.initWasm(fs.readFileSync('ink/astral-kernels.wasm')));
const {shade}=require('./shade-reference.cjs'),Q=1n<<448n;
for(const [id,kind,initial] of [['mandelbrot',0,.005],['burning-ship',3,.069],['tricorn',4,2.94]]){
  for(const power of [36,300]){
    const step=2**-power,span=64*step,fx=-2n*Q,fy=8n*(Q>>BigInt(power));
    const job={id,w:64,h:64,fx,fy,cx:-2,cy:8*step,span,zoom:initial/span};
    const points=Array.from({length:64},(_,x)=>[(x-32)/64,-8/64]);
    const ref=deepEvaluator(kind,fx,fy,20000,span);
    const row=points.map(([x,y])=>ref(x*span,y*span));
    assert(row.slice(0,32).every(n=>n>0));
    assert(row.slice(32).every(n=>n===-1));
    for(const render of [js,wasm]){
      const counts=render({...job,points,limit:20000});
      for(let i=0;i<64;i++)assert(Math.abs(counts[i]-row[i])<1e-7,id+' '+power+' x='+i);
      const pixels=render(job);
      for(let x=32;x<64;x++){
        const base=Uint8ClampedArray.from(shade(-1,0,fieldPalette(id),x,24,-2,job.cy));
        const k=(24*64+x)*4;
        assert.deepEqual(pixels.slice(k,k+3),base);
      }
      // A displacement smaller than one binary64 ULP of the camera's
      // imaginary component must not be snapped to the real axis.
      const off=fy+(Q>>BigInt(power+64));
      const [tip]=render({...job,fy:off,points:[[0,-8/64]],limit:20000});
      assert(tip>0&&Math.abs(tip-deepEvaluator(kind,fx,off,20000,span)(0,-8*step))<1e-7);
    }
    console.log(id,'spacing 2^-'+power,'full row, shaded interior and off-axis control passed');
  }
}
// A different invariant orbit with a cancelled real component: c=i cycles
// between -1+i and -i, without ever approaching the real axis.
for(const power of [36,300])for(const render of [js,wasm]){
  const step=2**-power,span=64*step;
  const job={id:'mandelbrot',fx:8n*(Q>>BigInt(power)),fy:Q,cx:8*step,cy:1,
    zoom:.005/span,span,w:64,h:64};
  assert.equal(render({...job,points:[[-.125,0]],limit:20000})[0],-1);
  const k=(32*64+24)*4;
  const base=Uint8ClampedArray.from(shade(-1,0,fieldPalette(job.id),24,32,0,1));
  assert.deepEqual(render(job).slice(k,k+3),base);
}
