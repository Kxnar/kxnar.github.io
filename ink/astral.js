function fieldPalette(id){
  const pigments=fieldPalette.colors||(fieldPalette.colors={
    julia:[[12,17,40],[49,50,96],[161,92,100],[243,171,94],[255,239,190]],
    'burning-ship':[[25,9,20],[85,26,32],[172,49,32],[231,127,56],[255,245,184]],
    tricorn:[[10,16,32],[28,63,93],[69,123,156],[146,194,189],[254,243,201]],
    mandelbrot:[[16,11,31],[48,25,68],[95,61,130],[212,136,103],[255,237,182]],
    dendrite:[[6,15,24],[16,52,64],[44,98,92],[203,145,70],[255,239,174]]
  });
  return pigments[id]||pigments.dendrite;
}

// Only used beyond the original 100,000× ceiling. A 448-bit fraction leaves
// over 80 guard bits at 10^100×, including Seahorse Valley's narrow span.
function deepEvaluator(kind,fx,fy,end,radius,directOnly=false){
  const bits=448n,scale=2**448;
  const mandel=kind===0||kind>=3;
  const cr=mandel?fx:BigInt((kind===1?-.8:-.4)*scale);
  const ci=mandel?fy:BigInt((kind===1 ? .156 : .6)*scale);
  const centreX=Number(fx)/scale,centreY=Number(fy)/scale;
  const nearAxis=(dx,dy)=>mandel&&(Math.abs(centreY+dy)<=1e-11*Math.abs(dy)||
    Math.abs(centreX+dx)<=1e-11*Math.abs(dx));
  // Reconstruct from the original camera, never the rounded sum at rebase.
  function direct(dx,dy){
    const px=fx+BigInt(Math.round(dx*scale)),py=fy+BigInt(Math.round(dy*scale));
    if(mandel&&py===0n&&px>=-(2n<<bits)&&px<=(1n<<446n))return -1;
    const a=mandel?px:cr,b=mandel?py:ci;
    let x=mandel?0n:px,y=mandel?0n:py,ox=x,oy=y,period=1,step=0;
    for(let n=0;n<=end;n++){
      const xx=x*x,yy=y*y;
      if(xx+yy>=(256n<<896n)){
        const u=Number(x)/scale,v=Number(y)/scale;
        return n+1-Math.log2(.5*Math.log(u*u+v*v));
      }
      const p=2n*x*y;
      y=((kind===4||kind===3&&p<0n?-p:p)>>bits)+b;
      x=((xx-yy)>>bits)+a;
      if(x===ox&&y===oy)return -1;
      if(++step===period){ox=x;oy=y;step=0;period*=2;}
    }
    return directOnly?-2:-1;
  }
  if(directOnly)return direct;
  function orbit(x,y){
    const re=new Float64Array(end+1),im=new Float64Array(end+1);
    for(let n=0;;n++){
      const u=re[n]=Number(x)/scale,v=im[n]=Number(y)/scale;
      if(n===end||u*u+v*v>=256)return {re,im,last:n};
      const next=((x*x-y*y)>>bits)+cr;
      const product=2n*x*y;
      const folded=kind===4||(kind===3&&product<0n)?-product:product;
      y=(folded>>bits)+ci;x=next;
    }
  }
  // This disk maps into the radius-1/2 disk for all three quadratic maps.
  if(mandel&&Math.hypot(Number(cr)/scale,Number(ci)/scale)+radius<=.25)return ()=>-1;
  const ref=mandel?orbit(0n,0n):orbit(fx,fy);
  // Julia pixels start at different z values but share c. Rebase against
  // the orbit of zero, which is generally different from the camera orbit.
  const zero=mandel?ref:orbit(0n,0n);
  const smooth=(n,r)=>n+1-Math.log(.5*Math.log(r))*Math.LOG2E;

  if(kind>=3){
    // Tricorn conjugates the square. Burning Ship folds its imaginary
    // component across zero. Subtract before folding to retain tiny deltas.
    // A real 2x2 derivative also handles reflections. Stop before any
    // pixel can cross a fold, where a single derivative no longer applies.
    let start=1,xx=1,xy=0,yx=0,yy=1,error=0;
    while(start<ref.last-1){
      const u=ref.re[start],v=ref.im[start],z=Math.hypot(u,v);
      const delta=Math.hypot(xx,xy,yx,yy)*radius+error;
      if(delta>z*1e-16||z+delta>=16)break;
      if(kind===3&&delta>=Math.min(Math.abs(u),Math.abs(v)))break;
      const sign=kind===4||u*v<0?-1:1;
      const a=2*(u*xx-v*yx)+1,b=2*(u*xy-v*yy);
      const c=2*sign*(v*xx+u*yx),d=2*sign*(v*xy+u*yy)+1;
      error=2*z*error+delta*delta;
      if(error>1e-11*Math.hypot(a,b,c,d)*radius)break;
      xx=a;xy=b;yx=c;yy=d;start++;
    }
    return function folded(dx,dy){
      if(nearAxis(dx,dy))return direct(dx,dy);
      let x=xx*dx+xy*dy,y=yx*dx+yy*dy,m=start;
      if(ref.last===1){
        const u=ref.re[1]+x,v=ref.im[1]+y,r=u*u+v*v;
        if(r>=256)return smooth(1,r);
        x=u;y=v;m=0;
      }
      for(let n=start+1;n<=end;n++){
        const u=ref.re[m],v=ref.im[m];
        const next=(2*u+x)*x-(2*v+y)*y+dx;
        const d=2*(u*y+v*x+x*y),p=2*u*v;
        const diff=kind===4?-d:p>=0?(p+d>=0?d:-2*p-d):(p+d<=0?-d:2*p+d);
        x=next;y=diff+dy;m++;
        const a=ref.re[m]+x,b=ref.im[m]+y,r=a*a+b*b;
        if(r>=256)return smooth(n,r);
        if(r<x*x+y*y||m===ref.last){
          if(r<1e-20*(x*x+y*y))return direct(dx,dy);
          x=a;y=b;m=0;
        }
      }
      return -1;
    };
  }

  // Skip the common linear prefix. Bound the discarded quadratic terms
  // over the entire viewport, and never skip a possible escape.
  let start=mandel?1:0,a=1,b=0,error=0;
  while(start<ref.last-1){
    const u=ref.re[start],v=ref.im[start],z=Math.hypot(u,v);
    const delta=Math.hypot(a,b)*radius+error;
    if(z+delta>=16||delta>z*1e-16)break;
    const next=2*(u*a-v*b)+(mandel?1:0),imag=2*(u*b+v*a);
    const bound=2*z*error+delta*delta;
    if(bound>1e-11*Math.hypot(next,imag)*radius)break;
    a=next;b=imag;error=bound;start++;
  }
  return function evaluate(dx,dy){
    if(nearAxis(dx,dy))return direct(dx,dy);
    let x=a*dx-b*dy,y=a*dy+b*dx,m=start,base=ref;
    const dcx=mandel?dx:0,dcy=mandel?dy:0;
    if(m===base.last){
      const u=base.re[m]+x,v=base.im[m]+y,r=u*u+v*v;
      if(r>=256)return smooth(m,r);
      x=u;y=v;m=0;base=zero;
    }
    for(let n=start+1;n<=end;n++){
      // Subtract the reference recurrence: dz' = (2Z + dz) dz + dc.
      const p=2*base.re[m]+x,q=2*base.im[m]+y;
      const next=p*x-q*y+dcx;
      y=p*y+q*x+dcy;x=next;m++;
      const u=base.re[m]+x,v=base.im[m]+y,r=u*u+v*v;
      if(r>=256)return smooth(n,r);
      if(r<x*x+y*y||m===base.last){
        if(r<1e-20*(x*x+y*y))return direct(dx,dy);
        x=u;y=v;m=0;base=zero;
      }
    }
    return -1;
  };
}

// Shared iteration-limit rule (matches experiments/shade-reference.cjs).
function iterationLimit(probes,previous=0){
  const escaped=[];
  for(let i=0;i<probes.length;i++)if(probes[i]>=0)escaped.push(probes[i]);
  escaped.sort((a,b)=>a-b);
  const want=Math.max(200,4*(escaped[Math.floor(.99*escaped.length)]||0));
  const limit=Math.min(50000,Math.ceil(2**(Math.ceil(2*Math.log2(want))/2)));
  return previous>=limit&&previous<=2*limit?previous:limit;
}

// Initialize or disable the optional WebAssembly SIMD128 kernel backend.
// Accepts a WebAssembly.Instance, WebAssembly.Module, BufferSource, or null.
function astralWasm(source){
  if(!source){renderField._w=null;return false;}
  if(typeof WebAssembly!=='object')return false;
  try{
    let inst;
    if(source instanceof WebAssembly.Instance){
      inst=source;
    }else{
      const mod=source instanceof WebAssembly.Module?source:new WebAssembly.Module(source);
      inst=new WebAssembly.Instance(mod);
    }
    const ex=inst.exports,memory=ex.memory;
    // Reject cached pre-band-limited modules.
    if(!ex.render_deep_escape_bands||!ex.render_escape_full_bands||!ex.shade_counts_bl||!ex.set_deep_origin)return false;
    const base=(ex.get_heap_base()+15)&~15;
    const lutRPtr=base,lutGPtr=lutRPtr+4096,lutBPtr=lutGPtr+4096;
    const nTblPtr=lutBPtr+4096;
    const palPtr=nTblPtr+2048;
    const paramPtr=palPtr+128;
    const workPtr=paramPtr+1024;
    let lutId=null,nLutId=null,palId=null;
    function ensure(bytes){
      const cur=memory.buffer.byteLength;
      if(bytes>cur)memory.grow(Math.ceil((bytes-cur)/65536));
    }
    function syncLut(id,lutR,lutG,lutB){
      if(lutId===id)return;
      ensure(workPtr);
      new Float32Array(memory.buffer,lutRPtr,1024).set(lutR);
      new Float32Array(memory.buffer,lutGPtr,1024).set(lutG);
      new Float32Array(memory.buffer,lutBPtr,1024).set(lutB);
      lutId=id;
    }
    function syncNewtonTbl(id,lutR,lutG,lutB){
      syncLut(id,lutR,lutG,lutB);
      if(nLutId===id)return;
      ex.build_newton_table(lutRPtr,lutGPtr,lutBPtr,nTblPtr);
      nLutId=id;
    }
    function syncPal(id){
      if(palId===id)return;
      ensure(workPtr);
      const colors=fieldPalette(id),dst=new Float32Array(memory.buffer,palPtr,20);
      for(let i=0;i<5;i++){const c=colors[i];dst[i*4]=c[0];dst[i*4+1]=c[1];dst[i*4+2]=c[2];dst[i*4+3]=0;}
      palId=id;
    }
    const MASK32=0xffffffffn,TWO512=1n<<512n,MIN512=-(1n<<510n),MAX512=(1n<<510n)-1n;
    function writeFP512(u32,off,val){
      let v=val<0n?TWO512+val:val;
      for(let i=0;i<16;i++){u32[off+i]=Number(v&MASK32);v>>=32n;}
    }
    renderField._w={
      ex,memory,lutRPtr,lutGPtr,lutBPtr,nTblPtr,palPtr,paramPtr,
      ensure,syncLut,syncNewtonTbl,syncPal,writeFP512,MIN512,MAX512,
      workBase:()=>workPtr
    };
    return true;
  }catch{
    renderField._w=null;
    return false;
  }
}

