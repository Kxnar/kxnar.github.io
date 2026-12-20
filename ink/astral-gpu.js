// Render escape-time and Newton fields into a canvas the viewer can composite
// directly. Point-density fields and subpixel float32 steps stay on the CPU.
window.KX = window.KX || {};
KX.fieldGPU=(()=>{
  const ids=['dendrite','julia','mandelbrot','burning-ship','tricorn','newton'];
  const canvas=()=>document.createElement('canvas');
  let backend,starting=false,attempt=0,waiters=[],lastKind=-1,startPromise;

  // The two shader languages share the iteration and pigment math. Only the
  // bindings, declarations and framebuffer origin differ between backends.
  const shade=`
    p=view.xy+(pixel-size.xy*0.5)*view.z;
    c=p;
    if(size.z==0.0){z=p;c=vec2f(-0.8,0.156);}
    if(size.z==1.0){z=p;c=vec2f(-0.4,0.6);}
    if(size.z==5.0){
      z=p;
      for(n=0.0;n<39.0;n+=1.0){
        sq=vec2f(z.x*z.x-z.y*z.y,2.0*z.x*z.y);
        delta=(vec2f(sq.x,-sq.y)/(dot(sq,sq)+1e-20)-z)/3.0;
        z+=delta;
        if(dot(delta,delta)<1e-9){break;}
      }
      value=0.5+0.5*cos(n*1.33);
      level=min(1.0,(n+1.0)*0.084);
      if(z.x<=0.0){
        if(z.y>0.0){tint.y=0.47;}else{tint.z=1.75;}
      }
    }else{
      n=0.0;
      if(size.z==2.0){
        angle=p.x-0.25;
        count=angle*angle+p.y*p.y;
        if(count*(count+angle)<=0.25*p.y*p.y||(p.x+1.0)*(p.x+1.0)+p.y*p.y<=0.0625){n=view.w;}
      }else if(size.z>=3.0&&dot(p,p)<=0.0625){n=view.w;}
      for(;n<view.w;n+=1.0){
        sq=z*z;
        if(sq.x+sq.y>=256.0){break;}
        base=2.0*z.x*z.y;
        if(size.z>=3.0){
          if(size.z==3.0){base=abs(base);}else{base=-base;}
        }
        z=vec2f(sq.x-sq.y+c.x,base+c.y);
      }
      if(n<view.w){
        count=n+1.0-log2(0.5*log(sq.x+sq.y));
        angle=2.82*sqrt(max(0.01,count))-0.18;
        grain=0.5+0.5*cos(count*3.14);
        base=grain*grain;
        base=base*base;
        value=0.4+0.34*cos(angle)+0.17*cos(angle*2.8)+0.085*cos(count*6.283)+0.23*(base*base)*base*(grain*grain);
        level=1.0-exp(-max(count,0.0)*0.135);
      }
    }
    value=round(clamp(value,0.0,1.0)*1023.0)/256.0;
    color=mix(u[2].rgb,u[3].rgb,min(value,1.0));
    color=mix(color,u[4].rgb,clamp(value-1.0,0.0,1.0));
    color=mix(color,u[5].rgb,clamp(value-2.0,0.0,1.0));
    color=mix(color,u[6].rgb,max(value-3.0,0.0));
    grain=fract(52.982*fract(dot(pixel,vec2f(0.06711,0.005837))));
    base=2.0+10.0*grain+3.0*sin(p.x*7.0+sin(p.y*8.0+p.x));
    rgb=(vec3f(base,base+3.0,base+10.0)+color*level*tint)/255.0;
  `;
  const wgsl=`
    @group(0) @binding(0) var<uniform> u:array<vec4f,7>;
    @vertex fn vertex(@builtin(vertex_index) i:u32)->@builtin(position) vec4f{
      return vec4f(f32((i<<1u)&2u)*2.0-1.0,f32(i&2u)*2.0-1.0,0.0,1.0);
    }
    @fragment fn fragment(@builtin(position) pos:vec4f)->@location(0) vec4f{
      let pixel=floor(pos.xy);
      let view=u[0];let size=u[1];
      var p:vec2f;var c:vec2f;var z:vec2f;var sq:vec2f;var delta:vec2f;
      var tint=vec3f(1.0);var color:vec3f;var rgb:vec3f;
      var n:f32;var value:f32;var level:f32;var angle:f32;var count:f32;
      var grain:f32;var base:f32;
      ${shade}
      return vec4f(rgb,1.0);
    }`;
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
    const module=device.createShaderModule({code:wgsl});
    const pipeline=await device.createRenderPipelineAsync({
      layout:'auto',vertex:{module,entryPoint:'vertex'},
      fragment:{module,entryPoint:'fragment',targets:[{format}]}
    });
    ctx.configure({device,format,alphaMode:'opaque'});
    const buffer=device.createBuffer({size:112,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
    const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
      entries:[{binding:0,resource:{buffer}}]});
    device.lost.then(()=>fail(target));
    device.onuncapturederror=()=>fail(target);
    return {target,draw(data){
      device.queue.writeBuffer(buffer,0,data);
      const encoder=device.createCommandEncoder();
      const pass=encoder.beginRenderPass({colorAttachments:[{
        view:ctx.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store'
      }]});
      pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.draw(3);pass.end();
      device.queue.submit([encoder.finish()]);
    }};
  }
  function webgl(){
    const target=canvas(),gl=target.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false});
    if(!gl || gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER,gl.HIGH_FLOAT).precision<23)return;
    const program=gl.createProgram();
    function attach(type,source){
      const shader=gl.createShader(type);
      gl.shaderSource(shader,'#version 300 es\n'+source);
      gl.compileShader(shader);gl.attachShader(program,shader);gl.deleteShader(shader);
    }
    attach(gl.VERTEX_SHADER,`void main(){
      gl_Position=vec4(float((gl_VertexID<<1)&2)*2.0-1.0,float(gl_VertexID&2)*2.0-1.0,0.0,1.0);
    }`);
    attach(gl.FRAGMENT_SHADER,`
      precision highp float;
      uniform vec4 u[7];
      out vec4 outColor;
      void main(){
        vec4 view=u[0],size=u[1];
        vec2 pixel=floor(vec2(gl_FragCoord.x,size.y-gl_FragCoord.y));
        vec2 p,c,z=vec2(0.0),sq,delta;
        vec3 tint=vec3(1.0),color,rgb;
        float n,value=0.0,level=0.0,angle,count,grain,base;
        ${shade.replaceAll('vec2f','vec2').replaceAll('vec3f','vec3')}
        outColor=vec4(rgb,1.0);
      }`);
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))return;
    gl.useProgram(program);
    const uniforms=gl.getUniformLocation(program,'u[0]');
    target.addEventListener('webglcontextlost',()=>fail(target));
    return {target,draw(data,resized){
      if(resized)gl.viewport(0,0,target.width,target.height);
      gl.uniform4fv(uniforms,data);gl.drawArrays(gl.TRIANGLES,0,3);
    }};
  }
  function notify(){
    const list=waiters;waiters=[];
    for(const fn of list)fn();
  }
  function start(onReady){
    if(backend)return;
    if(starting){if(onReady)waiters.push(onReady);return startPromise;}
    if(attempt>=2)return;
    if(attempt===0&&navigator.gpu){
      if(onReady)waiters.push(onReady);
      starting=true;attempt=1;
      startPromise=webgpu().then(res=>{backend=res||null;}).catch(()=>{backend=null;}).then(()=>{
        if(!backend&&attempt<2){
          attempt=2;
          try{backend=webgl()||null}catch{backend=null}
        }
        starting=false;startPromise=null;notify();
      });
      return startPromise;
    }
    attempt=2;
    try{backend=webgl()||null}catch{backend=null}
  }
  function fail(target){
    if(backend?.target!==target)return;
    backend=null;lastKind=-1;start();
  }
  function canRender(job){
    const kind=ids.indexOf(job.id);
    if(kind<0)return false;
    // Burning Ship amplifies float rounding even at its initial viewport.
    if(job.id==='burning-ship' && !job.preview)return false;
    const step=job.span/Math.min(job.w,job.h);
    // Leave at least eight float32 steps between neighbours, even off centre.
    return job.zoom<=512 && step>=Math.max(1,Math.abs(job.cx),Math.abs(job.cy))*2**-20;
  }
  const data=new Float32Array(28);
  function render(job,palette){
    const {id,w,h,cx,cy,span,zoom}=job,kind=ids.indexOf(id);
    if(!backend||!canRender(job))return;
    const step=span/Math.min(w,h);
    const {target,draw}=backend;
    try{
      let resized=false;
      if(target.width!==w){target.width=w;resized=true;}
      if(target.height!==h){target.height=h;resized=true;}
      data[0]=cx;data[1]=cy;data[2]=step;data[3]=100+Math.round(Math.log2(zoom)*18);
      data[4]=w;data[5]=h;data[6]=kind;data[7]=0;
      if(kind!==lastKind){
        for(let i=0;i<5;i++){
          const rgb=palette[i],o=8+i*4;
          data[o]=rgb[0];data[o+1]=rgb[1];data[o+2]=rgb[2];data[o+3]=0;
        }
        lastKind=kind;
      }
      draw(data,resized);
      return target;
    }catch{fail(target)}
  }
  if(KX.gpuWarm)start();
  return {start,render,canRender:job=>Boolean(backend&&canRender(job)),pending:()=>starting};
})();
