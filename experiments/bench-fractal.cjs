// node experiments/bench-fractal.cjs [rounds] [baseline astral.js]
// Times complete CPU jobs, including orbit construction, shading and pixel allocation.
const fs=require('node:fs');
const assert=require('node:assert/strict');
const {fixtures,fixed}=require('./fractal-fixtures.cjs');
const rounds=Number(process.argv[2]||10);
const path=__dirname+'/../ink/astral.js';
function load(file){
  const src=fs.readFileSync(file,'utf8').split('window.KX')[0];
  return Function(src+'\nreturn renderField')();
}
const render=[load(process.argv[3]||path),load(path)];
assert(render[1].initWasm(fs.readFileSync(__dirname+'/../ink/astral-kernels.wasm')));
const scenes=[...fixtures,['burning-ship',.069,'-2.0','0.0'],['tricorn',2.94,'-2.0','0.0']];
const quantile=(times,q)=>times.slice().sort((a,b)=>a-b)[Math.ceil(q*times.length)-1];
for(const [id,initial,x,y] of scenes){
  for(const zoom of [1024,1e6,1e100]){
    const job={id,zoom,cx:+x,cy:+y,span:initial/zoom};
    if(zoom>1e5)Object.assign(job,{fx:fixed(x),fy:fixed(y)});
    const times=[[],[]];
    for(let i=-2;i<rounds;i++){
      const outputs=[];
      Object.assign(job,i===-2?{w:157,h:99,preview:true}:{w:320,h:180,preview:false});
      for(const k of [i&1,1-(i&1)]){
        const start=performance.now();
        outputs[k]=render[k](job);
        if(i>=0)times[k].push(performance.now()-start);
      }
      assert.equal(Buffer.compare(Buffer.from(outputs[0].buffer),Buffer.from(outputs[1].buffer)),0,
        id+' at '+zoom+' preview='+job.preview);
    }
    const [a,b]=times.map(t=>quantile(t,.5));
    console.log(id,zoom,'median ms',a.toFixed(2),b.toFixed(2),(a/b).toFixed(2)+'x',
      ...(rounds>=100?['p99 ms',...times.map(t=>quantile(t,.99).toFixed(2))]:[]));
  }
}
