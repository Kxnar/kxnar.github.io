// A small instrument shared by the two editions. Nothing runs until a gesture.
window.KX = window.KX || {};
KX.sound = (() => {
  'use strict';
  const Audio=window.AudioContext||window.webkitAudioContext;
  if(!Audio)return ()=>{};
  const buttons=document.querySelectorAll('button.sound');
  let enabled=true,context,master,noise,phrase;
  try {enabled=localStorage.getItem('kx-sound')!=='off'} catch {}
  function sync(){
    for(const button of buttons){
      button.setAttribute('aria-pressed',enabled);
      button.title=enabled?'Mute sound effects':'Enable sound effects';
    }
  }
  function unlock(){
    if(!enabled)return;
    try {
      if(!context){
        context=new Audio();
        master=context.createGain();
        master.connect(context.destination);
        noise=context.createBuffer(1,context.sampleRate,context.sampleRate);
        const samples=noise.getChannelData(0);
        for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
      }
      if(context.state!=='running')context.resume().catch(()=>{});
    } catch { enabled=false;sync() }
  }
  for(const button of buttons){
    button.hidden=false;
    button.setAttribute('aria-label','Sound effects');
    button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h4l5-5v16l-5-5H3Z"/><path class="waves" d="M16 8q4 4 0 8m3-11q7 7 0 14"/><path class="mute" d="m16 9 6 6m0-6-6 6"/></svg>';
    button.onclick=()=>{
      enabled=!enabled;
      sync();
      try {localStorage.setItem('kx-sound',enabled?'on':'off')} catch {}
      if(enabled)unlock();
      if(!context)return;
      master.gain.setTargetAtTime(enabled?1:0,context.currentTime,.006);
      if(!enabled)phrase?.gain.setTargetAtTime(0,context.currentTime,.006);
    };
  }
  sync();
  for(const name of ['pointerdown','keydown','click']){
    document.addEventListener(name,e=>{
      if(e.isTrusted&&!e.target.closest?.('.sound')&&context?.state!=='running')unlock();
    },true);
  }

  const gaps={hover:100,zoom:130,pan:320,page:70,sweep:70};
  const last={};
  function play(cue,pitch=1){
    if(!enabled||!context||document.hidden)return;
    if(cue==='leave'){
      phrase?.gain.setTargetAtTime(0,context.currentTime,.012);
      return;
    }
    const now=context.currentTime;
    if(gaps[cue] && now-last[cue]<gaps[cue]/1000)return;
    last[cue]=now;
    let output=master;
    // Exponential tails and a very short attack keep the transients soft.
    function voice(source,signal,delay,length,volume,attack){
      const envelope=context.createGain(),start=now+delay;
      envelope.gain.setValueAtTime(0,start);
      envelope.gain.linearRampToValueAtTime(volume,start+attack);
      envelope.gain.exponentialRampToValueAtTime(.00001,start+length);
      signal.connect(envelope).connect(output);
      source.start(start);
      source.stop(start+length);
    }
    function note(hz,delay,length,volume,end=hz){
      const oscillator=context.createOscillator();
      oscillator.frequency.setValueAtTime(hz*pitch,now+delay);
      oscillator.frequency.exponentialRampToValueAtTime(end*pitch,now+delay+length);
      voice(oscillator,oscillator,delay,length,volume,.005);
    }
    // A brush of filtered noise, swept through the fibres of a card or page.
    function brush(delay,length,from,to,volume){
      const source=context.createBufferSource(),filter=context.createBiquadFilter();
      source.buffer=noise;
      filter.type='bandpass';
      filter.frequency.setValueAtTime(from,now+delay);
      filter.frequency.exponentialRampToValueAtTime(to,now+delay+length);
      source.connect(filter);
      voice(source,filter,delay,length,volume,length*.24);
    }
    if(cue==='enter'){
      // Only the trip from the terminal to the Ink home page gets a chord.
      phrase?.gain.setTargetAtTime(0,now,.012);
      phrase=output=context.createGain();
      output.connect(master);
      const quick=matchMedia('(prefers-reduced-motion: reduce)').matches;
      const beat=quick ? .053 : .135;
      brush(0,beat*3.5,600,3400,.07);
      [220,440,554,659].forEach((hz,i)=>{
        note(hz,i*beat,.78,.057);
        note(hz*2.003,i*beat,.38,.013);
      });
      if(!quick)brush(beat*3,.48,2300,320,.07);
    }else if(cue==='sweep'){
      brush(0,.47,600,3400,.07);
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches)brush(.405,.48,2300,320,.07);
    }else if(cue==='page'){
      brush(0,.21,1000,4300,.105);
      brush(.065,.27,2500,460,.08);
      note(290,0,.115,.043,160);
    }else if(cue==='zoom'||cue==='pan'){
      brush(0,.17,600,1700,.036);
      if(cue==='zoom')note(392,0,.22,.03,pitch>1?494:330);
    }else if(cue==='hover'){
      brush(0,.1,1800,900,.039);
    }
  }

  document.addEventListener('click',e=>{
    if(e.target.closest('#turn-card,.group-toggle,#society-toggle,#prev-term,#next-term,.works a,.work-fan a,#term-list button'))play('page');
  },true);
  function hover(e){
    if(!enabled||!context||e.pointerType==='touch')return;
    const item=e.target.closest('.hand a,.minor a,.major,.works a,.work-fan a');
    if(!item||item.contains(e.relatedTarget)||e.type==='focusin'&&!item.matches(':focus-visible'))return;
    play('hover');
  }
  document.addEventListener('pointerover',hover);
  document.addEventListener('focusin',hover);
  document.querySelector('#frac-detail').addEventListener('input',()=>play('pan'));
  return play;
})();
