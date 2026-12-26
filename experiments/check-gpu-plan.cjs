// Run from the site root. Exercise plan reuse away from the boundary scenes in truth.json.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const source=fs.readFileSync('ink/astral-gpu.js','utf8').split('window.KX')[0];
const fieldPlan=Function(source+';return fieldPlan')();
for(const kind of [2,3,4]){
  const p=fieldPlan(kind),R=1e-12;
  p.anchor(-(1n<<445n),1n<<444n);
  // This view contracts to a fixed point. The common prefix used to run forever.
  const grow=p.ref.grow;
  p.ref.grow=n=>{assert(n<51000,'unbounded orbit');grow(n)};
  const s=p.prefix(R);
  assert(s.n<1000);
  assert(p.trace(s,R/2,0,50000)<0);
}
const plan=fieldPlan(2);
for(const x of [1n,2n]){
  plan.anchor(-x*(1n<<446n),1n<<443n);
  plan.zero.grow(1000);
  assert(plan.skips(1e-12),'a new orbit needs its own table, even at the same zoom and version');
  assert(!plan.skips(1e-12));
  const s=plan.prefix(1e-12);
  assert(plan.survey(s,640,360,1e-15,0,0,Infinity).complete);
  assert(plan.survey(s,640,360,1e-15,0,0,Infinity).work>0);
}
console.log('Interior prefixes, survey reset and skip table reuse passed');
