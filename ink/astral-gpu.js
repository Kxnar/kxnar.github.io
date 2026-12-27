// Everything the shader needs to know about a view, worked out on the CPU in double and fixed point.
// The shader itself only has float32, so it iterates the difference between each pixel and one
// reference orbit (perturbation), restarting on the critical orbit whenever that is nearer (rebasing).
//
// A plan holds, for one fractal and one reference point:
//   orbit   the reference orbit, computed once with 448 fractional bits and extended on demand
//   prefix  a polynomial in the pixel offset that lands every pixel of the view on iteration n at once.
//           It continues from frame to frame while zooming in and steps back through snapshots on the way out
//   table   linear maps over 4, 8, 16... iterations, each with the largest difference it is valid for
function fieldPlan(kind){
  const BITS=448n,S=2**448,TERMS=12,HUGE=2**96,MAX_LIMIT=50000;
  const mandel=kind>=2,fold=kind>=3;
  const J=kind===0?[-.8,.156]:[-.4,.6];
  // The skipped quadratic term, relative to the linear one. A pixel is about 1e-3 of the view.
  const EPS=2**-20;

  function orbit(x,y,cr,ci){
    let re=new Float64Array(1024),im=new Float64Array(1024);
    const o={last:-1,escaped:false,version:0,get re(){return re},get im(){return im},grow(to){
      if(o.escaped||to<=o.last)return;
      if(to>=re.length){
        const size=2**Math.ceil(Math.log2(to+1)),a=new Float64Array(size),b=new Float64Array(size);
        a.set(re);b.set(im);re=a;im=b;
      }
      o.version++;
      while(o.last<to){
        if(o.last>=0){
          const p=x*y;
          const t=((x*x-y*y)>>BITS)+cr;
          y=((kind===4||kind===3&&p<0n?-p:p)>>BITS-1n)+ci;x=t;
        }
        const n=++o.last,u=re[n]=Number(x)/S,v=im[n]=Number(y)/S;
        if(u*u+v*v>=256){o.escaped=true;return}
      }
    }};
    return o;
  }

  let ref,zero,fx,fy,axis;
  function anchor(x,y){
    fx=x;fy=y;axis=kind===3&&y===0n;
    if(mandel)ref=zero=orbit(0n,0n,x,y);
    else{
      const c=J.map(v=>BigInt(v*S));
      ref=orbit(x,y,...c);
      zero=zero||orbit(0n,0n,...c);
    }
    plan.ref=ref;plan.zero=zero;
    snapshots=[];state=null;seen=here=0;builtVersion=-1;
  }

  // The prefix. a[k] is the coefficient of (offset/R)^k at iteration n, for k from 1 to TERMS.
  // Folds are not holomorphic, so they keep a real 2x2 matrix instead and stop before a fold unless the whole reference is real.
  let snapshots=[],state;
  const size=kind===3?5:fold?4:2*TERMS;
  function begin(R){
    const a=new Float64Array(size);
    a[0]=R;if(fold)a[3]=R;if(axis)a[4]=R;
    return {n:mandel?1:0,R,a};
  }
  function rescale(s,R){
    const q=R/s.R,a=s.a.slice();
    if(fold)for(let i=0;i<size;i++)a[i]*=q;
    else for(let k=0,f=q;k<TERMS;k++,f*=q){a[2*k]*=f;a[2*k+1]*=f}
    return {n:s.n,R,a};
  }
  function usable(s){
    const {n,a}=s,u=ref.re[n],v=ref.im[n],z=Math.hypot(u,v);
    if(fold){
      const d=Math.hypot(a[0],a[1],a[2],a[3],a[4]??0);
      return d<=z*EPS&&(axis||kind===4||d<Math.min(Math.abs(u),Math.abs(v)))&&z+d<16;
    }
    let d=0;
    for(let k=0;k<TERMS;k++)d+=Math.abs(a[2*k])+Math.abs(a[2*k+1]);
    const tail=Math.abs(a[size-1])+Math.abs(a[size-2])+Math.abs(a[size-3])+Math.abs(a[size-4]);
    // No pixel may pass the critical point unseen, and the dropped terms must stay far below a pixel.
    return d<=z*.7&&z+d<16&&tail<=2e-6*Math.hypot(a[0],a[1]);
  }
  const next=new Float64Array(size);
  function step(s){
    const {n,a,R}=s,u=2*ref.re[n],v=2*ref.im[n];
    if(axis){
      // On the real axis the Burning Ship stays real. The two half-planes have
      // different vertical derivatives because the fold takes |2*x*y|.
      a[0]=u*a[0]+R;
      a[3]=Math.abs(u*a[3])+R;
      a[4]=R-Math.abs(u*a[4]);
    }else if(fold){
      const sign=kind===4||u*v<0?-1:1;
      const p=u*a[0]-v*a[2]+R,q=u*a[1]-v*a[3];
      a[2]=sign*(v*a[0]+u*a[2]);a[3]=sign*(v*a[1]+u*a[3])+R;
      a[0]=p;a[1]=q;
    }else{
      for(let k=0;k<TERMS;k++){
        let x=u*a[2*k]-v*a[2*k+1],y=u*a[2*k+1]+v*a[2*k];
        // Squares of the series, each pair counted twice.
        for(let i=0,j=k-1;i<=j;i++,j--){
          const p=a[2*i],q=a[2*i+1],r=a[2*j],t=a[2*j+1],w=i===j?1:2;
          x+=w*(p*r-q*t);y+=w*(p*t+q*r);
        }
        next[2*k]=x;next[2*k+1]=y;
      }
      a.set(next);
      if(mandel)a[0]+=R;
    }
    s.n++;
  }
  function prefix(R){
    let s=null;
    if(state){
      s=rescale(state,R);
      while(s&&!usable(s)){
        const back=snapshots.pop();
        s=back?rescale(back,R):null;
      }
    }
    s=s||begin(R);
    ref.grow(s.n+2);
    // Extend while the following state would still be usable.
    let good=s,mark=snapshots.length?snapshots[snapshots.length-1].n:s.n;
    if(usable(s))while(good.n<MAX_LIMIT){
      if(good.n+2>=ref.last){
        ref.grow(ref.last+256);
        if(good.n+2>=ref.last)break;
      }
      const t={n:good.n,R,a:good.a.slice()};
      step(t);
      if(!usable(t))break;
      if(t.n>=mark+48){
        // An attracting cycle can keep the entire view inside the prefix forever.
        // Stop extending it once both the reference and the series repeat.
        const prev=snapshots.at(-1);
        if(prev&&prev.R===R&&ref.re[mark]===ref.re[t.n]&&ref.im[mark]===ref.im[t.n]&&
           t.a.every((v,k)=>v===prev.a[k]))break;
        snapshots.push({n:t.n,R,a:t.a.slice()});mark=t.n;
      }
      good=t;
    }
    state=good;
    return good;
  }

  // Skip table over the critical orbit. Entry (level,j) advances 2^level iterations from m=1+j*2^level.
  // Layout in vec4 units, the same as on the GPU: matrices A and B by rows, then the radius.
  let table,tableVersion=0,cap=0,builtDC=-1,builtVersion=-1,top=1;
  const slot=(level,j)=>12*((cap>>1)-(cap>>(level-1))+j);
  function skips(dc){
    // Radii depend on the largest pixel offset. While zooming in, a table made for a wider view remains conservative.
    const bound=mandel?2**Math.ceil(Math.log2(dc)):0;
    if(builtVersion===zero.version&&bound<=builtDC&&bound*256>=builtDC)return false;
    const usableEnd=zero.escaped?zero.last-1:zero.last;
    const need=2**Math.ceil(Math.log2(Math.max(1024,zero.last+2)));
    if(need!==cap){cap=need;table=new Float32Array(8*cap)}
    builtVersion=zero.version;builtDC=bound;top=1;tableVersion++;
    const {re,im}=zero;
    const count=(usableEnd-1)>>2;
    for(let j=0;j<count;j++){
      let a=1,b=0,c=0,d=1,p=0,q=0,r=0,s=0,rad=Infinity;
      for(let i=0;i<4;i++){
        const m=1+4*j+i,x=re[m],y=im[m],u=2*x,v=2*y;
        const na=Math.hypot(a,c),nb=Math.hypot(p,q,r,s);
        let own=EPS*Math.hypot(x,y);
        if(kind===3)own=Math.min(own,.5*Math.min(Math.abs(x),Math.abs(y)));
        rad=Math.min(rad,(own-nb*bound)/na);
        const sg=kind===4||kind===3&&u*v<0?-1:1;
        const a1=u*a-v*c,b1=u*b-v*d,p1=u*p-v*r+1,q1=u*q-v*s;
        c=sg*(v*a+u*c);d=sg*(v*b+u*d);r=sg*(v*p+u*r);s=sg*(v*q+u*s)+1;
        a=a1;b=b1;p=p1;q=q1;
      }
      const o=slot(2,j);
      table[o]=a;table[o+1]=b;table[o+2]=c;table[o+3]=d;
      table[o+4]=p;table[o+5]=q;table[o+6]=r;table[o+7]=s;table[o+8]=Math.max(0,rad);
    }
    if(count)top=2;
    for(let level=3,m=count>>1;m>0;level++,m>>=1){
      let any=false;
      for(let j=0;j<m;j++){
        const x=slot(level-1,2*j),y=x+12,o=slot(level,j);
        const a=table[x],b=table[x+1],c=table[x+2],d=table[x+3],p=table[x+4],q=table[x+5],r=table[x+6],s=table[x+7];
        const e=table[y],f=table[y+1],g=table[y+2],h=table[y+3];
        const na=Math.hypot(a,c),nb=Math.hypot(p,q,r,s);
        let rad=Math.min(table[x+8],(table[y+8]-nb*bound)/na);
        table[o]=e*a+f*c;table[o+1]=e*b+f*d;table[o+2]=g*a+h*c;table[o+3]=g*b+h*d;
        table[o+4]=e*p+f*r+table[y+4];table[o+5]=e*q+f*s+table[y+5];
        table[o+6]=g*p+h*r+table[y+6];table[o+7]=g*q+h*s+table[y+7];
        if(!(rad>0)||Math.hypot(table[o],table[o+2])>HUGE||Math.hypot(table[o+4],table[o+5],table[o+6],table[o+7])>HUGE)rad=0;
        table[o+8]=rad;
        any=any||rad>0;
      }
      if(!any)break;
      top=level;
    }
    return true;
  }

  // Follow one pixel in doubles, the way the shader will. Returns the smooth count, or -1 when it
  // settles on a cycle, or -2 when neither happened by the limit. trace.steps counts the work.
  function trace(s,ox,oy,limit){
    const {a,n:start,R}=s,tx=ox/R,ty=oy/R;
    let x=0,y=0,m=start,n=start,o=ref,re=o.re,im=o.im,last=o.last,steps=0;
    if(axis){x=a[0]*tx;y=(ty<0?a[4]:a[3])*ty}
    else if(fold){x=a[0]*tx+a[1]*ty;y=a[2]*tx+a[3]*ty}
    else for(let k=TERMS-1;k>=0;k--){
      const u=x+a[2*k],v=y+a[2*k+1];
      x=u*tx-v*ty;y=u*ty+v*tx;
    }
    const cx=mandel?ox:0,cy=mandel?oy:0;
    let sx=9,sy=9,mark=8,turns=0,zx=9,zy=9,wx=0,wy=0,look=start+256;
    for(;;){
      if(n>=limit){trace.steps=steps;return -2}
      // The shader restarts at the end of an orbit that has not escaped. That is only right once the
      // pixel has left it, so make sure the orbit is long enough for the probes.
      if(m===last&&!o.escaped&&x*x+y*y<1e-4&&last<MAX_LIMIT){
        o.grow(Math.min(MAX_LIMIT,last*2));
        re=o.re;im=o.im;last=o.last;
      }
      if(m<last){
        const u=re[m],v=im[m],q=2*(u*y+v*x+x*y);
        const t=(2*u+x)*x-(2*v+y)*y+cx;
        if(kind<3)y=q+cy;
        else if(kind===4)y=cy-q;
        else{
          const p=2*u*v,w=p<0?-q:q;
          y=Math.max(w,-2*Math.abs(p)-w)+cy;
        }
        x=t;m++;n++;steps++;
      }
      const u=re[m],v=im[m],px=u+x,py=v+y,r=px*px+py*py;
      if(r>=256){trace.steps=steps;return n+1-Math.log2(.5*Math.log(r))}
      if(r<=x*x+y*y||m===last){
        if(m===last&&!o.escaped&&x*x+y*y<1e-4&&last<MAX_LIMIT)continue;
        x=px;y=py;m=0;
        if(o!==zero){o=zero;re=o.re;im=o.im;last=o.last}
        if((x-sx)*(x-sx)+(y-sy)*(y-sy)<=2**-40*r){trace.steps=steps;return -1}
        if(++turns===mark){sx=x;sy=y;mark*=2}
        if(r<1e-9&&top>1){
          // Take the first step, then the longest skips allowed.
          const t=x*x-y*y+cx,q=2*x*y;
          y=(kind===4?-q:kind===3?Math.abs(q):q)+cy;x=t;
          m=1;n++;steps++;
          for(let level=top;level>=2&&n<limit;){
            const k=m-1,e=slot(level,k>>level);
            if(k&((1<<level)-1)||k+(1<<level)>=last||!(Math.sqrt(x*x+y*y)<table[e+8])){level--;continue}
            const p=table[e]*x+table[e+1]*y+table[e+4]*cx+table[e+5]*cy;
            y=table[e+2]*x+table[e+3]*y+table[e+6]*cx+table[e+7]*cy;x=p;
            m+=1<<level;n+=1<<level;steps+=2;
          }
        }
      }else if((n&63)===0&&n>=start+256){
        if((u-zx)**2+(v-zy)**2<2**-40&&(x-wx)**2+(y-wy)**2<2**-40*(x*x+y*y)){trace.steps=steps;return -1}
        if(n>=look){zx=u;zy=v;wx=x;wy=y;look=n+n-start}
      }
    }
  }

  // The iteration limit follows a 32x18 grid of escape counts, as set out in experiments/shade-reference.cjs.
  // A probe costs up to a tenth of a millisecond, so each call renews only as many as fit in the budget.
  // While the view moves the grid is a mixture of recent views, and may raise the limit but not lower it.
  const GRID=576,probes=new Float64Array(GRID),costs=new Float64Array(GRID);
  let seen=0,cursor=0,limit=0,here=0,atX,atY,atStep=0,atWidth,atHeight;
  function survey(s,w,h,step,ox,oy,budget){
    // The long side can change without changing the distance between pixels.
    if(w!==atWidth||h!==atHeight){
      seen=here=0;
      atWidth=w;atHeight=h;
    }
    if(!(step<atStep*4&&step>atStep/4))seen=0;
    if(step!==atStep||ox!==atX||oy!==atY)here=0;
    atStep=step;atX=ox;atY=oy;
    if(!seen){probes.fill(NaN);limit=0}
    const cap=Math.min(MAX_LIMIT,Math.max(s.n+4096,limit*4)),t=performance.now(),least=seen?0:64;
    let done=0;
    for(;here+done<GRID;done++){
      if(done>=least&&!(done&3)&&performance.now()-t>budget)break;
      cursor=(cursor+187)%GRID;
      const x=((cursor%32+.5)/32-.5)*w*step+ox,y=(((cursor>>5)+.5)/18-.5)*h*step+oy;
      probes[cursor]=trace(s,x,y,cap);costs[cursor]=trace.steps;
    }
    seen=Math.min(GRID,seen+done);here+=done;
    let work=0,known=0;
    const escaped=[];
    for(let i=0;i<GRID;i++)if(probes[i]===probes[i]){
      work+=costs[i];known++;
      if(probes[i]>=0)escaped.push(probes[i]);
    }
    escaped.sort((a,b)=>a-b);
    const want=Math.max(200,4*(escaped[Math.floor(.99*escaped.length)]||0));
    const next=Math.min(MAX_LIMIT,Math.ceil(2**(Math.ceil(2*Math.log2(want))/2)));
    if(next>limit||here===GRID&&2*next<limit)limit=next;
    return {limit,work:work/known,complete:here===GRID};
  }
  const plan={kind,mandel,fold,TERMS,anchor,prefix,skips,trace,slot,survey,
    get fx(){return fx},get fy(){return fy},get table(){return table},get tableVersion(){return tableVersion},get cap(){return cap},get top(){return top}};
  return plan;
}