// Render a single field. This function also runs in a self-contained worker so
// that opening the site directly from disk needs neither CORS nor a server.
function renderField({id,w,h,span,cx,cy,zoom,preview=false,densityScale=1,fx,fy,bands,rbuf,rcap,points,limit:givenLimit,prevLimit=0,probeOnly=false}) {
  if(!points&&!probeOnly&&(w<=0||h<=0))return new Uint8ClampedArray(0);
  const unit=span/(w<h?w:h);
  const invUnit=1/unit;
  const mem=renderField._c||(renderField._c={});
  let lutR,lutG,lutB;
  if(mem.lutId===id){
    lutR=mem.lutR;lutG=mem.lutG;lutB=mem.lutB;
  }else{
    const colors=fieldPalette(id);
    lutR=new Float32Array(1024);lutG=new Float32Array(1024);lutB=new Float32Array(1024);
    for(let i=0;i<1024;i++){
      const p=i*0.00390625,a=p|0,t=p-a,c0=colors[a],c1=colors[a+1];
      lutR[i]=c0[0]+(c1[0]-c0[0])*t;
      lutG[i]=c0[1]+(c1[1]-c0[1])*t;
      lutB[i]=c0[2]+(c1[2]-c0[2])*t;
    }
    mem.lutId=id;mem.lutR=lutR;mem.lutG=lutG;mem.lutB=lutB;
  }

  const wasm=arguments[0]?.evaluate?null:renderField._w;
  if(wasm){
    const {ex,memory,lutRPtr,lutGPtr,lutBPtr,nTblPtr,palPtr,paramPtr,ensure,syncLut,syncNewtonTbl,syncPal,writeFP512,MIN512,MAX512}=wasm;
    // Only deep escape jobs preserve the reserved reference storage.
    if(fx===undefined||id==='newton'||id==='tree'||id==='fern'||id==='sierpinski')wasm.orbit=null;
    // Each strip descriptor contains its first row and height [y0, rows].
    let totalRows=h;
    if(bands){
      totalRows=0;
      for(let i=1;i<bands.length;i+=2)totalRows+=bands[i];
    }
    const byteLen=w*totalRows*4;
    function renderBands(kernel,bandsKernel,outPtr,ringPtr,descPtr,...args){
      if(!bands){
        kernel(outPtr,ringPtr,w,h,...args,h/2);
        return new Uint8ClampedArray(memory.buffer.slice(outPtr,outPtr+byteLen));
      }
      ensure(descPtr+bands.length*4);
      new Uint32Array(memory.buffer,descPtr,bands.length).set(bands);
      bandsKernel(outPtr,ringPtr,w,h,...args,descPtr,bands.length>>1);
      // Reuse a transferred buffer without detaching the worker's WASM memory.
      const buffer=rbuf&&rbuf.byteLength>=byteLen?rbuf:new ArrayBuffer(rcap);
      const pixels=new Uint8ClampedArray(buffer,0,byteLen);
      pixels.set(new Uint8Array(memory.buffer,outPtr,byteLen));
      return pixels;
    }
    if(id==='newton'){
      syncNewtonTbl(id,lutR,lutG,lutB);
      const outPtr=wasm.workBase();
      if(fx!==undefined){
        const Q=1n<<448n,S=2**448,orbit=[];
        const limit=80+Math.ceil(Math.log2(zoom)*5);
        let x=fx,y=fy;
        for(let n=0;n<limit;n++){
          const u=Number(x)/S,v=Number(y)/S,r=u*u+v*v;
          orbit.push([u,v]);
          if(r<1e-24||r>1e24)break;
          const den=(x*x+y*y)**2n;
          const nx=(2n*x+(x*x-y*y)*Q**3n/den)/3n;
          const ny=(2n*y-2n*x*y*Q**3n/den)/3n;
          if(Math.hypot(Number(nx-x)/S,Number(ny-y)/S)<.0000316228)break;
          x=nx;y=ny;
        }
        const orbPtr=(outPtr+byteLen+15)&~15;
        ensure(orbPtr+orbit.length*48);
        const f64=new Float64Array(memory.buffer,orbPtr,orbit.length*6);
        for(let i=0;i<orbit.length;i++){
          const a=orbit[i][0],b=orbit[i][1],r=a*a+b*b,ir=r>0?1/r:0,o=i*6;
          f64[o]=a;f64[o+1]=b;f64[o+2]=r;f64[o+3]=ir;f64[o+4]=a*ir;f64[o+5]=b*ir;
        }
        const wave=preview?0:3*Math.sin(cx*7+Math.sin(cy*8+cx));
        ex.render_deep_newton(outPtr,w,h,unit,orbPtr,orbit.length,limit,nTblPtr,wave);
      }else if(preview&&w>=8&&h>=8){
        const bufPtr=(outPtr+byteLen+15)&~15;
        ensure(bufPtr+w*h*2);
        ex.render_newton_preview(outPtr,bufPtr,w,h,cx,cy,unit,nTblPtr);
      }else{
        ensure(outPtr+byteLen);
        ex.render_newton_full(outPtr,w,h,cx,cy,unit,nTblPtr);
      }
      return new Uint8ClampedArray(memory.buffer.slice(outPtr,outPtr+byteLen));
    }
    if(id!=='tree'&&id!=='sierpinski'&&id!=='fern'){
      const kind=id==='mandelbrot'?0:id==='dendrite'?1:id==='julia'?2:id==='burning-ship'?3:4;
      const radius=Math.hypot(w,h)*unit/2;
      syncPal(id);
      // The first colour's fourth lane is spare. Zero preserves full-size shading.
      new Float32Array(memory.buffer,palPtr,4)[3]=preview?densityScale:0;
      const baseWork=wasm.workBase();
      // Compact timed-out probes in place between rounds. Escaped points
      // and detected interiors never have to run the next, longer survey.
      function survey(evaluate){
        const xy=baseWork,out=xy+576*16;
        ensure(out+576*8);
        const pts=new Float64Array(memory.buffer,xy,576*2);
        const counts=new Float64Array(memory.buffer,out,576);
        const probes=new Float64Array(576);
        let n=0;
        for(let y=0;y<18;y++)for(let x=0;x<32;x++){
          pts[n++]=(fx===undefined?cx:0)+((x+.5)*w/32-w*.5)*unit;
          pts[n++]=(fy===undefined?cy:0)+((y+.5)*h/18-h*.5)*unit;
        }
        let pending=576,done=0;
        for(const cap of [2048,12500,50000]){
          evaluate(xy,pending,cap,out);
          let next=0;
          for(let i=0;i<pending;i++){
            if(counts[i]===-2){
              pts[next*2]=pts[i*2];pts[next*2+1]=pts[i*2+1];next++;
            }else if(counts[i]>=0)probes[done++]=counts[i];
          }
          pending=next;
          if(!pending)break;
          if(cap===12500&&iterationLimit(probes.subarray(0,done))===50000)return 50000;
        }
        return iterationLimit(probes.subarray(0,done),prevLimit);
      }
      if(fx!==undefined){
        const scale=2**448,mandel=kind===0||kind>=3;
        const wave=preview?0:3*Math.sin(cx*7+Math.sin(cy*8+cx));
        if(mandel&&Math.hypot(Number(fx)/scale,Number(fy)/scale)+radius<=.25){
          wasm.orbit=null;
          renderField._lastLimit=200;
          if(probeOnly)return 200;
          if(points){const res=new Float64Array(points.length);res.fill(-1);return res;}
          if(!bands){
            ensure(baseWork+byteLen);
            ex.fill_deep_interior(baseWork,w,h,wave);
            return new Uint8ClampedArray(memory.buffer.slice(baseWork,baseWork+byteLen));
          }
        }
        if(fx>=MIN512&&fx<=MAX512&&fy>=MIN512&&fy<=MAX512){
          // Keep the orbit at a stable address across strips and resolution
          // changes. Only the camera centre and map affect the recurrence.
          const orbBytes=50004*16,orb1Ptr=baseWork+576*24;
          const zeroPtr=mandel?orb1Ptr:orb1Ptr+orbBytes;
          const scratch=zeroPtr+orbBytes,afterOrb=scratch+orbBytes;
          ensure(afterOrb);
          let orbit=wasm.orbit;
          if(!orbit||orbit.id!==id||orbit.fx!==fx||orbit.fy!==fy){
            const state=new Uint32Array(memory.buffer,paramPtr,200);
            const cr=mandel?fx:BigInt((kind===1?-.8:-.4)*scale);
            const ci=mandel?fy:BigInt((kind===1?.156:.6)*scale);
            state.fill(0);
            if(!mandel){
              writeFP512(state,0,fx);writeFP512(state,16,fy);
              writeFP512(state,132,cr);writeFP512(state,148,ci);
            }
            writeFP512(state,32,cr);writeFP512(state,48,ci);
            ex.set_deep_origin(kind,paramPtr,scratch);
            orbit=wasm.orbit={id,fx,fy,done:0};
          }
          function ensureOrbit(end){
            if(end<=orbit.done)return;
            orbit.last=ex.compute_deep_orbit_resumable(kind,paramPtr,orbit.done,end,orb1Ptr);
            orbit.zero=mandel?orbit.last:ex.compute_deep_orbit_resumable(kind,paramPtr+400,orbit.done,end,zeroPtr);
            orbit.done=end;
          }
          const limit=givenLimit||survey((xy,n,cap,out)=>{
            const end=cap+1;
            ensureOrbit(end);
            ex.eval_deep_escape_points(xy,n,radius,kind,end,orb1Ptr,Math.min(end,orbit.last),zeroPtr,Math.min(end,orbit.zero),out);
          });
          renderField._lastLimit=limit;
          if(probeOnly)return limit;
          const end=limit+1;
          ensureOrbit(end);
          const refLast=Math.min(end,orbit.last),zLast=Math.min(end,orbit.zero);
          if(points){
            const nPts=points.length;
            const ptsPtr=afterOrb,cntPtr=(ptsPtr+nPts*16+15)&~15;
            ensure(cntPtr+nPts*8);
            const f64=new Float64Array(memory.buffer,ptsPtr,nPts*2);
            for(let i=0;i<nPts;i++){f64[i*2]=points[i][0]*span;f64[i*2+1]=points[i][1]*span;}
            ex.eval_deep_escape_points(ptsPtr,nPts,radius,kind,end,orb1Ptr,refLast,zeroPtr,zLast,cntPtr);
            const res=new Float64Array(memory.buffer.slice(cntPtr,cntPtr+nPts*8));
            for(let i=0;i<nPts;i++)if(res[i]<0||res[i]>limit)res[i]=-1;
            return res;
          }
          const ringPtr=afterOrb;
          const pxOutPtr=(ringPtr+w*24+15)&~15;
          const descPtr=(pxOutPtr+byteLen+15)&~15;
          ensure(descPtr+64);
          return renderBands(ex.render_deep_escape,ex.render_deep_escape_bands,pxOutPtr,ringPtr,descPtr,unit,radius,kind,limit,end,orb1Ptr,refLast,zeroPtr,zLast,palPtr,wave);
        }
      }else{
        const limit=givenLimit||survey((xy,n,cap,out)=>{
          ex.eval_shallow_escape_points(xy,n,cx,cy,radius,cap+2,kind,out);
        });
        renderField._lastLimit=limit;
        if(probeOnly)return limit;
        const maxIter=limit+2;
        if(points){
          const nPts=points.length;
          const ptsPtr=baseWork,cntPtr=(ptsPtr+nPts*16+15)&~15;
          ensure(cntPtr+nPts*8);
          const f64=new Float64Array(memory.buffer,ptsPtr,nPts*2);
          for(let i=0;i<nPts;i++){f64[i*2]=cx+points[i][0]*span;f64[i*2+1]=cy+points[i][1]*span;}
          ex.eval_shallow_escape_points(ptsPtr,nPts,cx,cy,radius,maxIter,kind,cntPtr);
          const res=new Float64Array(memory.buffer.slice(cntPtr,cntPtr+nPts*8));
          for(let i=0;i<nPts;i++)if(res[i]<0||res[i]>limit)res[i]=-1;
          return res;
        }
        if(preview&&w>=8&&h>=8){
          const cntPtr=(baseWork+byteLen+15)&~15;
          ensure(cntPtr+w*h*8);
          ex.render_escape_preview(baseWork,cntPtr,w,h,cx,cy,unit,limit,maxIter,kind,palPtr);
          return new Uint8ClampedArray(memory.buffer.slice(baseWork,baseWork+byteLen));
        }
        const ringPtr=baseWork;
        const outPtr=(ringPtr+w*24+15)&~15;
        const descPtr=(outPtr+byteLen+15)&~15;
        ensure(descPtr+64);
        return renderBands(ex.render_escape_full,ex.render_escape_full_bands,outPtr,ringPtr,descPtr,cx,cy,unit,limit,maxIter,kind,palPtr,preview?1:0);
      }
    }
  }

  if(bands)throw new Error("WASM bands unavailable");
  const pixels=points||probeOnly||(wasm&&(id==='fern'||id==='sierpinski'))?null:new Uint8ClampedArray(w*h*4);

  // Separate pure helpers keep each hot loop small and monomorphic for JITs.
  function fillBg(pxs,w,h,cx,cy,unit,preview){
    let s=14739^0x9e3779b9;
    const hw=w*0.5,hh=h*0.5;
    if(preview){
      for(let i=0,n=w*h;i<n;i++){
        s^=s<<13;s^=s>>>17;s^=s<<5;
        const base=7+((s&1023)*0.009765625-5),k=i<<2;
        pxs[k]=base;pxs[k+1]=base+3;pxs[k+2]=base+10;pxs[k+3]=255;
      }
      return;
    }
    const sinStep=unit<0.015?4:1,invStep=1/sinStep;
    for(let y=0;y<h;y++){
      const py=cy+(y-hh)*unit,py8=py*8;
      let k=y*w*4;
      if(sinStep===1){
        for(let x=0;x<w;x++,k+=4){
          const px=cx+(x-hw)*unit;
          s^=s<<13;s^=s>>>17;s^=s<<5;
          const base=7+((s&1023)*0.009765625-5)+3*Math.sin(px*7+Math.sin(py8+px));
          pxs[k]=base;pxs[k+1]=base+3;pxs[k+2]=base+10;pxs[k+3]=255;
        }
      }else{
        let px0=cx-hw*unit,w0=3*Math.sin(px0*7+Math.sin(py8+px0));
        for(let x=0;x<w;){
          const nx=x+sinStep<w?x+sinStep:w;
          const px1=cx+(nx-hw)*unit,w1=3*Math.sin(px1*7+Math.sin(py8+px1));
          const dw=(w1-w0)*(nx-x===sinStep?invStep:1/(nx-x));
          let wave=w0;
          for(;x<nx;x++,k+=4,wave+=dw){
            s^=s<<13;s^=s>>>17;s^=s<<5;
            const base=7+((s&1023)*0.009765625-5)+wave;
            pxs[k]=base;pxs[k+1]=base+3;pxs[k+2]=base+10;pxs[k+3]=255;
          }
          w0=w1;
        }
      }
    }
  }

  function applyHits(pxs,hits,lutR,lutG,lutB){
    for(let i=0,n=hits.length;i<n;i++){
      const hi=hits[i];
      if(!hi)continue;
      const glow=Math.min(1,Math.log1p(hi)*0.34);
      const ci=(450+570*glow)|0,k=i<<2;
      pxs[k]+=lutR[ci]*glow;
      pxs[k+1]+=lutG[ci]*glow;
      pxs[k+2]+=lutB[ci]*glow;
    }
  }

  // Descend only into visible copies. Keep translations camera-relative in
  // fixed point until a whole subtree is small enough to sample in pixels.
  function deepGeometry(hits){
    const Q=1n<<448n,S=2**448,pixel=S*unit;
    const fixed=n=>BigInt(n*S),abs=n=>n<0n?-n:n;
    const W=fixed(w*unit/2),H=fixed(h*unit/2);
    const px=n=>Number(n)/pixel;
    function dot(x,y,str){
      if(x>=0&&x<w&&y>=0&&y<h)hits[(y|0)*w+(x|0)]+=str;
    }
    // Clip long branches before conversion, even when their endpoints
    // are millions of viewport widths away.
    function segment(x,y,dx,dy){
      if(abs(x)>W+abs(dx)||abs(y)>H+abs(dy))return;
      let lo=0n,hi=Q;
      for(const [p,d,r] of [[x,dx,W],[y,dy,H]]){
        if(!d)continue;
        let a=(-r-p)*Q/d,b=(r-p)*Q/d;
        if(a>b)[a,b]=[b,a];
        if(a>lo)lo=a;if(b<hi)hi=b;
      }
      if(lo>=hi)return;
      const u=px(x+dx*lo/Q)+w/2,v=px(y+dy*lo/Q)+h/2;
      const du=px(dx*(hi-lo)/Q),dv=px(dy*(hi-lo)/Q);
      const steps=Math.ceil(Math.hypot(du,dv)*2);
      for(let i=0;i<steps;i++)dot(u+du*i/steps,v+dv*i/steps,1.4);
    }
    if(id==='tree'){
      const stack=[[-fx,fixed(1.2)-fy,fixed(.86),0,0]];
      const cutoff=fixed(span*.0025);
      let visited=0;
      while(stack.length&&visited++<60000){
        const [x,y,len,angle,depth]=stack.pop();
        if(abs(x)>W+len*4n||abs(y)>H+len*4n)continue;
        const theta=angle*Math.PI/180;
        const dx=len*fixed(Math.sin(theta))/Q,dy=-len*fixed(Math.cos(theta))/Q;
        segment(x,y,dx,dy);
        if(len<cutoff)continue;
        // Keep the original first 12 forks, continuing at the last angle.
        const spread=Math.max(30,52-2*depth);
        for(const sign of [-1,1])stack.push([x+dx,y+dy,len*685n/1000n,angle+sign*spread,depth+1]);
      }
      return;
    }
    const fern=id==='fern';
    // Each map stores the two affine rows (hundredths) and its probability.
    const maps=fern?[[0,0,0,0,16,0,.01],[85,4,0,-4,85,160,.85],
      [20,-26,0,23,22,160,.07],[-15,28,0,26,24,44,.07]]:
      [[50,0,-68,0,50,56,1/3],[50,0,68,0,50,56,1/3],[50,0,0,0,50,-62,1/3]];
    const transforms=maps.map(row=>row.slice(0,6).map(BigInt));
    const stack=[fern?[fixed(.245),0n,fixed(-.0392)-fx,0n,fixed(-.245),fixed(1.225)-fy,0]:
      [Q,0n,-fx,0n,Q,-fy,0]];
    const leaves=[];
    let peak=-Infinity,visited=0;
    const cutoff=fixed(span*(fern ? .22:.65));
    while(stack.length&&visited++<30000){
      const [a,b,e,c,d,f,logP]=stack.pop();
      const rx=fern?3n*abs(a)+5n*abs(b):2n*(abs(a)+abs(b));
      const ry=fern?3n*abs(c)+5n*abs(d):2n*(abs(c)+abs(d));
      if(abs(e+(fern?5n*b:0n))>W+rx||abs(f+(fern?5n*d:0n))>H+ry)continue;
      if(rx<cutoff&&ry<cutoff){
        leaves.push([px(a),px(b),px(e)+w/2,px(c),px(d),px(f)+h/2,logP]);
        peak=Math.max(peak,logP);continue;
      }
      for(let j=0;j<maps.length;j++){
        const [u,v,x,r,s,y]=transforms[j];
        if(fern&&j===0){segment(e,f,b*16n/10n,d*16n/10n);continue}
        stack.push([(a*u+b*r)/100n,(a*v+b*s)/100n,e+(a*x+b*y)/100n,
          (c*u+d*r)/100n,(c*v+d*s)/100n,f+(c*x+d*y)/100n,logP+Math.log(maps[j][6])]);
      }
    }
    let total=0;
    for(const leaf of leaves)total+=Math.exp(leaf[6]-peak);
    let seed=29173,x=0,y=0;
    const samples=Math.min(preview?160000:2400000,w*h*3);
    if(wasm){
      const {ex,memory,ensure}=wasm;
      const hitsPtr=hits.byteOffset,leavesPtr=(hitsPtr+hits.byteLength+15)&~15;
      const nL=leaves.length;
      if(nL>0&&total>0){
        ensure(leavesPtr+nL*56);
        const lf=new Float64Array(memory.buffer,leavesPtr,nL*7);
        for(let i=0;i<nL;i++){
          const L=leaves[i],o=i*7;
          lf[o]=L[0];lf[o+1]=L[1];lf[o+2]=L[2];lf[o+3]=L[3];lf[o+4]=L[4];lf[o+5]=L[5];
          lf[o+6]=Math.round(samples*Math.exp(L[6]-peak)/total);
        }
        ex.sample_deep_ifs(hitsPtr,w,h,fern?1:0,leavesPtr,nL);
      }
      return;
    }
    for(const [a,b,e,c,d,f,p] of leaves){
      const count=Math.round(samples*Math.exp(p-peak)/total);
      for(let i=0;i<count;i++){
        seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
        const t=(seed>>>0)/4294967296;
        const m=maps[fern?(t<.01?0:t<.86?1:t<.93?2:3):Math.floor(t*3)];
        const nx=(m[0]*x+m[1]*y+m[2])/100;
        y=(m[3]*x+m[4]*y+m[5])/100;x=nx;
        dot(a*x+b*y+e,c*x+d*y+f,fern ? .7:.3);
      }
    }
  }

  function renderTree(hits,w,h,cx,cy,unit,invUnit,preview){
    let s=29173^0x9e3779b9;
    const hw=w*0.5,hh=h*0.5,ox=hw-cx*invUnit,oy=hh-cy*invUnit;
    const minX=cx-hw*unit,maxX=cx+hw*unit,minY=cy-hh*unit,maxY=cy+hh*unit;
    const reach=new Float64Array(13);
    for(let d=0;d<=12;d++)reach[d]=(1-Math.pow(0.685,d+1))/0.315+0.025;
    const deg=Math.PI/180,density=preview?1.5:3;
    const stX=new Float64Array(64),stY=new Float64Array(64),stA=new Float64Array(64),stL=new Float64Array(64);
    const stD=new Int32Array(64);
    stX[0]=0;stY[0]=1.2;stA[0]=0;stL[0]=0.86;stD[0]=12;
    let top=1;
    while(top>0){
      top--;
      const x=stX[top],y=stY[top],angle=stA[top],len=stL[top],depth=stD[top];
      const r=len*reach[depth];
      if(x+r<minX||x-r>maxX||y+r<minY||y-r>maxY)continue;
      const dx=Math.sin(angle)*len,dy=-Math.cos(angle)*len;
      const x2=x+dx,y2=y+dy,pad=len*0.02+unit;
      const bx0=x<x2?x:x2,bx1=x<x2?x2:x,by0=y<y2?y:y2,by1=y<y2?y2:y;
      if(bx1+pad>=minX&&bx0-pad<=maxX&&by1+pad>=minY&&by0-pad<=maxY){
        const fullCount=Math.ceil(len*invUnit*3);
        const count=preview?Math.max(1,Math.ceil(len*invUnit*density)):fullCount;
        const str=preview?0.9*(fullCount/count):0.9;
        let t0=0,t1=1;
        if(dx!==0){
          let a=(minX-pad-x)/dx,b=(maxX+pad-x)/dx;
          if(a>b){const t=a;a=b;b=t;}
          if(a>t0)t0=a;if(b<t1)t1=b;
        }
        if(dy!==0){
          let a=(minY-pad-y)/dy,b=(maxY+pad-y)/dy;
          if(a>b){const t=a;a=b;b=t;}
          if(a>t0)t0=a;if(b<t1)t1=b;
        }
        if(t0<=t1){
          const i0=Math.max(0,Math.floor(t0*count));
          const i1=Math.min(count-1,Math.ceil(t1*count));
          const invC=1/count,dpx=dx*invUnit*invC,dpy=dy*invUnit*invC;
          let px=x*invUnit+ox+dpx*i0,py=y*invUnit+oy+dpy*i0;
          const jit=len*0.035*invUnit;
          for(let i=i0;i<=i1;i++,px+=dpx,py+=dpy){
            s^=s<<13;s^=s>>>17;s^=s<<5;
            const off=((s&1023)*0.0009765625-0.5)*jit;
            const fx=px+off,fy=py+off;
            if(fx>=0&&fx<w&&fy>=0&&fy<h)hits[(fy|0)*w+(fx|0)]+=str;
          }
        }
      }
      if(depth>0){
        const sp=(28+depth*2)*deg,nlen=len*0.685,nd=depth-1;
        stX[top]=x2;stY[top]=y2;stA[top]=angle-sp;stL[top]=nlen;stD[top]=nd;top++;
        stX[top]=x2;stY[top]=y2;stA[top]=angle+sp;stL[top]=nlen;stD[top]=nd;top++;
      }
    }
  }

  function renderSierpinski(hits,w,h,cx,cy,unit,invUnit,zoom,preview){
    let s=29173^0x9e3779b9;
    const hw=w*0.5,hh=h*0.5;
    const minX=cx-hw*unit,maxX=cx+hw*unit,minY=cy-hh*unit,maxY=cy+hh*unit;
    const vx=[-0.68,0.68,0],vy=[0.56,0.56,-0.62];
    const leaves=[];
    const maxDepth=zoom>1.15?6:0;
    const stack=[0,0,1,1,0];
    while(stack.length){
      const depth=stack.pop(),prob=stack.pop(),sc=stack.pop(),ty=stack.pop(),tx=stack.pop();
      const x0=tx-1.36*sc,x1=tx+1.36*sc,y0=ty-1.24*sc,y1=ty+1.12*sc;
      if(x1<minX||x0>maxX||y1<minY||y0>maxY)continue;
      if(depth>=maxDepth||(x0>=minX&&x1<=maxX&&y0>=minY&&y1<=maxY)){
        leaves.push(tx,ty,sc,prob);
        continue;
      }
      const nsc=sc*0.5,np=prob/3,nd=depth+1;
      for(let j=0;j<3;j++)stack.push(tx+vx[j]*sc,ty+vy[j]*sc,nsc,np,nd);
    }
    let visProb=0;
    for(let i=3;i<leaves.length;i+=4)visProb+=leaves[i];
    if(visProb<=0)return;
    const baseTotal=Math.min(8000000,w*h*5*zoom);
    const exactTotal=baseTotal*visProb;
    const budget=preview?Math.min(exactTotal,Math.max(40000,Math.min(200000,w*h*2.0))):exactTotal;
    const boost=budget<exactTotal?exactTotal/budget:1;
    const str=0.3*(boost>1?Math.pow(boost,0.75):1);
    if(wasm){
      const {ex,memory,ensure}=wasm;
      const hitsPtr=hits.byteOffset,leavesPtr=(hitsPtr+hits.byteLength+15)&~15;
      const invVis=budget/visProb,nL=leaves.length>>2;
      ensure(leavesPtr+nL*32);
      const lf=new Float64Array(memory.buffer,leavesPtr,nL*4);
      let cnt=0;
      for(let i=0;i<leaves.length;i+=4){
        const steps=Math.round(leaves[i+3]*invVis);
        if(steps<=0)continue;
        const o=cnt*4;
        lf[o]=leaves[i+2]*invUnit;lf[o+1]=(leaves[i]-cx)*invUnit+hw;lf[o+2]=(leaves[i+1]-cy)*invUnit+hh;lf[o+3]=steps;
        cnt++;
      }
      if(cnt>0)ex.sample_sierpinski_shallow(hitsPtr,w,h,str,leavesPtr,cnt);
      return;
    }
    let x=0,y=0;
    for(let i=0;i<24;i++){
      s^=s<<13;s^=s>>>17;s^=s<<5;
      const u=s>>>0;
      x=x*0.5+(u<1431655765?-0.68:u<2863311531?0.68:0);
      y=y*0.5+(u<2863311531?0.56:-0.62);
    }
    const invVis=budget/visProb;
    for(let i=0;i<leaves.length;i+=4){
      const tx=leaves[i],ty=leaves[i+1],sc=leaves[i+2],prob=leaves[i+3];
      const steps=Math.round(prob*invVis);
      if(steps<=0)continue;
      const sx=sc*invUnit,lx=(tx-cx)*invUnit+hw,ly=(ty-cy)*invUnit+hh;
      for(let step=0;step<steps;step++){
        s^=s<<13;s^=s>>>17;s^=s<<5;
        const u=s>>>0;
        if(u<1431655765){x=x*0.5-0.68;y=y*0.5+0.56;}
        else if(u<2863311531){x=x*0.5+0.68;y=y*0.5+0.56;}
        else{x=x*0.5;y=y*0.5-0.62;}
        const fx=x*sx+lx,fy=y*sx+ly;
        if(fx>=0&&fx<w&&fy>=0&&fy<h)hits[(fy|0)*w+(fx|0)]+=str;
      }
    }
  }

  function renderFern(hits,w,h,cx,cy,invUnit,zoom,preview){
    let s=29173^0x9e3779b9;
    const hw=w*0.5,hh=h*0.5;
    const fa=[0,0.85,0.2,-0.15],fb=[0,0.04,-0.26,0.28],fe=[0,0,0,0];
    const fc=[0,-0.04,0.23,0.26],fd=[0.16,0.85,0.22,0.24],ff=[0,1.6,1.6,0.44];
    const fp=[0.01,0.85,0.07,0.07];
    const s0=0.245*invUnit;
    const root={a:s0,b:0,e:(-0.0392-cx)*invUnit+hw,c:0,d:-s0,f:(1.225-cy)*invUnit+hh,p:1};
    const done=[],partial=[];
    {
      const n=root;
      const x0=(n.a<0?n.a*2.7:n.a*-2.2)+(n.b<0?n.b*10:0)+n.e;
      const x1=(n.a<0?n.a*-2.2:n.a*2.7)+(n.b<0?0:n.b*10)+n.e;
      const y0=(n.c<0?n.c*2.7:n.c*-2.2)+(n.d<0?n.d*10:0)+n.f;
      const y1=(n.c<0?n.c*-2.2:n.c*2.7)+(n.d<0?0:n.d*10)+n.f;
      if(!(x1<0||x0>=w||y1<0||y0>=h)){
        if((x0>=0&&x1<w&&y0>=0&&y1<h)||zoom<=1.15)done.push(root);
        else partial.push(root);
      }
    }
    let splits=0;
    while(partial.length&&splits<120){
      let best=0;
      for(let i=1;i<partial.length;i++)if(partial[i].p>partial[best].p)best=i;
      const n=partial[best];
      if(n.p<0.0008)break;
      partial[best]=partial[partial.length-1];partial.pop();
      splits++;
      for(let j=0;j<4;j++){
        const ca=n.a*fa[j]+n.b*fc[j],cb=n.a*fb[j]+n.b*fd[j],ce=n.a*fe[j]+n.b*ff[j]+n.e;
        const cc=n.c*fa[j]+n.d*fc[j],cd=n.c*fb[j]+n.d*fd[j],cf=n.c*fe[j]+n.d*ff[j]+n.f;
        const x0=(ca<0?ca*2.7:ca*-2.2)+(cb<0?cb*10:0)+ce;
        const x1=(ca<0?ca*-2.2:ca*2.7)+(cb<0?0:cb*10)+ce;
        const y0=(cc<0?cc*2.7:cc*-2.2)+(cd<0?cd*10:0)+cf;
        const y1=(cc<0?cc*-2.2:cc*2.7)+(cd<0?0:cd*10)+cf;
        if(x1<0||x0>=w||y1<0||y0>=h)continue;
        const child={a:ca,b:cb,e:ce,c:cc,d:cd,f:cf,p:n.p*fp[j]};
        if(x0>=0&&x1<w&&y0>=0&&y1<h)done.push(child);
        else partial.push(child);
      }
    }
    for(let i=0;i<partial.length;i++)done.push(partial[i]);
    let visProb=0;
    for(let i=0;i<done.length;i++)visProb+=done[i].p;
    if(visProb<=0)return;
    const baseTotal=Math.min(8000000,w*h*5*zoom);
    const exactTotal=baseTotal*visProb;
    const budget=preview?Math.min(exactTotal,Math.max(50000,Math.min(240000,w*h*2.4))):exactTotal;
    const boost=budget<exactTotal?exactTotal/budget:1;
    const str=0.7*(boost>1?Math.pow(boost,0.65):1);
    if(wasm){
      const {ex,memory,ensure}=wasm;
      const hitsPtr=hits.byteOffset,leavesPtr=(hitsPtr+hits.byteLength+15)&~15;
      const invVis=budget/visProb,nL=done.length;
      ensure(leavesPtr+nL*56);
      const lf=new Float64Array(memory.buffer,leavesPtr,nL*7);
      let cnt=0;
      for(let i=0;i<nL;i++){
        const L=done[i],steps=Math.round(L.p*invVis);
        if(steps<=0)continue;
        const o=cnt*7;
        lf[o]=L.a;lf[o+1]=L.b;lf[o+2]=L.e;lf[o+3]=L.c;lf[o+4]=L.d;lf[o+5]=L.f;lf[o+6]=steps;
        cnt++;
      }
      if(cnt>0)ex.sample_fern_shallow(hitsPtr,w,h,str,leavesPtr,cnt);
      return;
    }
    let x=0,y=0;
    for(let i=0;i<24;i++){
      s^=s<<13;s^=s>>>17;s^=s<<5;
      const u=s>>>0,old=x;
      if(u<3693671875){
        if(u>=42949673){x=0.85*x+0.04*y;y=-0.04*old+0.85*y+1.6;}
        else{x=0;y*=0.16;}
      }else if(u<3994319585){x=0.2*x-0.26*y;y=0.23*old+0.22*y+1.6;}
      else{x=-0.15*x+0.28*y;y=0.26*old+0.24*y+0.44;}
    }
    const invVis=budget/visProb;
    for(let i=0;i<done.length;i++){
      const leaf=done[i];
      const steps=Math.round(leaf.p*invVis);
      if(steps<=0)continue;
      const a=leaf.a,b=leaf.b,e=leaf.e,c=leaf.c,d=leaf.d,f=leaf.f;
      for(let step=0;step<steps;step++){
        s^=s<<13;s^=s>>>17;s^=s<<5;
        const u=s>>>0,old=x;
        if(u<3693671875){
          if(u>=42949673){x=0.85*x+0.04*y;y=-0.04*old+0.85*y+1.6;}
          else{x=0;y*=0.16;}
        }else if(u<3994319585){x=0.2*x-0.26*y;y=0.23*old+0.22*y+1.6;}
        else{x=-0.15*x+0.28*y;y=0.26*old+0.24*y+0.44;}
        const fx=a*x+b*y+e,fy=c*x+d*y+f;
        if(fx>=0&&fx<w&&fy>=0&&fy<h)hits[(fy|0)*w+(fx|0)]+=str;
      }
    }
  }

  if(id==='tree'||id==='sierpinski'||id==='fern'){
    if(wasm&&(id==='sierpinski'||id==='fern')){
      const {ex,memory,lutRPtr,lutGPtr,lutBPtr,ensure,syncLut}=wasm;
      syncLut(id,lutR,lutG,lutB);
      const byteLen=w*h*4;
      const outPtr=wasm.workBase();
      const hitsPtr=(outPtr+byteLen+15)&~15;
      const leavesPtr=(hitsPtr+byteLen+15)&~15;
      ensure(leavesPtr);
      ex.fill_bg(outPtr,w,h,cx,cy,unit,preview?1:0);
      const hitsView=new Float32Array(memory.buffer,hitsPtr,w*h);
      hitsView.fill(0);
      if(fx!==undefined)deepGeometry(hitsView);
      else if(id==='sierpinski')renderSierpinski(hitsView,w,h,cx,cy,unit,invUnit,zoom,preview);
      else renderFern(hitsView,w,h,cx,cy,invUnit,zoom,preview);
      ex.apply_hits(outPtr,hitsPtr,w*h,lutRPtr,lutGPtr,lutBPtr);
      return new Uint8ClampedArray(memory.buffer.slice(outPtr,outPtr+byteLen));
    }
    fillBg(pixels,w,h,cx,cy,unit,preview);
    const hits=new Float32Array(w*h);
    if(fx!==undefined)deepGeometry(hits);
    else if(id==='tree')renderTree(hits,w,h,cx,cy,unit,invUnit,preview);
    else if(id==='sierpinski')renderSierpinski(hits,w,h,cx,cy,unit,invUnit,zoom,preview);
    else renderFern(hits,w,h,cx,cy,invUnit,zoom,preview);
    applyHits(pixels,hits,lutR,lutG,lutB);
    return pixels;
  }

  // Newton iteration for z³ = 1, expressed using 1/z².
  // Use the same reciprocal and large-magnitude scaling at every zoom.
  // Palette slot 120 has zero tint: a pole or timeout has no known basin.
  function evalNewtonPt(u,v,n=0,limit=256){
    for(;n<limit;n++){
      const mag=Math.max(Math.abs(u),Math.abs(v));
      if(!(mag>0&&mag<1e300))return 120;
      if(mag>1e10){
        const skip=Math.ceil(Math.log(mag*1e-9)/Math.log(1.5)),scale=(2/3)**skip;
        u*=scale;v*=scale;n+=skip-1;continue;
      }
      const ir=1/(u*u+v*v),a=u*ir,b=v*ir;
      const du=(a*a-b*b-u)*(1/3),dv=(-2*a*b-v)*(1/3);
      u+=du;v+=dv;
      if(du*du+dv*dv<1e-9){
        const re=u*(u*u-3*v*v)-1,im=v*(3*u*u-v*v);
        if(!(re*re+im*im<1e-14))return 120;
        return (u>0?0:v>0?40:80)+n%40;
      }
    }
    return 120;
  }

  // N(z) = (2z + 1/z²)/3. Follow a fixed-point reference until
  // the pixel separates enough to finish with ordinary complex numbers.
  function deepNewton(){
    const Q=1n<<448n,S=2**448,orbit=[];
    const limit=80+Math.ceil(Math.log2(zoom)*5);
    let x=fx,y=fy;
    for(let n=0;n<limit;n++){
      const u=Number(x)/S,v=Number(y)/S,r=u*u+v*v;
      orbit.push([u,v]);
      if(r<1e-24||r>1e24)break;
      const den=(x*x+y*y)**2n;
      const nx=(2n*x+(x*x-y*y)*Q**3n/den)/3n;
      const ny=(2n*y-2n*x*y*Q**3n/den)/3n;
      if(Math.hypot(Number(nx-x)/S,Number(ny-y)/S)<.0000316228)break;
      x=nx;y=ny;
    }
    function basin(dx,dy){
      let n=0;
      for(;n<orbit.length-1;n++){
        const [a,b]=orbit[n],r=a*a+b*b;
        if(dx*dx+dy*dy>1e-10*r)break;
        // Difference of reciprocal squares, factored to avoid cancellation.
        const u=a+dx,v=b+dy,t=u*u+v*v;
        const p=(a*u-b*v)/(r*t),q=-(a*v+b*u)/(r*t);
        const f=(a/r+u/t),g=-(b/r+v/t);
        const re=(2-p*f+q*g)/3,im=-(p*g+q*f)/3;
        const next=re*dx-im*dy;
        dy=re*dy+im*dx;dx=next;
      }
      return evalNewtonPt(orbit[n][0]+dx,orbit[n][1]+dy,n,limit);
    }
    return basin;
  }

  function renderNewton(pxs,w,h,cx,cy,unit,lutR,lutG,lutB,preview){
    const hw=w*0.5,hh=h*0.5;
    const nR=new Float32Array(121),nG=new Float32Array(121),nB=new Float32Array(121);
    for(let n=0;n<40;n++){
      let val=0.5+0.5*Math.cos(n*1.33);
      if(val<0)val=0;else if(val>1)val=1;
      const ci=(val*1023+0.5)|0,lv=Math.min(1,(n+1)*0.084);
      const r=lutR[ci]*lv,g=lutG[ci]*lv,b=lutB[ci]*lv;
      nR[n]=r;nG[n]=g;nB[n]=b;
      nR[40+n]=r;nG[40+n]=g*0.47;nB[40+n]=b;
      nR[80+n]=r;nG[80+n]=g;nB[80+n]=b*1.75;
    }
    let s=14739^0x9e3779b9;
    if(fx!==undefined){
      const basin=deepNewton();
      const wave=preview?0:3*Math.sin(cx*7+Math.sin(cy*8+cx));
      for(let y=0,k=0;y<h;y++)for(let x=0;x<w;x++,k+=4){
        const c=basin((x-hw)*unit,(y-hh)*unit);
        s^=s<<13;s^=s>>>17;s^=s<<5;
        const base=7+((s&1023)*0.009765625-5)+wave;
        pxs[k]=base+nR[c];pxs[k+1]=base+3+nG[c];pxs[k+2]=base+10+nB[c];pxs[k+3]=255;
      }
      return;
    }
    if(preview&&w>=8&&h>=8){
      const buf=new Int16Array(w*h);
      buf.fill(-1);
      for(let y0=0;y0<h;y0+=4){
        const y1=y0+4<h?y0+4:h-1,yEnd=y0+4<h?y0+4:h;
        for(let x0=0;x0<w;x0+=4){
          const x1=x0+4<w?x0+4:w-1,xEnd=x0+4<w?x0+4:w;
          const i00=y0*w+x0,i10=y0*w+x1,i01=y1*w+x0,i11=y1*w+x1;
          let c00=buf[i00];if(c00<0){c00=evalNewtonPt(cx+(x0-hw)*unit,cy+(y0-hh)*unit);buf[i00]=c00;}
          let c10=buf[i10];if(c10<0){c10=evalNewtonPt(cx+(x1-hw)*unit,cy+(y0-hh)*unit);buf[i10]=c10;}
          let c01=buf[i01];if(c01<0){c01=evalNewtonPt(cx+(x0-hw)*unit,cy+(y1-hh)*unit);buf[i01]=c01;}
          let c11=buf[i11];if(c11<0){c11=evalNewtonPt(cx+(x1-hw)*unit,cy+(y1-hh)*unit);buf[i11]=c11;}
          if(c00===c10&&c00===c01&&c00===c11){
            const xm=(x0+x1)>>1,ym=(y0+y1)>>1,im=ym*w+xm;
            let cm=buf[im];if(cm<0){cm=evalNewtonPt(cx+(xm-hw)*unit,cy+(ym-hh)*unit);buf[im]=cm;}
            if(cm===c00){
              for(let y=y0;y<yEnd;y++){const row=y*w;for(let x=x0;x<xEnd;x++)buf[row+x]=c00;}
              continue;
            }
          }
          for(let sy=y0;sy<yEnd;sy+=2){
            const sy1=sy+2<h?sy+2:h-1,syEnd=sy+2<yEnd?sy+2:yEnd;
            for(let sx=x0;sx<xEnd;sx+=2){
              const sx1=sx+2<w?sx+2:w-1,sxEnd=sx+2<xEnd?sx+2:xEnd;
              const j0=sy*w+sx,j1=sy*w+sx1,j2=sy1*w+sx,j3=sy1*w+sx1;
              let a0=buf[j0];if(a0<0){a0=evalNewtonPt(cx+(sx-hw)*unit,cy+(sy-hh)*unit);buf[j0]=a0;}
              let a1=buf[j1];if(a1<0){a1=evalNewtonPt(cx+(sx1-hw)*unit,cy+(sy-hh)*unit);buf[j1]=a1;}
              let a2=buf[j2];if(a2<0){a2=evalNewtonPt(cx+(sx-hw)*unit,cy+(sy1-hh)*unit);buf[j2]=a2;}
              let a3=buf[j3];if(a3<0){a3=evalNewtonPt(cx+(sx1-hw)*unit,cy+(sy1-hh)*unit);buf[j3]=a3;}
              if(a0===a1&&a0===a2&&a0===a3){
                for(let y=sy;y<syEnd;y++){const row=y*w;for(let x=sx;x<sxEnd;x++)buf[row+x]=a0;}
              }else{
                for(let y=sy;y<syEnd;y++){
                  const py=cy+(y-hh)*unit,row=y*w;
                  for(let x=sx;x<sxEnd;x++){
                    if(buf[row+x]<0)buf[row+x]=evalNewtonPt(cx+(x-hw)*unit,py);
                  }
                }
              }
            }
          }
        }
      }
      for(let i=0,n=w*h;i<n;i++){
        s^=s<<13;s^=s>>>17;s^=s<<5;
        const c=buf[i],k=i<<2,base=7+((s&1023)*0.009765625-5);
        pxs[k]=base+nR[c];pxs[k+1]=base+3+nG[c];pxs[k+2]=base+10+nB[c];pxs[k+3]=255;
      }
      return;
    }
    const sinStep=unit<0.015?4:1,invStep=1/sinStep;
    for(let y=0;y<h;y++){
      const py=cy+(y-hh)*unit,py8=py*8;
      let k=y*w*4,px0=cx-hw*unit,w0=3*Math.sin(px0*7+Math.sin(py8+px0));
      for(let x=0;x<w;){
        const nx=sinStep===1?x+1:(x+sinStep<w?x+sinStep:w);
        let wave=w0,dw=0;
        if(sinStep>1){
          const px1=cx+(nx-hw)*unit,w1=3*Math.sin(px1*7+Math.sin(py8+px1));
          dw=(w1-w0)*(nx-x===sinStep?invStep:1/(nx-x));
          w0=w1;
        }else{
          const pxc=cx+(x-hw)*unit;
          wave=3*Math.sin(pxc*7+Math.sin(py8+pxc));
        }
        for(;x<nx;x++,k+=4,wave+=dw){
          const c=evalNewtonPt(cx+(x-hw)*unit,py);
          s^=s<<13;s^=s>>>17;s^=s<<5;
          const base=7+((s&1023)*0.009765625-5)+wave;
          pxs[k]=base+nR[c];pxs[k+1]=base+3+nG[c];pxs[k+2]=base+10+nB[c];pxs[k+3]=255;
        }
      }
    }
  }

  if(id==='newton'){
    renderNewton(pixels,w,h,cx,cy,unit,lutR,lutG,lutB,preview);
    return pixels;
  }

  // Smooth escape counts give the spirals a continuous surface. Thin contour
  // lines pick out the repeated folds, like the hatching of an engraved plate.
  function evalMandel(px,py,max){
    const xm=px-0.25,py2=py*py,q=xm*xm+py2;
    if(q*(q+xm)<=0.25*py2||(px+1)*(px+1)+py2<=0.0625)return -1;
    let u=0,v=0,u2=0,v2=0,n=0;
    const limMax=max-1,lim=limMax<32?limMax:32;
    for(;n<lim;n++){
      v=2*u*v+py;u=u2-v2+px;u2=u*u;v2=v*v;
      if(u2+v2>=256)return n+2-Math.log(0.5*Math.log(u2+v2))*Math.LOG2E;
    }
    let ou=u,ov=v,period=16,step=0;
    for(;n<limMax;n++){
      v=2*u*v+py;u=u2-v2+px;u2=u*u;v2=v*v;
      if(u2+v2>=256)return n+2-Math.log(0.5*Math.log(u2+v2))*Math.LOG2E;
      if(Math.abs(u-ou)<1e-12&&Math.abs(v-ov)<1e-12)return -1;
      if(++step===period){ou=u;ov=v;step=0;period<<=1;}
    }
    return -2;
  }
  function evalJulia(px,py,max,jx,jy){
    let u=px,v=py,u2=u*u,v2=v*v;
    if(u2+v2>=256)return 1-Math.log(0.5*Math.log(u2+v2))*Math.LOG2E;
    let n=0;
    const limMax=max-1,lim=limMax<32?limMax:32;
    for(;n<lim;n++){
      v=2*u*v+jy;u=u2-v2+jx;u2=u*u;v2=v*v;
      if(u2+v2>=256)return n+2-Math.log(0.5*Math.log(u2+v2))*Math.LOG2E;
    }
    let ou=u,ov=v,period=16,step=0;
    for(;n<limMax;n++){
      v=2*u*v+jy;u=u2-v2+jx;u2=u*u;v2=v*v;
      if(u2+v2>=256)return n+2-Math.log(0.5*Math.log(u2+v2))*Math.LOG2E;
      if(Math.abs(u-ou)<1e-12&&Math.abs(v-ov)<1e-12)return -1;
      if(++step===period){ou=u;ov=v;step=0;period<<=1;}
    }
    return -2;
  }
  function evalDendrite(px,py,max){
    let u=px,v=py,u2=u*u,v2=v*v;
    if(u2+v2>=256)return 1-Math.log(0.5*Math.log(u2+v2))*Math.LOG2E;
    const limMax=max-1;
    for(let n=0;n<limMax;n++){
      v=2*u*v+0.156;u=u2-v2-0.8;u2=u*u;v2=v*v;
      if(u2+v2>=256)return n+2-Math.log(0.5*Math.log(u2+v2))*Math.LOG2E;
    }
    return -2;
  }
  function evalShip(px,py,max){
    if(px*px+py*py<=0.0625)return -1;
    let u=0,v=0,u2=0,v2=0,n=0;
    const limMax=max-1,lim=limMax<32?limMax:32;
    for(;n<lim;n++){
      let next=2*u*v;if(next<0)next=-next;
      u=u2-v2+px;v=next+py;u2=u*u;v2=v*v;
      if(u2+v2>=256)return n+2-Math.log(0.5*Math.log(u2+v2))*Math.LOG2E;
    }
    let ou=u,ov=v,period=16,step=0;
    for(;n<limMax;n++){
      let next=2*u*v;if(next<0)next=-next;
      u=u2-v2+px;v=next+py;u2=u*u;v2=v*v;
      if(u2+v2>=256)return n+2-Math.log(0.5*Math.log(u2+v2))*Math.LOG2E;
      if(Math.abs(u-ou)<1e-12&&Math.abs(v-ov)<1e-12)return -1;
      if(++step===period){ou=u;ov=v;step=0;period<<=1;}
    }
    return -2;
  }
  function evalTricorn(px,py,max){
    if(px*px+py*py<=0.0625)return -1;
    let u=0,v=0,u2=0,v2=0,n=0;
    const limMax=max-1,lim=limMax<32?limMax:32;
    for(;n<lim;n++){
      v=-2*u*v+py;u=u2-v2+px;u2=u*u;v2=v*v;
      if(u2+v2>=256)return n+2-Math.log(0.5*Math.log(u2+v2))*Math.LOG2E;
    }
    let ou=u,ov=v,period=16,step=0;
    for(;n<limMax;n++){
      v=-2*u*v+py;u=u2-v2+px;u2=u*u;v2=v*v;
      if(u2+v2>=256)return n+2-Math.log(0.5*Math.log(u2+v2))*Math.LOG2E;
      if(Math.abs(u-ou)<1e-12&&Math.abs(v-ov)<1e-12)return -1;
      if(++step===period){ou=u;ov=v;step=0;period<<=1;}
    }
    return -2;
  }

  function evalByKind(kind,px,py,max){
    if(kind===0)return evalMandel(px,py,max);
    if(kind===1)return evalDendrite(px,py,max);
    if(kind===2)return evalJulia(px,py,max,-0.4,0.6);
    if(kind===3)return evalShip(px,py,max);
    return evalTricorn(px,py,max);
  }

  // Band-limited shading matching experiments/shade-reference.cjs.
  function shadeCountsBL(pxs,counts,w,h,cx,cy,unit,palette,preview,isDeep,deepWave){
    const PI=Math.PI,hw=w*0.5,hh=h*0.5;
    const fract=v=>v-Math.floor(v);
    const fade=(slope,freq)=>Math.exp(-.175*(slope*freq)*(slope*freq));
    const step=(c,nb)=>nb<0?40:Math.min(40,Math.abs(nb-c));
    for(let y=0,idx=0;y<h;y++){
      const py=cy+(y-hh)*unit,py8=py*8;
      for(let x=0;x<w;x++,idx++){
        const count=counts[idx],k=idx<<2;
        const grain=fract(52.982*fract(x*.06711+y*.005837));
        const wave=preview?0:isDeep?deepWave:3*Math.sin((cx+(x-hw)*unit)*7+Math.sin(py8+(cx+(x-hw)*unit)));
        const base=2+10*grain+wave;
        if(count<0){
          pxs[k]=base;pxs[k+1]=base+3;pxs[k+2]=base+10;pxs[k+3]=255;
          continue;
        }
        let sum=0,nc=0;
        if(x>0){sum+=step(count,counts[idx-1]);nc++;}
        if(x+1<w){sum+=step(count,counts[idx+1]);nc++;}
        if(y>0){sum+=step(count,counts[idx-w]);nc++;}
        if(y+1<h){sum+=step(count,counts[idx+w]);nc++;}
        const slope=nc?sum/nc:0;
        const cPos=count>0?count:0,cCl=count>.01?count:.01;
        const root=Math.sqrt(cCl),angle=2.82*root-.18,slow=1.41/root;
        const h0=.5+.5*Math.cos(PI*cPos),h2=h0*h0,h4=h2*h2,h8=h4*h4;
        const line=h8*h4*h2,sharp=fade(slope,PI);
        let value=.4+.34*Math.cos(angle)*fade(slope,slow)+.17*Math.cos(2.8*angle)*fade(slope,2.8*slow)
          +.085*Math.cos(2*PI*cPos)*fade(slope,2*PI)+.23*(line*sharp+.14945*(1-sharp));
        value=4*(value<0?0:value>1?1:value);
        const level=(1-Math.exp(-.135*cPos))*(1-.75*(1-fade(slope*densityScale,.55)));
        const pi=value>=3?3:value|0,t=value-pi,p0=palette[pi],p1=palette[pi+1];
        pxs[k]=base+(p0[0]+(p1[0]-p0[0])*t)*level;
        pxs[k+1]=base+3+(p0[1]+(p1[1]-p0[1])*t)*level;
        pxs[k+2]=base+10+(p0[2]+(p1[2]-p0[2])*t)*level;
        pxs[k+3]=255;
      }
    }
  }

  function renderEscapePreview(pxs,w,h,cx,cy,unit,limit,max,kind,palette){
    const hw=w*0.5,hh=h*0.5;
    const counts=new Float64Array(w*h);
    counts.fill(NaN);
    const evalPt=(x,y)=>{const c=evalByKind(kind,cx+(x-hw)*unit,cy+(y-hh)*unit,max);return c<0||c>limit?-1:c;};
    for(let y0=0;y0<h;y0+=4){
      const y1=y0+4<h?y0+4:h-1,yEnd=y0+4<h?y0+4:h;
      const invDy4=y1>y0?1/(y1-y0):0;
      for(let x0=0;x0<w;x0+=4){
        const x1=x0+4<w?x0+4:w-1,xEnd=x0+4<w?x0+4:w;
        const i00=y0*w+x0,i10=y0*w+x1,i01=y1*w+x0,i11=y1*w+x1;
        let c00=counts[i00];if(c00!==c00){c00=evalPt(x0,y0);counts[i00]=c00;}
        let c10=counts[i10];if(c10!==c10){c10=evalPt(x1,y0);counts[i10]=c10;}
        let c01=counts[i01];if(c01!==c01){c01=evalPt(x0,y1);counts[i01]=c01;}
        let c11=counts[i11];if(c11!==c11){c11=evalPt(x1,y1);counts[i11]=c11;}
        if(c00<0&&c10<0&&c01<0&&c11<0){
          const xm=(x0+x1)>>1,ym=(y0+y1)>>1,im=ym*w+xm;
          let cm=counts[im];if(cm!==cm){cm=evalPt(xm,ym);counts[im]=cm;}
          if(cm<0){
            for(let y=y0;y<yEnd;y++){const row=y*w;for(let x=x0;x<xEnd;x++)counts[row+x]=-1;}
            continue;
          }
        }else if(c00>=0&&c10>=0&&c01>=0&&c11>=0){
          const mn=Math.min(c00,c10,c01,c11),mx=Math.max(c00,c10,c01,c11);
          const tol4=mn*0.025>2.0?mn*0.025:2.0;
          if(mx-mn<tol4){
            const xm=(x0+x1)>>1,ym=(y0+y1)>>1,im=ym*w+xm;
            let cm=counts[im];if(cm!==cm){cm=evalPt(xm,ym);counts[im]=cm;}
            if(cm>=0&&Math.abs(cm-0.25*(c00+c10+c01+c11))<0.1){
              const invDx4=x1>x0?1/(x1-x0):0;
              for(let y=y0;y<yEnd;y++){
                const ty=(y-y0)*invDy4,top=c00+(c01-c00)*ty,bot=c10+(c11-c10)*ty,row=y*w;
                for(let x=x0;x<xEnd;x++){
                  const idx=row+x;
                  if(counts[idx]!==counts[idx])counts[idx]=top+(bot-top)*((x-x0)*invDx4);
                }
              }
              continue;
            }
          }
        }
        for(let sy=y0;sy<yEnd;sy+=2){
          const sy1=sy+2<h?sy+2:h-1,syEnd=sy+2<yEnd?sy+2:yEnd;
          const invDy2=sy1>sy?1/(sy1-sy):0;
          for(let sx=x0;sx<xEnd;sx+=2){
            const sx1=sx+2<w?sx+2:w-1,sxEnd=sx+2<xEnd?sx+2:xEnd;
            const j0=sy*w+sx,j1=sy*w+sx1,j2=sy1*w+sx,j3=sy1*w+sx1;
            let a0=counts[j0];if(a0!==a0){a0=evalPt(sx,sy);counts[j0]=a0;}
            let a1=counts[j1];if(a1!==a1){a1=evalPt(sx1,sy);counts[j1]=a1;}
            let a2=counts[j2];if(a2!==a2){a2=evalPt(sx,sy1);counts[j2]=a2;}
            let a3=counts[j3];if(a3!==a3){a3=evalPt(sx1,sy1);counts[j3]=a3;}
            if(a0<0&&a1<0&&a2<0&&a3<0){
              for(let y=sy;y<syEnd;y++){const row=y*w;for(let x=sx;x<sxEnd;x++)counts[row+x]=-1;}
            }else if(a0>=0&&a1>=0&&a2>=0&&a3>=0){
              const mn=Math.min(a0,a1,a2,a3),mx=Math.max(a0,a1,a2,a3);
              const tol2=mn*0.03>1.1?mn*0.03:1.1;
              if(mx-mn<tol2){
                const invDx2=sx1>sx?1/(sx1-sx):0;
                for(let y=sy;y<syEnd;y++){
                  const ty=(y-sy)*invDy2,top=a0+(a2-a0)*ty,bot=a1+(a3-a1)*ty,row=y*w;
                  for(let x=sx;x<sxEnd;x++){
                    const idx=row+x;
                    if(counts[idx]!==counts[idx])counts[idx]=top+(bot-top)*((x-sx)*invDx2);
                  }
                }
              }else{
                for(let y=sy;y<syEnd;y++){
                  const row=y*w;
                  for(let x=sx;x<sxEnd;x++){
                    const idx=row+x;
                    if(counts[idx]!==counts[idx])counts[idx]=evalPt(x,y);
                  }
                }
              }
            }else{
              for(let y=sy;y<syEnd;y++){
                const row=y*w;
                for(let x=sx;x<sxEnd;x++){
                  const idx=row+x;
                  if(counts[idx]!==counts[idx])counts[idx]=evalPt(x,y);
                }
              }
            }
          }
        }
      }
    }
    shadeCountsBL(pxs,counts,w,h,cx,cy,unit,palette,true,false,0);
  }

  function renderEscapeFull(pxs,w,h,cx,cy,unit,limit,max,kind,palette,preview){
    const hw=w*0.5,hh=h*0.5,counts=new Float64Array(w*h);
    for(let y=0,idx=0;y<h;y++){
      const py=cy+(y-hh)*unit;
      for(let x=0;x<w;x++,idx++){
        const c=evalByKind(kind,cx+(x-hw)*unit,py,max);
        counts[idx]=c<0||c>limit?-1:c;
      }
    }
    shadeCountsBL(pxs,counts,w,h,cx,cy,unit,palette,preview,false,0);
  }

  // Deep JS perturbation with resumable BigInt orbit + Brent interior test (leaves deepEvaluator exact for reference checks).
  function makeDeepJS(kind,fx,fy,radius){
    const bits=448n,scale=2**448,mandel=kind===0||kind>=3;
    const cr=mandel?fx:BigInt((kind===1?-.8:-.4)*scale);
    const ci=mandel?fy:BigInt((kind===1?.156:.6)*scale);
    if(mandel&&Math.hypot(Number(cr)/scale,Number(ci)/scale)+radius<=.25)return {interior:true};
    function mkOrb(x0,y0){
      return {x:x0,y:y0,ox:x0,oy:y0,pow:1,lam:0,per:0,esc:false,done:0,last:0,re:new Float64Array(50003),im:new Float64Array(50003)};
    }
    const ref=mandel?mkOrb(0n,0n):mkOrb(fx,fy);
    const zero=mandel?ref:mkOrb(0n,0n);
    function grow(o,end){
      if(o.done===0){
        const u=o.re[0]=Number(o.x)/scale,v=o.im[0]=Number(o.y)/scale;
        if(u*u+v*v>=256){o.esc=true;o.last=0;o.done=end;return;}
      }
      if(o.esc||o.done>=end)return;
      if(o.per){
        for(let k=o.done+1;k<=end;k++){o.re[k]=o.re[k-o.per];o.im[k]=o.im[k-o.per];}
        o.done=o.last=end;return;
      }
      let {x,y,ox,oy,pow,lam}=o;
      for(let n=o.done;n<end;n++){
        const next=((x*x-y*y)>>bits)+cr;
        const prod=2n*x*y;
        const folded=kind===4||(kind===3&&prod<0n)?-prod:prod;
        y=(folded>>bits)+ci;x=next;
        const nn=n+1,u=o.re[nn]=Number(x)/scale,v=o.im[nn]=Number(y)/scale;
        if(u*u+v*v>=256){o.esc=true;o.last=nn;o.done=end;o.x=x;o.y=y;return;}
        lam++;
        if(x===ox&&y===oy){
          o.per=lam;
          for(let k=nn+1;k<=end;k++){o.re[k]=o.re[k-lam];o.im[k]=o.im[k-lam];}
          o.done=o.last=end;o.x=x;o.y=y;return;
        }
        if(lam===pow){ox=x;oy=y;if(pow<4096)pow<<=1;lam=0;}
      }
      o.x=x;o.y=y;o.ox=ox;o.oy=oy;o.pow=pow;o.lam=lam;o.done=o.last=end;
    }
    const smooth=(n,r)=>n+1-Math.log(.5*Math.log(r))*Math.LOG2E;
    const centreX=Number(fx)/scale,centreY=Number(fy)/scale;
    const retry=(dx,dy,end)=>deepEvaluator(kind,fx,fy,end,radius,true)(dx,dy);
    function evalAt(dx,dy,end){
      if(mandel&&(Math.abs(centreY+dy)<=1e-11*Math.abs(dy)||
         Math.abs(centreX+dx)<=1e-11*Math.abs(dx)))return retry(dx,dy,end);
      grow(ref,end);if(!mandel)grow(zero,end);
      if(kind>=3){
        let x=dx,y=dy,m=1,ox=0,oy=0,ou=1e300,ov=1e300,per=16,step=0;
        if(ref.last===1){const u=ref.re[1]+x,v=ref.im[1]+y,r=u*u+v*v;if(r>=256)return smooth(1,r);x=u;y=v;m=0;}
        for(let n=2;n<=end;n++){
          const u=ref.re[m],v=ref.im[m];
          const nx=(2*u+x)*x-(2*v+y)*y+dx;
          const d=2*(u*y+v*x+x*y),p=2*u*v;
          const diff=kind===4?-d:p>=0?(p+d>=0?d:-2*p-d):(p+d<=0?-d:2*p+d);
          x=nx;y=diff+dy;m++;
          const ru=ref.re[m],rv=ref.im[m],a=ru+x,b=rv+y,r=a*a+b*b;
          if(r>=256)return smooth(n,r);
          if(r<x*x+y*y||m===ref.last){
            if(r<1e-20*(x*x+y*y))return retry(dx,dy,end);
            x=a;y=b;m=0;
          }
          const cu=ref.re[m],cv=ref.im[m];
          if(cu===ou&&cv===ov){const tol=(Math.abs(x)+Math.abs(y))*1e-10;if(Math.abs(x-ox)<=tol&&Math.abs(y-oy)<=tol)return -1;}
          if(++step===per){ox=x;oy=y;ou=cu;ov=cv;step=0;if(per<2048)per<<=1;}
        }
        return -2;
      }
      let x=dx,y=dy,m=mandel?1:0,base=ref,ox=0,oy=0,ozr=1e300,ozi=1e300,per=16,step=0;
      const dcx=mandel?dx:0,dcy=mandel?dy:0;
      if(m===base.last){const u=base.re[m]+x,v=base.im[m]+y,r=u*u+v*v;if(r>=256)return smooth(m,r);x=u;y=v;m=0;base=zero;}
      for(let n=m+1;n<=end;n++){
        const p=2*base.re[m]+x,q=2*base.im[m]+y;
        const nx=p*x-q*y+dcx;y=p*y+q*x+dcy;x=nx;m++;
        const u=base.re[m]+x,v=base.im[m]+y,r=u*u+v*v;
        if(r>=256)return smooth(n,r);
        if(r<x*x+y*y||m===base.last){
          if(r<1e-20*(x*x+y*y))return retry(dx,dy,end);
          x=u;y=v;m=0;base=zero;
        }
        const czr=base.re[m],czi=base.im[m];
        if(czr===ozr&&czi===ozi){const tol=(Math.abs(x)+Math.abs(y))*1e-10;if(Math.abs(x-ox)<=tol&&Math.abs(y-oy)<=tol)return -1;}
        if(++step===per){ox=x;oy=y;ozr=czr;ozi=czi;step=0;if(per<2048)per<<=1;}
      }
      return -2;
    }
    return {interior:false,evalAt};
  }

  const kind=id==='mandelbrot'?0:id==='dendrite'?1:id==='julia'?2:id==='burning-ship'?3:4;
  const radius=Math.hypot(w,h)*unit/2;
  const palette=fieldPalette(id);
  const deepObj=fx!==undefined?makeDeepJS(kind,fx,fy,radius):null;
  let limit=givenLimit;
  if(!(limit>0)){
    if(deepObj&&deepObj.interior){
      limit=200;
    }else{
      const probeX=new Float64Array(576),probeY=new Float64Array(576),probes=new Float64Array(576);
      let k=0;
      for(let py=0;py<18;py++){
        const dy=((py+.5)*h/18-h*.5)*unit;
        for(let px=0;px<32;px++){
          probeX[k]=((px+.5)*w/32-w*.5)*unit;
          probeY[k]=dy;k++;
        }
      }
      const runProbe=(idxs,lim)=>{
        const next=[];
        for(let j=0;j<idxs.length;j++){
          const i=idxs[j];
          const v=deepObj?deepObj.evalAt(probeX[i],probeY[i],lim+1):evalByKind(kind,cx+probeX[i],cy+probeY[i],lim+2);
          probes[i]=v;
          if(v===-2)next.push(i);
        }
        return next;
      };
      const all=Array.from({length:576},(_,i)=>i);
      let todo=runProbe(all,2048);
      if(todo.length)todo=runProbe(todo,12500);
      if(todo.length&&iterationLimit(probes,0)<50000)runProbe(todo,50000);
      limit=iterationLimit(probes,prevLimit);
    }
  }
  renderField._lastLimit=limit;
  if(probeOnly)return limit;
  if(points){
    const nPts=points.length,out=new Float64Array(nPts);
    if(deepObj){
      if(deepObj.interior){out.fill(-1);return out;}
      const evaluate=deepEvaluator(kind,fx,fy,limit+1,radius);
      for(let i=0;i<nPts;i++){const c=evaluate(points[i][0]*span,points[i][1]*span);out[i]=c<0||c>limit?-1:c;}
    }else{
      for(let i=0;i<nPts;i++){const c=evalByKind(kind,cx+points[i][0]*span,cy+points[i][1]*span,limit+2);out[i]=c<0||c>limit?-1:c;}
    }
    return out;
  }
  if(deepObj){
    const counts=new Float64Array(w*h);
    if(deepObj.interior){
      counts.fill(-1);
    }else{
      const evaluate=deepEvaluator(kind,fx,fy,limit+1,radius);
      for(let y=0,idx=0;y<h;y++){
        const dy=(y-h/2)*unit;
        for(let x=0;x<w;x++,idx++){
          const c=evaluate((x-w/2)*unit,dy);
          counts[idx]=c<0||c>limit?-1:c;
        }
      }
    }
    // At these spans the decorative wave is constant across the frame.
    shadeCountsBL(pixels,counts,w,h,cx,cy,unit,palette,preview,true,preview?0:3*Math.sin(cx*7+Math.sin(cy*8+cx)));
  }
  else if(preview&&w>=8&&h>=8)renderEscapePreview(pixels,w,h,cx,cy,unit,limit,limit+2,kind,palette);
  else renderEscapeFull(pixels,w,h,cx,cy,unit,limit,limit+2,kind,palette,preview);
  return pixels;
}
renderField.initWasm=astralWasm;
// Recover the current frame if a device cannot grow WASM memory or a kernel traps.
function renderJob(job){
  if(job.bands)return renderField(job);
  try{return renderField(job)}
  catch(error){
    if(!renderField._w)throw error;
    renderField._w=null;
    return renderField(job);
  }
}

