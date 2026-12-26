// node experiments/check-gpu-recovery.cjs [case ...]. Use the same CHROME and NODE_PATH as check-gpu.
const {chromium}=require('playwright');
const fs=require('node:fs'),assert=require('node:assert/strict');
const cases=['allocation','upload','framebuffer','null-fence','failed-fence','stuck-fence',
  'lost','rejected','restored','both','hidden','close','cpu','mixed','newton','home'];
const selected=process.argv.slice(2);
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--enable-unsafe-webgpu',
    '--ignore-gpu-blocklist','--enable-features=Vulkan','--use-angle=vulkan','--enable-gpu']});
  try{
    for(const fault of selected.length?selected:cases){
      assert(cases.includes(fault));
      const big=['close','hidden','cpu','newton'].includes(fault);
      const page=await browser.newPage({viewport:big?{width:1800,height:1400}:{width:320,height:180},reducedMotion:'reduce'});
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      let requests=0;
      try{
        await page.addInitScript(fault=>{
          const gpu=fault==='rejected'||fault==='both';
          if(!gpu)Object.defineProperty(navigator,'gpu',{value:undefined});
          window.n={draws:0,polls:0,reads:0,cpu:0,hit:0};
          const wrap=(proto,key,fn)=>{
            const old=proto[key];
            proto[key]=function(...args){return fn(this,old.bind(this),args)};
          };
          const G=WebGL2RenderingContext.prototype;
          wrap(HTMLCanvasElement.prototype,'getContext',(el,call,args)=>{
            if(args[0]==='webgl2'&&gpu)return null;
            const ctx=call(...args);
            if(args[0]==='webgl2')window.gl=ctx;
            return ctx;
          });
          if(gpu){
            wrap(GPUCanvasContext.prototype,'configure',(_,call,args)=>{
              window.device=args[0].device;return call(...args);
            });
            if(fault==='rejected')wrap(GPUQueue.prototype,'onSubmittedWorkDone',()=>{
              n.hit++;return Promise.reject(Error('simulated device failure'));
            });
          }
          wrap(G,'texImage2D',(gl,call,args)=>{
            if(fault==='allocation'&&args[2]===gl.RG32F){args[3]=-1;n.hit++}
            return call(...args);
          });
          wrap(G,'texSubImage2D',(gl,call,args)=>{
            if(fault==='upload'){args[2]=-1;n.hit++}
            return call(...args);
          });
          if(fault==='framebuffer')wrap(G,'checkFramebufferStatus',gl=>{n.hit++;return gl.FRAMEBUFFER_INCOMPLETE_ATTACHMENT});
          if(fault==='null-fence')wrap(G,'fenceSync',()=>{n.hit++;return null});
          wrap(G,'getSyncParameter',(gl,call,args)=>{
            n.polls++;
            if(fault==='failed-fence'){n.hit++;return null}
            if(fault==='stuck-fence'){n.hit++;return gl.UNSIGNALED}
            return call(...args);
          });
          wrap(G,'drawArrays',(gl,call,args)=>{
            n.draws++;
            const result=call(...args);
            if(n.draws===1&&window.interrupt)queueMicrotask(window.interrupt);
            return result;
          });
          wrap(CanvasRenderingContext2D.prototype,'drawImage',(ctx,call,args)=>{
            if(ctx.canvas.id==='field')n.reads++;
            return call(...args);
          });
        },fault);
        await page.route('**/*',route=>{
          const u=new URL(route.request().url()),file='.'+u.pathname;
          if(u.origin!=='https://local.test'||!fs.existsSync(file))return route.abort();
          if(file==='./ink/astral-gpu.js'){
            requests++;
            if(fault==='mixed')return route.fulfill({contentType:'text/javascript',body:`
              KX.fieldGPU={start(){},pending:()=>false,canRender:()=>true,render(){}};`});
          }
          if(file!=='./ink/astral.js')return route.fulfill({path:file});
          return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(file,'utf8')
            .replace('function display(job,result){','function display(job,result){if(!job.preview)n.cpu++;')
            .replace('return {open,stop,reach,',`window.probe={
              settled:()=>!!cached&&!cached.preview&&cached.request===request&&!inFlight,
              gpu:()=>!!cached?.gpu,id:()=>cached?.id,
              cpu:()=>change(windows.findIndex(w=>w[0]==='fern'))
            };return {open,stop,reach,`)});
        });
        await page.goto('https://local.test/index.html');
        if(fault==='home'){
          assert.equal(requests,0,'GPU downloaded by home');
          await page.evaluate(()=>KX.astral.open('julia'));
          await page.waitForFunction(()=>probe.settled()&&probe.gpu());
          assert.equal(requests,1);
        }else{
          const result=await page.evaluate(async fault=>{
            const wait=ms=>new Promise(d=>setTimeout(d,ms));
            const until=async test=>{
              const end=performance.now()+7000;
              while(!test()){if(performance.now()>end)throw Error('watchdog '+JSON.stringify(n));await wait(20)}
            };
            const id=fault==='newton'?'newton':fault==='close'||fault==='cpu'||fault==='hidden'?'burning-ship':'dendrite';
            await KX.fieldGPU?.start();
            await KX.fieldGPU?.prepare?.(id);
            const hide=value=>{
              Object.defineProperty(document,'hidden',{value,configurable:true});
              document.dispatchEvent(new Event('visibilitychange'));
            };
            if(['hidden','close','cpu'].includes(fault))window.interrupt=()=>{
              n.hit++;n.at=n.draws;
              if(fault==='hidden')hide(true);
              else if(fault==='close')KX.astral.stop();
              else probe.cpu();
            };
            KX.astral.open(id);
            if(window.interrupt){
              await until(()=>n.hit);await wait(300);n.after=n.draws;
              if(fault==='hidden'){hide(false);await until(()=>probe.settled());await wait(100)}
              if(fault==='close')return {...n,width:gl.canvas.width,height:gl.canvas.height};
              if(fault==='cpu')await until(()=>probe.settled()&&probe.id()==='fern');
            }
            await until(()=>probe.settled());
            if(['lost','both','restored'].includes(fault)){
              const canvases=['field','growth'].map(id=>document.getElementById(id));
              if(fault!=='lost')for(const c of canvases)c.dispatchEvent(new Event('contextlost'));
              if(fault==='both')device.destroy();
              if(fault==='lost')gl.getExtension('WEBGL_lose_context').loseContext();
              if(fault!=='restored')await wait(300);
              if(fault!=='lost')for(const c of canvases){
                c.width=c.width;c.dispatchEvent(new Event('contextrestored'));
              }
              await wait(350);
            }
            if(fault==='rejected')await until(()=>n.cpu>0);
            if(fault.endsWith('fence'))await wait(fault==='stuck-fence'?2800:250);
            await until(()=>probe.settled());
            const field=document.querySelector('#field');
            const data=field.getContext('2d').getImageData(0,0,field.width,field.height).data;
            let lit=0;
            for(let i=0;i<data.length;i+=4)lit+=data[i]>60;
            return {...n,gpu:probe.gpu(),lit};
          },fault);
          console.log(fault,result);
          if(['close','cpu','hidden'].includes(fault)){
            assert(result.hit&&result.after===result.at,'new submissions after cancellation');
            if(fault==='close')assert(result.width*result.height<=1,'GPU canvas retained');
            if(fault==='hidden')assert(result.gpu&&result.draws>result.after,'did not resume');
          }else{
            assert(result.lit>50,'black field');
            if(fault==='newton')assert.equal(result.draws,1,'repeated full Newton pass');
            else if(fault!=='restored')assert(result.cpu&&!result.gpu,'no CPU recovery');
            if(fault.endsWith('fence'))assert(result.polls<600,'unbounded fence polling');
          }
        }
        assert.deepEqual(errors,[]);
        console.log('PASS',fault);
      }catch(e){console.error('FAIL',fault,e.message);process.exitCode=1}
      finally{await page.close()}
    }
  }finally{await browser.close()}
})();
