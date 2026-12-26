// node experiments/check-limbs.cjs from the renderer root. The wrapper
// exercises the actual static helpers without adding exports to the site.
const fs=require('node:fs'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const site=fs.existsSync('ink/astral-kernels.c');
const kernel=site?'ink/astral-kernels.c':'kernels/kernels.c';
const src=fs.readFileSync(site?'ink/astral.js':'engine.js','utf8').split('window.KX')[0];
const render=Function(src+';return renderField')();
const deltaTest=fs.readFileSync(kernel,'utf8').includes('static void add_displacement(')
  ?'EXPORT void delta(uint32_t* p,double d){add_displacement(p,d);}':'';
const wasm=execFileSync('clang',['--target=wasm32','-O3','-msimd128','-mbulk-memory','-fno-builtin',
  '-ffp-contract=off','-nostdlib','-Wl,--no-entry','-Wl,--export-dynamic','-x','c','-','-o','-'],{
  input:`#include "${kernel}"
  ${deltaTest}
  EXPORT double check(const uint32_t* a,const uint32_t* b,uint32_t* out) {
    u480_sqr(a,out);
    u480_mul(a,b,out+30);
    signed_u960_shr448(0,out+30,out+60);
    signed_u960_shr448(1,out+30,out+76);
    fp512_add(out+92,a,b);
    fp512_abs(a,out+108);
    return fp512_to_double(a);
  }`});
assert(render.initWasm(wasm));
const {ex,memory,writeFP512,ensure}=render._w;
const ptr=ex.get_heap_base();
ensure(ptr+4096);
const u=new Uint32Array(memory.buffer,ptr,256);
const read=(start,n)=>{
  let x=0n;
  while(n>0){n--;x=x*4294967296n+BigInt(u[start+n]);}
  return x;
};
const Q=1n<<448n,mask=(1n<<480n)-1n;
function check(a,b){
  writeFP512(u,0,a);writeFP512(u,16,b);
  assert.equal(read(0,16),BigInt.asUintN(512,a));
  assert.equal(read(16,16),BigInt.asUintN(512,b));
  const f=ex.check(ptr,ptr+64,ptr+128);
  const x=a&mask,y=b&mask;
  assert.equal(read(32,30),x*x,'square '+x.toString(16));
  assert.equal(read(62,30),x*y);
  assert.equal(read(92,16),x*y>>448n);
  assert.equal(read(108,16),BigInt.asUintN(512,-(x*y)>>448n));
  assert.equal(read(124,16),BigInt.asUintN(512,a+b));
  assert.equal(read(140,16),a<0n?-a:a);
  assert.equal(f,Number(a)/2**448);
}
let seed=0x7531c0de;
function random(){
  let x=0n;
  for(let i=0;i<16;i++){
    seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
    x=(x<<32n)+BigInt(seed>>>0);
  }
  return BigInt.asIntN(512,x);
}
const tip=2n*Q-(Q>>80n);
check(tip,tip);
for(let i=0n;i<512n;i++){
  const bit=1n<<i;
  check(-bit,bit-1n);
  check(bit-1n,mask);
  if(i<511n)check(bit,random());
}
for(let i=0n;i<15n;i++)for(let j=i+1n;j<=15n;j++){
  const run=(1n<<(32n*j))-(1n<<(32n*i));
  check(run,run);check(-run,random());
}
for(let i=0;i<4096;i++)check(random(),random());

if(ex.delta){
  for(let exponent=-500;exponent<=8;exponent++)for(const sign of [-1,1]){
    const a=random();
    for(const d of [sign*2**exponent,sign*1.375*2**exponent,sign*Math.PI*2**exponent]){
      writeFP512(u,0,a);
      ex.delta(ptr,d);
      assert.equal(read(0,16),BigInt.asUintN(512,a+BigInt(Math.round(d*2**448))));
    }
  }
}

// Includes the subtraction, doubling, sign and carry logic in the orbit itself.
function orbit(kind,cr,ci){
  u.fill(0);writeFP512(u,32,cr);writeFP512(u,48,ci);
  const last=ex.compute_deep_orbit(kind,ptr,ptr+64,ptr+128,ptr+192,64,ptr+256);
  const actual=new Float64Array(memory.buffer,ptr+256,130);
  let x=0n,y=0n;
  for(let n=0;;n++){
    const a=Number(x)/2**448,b=Number(y)/2**448;
    assert.equal(actual[2*n],a);assert.equal(actual[2*n+1],b);
    if(n===64||a*a+b*b>=256){assert.equal(n,last);break;}
    const product=2n*x*y;
    const im=kind===4||kind===3&&product<0n?-product:product;
    [x,y]=[((x*x-y*y)>>448n)+cr,(im>>448n)+ci];
  }
}
orbit(0,-tip,0n);
for(const kind of [0,3,4])for(let i=0;i<128;i++){
  orbit(kind,BigInt.asIntN(450,random()),BigInt.asIntN(449,random()));
}
console.log('Fixed-point helpers and 385 reference orbits match BigInt');
