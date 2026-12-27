'use strict';
(() => {
  const $ = s => document.querySelector(s);
  const all = s => [...document.querySelectorAll(s)];
  // Grouped by term in first-seen order.
  const MODULES = [
    {
      code: 'cs.prob',
      name: 'probability',
      term: "michaelmas '25",
      desc: 'discrete probability spaces, random variables, expectation and variance, independence, standard distributions.'
    },
    {
      code: 'cs.dm',
      name: 'discrete maths',
      term: "michaelmas '25",
      desc: 'sets, relations and functions, proof by induction, counting, graphs, modular arithmetic.'
    },
    {
      code: 'cs.fp',
      name: 'functional programming',
      term: "michaelmas '25",
      desc: 'haskell — algebraic data types, recursion and structural induction, higher-order functions, laziness.'
    },
    {
      code: 'phil.gen',
      name: 'general philosophy',
      term: "michaelmas '25",
      desc: 'knowledge and scepticism, induction, mind and body, personal identity, free will, god and evil.'
    },
    {
      code: 'phil.logic',
      name: 'intro to logic',
      term: "michaelmas '25",
      desc: 'propositional and first-order logic — formalisation, truth tables, natural deduction, validity and soundness.'
    },
    {
      code: 'cs.daa',
      name: 'design & analysis of algorithms',
      term: "hilary '26",
      desc: 'asymptotics and recurrences, divide and conquer, sorting and searching, greedy methods, graph algorithms.'
    },
    {
      code: 'cs.ip',
      name: 'imperative programming',
      term: "hilary '26",
      desc: 'state, arrays and loops, invariants and program correctness, data structures, reasoning about imperative code.'
    },
    {
      code: 'phil.ptlp',
      name: 'philosophical topics in logic and probability',
      term: "hilary '26",
      desc: 'what the formal machinery actually means — interpretations of probability, conditionals, and the paradoxes of confirmation.'
    },
    {
      code: 'cs.ips',
      name: 'intro to proof systems',
      term: "trinity '26",
      desc: 'formal proof calculi — natural deduction and sequent calculus, soundness and completeness, decidability.'
    },
    {
      code: 'phil.turing',
      name: 'alan turing on computability and intelligence',
      term: "trinity '26",
      desc: "alan turing's 1936 and 1950 papers and various discussions around those topics"
    },
    {
      code: 'cs.mc',
      name: 'models of computation',
      term: "michaelmas '26",
      desc: 'idk i havent done it yet it seems very familiar to alan turing on computability'
    },
    {
      code: 'cs.la',
      name: 'linear algebra',
      term: "michaelmas '26",
      desc: 'eigenvectors n shi'
    },
    {
      code: 'phil.kr',
      name: 'knowledge & reality',
      term: "michaelmas '26",
      desc: "idk i haven't done it yet"
    },
    {
      code: 'A8',
      name: 'probability',
      term: "michaelmas '26",
      desc: 'continuous random variables, convergence, limit theorems, and discrete-time markov chains.'
    },
    {
      code: 'cs.ads',
      name: 'algorithms & data structures',
      term: "hilary '27",
      desc: "idk i haven't done it yet"
    },
    {
      code: 'cs.cm',
      name: 'continuous maths',
      term: "hilary '27",
      desc: "idk i haven't done it yet"
    },
    {
      code: 'cs.gds',
      name: 'group design practical',
      term: "trinity '27",
      desc: 'real programming'
    }
  ];

  const paths = {
    terminal: 'M3 5l6 7-6 7m9-1h9',
    lock:'M5 10h14v11H5zM8 10V7a4 4 0 018 0v3m-4 5v2',
    folder:'M2 5h8l2 3h10v12H2z',
    controller:'M8 6h8q4 0 5 5l1 6q0 4-4 2l-3-3H9l-3 3q-4 2-4-2l1-6q1-5 5-5zM6 11h4m-2-2v4m7-1h.1M18 10h.1',
    school:'M1 9l11-5 11 5-11 5zM5 11v6q7 5 14 0v-6m3-1v7',
    building:'M2 8l10-5 10 5zM5 11v7m5-7v7m4-7v7m5-7v7M2 21h20',
    pin:'M12 22S4 14 4 9a8 8 0 1116 0c0 5-8 13-8 13M9 9a3 3 0 106 0 3 3 0 10-6 0',
    heart:'M12 21L3 12C-3 4 8 0 12 7c4-7 15-3 9 5z',
    moon:'M21 14A10 10 0 1110 3a8 8 0 0011 11z',
    sun:'M7 12a5 5 0 1010 0 5 5 0 10-10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2',
    github:'M9 22v-4c-4 1-4-2-6-2m12 6v-4c0-1 0-2-1-2 4-.5 7-2 7-7 0-1.5-.5-3-2-4l-.2-3-4 2a16 16 0 00-6 0L5 2v3C1 9 3 15 10 16c-1 0-1 1-1 2',
    linkedin:'M3 3h18v18H3zM7 10v7m0-10v.1M11 17v-7m0 3a3 3 0 016 0v4',
    mail:'M2 5h20v14H2zM2 6l10 8L22 6',
    file:'M5 2h9l5 5v15H5zM14 2v6h5M9 12h6m-6 4h4',
    keyboard:'M2 5h20v14H2zM6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8',
    home:'M2 11L12 3l10 8M5 9v12h14V9m-9 12v-7h4v7',
    fractal:'M12 2L1 21h22zM6.5 11.5h11L12 21z'
  };
  const icon = name => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[name]+'"/></svg>';
  // Only icons needed by Ink visiting seals are injected eagerly; the rest defer until Terminal opens.
  all('#home .links [data-icon]').forEach(el => el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon)));

  const cmd = $('#cmd'), scroll = $('#scroll'), log = $('#transcript');
  $('#shell').onclick = () => cmd.focus();
  const dirs = ['home','projects','academics','blog','games','fractals'];
  const shortcuts = {1:'home',2:'projects',3:'academics',4:'blog',5:'games',6:'fractals'};
  const links = {cv:'cv.pdf', github:'https://github.com/kxnar', linkedin:'https://linkedin.com/in/narayaka',
    email:'mailto:kenar.narayaka@cs.ox.ac.uk', fracta:'https://youtu.be/foJNU14CKbQ'};
  const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
  const save = (key,value) => { try { localStorage.setItem(key,value); } catch {} };
  let current, path, previous = 'home';
  let history = [];
  try {
    const saved = JSON.parse(read('kx-history'));
    if (Array.isArray(saved)) history = saved.filter(c=>typeof c === 'string').slice(-80);
  } catch {}
  let at = history.length, draft = '';

  let terminalReady = false;
  function theme(next) {
    document.documentElement.dataset.theme = next;
    const night = next === 'dark';
    $('#theme-toggle').innerHTML = icon(night?'sun':'moon')+(night?'light':'dark');
    $('#theme-key').innerHTML = icon(night?'moon':'sun')+'theme';
    $('#theme-name').textContent = night?'shiny umbreon':'espeon';
    $('#portrait').setAttribute('aria-label',night?'Shiny Umbreon in ASCII art':'Espeon in ASCII art');
    save('theme',next);
  }
  const toggle = () => theme(document.documentElement.dataset.theme === 'dark'?'light':'dark');
  $('#theme-toggle').onclick = toggle;
  function clock() {
    $('#clock').textContent = new Date().toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
  }
  function initTerminal() {
    if (terminalReady) return;
    terminalReady = true;
    all('[data-icon]').forEach(el => {
      if (!el.querySelector('svg')) el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon));
    });
    KX.portrait($('#portrait'));
    theme(document.documentElement.dataset.theme);
    const last = Number(read('kx-last'));
    if (last && Number.isFinite(last)) $('#welcome').textContent = 'Last login: '+new Date(last).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'})+' from this browser';
    save('kx-last', Date.now());
    clock();
    setInterval(() => { if (!ink() && !document.hidden) clock(); }, 10000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && !ink()) clock(); });
    all('.project-group,.modules-title').forEach(KX.mobileGroup);
    showProjects=initProjects();
    modules();
    KX.fractals.init();
  }

  // Keep the desktop headings static and let filters hide whole groups independently.
  const mobile=matchMedia('(max-width:620px)');
  const smallReading=matchMedia('(max-width:620px), (max-height:570px) and (orientation:landscape)');
  KX.mobileGroup=heading=>{
    const terminal=heading.closest('#term');
    const compact=terminal?mobile:smallReading;
    const label=heading.textContent;
    const button=document.createElement('button');
    button.className='group-toggle';
    button.textContent=label;
    button.setAttribute('aria-expanded','false');
    const toggle=()=>button.setAttribute('aria-expanded',button.getAttribute('aria-expanded')!=='true');
    // Ink has a reversible fold. Shell groups switch display immediately.
    button.onclick=terminal?()=>KX.crossfade(toggle):toggle;
    function update(){
      heading.replaceChildren(compact.matches?button:label);
    }
    compact.addEventListener('change',update);
    update();
  };
  all('.module-heading').forEach(KX.mobileGroup);

  let showProjects;
  function initProjects() {
    const cards = all('.project-card');
    $('#try-renderer').onclick=()=>KX.astral.open();
    const tags = ['all','rust','python','javascript','typescript','java','c++','c','go','wgsl','glsl'];
    tags.forEach(tag=>{
      const matches = cards.filter(c=>tag==='all'||[...c.querySelectorAll('.tag')].some(t=>t.textContent===tag));
      const btn = document.createElement('button');
      btn.textContent = tag+' '+matches.length;
      btn.setAttribute('aria-pressed',tag==='all');
      btn.onclick=()=>KX.crossfade(()=>selectFilter(btn,matches,tag));
      $('#filters').append(btn);
    });
    function selectFilter(btn,matches,tag){
      all('#filters button').forEach(b=>b.setAttribute('aria-pressed',b===btn));
      cards.forEach(c=>c.hidden=!matches.includes(c));
      all('.project-list').forEach(group=>{
        const heading=group.previousElementSibling;
        heading.hidden=group.hidden=!group.querySelector('.project-card:not([hidden])');
        if(!group.hidden && tag!=='all')heading.querySelector('.group-toggle')?.setAttribute('aria-expanded','true');
      });
    }
    return slug=>{
      const card=cards.find(c=>c.dataset.work===slug);
      // A direct link takes precedence over a filter left over from an earlier visit.
      if(card?.hidden)selectFilter($('#filters button'),cards,'all');
      const group=card?.parentElement || $('.project-list:not([hidden])');
      group.previousElementSibling.querySelector('.group-toggle').setAttribute('aria-expanded','true');
      card?.scrollIntoView({block:'nearest'});
    };
  }
  function modules(){
    let term;
    const frag=document.createDocumentFragment();
    for(const m of MODULES){
      if(term!==m.term){
        term=m.term;
        const heading=document.createElement('h3');
        heading.textContent=term;
        frag.append(heading);
      }
      const entry=document.createElement('details');
      entry.innerHTML='<summary><b></b> <span></span></summary><p></p>';
      entry.querySelector('b').textContent=m.code;
      entry.querySelector('span').textContent=m.name;
      entry.querySelector('p').textContent=m.desc;
      frag.append(entry);
    }
    $('#module-list').append(frag);
  }
  const GAME_NAMES = ['Tango','Queens','Zip','Patches','Mini Sudoku','Sumbreak','Wordle'];
  let gamesLoading;
  function openGames() {
    if (KX.games) { KX.games.show(); return; }
    const area = $('#games');
    area.textContent = 'Loading games…';
    if (gamesLoading) return;
    gamesLoading = true;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'games/games.css';
    document.head.append(link);
    const script = document.createElement('script');
    script.src = 'games/games.js';
    script.onload = () => {
      gamesLoading = false;
      if (current === 'games' && !ink()) KX.games.show();
    };
    script.onerror = () => {
      gamesLoading = false;
      area.textContent = 'Could not load games.';
    };
    document.head.append(script);
  }

  const ink = () => document.documentElement.dataset.design === 'ink';
  const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
  let transition,edition;
  function dissolve(effect,update) {
    if(!document.startViewTransition||reducedMotion.matches){
      update();
      return;
    }
    transition?.skipTransition();
    const root=document.documentElement;
    root.dataset.change=effect;
    const next=document.startViewTransition(update);
    transition=next;
    next.ready.catch(error=>{
      if(error.name!=='AbortError') throw error;
    });
    next.finished.finally(()=>{
      if(transition===next) {
        delete root.dataset.change;
        transition=null;
      }
    });
  }
  KX.crossfade=update=>dissolve('read',update);
  function switchEdition(next) {
    if(next==='terminal')KX.sound('leave');
    else if(current==='home'||current==='games')KX.sound('enter');
    KX.arcana.settle();
    const root=document.documentElement;
    const update=()=>{
      root.dataset.design=next;
      save('design',next);
      // A game has no corresponding card. Leave its URL only when switching away.
      if(ink() ? current==='games' : ['#ink','#profile','#sources'].includes(location.hash)){
        window.history.replaceState(null,'','#home');
      }
      show();
    };
    // The Star already has a full-screen reveal of its own.
    if(current==='fractals')update();
    else dissolve(next==='ink'?'unseal':'leave',update);
  }
  // A double click can land on two different buttons, resetting the browser's
  // click count. Only debounce pointer clicks, never keyboard activation.
  let lastModeClick=-Infinity;
  $('#enter-ink').onclick=$('#leave-ink').onclick=e=>{
    if(e.detail){
      if(e.timeStamp-lastModeClick<300)return;
      lastModeClick=e.timeStamp;
    }
    switchEdition(ink()?'terminal':'ink');
  };
  const alias = value => ({about:'home',fractal:'fractals'})[value]||value;
  function show(){
    if(location.hash==='#ink'){
      window.history.replaceState(null,'','#home');
      document.documentElement.dataset.design='ink';
      save('design','ink');
    }
    const id=alias(location.hash.slice(1).split('/')[0]);
    if(id==='games' && ink())document.documentElement.dataset.design='terminal';
    const entering=edition!==document.documentElement.dataset.design;
    edition=document.documentElement.dataset.design;
    $('#home').classList.toggle('login',!ink() && entering);
    current=dirs.includes(id)?id:'home';
    path=current==='home'?'~':'~/'+current;
    all('.page').forEach(page=>page.hidden=page.id!==current);
    $('#term').dataset.page=current;
    $('#path').textContent=':'+path;
    $('#ps1').textContent=':'+path+'$';
    document.title='kxnar · '+path;
    all('#files nav a').forEach(a=>a.toggleAttribute('hidden',a.hash==='#'+current));
    log.replaceChildren();
    scroll.scrollTop=0;
    cmd.blur();
    if(ink()) KX.arcana.open(id,MODULES,entering);
    else {
      initTerminal();
      if(current==='projects' && mobile.matches)showProjects(location.hash.split('/')[1]);
      window.scrollTo(0,0);
    }
    if(!ink() || id!=='fractals') KX.astral.stop();
    if(!ink() && current==='games') openGames();
    if(!ink() && current==='fractals') KX.fractals.refresh();
  }
  function go(id){
    if(id===current) show();
    else location.hash=id;
  }
  let navigation=0;
  window.addEventListener('hashchange',async ()=>{
    const request=++navigation;
    const from=$('#arcana').dataset.card;
    const to=alias(location.hash.slice(1).split('/')[0])||'home';
    const inInk=ink();
    const dialog=document.querySelector('dialog[open]');
    const reading=inInk && from && from!==to && to!=='fractals' && !dialog;
    const project=inInk && from==='projects' && to===from && !dialog;
    const shell=!inInk && current!==to && to!=='ink' && !dialog;
    if(reading && (to==='home' || (from==='home' && to!=='sources') || KX.arcana.changesCard(from,to))){
      // Card flights keep both scenes live, including during a reversal.
      transition?.skipTransition();
      show();
      return;
    }
    if(!reading && !project && !shell){show();return}
    const currentRequest=()=>request===navigation && ink()===inInk;
    if(reading && !reducedMotion.matches)await KX.arcana.closeCaption();
    if(currentRequest())KX.crossfade(()=>{if(currentRequest())show()});
  });
  show();

  function print(text,cls=''){
    const line=document.createElement('div');
    line.className=cls;
    line.textContent=text;
    log.append(line);
    while(log.children.length>120) log.firstChild.remove();
    scroll.scrollTop=scroll.scrollHeight;
  }
  const help=[
    'cd <folder>   projects · academics · blog · games · fractals · home',
    'fastfetch     profile',
    'cat           about · contact · cv      |   open   github · linkedin · cv · fracta',
    'fractal       list · next · prev · <name>',
    'theme         dark · light · ink        |   ls · pwd · whoami · date · echo · clear',
    'keys          1 home   2 projects   3 academics   4 blog   5 games   6 fractals',
    '              i insert   esc normal   ↑↓ history   tab complete'
  ].join('\n');
  const commands={
    help:()=>print(help),
    clear:()=>log.replaceChildren(),
    whoami:()=>print('kenar narayaka'),
    pwd:()=>print(path),
    date:()=>print(new Date().toString()),
    echo:args=>print(args.join(' ')),
    fastfetch:()=>go('home'),
    exit:()=>go('home'),
    ssh:()=>go('home'),
    sudo:()=>print('guest is not in the sudoers file.'),
    cd:([dir='home'])=>{
      let dest=alias(dir.replace(/^~\/?/,'').replace(/\/$/,''));
      if(!dest||dest==='..') dest='home';
      if(dest==='.') return;
      if(dest==='-') dest=previous;
      if(!dirs.includes(dest)) return print('cd: no such directory: '+dir);
      previous=current;
      go(dest);
    },
    ls:([dir=current])=>{
      dir=alias(dir.replace(/^~\/?/,'').replace(/\/$/,''));
      if(dir==='projects') print(all('.project-name').map(n=>n.textContent).join('   '));
      else if(dir==='academics') print(MODULES.map(m=>m.code).join('   '));
      else if(dir==='games') print((KX.games?KX.games.list():GAME_NAMES).join('   '));
      else if(dir==='fractals') commands.fractal(['list']);
      else print('projects/   academics/   blog/   games/   fractals/   cv.pdf   about.txt   contact.txt');
    },
    cat:([name=''])=>{
      name=name.replace(/\.(txt|md|pdf)$/,'');
      if(name==='about'||name==='me') print('kenar narayaka · computer science & philosophy at Christ Church, Oxford');
      else if(name==='contact') print(links.email.slice(7)+'\n'+links.github+'\n'+links.linkedin);
      else if(name==='cv') commands.open(['cv']);
      else print('try cat about, cat contact or cat cv');
    },
    open:([target])=>{
      if(target==='resume'||target==='cv.pdf') target='cv';
      if(Object.hasOwn(links,target)) window.open(links[target],'_blank','noopener');
      else if(dirs.includes(alias(target))) go(alias(target));
      else print('open: unknown target');
    },
    theme:([t])=>{
      if(t==='ink') switchEdition('ink');
      else if(!t) toggle();
      else if(['light','dark','l','d'].includes(t)) theme(t.startsWith('l')?'light':'dark');
      else print('theme: choose light, dark or ink');
    },
    fractal:([arg])=>{
      const f=KX.fractals;
      if(arg==='list'||arg==='ls') return print(f.list().map(v=>v.id).join('   '));
      if(arg==='next') f.next();
      else if(arg==='prev'||arg==='previous') f.prev();
      else if(arg&&!f.byId(arg)) return print('unknown fractal · try fractal list');
      if(current!=='fractals') go('fractals');
    }
  };
  const aliases={'?':'help',man:'help',dir:'ls',neofetch:'fastfetch'};
  function run(raw){
    const [word,...args]=raw.split(/\s+/);
    const name=Object.hasOwn(aliases,word)?aliases[word]:word;
    print('guest@kxnar:'+path+'$ '+raw,'echo');
    if(Object.hasOwn(commands,name)) commands[name](args);
    else if(dirs.includes(name)) go(name);
    else print('zsh: command not found: '+word+' · try help');
  }
  $('#shell').onsubmit=e=>{
    e.preventDefault();
    const raw=cmd.value.trim();
    if(!raw)return;
    if(history.at(-1)!==raw)history.push(raw);
    history=history.slice(-80);
    save('kx-history',JSON.stringify(history));
    at=history.length;
    draft=cmd.value='';
    run(raw);
  };
  $('#help').onclick=()=>{run('help');cmd.focus()};
  cmd.onfocus=()=>{ $('#mode').textContent='INSERT'; };
  cmd.onblur=()=>{ $('#mode').textContent='NORMAL'; };
  const completions={cd:dirs,ls:dirs,cat:['about','contact','cv'],open:Object.keys(links),theme:['dark','light','ink'],
    fractal:['next','prev','list',...KX.fractals.list().map(f=>f.id)]};
  let cycle;
  cmd.onkeydown=e=>{
    if(e.key!=='Tab') cycle=null;
    if(e.key==='Escape'){e.preventDefault();cmd.blur();return;}
    if(e.key==='ArrowUp'||e.key==='ArrowDown'){
      e.preventDefault();
      if(at===history.length) draft=cmd.value;
      at=Math.max(0,Math.min(history.length,at+(e.key==='ArrowUp'?-1:1)));
      cmd.value=history[at]??draft;
      cmd.setSelectionRange(cmd.value.length,cmd.value.length);
    }
    if(e.key==='Tab'&&cmd.value&&!e.shiftKey){
      if(cycle?.value!==cmd.value){
        const [word,arg]=cmd.value.split(/\s+/);
        const pool=arg===undefined?Object.keys(commands):Object.hasOwn(completions,word)?completions[word]:[];
        cycle={matches:pool.filter(x=>x.startsWith(arg??word)).map(x=>arg===undefined?x:word+' '+x),index:0};
      }
      if(cycle.matches.length){
        e.preventDefault();
        cmd.value=cycle.value=cycle.matches[cycle.index++%cycle.matches.length];
      }
    }
  };
  document.addEventListener('keydown',e=>{
    if(ink()||KX.astral.visible()||e.target.matches('input,textarea,select,dialog *')||e.ctrlKey||e.metaKey||e.altKey||e.defaultPrevented)return;
    if(e.key==='i'||e.key===':'){e.preventDefault();cmd.focus();}
    else if(e.key==='?') $('#help').click();
    else if(shortcuts[e.key])go(shortcuts[e.key]);
    else if(current==='fractals'&&['h','l'].includes(e.key)) KX.fractals[e.key==='h'?'prev':'next']();
    else if(e.key==='Escape'){ log.replaceChildren();scroll.scrollTop=0; }
  });
})();
