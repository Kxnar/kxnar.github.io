// Ink reads the same routes and content as the shell, with a card for each destination.
window.KX = window.KX || {};
KX.arcana = (() => {
  'use strict';
  const root=document.getElementById('arcana');
  const find=selector=>root.querySelector(selector);
  const all=selector=>[...root.querySelectorAll(selector)];
  const element=(type,text,cls)=>{
    const node=document.createElement(type);
    if(text)node.textContent=text;
    if(cls)node.className=cls;
    return node;
  };
  const deck=[
    ['profile','0','The Fool','About me','fool.webp'],
    ['projects','I','The Magician','Projects','01.webp'],
    ['academics','II','The High Priestess','Academics','02.webp'],
    ['blog','IX','The Hermit','Letters','09.webp'],
    ['fractals','XVII','The Star','Fractals','17.webp'],
  ];
  const art=file=>'ink/cards/'+file;
  const table=matchMedia(document.getElementById('table-style').media);
  let active,ready=false;
  function cardLink([id,number,name,section,file],compact){
    const a=element('a');
    a.href='#'+id;
    a.setAttribute('aria-label',section+' — '+name);
    const img=element('img');
    img.decoding='async';
    if(compact)img.loading='lazy';
    img.width=id==='profile'?560:210;
    img.height=id==='profile'?1068:362;
    img.src=art(file);
    img.alt='';
    const label=element('span',null,'card-type');
    label.append(element('small',number),element('strong',section));
    a.append(img,label);
    if(compact)a.title=section;
    if(id==='fractals'&&!compact){
      a.onpointerenter=()=>KX.astral.reach(a);
      a.onfocus=()=>{if(a.matches(':focus-visible'))KX.astral.reach(a)};
    }
    return a;
  }
  function decorations(){
    // Encode the prompt in broken rows that taper into the corner of the frame.
    const bits=Array.from('ssh guest@kxnar',c=>c.charCodeAt(0).toString(2).padStart(8,'0')).join('');
    const binary=find('.terminal-bits');
    const lengths=[18,13,15,9,6,5,3];
    const bitsFrag=document.createDocumentFragment();
    lengths.forEach((length,row)=>{
      const start=(row*23)%bits.length;
      const chunk=(bits+bits).slice(start,start+length);
      bitsFrag.append(element('span',chunk));
    });
    binary.append(bitsFrag);
    // These rules and compass markings are drawn at display size, independently of the scans.
    const corner=`<svg viewBox="0 0 104 104" aria-hidden="true">
      <path d="M1 99V38Q1 1 38 1H99M9 85V43Q9 9 43 9H85M1 7h6V1M8 8l30 30M22 21Q2 46 24 62Q14 33 37 30M21 22Q46 2 62 24Q33 14 30 37"/>
      <path class="filled" d="M55 5l9-3 9 3-9 3zM5 55l3 9-3 9-3-9zM29 29Q26 42 42 42Q42 26 29 29"/>
      <circle cx="16" cy="16" r="3" class="red"/>
    </svg>`;
    find('.filigree').innerHTML=corner.repeat(4);
    const phases=`<svg aria-hidden="true" viewBox="0 -12 104 24">
      <g class="branches" fill="none" stroke="currentColor" stroke-linecap="round">
        <path pathLength="1" d="M42 0H26L14-7 5-6"/>
        <path pathLength="1" d="M42 0H26L14 7 5 6"/>
        <path pathLength="1" d="M42 0H26L14-7 11-11M42 0H26L14 7 11 11"/>
        <path pathLength="1" d="M42 0H26L10 0 3-3M42 0H26L10 0 3 3"/>
      </g>
      <path d="M56-9a9 9 0 1 0 0 18A12 12 0 0 1 56-9ZM76-8a8 8 0 0 0 0 16z"/>
      <circle cx="95" r="8"/>
    </svg>`;
    find('.phases').insertAdjacentHTML('afterbegin',phases);
    find('.phases').insertAdjacentHTML('beforeend',phases);
    let tickPath='';
    for(let i=0;i<72;i++){
      const a=i*5*Math.PI/180,s=Math.sin(a),c=Math.cos(a);
      const r2=i%6===0?245:i%3===0?226:218;
      tickPath+=`M${(213*s).toFixed(1)} ${(-213*c).toFixed(1)}L${(r2*s).toFixed(1)} ${(-r2*c).toFixed(1)}`;
    }
    const jewel=`<path d="M0-16 3-3 12 0 3 3 0 16-3 3-12 0-3-3Z" class="filled"/>`;
    find('.orbit').innerHTML=`<svg viewBox="-255 -255 510 510">
      <g class="dial" opacity=".86"><circle r="208"/><circle r="213"/><circle r="231"/>
        <circle r="189" stroke-dasharray="2 6"/><path d="${tickPath}"/>
        <path d="M0-213L184 106H-184ZM0 213L184-106H-184Z"/>
      </g>
      ${[0,60,90,120,180,240,270,300].map(angle=>`<g transform="rotate(${angle}) translate(0 -231)">
        <circle r="8"/>${jewel}<circle r="3" class="red"/>
      </g>`).join('')}
    </svg>`;
    const stars=[[6,20],[17,12,true],[24,9],[32,30,true],[62,4],[72,14,true],[88,11],[96,6]];
    const sparkFrag=document.createDocumentFragment();
    stars.forEach(([x,y,travels],i)=>{
      const s=element('i',null,'spark');
      if(travels)s.classList.add('traveller');
      s.style.cssText='left:'+x+'%;top:'+y+'%;--size:'+(i%3===0?7:4)+'px';
      sparkFrag.append(s);
    });
    find('.sky').append(sparkFrag);
  }
  // Decode the artwork as the visitor approaches the deck, ahead of the first deal.
  function prepare(){
    if(ready)return;
    init();
    for(const url of ['ink/valley.webp',art(deck[0][4])]){
      const image=new Image();
      image.src=url;
      image.decode().catch(()=>{});
    }
    if(document.fonts){
      document.fonts.load('520 1em Cinzel').catch(()=>{});
      document.fonts.load('italic 1em Newsreader').catch(()=>{});
    }
  }
  const enter=document.getElementById('enter-ink');
  enter.addEventListener('focus',prepare,{once:true});
  enter.addEventListener('pointerenter',prepare,{once:true});

  function init(){
    ready=true;
    decorations();
    const time=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',hour:'2-digit',minute:'2-digit'});
    const update=()=>{find('#oxford-time').textContent=time.format(new Date())};
    update();
    setInterval(()=>{if(document.documentElement.dataset.design==='ink'&&!document.hidden)update()},15000);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden&&document.documentElement.dataset.design==='ink')update()});
    const handFrag=document.createDocumentFragment(),minorFrag=document.createDocumentFragment();
    for(const card of deck){
      if(card[0]!=='profile')handFrag.append(cardLink(card,false));
      minorFrag.append(cardLink(card,true));
    }
    find('.hand').append(handFrag);
    find('.minor').append(minorFrag);
    // The top row uses the same historical deck as the other four cards.
    const fool=find('.minor a[href="#profile"] img');
    const frontCard=turn.querySelector('.front'),reverseCard=turn.querySelector('.reverse');
    const matchDeck=()=>{
      fool.src=art(table.matches?'00.webp':deck[0][4]);
      // The print replaces the flying card on its first visible frame.
      frontCard.decoding=table.matches?'sync':'async';
    };
    table.addEventListener('change',matchDeck);
    matchDeck();
    const labels={github:'GitHub',linkedin:'LinkedIn',email:'Email',cv:'CV'};
    const profiles=find('.profiles');
    const visitFrag=document.createDocumentFragment();
    for(const source of document.querySelectorAll('#home .links a')){
      const a=source.cloneNode(false);
      a.removeAttribute('data-icon');
      const seal=element('span',null,'seal');
      seal.append(source.querySelector('svg').cloneNode(true));
      a.textContent=labels[source.textContent.trim()];
      if(source.matches('[data-icon=github],[data-icon=linkedin]'))profiles.append(a.cloneNode(true));
      a.prepend(seal);
      visitFrag.append(a);
    }
    find('.visiting').append(visitFrag);
    frontCard.fetchPriority='low';
    const warmFool=()=>{
      if(!frontCard.getAttribute('src'))frontCard.src=art('00.webp');
      if(table.matches)paintGlass();
      for(const url of ['ink/paper.webp',...(table.matches?['ink/wood-table.jpg']:[])]){
        const im=new Image();im.decoding='async';im.src=url;im.decode().catch(()=>{});
      }
    };
    reverseCard.src=art('fool.webp');
    major.addEventListener('pointerenter',warmFool,{once:true});
    major.addEventListener('focus',warmFool,{once:true});
    if(window.requestIdleCallback)requestIdleCallback(warmFool,{timeout:1500});
    else setTimeout(warmFool,900);
    turn.onclick=()=>{
      land();
      turnCard(turn.getAttribute('aria-pressed')!=='true');
    };
    find('#reveal-sky').onclick=()=>veil(!root.classList.contains('veiled'));
    // On compact screens keep one list open and return to the chosen work.
    const leaf=find('.leaf');
    leaf.addEventListener('click',e=>{
      if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
      const group=e.target.closest('.group-toggle');
      if(group){
        closeGroups(group);
        if(group.getAttribute('aria-expanded')==='false')leaf.scrollTop=0;
      }else if(e.target.closest('.works a') && find('.works .group-toggle')){
        closeGroups();
        leaf.focus({preventScroll:true});
        leaf.scrollTop=0;
      }
    });
  }
  function closeGroups(except){
    for(const button of all('.group-toggle[aria-expanded=true]')){
      if(button!==except)button.setAttribute('aria-expanded','false');
    }
  }
  const turn=find('#turn-card');
  function turnCard(flipped){
    turn.setAttribute('aria-pressed',flipped);
    turn.querySelector('.front').setAttribute('aria-hidden',flipped);
    turn.querySelector('.reverse').setAttribute('aria-hidden',!flipped);
  }
  async function closeCaption(){
    const title=find('.inscription');
    if(!title)return;
    title.classList.add('closing');
    const wipe=title.firstChild?.getAnimations().find(a=>a.transitionProperty==='clip-path');
    if(wipe)await wipe.finished.catch(()=>{});
  }
  function caption(text,href){
    const link=find('.caption');
    // Replay the rules when changing cards, keeping focus on the link.
    link.href=href;
    const current=link.querySelector('.inscription');
    if(current && current.textContent===text){
      current.classList.remove('closing');
      return;
    }
    const title=element('span',null,'inscription');
    title.append(element('span',text));
    link.replaceChildren(title);
  }
  let revision=0;
  async function retitle(text,href){
    const request=++revision;
    const title=find('.inscription');
    if(title && title.textContent!==text && !reduced.matches)await closeCaption();
    if(request===revision)caption(text,href);
  }
  let eclipse;
  function endVeil(){
    eclipse?.cancel();
    eclipse=null;
  }
  function veil(on){
    land();
    KX.sound('sweep');
    setVeil(on);
    if(!reduced.matches){
      if(eclipse)eclipse.reverse();
      else eclipse=KX.deal.veil(on,endVeil);
    }
    retitle(on?'The Star':'The Fool',on?'#fractals':'#profile');
  }
  function setVeil(on){
    if(root.classList.contains('veiled')===on)return;
    if(on)root.classList.remove('opening');
    root.classList.toggle('veiled',on);
    find('.spread').inert=on;
    const toggle=find('#reveal-sky');
    toggle.setAttribute('aria-pressed',on);
    toggle.firstElementChild.setAttribute('aria-hidden',on);
    toggle.lastElementChild.setAttribute('aria-hidden',!on);
  }

  // Follow the terminal groups for ordering, headings and public links.
  const workDetails={
    renderer:['Fractal Renderer','Wands01','Ace of Wands'],
    bta:['BTA-Rust','Pents08','Eight of Pentacles','I like playing Better Than Adventure, but it runs terribly on my laptop. So I started rewriting it in Rust. I’ve ported the game loop, simulation and renderer, and I still use Java to read BTA’s registries during setup.'],
    monte:['Monte Carlo','Pents02','Two of Pentacles','I started by pricing European puts. Now I’m testing how many samples I need to price Asian puts accurately.'],
    mcdev:['mcdev','10','Wheel of Fortune'],
    anywhere:['BTA Anywhere','Cups02','Two of Cups','A way for my friends to drop into my single-player Minecraft world without setting up a server.'],
    budget:['SDF Budget Lab','Pents04','Four of Pentacles','How much detail can I fit into a fixed amount of memory before the shape starts falling apart?'],
    neural:['Neural Geometry','Pents03','Three of Pentacles','How much of a solid shape can a tiny neural network learn to reconstruct?'],
    fracta:['Fracta','Cups07','Seven of Cups'],
    boredom:['Boredom','Wands07','Seven of Wands'],
    koi:['Koi Pond','Cups01','Ace of Cups'],
    squid:['Squid Ink','Cups11','Page of Cups'],
    shotlab:['ShotLab','Wands06','Six of Wands','Point a camera at your jumpshot and let a computer pick apart your form.'],
    fly:['Fly Jumpshot','Wands08','Eight of Wands','I gave a fly brain a basketball and tried to teach it to shoot.'],
    diaries:['BTA Diaries','Pents11','Page of Pentacles'],
    orion:['Orion (WIP)','Wands02','Two of Wands','Work in progress for the European Rover Challenge, a student robotics competition on simulated Martian terrain.']
  };
  const works=[...document.querySelectorAll('.project-card[data-work]')].map(card=>{
    const slug=card.dataset.work;
    const [title,file,caption,copy=card.querySelector('.project-desc').textContent.trim()]=workDetails[slug];
    return {slug,title,file,caption,copy,card};
  });
  let crystalPainted=false,crystalQueued=false;
  function paintGlass(){
    if(crystalPainted||crystalQueued)return;
    if(!table.matches){
      table.addEventListener('change',paintGlass,{once:true});
      return;
    }
    crystalQueued=true;
    // Defer the thumbnail fractal render until no transition is in flight.
    const run=()=>{
      if(root.classList.contains('drawing')||root.classList.contains('dealing')){
        setTimeout(run,200);
        return;
      }
      crystalQueued=false;
      if(crystalPainted||!table.matches)return;
      const canvas=find('.crystal canvas');
      KX.astral.renderCrystal(canvas);
      if(!reading.hidden && !reduced.matches)canvas.animate([{opacity:0},{opacity:1}],{duration:320});
      crystalPainted=true;
    };
    if(window.requestIdleCallback)requestIdleCallback(run,{timeout:900});
    else setTimeout(run,260);
  }
  function projects(key){
    const index=Math.max(0,works.findIndex(w=>w.slug===key));
    const list=find('.works');
    if(!list.children.length){
      let group,links;
      const frag=document.createDocumentFragment();
      works.forEach(({slug,title,file,card})=>{
        if(group!==card.parentElement){
          group=card.parentElement;
          const heading=element('h2',group.previousElementSibling.textContent);
          KX.mobileGroup(heading);
          const fold=element('div',null,'fold');
          links=element('div',null,'work-links');
          fold.append(links);
          frag.append(heading,fold);
        }
        const a=element('a');
        a.href='#projects/'+slug;
        const detail=element('img');
        detail.loading='lazy';
        detail.decoding='async';
        detail.width=300;
        detail.height=518;
        detail.src=art(file+'.webp');
        detail.alt='';
        const number=element('small');
        number.setAttribute('aria-hidden','true');
        a.append(detail,element('span',title),number);
        links.append(a);
      });
      list.append(frag);
    }
    // Show the index on entry, or the card itself for a direct link.
    all('.works .group-toggle').forEach((button,i)=>button.setAttribute('aria-expanded',!key && i===0));
    // Back from the viewer can restore the very same work.
    if(list.querySelector('[aria-current]')?.hash==='#projects/'+works[index].slug)return;
    all('.works a').forEach((a,i)=>{
      if(i===index)a.setAttribute('aria-current','true');
      else a.removeAttribute('aria-current');
    });
    const {slug,title,file,caption,copy,card}=works[index];
    const face=element('img',null,'work-face');
    face.decoding='async';
    face.width=300;
    face.height=518;
    face.alt='';
    face.src=art(file+'.webp');
    find('.work-face').replaceWith(face);
    // The two exposed cards are also links. Keep the anchors in place for keyboard users.
    all('.work-fan a').forEach((a,i)=>{
      const offset=i===0?-1:1;
      const {slug,title:name,file:image}=works[(index+offset+works.length)%works.length];
      a.href='#projects/'+slug;
      a.setAttribute('aria-label',(i===0?'Previous project, ':'Next project, ')+name);
      const img=element('img');
      img.decoding='async';
      img.width=300;
      img.height=518;
      img.src=art(image+'.webp');
      img.alt='';
      a.replaceChildren(img);
    });
    const text=element('div');
    text.append(element('small',caption),element('h2',title),element('p',copy));
    const links=element('div',null,'project-links');
    if(slug==='renderer'){
      const explore=element('a','Explore Fractals →');
      explore.href='#fractals';
      links.append(explore);
    }
    for(const source of card.querySelectorAll('a.project-link')){
      const link=source.cloneNode(true);
      if(slug==='fracta')link.textContent='Watch the film ↗';
      links.append(link);
    }
    if(links.childElementCount)text.append(links);
    find('.work-description').replaceChildren(text);
    find('.selected-work').scrollTop=0;
    if(list.scrollHeight>list.clientHeight){
      list.querySelector('[aria-current]').scrollIntoView({block:'nearest'});
    }
  }
  const names = {'A8':'Probability (A8)','phil.turing':'Turing on computability and intelligence','phil.ptlp':'Logic and probability in philosophy',
    'phil.logic':'Introduction to logic','cs.ips':'Introduction to proof systems'};
  const terms = new Map();
  const picker=find('#term-picker'), list=find('#term-list'), subjects=find('#subjects');
  let selectedTerm=0;
  function term(index){
    selectedTerm=index;
    const label=list.children[index].textContent;
    picker.setAttribute('aria-label','Choose academic term, '+label);
    [...list.children].forEach((button,i)=>{
      button.setAttribute('aria-pressed',i===index);
      picker.children[i].inert=i!==index;
      subjects.children[i].inert=i!==index;
    });
    find('#prev-term').disabled=index===0;
    find('#next-term').disabled=index===terms.size-1;
  }
  // The paper is masked and scrolls independently. Place the menu above it in the top layer.
  function placeTerms(){
    if(!list.matches(':popover-open'))return;
    const box=picker.getBoundingClientRect();
    const above=box.top-12,below=innerHeight-box.bottom-12;
    const up=below<list.scrollHeight && above>below;
    list.style.maxHeight=Math.max(0,up?above:below)+'px';
    list.style.top=(up?box.top-list.offsetHeight-5:box.bottom+5)+'px';
    list.style.left=(box.left+(box.width-list.offsetWidth)/2)+'px';
  }
  function academics(modules) {
    for (const m of modules) {
      const label=m.term.charAt(0).toUpperCase()+m.term.slice(1).replace("'",'20');
      if(!terms.has(label)) terms.set(label,[]);
      terms.get(label).push(m);
    }
    [...terms].forEach(([label,group],index)=>{
      picker.append(element('span',label));
      const page=element('ul');
      page.append(...group.map(m=>
        element('li',names[m.code] || m.name.charAt(0).toUpperCase()+m.name.slice(1))));
      subjects.append(page);
      const option=element('button',label);
      option.onclick=()=>{
        term(index);
        list.hidePopover();
        picker.focus({preventScroll:true});
      };
      list.append(option);
    });
    list.ontoggle=()=>{
      const open=list.matches(':popover-open');
      window[open?'addEventListener':'removeEventListener']('resize',placeTerms);
      document[open?'addEventListener':'removeEventListener']('scroll',placeTerms,{capture:true,passive:true});
      if(!open)return;
      placeTerms();
      list.children[selectedTerm].focus();
    };
    list.onkeydown=e=>{
      const i=[...list.children].indexOf(e.target);
      const next={ArrowUp:i-1,ArrowDown:i+1,Home:0,End:terms.size-1}[e.key];
      if(next===undefined)return;
      e.preventDefault();
      list.children[(next+terms.size)%terms.size].focus();
    };
    find('#toggle-modules').onclick=()=>find('.module-heading .group-toggle')?.click();
    find('#prev-term').onclick=()=>term(selectedTerm-1);
    find('#next-term').onclick=()=>term(selectedTerm+1);
    const activities=find('#societies');
    for(const item of document.querySelectorAll('#academics li')) activities.append(item.cloneNode(true));
    find('#society-toggle').onclick=()=>KX.crossfade(()=>{
      closeGroups();
      activities.hidden=!activities.hidden;
      find('#term-pages').hidden=!activities.hidden;
      find('#society-toggle').textContent=activities.hidden?'Extracurriculars':'Back to my subjects';
    });
    term(0);
  }

  // Keep the live spread above the paper until its centre card meets the print.
  const spread=find('.spread'),major=find('.major'),reading=find('.reading');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let flight;
  function land(){
    if(!flight)return;
    flight.cancel();
    flight=null;
    spread.hidden=active!=='home';
    reading.hidden=active==='home';
    reading.inert=false;
    spread.inert=false;
    root.classList.remove('drawing');
    // Removing .drawing restores the portrait's initial entrance animation.
    if(active==='home')KX.deal.rest(spread);
    else if(table.matches && active==='profile')KX.deal.rest(reading);
  }
  function settle(){land();endVeil()}
  window.addEventListener('resize',settle);
  reduced.addEventListener('change',settle);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)settle()});
  function drawFool(start){
    // Batch all geometry reads (including flourish path sampling) before starting any animation
    // so frame 0 starts cleanly on slow devices without clock drift.
    const base=major.getBoundingClientRect();
    const end=turn.querySelector('.front').getBoundingClientRect();
    const x=base.x+base.width/2,y=base.y+base.height/2;
    const dx=innerWidth/2-x,dy=innerHeight/2-y;
    const lens=base.height*2.6;
    const close=Math.min(innerHeight*.88,innerWidth*1.28);
    const pose=(left,top,depth,roll,yaw,pitch,sx=1,sy=1)=>
      `translate(${left}px,${top}px) perspective(${lens}px) translateZ(${depth}px) `+
      `rotateZ(${roll}deg) rotateY(${yaw}deg) rotateX(${pitch}deg) scale(${sx},${sy})`;
    const fit=(box,pitch)=>pose(box.x+box.width/2-x,box.y+box.height/2-y,0,0,0,pitch,
      box.width/base.width,box.height/base.height);
    const mailSpec=table.matches?KX.deal.measureCorrespondence():null;

    const duration=1020;
    const flip=major.animate([
      {transform:fit(start,0),easing:'cubic-bezier(.42,0,.73,.55)'},
      {offset:.24,transform:pose(dx,dy-base.height*.12,-lens*.28,-8,-14,66),
        easing:'cubic-bezier(.28,.4,.34,1)'},
      {offset:.54,transform:pose(dx,dy,lens*(1-base.height/close),3,4,185),
        easing:'cubic-bezier(.43,0,.19,1)'},
      {transform:fit(end,180)}
    ],{duration,fill:'forwards'});
    const tracks=root.getAnimations({subtree:true}).filter(a=>a.animationName &&
      a.effect.getTiming().iterations===1 && a.playState==='running' &&
      a.effect.target?.closest?.('.spread,.reading,.caption'));
    for(const track of tracks){
      const finishAt=track.effect.getComputedTiming().endTime;
      if(finishAt<duration)track.effect.updateTiming({endDelay:duration-finishAt});
    }
    const scene=[];
    if(table.matches){
      KX.deal.tableScene((target,frames)=>scene.push(target.animate(frames,{duration,fill:'both'})));
      scene.push(find('.historic').animate([{opacity:0},{offset:.39,opacity:0},{offset:.73,opacity:1},{opacity:1}],{duration,fill:'both'}));
    }
    if(mailSpec)KX.deal.correspondence((target,frames)=>{
      if(target)scene.push(target.animate(frames,{delay:280,duration:duration-280,fill:'both'}));
    },mailSpec);
    flip.onfinish=land;
    flight={
      id:'profile',
      reverse(){
        if(!flip.currentTime){land();return}
        for(const track of [...tracks,...scene])track.reverse();
        flip.reverse();
      },
      cancel(){
        flip.onfinish=null;
        flip.cancel();
        for(const track of scene)track.cancel();
      }
    };
  }
  function changesCard(from,to){
    return table.matches && deck.some(c=>c[0]===from) && deck.some(c=>c[0]===to);
  }
  function usesFlight(from,to){
    return to==='home' || (from==='home' && (table.matches || to!=='sources')) || changesCard(from,to);
  }
  function open(id,modules,entering){
    endVeil();
    if(list.matches(':popover-open'))list.hidePopover();
    // Keep the current spread or reading in place beneath the moving aperture.
    if(id==='fractals'){
      land();
      if(entering)open('home',modules,true);
      document.title='Fractals · Kenar Narayaka';
      KX.astral.open();
      return;
    }
    if(!ready)init();
    const frontImg=turn.querySelector('.front');
    if(id==='profile'&&!frontImg.getAttribute('src'))frontImg.src=art('00.webp');
    const card=deck.find(c=>c[0]===id);
    const previous=entering?null:active;
    const next=card?id:id==='sources'?'sources':'home';
    const home=next==='home';
    const moving=previous && next!==previous && !KX.astral.visible();
    const animate=moving && !reduced.matches && !document.hidden && !root.classList.contains('veiled');
    const route=home?previous:next;
    const reverse=animate && (home || previous==='home') && flight?.id===route;
    const draw=animate && !reverse && previous==='home' && next==='profile' && turn.querySelector('.front').naturalWidth>0;
    const deal=reverse || (animate && (home ||
      (previous==='home' && !draw && (table.matches || (card && next!=='profile')))));
    if(!reverse)land();
    active=next;
    if(moving)KX.sound('sweep');
    if(!home && active!==previous)closeGroups();
    const start=draw && major.getBoundingClientRect();
    if(draw || (table.matches && moving && next==='profile'))turnCard(false);
    const switching=animate && changesCard(previous,next);
    if(draw)root.classList.add('drawing');
    if(!switching)root.dataset.card=active;
    root.classList.toggle('opening',entering);
    setVeil(false);
    spread.hidden=!home && !draw && !deal;
    spread.inert=!!(draw||deal) && !home;
    reading.hidden=home && !deal;
    reading.inert=home && !!deal;
    // Only reveal new paper. Between readings the sheet stays under the controls.
    const laying=table.matches && active==='projects';
    if(!laying && !home && !draw && !deal && (entering||previous==='home') && !reduced.matches){
      find('.scroll').animate([
        {opacity:0,transform:'scale(.97)'},
        {opacity:1,transform:'none'}
      ],{duration:300,delay:entering?160:0,fill:'backwards',easing:'cubic-bezier(.24,.72,.18,1)'});
    }
    retitle(card?.[2]||(home?'The Fool':'Colophon'),home?'#profile':'#home');
    document.title=(card?.[3]||'Ink Edition')+' · Kenar Narayaka';
    if(home){
      // Leave the outgoing leaf, including its scroll position, intact under the fold.
      if(moving){
        const link=find('.hand a[href="#'+previous+'"]') || (previous==='profile'?major:find('.legend a'));
        link.focus({preventScroll:true});
      }
      window.scrollTo(0,0);
      if(reverse)flight.reverse();
      else if(deal)flight=KX.deal.read(route,true,land,table.matches);
      return;
    }
    if(!crystalPainted)paintGlass();
    const index=deck.indexOf(card);
    const back=find('#go-previous');
    back.textContent=index===0?'← All cards':'← Previous';
    // Colophon is outside the deck. Return to Letters, the last paper scroll.
    back.href=index===0?'#home':index<0?'#blog':'#'+deck[index-1][0];
    find('#go-next').href='#'+deck[index+1][0];
    find('.arc-key').textContent=card?card[1]+'  ·  '+card[3]:'Colophon';
    all('.minor a').forEach(a=>{
      if(a.hash==='#'+active)a.setAttribute('aria-current','page');
      else a.removeAttribute('aria-current');
    });
    const work=location.hash.split('/')[1];
    function reveal(){
      root.dataset.card=next;
      // The outgoing layout must survive until the last frame of the return.
      reading.dataset.page=next;
      all('[data-leaf]').forEach(el=>el.hidden=el.dataset.leaf!==next);
      if(next==='projects')projects(work);
      if(next==='academics'&&!terms.size)academics(modules);
      const leaf=find('.leaf');
      leaf.scrollTop=0;
      if(!(previous==='projects' && next==='projects' && document.activeElement.closest('.workshop')))leaf.focus({preventScroll:true});
      window.scrollTo(0,0);
    }
    if(switching){
      flight=KX.deal.change(previous,next,reveal,land);
      return;
    }
    reveal();
    if(draw)drawFool(start);
    else if(reverse)flight.reverse();
    else if(deal)flight=KX.deal.read(route,false,land,table.matches);
    else if(laying && (entering || animate) && !reduced.matches)KX.deal.lay(entering);
  }
  document.addEventListener('keydown',e=>{
    if(document.documentElement.dataset.design!=='ink'||e.altKey||e.ctrlKey||e.metaKey||e.defaultPrevented)return;
    if(list.matches(':popover-open')||KX.astral.visible()||e.target.matches('input,select,textarea,dialog *'))return;
    if(table.matches && active==='projects' && e.target.closest('.workshop,.leaf') && e.key.startsWith('Arrow')){
      const cards=all('.works a');
      const index=cards.indexOf(find('.works a[aria-current]'));
      const columns=getComputedStyle(find('.works')).gridTemplateColumns.split(' ').length;
      const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-columns,ArrowDown:columns}[e.key];
      if(step && index>=0){
        e.preventDefault();
        // Wrap vertically in the same column, even when the last row is short.
        let target=index+step;
        if(step===columns && target>=cards.length)target=index%columns;
        if(step===-columns && target<0)target=index+Math.floor((cards.length-1-index)/columns)*columns;
        const next=cards[(target+cards.length)%cards.length];
        next.focus({preventScroll:true});
        next.click();
      }
    }
    if(e.key==='Escape'){
      if(root.classList.contains('veiled'))veil(false);
      else if(active!=='home')location.hash='home';
      return;
    }
  });
  return {open,closeCaption,settle,usesFlight};
})();
