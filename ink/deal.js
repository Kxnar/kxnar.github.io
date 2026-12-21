// Live card choreography. All tracks share one clock so Escape, Back and
// a second press can run the same movement from its current frame.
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
    const finish=()=>{
      root.classList.remove('dealing');
      done();
    };
    const play=(target,frames)=>{
      // Hold the last pose until the entire scene has finished.
      const last=frames.at(-1);
      if(last.offset<1)frames.push({...last,offset:1});
      const track=target.animate(frames,{duration,fill:'both',direction:back?'reverse':'normal'});
      if(!tracks.length)track.onfinish=finish;
      tracks.push(track);
    };
    return {stage,play,temporary,
      reverse(){
        // reverse() at time zero would jump to the end first.
        if(!tracks[0].currentTime){finish();return}
        for(const track of tracks)track.reverse();
      },
      cancel(){
        root.classList.remove('dealing');
        tracks[0].onfinish=null;
        for(const track of tracks)track.cancel();
        for(const node of temporary)node.remove();
      }
    };
  }
  // A fresh spread has an initial deal of its own. Measure the resting slots,
  // leaving the slow orbital and starlight animations running underneath.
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
    const turn=timeline(960,!on,done);
    const {play,stage}=turn;
    const major=find('.major'),centreCard=major.getBoundingClientRect();
    // Gather the four minor cards behind the portrait in opposing pairs.
    [...find('.hand').children].forEach((card,i)=>{
      const side=i<2?-1:1,delay=i%2*.085;
      const travel=offset(centreCard,card.getBoundingClientRect());
      play(card,[frame(0,{opacity:1,transform:'none'}),frame(delay+.04,{opacity:1,transform:'none'}),
        frame(delay+.43,{opacity:0,transform:travel+' rotate('+(-side*33)+'deg) scale(.36)'})]);
    });
    play(find('.mast'),[frame(0,{opacity:1,clipPath:'inset(-40% -6%)'}),
      frame(.45,{opacity:0,clipPath:'inset(-40% 50%)'})]);
    play(major,[frame(0,{transform:'none',opacity:1}),frame(.23,{transform:'scale(1.045) rotate(-4deg)',opacity:1}),
      frame(.65,{transform:'perspective(850px) rotate(12deg) rotateY(90deg) scale(.25)',opacity:0})]);
    play(find('.orbit svg'),[frame(0,{transform:'none',opacity:1}),
      frame(.27,{transform:'rotate(-16deg) scale(1.07)',opacity:1}),
      frame(.77,{transform:'rotate(115deg) scale(.02)',opacity:0})]);
    play(find('#tendrils'),fade(0,.22));
    play(spread,[frame(0,{opacity:1}),...fade(.72,.85)]);
    // Let the last glint join the star painted 29% down the landscape.
    const star=document.createElement('div');
    star.className='sky-flare';
    stage.append(star);
    const field=stage.getBoundingClientRect(),anchor=offset(centreCard,field);
    const sky='translate(0,'+(-field.height*.21)+'px)';
    play(star,[frame(0,{opacity:0}),frame(.37,{opacity:0,transform:anchor+' rotate(-20deg) scale(0)'}),
      frame(.58,{opacity:1,transform:anchor+' rotate(20deg) scale(.46)'}),
      frame(.85,{opacity:1,transform:sky+' rotate(90deg) scale(.26)'}),
      frame(1,{opacity:0,transform:sky+' rotate(90deg) scale(.05)'})]);
    return turn;
  }

  // The Magician's lemniscate, the Priestess's moon and pillars, and the
  // Hermit's lantern. Each is drawn around the original scan as it rises.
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
    const field=stage.getBoundingClientRect();
    const size=Math.min(field.height*.6,field.width*.47,420);
    const width=size*.58;
    const fit=el=>{
      const box=el.getBoundingClientRect();
      return offset(box,field)+' scale('+box.width/width+','+box.height/size+')';
    };
    const start=fit(from),end=fit(to);
    for(const el of [from,to])play(el,[{opacity:0},{opacity:0}]);
    stage.style.setProperty('--face-height',size+'px');
    const glow=document.createElement('div');
    glow.className='card-light';
    if(emblems[id])glow.innerHTML='<svg viewBox="-100 -100 200 200"><path pathLength="1" d="'+emblems[id]+'"/></svg>';
    stage.append(glow);
    play(glow,[frame(0,{opacity:0,transform:'scale(.2)'}),frame(.36,{opacity:1,transform:'scale(1)'}),
      frame(.57,{opacity:1,transform:'scale(1.06)'}),frame(.81,{opacity:0,transform:'scale(1.34)'})]);
    if(glow.firstChild)play(glow.querySelector('path'),[frame(0,{strokeDashoffset:1}),
      frame(.16,{strokeDashoffset:1}),frame(.61,{strokeDashoffset:0})]);

    // Two works fan out behind the Magician, then slip back into the deck.
    if(id==='projects'&&!table){
      [...find('.work-fan').querySelectorAll('a img')].forEach((art,i)=>{
        const card=art.cloneNode(),side=i?1:-1;
        card.loading='eager';
        stage.append(card);
        const fan='translateX('+(side*68)+'%) rotate('+(side*22)+'deg) scale(.83)';
        play(card,[frame(0,{opacity:0}),frame(.26,{opacity:0,transform:'scale(.52)'}),
          frame(.44,{opacity:1,transform:fan}),frame(.53,{opacity:1,transform:fan}),
          frame(.69,{opacity:0,transform:'scale(.3)'})]);
      });
    }
    const card=to.cloneNode();
    card.loading='eager';
    stage.append(card);
    const tilt=id==='blog'?-13:id==='academics'?0:10;
    const lift=id==='academics'?'translateY(12%) rotateX(28deg)':'rotate('+tilt+'deg) rotateY('+tilt*3+'deg)';
    play(card,[frame(0,{transform:start,filter:'sepia(.25) brightness(.88)'}),
      frame(.33,{transform:'perspective(850px) '+lift+' scale(.92)',filter:'none'}),
      frame(.55,{transform:'none',filter:'brightness(1.12)'},'cubic-bezier(.55,.02,.22,1)'),
      frame(1,{transform:end,filter:'sepia(.1)'})]);
  }
  // The Minor Arcana travel from a single stack to their measured slots.
  // Use the same timeline as the departing Magician so Back can gather them.
  function layWorks(play,stage){
    const pile=(stage || find('.works')).getBoundingClientRect();
    const cards=[...find('.works').querySelectorAll('a')];
    const slots=cards.map(a=>a.querySelector('img').getBoundingClientRect());
    cards.forEach((a,i)=>{
      const start=(stage ? .31 : .04)+i/cards.length*(stage ? .34 : .44);
      const from=offset(pile,slots[i])+' rotate('+((i%5-2)*5)+'deg) scale(.78)';
      play(a,[frame(0,{opacity:0,transform:from}),frame(start,{opacity:0,transform:from}),
        frame(start+.075,{opacity:1}),frame(start+.35,{opacity:1,transform:'none'})]);
      play(a.querySelector('span'),[frame(0,{opacity:0}),frame(start+.2,{opacity:0}),frame(start+.35,{opacity:1})]);
    });
    play(find('.selected-work'),[frame(0,{opacity:0}),frame(.52,{opacity:0,transform:'translateY(12px)'}),
      frame(.96,{opacity:1,transform:'none'})]);
  }
  function lay(entering){
    // Let the frame open on direct visits before the cards start moving.
    layWorks((el,frames)=>el.animate(frames,{id:'lay',delay:entering?690:0,duration:820,fill:'backwards'}));
  }
  function read(id,back,done,table){
    rest(spread);
    rest(reading);
    const turn=timeline(back?880:1160,back,done);
    const {play,stage}=turn;
    turn.id=id;
    rise(id,stage,play,table);
    play(spread,[frame(0,{opacity:1,transform:'none'}),
      frame(.36,{opacity:0,transform:'scale(.84)'})]);
    play(find('.mast'),[frame(0,{transform:'none'}),frame(.32,{transform:'translateY(-30%)'})]);
    play(find('.orbit svg'),[frame(0,{transform:'none'}),frame(.39,{transform:'rotate(44deg) scale(1.38)'})]);
    play(find('.minor'),[frame(0,{opacity:0}),frame(.58,{opacity:0}),frame(.95,{opacity:1})]);
    if(table){
      play(find('.tabletop'),[frame(0,{opacity:0}),frame(.48,{opacity:1})]);
      play(find('.scry'),[frame(0,{opacity:0}),frame(.27,{opacity:0}),frame(.62,{opacity:1})]);
      for(const a of find('.minor').children){
        const from='translate(var(--from,0%),25%) scale(.82)';
        play(a,[frame(0,{transform:from}),frame(.54,{transform:from}),frame(.95,{transform:'none'})]);
      }
    }
    if(table && id==='projects'){
      layWorks(play,stage);
      return turn;
    }
    const fold=id==='blog'?'50% -5%':'-5% 50%';
    play(find('.scroll'),[frame(0,{clipPath:'inset('+fold+')'}),
      frame(.5,{clipPath:'inset('+fold+')',transform:'scale(.93)'}),
      frame(.99,{clipPath:'inset(-5% -5%)',transform:'scale(1)'})]);
    // Run the curl highlights on the same clock as the edges of the paper.
    const axis=id==='blog'?'translateY':'translateX';
    for(let i=0;i<2;i++){
      const curl=document.createElement('div');
      curl.className=id==='blog'?'curl vertical':'curl';
      find('.folio').append(curl);
      turn.temporary.push(curl);
      play(curl,[frame(0,{opacity:0}),frame(.5,{opacity:1,transform:axis+'(50%)'}),
        frame(.99,{opacity:0,transform:axis+'(-5%)'})]);
    }
    if(!table)play(find('.folio-top'),[frame(0,{opacity:0}),frame(.69,{opacity:0}),frame(.96,{opacity:1})]);
    play(find('.leaf'),[frame(0,{opacity:0}),frame(.63,{opacity:0,translate:'0 14px'}),
      frame(1,{opacity:1,translate:'0 0'})]);
    return turn;
  }
  return {read,veil,rest,lay};
})();
