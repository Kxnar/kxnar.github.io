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

// Render a single field. This function also runs in a self-contained worker so
// that opening the site directly from disk needs neither CORS nor a server.
function renderField({id,w,h,span,cx,cy,zoom,preview=false}) {
  const pixels=new Uint8ClampedArray(w*h*4);
  if(w<=0||h<=0)return pixels;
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
    fillBg(pixels,w,h,cx,cy,unit,preview);
    const hits=new Float32Array(w*h);
    if(id==='tree')renderTree(hits,w,h,cx,cy,unit,invUnit,preview);
    else if(id==='sierpinski')renderSierpinski(hits,w,h,cx,cy,unit,invUnit,zoom,preview);
    else renderFern(hits,w,h,cx,cy,invUnit,zoom,preview);
    applyHits(pixels,hits,lutR,lutG,lutB);
    return pixels;
  }

  // Newton iteration for z³ = 1, expressed using 1/z².
  function evalNewtonPt(px,py){
    let u=px,v=py,n=0;
    const third=0.3333333333333333;
    for(;n<39;n++){
      const a=u*u-v*v,b=2*u*v,invD=1/(a*a+b*b+1e-20);
      const du=(a*invD-u)*third,dv=(-b*invD-v)*third;
      u+=du;v+=dv;
      if(du*du+dv*dv<1e-9)break;
    }
    return (u>0?0:v>0?40:80)+n;
  }

  function renderNewton(pxs,w,h,cx,cy,unit,lutR,lutG,lutB,preview){
    const hw=w*0.5,hh=h*0.5;
    const nR=new Float32Array(120),nG=new Float32Array(120),nB=new Float32Array(120);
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
    return -1;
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
    return -1;
  }
  function evalDendrite(px,py,max){
    let u=px,v=py,u2=u*u,v2=v*v;
    if(u2+v2>=256)return 1-Math.log(0.5*Math.log(u2+v2))*Math.LOG2E;
    const limMax=max-1;
    for(let n=0;n<limMax;n++){
      v=2*u*v+0.156;u=u2-v2-0.8;u2=u*u;v2=v*v;
      if(u2+v2>=256)return n+2-Math.log(0.5*Math.log(u2+v2))*Math.LOG2E;
    }
    return -1;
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
    return -1;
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
    return -1;
  }

  function evalByKind(kind,px,py,max){
    if(kind===0)return evalMandel(px,py,max);
    if(kind===1)return evalDendrite(px,py,max);
    if(kind===2)return evalJulia(px,py,max,-0.4,0.6);
    if(kind===3)return evalShip(px,py,max);
    return evalTricorn(px,py,max);
  }

  function buildColorTable(max,cScale,lutR,lutG,lutB){
    const cLen=(Math.max(1,max)+2)*cScale+2,invS=1/cScale;
    const cR=new Float32Array(cLen),cG=new Float32Array(cLen),cB=new Float32Array(cLen);
    for(let i=0;i<cLen;i++){
      const count=i*invS;
      const angle=2.82*Math.sqrt(count>0.01?count:0.01)-0.18;
      const h0=0.5+0.5*Math.cos(count*3.14),h2=h0*h0,h4=h2*h2,h8=h4*h4;
      let value=0.4+0.34*Math.cos(angle)+0.17*Math.cos(angle*2.8)+0.085*Math.cos(count*6.283)+0.23*h8*h4*h2;
      if(value<0)value=0;else if(value>1)value=1;
      const ci=(value*1023+0.5)|0,level=1-Math.exp(-count*0.135);
      cR[i]=lutR[ci]*level;cG[i]=lutG[ci]*level;cB[i]=lutB[ci]*level;
    }
    return {cR,cG,cB,maxIdx:cLen-2};
  }

  function shadeCounts(pxs,counts,w,h,cScale,tbl){
    const {cR,cG,cB,maxIdx}=tbl;
    let s=14739^0x9e3779b9;
    for(let i=0,n=w*h;i<n;i++){
      s^=s<<13;s^=s>>>17;s^=s<<5;
      const base=7+((s&1023)*0.009765625-5),count=counts[i],k=i<<2;
      if(count<0){
        pxs[k]=base;pxs[k+1]=base+3;pxs[k+2]=base+10;pxs[k+3]=255;
      }else{
        const pos=count>0?count*cScale:0;
        const ci=pos<maxIdx?(pos|0):maxIdx,fr=pos<maxIdx?(pos-ci):0;
        pxs[k]=base+cR[ci]+(cR[ci+1]-cR[ci])*fr;
        pxs[k+1]=base+3+cG[ci]+(cG[ci+1]-cG[ci])*fr;
        pxs[k+2]=base+10+cB[ci]+(cB[ci+1]-cB[ci])*fr;
        pxs[k+3]=255;
      }
    }
  }

  function renderEscapePreview(pxs,w,h,cx,cy,unit,max,kind,cScale,tbl){
    const hw=w*0.5,hh=h*0.5;
    const counts=new Float32Array(w*h);
    counts.fill(NaN);
    for(let y0=0;y0<h;y0+=4){
      const y1=y0+4<h?y0+4:h-1,yEnd=y0+4<h?y0+4:h;
      const invDy4=y1>y0?1/(y1-y0):0;
      for(let x0=0;x0<w;x0+=4){
        const x1=x0+4<w?x0+4:w-1,xEnd=x0+4<w?x0+4:w;
        const i00=y0*w+x0,i10=y0*w+x1,i01=y1*w+x0,i11=y1*w+x1;
        let c00=counts[i00];if(c00!==c00){c00=evalByKind(kind,cx+(x0-hw)*unit,cy+(y0-hh)*unit,max);counts[i00]=c00;}
        let c10=counts[i10];if(c10!==c10){c10=evalByKind(kind,cx+(x1-hw)*unit,cy+(y0-hh)*unit,max);counts[i10]=c10;}
        let c01=counts[i01];if(c01!==c01){c01=evalByKind(kind,cx+(x0-hw)*unit,cy+(y1-hh)*unit,max);counts[i01]=c01;}
        let c11=counts[i11];if(c11!==c11){c11=evalByKind(kind,cx+(x1-hw)*unit,cy+(y1-hh)*unit,max);counts[i11]=c11;}
        if(c00<0&&c10<0&&c01<0&&c11<0){
          const xm=(x0+x1)>>1,ym=(y0+y1)>>1,im=ym*w+xm;
          let cm=counts[im];if(cm!==cm){cm=evalByKind(kind,cx+(xm-hw)*unit,cy+(ym-hh)*unit,max);counts[im]=cm;}
          if(cm<0){
            for(let y=y0;y<yEnd;y++){const row=y*w;for(let x=x0;x<xEnd;x++)counts[row+x]=-1;}
            continue;
          }
        }else if(c00>=0&&c10>=0&&c01>=0&&c11>=0){
          const mn=Math.min(c00,c10,c01,c11),mx=Math.max(c00,c10,c01,c11);
          const tol4=mn*0.025>2.0?mn*0.025:2.0;
          if(mx-mn<tol4){
            const xm=(x0+x1)>>1,ym=(y0+y1)>>1,im=ym*w+xm;
            let cm=counts[im];if(cm!==cm){cm=evalByKind(kind,cx+(xm-hw)*unit,cy+(ym-hh)*unit,max);counts[im]=cm;}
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
            let a0=counts[j0];if(a0!==a0){a0=evalByKind(kind,cx+(sx-hw)*unit,cy+(sy-hh)*unit,max);counts[j0]=a0;}
            let a1=counts[j1];if(a1!==a1){a1=evalByKind(kind,cx+(sx1-hw)*unit,cy+(sy-hh)*unit,max);counts[j1]=a1;}
            let a2=counts[j2];if(a2!==a2){a2=evalByKind(kind,cx+(sx-hw)*unit,cy+(sy1-hh)*unit,max);counts[j2]=a2;}
            let a3=counts[j3];if(a3!==a3){a3=evalByKind(kind,cx+(sx1-hw)*unit,cy+(sy1-hh)*unit,max);counts[j3]=a3;}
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
                  const py=cy+(y-hh)*unit,row=y*w;
                  for(let x=sx;x<sxEnd;x++){
                    const idx=row+x;
                    if(counts[idx]!==counts[idx])counts[idx]=evalByKind(kind,cx+(x-hw)*unit,py,max);
                  }
                }
              }
            }else{
              for(let y=sy;y<syEnd;y++){
                const py=cy+(y-hh)*unit,row=y*w;
                for(let x=sx;x<sxEnd;x++){
                  const idx=row+x;
                  if(counts[idx]!==counts[idx])counts[idx]=evalByKind(kind,cx+(x-hw)*unit,py,max);
                }
              }
            }
          }
        }
      }
    }
    shadeCounts(pxs,counts,w,h,cScale,tbl);
  }

  function renderEscapeFull(pxs,w,h,cx,cy,unit,max,kind,cScale,tbl){
    const hw=w*0.5,hh=h*0.5;
    const {cR,cG,cB,maxIdx}=tbl;
    let s=14739^0x9e3779b9;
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
          const count=evalByKind(kind,cx+(x-hw)*unit,py,max);
          s^=s<<13;s^=s>>>17;s^=s<<5;
          const base=7+((s&1023)*0.009765625-5)+wave;
          if(count<0){
            pxs[k]=base;pxs[k+1]=base+3;pxs[k+2]=base+10;pxs[k+3]=255;
          }else{
            const pos=count>0?count*cScale:0;
            const ci=pos<maxIdx?(pos|0):maxIdx,fr=pos<maxIdx?(pos-ci):0;
            pxs[k]=base+cR[ci]+(cR[ci+1]-cR[ci])*fr;
            pxs[k+1]=base+3+cG[ci]+(cG[ci+1]-cG[ci])*fr;
            pxs[k+2]=base+10+cB[ci]+(cB[ci+1]-cB[ci])*fr;
            pxs[k+3]=255;
          }
        }
      }
    }
  }

  const kind=id==='mandelbrot'?0:id==='dendrite'?1:id==='julia'?2:id==='burning-ship'?3:4;
  const max=100+Math.round(Math.log2(zoom)*18);
  const cScale=preview?16:32;
  let tbl;
  if(mem.tblId===id&&mem.tblMax===max&&mem.tblScale===cScale){
    tbl=mem.tbl;
  }else{
    tbl=buildColorTable(max,cScale,lutR,lutG,lutB);
    mem.tblId=id;mem.tblMax=max;mem.tblScale=cScale;mem.tbl=tbl;
  }
  if(preview&&w>=8&&h>=8)renderEscapePreview(pixels,w,h,cx,cy,unit,max,kind,cScale,tbl);
  else renderEscapeFull(pixels,w,h,cx,cy,unit,max,kind,cScale,tbl);
  return pixels;
}

