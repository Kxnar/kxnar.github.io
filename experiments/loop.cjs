// node experiments/loop.cjs > /tmp/seahorse.html
// Standalone demonstration. Embed only the site's CPU renderer.
const source = require('node:fs').readFileSync(__dirname+'/../ink/astral.js','utf8').split('window.KX')[0];
console.log(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Seahorse Valley · Infinite loop</title>
<style>
body{margin:0;background:#080b12;color:#ffedce;font:14px monospace}
canvas{position:fixed;inset:0;width:100%;height:100%;touch-action:none}
footer{position:fixed;bottom:18px;left:50%;transform:translateX(-50%);width:max-content;max-width:95%;padding:10px;background:#080b12de;text-align:center}
button{background:transparent;border:1px solid #edbb85;color:inherit;padding:7px 12px;font:inherit;cursor:pointer}
</style>
<canvas></canvas><footer><span>Rendering Seahorse Valley…</span> <button>Play</button></footer>
<script>
const canvas=document.querySelector('canvas'), ctx=canvas.getContext('2d',{alpha:false});
const play=document.querySelector('button'), info=document.querySelector('span');
const tile=document.createElement('canvas'), t=tile.getContext('2d');
const size=1280, ratio=3.0014400202284786, angle=-.0438932634335098;
tile.width=tile.height=size;
let phase=0, playing=false, last=0, ready=false, frame;
function draw(){
  if(!ready)return;
  const w=canvas.width,h=canvas.height;
  ctx.setTransform(1,0,0,1,w/2,h/2);
  // A copy is already opaque across the viewport before the previous
  // outer layer disappears. Every inner copy shares its parent's motion.
  let side=1.45*Math.hypot(w,h)*ratio**phase;
  for(let i=0;side>=.35;i++,side/=ratio){
    ctx.save();ctx.rotate((phase-i)*angle);
    ctx.drawImage(tile,-side/2,-side/2,side,side);ctx.restore();
  }
}
function resize(){
  const dpr=Math.min(devicePixelRatio,1.5);
  canvas.width=Math.round(innerWidth*dpr);canvas.height=Math.round(innerHeight*dpr);draw();
}
function zoom(delta){phase+=delta;phase-=Math.floor(phase);draw()}
function tick(now){
  if(last)zoom(Math.min(80,now-last)/4200);
  last=now;frame=requestAnimationFrame(tick);
}
play.onclick=()=>{
  playing=!playing;play.textContent=playing?'Pause':'Play';
  if(playing){last=0;frame=requestAnimationFrame(tick)}else cancelAnimationFrame(frame);
};
onresize=resize;resize();
canvas.onwheel=e=>{e.preventDefault();zoom(-e.deltaY*(e.deltaMode?16:1)*.0015)};
onkeydown=e=>{
  if(['+','=','ArrowUp','-','ArrowDown'].includes(e.key))zoom(['-','ArrowDown'].includes(e.key)?-.08:.08);
  if(e.code==='Space'){e.preventDefault();play.click()}
};
let drag;
canvas.onpointerdown=e=>{drag=e.clientY;canvas.setPointerCapture(e.pointerId)};
canvas.onpointermove=e=>{if(drag!=null){zoom((drag-e.clientY)/300);drag=e.clientY}};
canvas.onlostpointercapture=()=>drag=null;
const url=URL.createObjectURL(new Blob([\`${source}
onmessage=({data:w})=>{
 const pixels=renderField({id:'mandelbrot',cx:-.7442134270891177,cy:.13160516077378026,w,h:w,span:.005/100000,zoom:100000});
 postMessage(pixels,[pixels.buffer]);
}\`],{type:'text/javascript'}));
const worker=new Worker(url);
worker.onmessage=({data})=>{
  t.putImageData(new ImageData(data,size,size),0,0);
  const mask=t.createRadialGradient(size/2,size/2,0,size/2,size/2,size/2);
  mask.addColorStop(.71,'black');mask.addColorStop(1,'transparent');
  t.globalCompositeOperation='destination-in';t.fillStyle=mask;t.fillRect(0,0,size,size);
  worker.terminate();URL.revokeObjectURL(url);ready=true;draw();
  info.textContent='Scroll, drag vertically or use ↑ ↓';
};
worker.postMessage(size);
</script>`);
