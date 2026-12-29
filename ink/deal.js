// Live card choreography. All layout measurements are batched before starting
// animations and all heavy per-frame paint effects (filter, drop-shadow,
// SVG-mask clip-path) are avoided so slow devices stay smooth and in sync.
KX.deal = (() => {
  'use strict';
  const root=document.querySelector('#arcana');
  const find=s=>root.querySelector(s);
  const vista=find('.vista'),spread=find('.spread'),reading=find('.reading');
  const ease='cubic-bezier(.34,0,.18,1)';
  const frame=(offset,styles,easing=ease)=>({offset,easing,...styles});
  const fade=(a,b)=>[frame(a,{opacity:1}),frame(b,{opacity:0})];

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
    return {stage,play,temporary,tracks,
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

  // Settle any in-progress one-shot entrance before measuring resting slots.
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
    const turn=timeline(740,!on,done);
    const {play,stage}=turn;
    const major=find('.major');
    // Batch all geometry reads before starting any animation.
    const centreCard=major.getBoundingClientRect();
    const field=stage.getBoundingClientRect();
    const handCards=[...find('.hand').children];
    const handBoxes=handCards.map(c=>c.getBoundingClientRect());

    const star=document.createElement('div');
    star.className='sky-flare';
    stage.append(star);

    handCards.forEach((card,i)=>{
      const side=i<2?-1:1,delay=i%2*.085;
      const travel=offset(centreCard,handBoxes[i]);
      play(card,[frame(0,{opacity:1,transform:'none'}),frame(delay+.04,{opacity:1,transform:'none'}),
        frame(delay+.45,{opacity:0,transform:travel+' rotate('+(-side*30)+'deg) scale(.38)'})]);
    });
    play(find('.mast'),[frame(0,{opacity:1,transform:'none'}),
      frame(.44,{opacity:0,transform:'scaleX(.72)'})]);
    play(major,[frame(0,{transform:'none',opacity:1}),frame(.24,{transform:'scale(1.04) rotate(-4deg)',opacity:1}),
      frame(.66,{transform:'perspective(850px) rotate(12deg) rotateY(90deg) scale(.25)',opacity:0})]);
    play(find('.orbit svg'),[frame(0,{transform:'none',opacity:1}),
      frame(.28,{transform:'rotate(-14deg) scale(1.06)',opacity:1}),
      frame(.78,{transform:'rotate(105deg) scale(.05)',opacity:0})]);
    play(find('#tendrils'),fade(0,.22));
    play(spread,[frame(0,{opacity:1}),...fade(.72,.88)]);
    const anchor=offset(centreCard,field);
    const sky='translate(0,'+(-field.height*.21)+'px)';
    play(star,[frame(0,{opacity:0}),frame(.37,{opacity:0,transform:anchor+' rotate(-20deg) scale(0)'}),
      frame(.58,{opacity:1,transform:anchor+' rotate(20deg) scale(.8)'}),
      frame(.85,{opacity:1,transform:sky+' rotate(90deg) scale(.5)'}),
      frame(1,{opacity:0,transform:sky+' rotate(90deg) scale(.1)'})]);
    return turn;
  }

  // The Magician's lemniscate, the Priestess's moon and pillars, and the Hermit's lantern.
  const emblems={
    projects:'M0 0C-55-70-118-62-118 0S-55 70 0 0 118-62 118 0 55 70 0 0Z M0-90v20m-10-10h20M0 90v-20m-10 10h20',
    academics:'M-85 76V-8Q-85-65 0-95Q85-65 85-8V76 M-80 76V-5Q-80-61 0-89Q80-61 80-5V76 M-96 76h28m136 0h28M-96-10h28m136 0h28 M-17-73Q0-62 17-73Q0-48-17-73Z',
    blog:'M0-102L10-23 88-51 26 0 88 51 10 23 0 102-10 23-88 51-26 0-88-51-10-23Z M-106 0H106 M-62-62L62 62M-62 62L62-62'
  };

  function rise(id,stage,play,table){
    const portrait=id==='profile';
    const from=portrait?find('.portrait-card'):find('.hand a[href="#'+id+'"] img');
    const to=find('.minor a[href="#'+id+'"] img');
    if(!from||!to)return;
    // Batch all layout reads before writing to stage.
    const field=stage.getBoundingClientRect();
    const fromBox=from.getBoundingClientRect();
    const toBox=to.getBoundingClientRect();
    const size=Math.min(field.height*.58,field.width*.46,400);
    const width=size*.58;
    const fit=box=>offset(box,field)+' scale('+box.width/width+','+box.height/size+')';
    const start=fit(fromBox),end=fit(toBox);

    stage.style.setProperty('--face-height',size+'px');
    const glow=document.createElement('div');
    glow.className='card-light';
    if(emblems[id])glow.innerHTML='<svg viewBox="-100 -100 200 200"><path pathLength="1" d="'+emblems[id]+'"/></svg>';
    const nodes=[glow];

    const fanCards=[];
    if(id==='projects'&&!table){
      [...find('.work-fan').querySelectorAll('a img')].forEach((art,i)=>{
        const c=art.cloneNode();
        c.loading='eager';
        nodes.push(c);
        fanCards.push([c,i?1:-1]);
      });
    }
    const card=to.cloneNode();
    card.loading='eager';
    let reverseCard=null;
    if(portrait && table){
      reverseCard=card.cloneNode();
      reverseCard.src=find('#turn-card .reverse').src;
      nodes.push(reverseCard);
    }
    nodes.push(card);
    stage.append(...nodes);

    for(const el of [from,to])play(el,[{opacity:0},{opacity:0}]);
    play(glow,[frame(0,{opacity:0,transform:'scale(.25)'}),frame(.36,{opacity:1,transform:'scale(1)'}),
      frame(.57,{opacity:1,transform:'scale(1.06)'}),frame(.82,{opacity:0,transform:'scale(1.3)'})]);
    if(glow.firstChild)play(glow.querySelector('path'),[frame(0,{strokeDashoffset:1}),
      frame(.16,{strokeDashoffset:1}),frame(.6,{strokeDashoffset:0})]);

    for(const [fc,side] of fanCards){
      const fan='translateX('+(side*68)+'%) rotate('+(side*22)+'deg) scale(.83)';
      play(fc,[frame(0,{opacity:0}),frame(.26,{opacity:0,transform:'scale(.52)'}),
        frame(.44,{opacity:1,transform:fan}),frame(.53,{opacity:1,transform:fan}),
        frame(.7,{opacity:0,transform:'scale(.3)'})]);
    }
    if(reverseCard){
      play(reverseCard,[frame(0,{transform:start}),frame(.46,{transform:'perspective(900px) rotateY(90deg)'})]);
      play(card,[frame(0,{transform:'perspective(900px) rotateY(-90deg)'}),
        frame(.46,{transform:'perspective(900px) rotateY(-90deg)'}),frame(.72,{transform:'none'}),frame(1,{transform:end})]);
      return;
    }
    const tilt=id==='blog'?-13:id==='academics'?0:10;
    const lift=id==='academics'?'translateY(12%) rotateX(26deg)':'rotate('+tilt+'deg) rotateY('+tilt*2.6+'deg)';
    // Pure transform lift (no per-frame filter repaint).
    play(card,[frame(0,{transform:start}),
      frame(.34,{transform:'perspective(850px) '+lift+' scale(.92)'}),
      frame(.56,{transform:'none'},'cubic-bezier(.55,.02,.22,1)'),
      frame(1,{transform:end})]);
  }

  // Deal the 14 Minor Arcana cards from the central stack to their slots (14 tracks, not 28).
  function layWorks(play,stage,offsetStart=.24,spreadWindow=.34){
    const pile=(stage || find('.works')).getBoundingClientRect();
    const cards=[...find('.works').querySelectorAll('a')];
    const slots=cards.map(a=>a.querySelector('img').getBoundingClientRect());
    cards.forEach((a,i)=>{
      const start=offsetStart+i/cards.length*spreadWindow;
      const from=offset(pile,slots[i])+' rotate('+((i%5-2)*5)+'deg) scale(.78)';
      play(a,[frame(0,{opacity:0,transform:from}),frame(start,{opacity:0,transform:from}),
        frame(start+.08,{opacity:1}),frame(Math.min(1,start+.36),{opacity:1,transform:'none'})]);
    });
    play(find('.selected-work'),[frame(0,{opacity:0}),frame(.48,{opacity:0,transform:'translateY(12px)'}),
      frame(.96,{opacity:1,transform:'none'})]);
  }
  function lay(entering){
    layWorks((el,frames)=>el.animate(frames,{id:'lay',delay:entering?520:0,duration:640,fill:'backwards'}),null,.04,.4);
  }

  // One reversible scene behind both the regular deal and The Fool's flip.
  // The lights leave the printed sky and catch on the wicks and the glass.
  function tableScene(play){
    const desk=find('.tabletop').getBoundingClientRect();
    const flames=[...reading.querySelectorAll('.flame')];
    const lights=[...reading.querySelectorAll('.night-lights i')];
    const stars=[...vista.querySelectorAll('.sky .traveller')];
    const from=stars.map(s=>centre(s.getBoundingClientRect()));
    const catches=[.56,.655,.55];
    const to=flames.map(flame=>{
      const r=flame.getBoundingClientRect();
      return [r.left+r.width/2,r.bottom];
    });
    to.push(centre(find('.crystal').getBoundingClientRect()));

    // Pin each shorter gesture to the common clock, including on reversal.
    function cue(target,...frames){
      play(target,[...frames,{...frames.at(-1),offset:1}]);
    }
    const wood=y=>'translateY('+y+'%) perspective(1600px) rotateX('+(y*.35)+'deg)';
    cue(find('.wood'),frame(0,{transform:wood(108)},'cubic-bezier(.34,.02,.3,1)'),
      frame(.5,{transform:wood(0)}));
    for(const [selector,y] of [['.mat-roll',110],['.cloth',-110]]){
      const rolled='translateY('+y+'%)';
      cue(find(selector),frame(0,{transform:rolled}),frame(.15,{transform:rolled},'cubic-bezier(.3,0,.18,1)'),
        frame(.59,{transform:'none'}));
    }
    cue(find('.hem'),frame(0,{opacity:1,transform:'scaleY(1)'}),
      frame(.36,{opacity:1,transform:'scaleY(.78)'}),frame(.58,{opacity:0,transform:'scaleY(.04)'}));

    const offstage='translateX(-120%) rotate(-7deg)';
    cue(find('.candles'),frame(0,{transform:offstage}),frame(.31,{transform:offstage},'cubic-bezier(.29,.03,.28,1)'),
      frame(.51,{transform:'translateX(2%) rotate(1deg)'}),frame(.58,{transform:'none'}));
    flames.forEach((flame,i)=>{
      const at=catches[i],side=i?-1:1;
      cue(flame,frame(0,{opacity:0,scale:'0'}),frame(at-.025,{opacity:0,scale:'0'}),
        frame(at+.085,{opacity:1,scale:(side*1.14)+' 1.35'}),frame(at+.21,{opacity:1,scale:side+' 1'}));
    });
    cue(find('.lamplight'),frame(0,{opacity:0}),frame(.5,{opacity:0}),
      frame(.65,{opacity:1}),frame(.72,{opacity:.73}),frame(.86,{opacity:1}));
    cue(find('.scry'),frame(0,{opacity:0,transform:'scale(.12)'}),
      frame(.49,{opacity:0,transform:'scale(.12)'}),frame(.7,{opacity:1,transform:'scale(1.07)'}),
      frame(.84,{opacity:1,transform:'none'}));
    cue(find('.crystal canvas'),frame(0,{transform:'rotate(-104deg)'}),
      frame(.47,{transform:'rotate(-104deg)'}),frame(.88,{transform:'none'}));

    lights.forEach((light,i)=>{
      const [x,y]=from[i],[a,b]=to[i];
      const start=.095+i*.04,at=catches[i];
      const arc=-desk.height*(i===1 ? .125 : .065);
      // Sample position and tangent together so each tail follows the arc.
      const path=(t,size)=>{
        const dx=x-desk.left+(a-x)*t,dy=y-desk.top+(b-y)*t+Math.sin(t*Math.PI)*arc;
        const tangent=b-y+Math.PI*arc*Math.cos(t*Math.PI);
        const angle=a<x?Math.PI+Math.atan2(-tangent,x-a):Math.atan2(tangent,a-x);
        return `translate(${dx}px,${dy}px) rotate(${angle}rad) scale(${size})`;
      };
      const flight=Array.from({length:13},(_,j)=>{
        const t=j/12;
        return frame(start+(at-start)*t,{transform:path(t,.22+t*.83),opacity:Math.min(j/2,1)},'linear');
      });
      cue(stars[i],frame(0,{opacity:1}),...fade(start,start+.05));
      cue(light,frame(0,{opacity:0}),...flight,frame(at+.09,{opacity:0,transform:path(1,1.65)}));
    });
  }

  function read(id,back,done,table){
    rest(spread);
    rest(reading);
    const turn=timeline(back?700:920,back,done);
    const {play,stage}=turn;
    turn.id=id;
    rise(id,stage,play,table);
    play(spread,[frame(0,{opacity:1,transform:'none'}),
      frame(.38,{opacity:0,transform:'scale(.86)'})]);
    play(find('.mast'),[frame(0,{transform:'none'}),frame(.34,{transform:'translateY(-26%)'})]);
    play(find('.orbit svg'),[frame(0,{transform:'none'}),frame(.4,{transform:'rotate(40deg) scale(1.32)'})]);
    play(find('.minor'),[frame(0,{opacity:0}),frame(.52,{opacity:0}),frame(.94,{opacity:1})]);
    if(table){
      tableScene(play);
      for(const a of find('.minor').children){
        const from='translate(var(--from,0%),22%) scale(.84)';
        play(a,[frame(0,{transform:from}),frame(.5,{transform:from}),frame(.94,{transform:'none'})]);
      }
    }
    if(table && id==='projects'){
      layWorks(play,stage,.28,.34);
      return turn;
    }
    const fold=id==='blog'?'50% -5%':'-5% 50%';
    play(find('.scroll'),[frame(0,{clipPath:'inset('+fold+')'}),
      frame(.48,{clipPath:'inset('+fold+')',transform:'scale(.94)'}),
      frame(.98,{clipPath:'inset(-5% -5%)',transform:'scale(1)'})]);
    if(!table)play(find('.folio-top'),[frame(0,{opacity:0}),frame(.64,{opacity:0}),frame(.96,{opacity:1})]);
    play(find('.leaf'),[frame(0,{opacity:0}),frame(.6,{opacity:0,transform:'translateY(12px)'}),
      frame(1,{opacity:1,transform:'none'})]);
    return turn;
  }

  // Deterministic two-phase tabletop card change:
  // Phase 1 (220ms) lifts the newly selected Major card while folding away the previous reading.
  // Swap atomically updates DOM + data-card once Phase 1 finishes.
  // Phase 2 (700ms) starts cleanly at t=0 so slow laptops NEVER skip or desync the signature gesture.
  const lifted='translateY(-6%) rotate(-5deg) scale(.95)';
  function change(previous,id,reveal,done){
    rest(reading);
    root.classList.add('dealing');
    const scroll=find('.scroll');
    const stage=document.createElement('div');
    stage.className='card-stage';
    stage.setAttribute('aria-hidden','true');
    stage.dataset.to=id;
    vista.append(stage);

    const scrollTop=scroll.getBoundingClientRect().top-vista.getBoundingClientRect().top;
    stage.style.top=scrollTop+'px';
    const source=find('.minor a[aria-current] img');
    const face=source.cloneNode();
    face.loading='eager';
    const card=document.createElement('div');
    card.className='drawn-card';
    card.append(face);
    stage.append(card);

    // Measure everything for Phase 1 once before animating.
    const field=stage.getBoundingClientRect();
    const slot=source.parentElement.getBoundingClientRect();
    const height=source.offsetHeight;
    const box={left:slot.left,width:slot.width,top:slot.top-height*.04,height};
    const start=offset(box,field)+' scale('+height/card.offsetHeight+')';

    const active=[];
    let cancelled=false,swapped=false,ended=false;
    const add=(target,frames,opts)=>{
      if(!target)return null;
      const last=frames.at(-1);
      if(last && last.offset!=null && last.offset<1)frames.push({...last,offset:1});
      const anim=target.animate(frames,opts);
      active.push(anim);
      return anim;
    };
    const cleanup=()=>{
      root.classList.remove('dealing');
      for(const anim of active){
        anim.onfinish=null;
        anim.cancel();
      }
      active.length=0;
      stage.remove();
    };
    const finish=()=>{
      if(ended||cancelled)return;
      ended=true;
      cleanup();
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
    const p1Opts={duration:220,fill:'forwards',easing:ease};
    const liftAnim=add(card,[frame(0,{transform:start}),frame(1,{transform:lifted+' rotateY(0deg)'})],p1Opts);
    add(source,[{opacity:0},{opacity:0}],{duration:220,fill:'forwards'});

    // Fold outgoing reading away smoothly in Phase 1.
    const fold={
      profile:'translateY(14%) rotate(-6deg) scale(.7)',
      academics:'perspective(1000px) rotateX(60deg) scale(.66)',
      blog:'translateY(18%) scale(.84,.18)',
      projects:'scale(.86)'
    };
    if(previous==='profile'){
      add(find('.visiting'),[frame(0,{transform:'none',opacity:1}),frame(1,{transform:'translateX(-60%) rotate(-6deg)',opacity:0})],p1Opts);
    }else if(previous==='projects'){
      add(find('.works'),[frame(0,{transform:'none',opacity:1}),frame(1,{transform:'scale(.78)',opacity:0})],p1Opts);
      add(find('.selected-work'),fade(0,.7),p1Opts);
    }
    const gathering=add(scroll,[frame(0,{opacity:1,transform:'none'},'ease-in'),
      frame(1,{opacity:0,transform:fold[previous]||'scale(.9)'})],p1Opts);

    gathering.onfinish=()=>{
      if(cancelled)return;
      // Clear Phase 1 scroll/outgoing animations before revealing the new leaf.
      for(const anim of active){
        if(anim!==liftAnim){anim.onfinish=null;anim.cancel();}
      }
      active.length=0;
      swap();

      // Phase 2: fresh t=0 clock for the signature arcane gesture + card landing.
      const p2Dur=720;
      const play=(target,frames)=>add(target,frames,{duration:p2Dur,fill:'both'});
      add(source,[frame(0,{opacity:0}),frame(.58,{opacity:0}),frame(.86,{opacity:1})],{duration:p2Dur,fill:'both'});

      const scene={profile:letter,projects:conjure,academics:gates,blog:lantern}[id];
      const landing=scene({play,stage,field,card,start});
      const last=landing.at(-1);
      last.opacity??=1;
      const flyOut=add(card,[
        frame(0,{transform:lifted+' rotateY(0deg)',opacity:1}),
        ...landing,
        {...last,offset:Math.min(1,(last.offset??.86)+.07),opacity:0},
        {...last,offset:1,opacity:0}
      ],{duration:p2Dur,fill:'both'});
      liftAnim.cancel();
      flyOut.onfinish=finish;
    };

    return {
      cancel(){
        cancelled=true;
        cleanup();
        if(!swapped)swap();
      }
    };
  }

  // Measure flourish path at 15 points (3x fewer geometry calls than 41) before starting animations.
  function measureCorrespondence(){
    const pen=find('.plume'),line=find('.flourish path');
    if(!pen||!line)return null;
    const nib=pen.getBoundingClientRect(),matrix=line.getScreenCTM();
    if(!matrix||!nib.width)return null;
    const length=line.getTotalLength();
    const steps=14;
    const strokes=[];
    for(let i=0;i<=steps;i++){
      const p=line.getPointAtLength(length*i/steps).matrixTransform(matrix);
      const x=p.x-nib.left-nib.width*.05,y=p.y-nib.top-nib.height*.96;
      strokes.push(frame(.48+i*(.4/steps),{opacity:1,transform:'translate('+x.toFixed(1)+'px,'+y.toFixed(1)+'px) rotate('+(i*(18/steps)-16).toFixed(1)+'deg)'},'linear'));
    }
    return {strokes};
  }

  function correspondence(play,pre){
    const spec=pre||measureCorrespondence();
    const paper=find('.stationery'),pen=find('.plume'),line=find('.flourish path');
    if(spec){
      play(pen,[frame(0,{opacity:0}),frame(.38,{opacity:0,transform:'translate(-140%,-95%) rotate(-34deg)'}),
        ...spec.strokes,frame(1,{opacity:1,transform:'none'})]);
      play(line,[frame(0,{strokeDashoffset:1}),frame(.48,{strokeDashoffset:1},'linear'),frame(.88,{strokeDashoffset:0})]);
    }
    play(paper,[frame(0,{opacity:0}),frame(.08,{opacity:0,transform:'translate(14%,10%) rotate(8deg) scale(.84)'}),
      frame(.46,{opacity:1,transform:'none'})]);
    play(find('.postmark'),[frame(0,{opacity:0}),frame(.32,{opacity:0,transform:'scale(1.8) rotate(-14deg)'}),
      frame(.5,{opacity:1,transform:'scale(.94)'}),frame(.58,{transform:'none'})]);
    [...find('.visiting').children].forEach((a,i)=>{
      const delay=.26+i*.06;
      play(a,[frame(0,{opacity:0}),frame(delay,{opacity:0,transform:'translate(-100%,0) rotate(-8deg)'}),
        frame(delay+.28,{opacity:1,transform:'none'})]);
    });
  }

  function letter({play,field,card}){
    const target=find('#turn-card .card-faces').getBoundingClientRect();
    const spec=measureCorrespondence();
    correspondence(play,spec);
    play(find('.historic'),[frame(0,{opacity:0}),frame(.24,{opacity:0,transform:'scale(.66)'}),
      frame(.66,{opacity:1,transform:'none'})]);
    play(find('#turn-card'),[frame(0,{opacity:0}),frame(.6,{opacity:0}),frame(.72,{opacity:1})]);
    const landing=offset(target,field)+' scale('+target.height/card.offsetHeight+')';
    return [frame(.3,{transform:'translate(-52%,-14%) rotate(8deg) scale(1.08)'}),
      frame(.66,{transform:landing,opacity:1}),frame(.72,{transform:landing,opacity:0})];
  }

  function ornament(stage,name){
    const node=document.createElement('div');
    node.className=name;
    stage.prepend(node);
    return node;
  }

  // The Magician draws the lemniscate, spins 360°, and deals the 14 Minor Arcana onto the cloth.
  function conjure({play,stage,start}){
    const loop=ornament(stage,'lemniscate');
    loop.innerHTML='<svg viewBox="-130 -68 260 136">'+
      [1,-1].map(sign=>'<path pathLength="1" transform="scale('+sign+' 1)" d="M0 0C-55-70-118-62-118 0S-55 70 0 0"/>').join('')+'</svg>';
    for(const path of loop.querySelectorAll('path')){
      play(path,[frame(0,{strokeDashoffset:1},'linear'),frame(.46,{strokeDashoffset:0})]);
    }
    play(loop,[frame(0,{opacity:0}),frame(.06,{opacity:1}),frame(.48,{opacity:1,transform:'scale(1)'}),
      frame(.74,{opacity:0,transform:'scale(1.12)'})]);
    layWorks(play,stage,.16,.36);
    return [frame(.5,{transform:'translateY(0%) rotate(6deg) scale(1) rotateY(360deg)'},'ease-in-out'),
      frame(.86,{transform:start})];
  }

  // The High Priestess opens two opposing tarot pillars onto Tom Gate as the crescent rises.
  function gates({play,stage,start}){
    for(const side of [-1,1]){
      const door=ornament(stage,'pillar '+(side<0?'left':'right'));
      const closed='perspective(1000px) rotateY(0deg)';
      play(door,[frame(0,{opacity:0,transform:'scale(.55)'}),
        frame(.22,{opacity:1,transform:closed}),frame(.34,{opacity:1,transform:closed}),
        frame(.84,{opacity:0,transform:'perspective(1000px) rotateY('+(side*102)+'deg)'})]);
    }
    const moon=ornament(stage,'rising-moon');
    play(moon,[frame(0,{opacity:0,transform:'translateY(75%) scale(.4)'}),
      frame(.38,{opacity:1,transform:'translateY(-28%) scale(1)'}),
      frame(.76,{opacity:0,transform:'translateY(-75%) scale(1.2)'})]);
    play(find('.scroll'),[frame(0,{clipPath:'inset(10% 50%)'}),
      frame(.3,{clipPath:'inset(10% 50%)'}),
      frame(.82,{clipPath:'inset(-5%)'})]);
    play(find('.gate-print'),[frame(0,{transform:'translateY(14%)',opacity:0}),
      frame(.42,{opacity:0}),frame(.88,{transform:'none',opacity:1})]);
    return [frame(.36,{transform:'none'}),frame(.82,{transform:start})];
  }

  // The Hermit's lantern swings down to the printed star and opens the letter beneath it.
  function lantern({play,stage,start}){
    const light=ornament(stage,'lantern-light');
    light.innerHTML='<svg viewBox="-110 -110 220 220"><circle r="56" stroke-dasharray="1 4"/>'+
      '<circle r="46"/><path d="'+emblems.blog+'"/><path transform="rotate(30) scale(.54)" d="'+emblems.blog+'"/></svg>';
    const star=find('.lantern').getBoundingClientRect();
    const end=offset(star,stage.getBoundingClientRect())+' scale(.13)';
    play(light,[frame(0,{opacity:0,transform:'translate(-18%,-26%) scale(.16)'}),
      frame(.3,{opacity:1,transform:'translate(-8%,-4%) rotate(-20deg) scale(.9)'}),
      frame(.48,{opacity:1,transform:'rotate(18deg) scale(1.28)'}),
      frame(.88,{opacity:0,transform:end})]);
    const page=find('.scroll');
    const box=page.getBoundingClientRect();
    const centreY=(star.top+star.height/2-box.top)/box.height*100;
    const circle=r=>'circle('+r+'% at 50% '+centreY.toFixed(1)+'%)';
    play(page,[frame(0,{clipPath:circle(0)}),
      frame(.24,{clipPath:circle(0)}),
      frame(.86,{clipPath:circle(100)})]);
    play(find('.lantern'),[frame(0,{opacity:0}),frame(.58,{opacity:0,transform:'rotate(-48deg) scale(.42)'}),
      frame(.92,{opacity:1,transform:'none'})]);
    return [frame(.34,{transform:'translate(24%,-5%) rotate(10deg)'}),frame(.76,{transform:start})];
  }

  return {read,veil,rest,lay,change,correspondence,measureCorrespondence,tableScene};
})();
