// The colour and iteration-limit rules every backend must share, written for clarity rather than speed.
// Backends may use tables and SIMD, but must stay within 2/255 per channel of shade() for the same inputs.

// The palette waves are functions of the smooth escape count. Near the set the count changes by more than a
// wave per pixel, which one sample turns into noise. Each wave is therefore faded by its frequency times
// `slope`, the mean absolute change of the count between a pixel and its neighbours, and leaves its average.
// Dense regions also darken, so the body of the set stays dark without calling escaping points interior.
const PI=Math.PI,DENSITY=.75,STEEP=40;
const fade=(slope,frequency)=>Math.exp(-.175*(slope*frequency)**2);

// Neighbours: left, right, up, down, whichever exist (a worker may leave out rows outside its strip).
// An interior neighbour counts as STEEP. Interior pixels need no slope.
function slopeOf(count,neighbours){
  if(count<0||!neighbours.length)return 0;
  return neighbours.reduce((sum,n)=>sum+(n<0?STEEP:Math.min(STEEP,Math.abs(n-count))),0)/neighbours.length;
}

// Same grain everywhere, from the pixel position alone, so strips and tiles need no shared random state.
const fract=v=>v-Math.floor(v);
const grain=(x,y)=>fract(52.982*fract(x*.06711+y*.005837));

// palette: five [r,g,b]. px,py: world position. wave: the slow background swell, 0 in previews.
function shade(count,slope,palette,x,y,px,py,preview=false){
  const wave=preview?0:3*Math.sin(px*7+Math.sin(py*8+px));
  const base=2+10*grain(x,y)+wave,ground=[base,base+3,base+10];
  if(count<0)return ground;
  const root=Math.sqrt(Math.max(.01,count)),angle=2.82*root-.18,slow=1.41/root;
  const line=(.5+.5*Math.cos(PI*count))**14,sharp=fade(slope,PI);
  let value=.4+.34*Math.cos(angle)*fade(slope,slow)+.17*Math.cos(2.8*angle)*fade(slope,2.8*slow)
    +.085*Math.cos(2*PI*count)*fade(slope,2*PI)+.23*(line*sharp+.14945*(1-sharp));
  value=4*Math.min(1,Math.max(0,value));
  const level=(1-Math.exp(-.135*Math.max(0,count)))*(1-DENSITY*(1-fade(slope,.55)));
  const k=Math.min(3,Math.floor(value)),t=value-k;
  return ground.map((g,c)=>g+(palette[k][c]+(palette[k+1][c]-palette[k][c])*t)*level);
}

// Iteration limit from a 32 by 18 grid of counts over the view. Four times the 99th percentile of the
// escaping probes, rounded up to a power of sqrt(2). Keep the previous limit while it is between the new
// value and twice the new value, so neighbouring frames do not flip pixels between interior and coloured.
const MIN_LIMIT=200,MAX_LIMIT=50000;
function iterationLimit(probes,previous=0){
  const escaped=probes.filter(c=>c>=0).sort((a,b)=>a-b);
  const want=Math.max(MIN_LIMIT,4*(escaped[Math.floor(.99*escaped.length)]||0));
  const limit=Math.min(MAX_LIMIT,Math.ceil(2**(Math.ceil(2*Math.log2(want))/2)));
  return previous>=limit&&previous<=2*limit?previous:limit;
}
module.exports={shade,slopeOf,grain,iterationLimit,STEEP,MIN_LIMIT,MAX_LIMIT};
