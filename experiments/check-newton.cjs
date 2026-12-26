// Direct 448-fractional-bit iteration with no skipped steps or denominator bias.
const fs=require('node:fs'),assert=require('node:assert/strict');
const site=fs.existsSync('ink/astral.js');
const src=fs.readFileSync(site?'ink/astral.js':'engine.js','utf8').split('window.KX')[0];
const load=()=>Function(src+';return {renderField,fieldPalette}')();
const {renderField:js,fieldPalette}=load(),wasm=load().renderField;
assert(wasm.initWasm(fs.readFileSync(site?'ink/astral-kernels.wasm':'kernels/kernels.wasm')));
const Q=1n<<448n,Q3=Q**3n;
function reference(x,y){
  if(!x&&!y)return 120;
  let shade;
  for(let n=0;n<1800;n++){
    const den=(x*x+y*y)**2n;
    const u=(2n*x+(x*x-y*y)*Q3/den)/3n,v=(2n*y-2n*x*y*Q3/den)/3n;
    const step=(u-x)**2n+(v-y)**2n;
    if(shade===undefined&&step*1000000000n<Q*Q)shade=n%40;
    if(step*10n**40n<Q*Q)return (u>0n?0:v>0n?40:80)+shade;
    x=u;y=v;
  }
  throw Error('Unresolved reference');
}
const colors=fieldPalette('newton');
function tint(code){
  if(code===120)return [0,0,0];
  const n=code%40,pos=Math.round((.5+.5*Math.cos(n*1.33))*1023)/256,i=pos|0;
  return colors[i].map((v,c)=>(v+(colors[i+1][c]-v)*(pos-i))*Math.min(1,(n+1)*.084)
    *(code>=80&&c===2?1.75:code>=40&&code<80&&c===1?.47:1));
}
for(const zoom of [1e4,1e5,1e6,1e100]){
  const w=zoom>1e5?12:64,h=w,span=2.05/zoom,unit=span/w;
  const job={id:'newton',zoom,w,h,cx:0,cy:0,span};
  if(zoom>1e5)Object.assign(job,{fx:0n,fy:0n});
  const frames=[js(job),wasm(job)];
  let s=14739^0x9e3779b9;
  for(let j=0,k=0;j<h;j++)for(let i=0;i<w;i++,k+=4){
    const x=(i-w/2)*unit,y=(j-h/2)*unit;
    const code=reference(BigInt(x*2**448),BigInt(y*2**448));
    s^=s<<13;s^=s>>>17;s^=s<<5;
    const base=2+(s&1023)*.009765625+(zoom>1e5?0:3*Math.sin(7*x+Math.sin(8*y+x)));
    const expected=Uint8ClampedArray.from(tint(code).map((t,c)=>base+[0,3,10][c]+t));
    for(const frame of frames)for(let c=0;c<3;c++){
      assert(Math.abs(frame[k+c]-expected[c])<=1,
        zoom+' at '+i+','+j+' expected '+expected+' got '+frame.slice(k,k+3));
    }
  }
  console.log(zoom,w*h-1,'basins and one pole match on both backends');
}
// A nonzero pixel so close to the pole that even the scaled step exhausts
// the deep budget must be indistinguishable from the untinted background.
for(const render of [js,wasm]){
  const job={id:'newton',zoom:1e6,w:4,h:2,cx:0,cy:0,fx:0n,fy:0n,span:2.05e-6,preview:true};
  const background=render(job).slice(24,28);
  assert.deepEqual(render({...job,fx:1n}).slice(24,28),background);
}
