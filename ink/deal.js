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
    const play=(target,frames,portion=1)=>{
      // Hold the last pose until the entire scene has finished.
      const last=frames.at(-1);
      if(last.offset<1)frames.push({...last,offset:1});
      const track=target.animate(frames,{duration:duration*portion,fill:'both',direction:back?'reverse':'normal'});
      if(!tracks.length)track.onfinish=finish;
      // A second wave can join after the previous reading has folded away.
      if(tracks[0]?.startTime!=null)track.startTime=tracks[0].startTime;
      tracks.push(track);
      return track;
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
    if(portrait && table){
      // Returning home turns the historical Fool back into the portrait.
      const reverse=card.cloneNode();
      reverse.src=find('#turn-card .reverse').src;
      stage.append(reverse);
      play(reverse,[frame(0,{transform:start}),frame(.46,{transform:'perspective(900px) rotateY(90deg)'})]);
      play(card,[frame(0,{transform:'perspective(900px) rotateY(-90deg)'}),
        frame(.46,{transform:'perspective(900px) rotateY(-90deg)'}),frame(.72,{transform:'none'}),frame(1,{transform:end})]);
      stage.append(card);
      return;
    }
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
  // A change of reading keeps the tabletop live. The outgoing objects are
  // back in the pack by the time the lifted Major reaches the centre.
  function collect(previous,play){
    const scroll=find('.scroll');
    if(previous==='projects'){
      const pile=scroll.getBoundingClientRect();
      const works=[...find('.works').querySelectorAll('a')];
      const slots=works.map(a=>a.querySelector('img').getBoundingClientRect());
      works.forEach((a,i)=>{
        play(a,[frame(0,{transform:'none'}),frame(.18+i*.004,{
          transform:offset(pile,slots[i])+' scale(.6) rotate('+((i-7)*2)+'deg)'
        })]);
      });
      play(find('.selected-work'),fade(0,.15));
    }else if(previous==='profile'){
      for(const [i,slip] of [...find('.visiting').children].entries()){
        play(slip,[frame(0,{transform:'none'}),frame(.17+i*.018,{transform:'translateX(-132%) rotate(-8deg)'})]);
      }
    }
    const fold={
      profile:'translateY(16%) rotate(-7deg) scale(.66)',
      academics:'perspective(1000px) rotateX(68deg) scale(.61)',
      blog:'translateY(20%) scale(.8,.12)',
      projects:'scale(.9)'
    };
    return play(scroll,[frame(0,{opacity:1,transform:'none'},'ease-in'),
      frame(1,{opacity:0,transform:fold[previous]})],.24);
  }

  const lifted='translateY(-6%) rotate(-5deg) scale(.95)';
  function change(previous,id,reveal,done){
    rest(reading);
    const turn=timeline(1100,false,done);
    const {play,stage}=turn;
    const scroll=find('.scroll');
    // Centre the effects over the cloth, leaving the other cards available.
    stage.style.top=scroll.getBoundingClientRect().top-vista.getBoundingClientRect().top+'px';
    stage.dataset.to=id;
    const field=stage.getBoundingClientRect();
    const source=find('.minor a[aria-current] img');
    const face=source.cloneNode();
    face.loading='eager';
    const card=document.createElement('div');
    card.className='drawn-card';
    card.append(face);
    stage.append(card);
    // A click can arrive while the thumbnail is still straightening.
    // Land on its unrotated slot, not the bounds of its tilted corners.
    const slot=source.parentElement.getBoundingClientRect();
    const height=source.offsetHeight;
    const box={left:slot.left,width:slot.width,top:slot.top-height*.04,height};
    const start=offset(box,field)+' scale('+height/card.offsetHeight+')';
    // Lift immediately. The landing point is measured once the new objects
    // are on the cloth, then the rest of the same flight is filled in.
    const lift=[frame(0,{transform:start}),frame(.3,{transform:lifted+' rotateY(0deg)'})];
    const flight=play(card,[...lift]);
    play(source,[frame(0,{opacity:0}),frame(.66,{opacity:0}),frame(.86,{opacity:1})]);
    scroll.inert=true;
    const gathering=collect(previous,play);
    let waiting=true;
    function swap(){
      gathering.onfinish=null;
      gathering.cancel();
      scroll.inert=false;
      waiting=false;
      reveal();
      rest(scroll);
    }
    gathering.onfinish=()=>{
      swap();
      const scene={profile:letter,projects:conjure,academics:gates,blog:lantern}[id];
      const landing=scene({play,stage,field,card,start});
      const last=landing.at(-1);
      last.opacity??=1;
      flight.effect.setKeyframes([...lift,...landing,{...last,offset:last.offset+.06,opacity:0},{...last,offset:1,opacity:0}]);
    };
    return {cancel(){
      if(waiting)swap();
      turn.cancel();
    }};
  }

  // The Fool lands on the compass. The quill follows the flourish on the
  // page itself, so the nib meets the ink at any font size or aspect ratio.
  function correspondence(play){
    const paper=find('.stationery'),pen=find('.plume'),line=find('.flourish path');
    const nib=pen.getBoundingClientRect(),matrix=line.getScreenCTM();
    const length=line.getTotalLength();
    const strokes=Array.from({length:41},(_,i)=>{
      const p=line.getPointAtLength(length*i/40).matrixTransform(matrix);
      const x=p.x-nib.left-nib.width*.05,y=p.y-nib.top-nib.height*.96;
      return frame(.58+i*.008,{opacity:1,transform:'translate('+x+'px,'+y+'px) rotate('+(i*.45-16)+'deg)'},'linear');
    });
    play(pen,[frame(0,{opacity:0}),frame(.49,{opacity:0,transform:'translate(-160%,-110%) rotate(-38deg)'}),
      ...strokes,frame(1,{opacity:1,transform:'none'})]);
    play(line,[frame(0,{strokeDashoffset:1}),frame(.58,{strokeDashoffset:1},'linear'),frame(.9,{strokeDashoffset:0})]);
    play(paper,[frame(0,{opacity:0}),frame(.27,{opacity:0,transform:'translate(16%,12%) rotate(10deg) scale(.8)'}),
      frame(.57,{opacity:1,transform:'none'})]);
    play(find('.postmark'),[frame(0,{opacity:0}),frame(.46,{opacity:0,transform:'scale(2) rotate(-16deg)'}),
      frame(.61,{opacity:1,transform:'scale(.93)'}),frame(.66,{transform:'none'})]);
    [...find('.visiting').children].forEach((a,i)=>{
      const delay=.4+i*.058;
      play(a,[frame(0,{opacity:0}),frame(delay,{opacity:0,transform:'translate(-115%,0) rotate(-10deg)'}),
        frame(delay+.26,{opacity:1,transform:'none'})]);
    });
  }
  function letter({play,field,card}){
    const target=find('#turn-card .card-faces').getBoundingClientRect();
    correspondence(play);
    play(find('.historic'),[frame(0,{opacity:0}),frame(.4,{opacity:0,transform:'scale(.6)'}),
      frame(.72,{opacity:1,transform:'none'})]);
    play(find('#turn-card'),[frame(0,{opacity:0}),frame(.68,{opacity:0}),frame(.75,{opacity:1})]);
    const landing=offset(target,field)+' scale('+target.height/card.offsetHeight+')';
    return [frame(.46,{transform:'translate(-58%,-16%) rotate(9deg) scale(1.12)'}),
      frame(.72,{transform:landing,opacity:1}),frame(.76,{transform:landing,opacity:0})];
  }

  function ornament(stage,name){
    const node=document.createElement('div');
    node.className=name;
    stage.prepend(node);
    return node;
  }

  // The Magician draws the two lobes of the infinity sign in opposite
  // directions, then the pack flies out from beneath the card.
  function conjure({play,stage,start}){
    const loop=ornament(stage,'lemniscate');
    loop.innerHTML='<svg viewBox="-130 -68 260 136">'+
      [1,-1].map(sign=>'<path pathLength="1" transform="scale('+sign+' 1)" d="M0 0C-55-70-118-62-118 0S-55 70 0 0"/>').join('')+'</svg>';
    for(const path of loop.querySelectorAll('path')){
      play(path,[frame(0,{strokeDashoffset:1}),frame(.22,{strokeDashoffset:1},'linear'),
        frame(.56,{strokeDashoffset:0})]);
    }
    play(loop,[frame(0,{opacity:0}),frame(.23,{opacity:1}),frame(.53,{opacity:1,transform:'scale(1)'}),
      frame(.76,{opacity:0,transform:'scale(1.14)'})]);
    layWorks(play,stage);
    return [frame(.58,{transform:'translateY(0%) rotate(6deg) scale(1) rotateY(360deg)'},'ease-in-out'),
      frame(.88,{transform:start})];
  }

  // The Priestess sits between two pillars. A pair of opposing doors open
  // onto Tom Gate while the crescent rises above them.
  function gates({play,stage,start}){
    for(const side of [-1,1]){
      const door=ornament(stage,'pillar '+(side<0?'left':'right'));
      const closed='perspective(1000px) rotateY(0deg)';
      play(door,[frame(0,{opacity:0}),frame(.24,{opacity:0,transform:'scale(.45)'}),
        frame(.4,{opacity:1,transform:closed}),frame(.5,{opacity:1,transform:closed}),
        frame(.88,{opacity:0,transform:'perspective(1000px) rotateY('+(side*102)+'deg)'})]);
    }
    const moon=ornament(stage,'rising-moon');
    play(moon,[frame(0,{opacity:0}),frame(.27,{opacity:0,transform:'translateY(80%) scale(.36)'}),
      frame(.5,{opacity:1,transform:'translateY(-30%) scale(1)'}),
      frame(.8,{opacity:0,transform:'translateY(-80%) scale(1.23)'})]);
    play(find('.scroll'),[frame(0,{clipPath:'inset(10% 50%)'}),frame(.45,{clipPath:'inset(10% 50%)'}),
      frame(.83,{clipPath:'inset(-5%)'})]);
    play(find('.gate-print'),[frame(0,{transform:'translateY(14%)',opacity:0}),
      frame(.55,{opacity:0}),frame(.9,{transform:'none',opacity:1})]);
    return [frame(.47,{transform:'none'}),frame(.84,{transform:start})];
  }

  // The Hermit's light swings down from the card and opens a pool of light
  // over the letter, leaving a single star on the printed page.
  function lantern({play,stage,start}){
    const light=ornament(stage,'lantern-light');
    light.innerHTML='<svg viewBox="-110 -110 220 220"><circle r="56" stroke-dasharray="1 4"/>'+
      '<circle r="46"/><path d="'+emblems.blog+'"/><path transform="rotate(30) scale(.54)" d="'+emblems.blog+'"/></svg>';
    const star=find('.lantern').getBoundingClientRect();
    const end=offset(star,stage.getBoundingClientRect())+' scale(.13)';
    play(light,[frame(0,{opacity:0}),frame(.26,{opacity:0,transform:'translate(-18%,-30%) scale(.14)'}),
      frame(.48,{opacity:1,transform:'translate(-10%,-6%) rotate(-24deg) scale(.9)'}),
      frame(.6,{opacity:1,transform:'rotate(20deg) scale(1.34)'}),
      frame(.9,{opacity:0,transform:end})]);
    const page=find('.scroll');
    const box=page.getBoundingClientRect();
    const centreY=(star.top+star.height/2-box.top)/box.height*100;
    const circle=r=>'circle('+r+'% at 50% '+centreY+'%)';
    play(page,[frame(0,{clipPath:circle(0)}),frame(.41,{clipPath:circle(0)}),
      frame(.9,{clipPath:circle(100)})]);
    play(find('.lantern'),[frame(0,{opacity:0}),frame(.68,{opacity:0,transform:'rotate(-52deg) scale(.4)'}),
      frame(.93,{opacity:1,transform:'none'})]);
    return [frame(.48,{transform:'translate(28%,-6%) rotate(12deg)'}),frame(.79,{transform:start})];
  }
  return {read,veil,rest,lay,change,correspondence};
})();