window.KX = window.KX || {};
KX.astral=(()=>{
  // An older cached renderer can draw previews but cannot finish a view.
  const compatible=gpu=>gpu&&['start','pending','canRender','prepare','busy','after','render','refine','cancel','release']
    .every(key=>typeof gpu[key]==='function');
  if(KX.fieldGPU===undefined){
    // Start the adapter request alongside the download. Neither blocks the site router.
    const url=document.currentScript?.src?new URL('astral-gpu.js?v=2',document.currentScript.src).href:'ink/astral-gpu.js?v=2';
    let loading,ready;
    function start(callback){
      ready=callback||ready;
      if(loading)return loading;
      if(navigator.gpu&&!KX.gpuWarm){
        KX.gpuWarm=navigator.gpu.requestAdapter().then(a=>a&&a.requestDevice()).catch(()=>null);
      }
      loading=new Promise(resolve=>{
        const script=document.createElement('script');
        script.src=url;
        script.onload=script.onerror=()=>{
          if(!compatible(KX.fieldGPU)){
            KX.fieldGPU=null;
            KX.gpuWarm?.then(device=>device?.destroy());KX.gpuWarm=null;
          }
          resolve(KX.fieldGPU);
        };
        document.head.append(script);
      }).then(async gpu=>{
        await gpu?.start();
        if(ready){gpu?.start(ready);ready()}
      });
      return loading;
    }
    KX.fieldGPU={start,pending:()=>!!loading,canRender:()=>false};
    if(KX.gpuWarm)start();
  }else if(!compatible(KX.fieldGPU))KX.fieldGPU=null;
  const wasmUrl=document.currentScript?.src?new URL('astral-kernels.wasm',document.currentScript.src).href:'ink/astral-kernels.wasm';
  const $=s=>document.querySelector(s);
  const sky=$('#astral'),field=$('#field'),overlay=$('#growth');
  const btnIn=$('#sky-in'),btnOut=$('#sky-out'),skyName=$('#sky-name'),skyCount=$('#sky-count'),skyMotion=$('#sky-motion');
  const ctx=field.getContext('2d',{alpha:false}), g=overlay.getContext('2d');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  // Each window opens on a different feature of the complex plane.
  const windows=[
    ['dendrite','Julia Dendrite',0,0,1.72],
    ['mandelbrot','Seahorse Valley',-.74365,.13183,.005],
    ['fern','Barnsley Fern',0,0,3.15],
    ['julia','Julia Set',0,0,2.06],
    ['burning-ship','Burning Ship',-1.755,-.027,.069],
    ['tree','Branching Tree',0,.05,3.15],
    ['tricorn','Tricorn',-.12,0,2.94],
    ['sierpinski','Sierpiński Triangle',0,0,3.25],
    ['newton','Newton’s Basins',0,0,2.05]
  ];
  const lowEnd=(navigator.hardwareConcurrency>0&&navigator.hardwareConcurrency<=4)||
    (navigator.deviceMemory>0&&navigator.deviceMemory<=4);
  let workerFailed=false;
  let idx=0,view,worker,inFlight,queued,refineTimer,glintTimer,request=0;
  let width,height,overlayDpi=1,paused=false,time=0,frame,previous=0,smallGold=[],smallTeal=[],bigStars=[],edges=[],dust=[];
  const pointers=new Map();
  const tau=2*Math.PI;
  const starSprite=document.createElement('canvas');
  starSprite.width=starSprite.height=64;
  {
    const sctx=starSprite.getContext('2d');
    sctx.fillStyle='#ffe2a3';
    sctx.beginPath();
    for(let i=0;i<16;i++){
      const r=(i%2?.14:i%4?.45:1)*30,a=tau*i/16;
      const sx=32+r*Math.cos(a),sy=32+r*Math.sin(a);
      if(i===0)sctx.moveTo(sx,sy);else sctx.lineTo(sx,sy);
    }
    sctx.closePath();
    sctx.fill();
  }
  let cache=document.createElement('canvas'),spare=document.createElement('canvas');
  let cacheCtx=cache.getContext('2d',{alpha:false}),sharp;
  let deepBudget=8000;
  let cached,cachedInField=false,glints=[],moveFrame,moving=false,previewBudget=36000;

  // A few bright samples on the fractal itself catch the light in succession.
  function lightPoints({w,h},pixels){
    glints=[];
    for(let n=0;n<16000 && glints.length<480;n++){
      const i=Math.floor(Math.random()*w*h);
      if(pixels[i*4]>144&&pixels[i*4+1]>107){
        glints.push({x:(i%w)*width/w,y:Math.floor(i/w)*height/h,phase:Math.random()*tau});
      }
    }
  }

  let workerURL,wasmModule,wasmStarted=false;
  function startWasm(){
    if(wasmStarted||typeof WebAssembly!=='object')return;
    wasmStarted=true;
    (async()=>{
      let mod;
      try{
        const resp=await fetch(wasmUrl);
        if(!resp.ok)return;
        if(WebAssembly.compileStreaming){
          mod=await WebAssembly.compileStreaming(resp.clone()).catch(async()=>WebAssembly.compile(await resp.arrayBuffer()));
        }else{
          mod=await WebAssembly.compile(await resp.arrayBuffer());
        }
      }catch{return;}
      try{if(!renderField.initWasm(await WebAssembly.instantiate(mod)))return}catch{return}
      wasmModule=mod;
      if(worker)try{worker.postMessage({__wasm:mod});}catch{}
    })();
  }
  let helpers=[],batch=null,parallelFailed=false,nextFrameId=1,bufPool=[];
  let idleTimer;
  function retire(thread){
    thread.onmessage=thread.onerror=null;
    thread.terminate();
  }
  function releaseHelpers(){
    clearTimeout(idleTimer);
    helpers.forEach(retire);helpers=[];
    bufPool.length=0;
  }
  function stopWorkers(){
    if(worker)retire(worker);
    worker=null;batch=null;
    releaseHelpers();
    if(workerURL)URL.revokeObjectURL(workerURL);
    workerURL=null;
  }
  function workerError(){
    const retry=batch?.job;
    stopWorkers();
    if(retry){
      parallelFailed=true;
      startWorker();
      dispatch(retry,queued);
    }else{
      workerFailed=true;
      inFlight=null;queued=null;draw(false);
    }
  }
  function sendChunk(cur,target){
    const ci=cur.next++;
    const bands=cur.chunks[ci],rbuf=bufPool.pop();
    const msg={__p:1,frameId:cur.frameId,job:cur.base,ci,bands,rbuf,rcap:cur.cap};
    if(rbuf)target.postMessage(msg,[rbuf]);
    else target.postMessage(msg);
  }
  function beginBatch(cur,limit){
    cur.job.limit=cur.base.limit=limit;
    for(let i=0;i<cur.count;i++)sendChunk(cur,i?helpers[i-1]:worker);
  }
  function receive({data,target}){
    if(data.__survey){
      if(batch&&data.frameId===batch.frameId)beginBatch(batch,data.limit);
      return;
    }
    if(!data.__p){
      if(data.limit)data.job.limit=data.limit;
      complete(data.job,data.result,data.ms);
      return;
    }
    const buf=data.buf;
    if(!batch||data.frameId!==batch.frameId){
      if(buf&&bufPool.length<16)bufPool.push(buf);
      return;
    }
    const cur=batch;
    const {job,pixels}=cur;
    const bands=cur.chunks[data.ci];
    const rowBytes=job.w*4;
    if(bands.length===2){
      pixels.set(new Uint8Array(buf,0,data.byteLen),bands[0]*rowBytes);
    }else{
      const view=new Uint8Array(buf,0,data.byteLen);
      let pos=0;
      for(let i=0;i<bands.length;i+=2){
        const size=bands[i+1]*rowBytes;
        pixels.set(view.subarray(pos,pos+size),bands[i]*rowBytes);
        pos+=size;
      }
    }
    if(buf&&bufPool.length<16&&buf.byteLength>=cur.cap)bufPool.push(buf);
    if(cur.next<cur.chunks.length)sendChunk(cur,target);
    if(--cur.remaining===0){
      batch=null;
      idleTimer=setTimeout(releaseHelpers,10000);
      complete(job,pixels,performance.now()-job.started);
    }
  }
  function createWorker(){
    if(!workerURL){
      const workerSource=fieldPalette.toString()+'\n'+iterationLimit.toString()+'\n'+deepEvaluator.toString()+'\n'+astralWasm.toString()+'\n'+renderField.toString()+'\n'+renderJob.toString()+'\nrenderField.initWasm=astralWasm;'+`
      let lastV=null;
      const S448=2**448;
      onmessage=({data})=>{
        if(data&&data.__wasm){renderField.initWasm(data.__wasm);return;}
        if(data&&data.__p){
          const res=renderField({...data.job,bands:data.bands,rbuf:data.rbuf,rcap:data.rcap});
          postMessage({__p:1,frameId:data.frameId,ci:data.ci,byteLen:res.byteLength,buf:res.buffer},[res.buffer]);
          return;
        }
        const t0=performance.now();
        let prevLimit=0;
        if(lastV&&lastV.id===data.id&&data.span>0&&lastV.span>0){
          const ratio=data.span/lastV.span;
          if(ratio>.2&&ratio<5){
            const precise=data.fx!==undefined&&lastV.fx!==undefined;
            const dx=precise?Number(data.fx-lastV.fx)/S448:data.cx-lastV.cx;
            const dy=precise?Number(data.fy-lastV.fy)/S448:data.cy-lastV.cy;
            if(Math.hypot(dx,dy)<=2*Math.max(data.span,lastV.span))prevLimit=lastV.limit;
          }
        }
        if(data.__survey){
          const limit=renderField({...data,probeOnly:true,prevLimit});
          lastV={id:data.id,cx:data.cx,cy:data.cy,fx:data.fx,fy:data.fy,span:data.span,limit};
          postMessage({__survey:1,frameId:data.frameId,limit});
          return;
        }
        const result=renderJob(prevLimit?{...data,prevLimit}:data);
        const limit=renderField._lastLimit||0;
        if(limit)lastV={id:data.id,cx:data.cx,cy:data.cy,fx:data.fx,fy:data.fy,span:data.span,limit};
        postMessage({job:data,result,ms:performance.now()-t0,limit},[result.buffer]);
      };`;
      // WebKit can still be fetching the script after the constructor returns.
      workerURL=URL.createObjectURL(new Blob([workerSource],{type:'text/javascript'}));
    }
    const thread=new Worker(workerURL);
    thread.onmessage=receive;
    thread.onerror=workerError;
    if(wasmModule)try{thread.postMessage({__wasm:wasmModule});}catch{}
    return thread;
  }
  function startWorker(){
    if(!window.Worker||workerFailed)return;
    try{worker=createWorker()}catch{workerFailed=true}
  }
  function parallelRender(job){
    const {id,w,h,fx,fy,span}=job;
    if(!wasmModule||lowEnd||parallelFailed||w*h<120000||h<32||
       (job.preview&&fx===undefined)||
       !['mandelbrot','dendrite','julia','burning-ship','tricorn'].includes(id))return false;
    if(fx!==undefined && id!=='julia'&&id!=='dendrite'&&
       Math.hypot(Number(fx),Number(fy))/2**448+Math.hypot(w,h)*(span/Math.min(w,h))/2<=.25)return false;
    // Amortise worker startup on large frames, leaving half the logical CPUs free.
    const count=Math.min(w*h<350000?4:8,(navigator.hardwareConcurrency||2)>>1);
    if(count<2)return false;
    clearTimeout(idleTimer);
    try{
      while(helpers.length<count-1)helpers.push(createWorker());
    }catch{releaseHelpers();parallelFailed=true;return false}
    // Interleave the first batch and reserve every third strip for whichever
    // worker finishes first. Keep the initial bundles equal in size.
    const stripH=Math.max(8,Math.min(24,Math.floor(h/(count*3))));
    const strips=Math.ceil(h/stripH);
    const initial=Math.max(1,Math.floor(strips*2/(count*3)));
    const chunks=Array.from({length:count},()=>[]);
    let assigned=0;
    for(let index=0;index<strips;index++){
      const y=index*stripH,rows=Math.min(stripH,h-y);
      if(index%3===2||assigned>=count*initial)chunks.push([y,rows]);
      else chunks[assigned++%count].push(y,rows);
    }
    const cap=initial*stripH*w*4;
    bufPool=bufPool.filter(buf=>buf.byteLength>=cap);
    const frameId=nextFrameId++;
    const base={id,w,h,span,cx:job.cx,cy:job.cy,zoom:job.zoom,preview:Boolean(job.preview),densityScale:job.densityScale,fx,fy};
    batch={job,base,frameId,cap,pixels:new Uint8ClampedArray(w*h*4),chunks,count,next:0,remaining:chunks.length};
    // Keep the 576-point survey off the UI thread and reuse the primary worker's orbit.
    if(job.limit)beginBatch(batch,job.limit);
    else worker.postMessage({...base,__survey:1,frameId});
    return true;
  }
  // Keep a bounded multi-scale pyramid of wider views for instant, border-free
  // zoom-out and reversals without losing the root scale on deep excursions.
  const overviews=[];
  const maxOverviews=lowEnd?12:24;
  const overviewCap=lowEnd?45000:50000;
  let panning=false;
  let shown=null,lastDrawn=null,frameLogZoom=0,zoomRate=0,lastMoveTime=0,focusX=0,focusY=0,lastPreviewMs=16,viewDirty=false,earlyQueued=false;
  const S448=2**448;
  function worldDelta(a,b){
    const precise=a.fx!==undefined&&b.fx!==undefined;
    return [precise?Number(a.fx-b.fx)/S448:a.cx-b.cx,precise?Number(a.fy-b.fy)/S448:a.cy-b.cy];
  }
  function projectionFor(image,job,target=view){
    const jw=job.w||image.width,jh=job.h||image.height;
    const scale=Math.min(width,height)/target.span;
    const w=job.span*scale*jw/Math.min(jw,jh);
    const h=w*jh/jw;
    const [dx,dy]=worldDelta(job,target);
    const x=(width-w)/2+dx*scale;
    const y=(height-h)/2+dy*scale;
    return {x,y,w,h};
  }
  function coversTarget(image,job,target=view){
    const {x,y,w,h}=projectionFor(image,job,target);
    return x<=1e-4&&y<=1e-4&&x+w>=width-1e-4&&y+h>=height-1e-4;
  }
  function coversBox(outer,inner){
    const ow=outer.w||width,oh=outer.h||height,iw=inner.w||width,ih=inner.h||height;
    const ohw=outer.span*(ow/Math.min(ow,oh))*.5,ohh=outer.span*(oh/Math.min(ow,oh))*.5;
    const ihw=inner.span*(iw/Math.min(iw,ih))*.5,ihh=inner.span*(ih/Math.min(iw,ih))*.5;
    const [dx,dy]=worldDelta(inner,outer);
    return Math.abs(dx)+ihw<=ohw*(1+1e-12)&&Math.abs(dy)+ihh<=ohh*(1+1e-12);
  }
  function copyToOverview(canvas,source){
    const sw=source.width,sh=source.height;
    const ratio=Math.min(1,Math.sqrt(overviewCap/(sw*sh)));
    const iw=Math.max(1,Math.round(sw*ratio)),ih=Math.max(1,Math.round(sh*ratio));
    if(canvas.width!==iw||canvas.height!==ih){canvas.width=iw;canvas.height=ih;}
    canvas.getContext('2d',{alpha:false}).drawImage(source,0,0,iw,ih);
  }
  function rememberOverview(source,job){
    if(!source||!job||!source.width||!source.height||!(job.span>0))return;
    const logSpan=Math.log2(job.span);
    const snapJob={...job,w:job.w||source.width,h:job.h||source.height};
    for(let i=0;i<overviews.length;i++){
      const e=overviews[i];
      if(e.job.id!==job.id||Math.abs(e.logSpan-logSpan)>=.72)continue;
      const [dx,dy]=worldDelta(snapJob,e.job);
      const near=Math.hypot(dx,dy)<=Math.min(snapJob.span,e.job.span)*.18;
      if(near||coversBox(e.job,snapJob)){
        const upgrade=(!snapJob.preview&&e.job.preview)||(snapJob.span>e.job.span*1.05&&coversBox(snapJob,e.job));
        if(upgrade){
          copyToOverview(e.image,source);
          e.logSpan=logSpan;e.job=snapJob;
        }
        return;
      }
    }
    let image;
    if(overviews.length<maxOverviews){
      image=document.createElement('canvas');
    }else{
      overviews.sort((a,b)=>a.logSpan-b.logSpan);
      const last=overviews.length-1;
      const protectLast=logSpan<=overviews[last].logSpan;
      const limit=protectLast?last:overviews.length;
      let victim=-1;
      // First evict stale off-center entries that do not cover the current view.
      if(view){
        let bestGap=Infinity;
        for(let i=0;i<limit;i++){
          if(coversTarget(overviews[i].image,overviews[i].job,view))continue;
          const prev=i>0?overviews[i-1].logSpan:overviews[i].logSpan-4;
          const next=i<last?overviews[i+1].logSpan:overviews[i].logSpan+4;
          const gap=next-prev;
          if(gap<bestGap){bestGap=gap;victim=i;}
        }
      }
      // Otherwise thin uniformly in log-span space, keeping narrowest and widest.
      if(victim<0){
        let bestGap=Infinity;
        for(let i=1;i<last;i++){
          const gap=overviews[i+1].logSpan-overviews[i-1].logSpan;
          if(gap<bestGap){bestGap=gap;victim=i;}
        }
        if(victim<0)victim=0;
      }
      image=overviews.splice(victim,1)[0].image;
    }
    copyToOverview(image,source);
    overviews.push({logSpan,image,job:snapJob});
  }
  function snapshotCache(){
    if(!cached||!cachedInField)return;
    const sw=cached.preview?Math.min(field.width,cached.w||field.width):field.width;
    const sh=cached.preview?Math.min(field.height,cached.h||field.height):field.height;
    if(cache.width!==sw||cache.height!==sh){
      cache.width=sw;cache.height=sh;
    }
    cacheCtx.drawImage(field,0,0,sw,sh);
    cachedInField=false;
  }
  // The GPU paces itself, so it may aim for every device pixel.
  function gpuSize(){
    const ratio=Math.min(lowEnd?2:3,devicePixelRatio,Math.sqrt((lowEnd?2400000:8400000)/(width*height)));
    return {w:Math.max(1,Math.round(width*ratio)),h:Math.max(1,Math.round(height*ratio))};
  }
  function sizeField(previewBacking){
    // Keep one stable backing size during motion; use every rendered pixel when settled.
    let wPixels=width,hPixels=height;
    if(cached?.gpu)({w:wPixels,h:hPixels}=gpuSize());
    else if(!previewBacking&&cached){wPixels=cached.w;hPixels=cached.h}
    if(field.width!==wPixels||field.height!==hPixels){
      field.width=wPixels;field.height=hPixels;
      lastDrawn=null;
    }
    ctx.setTransform(wPixels/width,0,0,hPixels/height,0,0);
  }
  // Retain the last finished frame while a smaller preview fills new edges.
  // Swap buffers instead of copying a full CPU image on every gesture.
  function retainSharp(job){
    if(!job.preview){sharp=null;return}
    if(!cached||cached.preview||cached.id!==job.id)return;
    snapshotCache();
    sharp=cached;
    [cache,spare]=[spare,cache];
    cacheCtx=cache.getContext('2d',{alpha:false});
  }
  function sharperThan(job){
    if(!sharp||sharp.id!==job.id)return false;
    const ratio=sharp.span/job.span;
    return ratio>.25&&ratio<Math.min(sharp.w/job.w,sharp.h/job.h);
  }
  function projection(image,job){
    return projectionFor(image,job,view);
  }
  function project(image,job,target=view){
    const {x,y,w,h}=projectionFor(image,job,target);
    ctx.drawImage(image,x,y,w,h);
    matchDensity(job,target);
  }
  function matchDensity(job,target){
    if((job.id!=='tree'&&job.id!=='fern'&&job.id!=='sierpinski')||job.fx!==undefined||target.fx!==undefined)return;
    // Tree samples follow branch length. The two area clouds instead stop
    // at eight million hits, so their density also depends on that cap.
    const full=makeCPUJob(false,request);
    const density=(zoom,w,h)=>Math.min(zoom*5,8000000/(w*h));
    const ratio=density(target.zoom,full.w,full.h)/density(job.zoom,job.w,job.h);
    const gain=job.id==='tree'
      ? Math.sqrt(Math.min(job.w/full.w,job.h/full.h)*target.span/job.span)
      : Math.sqrt(ratio)*target.span/job.span;
    if(gain<1){
      ctx.save();ctx.fillStyle='#080d14';
      ctx.globalAlpha=1-gain;
      ctx.fillRect(0,0,width,height);
      ctx.restore();
    }
  }
  function covers(image,job){
    return coversTarget(image,job,view);
  }
  function bestCovering(target=view){
    if(!target)return null;
    let bestImg=null,bestJob=null,bestScore=Infinity;
    function consider(img,job){
      if(!img||!job||job.id!==target.id||!img.width||!img.height)return;
      if(!coversTarget(img,job,target))return;
      const res=Math.min(img.width,img.height);
      const score=job.span/res;
      // A distant overview can be just a handful of texels at the current
      // scale. Keep the last coherent image until a closer pan preview arrives.
      if(panning&&moving&&job!==cached&&target.span/score<(target.fx===undefined?96:48))return;
      const adj=job.request===request?score*.92:score;
      if(adj<bestScore){bestScore=adj;bestImg=img;bestJob=job;}
    }
    if(sharp)consider(spare,sharp);
    if(cached)consider(cachedInField?field:cache,cached);
    for(let i=0;i<overviews.length;i++)consider(overviews[i].image,overviews[i].job);
    return bestImg?{image:bestImg,job:bestJob,score:bestScore}:null;
  }
  function setShown(target,req){
    shown={id:target.id,cx:target.cx,cy:target.cy,span:target.span,zoom:target.zoom,fx:target.fx,fy:target.fy,request:req};
  }
  function clampedView(job){
    // Clamp view to the furthest monotonic pose completely covered by job.
    let s;
    if(shown&&shown.id===view.id){
      if(view.span>shown.span*(1+1e-4)){
        if(job.span<=shown.span*(1+1e-4))return null;
        s=Math.min(view.span,job.span);
      }else if(view.span<shown.span*(1-1e-4)){
        if((job.request||0)<(shown.request||0)||job.span<view.span*(1-1e-4))return null;
        s=Math.max(view.span,Math.min(shown.span,job.span));
      }else{
        if((job.request||0)<(shown.request||0)||job.span<view.span*(1-1e-4))return null;
        s=view.span;
      }
    }else{
      s=Math.min(view.span,job.span);
    }
    const jw=job.w||cache.width,jh=job.h||cache.height;
    const jMin=Math.min(jw,jh),vMin=Math.min(width,height);
    const slackW=Math.max(0,(job.span*(jw/jMin)-s*(width/vMin))*.5);
    const slackH=Math.max(0,(job.span*(jh/jMin)-s*(height/vMin))*.5);
    const [dx,dy]=worldDelta(view,job);
    const cdx=Math.max(-slackW,Math.min(slackW,dx));
    const cdy=Math.max(-slackH,Math.min(slackH,dy));
    const out={id:view.id,span:s,zoom:view.zoom*(view.span/s),cx:job.cx+cdx,cy:job.cy+cdy};
    if(job.fx!==undefined&&view.fx!==undefined){
      out.fx=job.fx+BigInt(Math.round(cdx*S448));
      out.fy=job.fy+BigInt(Math.round(cdy*S448));
      out.cx=Number(out.fx)/S448;out.cy=Number(out.fy)/S448;
    }
    return out;
  }
  function showCache(delivered=false){
    if(!view||(!cached&&!sharp&&!overviews.length))return;
    snapshotCache();
    // Rounding the backing dimensions can leave the exact render a fraction
    // of a pixel short. Never prefer an older overview to the settled frame.
    if(delivered&&cached&&!cached.preview&&cached.request===request&&!viewDirty){
      sizeField(false);
      ctx.drawImage(cache,0,0,width,height);
      lastDrawn=null;
      setShown(view,request);
      return;
    }
    const best=bestCovering(view);
    if(best){
      const {image,job}=best;
      const exact=image===cache&&job.request===request&&job.span===view.span&&job.cx===view.cx&&job.cy===view.cy&&
        job.fx===view.fx&&job.fy===view.fy;
      // Use one covering source per frame. A sharper partial overlay leaves
      // a moving rectangular edge whenever the two resolutions differ.
      const previewBacking=moving||Boolean(job.preview);
      if(delivered&&lastDrawn&&shown&&shown.id===view.id&&shown.span===view.span&&
         shown.cx===view.cx&&shown.cy===view.cy&&shown.fx===view.fx&&shown.fy===view.fy&&
         lastDrawn.job===job&&lastDrawn.previewBacking===previewBacking){
        return;
      }
      sizeField(previewBacking);
      if(exact){ctx.drawImage(cache,0,0,width,height);matchDensity(job,view)}
      else project(image,job);
      lastDrawn={job,previewBacking};
      setShown(view,request);
      return;
    }
    if(!delivered||!cached||cached.id!==view.id)return;
    const clamped=clampedView(cached);
    if(!clamped)return;
    sizeField(moving||Boolean(cached.preview));
    project(cache,cached,clamped);
    lastDrawn=null;
    setShown(clamped,cached.request||0);
  }
  // Keep the previous plate visible until the worker delivers the next one.
  let lastPlate, fading;
  function fadePrevious(){
    if(!lastPlate)return;
    const old=lastPlate;
    lastPlate=null;
    if(paused || reduced.matches){old.remove();return}
    const fade=old.animate([{opacity:1},{opacity:0}],{duration:410,easing:'ease-out'});
    fading=fade;
    fade.onfinish=fade.oncancel=()=>{
      old.remove();
      if(fading===fade)fading=null;
    };
  }
  function display(job,result){
    snapshotCache();
    if(cached&&cached.id===job.id)rememberOverview(cache,cached);
    retainSharp(job);
    if(cache.width!==job.w||cache.height!==job.h){
      cache.width=job.w;cache.height=job.h;
    }
    cacheCtx.putImageData(new ImageData(result,job.w,job.h),0,0);
    cached=job;cachedInField=false;
    if(!job.preview)rememberOverview(cache,job);
    showCache(true);
  }
  const cpuCost={id:null,deep:false,prevRate:0,prevZoom:1,fullRate:0,fullZoom:1};
  function recordCPUCost(job,elapsed){
    const pixels=job.w*job.h;
    if(!(elapsed>0)||pixels<=0)return;
    const deep=job.fx!==undefined;
    if(cpuCost.id!==job.id||cpuCost.deep!==deep){
      cpuCost.id=job.id;cpuCost.deep=deep;
      cpuCost.prevRate=0;cpuCost.prevZoom=job.zoom;
      cpuCost.fullRate=0;cpuCost.fullZoom=job.zoom;
    }
    const work=deep&&pixels<30000?Math.max(.2,elapsed-.8):elapsed;
    const rate=work/pixels;
    if(job.preview){
      const near=cpuCost.prevRate&&job.zoom/cpuCost.prevZoom>=.5&&job.zoom/cpuCost.prevZoom<=2;
      cpuCost.prevRate=near?cpuCost.prevRate*.35+rate*.65:rate;
      cpuCost.prevZoom=job.zoom;
    }else{
      const near=cpuCost.fullRate&&job.zoom/cpuCost.fullZoom>=.5&&job.zoom/cpuCost.fullZoom<=2;
      cpuCost.fullRate=near?cpuCost.fullRate*.35+rate*.65:rate;
      cpuCost.fullZoom=job.zoom;
    }
  }
  function sharpCovers(job){
    if(!sharp||sharp.id!==job.id||!spare.width||!spare.height)return false;
    const {x,y,w,h}=projection(spare,sharp);
    return x<=1&&y<=1&&x+w>=width-1&&y+h>=height-1;
  }
  function predictView(factor){
    const d=Math.min(width,height);
    const ox=focusX-width/2,oy=focusY-height/2;
    const shiftX=-ox*(factor-1)*view.span/d;
    const shiftY=-oy*(factor-1)*view.span/d;
    const out={...view,span:view.span*factor,zoom:Math.max(minZoom,view.zoom/factor)};
    if(view.fx!==undefined&&Number.isFinite(shiftX*S448)&&Number.isFinite(shiftY*S448)){
      out.fx=view.fx+BigInt(Math.round(shiftX*S448));
      out.fy=view.fy+BigInt(Math.round(shiftY*S448));
      out.cx=Number(out.fx)/S448;out.cy=Number(out.fy)/S448;
    }else{
      out.cx=view.cx+shiftX;out.cy=view.cy+shiftY;
    }
    return out;
  }
  function makeCPUJob(preview,req){
    const fullMax=lowEnd?1400000:2350000;
    let budget=preview?(worker?previewBudget:18000):worker?fullMax:850000;
    if(view.fx!==undefined){
      if(preview)budget=deepBudget;
      else if(!worker)budget=Math.min(36000,deepBudget*4);
    }
    let jobView=view;
    // Render directionally past the viewport while zooming out so off-center
    // bursts stay covered immediately. Keep the final pass unmodified.
    const escape=view.id!=='tree'&&view.id!=='fern'&&view.id!=='sierpinski'&&view.id!=='newton';
    if(preview&&!moving&&worker&&escape&&view.zoom>1){
      // Retain a wider first preview to cover the wait for the first zoom-out reply.
      jobView={...view,span:view.span*2.5};
    }else if(preview&&moving&&panning){
      // Allow the finger to move in either direction while the worker runs.
      // Leave the centre, zoom-dependent iteration count and final pass intact.
      const margin=Math.min(.9,.24+lastPreviewMs*.013);
      jobView={...view,span:view.span*(1+margin)};
    }else if(preview&&moving&&zoomRate>.02){
      const maxToMin=Math.max(1,(view.zoom/minZoom)*1.1);
      const ahead=predictView(Math.min(maxToMin,Math.exp(zoomRate*1.5)));
      const coveredAhead=Boolean(bestCovering(ahead));
      // A frame must cover its own computation plus the wait for its successor.
      const lookFrames=Math.min(11,Math.max(3,2*lastPreviewMs/16.67+2));
      const margin=Math.min(6.5,maxToMin,Math.max(coveredAhead?1.35:1.8,Math.exp(zoomRate*lookFrames)*1.12));
      if(margin>1.02){
        const shifted=predictView(margin);
        jobView={...shifted,span:shifted.span*1.08};
        budget=Math.min(budget,coveredAhead
          ?(view.fx!==undefined?14000:48000)
          :(view.fx!==undefined?10000:28000));
      }
    }
    const maxDpr=lowEnd?1.5:2;
    const ratio=Math.min(maxDpr,devicePixelRatio,Math.sqrt(budget/(width*height)));
    let w,h;
    if(preview){
      if(width>=height){
        h=Math.max(1,Math.round(height*ratio));
        w=Math.max(1,Math.ceil(h*width/height));
      }else{
        w=Math.max(1,Math.round(width*ratio));
        h=Math.max(1,Math.ceil(w*height/width));
      }
    }else{
      w=Math.max(1,Math.round(width*ratio));
      h=Math.max(1,Math.round(height*ratio));
    }
    let densityScale=1;
    if(preview&&escape){
      // Neighbour counts are farther apart in a preview. Reduce the density
      // correction sublinearly so unresolved folds and fine detail stay dark.
      const full=makeCPUJob(false,req);
      const ratio=Math.min(w,h)/Math.min(full.w,full.h)*view.span/jobView.span;
      densityScale=Math.max(.14,ratio**.65);
    }
    return {...jobView,preview,request:req,w,h,densityScale};
  }
  // Insert a fast intermediate pass before costly multi-megapixel CPU renders.
  function makeProgressiveJob(fullJob){
    if(!worker||fullJob.preview)return null;
    const {id,zoom,fx}=fullJob;
    const deep=fx!==undefined;
    if(id==='tree'||id==='sierpinski'||id==='fern')return null;
    const fullPx=fullJob.w*fullJob.h;
    if(fullPx<260000)return null;
    const same=cpuCost.id===id&&cpuCost.deep===deep;
    const prevToFull=deep?1:id==='newton'?1.5:2.2;
    const nearPrev=same&&cpuCost.prevRate&&zoom/cpuCost.prevZoom>=.25&&zoom/cpuCost.prevZoom<=4;
    const iterScale=nearPrev&&id!=='newton'
      ?(100+18*Math.log2(Math.max(1,zoom)))/(100+18*Math.log2(Math.max(1,cpuCost.prevZoom))):1;
    const prevRate=nearPrev?cpuCost.prevRate*iterScale:0;
    const nearFull=same&&cpuCost.fullRate&&zoom/cpuCost.fullZoom>=.5&&zoom/cpuCost.fullZoom<=2;
    const estFromPrev=prevRate*prevToFull;
    let estFullRate=nearFull?cpuCost.fullRate:estFromPrev;
    if(nearFull&&estFromPrev>estFullRate*1.5)estFullRate=estFromPrev;
    if(!estFullRate&&deep)estFullRate=40/Math.max(1024,deepBudget);
    const estFullMs=estFullRate*fullPx;
    if(estFullMs<360)return null;
    const midRate=prevRate||estFullRate/prevToFull;
    const targetMs=Math.min(180,Math.max(80,estFullMs*.08));
    const maxBudget=Math.min(deep?260000:560000,fullPx*.35,width*height);
    const minBudget=deep?36000:80000;
    const budget=Math.min(maxBudget,Math.max(minBudget,targetMs/midRate));
    const ratio=Math.min(2,devicePixelRatio,Math.sqrt(budget/(width*height)));
    const w=Math.max(1,Math.round(width*ratio)),h=Math.max(1,Math.round(height*ratio));
    const midPx=w*h;
    if(midPx>fullPx*.55)return null;
    let existingPx=0;
    if(cached&&cached.id===id&&cached.request===fullJob.request){
      existingPx=cached.w*cached.h;
    }
    const mid={...fullJob,preview:true,stage:1,w,h};
    if(sharpCovers(fullJob)){
      if(sharperThan(mid))return null;
      const zoomRatio=sharp.span/fullJob.span;
      if(zoomRatio>0)existingPx=Math.max(existingPx,(sharp.w*sharp.h)/(zoomRatio*zoomRatio));
    }
    if(midPx<existingPx*1.6)return null;
    return mid;
  }
  function scheduleCPU(preview,req,final=false){
    const job=makeCPUJob(preview,req);
    // During zoom-in, showCache already projects the sharp frame. Don't
    // dispatch a thumbnail it will reject in favour of that same image.
    if(preview&&moving&&!panning&&zoomRate<0&&job.span===view.span){
      const best=bestCovering();
      if(best&&!best.job.preview&&best.score<.92*job.span/Math.min(job.w,job.h))return;
    }
    const mid=!preview&&!final&&worker?makeProgressiveJob(job):null;
    if(mid)dispatch(mid,{preview:false,request:req,final:true});
    else dispatch(job);
  }
  function complete(job,result,ms){
    inFlight=null;
    if(!sky.open)return;
    const wall=job.started?Math.max(1,performance.now()-job.started):0;
    const elapsed=ms>0?ms:wall;
    if(!job.stage)recordCPUCost(job,elapsed);
    if(job.preview&&!job.stage&&wall>0){
      lastPreviewMs=lastPreviewMs*.4+Math.min(120,wall)*.6;
    }
    // Keep expensive deep frames from changing normal preview resolution.
    if(job.preview && !job.stage && job.fx!==undefined){
      const dt=ms||Math.max(1,wall);
      deepBudget=Math.max(1024,Math.min(worker?32000:8000,job.w*job.h*Math.min(1.5,24/dt)));
    }else if(job.preview && !job.stage && worker){
      const dt=ms>0?ms:Math.max(1,wall);
      const target=Math.max(18000,Math.min(96000,job.w*job.h*Math.min(1.5,20/dt)));
      previewBudget=previewBudget*0.35+target*0.65;
    }
    // Reproject completed previews unless superseded by a newer frame (e.g. GPU).
    const fresh=!cached||cached.id!==job.id||job.request>=(cached.request||0);
    if(job.id===view.id && (job.request===request || (job.preview && moving && fresh))){
      display(job,result);
      fadePrevious();
      if(job.request===request&&!paused)lightPoints(job,result);
    }
    if(queued){
      const next=queued;queued=null;
      if(view&&(!next.final||next.request===request))scheduleCPU(next.preview,next.request,next.final);
    }
  }
  function dispatch(job,follow=null){
    queued=follow;
    if(worker||job.fx!==undefined)job.started=performance.now();
    if(worker){
      inFlight=job;if(!parallelRender(job))worker.postMessage(job);
    }else complete(job,renderJob(job));
  }
  // Sample a thumbnail once after settling. Never read back the full GPU frame.
  const sample=document.createElement('canvas');
  sample.width=sample.height=128;
  const sampler=sample.getContext('2d',{willReadFrequently:true});
  function scheduleGlints(req){
    clearTimeout(glintTimer);
    glintTimer=setTimeout(()=>{
      glintTimer=null;
      if(!sky.open||paused||moving||!cached||cached.request!==req)return;
      sampler.drawImage(cachedInField?field:cache,0,0,128,128);
      lightPoints({w:128,h:128},sampler.getImageData(0,0,128,128).data);
    },50);
  }
  // Put a finished GPU frame on the field.
  function presentGPU(job,source){
    if(cached&&cached.id===job.id)rememberOverview(cachedInField?field:cache,cached);
    retainSharp(job);
    cached=job;cachedInField=true;
    sizeField(false);
    ctx.drawImage(source,0,0,width,height);
    rememberOverview(field,job);
    lastDrawn=null;
    setShown(view,job.request);
    fadePrevious();
    if(!paused&&!moving)scheduleGlints(job.request);
    if(!job.preview&&!moving){
      // Compile the next escape-time program while its neighbour is on screen.
      const next=windows.slice(idx+1).find(([id])=>['mandelbrot','julia','burning-ship','tricorn'].includes(id));
      // Driver compilation can compete with the first frame even after submission.
      // Camera changes on this plate must not keep postponing the next one.
      if(next&&!warmTimer)warmTimer=setTimeout(()=>{
        warmTimer=null;
        if(sky.open&&!closing&&!document.hidden&&view?.id===job.id&&cached?.gpu)KX.fieldGPU?.warm?.(next[0]);
      },180);
    }
  }
  // While moving, every frame is a render of that very view, at the resolution the GPU has time for.
  // A settled view that is not at full resolution yet is then drawn in short pieces.
  let gpuAgain=false,preparing,openingJob,warmTimer,fieldLost=false;
  function stopWarming(){
    clearTimeout(warmTimer);warmTimer=null;
  }
  function drawGPU(settle,opening){
    const gpu=KX.fieldGPU;
    if(!gpu)return false;
    const job={...view,...gpuSize(),request,gpu:true};
    if(!gpu.canRender(job)){
      // Several opening callbacks can wait for the same program. Redraw just once.
      if(preparing?.id!==job.id){
        const ready=gpu.prepare?.(job.id);
        if(ready){
          preparing=job;
          ready.then(()=>{if(preparing===job){preparing=null;onGPUReady()}});
        }
      }
      return false;
    }
    preparing=null;
    const palette=fieldPalette(view.id);
    if(settle||opening){
      // A new refinement cancels the previous one without calling its callback.
      openingJob=opening?job:null;
      if(opening)clearTimeout(refineTimer);
      gpuAgain=false;
      const reusable=opening&&!lowEnd&&job.zoom===1&&(!cached||cached.request===0);
      gpu.refine({...job,preview:false,reusable},palette,source=>{
        if(openingJob===job)openingJob=null;
        if(source&&sky.open&&view&&view.id===job.id&&request===job.request&&!viewDirty)presentGPU({...job,preview:false},source);
      },cached?.gpu&&cached.request===request&&!cached.preview,opening);
      return true;
    }
    if(gpu.busy()){
      gpu.cancel?.();
      // Move the last image along, and draw this view as soon as the GPU has caught up.
      gpuAgain=true;
      gpu.after(()=>{
        if(!gpuAgain||!sky.open||!view)return;
        gpuAgain=false;viewDirty=true;
        moveFrame??=requestAnimationFrame(renderMove);
      });
      showCache();
      return true;
    }
    gpuAgain=false;
    const source=gpu.render(job,palette,lowEnd);
    if(!source)return false;
    presentGPU(job,source);
    return true;
  }
  function draw(preview=true,fullIfGPU=false){
    clearTimeout(refineTimer);clearTimeout(glintTimer);
    if(fieldLost||document.hidden||closing||!sky.open)return false;
    viewDirty=false;
    if(preview||fullIfGPU)request++;
    // The opening already has a thumbnail. While waiting for the adapter,
    // avoid launching a full CPU worker pool that the GPU is about to cancel.
    const opening=preview&&fullIfGPU&&!moving&&cached?.request===0&&
      view.id!=='fern'&&view.id!=='tree'&&view.id!=='sierpinski';
    const discovering=opening&&KX.fieldGPU?.pending();
    if(preview && !stepZoom){
      refineTimer=setTimeout(()=>{
        moving=false;
        if(paused)paint();
        draw(false);
      },discovering?220:60);
    }
    const accelerated=drawGPU(!preview,fullIfGPU&&!moving);
    // Don't leave interaction queued behind a multi-megapixel refinement.
    if(inFlight && (!inFlight.preview || inFlight.stage)){
      stopWorkers();inFlight=queued=null;
      if(!accelerated)startWorker();
    }
    if(accelerated){queued=null;return true;}
    gpuAgain=false;openingJob=null;
    stopWarming();
    KX.fieldGPU?.cancel?.(true);
    // The timer above still starts a CPU render if discovery or compilation stalls.
    if(discovering||opening&&preparing?.id===view.id)return false;
    startWasm();
    if(!worker && window.Worker)startWorker();
    if(inFlight)queued={preview,request};
    else scheduleCPU(preview,request);
    return false;
  }
  function onGPUReady(failed=false){
    if(!sky.open||closing||fieldLost||document.hidden||!view)return;
    // Completion can fail after the browser has accepted a copy from the GPU.
    // A cached full-size job is no longer evidence that its pixels are visible.
    if(failed){
      openingJob=preparing=null;gpuAgain=false;
      if(cached?.gpu){cached=sharp=null;cachedInField=false;lastDrawn=null;overviews.length=0}
    }
    if(cached?.gpu&&!cached.preview&&cached.request===request)return;
    if(moving){viewDirty=true;moveFrame??=requestAnimationFrame(renderMove);return;}
    if(!cached||cached.preview||cached.request!==request)draw(true,true);
  }
  function change(next,opening=false){
    stopWarming();
    openingJob=null;
    if(view)KX.sound('page');
    cancelAnimationFrame(moveFrame);moveFrame=stepZoom=null;moving=false;
    panning=false;overviews.length=0;shown=null;lastDrawn=null;frameLogZoom=0;zoomRate=0;lastMoveTime=0;viewDirty=false;earlyQueued=false;
    previewBudget=36000;deepBudget=8000;lastPreviewMs=16;
    const previousView=view;
    idx=(next+windows.length)%windows.length;
    const [id,title,cx,cy,span]=windows[idx];
    if(cached && !paused && !reduced.matches){
      // Snapshot the visible blend if another selection interrupts a fade.
      const old=fading?.effect.target;
      lastPlate=document.createElement('canvas');
      lastPlate.setAttribute('aria-hidden','true');
      lastPlate.style.pointerEvents='none';
      lastPlate.width=field.width;
      lastPlate.height=field.height;
      const brush=lastPlate.getContext('2d');
      brush.drawImage(field,0,0);
      if(old?.isConnected){
        brush.globalAlpha=Number(getComputedStyle(old).opacity);
        brush.drawImage(old,0,0,field.width,field.height);
        old.remove();
        fading.cancel();
      }
      field.after(lastPlate);
    }
    if(previousView && previousView.id!==id && !paused && !reduced.matches){
      // Let the number and title leave as one. Only the live label is announced.
      const label=skyName.parentElement;
      const old=label.cloneNode(true);
      old.removeAttribute('aria-live');
      old.setAttribute('aria-hidden','true');
      for(const child of old.children)child.removeAttribute('id');
      label.after(old);
      const exit=old.animate([{opacity:getComputedStyle(label).opacity},{opacity:0,translate:'0 -5px'}],
        {duration:150,easing:'ease-in'});
      exit.onfinish=exit.oncancel=()=>old.remove();
      label.animate([{opacity:0,translate:'0 6px'},{opacity:1,translate:'none'}],
        {duration:240,delay:95,fill:'backwards',easing:'ease-out'});
    }
    view={id,cx,cy,span,zoom:1};
    field.setAttribute('aria-label',title+' fractal. Drag to move. Pinch, scroll or press plus or minus to zoom.');
    skyName.textContent=title;
    skyCount.textContent=String(idx+1).padStart(2,'0')+'  /  '+windows.length;
    btnOut.disabled=false;
    btnIn.disabled=false;
    dust=[];glints=[];sharp=cached=null;cachedInField=false;
    if(!opening)resetEdges();
    if(!opening||KX.fieldGPU?.canRender({...view,...gpuSize()}))draw(true,true);
    // Fill the opening reveal cleanly while the iris runs, then sharpen on settle.
    if(!cached&&(!previousView||openingJob||preparing?.id===id)){
      const ratio=Math.sqrt(6400/(width*height));
      const first={...view,preview:true,request:0,w:Math.max(1,Math.round(width*ratio)),h:Math.max(1,Math.round(height*ratio))};
      display(first,renderJob(first));
    }
    if(!opening)paint();
  }

  // Recursively fork fine, slightly curved filaments. Store their lengths from
  // the seed so that each fork grows only after its parent has reached it.
  function plant(x,y,direction,size){
    const lines=Array.from({length:6},()=>[]);
    let maxWhen=0,minX=x,maxX=x,minY=y,maxY=y;
    function fork(x,y,angle,length,depth,delay){
      const bend=(Math.random()-.5)*.84;
      const pieces=4;
      for(let i=0;i<pieces;i++){
        angle+=bend/pieces;
        const x1=x+Math.cos(angle)*length/pieces,y1=y+Math.sin(angle)*length/pieces;
        const when=delay+i*length/pieces;
        if(when>maxWhen)maxWhen=when;
        if(x1<minX)minX=x1;if(x1>maxX)maxX=x1;
        if(y1<minY)minY=y1;if(y1>maxY)maxY=y1;
        lines[depth].push({x,y,x1,y1,when});
        x=x1;y=y1;
      }
      if(depth>0){
        const step=delay+length;
        fork(x,y,angle+.28+Math.random()*.52,length*.68,depth-1,step);
        fork(x,y,angle-.22-Math.random()*.69,length*.71,depth-1,step);
      }
    }
    fork(x,y,direction,size,5,0);
    return {x,y,lines,size,maxWhen,bounds:{minX:minX-8,minY:minY-8,maxX:maxX+8,maxY:maxY+8},baked:null,born:time-(paused?2500:0)};
  }
  function resetEdges(){
    const d=Math.min(width,height);
    edges=[];
    for(const [x,y,a] of [[0,.08,.66],[1,.14,2.5],[0,.85,-.48],[1,.92,-2.45]]){
      edges.push(plant(width*x,height*y,a,d*.148));
    }
  }
  function star(x,y,size,alpha,brush=g){
    brush.globalAlpha=alpha;
    const d=size*2;
    brush.drawImage(starSprite,x-size,y-size,d,d);
  }
  function drawFilamentGeometry(brush,v,head,fade){
    brush.strokeStyle='#ffc572';
    brush.lineCap='round';
    v.lines.forEach((segments,d)=>{
      brush.globalAlpha=fade*(.48+d*.062);
      brush.lineWidth=.52+d*.18;
      brush.beginPath();
      for(const s of segments){
        if(s.when>head)continue;
        brush.moveTo(s.x,s.y);brush.lineTo(s.x1,s.y1);
      }
      brush.stroke();
      for(let i=3;i<segments.length;i+=4){
        const s=segments[i], distance=head-s.when;
        if(distance>=0 && (!d||distance<10))star(s.x1,s.y1,distance<10?5:2,fade*.92,brush);
      }
    });
  }
  function bakeFilament(v){
    const {minX,minY,maxX,maxY}=v.bounds;
    const bw=Math.max(1,Math.ceil(maxX-minX)),bh=Math.max(1,Math.ceil(maxY-minY));
    const c=document.createElement('canvas');
    c.width=Math.max(1,Math.round(bw*overlayDpi));
    c.height=Math.max(1,Math.round(bh*overlayDpi));
    const bctx=c.getContext('2d');
    bctx.scale(overlayDpi,overlayDpi);
    bctx.translate(-minX,-minY);
    bctx.globalCompositeOperation='lighter';
    drawFilamentGeometry(bctx,v,v.maxWhen+20,.96);
    v.baked={canvas:c,x:minX,y:minY,w:bw,h:bh};
  }
  function filaments(brush,v,age,allowBake=false){
    const fade=.96;
    const head=v.size*age/520;
    const curl=Math.sin(age*.00056+v.y)*.028;
    brush.save();brush.translate(v.x,v.y);brush.rotate(curl);brush.translate(-v.x,-v.y);
    if(allowBake && head>=v.maxWhen+12){
      if(!v.baked)bakeFilament(v);
      brush.globalAlpha=1;
      brush.drawImage(v.baked.canvas,v.baked.x,v.baked.y,v.baked.w,v.baked.h);
    }else{
      drawFilamentGeometry(brush,v,head,fade);
    }
    brush.restore();
  }

  let source,closing=false;
  const passage=[];

  // The crystal uses the first plate. Render once at thumbnail size, with no
  // viewer, worker pool or animation loop running behind the table.
  function renderCrystal(canvas){
    const [id,,cx,cy,span]=windows[0];
    const {width:w,height:h}=canvas;
    const plate=new ImageData(renderJob({id,cx,cy,span,w,h,zoom:1}),w,h);
    canvas.getContext('2d').putImageData(plate,0,0);
  }

  // Let the same branching system escape from The Star's card on the table.
  let previewFrame;
  function reach(card){
    if(reduced.matches)return;
    const preview=$('#tendrils');
    const rect=card.getBoundingClientRect();
    const scene=preview.getBoundingClientRect();
    const x=rect.left-scene.left, y=rect.top-scene.top+rect.height/2;
    if(!scene.width||!scene.height||!rect.width)return;
    preview.width=Math.round(scene.width);preview.height=Math.round(scene.height);
    const brush=preview.getContext('2d');
    const len=Math.min(scene.height,scene.width)*.12;
    const roots=[plant(x,y,2.38,len),plant(x,y,3.86,len)];
    cancelAnimationFrame(previewFrame);
    const start=performance.now();
    let prevDraw=0;
    function grow(now){
      const age=now-start;
      if(age>2000){
        preview.style.opacity=0;
        preview.width=preview.height=1;
        return;
      }
      previewFrame=requestAnimationFrame(grow);
      if(now-prevDraw<45)return;
      prevDraw=now;
      brush.clearRect(0,0,scene.width,scene.height);
      preview.style.opacity=Math.min(1,(2000-age)/600);
      for(const root of roots)filaments(brush,root,age*1.6,false);
    }
    previewFrame=requestAnimationFrame(grow);
  }
  function paint(){
    g.clearRect(0,0,width,height);
    g.globalCompositeOperation='lighter';
    const tSec=time*.001;
    g.fillStyle='#f6c17a';
    for(let i=0;i<smallGold.length;i++){
      const s=smallGold[i],phase=tSec*s.speed+s.phase;
      g.globalAlpha=(.61+.36*Math.sin(phase))*.69;
      g.fillRect(s.x+Math.sin(phase*.5)*5,s.y+Math.cos(phase*.36)*6,s.r,s.r);
    }
    g.fillStyle='#7fcac4';
    for(let i=0;i<smallTeal.length;i++){
      const s=smallTeal[i],phase=tSec*s.speed+s.phase;
      g.globalAlpha=(.61+.36*Math.sin(phase))*.69;
      g.fillRect(s.x+Math.sin(phase*.5)*5,s.y+Math.cos(phase*.36)*6,s.r,s.r);
    }
    for(let i=0;i<bigStars.length;i++){
      const s=bigStars[i],phase=tSec*s.speed+s.phase;
      star(s.x+Math.sin(phase*.5)*5,s.y+Math.cos(phase*.36)*6,s.r,.61+.36*Math.sin(phase));
    }
    for(let i=0;i<edges.length;i++)filaments(g,edges[i],time-edges[i].born,true);
    for(let i=0;i<glints.length;i++){
      const s=glints[i],shine=Math.sin(time*.0015+s.phase+s.x*.004);
      if(shine>.965)star(s.x,s.y,3+85*(shine-.965),25*(shine-.965));
    }
    let write=0;
    for(let i=0;i<dust.length;i++){
      const s=dust[i],age=time-s.t;
      if(age>=980)continue;
      dust[write++]=s;
      const f=age/980;
      star(s.x+f*s.vx,s.y-f*31,s.r*(1-f),1-f);
    }
    dust.length=write;
    g.globalAlpha=1;
  }
  function animate(now){
    if(paused||!sky.open||document.hidden)return;
    // Keep the stars still while the lens is moving over them.
    if(!moving && !passage.length && now-previous>=50){
      time+=Math.min(60,now-previous);previous=now;paint();
    }
    frame=requestAnimationFrame(animate);
  }
  function motion(freeze){
    cancelAnimationFrame(frame);paused=freeze;
    skyMotion.textContent=paused?'Resume':'Pause';
    if(!paused){previous=performance.now();frame=requestAnimationFrame(animate)}
    else if(sky.open && view) {
      fading?.cancel();
      for(const label of sky.querySelectorAll('.sky-switch>div')){
        for(const animation of label.getAnimations())animation.cancel();
      }
      for(const v of edges)v.born=Math.min(v.born,time-2000);
      paint();
    }
  }
  function resize(){
    if(!sky.open)return;
    const w=sky.clientWidth,h=sky.clientHeight;
    const dpi=Math.min(1.25,devicePixelRatio,Math.sqrt(1100000/(w*h)));
    const ow=Math.round(w*dpi),oh=Math.round(h*dpi);
    if(view&&w===width&&h===height&&overlay.width===ow&&overlay.height===oh)return;
    if(passage.length)settle();
    if(!sky.open)return;
    width=w;height=h;overlayDpi=dpi;
    overlay.width=ow;overlay.height=oh;
    g.scale(dpi,dpi);
    smallGold=[];smallTeal=[];bigStars=[];
    const count=Math.floor(Math.min(lowEnd?220:380,width*height/2400));
    for(let i=0;i<count;i++){
      const s={x:Math.random()*width,y:Math.random()*height,speed:.55+Math.random()*1.8,phase:Math.random()*tau,
        r:i%23?Math.random()*1.45+.38:Math.random()*5+2};
      if(s.r>2)bigStars.push(s);
      else if(i%3)smallGold.push(s);
      else smallTeal.push(s);
    }
    if(view){
      shown=null;lastDrawn=null;glints=[];resetEdges();if(!draw())showCache();paint();
    }
  }

  const minZoom=.42,maxZoom=1e100;
  const clampZoom=z=>Math.min(maxZoom,Math.max(minZoom,z));
  let stepZoom;
  function updateView(x,y,dx,dy,zoom){
    glints=[];
    const geometry=view.id==='tree'||view.id==='sierpinski'||view.id==='fern';
    const size=view.span*view.zoom/zoom;
    panning=zoom===view.zoom&&(dx!==0||dy!==0);
    focusX=x;focusY=y;
    frameLogZoom+=Math.log(size/view.span);
    viewDirty=true;
    const d=Math.min(width,height);
    const mx=((x-width/2)*(view.span-size)-dx*view.span)/d;
    const my=((y-height/2)*(view.span-size)-dy*view.span)/d;
    if(zoom>(geometry?12:100000)){
      const scale=2**448;
      view.fx=(view.fx??BigInt(view.cx*scale))+BigInt(Math.round(mx*scale));
      view.fy=(view.fy??BigInt(view.cy*scale))+BigInt(Math.round(my*scale));
      view.cx=Number(view.fx)/scale;view.cy=Number(view.fy)/scale;
    }else{
      if(view.fx!==undefined){delete view.fx;delete view.fy}
      view.cx+=mx;view.cy+=my;
    }
    view.span=size;view.zoom=zoom;
    const atMax=zoom===maxZoom,atMin=zoom===minZoom;
    // Disabling a focused button would send subsequent shortcuts to the page.
    if((atMax && document.activeElement===btnIn)||(atMin && document.activeElement===btnOut)){
      $('#sky-reset').focus({preventScroll:true});
    }
    if(btnIn.disabled!==atMax)btnIn.disabled=atMax;
    if(btnOut.disabled!==atMin)btnOut.disabled=atMin;
  }
  function updateMotionRate(now){
    const dt=lastMoveTime?now-lastMoveTime:16.67;
    lastMoveTime=now;
    if(dt>120){
      zoomRate=frameLogZoom;
    }else{
      const inst=frameLogZoom/Math.max(.5,Math.min(4,dt/16.67));
      if((inst>0&&zoomRate<0)||(inst<0&&zoomRate>0))zoomRate=inst;
      else zoomRate=inst>0?Math.max(zoomRate*.6,inst):zoomRate*.4+inst*.6;
    }
    frameLogZoom=0;
  }
  function renderMove(now){
    moveFrame=null;
    if(stepZoom){
      const {from,to,start}=stepZoom;
      const t=paused||reduced.matches?1:Math.min(1,Math.max(0,now-start)/180);
      // Interpolate magnification in log space, even at deep zoom.
      const zoom=t===1?to:from*(to/from)**(1-(1-t)**3);
      updateView(width/2,height/2,0,0,zoom);
      if(t===1)stepZoom=null;
      else moveFrame=requestAnimationFrame(renderMove);
    }
    updateMotionRate(now);
    if(viewDirty){
      if(!draw())showCache();
    }else{
      showCache();
    }
  }
  function requestMove(){
    clearTimeout(refineTimer);clearTimeout(glintTimer);
    moving=true;
    moveFrame??=requestAnimationFrame(renderMove);
    if(worker&&!inFlight&&!stepZoom&&!earlyQueued&&view&&!bestCovering(view)){
      earlyQueued=true;
      queueMicrotask(()=>{
        earlyQueued=false;
        if(!sky.open||!view||!viewDirty||inFlight||stepZoom)return;
        if(KX.fieldGPU?.canRender?.({...view,w:width,h:height}))return;
        if(!bestCovering(view)){
          updateMotionRate(performance.now());
          draw(true);
        }
      });
    }
  }
  function move(x,y,dx,dy,factor=1){
    KX.sound(factor===1?'pan':'zoom',factor>1?1.12:.89);
    stepZoom=null;
    updateView(x,y,dx,dy,clampZoom(view.zoom*factor));
    requestMove();
  }
  function zoomBy(factor){
    KX.sound('zoom',factor>1?1.12:.89);
    const to=clampZoom((stepZoom?.to??view.zoom)*factor);
    stepZoom={from:view.zoom,to,start:performance.now()};
    requestMove();
  }
  let dragged=false;
  function gesture(){
    const [a,b]=pointers.values();
    if(!b)return {...a,gap:1};
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,gap:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
  }
  field.onpointerdown=e=>{
    if(e.button!==0)return;
    field.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    dragged=pointers.size>1;
  };
  field.onpointermove=e=>{
    const x=e.clientX,y=e.clientY;
    if(!paused&&!pointers.size){
      dust.push({x,y,r:Math.random()*5+2,t:time,vx:(Math.random()-.5)*39});
      if(dust.length>80)dust.shift();
    }
    if(!pointers.has(e.pointerId))return;
    const from=gesture();
    const old=pointers.get(e.pointerId);
    if(!dragged&&Math.hypot(x-old.x,y-old.y)<5)return;
    dragged=true;
    pointers.set(e.pointerId,{x,y});
    const to=gesture();
    move(to.x,to.y,to.x-from.x,to.y-from.y,to.gap/from.gap);
  };
  field.onpointerup=e=>{
    pointers.delete(e.pointerId);
  };
  field.onlostpointercapture=e=>pointers.delete(e.pointerId);
  field.addEventListener('wheel',e=>{
    e.preventDefault();
    move(e.clientX,e.clientY,0,0,Math.exp(Math.max(-.5,Math.min(.5,-e.deltaY*.002))));
  },{passive:false});
  btnIn.onclick=()=>zoomBy(1.65);
  btnOut.onclick=()=>zoomBy(1/1.65);
  $('#sky-reset').onclick=()=>change(idx);
  $('#sky-motion').onclick=()=>motion(!paused);
  $('#prev-plate').onclick=()=>change(idx-1);
  $('#next-plate').onclick=()=>change(idx+1);
  // Circular iris aperture with spinning astrolabe rim, spark-to-crystal flight,
  // and dissolving glass dome — sampled at 16 points (down from 41) while heavy
  // fractal compilation/rendering waits until settle() so the iris stays smooth.
  function transit(out){
    KX.sound('sweep');
    closing=out;
    if(reduced.matches||document.hidden){settle();return}
    if(passage.length){
      for(const animation of passage)animation.reverse();
      return;
    }
    sky.classList.add('sky-transit');
    const crystal=$('.crystal');
    const glass=crystal.getClientRects().length>0;
    const rect=(glass?crystal:source)?.getBoundingClientRect();
    const radius=glass?rect.width/2:0;
    const dx=rect?.width?rect.left+rect.width/2-width/2:0;
    const dy=rect?.height?rect.top+rect.height/2-height/2:0;
    const size=Math.min(width,height),edge=Math.hypot(width,height)/2+2;
    const ease=t=>.5-.5*Math.cos(Math.PI*Math.max(0,Math.min(1,t)));
    const dome=$('.sky-glass');
    const iris=[],dial=[],flare=[],lens=[],reflection=[];
    const initial=glass?radius*2/size:.32;
    const star=glass && source?.closest('.minor') && source.querySelector('img').getBoundingClientRect();
    const steps=16;
    for(let i=0;i<=steps;i++){
      const phase=i/steps;
      const t=star?Math.max(0,(phase-.15)/.85):phase;
      const travel=1-ease((t-.09)/.42);
      const x=dx*travel,y=dy*travel;
      const pose=(angle,scale)=>`translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${angle.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
      const bloom=ease((t-.06)/.55),sweep=ease((t-.43)/.47);
      const r=radius+(size*.28-radius)*bloom+(edge-size*.28)*sweep;
      iris.push({clipPath:`circle(${r.toFixed(1)}px at ${(width/2+x).toFixed(1)}px ${(height/2+y).toFixed(1)}px)`});
      dial.push({transform:pose(bloom*65+sweep*35,r/240),opacity:+(1-ease((t-.67)/.22)).toFixed(3)});
      if(star && phase<.2){
        const f=ease(phase/.2);
        const sx=star.left+star.width*.5-width/2,sy=star.top+star.height*.16-height/2;
        const tx=sx+(dx-sx)*f,ty=sy+(dy-sy)*f-Math.sin(Math.PI*f)*star.height*.46;
        flare.push({transform:`translate(${tx.toFixed(1)}px,${ty.toFixed(1)}px) rotate(${(f*135).toFixed(1)}deg) scale(${((.16+f*.34)*size/900).toFixed(3)})`,opacity:+ease(phase/.045).toFixed(3)});
      }else{
        const flash=ease(t/.14);
        flare.push({transform:pose(bloom*90+(star?135:0),flash*size/560),
          opacity:+(flash*(1-ease((t-.14)/.28))).toFixed(3)});
      }
      reflection.push({transform:pose(0,r/200),opacity:+(1-ease((t-.42)/.15)).toFixed(3)});
      const zoom=ease(t/.56),scale=initial+(1.05-initial)*zoom-.05*ease((t-.56)/.44);
      lens.push({transform:pose((glass?-28:-18)*(1-zoom),scale)});
    }
    const play=(target,frames)=>passage.push(target.animate(frames,{
      duration:out?640:820,direction:out?'reverse':'normal',fill:'both'
    }));
    play($('.sky-window'),iris);
    play($('.sky-dial'),dial);
    play($('.sky-flare'),flare);
    play($('.sky-image'),lens);
    if(dome.offsetWidth)play(dome,reflection);
    play($('.sky-dusk'),[{opacity:0},{opacity:.78,offset:.56},{opacity:1}]);
    for(const [selector,from,start] of [['.sky-top','0 -16px',.56],['.sky-zoom','16px 0',.6],['.sky-bottom','0 20px',.64]]){
      play($(selector),[{opacity:0,translate:from},{opacity:0,translate:from,offset:start,easing:'ease-out'},
        {opacity:1,translate:'0 0'}]);
    }
    passage[0].onfinish=settle;
  }
  function settle(){
    sky.classList.remove('sky-transit');
    for(const animation of passage)animation.cancel();
    passage.length=0;
    if(!closing){
      $('#tendrils').style.opacity=0;
      if(view&&!document.hidden){
        KX.fieldGPU?.start(onGPUReady);
        if(openingJob?.request!==request&&(!cached||cached.preview))draw(true,true);
        if(!edges.length){resetEdges();paint();}
      }
      return;
    }
    sky.close();
    document.documentElement.classList.remove('astral-open');
    source?.focus({preventScroll:true});
    if(source?.closest('.hand')&&!source.matches(':focus-visible'))reach(source);
    source=null;
    fading?.cancel();fading=null;
    lastPlate?.remove();lastPlate=null;
    clearTimeout(refineTimer);clearTimeout(glintTimer);cancelAnimationFrame(frame);
    cancelAnimationFrame(moveFrame);moveFrame=stepZoom=null;moving=false;
    stopWorkers();
    KX.fieldGPU?.release?.();
    panning=false;overviews.length=0;shown=null;lastDrawn=null;frameLogZoom=0;zoomRate=0;lastMoveTime=0;viewDirty=false;earlyQueued=false;
    queued=sharp=cached=view=null;inFlight=null;cachedInField=false;
    pointers.clear();edges=[];dust=[];
    field.width=overlay.width=spare.width=cache.width=1;glints=[];
  }
  function stop(){
    if(!sky.open||closing)return;
    stopWarming();
    KX.fieldGPU?.cancel?.(true);openingJob=null;
    // Return goes home even when the link was inside a reading that is now hidden.
    if(!source?.getClientRects().length && document.documentElement.dataset.design==='ink'){
      source=$('.phases');
    }
    transit(true);
  }
  function leave(){
    if(closing)return;
    if(document.documentElement.dataset.design==='ink' && location.hash!=='#home')location.hash='home';
    else stop();
  }
  function open(id){
    if(sky.open){
      if(closing)transit(false);
      return;
    }
    closing=false;
    cancelAnimationFrame(previewFrame);
    document.documentElement.classList.add('astral-open');
    sky.showModal();
    motion(reduced.matches);resize();
    change(Math.max(0,windows.findIndex(w=>w[0]===id)),true);
    // Give the 2D thumbnail a chance to draw before starting the GPU device.
    if(!document.hidden&&navigator.gpu)KX.fieldGPU?.start();
    transit(false);
    // Start GPU/worker refinement on the next frame so the iris starts immediately without stalling.
    requestAnimationFrame(()=>{
      if(!sky.open||closing||!view||document.hidden)return;
      KX.fieldGPU?.start(onGPUReady);
      if(openingJob?.request!==request&&(!cached||cached.preview))draw(true,true);
    });
  }
  $('#sky-return').onclick=leave;
  sky.oncancel=e=>{e.preventDefault();leave()};
  sky.onkeydown=e=>{
    if(e.metaKey||e.ctrlKey||e.altKey)return;
    if(e.key==='ArrowRight')change(idx+1);
    else if(e.key==='ArrowLeft')change(idx-1);
    else if(e.key==='+'||e.key==='=')btnIn.click();
    else if(e.key==='-')btnOut.click();
    else if(e.key==='0')change(idx);
    else return;
    e.preventDefault();
  };
  const openSky=$('#open-sky');
  if(openSky)openSky.onclick=()=>open(KX.fractals.current().id);
  // Fragment navigation can move focus before hashchange, even on a keyboard click.
  document.addEventListener('click',e=>{
    if(sky.open||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
    source=e.target.closest?.('a[href="#fractals"],#open-sky,#try-renderer,#go-next');
  },true);
  document.addEventListener('pointerdown',e=>{
    if(e.target.closest?.('a[href="#fractals"],#open-sky'))KX.fieldGPU?.start();
  },{passive:true});
  window.addEventListener('resize',resize);
  // The compositor can lose the 2D destination as well as the source device.
  // A worker or GPU completion while that canvas is lost cannot restore its pixels.
  field.addEventListener('contextlost',()=>{
    fieldLost=true;
    if(!sky.open)return;
    request++;openingJob=null;
    stopWarming();
    KX.fieldGPU?.cancel?.(true);
  });
  field.addEventListener('contextrestored',()=>{
    fieldLost=false;
    if(!sky.open||closing||!view)return;
    cached=sharp=lastDrawn=shown=null;cachedInField=false;overviews.length=0;
    draw(true,true);
  });
  overlay.addEventListener('contextrestored',()=>{
    if(!sky.open||closing||!view)return;
    g.setTransform(overlayDpi,0,0,overlayDpi,0,0);
    paint();
  });
  reduced.addEventListener('change',()=>{
    if(!sky.open||!reduced.matches)return;
    if(passage.length)settle();
    if(sky.open)motion(true);
  });
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){
      cancelAnimationFrame(frame);
      if(passage.length)settle();
      if(!sky.open)return;
      clearTimeout(refineTimer);clearTimeout(glintTimer);
      cancelAnimationFrame(moveFrame);moveFrame=null;
      if(stepZoom&&view)updateView(width/2,height/2,0,0,stepZoom.to);
      stepZoom=openingJob=null;moving=gpuAgain=false;
      request++;
      stopWarming();
      KX.fieldGPU?.cancel?.(true);
      stopWorkers();inFlight=queued=null;
    }else if(sky.open&&view&&!closing){
      KX.fieldGPU?.start(onGPUReady);
      draw(true,true);
      if(!paused){
        previous=performance.now();
        frame=requestAnimationFrame(animate);
      }
    }
  });
  return {open,stop,reach,renderCrystal,visible:()=>sky.open};
})();
