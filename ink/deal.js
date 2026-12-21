// Lightweight, compositor-only card choreography.
// All tracks animate only transform and opacity and measure layout once up front,
// so slow devices never stall, desync, or miss frames.
KX.deal = (() => {
  'use strict';
  const root=document.querySelector('#arcana');
  const find=s=>root.querySelector(s);
  const vista=find('.vista'),spread=find('.spread'),reading=find('.reading');
  const ease='cubic-bezier(.28,.04,.18,1)';
  const frame=(offset,styles,easing=ease)=>({offset,easing,...styles});

  function timeline(duration,back,done){
    root.classList.add('dealing');
    const stage=document.createElement('div');
    stage.className='card-stage';
    stage.setAttribute('aria-hidden','true');
    vista.append(stage);
    const tracks=[],temporary=[stage];
    let ended=false;
    const finish=()=>{
      if(ended)return;
      ended=true;
      root.classList.remove('dealing');
      for(const node of temporary)node.remove();
      done();
    };
    const play=(target,frames,portion=1)=>{
      if(!target)return null;
      const last=frames.at(-1);
      if(last.offset<1)frames.push({...last,offset:1});
      const track=target.animate(frames,{duration:duration*portion,fill:'both',direction:back?'reverse':'normal'});
      if(!tracks.length)track.onfinish=finish;
      tracks.push(track);
      return track;
    };
    return {stage,play,temporary,
      reverse(){
        if(!tracks.length||!tracks[0].currentTime){finish();return}
        for(const track of tracks)track.reverse();
      },
      cancel(){
        ended=true;
        root.classList.remove('dealing');
        if(tracks[0])tracks[0].onfinish=null;
        for(const track of tracks)track.cancel();
        for(const node of temporary)node.remove();
      }
    };
  }

  // Settle any in-progress one-shot CSS entrance before measuring resting slots.
  function rest(scene){
    for(const animation of scene.getAnimations({subtree:true})){
      if((animation.animationName || animation.id==='lay') && animation.effect.getTiming().iterations===1)animation.finish();
    }
  }
  const centre=box=>[box.left+box.width/2,box.top+box.height/2];
  const offset=(from,to)=>{
    const [x,y]=centre(from),[a,b]=centre(to);
    return 'translate('+(x-a)+'px,'+(y-b)+'px)';
  };

  function veil(on,done){
    rest(spread);
    const turn=timeline(380,!on,done);
    const {play}=turn;
    play(spread,[frame(0,{opacity:1,transform:'none'}),frame(1,{opacity:0,transform:'scale(.95)'})]);
    play(find('.major'),[frame(0,{transform:'none'}),frame(1,{transform:'scale(.92)'})]);
    play(find('.orbit'),[frame(0,{transform:'none',opacity:1}),frame(1,{transform:'scale(.86) rotate(16deg)',opacity:0})]);
    play(find('#tendrils'),[frame(0,{opacity:1}),frame(.4,{opacity:0})]);
    return turn;
  }

  function rise(id,stage,play){
    const portrait=id==='profile';
    const from=portrait?find('.portrait-card'):find('.hand a[href="#'+id+'"] img');
    const to=find('.minor a[href="#'+id+'"] img');
    if(!from||!to)return;
    // Batch all layout reads before any DOM writes.
    const field=stage.getBoundingClientRect();
    const fromBox=from.getBoundingClientRect();
    const toBox=to.getBoundingClientRect();
    const size=Math.min(field.height*.56,field.width*.44,380);
    const width=size*.58;
    const fit=box=>offset(box,field)+' scale('+box.width/width+','+box.height/size+')';
    const start=fit(fromBox),end=fit(toBox);

    stage.style.setProperty('--face-height',size+'px');
    const glow=document.createElement('div');
    glow.className='card-light';
    const card=to.cloneNode();
    card.loading='eager';
    stage.append(glow,card);

    for(const el of [from,to])play(el,[{opacity:0},{opacity:0}]);
    play(glow,[frame(0,{opacity:0,transform:'scale(.4)'}),frame(.45,{opacity:.85,transform:'scale(1)'}),
      frame(.88,{opacity:0,transform:'scale(1.22)'})]);
    play(card,[
      frame(0,{transform:start,opacity:1}),
      frame(.45,{transform:'scale(.94)',opacity:1}),
      frame(1,{transform:end,opacity:1})
    ]);
  }

  // Animate the project grid and description as two clean composited layers
  // instead of 28 individual card animations and 14 layout measurements.
  function layWorks(play){
    play(find('.works'),[frame(0,{opacity:0,transform:'translateY(12px) scale(.98)'}),
      frame(.25,{opacity:0,transform:'translateY(12px) scale(.98)'}),
      frame(1,{opacity:1,transform:'none'})]);
    play(find('.selected-work'),[frame(0,{opacity:0,transform:'translateY(10px)'}),
      frame(.35,{opacity:0,transform:'translateY(10px)'}),
      frame(1,{opacity:1,transform:'none'})]);
  }
  function lay(entering){
    const delay=entering?160:0;
    for(const [sel,y] of [['.works',12],['.selected-work',10]]){
      const el=find(sel);
      if(el)el.animate([{opacity:0,transform:`translateY(${y}px)`},{opacity:1,transform:'none'}],
        {id:'lay',delay,duration:320,fill:'backwards',easing:ease});
    }
  }

  function read(id,back,done,table){
    rest(spread);
    rest(reading);
    const turn=timeline(back?380:460,back,done);
    const {play,stage}=turn;
    turn.id=id;
    rise(id,stage,play);
    play(spread,[frame(0,{opacity:1,transform:'none'}),frame(.48,{opacity:0,transform:'scale(.92)'})]);
    play(find('.minor'),[frame(0,{opacity:0,transform:'translateY(8px)'}),
      frame(.45,{opacity:0,transform:'translateY(8px)'}),frame(1,{opacity:1,transform:'none'})]);
    if(table){
      play(find('.tabletop'),[frame(0,{opacity:0}),frame(.6,{opacity:1})]);
      play(find('.scry'),[frame(0,{opacity:0}),frame(.35,{opacity:0}),frame(.85,{opacity:1})]);
    }
    if(table && id==='projects'){
      layWorks(play);
      return turn;
    }
    play(find('.scroll'),[
      frame(0,{opacity:0,transform:'scale(.96)'}),
      frame(.38,{opacity:0,transform:'scale(.96)'}),
      frame(1,{opacity:1,transform:'none'})
    ]);
    return turn;
  }

  // Deterministic two-step desktop reading switch: quick fade-out, swap DOM cleanly,
  // then start the entrance at t=0 so slow frames can never skip or desync the scene.
  function change(_previous,id,reveal,done){
    rest(reading);
    root.classList.add('dealing');
    const scroll=find('.scroll');
    let cancelled=false,swapped=false;
    const active=[];
    const finish=()=>{
      if(cancelled)return;
      root.classList.remove('dealing');
      done();
    };
    const swap=()=>{
      if(swapped)return;
      swapped=true;
      scroll.inert=false;
      reveal();
      rest(scroll);
    };
    scroll.inert=true;
    const out=scroll.animate([
      {opacity:1,transform:'none'},
      {opacity:0,transform:'translateY(8px) scale(.98)'}
    ],{duration:150,easing:'ease-in',fill:'forwards'});
    active.push(out);
    out.onfinish=()=>{
      if(cancelled)return;
      out.cancel();
      swap();
      const enter=scroll.animate([
        {opacity:0,transform:'translateY(10px) scale(.98)'},
        {opacity:1,transform:'none'}
      ],{duration:300,easing:ease,fill:'both'});
      active.push(enter);
      const currentImg=find('.minor a[aria-current] img');
      if(currentImg){
        active.push(currentImg.animate([
          {transform:'translateY(-10px) scale(1.04)'},
          {transform:'none'}
        ],{duration:280,easing:ease}));
      }
      if(id==='profile'){
        correspondence((target,frames)=>{
          if(target)active.push(target.animate(frames,{duration:320,easing:ease,fill:'both'}));
        });
      }else if(id==='academics'){
        const gate=find('.gate-print');
        if(gate)active.push(gate.animate([{opacity:0,transform:'translateY(10px)'},{opacity:1,transform:'none'}],
          {duration:300,easing:ease,fill:'both'}));
      }else if(id==='blog'){
        const star=find('.lantern');
        if(star)active.push(star.animate([{opacity:0,transform:'scale(.75)'},{opacity:1,transform:'none'}],
          {duration:320,easing:ease,fill:'both'}));
      }
      enter.onfinish=finish;
    };
    return {
      cancel(){
        cancelled=true;
        root.classList.remove('dealing');
        for(const anim of active){
          anim.onfinish=null;
          anim.cancel();
        }
        if(!swapped)swap();
      }
    };
  }

  // Lightweight compositor-only correspondence reveal (no SVG getPointAtLength / stroke-dashoffset).
  function correspondence(play){
    play(find('.stationery'),[
      frame(0,{opacity:0,transform:'translateY(10px) scale(.97)'}),
      frame(.2,{opacity:0,transform:'translateY(10px) scale(.97)'}),
      frame(1,{opacity:1,transform:'none'})
    ]);
    play(find('.plume'),[
      frame(0,{opacity:0,transform:'translate(-16%,-12%) rotate(-12deg)'}),
      frame(.35,{opacity:0,transform:'translate(-16%,-12%) rotate(-12deg)'}),
      frame(1,{opacity:1,transform:'none'})
    ]);
    play(find('.visiting'),[
      frame(0,{opacity:0,transform:'translateX(-12px)'}),
      frame(.3,{opacity:0,transform:'translateX(-12px)'}),
      frame(1,{opacity:1,transform:'none'})
    ]);
  }

  return {read,veil,rest,lay,change,correspondence};
})();
