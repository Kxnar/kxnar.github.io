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
      if(enabled)play('on');
    };
  }
  sync();
  for(const name of ['pointerdown','keydown','click']){
    document.addEventListener(name,e=>{
      if(e.isTrusted&&!e.target.closest?.('.sound')&&context?.state!=='running')unlock();
    },true);
  }

  // Keep rolls of keys, board strokes and continuous zoom below a single trill.
  const gaps={hover:100,key:45,move:64,zoom:130,pan:320,tap:45,page:70,on:95};
  const last={};
  const themes={
    profile:[294,440,587], projects:[330,494,740], academics:[220,330,440],
    blog:[392,587,784], sources:[247,370,494], home:[587,440,294],
    veil:[880,659,440,294], unveil:[294,440,659,880],
    enter:[220,440,554,659], leave:[659,440,220], win:[392,494,587,784],
    stars:[294,440,659,988], return:[988,659,440,294]
  };
  function play(cue,pitch=1){
    if(!enabled||!context||document.hidden)return;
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
    if(themes[cue]){
      // Drop any notes still due from a turn the visitor just reversed.
      phrase?.gain.setTargetAtTime(0,now,.012);
      phrase=output=context.createGain();
      output.connect(master);
      const quick=matchMedia('(prefers-reduced-motion: reduce)').matches;
      const beat=quick ? .053 : cue==='win' ? .09 : .135;
      brush(0,beat*3.5,600,3400,.07);
      themes[cue].forEach((hz,i)=>{
        note(hz,i*beat,.78,.057);
        note(hz*2.003,i*beat,.38,.013);
      });
      if(!quick)brush(beat*3,.48,2300,320,.07);
    }else if(cue==='page'){
      brush(0,.21,1000,4300,.105);
      brush(.065,.27,2500,460,.08);
      note(290,0,.115,.043,160);
    }else if(cue==='zoom'||cue==='pan'){
      brush(0,.17,600,1700,.036);
      if(cue==='zoom')note(392,0,.22,.03,pitch>1?494:330);
    }else if(cue==='hover'){
      note(660,0,.19,.018);
      brush(0,.1,1800,900,.039);
    }else if(cue==='key'||cue==='tap'||cue==='move'){
      const key=cue==='key';
      brush(0,.048,2700,1250,key ? .065 : .099);
      note(key?440:620,0,key ? .045 : .084,key ? .026 : .042,190);
    }else{
      note(440,0,.21,.047);
      note(660,.048,.32,.04);
    }
  }

  // Semantic cues are driven by the action itself (also covers shortcuts).
  // Ordinary controls share a lighter touch, including dynamically built lists.
  document.addEventListener('click',e=>{
    const item=e.target.closest('a,button,summary');
    if(!item||item.matches('.sound,.tile,#toggle-modules,#reveal-sky,#enter-ink,#leave-ink,#sky-return,#open-sky,#try-renderer,.frac-arrow,.sky-zoom button,.sky-switch button'))return;
    if(item.closest('#arcana')&&item.matches('a[href^="#"]')&&!item.closest('.works,.work-fan'))return;
    if(item.matches('#turn-card,.group-toggle,#society-toggle,#prev-term,#next-term')||item.closest('.works,.work-fan,#term-list'))play('page');
    else if(item.matches('a:not([href^="#"]),#theme-toggle,#sky-motion,#apply'))play('on');
    else play('tap');
  },true);
  function hover(e){
    if(!enabled||!context||e.pointerType==='touch')return;
    const item=e.target.closest('.hand a,.minor a,.major,.works a,.work-fan a,.phases,.visiting a,#files a,.arcade a,#term-list button');
    if(!item||item.contains(e.relatedTarget)||e.type==='focusin'&&!item.matches(':focus-visible'))return;
    const scale=[1,1.125,1.333,1.5,1.667];
    play('hover',scale[[...item.parentNode.children].indexOf(item)%scale.length]);
  }
  document.addEventListener('pointerover',hover);
  document.addEventListener('focusin',hover);
  document.addEventListener('input',e=>play(e.target.matches('input[type=range],select')?'move':'key'));
  document.addEventListener('cancel',()=>play('tap'),true);
  return play;
})();
