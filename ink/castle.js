// The moons open a room over the current page. Only a sealed wish survives a reload.
(() => {
  'use strict';
  const castle=document.querySelector('#castle');
  const find=selector=>castle.querySelector(selector);
  const sky=find('.constellation'),threads=sky.querySelector('svg');
  const title=find('#vision'),hint=find('#castle-hint');
  const action=find('#wish-action'),form=find('#wish-form'),input=find('#wish');
  const chimes=find('#chimes');
  const film=find('video');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  function playback(){
    if(!castle.open || document.hidden || reduced.matches){
      film.pause();
      film.hidden=true;
      return;
    }
    if(!film.src)film.src='ink/sefirah.webm';
    film.play().then(()=>{film.hidden=film.paused}).catch(()=>{film.hidden=true});
  }
  document.addEventListener('visibilitychange',playback);
  reduced.addEventListener('change',playback);
  const echoes=[
    [14,55,220,'The ticket','A conductor punches your ticket twice. Once for Tingen, once for a city he cannot pronounce.'],
    [30,40,329.63,'The pocket watch','It stopped at three on a Monday. Hold it to your ear and you can hear the sea.'],
    [50,32,440,'The mirror','For a moment, the man in the top hat forgets to copy your smile.'],
    [70,40,392,'The letter','The envelope is addressed to the World. Inside, a single copper penny smells of bread.'],
    [86,55,293.66,'The lamp','Someone has left a light on in the kitchen. There are still three plates on the table.']
  ];
  const storageKey='ink.castle.wish';
  const lit=new Set();
  let wish='',sound,active,temporary=false;
  try {wish=localStorage.getItem(storageKey)||''} catch {}
  const tell=(heading,line)=>{
    title.textContent=heading;
    hint.textContent=line;
    if(!reduced.matches)
      title.parentElement.animate([{opacity:0,translate:'0 6px'},{opacity:1,translate:'none'}],{duration:420});
  };
  function ring(frequency){
    if(!sound||chimes.getAttribute('aria-pressed')!=='true')return;
    const now=sound.currentTime;
    for(const [ratio,volume] of [[1,.09],[2.01,.03],[3.99,.013]]){
      const tone=sound.createOscillator(),gain=sound.createGain();
      tone.frequency.value=frequency*ratio;
      gain.gain.setValueAtTime(0,now);
      gain.gain.linearRampToValueAtTime(volume,now+.025);
      gain.gain.exponentialRampToValueAtTime(.0001,now+3);
      tone.connect(gain).connect(sound.destination);
      tone.start(now);
      tone.stop(now+3);
    }
  }
  chimes.hidden=!window.AudioContext;
  chimes.onclick=()=>{
    const on=chimes.getAttribute('aria-pressed')!=='true';
    chimes.setAttribute('aria-pressed',on);
    chimes.textContent=on?'Chimes on':'Chimes off';
    if(on){
      sound??=new AudioContext();
      sound.resume();
      ring(440);
    }else{
      sound.close();
      sound=null;
    }
  };
  function select(star){
    active?.removeAttribute('aria-current');
    active=star;
    star.setAttribute('aria-current','true');
  }
  function starAt(x,y,label,delay){
    const star=document.createElement('button');
    star.className='ember';
    star.style.cssText='left:'+x+'%;top:'+y+'%;--delay:'+delay+'s';
    star.setAttribute('aria-label',label);
    sky.append(star);
    return star;
  }
  echoes.forEach(([x,y,note,name,line],i)=>{
    const star=starAt(x,y,name,.32+i*.11);
    const thread=document.createElementNS('http://www.w3.org/2000/svg','path');
    thread.setAttribute('d','M'+x+' '+y+' Q'+x+' 62 50 62');
    thread.setAttribute('pathLength','1');
    threads.append(thread);
    const awaken=()=>{
      lit.add(star);
      thread.classList.add('lit');
      star.setAttribute('aria-pressed','true');
    };
    if(wish)awaken();
    else star.setAttribute('aria-pressed','false');
    star.onclick=()=>{
      awaken();
      select(star);
      ring(note);
      tell(name,line);
      action.hidden=lit.size!==echoes.length;
      action.textContent=wish?'Read your wish':'Make a wish';
    };
  });
  const beacon=starAt(50,62,'Read your wish',0);
  beacon.hidden=!wish;
  beacon.setAttribute('aria-pressed','true');
  function readWish(){
    select(beacon);
    tell(temporary?'Your wish · This visit only':'Your wish',wish);
    action.hidden=false;
    action.textContent='Release wish';
  }
  beacon.onclick=()=>{ring(523.25);readWish()};
  function writing(on){
    form.hidden=!on;
    title.parentElement.hidden=on;
    action.hidden=on;
    sky.inert=on;
    find('header').inert=on;
    if(on)input.focus();
    else action.focus();
  }
  action.onclick=()=>{
    if(!wish){
      writing(true);
    }else if(active!==beacon){
      readWish();
    }else{
      try {localStorage.removeItem(storageKey)} catch {
        if(!temporary){
          tell('Could not release your wish','Allow browser storage and try again.');
          return;
        }
      }
      wish='';
      beacon.hidden=true;
      action.textContent='Make a wish';
      tell('Released','The last of the light slips between the pillars.');
    }
  };
  input.oninput=()=>input.setCustomValidity('');
  form.onsubmit=e=>{
    e.preventDefault();
    const text=input.value.trim();
    if(!text){
      input.setCustomValidity('Write a wish before sealing it.');
      input.reportValidity();
      return;
    }
    wish=text;
    try {localStorage.setItem(storageKey,wish);temporary=false} catch {temporary=true}
    input.value='';
    writing(false);
    beacon.hidden=false;
    ring(523.25);
    readWish();
  };
  find('#cancel-wish').onclick=()=>writing(false);
  form.onkeydown=e=>{
    if(e.key==='Escape'){
      e.preventDefault();
      writing(false);
    }
  };
  document.querySelector('.phases').onclick=()=>{
    castle.showModal();
    playback();
    sound?.resume();
    if(wish)readWish();
    else if(!lit.size)tell('','Touch the five crimson stars to wake the hall.');
  };
  find('#descend').onclick=()=>castle.close();
  castle.onclose=()=>{
    playback();
    if(!form.hidden)writing(false);
    sound?.suspend();
  };
  window.addEventListener('hashchange',()=>castle.close());
})();
