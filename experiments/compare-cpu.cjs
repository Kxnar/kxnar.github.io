// Table interpolation may move a channel across a rounding boundary. On
// chaotic pixels use the same 12x12 block test as check-frame.cjs.
const assert=require('node:assert/strict');
module.exports=function compareCPU(job,a,b){
  const {id,w,h,zoom}=job,label=id+' at '+zoom+' preview='+!!job.preview;
  assert.equal(a.length,w*h*4,label);
  assert.equal(b.length,a.length,label);
  if(!['mandelbrot','dendrite','julia','burning-ship','tricorn'].includes(id)){
    assert.equal(Buffer.compare(Buffer.from(a),Buffer.from(b)),0,label);
    return;
  }
  let bad=0,blocks=0,off=0;
  for(let y=0;y<h;y+=12)for(let x=0;x<w;x+=12){
    const diff=[0,0,0];
    for(let j=y;j<Math.min(y+12,h);j++)for(let i=x;i<Math.min(x+12,w);i++){
      const k=(j*w+i)*4;
      let worst=0;
      for(let c=0;c<3;c++){
        const d=a[k+c]-b[k+c];
        diff[c]+=d;
        worst=Math.max(worst,Math.abs(d));
      }
      assert.equal(b[k+3],255,label);
      if(worst>2)bad++;
    }
    if(y+12<=h&&x+12<=w){
      blocks++;
      if(diff.some(v=>Math.abs(v)>8*144))off++;
    }
  }
  assert(bad<=w*h*.005&&off<=blocks*.01,label+' pixels off '+bad+'/'+w*h+' blocks '+off+'/'+blocks);
};
