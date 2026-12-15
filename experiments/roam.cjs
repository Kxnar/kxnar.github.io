// node experiments/roam.cjs > /tmp/seahorse-roam.html
// Standalone experiment. Only the source tiles are actual Mandelbrot renders.
const source = require('node:fs').readFileSync(__dirname+'/../ink/astral.js','utf8').split('window.KX')[0];
console.log(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Seahorse Valley · Free roam</title>
<style>
body{margin:0;background:#080b12;color:#ffedce;font:14px monospace}
canvas{display:block;width:100%;height:100dvh;touch-action:none;cursor:grab}
canvas:active{cursor:grabbing}
footer{position:fixed;bottom:16px;left:50%;transform:translateX(-50%);width:max-content;max-width:92%;padding:8px;background:#080b12de;text-align:center}
button{background:transparent;border:1px solid #edbb85;color:inherit;padding:7px 10px;font:inherit;cursor:pointer}
span{display:inline-block;padding:6px}
</style>
<canvas tabindex="0" aria-label="Endless fractal remix"></canvas>
<footer><span>Rendering Seahorse Valley…</span>
<button id="minus" aria-label="Zoom out">−</button>
<button id="plus" aria-label="Zoom in">+</button>
<button id="play">Play</button>
<button id="home">Reset</button></footer>
<script>
const canvas=document.querySelector('canvas'), ctx=canvas.getContext('2d',{alpha:false});
const info=document.querySelector('span'), auto=document.querySelector('#play');
const tiles=[], parents=[], pointers=new Map();
const size=1024, bleed=128, width=size-bleed;
const wrap=x=>x-Math.floor(x);
let x=.5,y=.5,phase=0,ready=false,playing=false,last=0,frame,dirty=false;
function side(){return Math.max(canvas.clientWidth,canvas.clientHeight)*1.32*4**phase}
function layer(level,cx,cy,scale,alpha){
  const pattern=tiles[level%tiles.length];
  const d=canvas.width/canvas.clientWidth;
  pattern.setTransform(new DOMMatrix([scale*d/width,0,0,scale*d/width,
    canvas.width/2-wrap(cx+bleed/(2*width))*scale*d,canvas.height/2-wrap(cy+bleed/(2*width))*scale*d]));
  ctx.globalAlpha=alpha;
  ctx.fillStyle=pattern;ctx.fillRect(0,0,canvas.width,canvas.height);
}
function draw(){
  dirty=false;
  if(!ready)return;
  const s=side(), level=parents.length;
  layer(level,x,y,s,1);
  // The incoming layer becomes the base at the next power of four.
  const t=Math.min(1,Math.max(0,(phase-.08)/.84));
  if(t>0)layer(level+1,x*4+.5,y*4+.5,s/4,t*t*(3-2*t));
}
function requestDraw(){
  if(!dirty){dirty=true;requestAnimationFrame(draw)}
}
function resize(){
  const d=Math.min(devicePixelRatio,1.5);
  canvas.width=Math.round(canvas.clientWidth*d);canvas.height=Math.round(canvas.clientHeight*d);
  draw();
}
function move(delta,ax=0,ay=0,dx=0,dy=0){
  // ax,ay are the new pointer relative to screen centre. Keep that
  // world point under the pointer, including while the pinch midpoint moves.
  const before=side();
  x+=(ax-dx)/before;y+=(ay-dy)/before;
  phase+=Math.max(delta,-parents.length-phase);
  while(phase>=1){
    const i=Math.floor(x*4+.5),j=Math.floor(y*4+.5);
    parents.push([i,j]);x=x*4+.5-i;y=y*4+.5-j;phase--;
  }
  while(phase<0&&parents.length){
    const [i,j]=parents.pop();x=(x+i-.5)/4;y=(y+j-.5)/4;phase++;
  }
  phase=Math.max(0,phase);
  x-=ax/side();y-=ay/side();
  if(!parents.length){x=wrap(x);y=wrap(y)}
  requestDraw();
}
function tick(now){
  if(last)move(Math.min(80,now-last)/5200);
  last=now;frame=requestAnimationFrame(tick);
}
function play(on){
  playing=on;auto.textContent=on?'Pause':'Play';last=0;
  cancelAnimationFrame(frame);if(on)frame=requestAnimationFrame(tick);
}
function reset(){
  play(false);parents.length=0;x=y=.5;phase=0;requestDraw();
}
auto.onclick=()=>play(!playing);
document.querySelector('#home').onclick=reset;
document.querySelector('#minus').onclick=()=>move(-.2);
document.querySelector('#plus').onclick=()=>move(.2);
onresize=resize;resize();
function point(e){
  const r=canvas.getBoundingClientRect();
  return [e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2];
}
canvas.onwheel=e=>{
  e.preventDefault();move(Math.max(-.5,Math.min(.5,-e.deltaY*(e.deltaMode?16:1)*.0015)),...point(e));
};
function gesture(){
  const [a,b]=pointers.values();
  if(!b)return [...a,1];
  return [(a[0]+b[0])/2,(a[1]+b[1])/2,Math.max(1,Math.hypot(a[0]-b[0],a[1]-b[1]))];
}
canvas.onpointerdown=e=>{
  if(e.button!==0)return;
  canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,point(e));
};
canvas.onpointermove=e=>{
  if(!pointers.has(e.pointerId))return;
  const [u,v,g]=gesture();pointers.set(e.pointerId,point(e));
  const [a,b,h]=gesture();move(Math.log2(h/g)/2,a,b,a-u,b-v);
};
canvas.onlostpointercapture=canvas.onpointercancel=canvas.onpointerup=e=>pointers.delete(e.pointerId);
onkeydown=e=>{
  if(e.metaKey||e.ctrlKey||e.altKey)return;
  switch(e.key){
    case 'ArrowLeft':move(0,0,0,48,0);break;
    case 'ArrowRight':move(0,0,0,-48,0);break;
    case 'ArrowUp':move(0,0,0,0,48);break;
    case 'ArrowDown':move(0,0,0,0,-48);break;
    case '+':case '=':move(.12);break;
    case '-':move(-.12);break;
    case '0':reset();break;
    case ' ':if(e.target.tagName==='BUTTON')return;play(!playing);break;
    default:return;
  }
  e.preventDefault();
};
// Overlap opposite edges with complementary weights to remove hard seams.
function makeTile(data){
  const tile=document.createElement('canvas');tile.width=tile.height=width;
  const brush=tile.getContext('2d'),out=brush.createImageData(width,width);
  const weight=i=>i>=bleed?1:.5-.5*Math.cos(Math.PI*i/bleed);
  for(let j=0;j<width;j++)for(let i=0;i<width;i++){
    const a=weight(i),b=weight(j),k=(j*width+i)*4;
    const p=(j*size+i)*4,q=p+(i<bleed?width*4:0),r=j<bleed?size*width*4:0;
    for(let c=0;c<3;c++)out.data[k+c]=
      b*(a*data[p+c]+(1-a)*data[q+c])+(1-b)*(a*data[p+r+c]+(1-a)*data[q+r+c]);
    out.data[k+3]=255;
  }
  brush.putImageData(out,0,0);tiles.push(ctx.createPattern(tile,'repeat'));
}
const code=${JSON.stringify(source)}+\`
onmessage=({data:w})=>{
 for(const [cx,cy,zoom] of [[-.74365,.13183,1],[-.7442134270891177,.13160516077378026,100000],[-.743643887037151,.13182590420533,22]]){
   const data=renderField({id:'mandelbrot',cx,cy,w,h:w,span:.005/zoom,zoom});
   postMessage(data,[data.buffer]);
 }
}\`;
const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
const worker=new Worker(url);
worker.onmessage=({data})=>{
  makeTile(data);
  if(tiles.length===3){
    worker.terminate();URL.revokeObjectURL(url);ready=true;draw();
    info.textContent='Drag to pan · Scroll or pinch to zoom';
  }
};
worker.postMessage(size);
</script>`);
