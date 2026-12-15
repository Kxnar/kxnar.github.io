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
    ['profile','0','The Fool','About me','fool.jpg'],
    ['projects','I','The Magician','Projects','01.webp'],
    ['academics','II','The High Priestess','Academics','02.webp'],
    ['blog','IX','The Hermit','Letters','09.webp'],
    ['games','X','Wheel of Fortune','Games','10.webp'],
    ['fractals','XVII','The Star','Fractals','17.webp'],
  ];
  const art=file=>'ink/cards/'+file;
  let active,ready=false;
  function cardLink([id,number,name,section,file],compact){
    const a=element('a');
    a.href='#'+id;
    a.setAttribute('aria-label',section+' — '+name);
    const img=element('img');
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
    // These rules and compass markings are drawn at display size, independently of the scans.
    const corner=`<svg viewBox="0 0 104 104" aria-hidden="true">
      <path d="M1 99V38Q1 1 38 1H99M9 85V43Q9 9 43 9H85M1 7h6V1M8 8l30 30M22 21Q2 46 24 62Q14 33 37 30M21 22Q46 2 62 24Q33 14 30 37"/>
      <path class="filled" d="M55 5l9-3 9 3-9 3zM5 55l3 9-3 9-3-9zM29 29Q26 42 42 42Q42 26 29 29"/>
      <circle cx="16" cy="16" r="3" class="red"/>
    </svg>`;
    find('.filigree').innerHTML=corner.repeat(4);
    const moon=`<path d="M0-9a9 9 0 1 0 0 18A12 12 0 0 1 0-9Z"/>`;
    find('.phases').innerHTML=`<svg aria-hidden="true" viewBox="-135 -12 270 24">
      <path d="M-133 0h63m140 0h63M-125-2l-4 2 4 2m250-4 4 2-4 2" fill="none" stroke="currentColor"/>
      <circle r="8"/><g transform="translate(-57 0)">${moon}</g>
      <g transform="translate(57 0) scale(-1,1)">${moon}</g>
      <path d="M-29-8a8 8 0 0 0 0 16zM29 8a8 8 0 0 0 0-16z"/>
    </svg>`;
    let ticks='';
    for(let i=0;i<144;i++){
      const long=i%12===0;
      ticks+='<path transform="rotate('+i*2.5+')" d="M0 -213V-'+(long?245:i%3===0?226:218)+'"/>';
    }
    const jewel=`<path d="M0-16 3-3 12 0 3 3 0 16-3 3-12 0-3-3Z" class="filled"/>`;
    find('.orbit').innerHTML=`<svg viewBox="-255 -255 510 510">
      <g class="dial" opacity=".86"><circle r="208"/><circle r="213"/><circle r="231"/>
        <circle r="189" stroke-dasharray="2 6"/>${ticks}
        <path d="M0-213L184 106H-184ZM0 213L184-106H-184Z"/>
      </g>
      ${[0,60,90,120,180,240,270,300].map((angle,i)=>`<g transform="rotate(${angle}) translate(0 -231)">
        <g class="jewel" style="--period:${6.4+Math.random()*3.2}s;--phase:${-i*2.3}s">
          <circle r="8"/>${jewel}<circle r="3" class="red"/>
        </g></g>`).join('')}
    </svg>`;
    const stars=[[6,20],[9,37],[17,12],[22,29],[24,9],[32,30],[27,20],[43,4],[69,6],[62,4],[65,23],[72,14],[79,25],[88,11],[91,28],[96,6]];
    stars.forEach(([x,y],i)=>{
      const s=element('i',null,'spark');
      s.style.cssText='left:'+x+'%;top:'+y+'%;--size:'+(i%4===0?12:i%3===0?8:4)+'px';
      find('.sky').append(s);
    });
  }
  // A concealed second spread behind the moons. Each seat is a different way into the site.
  const club=find('#gathering');
  function deal(){
    const seats=[...deck];
    const table=find('.deal');
    const invite=find('#invitation');
    table.replaceChildren();
    invite.textContent='Choose a seat at the Tarot Club.';
    for(let seat=1;seat<=3;seat++){
      const button=element('button');
      const [id,number,name,title,file]=seats.splice(Math.floor(Math.random()*seats.length),1)[0];
      button.setAttribute('aria-label','Draw card '+seat);
      button.innerHTML='<span aria-hidden="true">✧</span>';
      button.onclick=()=>{
        const face=element('img');
        face.src=art(file);
        face.alt=name;
        button.append(face);
        button.classList.add('drawn');
        button.setAttribute('aria-label','Open '+title);
        const destination=element('a',title+' →');
        destination.href='#'+id;
        const enter=()=>{
          club.close();
          if(location.hash===destination.hash) find('.leaf').focus({preventScroll:true});
        };
        destination.onclick=enter;
        button.onclick=()=>destination.click();
        invite.replaceChildren(number+' · '+name+'   ',destination);
        destination.focus({preventScroll:true});
      };
      table.append(button);
    }
  }
  find('.phases').onclick=()=>{
    deal();
    club.showModal();
    find('.deal button').focus({preventScroll:true});
  };
  find('#dismiss').onclick=()=>club.close();
  club.onclick=e=>{
    const bounds=club.getBoundingClientRect();
    if(e.target===club && (e.clientX<bounds.left||e.clientX>bounds.right||
        e.clientY<bounds.top||e.clientY>bounds.bottom))club.close();
  };
  // Decode the artwork on the way to the quill, ahead of the first deal.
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
  const quill=document.getElementById('enter-ink');
  quill.addEventListener('focus',prepare,{once:true});
  quill.addEventListener('pointerenter',prepare,{once:true});

  function init(){
    ready=true;
    decorations();
    const time=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',hour:'2-digit',minute:'2-digit'});
    const update=()=>{find('#oxford-time').textContent=time.format(new Date())};
    update();
    setInterval(()=>{if(document.documentElement.dataset.design==='ink')update()},15000);
    for(const card of deck){
      if(card[0]!=='profile')find('.hand').append(cardLink(card,false));
      find('.minor').append(cardLink(card,true));
    }
    const moon=cardLink(['gathering','XVIII','The Moon','Tarot Club','18.webp'],false);
    moon.setAttribute('aria-haspopup','dialog');
    moon.onclick=e=>{e.preventDefault();find('.phases').click()};
    find('.hand').append(moon);
    const labels={github:'GitHub',linkedin:'LinkedIn',email:'Email',cv:'CV'};
    for(const source of document.querySelectorAll('#home .links a')){
      const a=source.cloneNode(false);
      a.removeAttribute('data-icon');
      a.textContent=labels[source.textContent.trim()];
      find('.visiting').append(a);
    }
    const turn=find('#turn-card');
    turn.querySelector('.front').src=art('00.webp');
    turn.querySelector('.reverse').src=art('fool.jpg');
    turn.onclick=()=>{
      const flipped=turn.getAttribute('aria-pressed')!=='true';
      turn.setAttribute('aria-pressed',flipped);
      turn.querySelector('.front').setAttribute('aria-hidden',flipped);
      turn.querySelector('.reverse').setAttribute('aria-hidden',!flipped);
    };
    find('#go-next').onclick=()=>{
      const i=deck.findIndex(card=>card[0]===active);
      location.hash=deck[(i+1)%deck.length][0];
    };
    find('#reveal-sky').onclick=()=>veil(!root.classList.contains('veiled'));
  }
  function veil(on){
    root.classList.toggle('veiled',on);
    find('.spread').inert=on;
    find('#reveal-sky').setAttribute('aria-pressed',on);
    find('#reveal-sky').textContent=on?'Reveal cards':'Veil cards';
    find('.caption span').textContent=on?'The Star':'The Fool';
    find('.caption').href=on?'#fractals':'#profile';
  }

  // The nine works have corresponding Minor Arcana. Existing destinations live in index.html.
  const works=[
    ['bta','bta-rust','BTA-Rust','Pents08','Eight of Pentacles','I like playing Better Than Adventure, but it runs terribly on my laptop. So I started rewriting it in Rust.'],
    ['monte','monte carlo option pricing','Monte Carlo','Pents02','Two of Pentacles','Pricing European puts by simulating many possible futures.'],
    ['anywhere','bta anywhere','BTA Anywhere','Cups02','Two of Cups','A way for my friends to drop into my single-player Minecraft world without setting up a server.'],
    ['budget','sdf budget lab','SDF Budget Lab','Pents04','Four of Pentacles','How much detail can I fit into a fixed amount of memory before the shape starts falling apart?'],
    ['squid','squid ink','Squid Ink','Cups11','Page of Cups','I wanted to turn my handwritten notes into editable text, equations and all.'],
    ['shotlab','shotlab','Shotlab','Wands06','Six of Wands','Point a camera at your jump shot and let a computer tell you what went wrong.'],
    ['neural','neural geometry','Neural Geometry','Pents03','Three of Pentacles','How much of a solid shape can a tiny neural network learn to reconstruct?'],
    ['fracta','fracta','Fracta','Cups07','Seven of Cups','My A-level project was a 3D fractal viewer. I lost the code, but the demo survived.'],
    ['fly','fly-jumpshot','Fly Jumpshot','Wands08','Eight of Wands','I gave a fly brain a basketball and tried to teach it to shoot.']
  ];
  function projects(key){
    const selected=works.find(w=>w[0]===key)||works[0];
    const list=find('.works');
    if(!list.children.length){
      for(const [slug,,title] of works){
        const a=element('a',title);
        a.href='#projects/'+slug;
        list.append(a);
      }
    }
    all('.works a').forEach((a,i)=>{
      if(works[i]===selected)a.setAttribute('aria-current','true');
      else a.removeAttribute('aria-current');
    });
    const [,original,title,file,caption,copy]=selected;
    const card=element('img');
    card.src=art(file+'.webp');
    card.alt=caption;
    const text=element('div');
    text.append(element('small',caption),element('h2',title),element('p',copy));
    const source=[...document.querySelectorAll('.project-name')].find(n=>n.textContent===original);
    const link=source?.closest('.project-card').querySelector('a');
    if(link){
      const a=link.cloneNode(false);
      a.textContent=original==='fracta'?'Watch the film ↗':'View project ↗';
      text.append(a);
    }
    find('.selected-work').replaceChildren(card,text);
  }
  const notes = {
    'cs.prob':'Discrete probability spaces, independence and the difference between an average and a likely outcome.',
    'cs.dm':'Proof by induction, counting, graphs and modular arithmetic.',
    'cs.fp':'Working in Haskell with recursion, algebraic types and lazy evaluation.',
    'phil.gen':'Can I know something without being certain? Scepticism, induction, free will and personal identity.',
    'phil.logic':'Translating arguments into formal sentences and testing them with truth tables and natural deduction.',
    'cs.daa':'Divide and conquer, greedy choices, and how to measure the cost of a search.',
    'cs.ip':'Loops, changing state and the problem of showing that a program does what it should.',
    'phil.ptlp':'What does a conditional mean? How much should a new observation change my mind?',
    'cs.ips':'Natural deduction and sequent calculus. Which truths are provable, and how do we know?',
    'phil.turing':'Reading Turing’s papers of 1936 and 1950 alongside the question of what it would mean for a machine to think.',
    'cs.mc':'A return to the question of what can be computed.',
    'cs.la':'Eigenvectors and the directions that a transformation leaves unchanged.',
    'A8':'Continuous distributions, convergence and Markov chains.'
  };
  const names = {'phil.turing':'Turing on computability and intelligence','phil.ptlp':'Logic and probability in philosophy',
    'phil.logic':'Introduction to logic','cs.ips':'Introduction to proof systems'};
  const terms = new Map();
  const picker = find('#term-picker');
  function term(index) {
    const group = [...terms.values()][index];
    picker.selectedIndex = index;
    find('#prev-term').disabled=index===0;
    find('#next-term').disabled=index===terms.size-1;
    find('#subjects').replaceChildren(...group.map(m=>{
      const item=element('details');
      item.name='subject';
      item.append(element('summary', names[m.code] || m.name.charAt(0).toUpperCase()+m.name.slice(1)),
        element('p', notes[m.code] || 'No notes in the margins yet.'));
      return item;
    }));
  }
  function academics(modules) {
    for (const m of modules) {
      const label=m.term.charAt(0).toUpperCase()+m.term.slice(1).replace("'",'20');
      if(!terms.has(label)) terms.set(label,[]);
      terms.get(label).push(m);
    }
    for(const label of terms.keys()) picker.add(new Option(label));
    picker.onchange=()=>term(picker.selectedIndex);
    find('#prev-term').onclick=()=>term(picker.selectedIndex-1);
    find('#next-term').onclick=()=>term(picker.selectedIndex+1);
    const activities=find('#societies');
    for(const item of document.querySelectorAll('#academics li')) activities.append(item.cloneNode(true));
    find('#society-toggle').onclick=()=>{
      activities.hidden=!activities.hidden;
      find('#term-pages').hidden=!activities.hidden;
      find('#society-toggle').textContent=activities.hidden?'Outside tutorials':'Back to my subjects';
    };
    term(0);
  }

  function open(id,modules){
    if(club.open)club.close();
    if(!ready)init();
    const card=deck.find(c=>c[0]===id);
    active=card?id:id==='sources'?'sources':'home';
    const home=active==='home';
    root.dataset.card=active;
    veil(false);
    find('.spread').hidden=!home;
    find('.reading').hidden=home;
    find('#reveal-sky').hidden=!home;
    find('.caption span').textContent=card?.[2]||(home?'The Fool':'Colophon');
    find('.caption').href=home?'#profile':'#home';
    find('.arc-key').textContent=card?card[1]+'  ·  '+card[3]:'Colophon';
    document.title=(card?.[3]||'Ink Edition')+' · Kenar Narayaka';
    all('[data-leaf]').forEach(el=>el.hidden=el.dataset.leaf!==active);
    all('.minor a').forEach(a=>{
      if(a.hash==='#'+active)a.setAttribute('aria-current','page');
      else a.removeAttribute('aria-current');
    });
    if(active==='projects')projects(location.hash.split('/')[1]);
    if(active==='academics'&&!terms.size)academics(modules);
    find('.leaf').scrollTop=0;
    if(active==='fractals') KX.astral.open();
    else if(!home)find('.leaf').focus({preventScroll:true});
    window.scrollTo(0,0);
  }
  document.addEventListener('keydown',e=>{
    if(document.documentElement.dataset.design!=='ink'||e.altKey||e.ctrlKey||e.metaKey||e.defaultPrevented)return;
    if(club.open||KX.astral.visible()||e.target.matches('input,select,textarea,dialog *'))return;
    if(e.key==='Escape'){
      if(root.classList.contains('veiled'))veil(false);
      else if(active!=='home')location.hash='home';
      return;
    }
  });
  return {open};
})();