// Render escape-time and Newton fields into a canvas the viewer can composite
// directly. Point-density fields and deep Newton views stay on the CPU.
window.KX = window.KX || {};
KX.fieldGPU=(()=>{
  const ids=['dendrite','julia','mandelbrot','burning-ship','tricorn','newton'];
  const NEWTON=5,ROW=1024,SLOTS=17,ROUND=32;
  const canvas=()=>document.createElement('canvas');
  let backend,starting=false,attempt=0,waiters=[],startPromise;

  // One source in WGSL, translated to GLSL below. Kept to the subset where that is a matter of spelling.
  // u[0] width, height, iteration limit, 1 when differences can leave the float32 range
  // u[1] pixel to series variable: scale, offset x, offset y
  // u[2] centre and pixel step in the plane, for the grain only
  // u[3] series radius as mantissa and exponent, exponent of the coefficients, iteration they land on
  // u[4] last index and offset of the reference orbit, the same for the critical orbit
  // u[5] offset and capacity of the skip table, its highest level, 1 when both orbits are one
  // u[6..10] palette, u[11..16] series coefficients or, for folds, a 2x2 matrix
  const shared=`
    fn p2(e:i32)->f32{return bitcast<f32>((clamp(e,-127,127)+127)<<23u);}
    fn ex(v:vec2f)->i32{return ((bitcast<i32>(max(abs(v.x),abs(v.y)))>>23u)&255)-127;}
    fn mul(a:vec2f,b:vec2f)->vec2f{return vec2f(a.x*b.x-a.y*b.y,a.x*b.y+a.y*b.x);}
    fn mat(m:vec4f,v:vec2f)->vec2f{return vec2f(m.x*v.x+m.y*v.y,m.z*v.x+m.w*v.y);}
    // The grain follows the pixel, so tiles, strips and CPU frames line up.
    fn paint(pixel:vec2f,shade:f32,level:f32,tint:vec3f)->vec3f{
      var p:vec2f=u[2].xy+(pixel-u[0].xy*0.5)*u[2].z;
      var value:f32=4.0*clamp(shade,0.0,1.0);
      var color:vec3f=mix(u[6].rgb,u[7].rgb,min(value,1.0));
      color=mix(color,u[8].rgb,clamp(value-1.0,0.0,1.0));
      color=mix(color,u[9].rgb,clamp(value-2.0,0.0,1.0));
      color=mix(color,u[10].rgb,max(value-3.0,0.0));
      var grain:f32=fract(52.982*fract(dot(pixel,vec2f(0.06711,0.005837))));
      var base:f32=2.0+10.0*grain+3.0*sin(p.x*7.0+sin(p.y*8.0+p.x));
      return (vec3f(base,base+3.0,base+10.0)+color*level*tint)/255.0;
    }
  `;
  const newton=`
    fn field(pixel:vec2f)->vec3f{
      var z:vec2f=u[2].xy+(pixel-u[0].xy*0.5)*u[2].z;
      var tint:vec3f=vec3f(1.0);
      var n:f32=0.0;
      for(;n<39.0;n+=1.0){
        var sq:vec2f=mul(z,z);
        var d2:f32=dot(sq,sq);
        if(d2==0.0){return paint(pixel,0.0,0.0,vec3f(0.0));}
        var delta:vec2f=(vec2f(sq.x,-sq.y)/d2-z)/3.0;
        z+=delta;
        if(dot(delta,delta)<1e-9){break;}
      }
      var cube:vec2f=mul(mul(z,z),z)-vec2f(1.0,0.0);
      if(!(dot(cube,cube)<1e-6)){return paint(pixel,0.0,0.0,vec3f(0.0));}
      if(z.x<=0.0){
        if(z.y>0.0){tint.y=0.47;}else{tint.z=1.75;}
      }
      return paint(pixel,0.5+0.5*cos(n*1.33),min(1.0,(n+1.0)*0.084),tint);
    }
  `;
  // dz -> (2Z+dz)dz, then conjugated or folded. The scaled form takes Z times 2^100 and dz times 2^-e,
  // and returns a result times 2^(100-e).
  const steps={
    quadratic:`
      fn adv(Z:vec2f,d:vec2f)->vec2f{return mul(2.0*Z+d,d);}
      fn advx(Z:vec4f,d:vec2f,e:i32)->vec2f{return mul(2.0*Z.zw+d*p2(e+100),d);}`,
    tricorn:`
      fn adv(Z:vec2f,d:vec2f)->vec2f{return mul(2.0*Z+d,d)*vec2f(1.0,-1.0);}
      fn advx(Z:vec4f,d:vec2f,e:i32)->vec2f{return mul(2.0*Z.zw+d*p2(e+100),d)*vec2f(1.0,-1.0);}`,
    'burning-ship':`
      fn adv(Z:vec2f,d:vec2f)->vec2f{
        // |p+q|-|p|, written so that a small q survives.
        var r:vec2f=mul(2.0*Z+d,d);
        var p:f32=2.0*Z.x*Z.y;
        var q:f32=r.y;
        if(p<0.0){q=-q;}
        return vec2f(r.x,max(q,-2.0*abs(p)-q));
      }
      fn advx(Z:vec4f,d:vec2f,e:i32)->vec2f{
        var h:vec2f=d*p2(e+100);
        var r:vec2f=mul(2.0*Z.zw+h,d);
        var s:f32=1.0;
        if((Z.z<0.0)!=(Z.w<0.0)){s=-1.0;}
        // A sign flips only when the difference exceeds that component, which keeps the product finite.
        var fx:bool=abs(Z.z)<abs(h.x)&&(Z.z<0.0)!=(Z.z+h.x<0.0);
        var fy:bool=abs(Z.w)<abs(h.y)&&(Z.w<0.0)!=(Z.w+h.y<0.0);
        // On the axis itself even a difference too small for h decides the side.
        if(Z.z==0.0){fx=d.x<0.0;}
        if(Z.w==0.0){fy=d.y<0.0;}
        if(fx==fy){r.y=s*r.y;}
        else{
          var p:f32=Z.z*p2(-100-e)*Z.y;
          if(fy){p=Z.x*(Z.w*p2(-100-e));}
          r.y=-s*r.y-2.0*abs(2.0*p*p2(50)*p2(50));
        }
        return r;
      }`
  };
  const escape=(id,fold,mandel)=>`
    ${steps[id]||steps.quadratic}
    // Sum of a*2^ea and b*2^eb, normalised: mantissa, exponent.
    fn sum(a:vec2f,ea:i32,b:vec2f,eb:i32)->vec3f{
      var ka:i32=ex(a);var kb:i32=ex(b);
      var p:vec2f=a*p2(-ka);var q:vec2f=b*p2(-kb);
      ka+=ea;kb+=eb;
      if(dot(p,p)<0.5){return vec3f(q,f32(kb));}
      if(dot(q,q)<0.5){return vec3f(p,f32(ka));}
      if(ka>=kb){return vec3f(p+q*p2(kb-ka),f32(ka));}
      return vec3f(q+p*p2(ka-kb),f32(kb));
    }
    fn slot(level:i32,k:i32)->i32{
      var cap:i32=i32(u[5].y);
      return i32(u[5].x)+3*((cap>>1u)-(cap>>u32(level-1))+(k>>u32(level)));
    }
    // One pixel on its way. Its difference from the orbit at index i is d, or d*2^e while far is set.
    var<private> d:vec2f;var<private> e:i32;var<private> far:bool;
    var<private> cm:vec2f;var<private> dc:vec2f;
    // i counts within the current orbit up to end. The iteration is i+off.
    var<private> i:i32;var<private> off:i32;var<private> end:i32;var<private> home:bool;
    // Set after restarting next to the critical orbit, where the skip table applies.
    var<private> near:bool;
    // Cycle tests: a restart against later ones, and one step against every later round.
    var<private> kept:vec2f;var<private> keptE:i32;var<private> turn:i32;var<private> mark:i32;
    var<private> seenZ:vec2f;var<private> seenD:vec2f;var<private> look:i32;
    // The smooth escape count in two parts, to keep its fraction exact. -9 when the pixel does not escape.
    var<private> result:vec2f;

    fn begin(t:vec2f)->bool{
      e=i32(u[3].z);
      ${fold?'d=mat(u[11],t);':'d=vec2f(0.0);'+
        Array.from({length:12},(_,i)=>11-i).map(k=>`d=mul(d+u[${11+(k>>1)}].${k%2?'zw':'xy'},t);`).join('')}
      ${id==='burning-ship'?'if(u[12].y>0.0&&t.y<0.0){d.y=u[12].x*t.y;}':''}
      cm=${mandel?'t*u[3].x':'vec2f(0.0)'};dc=cm*p2(i32(u[3].y));
      far=u[0].w>0.0&&e< -40;
      if(!far){d*=p2(e);}
      i=i32(u[4].y)+i32(u[3].w);off=-i32(u[4].y);end=i32(u[4].y)+i32(u[4].x);
      home=u[5].w>0.0;near=false;
      kept=vec2f(9.0);keptE=0;turn=0;mark=8;
      seenZ=vec2f(9.0);seenD=vec2f(9.0);look=i+off+128;
      result=vec2f(-9.0,0.0);
      return true;
    }
    // Continue on the critical orbit from its start.
    fn restart()->bool{
      off+=i-i32(u[4].w);i=i32(u[4].w);end=i+i32(u[4].z);home=true;
      return true;
    }
    // Differences below the float32 range carry their own exponent until they have grown.
    fn creep(){
      var ce:i32=i32(u[3].y);
      var limit:i32=i32(u[0].z);
      for(var step:i32=0;step<64;step++){
        var k:i32=ex(d);
        d*=p2(-k);e+=k;
        if(e> -40){d*=p2(e);far=false;return;}
        if(i+off>=limit){return;}
        var L:i32=1;
        if(home&&i>0){
          for(L=i32(u[5].z);L>1;L--){
            if(((i-1)&((1<<u32(L))-1))==0&&i-1+(1<<u32(L))<end&&p2(e+2)<at(slot(L,i-1)+2).x){break;}
          }
        }
        var s:vec3f;
        if(L>1){
          k=slot(L,i-1);
          s=sum(mat(at(k),d),e,mat(at(k+1),cm),ce);
          i+=1<<u32(L);
        }else{
          s=sum(advx(at(i),d,e),e-100,cm,ce);
          i++;
        }
        d=s.xy;e=i32(s.z);
        var Z:vec4f=at(i);
        var h:vec2f=d*p2(e+100);
        var z:vec2f=Z.zw+h;
        if(i==end||max(abs(z.x),abs(z.y))<=max(abs(h.x),abs(h.y))){
          var r:f32=dot(Z.xy,Z.xy);
          if(r>=256.0){result=vec2f(f32(i+off),1.0-log2(0.5*log(r)));return;}
          if(Z.z!=0.0||Z.w!=0.0){d=z;e=-100;}
          restart();
          k=ex(d);d*=p2(-k);e+=k;
          h=d-kept;
          if(e==keptE&&dot(h,h)<1e-12){off=limit;return;}
          turn++;
          if(turn==mark){kept=d;keptE=e;mark*=2;}
        }
      }
    }
    // Take the longest skips allowed from the start of the critical orbit, after the first step.
    fn leap(){
      d=adv(vec2f(0.0),d)+dc;i++;
      for(var L:i32=i32(u[5].z);L>1;){
        var k:i32=i-1;
        if((k&((1<<u32(L))-1))==0&&k+(1<<u32(L))<end){
          k=slot(L,k);
          if(length(d)<at(k+2).x){
            d=mat(at(k),d)+mat(at(k+1),dc);
            i+=1<<u32(L);
            continue;
          }
        }
        L--;
      }
    }
    ${id==='burning-ship'?`
    // In a wide view c itself is resolved to a small fraction of a pixel.
    // After perturbation has lost its advantage, avoid orbit fetches and
    // restarts by carrying the actual pixel orbit through its long tail.
    fn tail(limit:i32)->bool{
      var z:vec2f=at(i).xy+d;
      var c:vec2f=at(1).xy+dc;
      off+=i;i=0;
      for(var step:i32=0;step<64;step++){
        z=vec2f(z.x*z.x-z.y*z.y,abs(2.0*z.x*z.y))+c;
        off++;
        var r:f32=dot(z,z);
        if(r>=256.0){
          if(off<limit){result=vec2f(f32(off),1.0-log2(0.5*log(r)));}
          return false;
        }
      }
      // A repeated float32 state will follow the same orbit indefinitely.
      // The negative checkpoint distinguishes the direct orbit from perturbation.
      if(look<0&&z.x==seenZ.x&&z.y==seenZ.y){return false;}
      if(off>=-look){seenZ=z;look=-2*off;}
      d=z;
      return off<limit;
    }`:''}
    // Up to a round of steps. False once the result is known.
    fn advance()->bool{
      var limit:i32=i32(u[0].z);
      ${id==='burning-ship'?'if(u[2].z>0.000015&&i+off>=64){return tail(limit);}':''}
      if(far){creep();return result.x< -8.0&&i+off<limit;}
      if(near){near=false;leap();}
      var Z:vec2f=at(i).xy;
      var r:f32=0.0;
      for(var step:i32=0;step<${ROUND};step++){
        d=adv(Z,d)${mandel?'+dc':''};
        i++;
        Z=at(i).xy;
        var z:vec2f=Z+d;
        r=dot(z,z);
        if(r>=256.0){break;}
        if(r<=dot(d,d)||i>=end){
          d=z;Z=vec2f(0.0);
          restart();
          if(r<1e-9){break;}
        }
      }
      if(i+off>=limit){return false;}
      if(r>=256.0){result=vec2f(f32(i+off),1.0-log2(0.5*log(r)));return false;}
      if(r<1e-9&&home&&i==i32(u[4].w)){
        var k:i32=ex(d);
        var h:vec2f=d*p2(-k)-kept;
        if(k==keptE&&dot(h,h)<1e-12){return false;}
        turn++;
        if(turn==mark){kept=d*p2(-k);keptE=k;mark*=2;}
        if(u[0].w>0.0&&k< -40){far=true;e=0;}else{near=u[5].z>1.0;}
        return true;
      }
      seenZ-=Z;seenD-=d;
      if(dot(seenZ,seenZ)<1e-12&&dot(seenD,seenD)<1e-12*dot(d,d)){return false;}
      seenZ+=Z;seenD+=d;
      if(i+off>=look){seenZ=Z;seenD=d;look+=look-i32(u[3].w);}
      return true;
    }
    // Where a pixel lies in the variable of the series.
    fn place(pixel:vec2f)->vec2f{return (pixel-u[0].xy*0.5)*u[1].x+u[1].yz;}
    fn field(pixel:vec2f)->vec2f{
      begin(place(pixel));
      for(;advance();){}
      return result;
    }
  `;
  // Second pass: colour from the count and its change per pixel. The rules are in experiments/shade-reference.cjs.
  const shading=`
    fn fade(slope:f32,frequency:f32)->f32{return exp(-0.175*slope*slope*frequency*frequency);}
    fn change(c:vec2f,n:vec2f)->f32{
      if(n.x< -8.0){return 40.0;}
      return min(40.0,abs((n.x-c.x)+(n.y-c.y)));
    }
    fn field(pixel:vec2f)->vec3f{
      var c:vec2f=counted(pixel);
      if(c.x< -8.0){return paint(pixel,0.0,0.0,vec3f(0.0));}
      var slope:f32=0.0;var sides:f32=0.0;
      if(pixel.x>0.0){slope+=change(c,counted(pixel-vec2f(1.0,0.0)));sides+=1.0;}
      if(pixel.y>0.0){slope+=change(c,counted(pixel-vec2f(0.0,1.0)));sides+=1.0;}
      if(pixel.x+1.0<u[0].x){slope+=change(c,counted(pixel+vec2f(1.0,0.0)));sides+=1.0;}
      if(pixel.y+1.0<u[0].y){slope+=change(c,counted(pixel+vec2f(0.0,1.0)));sides+=1.0;}
      slope/=max(1.0,sides);
      var n:f32=max(0.0,c.x+c.y);
      var root:f32=sqrt(max(0.01,n));
      var angle:f32=2.82*root-0.18;
      var slow:f32=1.41/root;
      // Only the parity and the fraction of the count matter to the fast waves.
      var phase:f32=3.14159265*(c.x-2.0*floor(c.x*0.5)+c.y);
      var line:f32=0.5+0.5*cos(phase);
      line*=line;var l4:f32=line*line;line*=l4*l4*l4;
      var sharp:f32=fade(slope,3.14159265);
      var value:f32=0.4+0.34*cos(angle)*fade(slope,slow)+0.17*cos(2.8*angle)*fade(slope,2.8*slow)
        +0.085*cos(2.0*phase)*fade(slope,6.2831853)+0.23*(line*sharp+0.14945*(1.0-sharp));
      return paint(pixel,value,(1.0-exp(-0.135*n))*(1.0-0.75*(1.0-fade(slope*u[6].w,0.55))),vec3f(1.0));
    }
  `;
  // Pixels of one neighbourhood can need very different numbers of steps. In a compute pass every lane that
  // has finished takes the next pixel, in blocks of 8x8, instead of waiting for the others.
  const queue=`
    @group(0) @binding(2) var<storage,read_write> taken:atomic<u32>;
    @group(0) @binding(3) var counts:texture_storage_2d<rg32float,write>;
    @compute @workgroup_size(64) fn compute(@builtin(global_invocation_id) id:vec3u,@builtin(num_workgroups) groups:vec3u){
      let wide=(u32(u[0].x)+7u)/8u;
      let total=u32(u[2].w);
      let size=vec2u(u[0].xy);
      var pixel=vec2u(0u);
      var busy=false;
      // When all lanes start with scaled deltas they take the same long skips.
      // Keep those neighbours together instead of mixing different orbit phases.
      var own=id.x;
      let scaled=u[0].w>0.0&&u[3].z< -40.0;
      loop{
        if(!busy){
          var k=own;
          if(scaled){own+=64u*groups.x;}
          else{k=atomicAdd(&taken,1u);}
          if(k>=total){break;}
          let block=k>>6u;
          pixel=vec2u((block%wide)*8u+(k&7u),u32(u[1].w)+(block/wide)*8u+((k>>3u)&7u));
          if(any(pixel>=size)){continue;}
          begin(place(vec2f(pixel)));
          busy=true;
        }
        if(!advance()){
          textureStore(counts,pixel,vec4f(result,0.0,1.0));
          busy=false;
        }
      }
    }
  `;
  const body=id=>shared+(id==='newton'?newton:id==='shade'?shading:escape(id,id==='burning-ship'||id==='tricorn',id!=='julia'&&id!=='dendrite'));
  // Both Julia sets share a program.
  const programId=id=>id==='dendrite'?'julia':id;
  const glsl=text=>text
    .replace(/fn (\w+)\(([^)]*)\)(?:->(\w+))?\{/g,(_,name,args,type='void')=>
      `${type} ${name}(${args.replace(/(\w+):(\w+)/g,'$2 $1')}){`)
    .replace(/var(?:<private>)? (\w+):(\w+)/g,'$2 $1')
    .replaceAll('bitcast<f32>','intBitsToFloat').replaceAll('bitcast<i32>','floatBitsToInt')
    .replace(/\bvec(\d)f\b/g,'vec$1').replace(/\bi32\b/g,'int').replace(/\bu32\b/g,'uint').replace(/\bf32\b/g,'float');

  async function webgpu(){
    const warm=KX.gpuWarm;KX.gpuWarm=null;
    let device=warm?await warm:null;
    if(warm&&!device)return;
    if(!device){
      const adapter=await navigator.gpu?.requestAdapter();
      if(!adapter)return;
      device=await adapter.requestDevice();
    }
    const target=canvas(),ctx=target.getContext('webgpu');
    const format=navigator.gpu.getPreferredCanvasFormat();
    ctx.configure({device,format,alphaMode:'opaque',
      usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC|GPUTextureUsage.COPY_DST});
    const uniform=device.createBuffer({size:16*SLOTS,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
    const layout=device.createBindGroupLayout({entries:[
      {binding:0,visibility:GPUShaderStage.FRAGMENT,buffer:{}},
      {binding:1,visibility:GPUShaderStage.FRAGMENT,buffer:{type:'read-only-storage'}}
    ]});
    const countLayout=device.createBindGroupLayout({entries:[
      {binding:0,visibility:GPUShaderStage.COMPUTE,buffer:{}},
      {binding:1,visibility:GPUShaderStage.COMPUTE,buffer:{type:'read-only-storage'}},
      {binding:2,visibility:GPUShaderStage.COMPUTE,buffer:{type:'storage'}},
      {binding:3,visibility:GPUShaderStage.COMPUTE,storageTexture:{format:'rg32float'}}
    ]});
    const shadeLayout=device.createBindGroupLayout({entries:[
      {binding:0,visibility:GPUShaderStage.FRAGMENT,buffer:{}},
      {binding:1,visibility:GPUShaderStage.FRAGMENT,texture:{sampleType:'unfilterable-float'}}
    ]});
    const pipelines={};
    function prepare(id){
      return pipelines[id]||(pipelines[id]=(async()=>{
        const direct=id==='newton'||id==='shade';
        const module=device.createShaderModule({code:`
          @group(0) @binding(0) var<uniform> u:array<vec4f,${SLOTS}>;
          ${id==='shade'?`@group(0) @binding(1) var counts:texture_2d<f32>;
          fn counted(p:vec2f)->vec2f{return textureLoad(counts,vec2i(p),0).xy;}`:
          `@group(0) @binding(1) var<storage,read> data:array<vec4f>;
          fn at(i:i32)->vec4f{return data[i];}`}
          ${body(id)}
          ${direct?'':queue}
          @vertex fn vertex(@builtin(vertex_index) i:u32)->@builtin(position) vec4f{
            return vec4f(f32((i<<1u)&2u)*2.0-1.0,f32(i&2u)*2.0-1.0,0.0,1.0);
          }
          ${direct?`@fragment fn fragment(@builtin(position) pos:vec4f)->@location(0) vec4f{
            return vec4f(field(floor(pos.xy)),1.0);
          }`:''}`});
        const pipeline=await(direct?device.createRenderPipelineAsync({
          layout:device.createPipelineLayout({bindGroupLayouts:[id==='shade'?shadeLayout:layout]}),
          vertex:{module,entryPoint:'vertex'},
          fragment:{module,entryPoint:'fragment',targets:[{format}]}
        }):device.createComputePipelineAsync({
          layout:device.createPipelineLayout({bindGroupLayouts:[countLayout]}),
          compute:{module,entryPoint:'compute'}
        }));
        pipelines[id].ready=pipeline;
      })());
    }
    // The next pixel nobody has taken yet.
    const taken=device.createBuffer({size:4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
    let storage,group,counts,shadeGroup,countGroup;
    function reserve(size){
      storage?.destroy();
      storage=device.createBuffer({size,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
      group=device.createBindGroup({layout,entries:[{binding:0,resource:{buffer:uniform}},{binding:1,resource:{buffer:storage}}]});
      countGroup=null;
    }
    reserve(16*ROW);
    device.lost.then(()=>fail(target));
    device.onuncapturederror=()=>fail(target);
    function pass(encoder,id,bind){
      const p=encoder.beginRenderPass({colorAttachments:[{view:ctx.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store'}]});
      p.setPipeline(pipelines[id].ready);p.setBindGroup(0,bind);p.draw(3);p.end();
    }
    // One minute of reuse for the last opening. Keep at most 8 MiB of
    // ordinary bytes, never a live GPU texture or a synchronous canvas read.
    let saved,expiry,staging;
    function cancel(){
      staging?.destroy();
      staging=null;
    }
    function save(job){
      const stride=Math.ceil(job.w/64)*256,size=stride*job.h;
      if(size>8*1024*1024)return;
      cancel();
      const buffer=staging=device.createBuffer({size,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});
      const encoder=device.createCommandEncoder();
      encoder.copyTextureToBuffer({texture:ctx.getCurrentTexture()},{buffer,bytesPerRow:stride},[job.w,job.h]);
      device.queue.submit([encoder.finish()]);
      buffer.mapAsync(GPUMapMode.READ).then(()=>{
        if(staging!==buffer)return;
        saved={job,stride,bytes:buffer.getMappedRange().slice(0)};
        clearTimeout(expiry);
        expiry=setTimeout(()=>{saved=null},60000);
      }).catch(()=>{}).finally(()=>{if(staging===buffer)cancel()});
    }
    function restore(job){
      const last=saved?.job;
      if(!last||job.id!==last.id||job.w!==last.w||job.h!==last.h||job.span!==last.span||
         job.cx!==last.cx||job.cy!==last.cy||job.fx!==undefined||last.fx!==undefined)return false;
      device.queue.writeTexture({texture:ctx.getCurrentTexture()},saved.bytes,{bytesPerRow:saved.stride},[job.w,job.h]);
      device.queue.onSubmittedWorkDone().catch(()=>fail(target));
      return true;
    }
    return {target,prepare,save,restore,cancel,asyncCompile:true,previewMs:14,ready:id=>pipelines[id]?.ready,limit:device.limits.maxTextureDimension2D,
      reserve:texels=>reserve(texels*16),
      upload(texel,values){device.queue.writeBuffer(storage,texel*16,values)},
      release(){
        counts?.destroy();storage?.destroy();
        counts=storage=shadeGroup=countGroup=group=null;
      },
      // Count the given rows, and colour the whole frame when asked to.
      draw(id,data,rows,show){
        const {width,height}=target;
        const encoder=device.createCommandEncoder();
        if(id!=='newton'){
          if(counts?.width!==width||counts.height!==height){
            counts?.destroy();
            counts=device.createTexture({size:[width,height],format:'rg32float',
              usage:GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.TEXTURE_BINDING});
            shadeGroup=device.createBindGroup({layout:shadeLayout,
              entries:[{binding:0,resource:{buffer:uniform}},{binding:1,resource:counts.createView()}]});
            countGroup=null;
          }
          countGroup||=device.createBindGroup({layout:countLayout,entries:[{binding:0,resource:{buffer:uniform}},
            {binding:1,resource:{buffer:storage}},{binding:2,resource:{buffer:taken}},{binding:3,resource:counts.createView()}]});
          const blocks=Math.ceil(width/8)*Math.ceil((rows[1]-rows[0])/8);
          data[7]=rows[0];data[11]=64*blocks;
          device.queue.writeBuffer(taken,0,new Uint32Array(1));
          const p=encoder.beginComputePass();
          p.setPipeline(pipelines[id].ready);p.setBindGroup(0,countGroup);
          p.dispatchWorkgroups(Math.min(data[3]&&data[14]<-40?65535:512,blocks));p.end();
        }
        device.queue.writeBuffer(uniform,0,data);
        if(id==='newton'){
          if(!storage)reserve(16*ROW);
          pass(encoder,id,group);
        }
        else if(show)pass(encoder,'shade',shadeGroup);
        device.queue.submit([encoder.finish()]);
      },
      finished:()=>device.queue.onSubmittedWorkDone()};
  }
  function webgl(){
    const target=canvas(),gl=target.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false});
    if(!gl||gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER,gl.HIGH_FLOAT).precision<23||
       !gl.getExtension('EXT_color_buffer_float'))return;
    // WebGL reports failed allocations and uploads through the error flag, not exceptions.
    function check(){
      if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR)throw Error('WebGL resource failure');
    }
    const programs={};
    function prepare(id){
      if(programs[id])return programs[id].wait;
      const program=gl.createProgram(),direct=id==='newton'||id==='shade';
      function attach(type,source){
        const shader=gl.createShader(type);
        gl.shaderSource(shader,'#version 300 es\n'+source);
        gl.compileShader(shader);gl.attachShader(program,shader);gl.deleteShader(shader);
      }
      attach(gl.VERTEX_SHADER,`void main(){
        gl_Position=vec4(float((gl_VertexID<<1)&2)*2.0-1.0,float(gl_VertexID&2)*2.0-1.0,0.0,1.0);
      }`);
      attach(gl.FRAGMENT_SHADER,`
        precision highp float;precision highp int;precision highp sampler2D;
        uniform vec4 u[${SLOTS}];
        uniform sampler2D data;
        out vec4 outColor;
        ${id==='shade'?'vec2 counted(vec2 p){return texelFetch(data,ivec2(p),0).xy;}':
          `vec4 at(int i){return texelFetch(data,ivec2(i&${ROW-1},i>>${Math.log2(ROW)}),0);}`}
        ${glsl(body(id))}
        void main(){
          // Counts are stored top row first.
          outColor=vec4(field(floor(${direct?'vec2(gl_FragCoord.x,u[0].y-gl_FragCoord.y)':'gl_FragCoord.xy'})),${direct?'1.0':'0.0,1.0'});
        }`);
      gl.linkProgram(program);
      if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program)||'link failed');
      programs[id]={program,u:gl.getUniformLocation(program,'u[0]'),data:gl.getUniformLocation(program,'data')};
    }
    function texture(unit){
      gl.activeTexture(gl.TEXTURE0+unit);
      const t=gl.createTexture();
      if(!t)throw Error('No WebGL texture');
      gl.bindTexture(gl.TEXTURE_2D,t);
      for(const side of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,side,gl.NEAREST);
      for(const side of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,side,gl.CLAMP_TO_EDGE);
      return t;
    }
    // Unit 0 holds the orbits, unit 1 the counts.
    const fences=new Set();
    texture(0);
    const counts=texture(1),frame=gl.createFramebuffer();
    if(!frame)return;
    let cw=0,ch=0;
    const reserve=texels=>{
      gl.activeTexture(gl.TEXTURE0);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,ROW,Math.ceil(texels/ROW),0,gl.RGBA,gl.FLOAT,null);
      check();
    };
    reserve(ROW);
    function pass(id,data,unit){
      const {program,u,data:sampler}=programs[id];
      gl.useProgram(program);gl.uniform4fv(u,data);gl.uniform1i(sampler,unit);
      gl.drawArrays(gl.TRIANGLES,0,3);
    }
    target.addEventListener('webglcontextlost',()=>fail(target));
    return {target,prepare,reserve,ready:id=>programs[id],limit:gl.getParameter(gl.MAX_TEXTURE_SIZE),
      cancel(){for(const stop of fences)stop()},
      release(){
        cw=ch=0;
        gl.bindFramebuffer(gl.FRAMEBUFFER,null);
        gl.activeTexture(gl.TEXTURE0);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,1,1,0,gl.RGBA,gl.FLOAT,null);
        gl.activeTexture(gl.TEXTURE1);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RG32F,1,1,0,gl.RG,gl.FLOAT,null);
      },
      upload(texel,values){
        gl.activeTexture(gl.TEXTURE0);
        gl.texSubImage2D(gl.TEXTURE_2D,0,0,texel/ROW,ROW,values.length/4/ROW,gl.RGBA,gl.FLOAT,values);
        check();
      },
      draw(id,data,rows,show){
        const {width,height}=target;
        if(gl.drawingBufferWidth!==width||gl.drawingBufferHeight!==height)throw Error('WebGL target unavailable');
        gl.viewport(0,0,width,height);
        if(id==='newton'){pass(id,data,0);return}
        gl.bindFramebuffer(gl.FRAMEBUFFER,frame);
        if(cw!==width||ch!==height){
          cw=width;ch=height;
          gl.activeTexture(gl.TEXTURE1);
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RG32F,cw,ch,0,gl.RG,gl.FLOAT,null);
          gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,counts,0);
          check();
          if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Incomplete framebuffer');
        }
        gl.enable(gl.SCISSOR_TEST);gl.scissor(0,rows[0],width,rows[1]-rows[0]);
        pass(id,data,0);
        gl.disable(gl.SCISSOR_TEST);gl.bindFramebuffer(gl.FRAMEBUFFER,null);
        if(show)pass('shade',data,1);
        gl.flush();
      },
      finished(){
        const sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
        if(!sync)throw Error('No WebGL fence');
        const deadline=performance.now()+2000;
        gl.flush();
        return new Promise((resolve,reject)=>{
          let timer;
          function stop(){
            clearTimeout(timer);
            fences.delete(stop);
            gl.deleteSync(sync);
            resolve(false);
          }
          fences.add(stop);
          (function poll(){
            try{
              const status=gl.isContextLost()?null:gl.getSyncParameter(sync,gl.SYNC_STATUS);
              if(status===gl.UNSIGNALED&&performance.now()<deadline){timer=setTimeout(poll,4);return}
              fences.delete(stop);
              gl.deleteSync(sync);
              if(status===gl.SIGNALED)resolve();
              else reject(Error('WebGL fence failed'));
            }catch(error){fences.delete(stop);reject(error)}
          })();
        });
      }};
  }
  function notify(){
    const list=waiters;waiters=[];
    for(const fn of list)fn();
  }
  // The viewer's callback is kept so that it can redraw when a lost device has been replaced or given up.
  let lost;
  function start(onReady){
    lost=onReady||lost;
    if(backend)return;
    if(starting){if(onReady&&!waiters.includes(onReady))waiters.push(onReady);return startPromise;}
    if(attempt>=2)return;
    if(attempt===0&&navigator.gpu){
      if(onReady)waiters.push(onReady);
      starting=true;attempt=1;
      startPromise=webgpu().then(res=>{backend=res||null;}).catch(()=>{backend=null;}).then(()=>{
        if(!backend&&attempt<2){
          attempt=2;
          try{backend=webgl()||null}catch{backend=null}
        }
        starting=false;startPromise=null;held=null;notify();
      });
      return startPromise;
    }
    attempt=2;
    try{backend=webgl()||null}catch{backend=null}
    held=null;
  }
  function fail(target){
    if(backend?.target!==target)return;
    backend?.cancel?.();
    backend=null;held=null;pending=0;idle=null;epoch++;
    Promise.resolve(start()).then(()=>lost?.(true));
  }

  const S=2**448;
  const plans={};
  // What the GPU buffer holds: which plan, how much of its orbits, and where they are.
  let held=null;
  function orbitTexels(orbit,from,to){
    const out=new Float32Array(4*(to-from)),{re,im}=orbit;
    for(let n=from,o=0;n<Math.min(to,orbit.last+1);n++,o+=4){
      out[o]=re[n];out[o+1]=im[n];out[o+2]=re[n]*2**100;out[o+3]=im[n]*2**100;
    }
    return out;
  }
  function transfer(plan,dc){
    const {ref,zero,mandel}=plan;
    plan.skips(dc);
    const cap=plan.cap,room=mandel?0:Math.max(ROW,2**Math.ceil(Math.log2(ref.last+2)));
    const size=cap*3+room;
    if(!held||held.zero!==zero||held.size!==size){
      if(!held||held.size!==size)backend.reserve(size);
      held={size,zero};
    }
    const rows=last=>Math.ceil((last+1)/ROW)*ROW;
    if(held.zeroVersion!==zero.version){
      backend.upload(0,orbitTexels(zero,0,rows(zero.last)));
      held.zeroVersion=zero.version;
    }
    if(held.table!==plan.tableVersion){backend.upload(cap,plan.table);held.table=plan.tableVersion}
    if(!mandel&&(held.ref!==ref||held.refVersion!==ref.version)){
      backend.upload(cap*3,orbitTexels(ref,0,rows(ref.last)));
      held.ref=ref;held.refVersion=ref.version;
    }
  }
  function canRender(job){
    if(!backend||!ids.includes(job.id)||Math.max(job.w,job.h)>backend.limit)return false;
    if(!backend.ready(programId(job.id))||!backend.ready('shade'))return false;
    if(job.id!=='newton')return true;
    const step=job.span/Math.min(job.w,job.h);
    // Leave at least eight float32 steps between neighbours, even off centre.
    return job.fx===undefined&&job.zoom<=512&&step>=Math.max(1,Math.abs(job.cx),Math.abs(job.cy))*2**-20;
  }
  const data=new Float32Array(4*SLOTS);
  // The 32x18 probe grid is identical at every resolution of the same aspect ratio.
  // Precompute the five opening plates for common aspect ratios (check-gpu-plan.cjs).
  // Each pair holds the iteration limit and the mean number of iterations.
  const plates=[
    [0,0,1.72,2048,50,2897,52,2897,73,2897,64,2897,39],
    [0,0,2.06,725,18,1024,22,1024,29,1024,25,1024,22],
    [-.74365,.13183,.005,5793,123,4096,107,2897,94,4096,101,4096,149],
    [-1.755,-.027,.069,5793,537,11586,1200,23171,2731,4096,467,1449,155],
    [-.12,0,2.94,256,18,256,20,256,20,256,21,256,14]
  ];
  function openingSurvey(kind,{w,h,cx,cy,zoom,span,fx}){
    if(zoom!==1||fx!==undefined)return;
    const a=plates[kind];
    if(cx!==a[0]||cy!==a[1]||span!==a[2])return;
    const i=w*9===h*16?3:w*5===h*8?5:w*3===h*4?7:w*2===h*3?9:w*16===h*9?11:0;
    if(i)return {limit:a[i],work:a[i+1],complete:true};
  }
  // Work out everything one frame needs, and leave it in data and in the GPU buffers.
  // Returns the program and the mean number of steps per pixel, or nothing if this is not possible yet.
  function setup(job,palette,budget){
    const {id,w,h,cx,cy,span}=job,kind=ids.indexOf(id),name=programId(id);
    let work=12,complete=true;
      const step=span/Math.min(w,h);
      data[0]=w;data[1]=h;data[27]=1;
      data[8]=cx;data[9]=cy;data[10]=step;
      for(let i=0;i<5;i++)for(let j=0;j<3;j++)data[24+4*i+j]=palette[i][j];
      if(kind!==NEWTON){
        const plan=plans[id]||=fieldPlan(kind);
        const fx=job.fx??BigInt(cx*S),fy=job.fy??BigInt(cy*S);
        const reach=Math.hypot(w,h)*step/2;
        let ox=Number(fx-(plan.fx??0n))/S,oy=Number(fy-(plan.fy??0n))/S;
        if(plan.fx===undefined||Math.hypot(ox,oy)>4*reach){plan.anchor(fx,fy);ox=oy=0}
        const R=Math.hypot(ox,oy)+reach,s=plan.prefix(R);
        plan.ref.grow(s.n+768);plan.zero.grow(1000);
        plan.skips(R);
        const survey=openingSurvey(kind,job)||plan.survey(s,w,h,step,ox,oy,budget);
        ({work,complete}=survey);
        transfer(plan,R);
        const re=Math.floor(Math.log2(R)),{limit}=survey;
        let peak=0;
        for(const v of s.a)peak=Math.max(peak,Math.abs(v));
        const e=peak?Math.floor(Math.log2(peak)):0;
        data[2]=limit;data[3]=span<1e-25?1:0;
        data[4]=step/R;data[5]=ox/R;data[6]=oy/R;
        data[12]=R/2**re;data[13]=re;data[14]=e;data[15]=s.n;
        data[16]=plan.ref.last;data[17]=plan.mandel?0:plan.cap*3;data[18]=plan.zero.last;data[19]=0;
        data[20]=plan.cap;data[21]=plan.cap;data[22]=plan.top;data[23]=plan.mandel?1:0;
        for(let i=0;i<s.a.length;i++)data[44+i]=s.a[i]/2**e;
        if(kind===3)data[49]=plan.fy===0n?1:0;
      }
    return {name,work,complete};
  }
  // Pacing. rate is the measured number of steps per millisecond of each program, so that a frame can be
  // sized before it is drawn. The GPU also has to draw the page, so no submission should take long.
  const FRAME=9,PIECE=7,EXTRA=14,SCALES=[1,.875,.75,.625,.5,.4375,.375,.3125,.25,.1875,.125];
  const rate={};
  let pending=0,epoch=0,scale=.5,idle=null;
  function submit(name,rows,show,steps){
    backend.draw(name,data,rows,show);
    pending++;
    const from=performance.now(),mine=backend;
    return mine.finished().then(completed=>{
      if(mine!==backend)return;
      pending--;
      if(completed===false)return;
      const ms=performance.now()-from;
      const now=steps/Math.max(.3,ms-.7);
      // A lone slow frame may only have waited for something else, so move down more slowly than up.
      rate[name]=rate[name]?rate[name]+(now-rate[name])*(now>rate[name]?.5:.25):now;
      if(!pending&&idle){const fn=idle;idle=null;fn()}
      return ms;
    }).catch(()=>fail(mine.target));
  }
  function resize({w,h}){
    const {target}=backend;
    if(target.width!==w)target.width=w;
    if(target.height!==h)target.height=h;
  }
  // Draw one frame at the largest scale that fits the frame time. full is its size at scale 1.
  function render(job,palette,lowEnd){
    if(!canRender(job)||pending>1)return;
    epoch++;
    try{
      const full={w:job.w,h:job.h},{name,work}=setup(job,palette,.5);
      const steps=full.w*full.h*(work+EXTRA),known=rate[name]||0;
      const cost=k=>known?steps*k*k/known:k>.5?Infinity:0;
      // WebGPU queue completion includes the browser round trip. Leave more
      // headroom for the compositor on smaller devices and on the GL path.
      const frame=lowEnd?FRAME:backend.previewMs??FRAME;
      if(cost(scale)>frame*1.25)scale=SCALES.find(k=>cost(k)<=frame)||SCALES[SCALES.length-1];
      else scale=Math.max(scale,SCALES.find(k=>cost(k)*1.15<=frame)||0);
      job.w=Math.max(1,Math.round(full.w*scale));job.h=Math.max(1,Math.round(full.h*scale));
      job.preview=scale<1;
      const grown=Math.min(full.w,full.h)/Math.min(job.w,job.h);
      data[0]=job.w;data[1]=job.h;data[4]*=grown;data[10]*=grown;
      // Across the Ship's folds, scaling slope linearly with preview resolution
      // washes out dense regions. Use a weaker correction until full resolution.
      data[27]=job.id==='burning-ship'?1/Math.sqrt(grown):1/grown;
      resize(job);
      submit(name,[0,job.h],true,steps*scale*scale);
      return backend.target;
    }catch{fail(backend?.target)}
  }
  // Finish a view that has come to rest. First complete the survey, a little at a time. If the last frame
  // was drawn at full size with the resulting limit there is nothing left to do. Otherwise draw it in bands,
  // each short enough not to hold up the page. Calls done with the canvas, or with nothing if the last frame
  // stands, unless another frame is started first.
  async function refine(job,palette,done,drawn,opening){
    if(!canRender(job))return;
    const mine=++epoch,used=drawn?data[2]:0;
    const current=()=>mine===epoch&&backend;
    try{
      if(job.reusable&&backend.restore){
        resize(job);
        if(backend.restore(job))return done(backend.target);
      }
      let state;
      while(!(state=setup(job,palette,3)).complete){
        await new Promise(resolve=>setTimeout(resolve));
        if(!current())return;
      }
      if(used&&data[2]===used)return done();
      const {name,work}=state,row=job.w*(work+EXTRA);
      resize(job);
      // Newton writes straight to the output target. It has no count bands to refine.
      if(name==='newton'){
        submit(name,[0,job.h],true,row*job.h);
        return done(backend.target);
      }
      // A small band can spend more time waiting for a fence than computing.
      // Keep enough work in each submission, bounded by both pixels and estimated steps.
      const batch=Math.min(600000/job.w,(opening?128000000:48000000)/row);
      let floor=Math.max(8,Math.floor(batch/8)*8);
      if(opening){
        // Use 8-row aligned halves or quarters before falling back to short bands.
        const pixels=job.w*job.h,steps=row*job.h;
        if(pixels<=2400000&&steps<=80000000)floor=job.h;
        else if(pixels<=2100000&&steps<=320000000)floor=Math.ceil(job.h/16)*8;
        else if(pixels<=2100000&&steps<=1200000000)floor=Math.ceil(job.h/32)*8;
      }
      let previous;
      for(let y=0;y<job.h;){
        const rows=Math.min(job.h-y,Math.max(floor,Math.floor(PIECE*(rate[name]||row*job.h/PIECE/8)/row/8)*8));
        const sent=submit(name,[y,y+rows],y+rows===job.h,rows*row);
        if(y+rows===job.h){
          if(job.reusable)backend.save?.(job);
          return done(backend.target);
        }
        // Keep one band queued so the GPU can keep working during the browser round trip.
        if(previous)await previous;
        previous=sent;
        y+=rows;
        if(!current())return;
      }
    }catch{fail(backend?.target)}
  }
  if(KX.gpuWarm)start();
  return {start,render,refine,canRender,pending:()=>starting,busy:()=>pending>1,
    cancel(drop=false){
      epoch++;
      if(drop){idle=null;backend?.cancel?.()}
    },
    release(){
      this.cancel(true);
      held=null;
      if(backend){
        backend.target.width=backend.target.height=1;
        backend.release();
      }
    },
    warm(id){if(backend?.asyncCompile)this.prepare(id)},
    // Run once when the GPU has caught up.
    after(fn){if(pending)idle=fn;else fn()},
    prepare(id){
      const mine=backend;
      if(!mine||!ids.includes(id)||mine.ready(programId(id))&&mine.ready('shade'))return;
      return Promise.resolve().then(()=>Promise.all([mine.prepare(programId(id)),mine.prepare('shade')]))
        .catch(()=>fail(mine.target));
    }};
})();