window.KX = window.KX || {};
KX.astral=(()=>{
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
  let workerFailed=false;
  let idx=0,view,worker,inFlight,queued,refineTimer,glintTimer,request=0;
  let width,height,paused=false,time=0,frame,previous=0,stars=[],edges=[],dust=[];
  const pointers=new Map();
  const tau=2*Math.PI;
  const starX=new Float64Array(16),starY=new Float64Array(16);
  for(let i=0;i<16;i++){
    const r=i%2 ? .14 : i%4 ? .45 : 1,a=tau*i/16;
    starX[i]=r*Math.cos(a);starY[i]=r*Math.sin(a);
  }
  const cache=document.createElement('canvas');
  const cacheCtx=cache.getContext('2d');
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

  function startWorker(){
    if(!window.Worker||workerFailed)return;
    const source=fieldPalette.toString()+'\n'+renderField.toString()+`
      onmessage=({data})=>{
        const t0=performance.now();
        const result=renderField(data);
        postMessage({job:data,result,ms:performance.now()-t0},[result.buffer]);
      };`;
    const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
    try{
      worker=new Worker(url);
      worker.onmessage=({data})=>complete(data.job,data.result,data.ms);
      worker.onerror=()=>{
        workerFailed=true;
        worker.terminate();worker=null;
        inFlight=null;queued=null;draw(false);
      };
    }catch{worker=null;workerFailed=true}
    finally{URL.revokeObjectURL(url)}
  }
  function snapshotCache(){
    if(!cached||!cachedInField)return;
    if(cache.width!==field.width||cache.height!==field.height){
      cache.width=field.width;cache.height=field.height;
    }
    cacheCtx.drawImage(field,0,0);
    cachedInField=false;
  }
  function sizeField(previewBacking,wPx,hPx){
    // A screen-density backing store is only useful for the finished image.
    const wPixels=previewBacking?(wPx||width):overlay.width;
    const hPixels=previewBacking?(hPx||height):overlay.height;
    if(field.width!==wPixels||field.height!==hPixels){
      field.width=wPixels;field.height=hPixels;
    }
    ctx.setTransform(wPixels/width,0,0,hPixels/height,0,0);
  }
  function showCache(){
    snapshotCache();
    sizeField(moving||Boolean(cached?.preview));
    if(!cached||cached.id!==view.id){
      ctx.fillStyle='#080d14';
      ctx.fillRect(0,0,width,height);
      return;
    }
    const scale=Math.min(width,height)/view.span;
    const w=cached.span*scale*cache.width/Math.min(cache.width,cache.height);
    const h=w*cache.height/cache.width;
    const x=(width-w)/2+(cached.cx-view.cx)*scale;
    const y=(height-h)/2+(cached.cy-view.cy)*scale;
    if(x>0||y>0||x+w<width||y+h<height){
      ctx.fillStyle='#080d14';
      ctx.fillRect(0,0,width,height);
    }
    ctx.drawImage(cache,x,y,w,h);
  }
  // Keep the previous plate visible until the worker delivers the next one.
  let lastPlate, fading;
  function fadePrevious(){
    if(!lastPlate)return;
    const old=lastPlate;
    lastPlate=null;
    if(paused || reduced.matches){old.remove();return}
    fading=old.animate([{opacity:1},{opacity:0}],{duration:410,easing:'ease-out'});
    fading.onfinish=fading.oncancel=()=>old.remove();
  }
  function display(job,result){
    if(cache.width!==job.w||cache.height!==job.h){
      cache.width=job.w;cache.height=job.h;
    }
    cacheCtx.putImageData(new ImageData(result,job.w,job.h),0,0);
    cached=job;cachedInField=false;showCache();
  }
  function makeCPUJob(preview,req){
    const budget=preview?(worker?previewBudget:18000):worker?2350000:850000;
    const ratio=Math.min(2,devicePixelRatio,Math.sqrt(budget/(width*height)));
    return {...view,preview,request:req,w:Math.round(width*ratio),h:Math.round(height*ratio)};
  }
  function complete(job,result,ms){
    inFlight=null;
    if(!sky.open)return;
    if(job.preview && worker){
      const elapsed=ms>0?ms:Math.max(1,performance.now()-job.started);
      const target=Math.max(18000,Math.min(130000,job.w*job.h*Math.min(1.5,40/elapsed)));
      previewBudget=previewBudget*0.35+target*0.65;
    }
    // Reproject completed previews even when fingers have moved since dispatch.
    if(job.id===view.id && (job.request===request || (job.preview && moving && queued))){
      display(job,result);
      fadePrevious();
      if(job.request===request&&!paused)lightPoints(job,result);
    }
    if(queued){
      const next=queued;queued=null;
      if(view)dispatch(makeCPUJob(next.preview,next.request));
    }
  }
  function dispatch(job){
    queued=null;
    if(worker){
      job.started=performance.now();
      inFlight=job;worker.postMessage(job);
    }
    else complete(job,renderField(job));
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
  function drawGPU(preview){
    if(!KX.fieldGPU)return false;
    const ratio=Math.min(preview?1:2,devicePixelRatio,
      Math.sqrt((preview?420000:2350000)/(width*height)));
    const job={...view,preview,request,w:Math.round(width*ratio),h:Math.round(height*ratio)};
    const source=KX.fieldGPU.render(job,fieldPalette(view.id));
    if(!source)return false;
    sizeField(preview,job.w,job.h);
    ctx.drawImage(source,0,0,width,height);
    cached=job;cachedInField=true;fadePrevious();
    if(!preview&&!paused)scheduleGlints(request);
    return true;
  }
  function draw(preview=true,fullIfGPU=false){
    clearTimeout(refineTimer);clearTimeout(glintTimer);
    if(preview||fullIfGPU)request++;
    if(fullIfGPU && drawGPU(false)){
      queued=null;
      if(inFlight && !inFlight.preview){
        worker.terminate();worker=null;inFlight=null;
      }
      return true;
    }
    if(preview){
      refineTimer=setTimeout(()=>{
        moving=false;
        if(paused)paint();
        draw(false);
      },180);
    }
    const accelerated=drawGPU(preview);
    // Don't leave interaction queued behind a multi-megapixel refinement.
    if(inFlight && !inFlight.preview){
      worker.terminate();worker=null;inFlight=queued=null;
      if(!accelerated)startWorker();
    }
    if(accelerated){queued=null;return true;}
    // Only the opening Dendrite already has a synchronous placeholder.
    // Gestures must keep receiving previews even if adapter discovery stalls.
    if(preview && fullIfGPU && view.id==='dendrite' && !cached && KX.fieldGPU?.pending()){
      return false;
    }
    if(!worker && window.Worker)startWorker();
    if(inFlight)queued={preview,request};
    else dispatch(makeCPUJob(preview,request));
    return false;
  }
  function onGPUReady(){
    if(!sky.open||!view||inFlight&&!inFlight.preview)return;
    if(moving){draw(true);return;}
    if(!cached||cached.preview||cached.request!==request)draw(true,true);
  }
  function change(next){
    cancelAnimationFrame(moveFrame);moveFrame=null;moving=false;
    previewBudget=36000;
    const previousView=view;
    idx=(next+windows.length)%windows.length;
    const [id,title,cx,cy,span]=windows[idx];
    if(cached && view.id!==id && !paused && !reduced.matches){
      fading?.cancel();
      lastPlate=document.createElement('canvas');
      lastPlate.setAttribute('aria-hidden','true');
      lastPlate.style.pointerEvents='none';
      lastPlate.width=field.width;
      lastPlate.height=field.height;
      lastPlate.getContext('2d').drawImage(field,0,0);
      field.after(lastPlate);
      skyName.animate([{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'none'}],
        {duration:280,easing:'ease-out'});
    }
    view={id,cx,cy,span,zoom:1};
    field.setAttribute('aria-label',title+' fractal. Drag to move, pinch or scroll to zoom.');
    skyName.textContent=title;
    skyCount.textContent=String(idx+1).padStart(2,'0')+'  /  '+windows.length;
    btnOut.disabled=false;
    btnIn.disabled=false;
    dust=[];glints=[];cached=null;cachedInField=false;
    resetEdges();draw(true,true);
    // Fill the opening reveal while the worker or GPU starts on the default Ink view.
    if(!cached && id==='dendrite' && !previousView){
      const ratio=Math.sqrt(8000/(width*height));
      const first={...view,preview:true,w:Math.round(width*ratio),h:Math.round(height*ratio)};
      display(first,renderField(first));
    }
    paint();
  }

  // Recursively fork fine, slightly curved filaments. Store their lengths from
  // the seed so that each fork grows only after its parent has reached it.
  function plant(x,y,direction,size){
    const lines=Array.from({length:7},()=>[]);
    function fork(x,y,angle,length,depth,delay){
      const bend=(Math.random()-.5)*.84;
      const pieces=5;
      for(let i=0;i<pieces;i++){
        angle+=bend/pieces;
        const x1=x+Math.cos(angle)*length/pieces,y1=y+Math.sin(angle)*length/pieces;
        lines[depth].push({x,y,x1,y1,when:delay+i*length/pieces});
        x=x1;y=y1;
      }
      if(depth>0){
        const step=delay+length;
        fork(x,y,angle+.28+Math.random()*.52,length*.68,depth-1,step);
        fork(x,y,angle-.22-Math.random()*.69,length*.71,depth-1,step);
      }
    }
    fork(x,y,direction,size,6,0);
    return {x,y,lines,size,born:time-(paused?2500:0)};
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
    brush.fillStyle='#ffe2a3';
    brush.beginPath();
    brush.moveTo(x+size*starX[0],y+size*starY[0]);
    for(let i=1;i<16;i++)brush.lineTo(x+size*starX[i],y+size*starY[i]);
    brush.fill();
  }
  function filaments(g,v,age){
    const fade=.96;
    const head=v.size*age/520;
    const curl=Math.sin(age*.00056+v.y)*.028;
    g.save();g.translate(v.x,v.y);g.rotate(curl);g.translate(-v.x,-v.y);
    g.strokeStyle='#ffc572';
    g.lineCap='round';
    v.lines.forEach((segments,d)=>{
      g.globalAlpha=fade*(.48+d*.062);
      g.lineWidth=.52+d*.18;
      g.beginPath();
      for(const s of segments){
        if(s.when>head)continue;
        g.moveTo(s.x,s.y);g.lineTo(s.x1,s.y1);
      }
      g.stroke();
      for(let i=4;i<segments.length;i+=5){
        const s=segments[i], distance=head-s.when;
        if(distance>=0 && (!d||distance<10))star(s.x1,s.y1,distance<10?5:2,fade*.92,g);
      }
    });
    g.restore();
  }

  let source,closing=false;
  const passage=[];

  // Let the same branching system escape from The Star's card on the table.
  let previewFrame;
  function reach(card){
    if(reduced.matches)return;
    const preview=$('#tendrils');
    const rect=card.getBoundingClientRect();
    const scene=preview.getBoundingClientRect();
    const x=rect.left-scene.left, y=rect.top-scene.top+rect.height/2;
    if(!scene.width||!scene.height||!rect.width)return;
    const scale=Math.min(2,devicePixelRatio);
    preview.width=scene.width*scale;preview.height=scene.height*scale;
    const brush=preview.getContext('2d');
    brush.scale(scale,scale);
    const len=Math.min(scene.height,scene.width)*.127;
    const roots=[plant(x,y,2.38,len),plant(x,y,3.86,len)];
    cancelAnimationFrame(previewFrame);
    const start=performance.now();
    function grow(now){
      const age=now-start;
      brush.clearRect(0,0,scene.width,scene.height);
      if(age>3200)return;
      preview.style.opacity=Math.min(1,(3200-age)/800);
      for(const root of roots)filaments(brush,root,age*1.5);
      previewFrame=requestAnimationFrame(grow);
    }
    previewFrame=requestAnimationFrame(grow);
  }
  function paint(){
    g.clearRect(0,0,width,height);
    g.globalCompositeOperation='lighter';
    for(const s of stars){
      const phase=time*.001*s.speed+s.phase;
      const light=.61+.36*Math.sin(phase);
      const x=s.x+Math.sin(phase*.5)*5,y=s.y+Math.cos(phase*.36)*6;
      if(s.r>2)star(x,y,s.r,light);
      else{
        g.fillStyle=s.color;g.globalAlpha=light*.69;
        g.fillRect(x,y,s.r,s.r);
      }
    }
    for(const edge of edges)filaments(g,edge,time-edge.born);
    for(const s of glints){
      const shine=Math.sin(time*.0015+s.phase+s.x*.004);
      if(shine>.965)star(s.x,s.y,3+85*(shine-.965),25*(shine-.965));
    }
    dust=dust.filter(s=>time-s.t<980);
    for(const s of dust){
      const f=(time-s.t)/980;
      star(s.x+f*s.vx,s.y-f*31,s.r*(1-f),1-f);
    }
    g.globalAlpha=1;
  }
  function animate(now){
    if(paused||!sky.open)return;
    // Keep the stars still while the lens is moving over them.
    if(!moving && !passage.length && now-previous>=32){
      time+=Math.min(50,now-previous);previous=now;paint();
    }
    frame=requestAnimationFrame(animate);
  }
  function motion(freeze){
    cancelAnimationFrame(frame);paused=freeze;
    skyMotion.textContent=paused?'Resume':'Pause';
    if(!paused){previous=performance.now();frame=requestAnimationFrame(animate)}
    else if(sky.open && view) {
      for(const v of edges)v.born=Math.min(v.born,time-2000);
      paint();
    }
  }
  function resize(){
    if(!sky.open)return;
    const w=sky.clientWidth,h=sky.clientHeight;
    const dpi=Math.min(2,devicePixelRatio,Math.sqrt(3500000/(w*h)));
    const ow=Math.round(w*dpi),oh=Math.round(h*dpi);
    if(view&&w===width&&h===height&&overlay.width===ow&&overlay.height===oh)return;
    if(passage.length)settle();
    if(!sky.open)return;
    width=w;height=h;
    overlay.width=ow;overlay.height=oh;
    g.scale(dpi,dpi);
    stars=Array.from({length:Math.min(1150,width*height/870)},(_,i)=>({
      x:Math.random()*width,y:Math.random()*height,speed:.55+Math.random()*1.8,phase:Math.random()*tau,
      color:i%3?'#f6c17a':'#7fcac4',r:i%23?Math.random()*1.45+.38:Math.random()*5+2
    }));
    if(view){
      glints=[];resetEdges();if(!draw())showCache();paint();
    }
  }

  function move(x,y,dx,dy,factor=1){
    glints=[];
    const limit=['tree','sierpinski','fern'].includes(view.id)?12:100000;
    const zoom=Math.min(limit,Math.max(.42,view.zoom*factor));
    const size=view.span*view.zoom/zoom;
    const d=Math.min(width,height);
    view.cx+=((x-width/2)*(view.span-size)-dx*view.span)/d;
    view.cy+=((y-height/2)*(view.span-size)-dy*view.span)/d;
    view.span=size;view.zoom=zoom;
    const atMax=zoom>=limit,atMin=zoom<=.42;
    if(btnIn.disabled!==atMax)btnIn.disabled=atMax;
    if(btnOut.disabled!==atMin)btnOut.disabled=atMin;
    clearTimeout(refineTimer);clearTimeout(glintTimer);
    if(moveFrame!=null)return;
    moving=true;
    moveFrame=requestAnimationFrame(()=>{
      moveFrame=null;
      if(!draw())showCache();
    });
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
  $('#sky-in').onclick=()=>move(width/2,height/2,0,0,1.65);
  $('#sky-out').onclick=()=>move(width/2,height/2,0,0,1/1.65);
  $('#sky-reset').onclick=()=>change(idx);
  $('#sky-motion').onclick=()=>motion(!paused);
  $('#prev-plate').onclick=()=>change(idx-1);
  $('#next-plate').onclick=()=>change(idx+1);
  // The same path drives the cutout and the engraved rim. Sample it once,
  // leaving playback (including a mid-flight reversal) to the browser.
  function transit(out){
    closing=out;
    if(reduced.matches||document.hidden){settle();return}
    if(passage.length){
      for(const animation of passage)animation.reverse();
      return;
    }
    const rect=source?.getBoundingClientRect();
    const dx=rect?.width?rect.left+rect.width/2-width/2:0;
    const dy=rect?.height?rect.top+rect.height/2-height/2:0;
    const size=Math.min(width,height),edge=Math.hypot(width,height)/2+2;
    const ease=t=>.5-.5*Math.cos(Math.PI*Math.max(0,Math.min(1,t)));
    const iris=[],dial=[],flare=[],lens=[];
    for(let i=0;i<=40;i++){
      const t=i/40;
      const travel=1-ease((t-.09)/.42);
      const x=dx*travel,y=dy*travel;
      const pose=(angle,scale)=>`translate(${x}px,${y}px) rotate(${angle}deg) scale(${scale})`;
      const bloom=ease((t-.06)/.55),sweep=ease((t-.43)/.47);
      const r=size*.28*bloom+(edge-size*.28)*sweep;
      iris.push({clipPath:`circle(${r}px at ${width/2+x}px ${height/2+y}px)`});
      // The rim in astrolabe.svg has a radius of 240 on a 600px face.
      dial.push({transform:pose(bloom*65+sweep*35,r/240),
        opacity:1-ease((t-.67)/.22)});
      const flash=ease(t/.14);
      flare.push({transform:pose(bloom*90,flash*size/1250),
        opacity:flash*(1-ease((t-.14)/.28))});
      // Straighten the image before the aperture reaches the viewport edges.
      const zoom=ease(t/.56),scale=.32+.73*zoom-.05*ease((t-.56)/.44);
      lens.push({transform:pose(-18*(1-zoom),scale)});
    }
    const play=(target,frames)=>passage.push(target.animate(frames,{
      duration:out?1080:1380,direction:out?'reverse':'normal',fill:'both'
    }));
    play($('.sky-window'),iris);
    play($('.sky-dial'),dial);
    play($('.sky-flare'),flare);
    play($('.sky-image'),lens);
    play($('.sky-dusk'),[{opacity:0},{opacity:.78,offset:.56},{opacity:1}]);
    for(const [selector,from,start] of [['.sky-top','0 -18px',.59],['.sky-zoom','18px 0',.63],['.sky-bottom','0 24px',.66]]){
      play($(selector),[{opacity:0,translate:from},{opacity:0,translate:from,offset:start,easing:'ease-out'},
        {opacity:1,translate:'0 0'}]);
    }
    passage[0].onfinish=settle;
  }
  function settle(){
    for(const animation of passage)animation.cancel();
    passage.length=0;
    if(!closing){
      $('#tendrils').style.opacity=0;
      return;
    }
    sky.close();
    source?.focus({preventScroll:true});
    if(source?.closest('.hand')&&!source.matches(':focus-visible'))reach(source);
    source=null;
    fading?.cancel();fading=null;
    lastPlate?.remove();lastPlate=null;
    clearTimeout(refineTimer);clearTimeout(glintTimer);cancelAnimationFrame(frame);
    cancelAnimationFrame(moveFrame);moveFrame=null;moving=false;
    worker?.terminate();worker=null;
    queued=cached=view=null;inFlight=null;cachedInField=false;
    pointers.clear();edges=[];dust=[];
    field.width=overlay.width=cache.width=1;glints=[];
  }
  function stop(){
    if(!sky.open||closing)return;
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
    cancelAnimationFrame(previewFrame);
    sky.showModal();
    KX.fieldGPU?.start(onGPUReady);
    motion(reduced.matches);resize();
    change(Math.max(0,windows.findIndex(w=>w[0]===id)));
    transit(false);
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
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&passage.length)settle();
  });
  return {open,stop,reach,visible:()=>sky.open};
})();
