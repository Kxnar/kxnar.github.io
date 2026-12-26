// Exercise orbit reuse, memory growth, strip halos and odd SIMD tails. The
// reference in this check is a cold instance rendering all rows in one job.
const fs=require('node:fs'),assert=require('node:assert/strict');
const src=fs.readFileSync('ink/astral.js','utf8').split('window.KX')[0];
const wasm=new WebAssembly.Module(fs.readFileSync('ink/astral-kernels.wasm'));
const scenes=require('./truth.json'),{fixed}=require('./fractal-fixtures.cjs');
function load(){
  const field=Function(src+';return renderField')();
  assert(field.initWasm(wasm));
  return field;
}
const warm=load();
let checks=0;
for(const i of [0,8,12,45,40,43,48,55,59,65,29,34]){
  const {id,x,y,span,zoom}=scenes[i];
  const fp=s=>fixed(s.includes('.')?s:s+'.0');
  const view={id,cx:+x,cy:+y,span,zoom};
  if(zoom>1e5)Object.assign(view,{fx:fp(x),fy:fp(y)});
  for(const scale of [1,.125,2,1]){
    const job={...view,span:span*scale,w:scale===1?117:89,h:53};
    const cold=load(),expected=cold(job);
    const limit=warm({...job,probeOnly:true});
    assert.equal(limit,cold._lastLimit,id+' survey '+zoom);
    const rows=[[52,1],[2,15],[0,1],[17,35],[1,1]],stride=job.w*4;
    const pixels=warm({...job,bands:rows.flat(),limit,rcap:expected.length});
    let start=0;
    for(const [y,count] of rows){
      assert.equal(Buffer.compare(Buffer.from(expected.subarray(y*stride,(y+count)*stride)),
        Buffer.from(pixels.subarray(start,start+count*stride))),0,id+' at '+zoom+' strip '+y);
      start+=count*stride;
    }
    checks++;
  }
}
console.log(checks,'cold frames match shuffled strips');
