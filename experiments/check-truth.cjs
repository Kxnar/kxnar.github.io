// node experiments/check-truth.cjs [--no-fail] [--js astral.js] [--wasm astral-kernels.wasm]
// Compares both the JS evaluator and WASM kernels against experiments/truth.json.
const fs=require('node:fs');
const path=require('node:path');
const args=process.argv.slice(2);
const noFail=args.includes('--no-fail');
const getArg=(flag,def)=>{const i=args.indexOf(flag);return i>=0&&i+1<args.length?args[i+1]:def};
const jsPath=getArg('--js',path.join(__dirname,'../ink/astral.js'));
const wasmPath=getArg('--wasm',path.join(__dirname,'../ink/astral-kernels.wasm'));
const truth=JSON.parse(fs.readFileSync(path.join(__dirname,'truth.json'),'utf8'));
const S448=2**448;
const parse=s=>{
  const neg=s[0]==='-';
  const [i,f='']=s.replace('-','').split('.');
  const v=BigInt(i+f)*(1n<<448n)/10n**BigInt(f.length);
  return neg?-v:v;
};
function loadRender(file){
  const src=fs.readFileSync(file,'utf8').split('window.KX')[0];
  return Function(src+'\nreturn renderField')();
}
const renderJS=loadRender(jsPath);
const renderWasm=loadRender(jsPath);
if(!renderWasm.initWasm(fs.readFileSync(wasmPath))){
  console.error('Failed to init WASM:',wasmPath);
  process.exit(1);
}

function score(expected,actual,stable){
  const all={agree:0,falseInt:0,falseEsc:0,badCnt:0,n:0};
  const stb={agree:0,falseInt:0,falseEsc:0,badCnt:0,n:0};
  for(let i=0;i<expected.length;i++){
    const t=expected[i],g=actual[i],isStb=!stable||stable[i]==='1';
    let key;
    if(t<0&&g<0)key='agree';
    else if(t>=0&&g<0)key='falseInt';
    else if(t<0&&g>=0)key='falseEsc';
    else if(Math.abs(g-t)<0.05)key='agree';
    else key='badCnt';
    all[key]++;all.n++;
    if(isStb){stb[key]++;stb.n++;}
  }
  return {all,stb};
}

const t0=performance.now();
const zero=()=>({agree:0,falseInt:0,falseEsc:0,badCnt:0,n:0});
const add=(dst,src)=>{for(const k of ['agree','falseInt','falseEsc','badCnt','n'])dst[k]+=src[k]};
const totJSAll=zero(),totJSStb=zero(),totWAll=zero(),totWStb=zero();
let minWStb=100,minWStbScene='',minJSStb=100,jsWasmDiffs=0,jsWasmStbDiffs=0;

console.log(
  '#  Scene            Kind          Zoom       | JS stable (all%)  fI/fE/er | WASM stable (all%) fI/fE/er | J!=W'
);
console.log('-'.repeat(112));

for(let si=0;si<truth.length;si++){
  const s=truth[si];
  const fx=parse(s.x),fy=parse(s.y);
  const cx=Number(fx)/S448,cy=Number(fy)/S448;
  const job={id:s.id,w:512,h:512,span:s.span,cx,cy,zoom:s.zoom,points:s.points};
  if(s.zoom>1e5){job.fx=fx;job.fy=fy;}
  const outJS=renderJS(job);
  const outW=renderWasm(job);
  const rJS=score(s.counts,outJS,s.stable);
  const rW=score(s.counts,outW,s.stable);
  let diff=0,sdiff=0;
  for(let i=0;i<s.counts.length;i++){
    const a=outJS[i],b=outW[i];
    if((a<0)!==(b<0)||(a>=0&&Math.abs(a-b)>=0.05)){
      diff++;
      if(!s.stable||s.stable[i]==='1')sdiff++;
    }
  }
  jsWasmDiffs+=diff;jsWasmStbDiffs+=sdiff;
  add(totJSAll,rJS.all);add(totJSStb,rJS.stb);
  add(totWAll,rW.all);add(totWStb,rW.stb);
  const pct=r=>r.n?100*r.agree/r.n:100;
  const pJSs=pct(rJS.stb),pJSa=pct(rJS.all);
  const pWs=pct(rW.stb),pWa=pct(rW.all);
  if(rJS.stb.n&&pJSs<minJSStb)minJSStb=pJSs;
  if(rW.stb.n&&pWs<minWStb){minWStb=pWs;minWStbScene=`#${si} ${s.name} ${s.id} z=${s.zoom.toExponential(1)}`;}
  const fmt=(ps,pa,r)=>`${ps.toFixed(1).padStart(5)}% (${pa.toFixed(1).padStart(5)}%) ${String(r.falseInt).padStart(3)}/${String(r.falseEsc).padStart(2)}/${String(r.badCnt).padStart(2)}`;
  console.log(
    `${String(si).padStart(2)} ${s.name.padEnd(16)} ${s.id.padEnd(13)} ${s.zoom.toExponential(1).padEnd(10)} | ${fmt(pJSs,pJSa,rJS.stb).padEnd(26)} | ${fmt(pWs,pWa,rW.stb).padEnd(27)} | ${String(sdiff).padStart(2)}/${String(diff).padStart(2)}`
  );
}
const elapsed=((performance.now()-t0)/1000).toFixed(2);
const oJSs=100*totJSStb.agree/totJSStb.n,oJSa=100*totJSAll.agree/totJSAll.n;
const oWs=100*totWStb.agree/totWStb.n,oWa=100*totWAll.agree/totWAll.n;
console.log('-'.repeat(112));
console.log(
  `STABLE (${totWStb.n}/${totWAll.n} pts, ${elapsed}s): JS ${oJSs.toFixed(2)}% (fInt=${totJSStb.falseInt} fEsc=${totJSStb.falseEsc} err=${totJSStb.badCnt}, min=${minJSStb.toFixed(1)}%) | WASM ${oWs.toFixed(2)}% (fInt=${totWStb.falseInt} fEsc=${totWStb.falseEsc} err=${totWStb.badCnt}, min=${minWStb.toFixed(1)}% @ ${minWStbScene}) | J!=W=${jsWasmStbDiffs}`
);
console.log(
  `ALL    (${totWAll.n} pts): JS ${oJSa.toFixed(2)}% (fInt=${totJSAll.falseInt} fEsc=${totJSAll.falseEsc} err=${totJSAll.badCnt}) | WASM ${oWa.toFixed(2)}% (fInt=${totWAll.falseInt} fEsc=${totWAll.falseEsc} err=${totWAll.badCnt}) | J!=W=${jsWasmDiffs}`
);
if(!noFail&&(oWs<99.9||minWStb<99.0)){
  console.error(`FAIL: WASM stable overall ${oWs.toFixed(2)}% (need >=99.9%), min scene ${minWStb.toFixed(2)}% (need >=99.0%)`);
  process.exit(1);
}
