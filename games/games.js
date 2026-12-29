'use strict';
(() => {
  const root = document.querySelector('#games');
  const games = {
    binary: ['Tango', '☀☾☀', 'Equal numbers of both symbols per row and column. No triples. = same, × opposite. Dotted cells are fixed.'],
    crowns: ['Queens', '·♛·', '1 crown per row, column and colour. No touching, diagonals included. Click cycles × / ♛ / empty. Right-click toggles ♛.'],
    circuit: ['Zip', '①─②', '1 → 2 → … in order. Use every cell once. No diagonals or crossing walls. Backtrack to erase.'],
    patches: ['Patches', '▥▤▥', 'One clue per rectangle. The number gives the area. The outline shows the shape. Tap opposite corners. Tap a box to erase.'],
    sudoku: ['Mini Sudoku', '1·6', '1–{n} once per row, column and box. Dotted cells are fixed.'],
    fusion: ['Sumbreak', '2+2', 'Equal neighbours merge into the second cell. ×2 doubles a neighbour. Finish with one tile.'],
    five: ['Wordle', 'A?E', '{n} letters, {attempts} guesses. Green = exact. Amber = wrong spot. Grey = absent or extra.'],
  };
  let kind, puzzle, n, state, history, note, loading;
  const $ = selector => root.querySelector(selector);
  const range = length => Array.from({length}, (_, i) => i);
  const row = i => Math.floor(i/n);
  const col = i => i%n;
  const near = (i,j) => Math.abs(row(i)-row(j))+Math.abs(col(i)-col(j))===1;
  const tracing = () => kind==='circuit';
  const words = () => kind==='five';
  const profileKeys=['size','difficulty','attempts'];
  const paintable=()=>['binary','crowns','sudoku'].includes(kind);
  const hard=()=>options.difficulty==='Hard';
  const preferences=()=> 'boredom-'+kind;
  const data=KX.gameData={};
  let options, config, started, elapsed, pointer, held;
  const profile = opts => profileKeys.map(key=>opts[key]).filter(Boolean).join('-');
  let currentSeed, cursor, menuAction;
  const sessions=new Map();
  const sessionKey=()=> 'boredom-last-'+kind;
  function saveSession() {
    if (!kind || !state || !$('#puzzle')) return;
    sessions.set(kind,{route:url(currentSeed),state,history,cursor,elapsed,entry:$('#guess')?.value});
  }
  const seedPattern=/^[a-z0-9][a-z0-9_-]{0,23}$/;
  function url(seed) {
    const suffix=profile(options)===profile(config.defaults)?'':'/'+profile(options);
    return '#games/'+kind+'/'+seed+suffix;
  }
  function randomBoard(pack,previous) {
    const choices=pack.filter(board=>board!==previous);
    return choices[Math.floor(Math.random()*choices.length)]||pack[0];
  }
  function seededBoard(pack,seed) {
    const exact=pack.find(board=>String(board.seed)===seed);
    if (exact) return exact;
    // Custom seeds choose a repeatable board from the static pack.
    let hash=2166136261;
    for (const c of seed) hash=Math.imul(hash^c.charCodeAt(0),16777619);
    return pack[(hash>>>0)%pack.length];
  }
  function setupSeed() {
    const input=$('#seed');
    input.value=currentSeed;
    input.onfocus=()=>input.select();
    $('#seed-form').onfocusout=e=>{
      if (!e.currentTarget.contains(e.relatedTarget)) {
        input.value=currentSeed;
        input.setCustomValidity('');
      }
    };
    $('#seed-form button').onmousedown=e=>e.preventDefault();
    input.oninput=()=>input.setCustomValidity('');
    input.onkeydown=e=>{
      if (e.key==='Escape') {
        input.value=currentSeed;
        input.setCustomValidity('');
        input.blur();
      }
    };
    $('#seed-form').onsubmit=e=>{
      e.preventDefault();
      const seed=input.value.trim().toLowerCase();
      if (!seedPattern.test(seed)) {
        input.setCustomValidity('Use 1–24 letters, digits, hyphens or underscores. Start with a letter or digit.');
        input.reportValidity();
        return;
      }
      input.value=seed;
      input.blur();
      if (seed!==currentSeed) location.hash=url(seed);
    };
  }

  function show() {
    saveSession();
    let [,id,seed,variant] = location.hash.split('/');
    kind = Object.hasOwn(games,id) ? id : null;
    pointer=held=null;
    root.querySelector('dialog')?.close();
    if (!kind) {
      root.innerHTML = `<h1>games/</h1><p class="dim"><a href="https://github.com/Kxnar/boredom">boredom ↗</a></p>
        <p id="menu-help" hidden>hjkl move · Enter play · 1–7 open · n new · d daily · s seed · t theme · q back</p>
        <div class="arcade">${Object.entries(games).map(([key,[title,icon]]) =>
          `<a href="#games/${key}"><span aria-hidden="true">${icon}</span><strong>${title}</strong></a>`).join('')}</div>`;
      return;
    }
    if (!data[kind]) {
      root.textContent = 'Loading game…';
      if (loading===kind) return;
      loading=kind;
      const script=document.createElement('script');
      script.src=(KX.gameDataBase||'games/data/')+kind+'.js';
      script.onload=()=>{
        if (kind!==id) return;
        loading=null;
        if (!root.hidden) show();
      };
      script.onerror=()=>{
        if (kind!==id) return;
        loading=null;
        root.innerHTML='Could not load game. <a href="#games">Back to games</a>';
      };
      document.head.append(script);
      return;
    }
    if (!seed) {
      let route=sessions.get(kind)?.route;
      try { route??=sessionStorage.getItem(sessionKey()); } catch {}
      if (route) [, ,seed,variant]=route.split('/');
    }
    config=data[kind];
    if (typeof config.dictionary==='string') config.dictionary=new Set(config.dictionary.split(' '));
    options={...config.defaults};
    let saved;
    try { saved=JSON.parse(localStorage.getItem(preferences())); } catch {}
    for (const [key,,choices] of config.fields) {
      const index=profileKeys.indexOf(key);
      if (seed && index>=0) {
        const value=variant?.split('-')[index];
        options[key]=choices.find(v=>String(v)===value)??options[key];
      } else if (choices.includes(saved?.[key])) options[key]=saved[key];
    }
    start(seed,true);
    if (menuAction) {
      const key=menuAction;
      menuAction=null;
      gameKey(key);
    }
  }

  function start(seed,resume=false) {
    n=options.size;
    const pack=config.packs[n+(kind==='five'?'Easy':options.difficulty)];
    const requested=seed?.toLowerCase();
    currentSeed=requested && seedPattern.test(requested)?requested:String(randomBoard(pack,puzzle).seed);
    puzzle=seededBoard(pack,currentSeed);
    const next=randomBoard(pack,puzzle);
    window.history.replaceState(null,'',url(currentSeed));
    try { sessionStorage.setItem(sessionKey(),url(currentSeed)); } catch {}
    root.innerHTML = `<div class="game-head"><a href="#games">← games/</a><strong>${games[kind][0]}</strong>
      <form id="seed-form"><label for="seed">#</label><input id="seed" aria-label="Seed" placeholder="seed"
        autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go">
        <button aria-label="Load seed">↵</button></form><time></time><button id="settings">settings</button></div>
      <div class="play"><div id="puzzle"></div><div class="guide">
      <div id="tools"></div><p role="status"></p>
      <div class="actions"><button id="undo">undo</button><button id="reset">restart</button>
      <button id="rules-toggle" aria-label="Rules" aria-expanded="false" aria-controls="rules">?</button>
      <a href="${url(next.seed)}">next →</a></div>
      <div id="rules" hidden>${games[kind][2].replaceAll('{n}',n).replace('{attempts}',options.attempts)}
        <p>${words()?'Lowercase to type · HJKL keyboard · U undo · I hint · P style · Q back · N new · R restart · S seed · T theme · D daily':'hjkl / arrows move · Enter / Space select · Backspace clear · u undo · i hint · p style · q back · n new · r restart · s seed · t theme · d daily'}</p>
        <p>${paintable()?'c check · 0 clear · hold Space or a digit to paint · ':''}${kind==='sudoku'?'m pencil · ':''}&#96; settings · # seed</p></div></div></div>
      <dialog aria-label="${games[kind][0]} settings"><form>
        <h2>${games[kind][0]} / settings</h2><div class="fields"></div>
        <div class="buttons"><button type="button" id="defaults">defaults</button>
        <button type="button" id="cancel">cancel</button><button id="apply">apply</button></div>
      </form></dialog>`;
    setupSeed();
    $('#settings').onclick=openSettings;
    $('#rules-toggle').onclick = () => {
      const rules = $('#rules');
      rules.hidden = !rules.hidden;
      $('#rules-toggle').setAttribute('aria-expanded', String(!rules.hidden));
    };
    $('#reset').onclick = reset;
    $('#undo').onclick = undo;
    const saved=sessions.get(kind);
    if (resume && saved?.route===url(currentSeed)) {
      ({state,history,cursor,elapsed}=saved);
      started=Date.now()-elapsed*1000;
      note='';
      render();
      if (saved.entry && $('#guess')) $('#guess').value=saved.entry;
    } else reset();
  }

  function saveOptions() {
    try { localStorage.setItem(preferences(),JSON.stringify(options)); } catch {}
  }
  function openSettings() {
    const dialog=$('dialog');
    const form=$('dialog form');
    const draft={...options};
    function populate() {
      $('.fields').replaceChildren();
      for (const [key,label,choices] of config.fields) {
        const line=document.createElement('label');
        line.textContent=label;
        const toggle=typeof choices[0]==='boolean';
        const field=document.createElement(toggle?'input':'select');
        field.name=key;
        if (toggle) {
          field.type='checkbox';
          field.checked=draft[key];
        } else {
          for (const value of choices) field.add(new Option(value,value,false,draft[key]===value));
        }
        field.onchange=()=>{
          draft[key]=toggle?field.checked:choices[field.selectedIndex];
          update();
        };
        line.append(field);
        $('.fields').append(line);
        if (key==='difficulty') {
          const hint=document.createElement('small');
          hint.textContent=config.help;
          $('.fields').append(hint);
        }
      }
      update();
    }
    function update() {
      $('#apply').textContent=profile(draft)===profile(options)?'apply':'restart';
    }
    $('#defaults').onclick=()=>{ Object.assign(draft,config.defaults); populate(); };
    $('#cancel').onclick=()=>dialog.close();
    form.onsubmit=e=>{
      e.preventDefault();
      const restart=profile(draft)!==profile(options);
      options=draft;
      saveOptions();
      dialog.close();
      if (restart) start(currentSeed);
      else {
        const entry=$('#guess')?.value;
        if (paintable() && options.auto) validate();
        render();
        if (entry && $('#guess')) $('#guess').value=entry;
      }
    };
    populate();
    dialog.showModal();
    $('.fields select').focus({preventScroll:true});
    $('.fields').scrollTop=0;
  }

  function tick() {
    if (document.hidden || root.hidden || !kind || !$('time')) return;
    if (!state.done) elapsed=Math.floor((Date.now()-started)/1000);
    $('time').textContent=options.timer?Math.floor(elapsed/60)+':'+String(elapsed%60).padStart(2,'0'):'';
  }
  setInterval(tick,1000);
  function initialCell() {
    if (tracing()) return state.path.at(-1);
    if (kind==='fusion') return state.board.findIndex(Boolean);
    if (paintable()) return state.board.indexOf(0);
    return 0;
  }
  function reset() {
    started=Date.now();
    elapsed=0;
    pointer=held=null;
    state = {pencil:{}, checked:[], board:puzzle.board?.slice() || Array(n*n).fill(0), pick:null, path:[], boxes:[],
      guesses:[], done:''};
    if (kind==='circuit') state.path.push(range(n*n).find(i=>puzzle.labels[i]===1));
    cursor=initialCell();
    history = [];
    note = '';
    render();
  }
  function remember() {
    history.push(structuredClone(state));
    if (history.length>200) history.shift();
  }
  function undo() {
    if (!history.length) return;
    state=history.pop();
    if (tracing()) cursor=state.path.at(-1);
    note='';
    render();
  }
  function render() {
    tick();
    root.dataset.style=options.style;
    root.dataset.scale=options.scale||'Auto';
    $('.actions').hidden=!options.controls;
    if (words()) renderWords();
    else renderGrid();
    if (options.style==='Pixel art') pixelLabels();
    $('[role=status]').textContent=state.done||note;
    $('#undo').disabled=!history.length;
  }

  // Rasterise once per unique glyph into a cache and keep the text available to screen readers.
  const pixelCache = new Map();
  let pixelCanvas, pixelCtx;
  function pixelGlyph(text) {
    let entry = pixelCache.get(text);
    if (entry) return entry;
    if (!pixelCanvas) {
      pixelCanvas = document.createElement('canvas');
      pixelCanvas.height = 15;
      pixelCtx = pixelCanvas.getContext('2d', {willReadFrequently: true});
    }
    const font = 'bold 12px monospace';
    pixelCtx.font = font;
    const width = Math.ceil(pixelCtx.measureText(text).width) + 2;
    pixelCanvas.width = width;
    pixelCtx.font = font;
    pixelCtx.fillText(text, 1, 12);
    const image = pixelCtx.getImageData(0, 0, width, 15);
    for (let i = 3; i < image.data.length; i += 4) image.data[i] = image.data[i] > 80 ? 255 : 0;
    pixelCtx.putImageData(image, 0, 0);
    entry = {mask: 'url(' + pixelCanvas.toDataURL() + ')', width: width / 12 + 'em'};
    pixelCache.set(text, entry);
    return entry;
  }
  function pixelLabels() {
    const labels=root.querySelectorAll('.tile:not(.pencil) span, .five span, .game-keys button');
    for (const label of labels) {
      const text=label.textContent;
      if (!text.trim()) continue;
      const {mask, width} = pixelGlyph(text);
      const glyph=document.createElement('span');
      glyph.className='pixels';
      glyph.style.setProperty('--mask', mask);
      glyph.style.width=width;
      glyph.textContent=text;
      label.replaceChildren(glyph);
    }
  }

  function trace(i) {
    const {path}=state;
    if (path.includes(i)) {
      if (!options.trim || path.at(-1)===i) return;
      remember();
      path.splice(path.indexOf(i)+1);
      return;
    }
    const prev=path.at(-1);
    if (!near(prev,i)) return 'Choose a neighbour';
    if (puzzle.walls.some(edge=>edge.includes(i)&&edge.includes(prev))) return 'Wall';
    const need=1+path.filter(j=>puzzle.labels[j]).length;
    if (puzzle.labels[i] && puzzle.labels[i]!==need) return 'Visit '+need+' first';
    if (puzzle.labels[i]===Object.keys(puzzle.labels).length && path.length<n*n-1) return 'Save the last number for the end';
    remember();
    path.push(i);
    if (path.length===n*n) state.done='Connected!';
  }

  function patch(i) {
    const {pick,boxes}=state;
    if (pick===null) {
      const index=boxes.findIndex(box=>box.includes(i));
      if (index<0) state.pick=i;
      else { remember(); boxes.splice(index,1); }
      return;
    }
    state.pick=null;
    const cells=range(n*n).filter(j=>(row(j)-row(i))*(row(j)-row(pick))<=0 &&
      (col(j)-col(i))*(col(j)-col(pick))<=0);
    if (boxes.some(box=>box.some(j=>cells.includes(j)))) return 'Boxes cannot overlap';
    const clues=cells.map(j=>puzzle.labels[j]).filter(Boolean);
    if (clues.length!==1) return 'Include exactly one clue';
    const [area,shape]=clues[0];
    const diff=Math.abs(col(i)-col(pick))-Math.abs(row(i)-row(pick));
    if (area!==cells.length || (shape && shape!==(diff>0?'>':diff<0?'^':'='))) return 'Check the area and shape';
    remember();
    boxes.push(cells);
    if (boxes.flat().length===n*n) state.done='Covered!';
  }

  function merge(i) {
    const {board,pick}=state;
    if (!board[i]) return 'Empty space';
    state.pick=pick===i?null:i;
    if (pick===null || i===pick) return;
    if (!near(i,pick)) return 'Choose a neighbour';
    if (board[i]!==board[pick] && ![board[i],board[pick]].includes(-1)) return 'Numbers must match';
    state.pick=null;
    remember();
    board[i]=2*Math.max(board[i],board[pick]);
    board[pick]=0;
    if (board.filter(Boolean).length===1) state.done='Fused to '+board[i]+'!';
    else if (options.dead && !board.some((a,j)=>a && board.some((b,k)=>b && near(j,k) && (a===b||a===-1||b===-1))))
      return 'No merges left. Undo to try again.';
  }

  const boxHeight=()=>Math.floor(Math.sqrt(n));
  function peers(a,b) {
    if (a===b) return false;
    if (row(a)===row(b)||col(a)===col(b)) return true;
    if (kind==='crowns') return puzzle.regions[a]===puzzle.regions[b] ||
      (Math.abs(row(a)-row(b))===1 && Math.abs(col(a)-col(b))===1);
    const h=boxHeight(), w=n/h;
    return Math.floor(row(a)/h)===Math.floor(row(b)/h) && Math.floor(col(a)/w)===Math.floor(col(b)/w);
  }
  function conflicts(all=false) {
    const {board}=state;
    const bad=new Set();
    if (kind==='binary') {
      if (all||options.relations) {
        for (const [a,b,same] of puzzle.links) {
          if (board[a] && board[b] && (board[a]===board[b])!==same) bad.add(a).add(b);
        }
      }
      for (const k of range(n)) {
        for (const line of [range(n).map(i=>k*n+i),range(n).map(i=>i*n+k)]) {
          if (all||options.triples) {
            for (let j=2;j<n;j++) {
              const [a,b,c]=line.slice(j-2,j+1);
              if (board[a] && board[a]===board[b] && board[b]===board[c]) bad.add(a).add(b).add(c);
            }
          }
          if (all||options.balance) {
            for (const v of [1,2]) {
              const same=line.filter(i=>board[i]===v);
              if (same.length>n/2) same.forEach(i=>bad.add(i));
            }
          }
        }
      }
    } else if (all||options.conflicts) {
      board.forEach((v,i)=>{
        if (!v || (kind==='crowns' && v!==2)) return;
        if (board.some((other,j)=>other===v && peers(i,j))) bad.add(i);
      });
    }
    return bad;
  }
  function validate(manual=false) {
    const complete=kind==='crowns'?state.board.filter(v=>v===2).length===n:state.board.every(Boolean);
    if (!manual && (!options.auto||!complete)) return;
    const bad=conflicts(true);
    if (complete && !bad.size) state.done='Solved!';
    else if (manual) {
      state.checked=[...bad];
      note=bad.size?'Conflicts highlighted':'No conflicts so far';
    }
  }
  function cycle(i,right=false) {
    const count=kind==='sudoku'?n+1:3;
    return (state.board[i]+(right!==options.reverse?-1:1)+count)%count;
  }
  function paint(i,value,stroke) {
    if (puzzle.board?.[i]) return;
    const {board,pencil}=state;
    if (stroke?.recorded && value && options.empty && board[i]) return;
    const writing=options.notes && value;
    if (writing && board[i]) return;
    if (!stroke?.recorded) remember();
    if (stroke) stroke.recorded=true;
    state.checked=[];
    if (writing) {
      const digits=pencil[i]??=[];
      const erase=stroke?.erase??digits.includes(value);
      if (erase) pencil[i]=digits.filter(v=>v!==value);
      else if (!digits.includes(value)) digits.push(value);
    } else {
      board[i]=value;
      delete pencil[i];
      if (options.prune && value) {
        for (const key of Object.keys(pencil)) {
          if (peers(i,+key)) pencil[key]=pencil[key].filter(v=>v!==value);
        }
      }
    }
    validate();
  }
  function cell(i,value,stroke) {
    if (state.done) return;
    note='';
    cursor=i;
    if (tracing()) {
      note=trace(i);
      cursor=state.path.at(-1);
    }
    else if (kind==='patches') note=patch(i);
    else if (kind==='fusion') note=merge(i);
    else paint(i,value??cycle(i),stroke);
    render();
  }

  function annotate(tile,position,label) {
    const tag=document.createElement('sup');
    tag.className=position;
    tag.textContent=label;
    tile.append(tag);
  }
  function remaining(line) {
    return [1,2].map(v=>Math.max(0,n/2-line.filter(x=>x===v).length)).join('/');
  }
  function decorate(tile,i,value,bad) {
    const {board,pick,pencil}=state;
    if (bad.has(i)||state.checked.includes(i)) tile.classList.add('error');
    if (kind==='sudoku') {
      if (col(i) && col(i)%(n/boxHeight())===0) tile.classList.add('left');
      if (row(i) && row(i)%boxHeight()===0) tile.classList.add('top');
      if (options.peers && peers(i,cursor)) tile.classList.add('peer');
      if (options.matches && value && value===board[cursor]) tile.classList.add('match');
      if (pencil[i]?.length) {
        tile.classList.add('pencil');
        tile.firstChild.textContent=range(n).map(j=>pencil[i].includes(j+1)?j+1:' ').join('');
      }
    }
    if (options.coords) {
      if (!row(i)) annotate(tile,'column',String.fromCharCode(65+col(i)));
      if (!col(i)) annotate(tile,'row',row(i)+1);
    }
    if (options.counts) {
      if (row(i)===n-1) annotate(tile,'below',remaining(board.filter((_,j)=>col(j)===col(i))));
      if (col(i)===n-1) annotate(tile,'after',remaining(board.slice(i-n+1,i+1)));
    }
    if (options.regions) annotate(tile,'region-id',String.fromCharCode(65+puzzle.regions[i]));
    if (kind==='fusion' && value) {
      if (options.colours) {
        tile.classList.add('region');
        tile.style.setProperty('--hue',value===-1?40:(Math.log2(value)*137+65)%360);
      }
      if (options.targets && pick!==null && near(i,pick) &&
          (value===board[pick]||value===-1||board[pick]===-1)) tile.classList.add('target');
    }
  }
  // Draw against the board coordinate system so walls never shift the path.
  function drawPath(grid,path) {
    const ns='http://www.w3.org/2000/svg';
    const svg=document.createElementNS(ns,'svg');
    svg.setAttribute('viewBox',`0 0 ${n} ${n}`);
    svg.setAttribute('aria-hidden','true');
    const line=document.createElementNS(ns,'polyline');
    line.setAttribute('points',path.map(i=>`${col(i)+.5},${row(i)+.5}`).join(' '));
    svg.append(line);
    grid.append(svg);
  }

  const shapes={'>':'wide','^':'tall','=':'square'};
  function renderGrid() {
    const {board,path,boxes,pick}=state;
    const grid=$('#puzzle');
    grid.className='grid '+kind;
    grid.classList.toggle('coords',!!options.coords);
    grid.classList.toggle('counts',!!options.counts);
    grid.classList.toggle('pastel',options.contrast==='Pastel');
    grid.classList.toggle('drag',!!options.paint||kind==='patches');
    const symbols=config.symbols?.[options.pieces]||config.symbols?.Sky;
    const bad=paintable()?conflicts():new Set();
    const next=kind==='circuit'?1+path.filter(i=>puzzle.labels[i]).length:0;
    grid.style.setProperty('--n',n);
    const focused=grid.contains(document.activeElement);
    grid.replaceChildren();
    board.forEach((value,i)=>{
      const tile=document.createElement('button');
      tile.dataset.index=i;
      tile.className='tile';
      let label=value||'';
      if (kind==='binary') label=value?symbols[value-1]:'';
      if (kind==='crowns') label=['','×',symbols[2]][value];
      if (options.exclude && !value && board.some((v,j)=>v===2 && peers(i,j))) label='·';
      if (kind==='fusion' && value===-1) label='×2';
      if (kind==='patches') label=puzzle.labels[i]?.[0]||'';
      if (kind==='circuit') {
        label=puzzle.labels[i]||(!path.includes(i)&&options.dots?'·':'');
        if (options.next && label===next) tile.classList.add('target');
      }
      const text=document.createElement('span');
      text.textContent=label;
      tile.append(text);
      if (kind==='patches' && label) {
        const shape=shapes[puzzle.labels[i][1]];
        if (shape) {
          text.className='shape '+shape;
          tile.title=label+' cells · '+shape;
          label=tile.title;
        }
      }
      tile.setAttribute('aria-label',`Row ${row(i)+1}, column ${col(i)+1}, ${label||'empty'}`);
      if (['binary','sudoku'].includes(kind) && puzzle.board[i]) tile.classList.add('fixed');
      decorate(tile,i,value,bad);
      if (kind==='fusion' && !value) tile.classList.add('empty');
      const group=puzzle.regions?.[i]??boxes.findIndex(box=>box.includes(i));
      if (group>=0) {
        tile.style.setProperty('--hue',(group*137+165)%360);
        if (options.fill!==false) tile.classList.add('region');
        if (kind==='patches') {
          const box=boxes[group];
          for (const [side,j] of [['top',i-n],['bottom',i+n],['left',i-1],['right',i+1]]) {
            if (!near(i,j)||!box.includes(j)) tile.classList.add(side);
          }
        }
      }
      if (path.includes(i)) {
        tile.classList.add('traced');
        if (label) text.className='checkpoint';
      }
      if (i===pick) tile.classList.add('picked');
      for (const [a,b,same] of puzzle.links||[]) {
        if (a!==i) continue;
        const sign=document.createElement('small');
        sign.className=b===a+1?'across':'down';
        sign.textContent=same?'=':'×';
        tile.append(sign);
      }
      for (const [a,b] of puzzle.walls||[]) {
        if (a===i) tile.classList.add(b===a+1?'right':'bottom');
      }
      // Pointer strokes already process the initial tap. Keep synthetic and keyboard clicks.
      tile.onclick=e=>{
        if (!e.detail || !usesPointer()) cell(i);
      };
      tile.oncontextmenu=e=>{
        e.preventDefault();
        if (paintable()) cell(i,cycle(i,true));
        else gameKey('Backspace');
      };
      grid.append(tile);
    });
    if (tracing() && path.length>1) drawPath(grid,path);
    if (focused && !pointer) grid.children[cursor].focus({preventScroll:true});
    gridTools();
  }

  function gridTools() {
    const tools=$('#tools');
    tools.replaceChildren();
    if (kind==='sudoku') {
      for (const v of [...range(n).map(i=>i+1),0]) {
        const key=document.createElement('button');
        key.dataset.digit=v;
        key.textContent=v||'⌫';
        key.onclick=()=>cell(cursor,v);
        tools.append(key);
      }
      const pencil=document.createElement('button');
      pencil.textContent=options.notes?'pencil ✓':'pencil';
      pencil.id='pencil';
      pencil.onclick=()=>{ options.notes=!options.notes; saveOptions(); render(); };
      tools.append(pencil);
    }
    if (paintable()) {
      const check=document.createElement('button');
      check.textContent='check';
      check.id='check';
      check.onclick=()=>{ validate(true); render(); };
      tools.append(check);
    }
    if (kind==='circuit') tools.textContent=state.path.length+' / '+n*n+' squares';
    if (kind==='patches') {
      tools.innerHTML='<div class="shape-key"><span class="wide"></span> wide <span class="tall"></span> tall <span class="square"></span> square</div><output></output>';
      if (state.pick!==null) preview(cursor);
    }
  }
  function preview(i) {
    const start=state.pick;
    if (start===null) return;
    const width=Math.abs(col(i)-col(start))+1, height=Math.abs(row(i)-row(start))+1;
    if (options.area) $('#tools output').textContent=width+' × '+height+' = '+width*height;
    if (options.preview) {
      for (const tile of $('#puzzle').children) {
        const j=+tile.dataset.index;
        tile.classList.toggle('preview',(row(j)-row(i))*(row(j)-row(start))<=0 &&
          (col(j)-col(i))*(col(j)-col(start))<=0);
      }
    }
  }

  // Keep capture on the grid because each move redraws its buttons.
  const usesPointer=()=>tracing()||options.paint||kind==='patches';
  function stroke(i,value) {
    return {value,erase:state.pencil[i]?.includes(value)??false};
  }
  root.addEventListener('pointerdown',e=>{
    const tile=e.target.closest('.tile');
    if (!tile||e.button!==0||!e.isPrimary||!usesPointer()) return;
    const i=+tile.dataset.index;
    $('#puzzle').setPointerCapture(e.pointerId);
    pointer={id:e.pointerId,first:i,last:i};
    if (paintable()) pointer.stroke=stroke(i,puzzle.board?.[i]||cycle(i));
    cell(i,pointer.stroke?.value,pointer.stroke);
  });
  root.addEventListener('pointermove',e=>{
    if (!pointer && kind!=='patches') return;
    const tile=document.elementFromPoint(e.clientX,e.clientY)?.closest('#puzzle .tile');
    if (!tile) return;
    const i=+tile.dataset.index;
    if (kind==='patches') preview(i);
    if (pointer?.id!==e.pointerId||i===pointer.last) return;
    pointer.last=i;
    if (kind!=='patches') cell(i,pointer.stroke?.value,pointer.stroke);
  });
  root.addEventListener('pointerup',e=>{
    if (pointer?.id!==e.pointerId) return;
    if (kind==='patches' && state.pick!==null && pointer.first!==pointer.last) cell(pointer.last);
    pointer=null;
  });
  root.addEventListener('lostpointercapture',()=>{pointer=null;});

  function feedback(guess) {
    const remaining=[...puzzle.answer];
    const marks=[...guess].map((c,i)=>{
      if (c!==remaining[i]) return 'absent';
      remaining[i]=null;
      return 'correct';
    });
    return [...guess].map((c,i)=>{
      const j=remaining.indexOf(c);
      if (marks[i]==='absent' && j>=0) {
        remaining[j]=null;
        return 'misplaced';
      }
      return marks[i];
    });
  }
  function hardGuess(word) {
    for (const guess of state.guesses) {
      const marks=feedback(guess);
      const letters=[...word];
      for (const [i,c] of [...guess].entries()) {
        if (marks[i]==='correct' && word[i]!==c) return 'Keep green letters in place';
        if (marks[i]==='absent') continue;
        const j=letters.indexOf(c);
        if (j<0) return 'Reuse revealed letters';
        letters.splice(j,1);
      }
    }
    return '';
  }
  function keyboard() {
    const keys=document.createElement('div');
    keys.className='game-keys';
    const colours={};
    if (options.keymarks) {
      const ranks=['absent','misplaced','correct'];
      for (const guess of state.guesses) {
        feedback(guess).forEach((mark,i)=>{
          if (ranks.indexOf(mark)>ranks.indexOf(colours[guess[i]])) colours[guess[i]]=mark;
        });
      }
    }
    for (const letters of ['QWERTYUIOP','ASDFGHJKL','ZXCVBNM⌫']) {
      const line=document.createElement('div');
      for (const letter of letters) {
        const key=document.createElement('button');
        key.textContent=letter;
        key.className=colours[letter]||'';
        key.onclick=()=>{
          const input=$('#guess');
          if (letter==='⌫') input.value=input.value.slice(0,-1);
          else if (input.value.length<input.maxLength) input.value+=letter;
        };
        line.append(key);
      }
      keys.append(line);
    }
    $('#tools').append(keys);
  }

  function submit(word) {
    note='';
    if (word.length!==n) note='Enter '+n+' letters';
    else if (!config.dictionary.has(word)) note='Unknown word';
    else if (!options.repeat && state.guesses.includes(word)) note='Already guessed';
    else if (hard()) note=hardGuess(word);
    if (!note) {
      remember();
      state.guesses.push(word);
      if (word===puzzle.answer) state.done='Solved!';
      else if (state.guesses.length===options.attempts) state.done='Answer · '+puzzle.answer;
    }
    render();
    if (!options.keyboard || !matchMedia('(pointer:coarse)').matches) $('#guess')?.focus();
  }

  function renderWords() {
    const {guesses,done}=state;
    const area=$('#puzzle');
    area.className='words '+kind;
    area.style.setProperty('--n',n);
    area.style.setProperty('--attempts',options.attempts||6);
    area.innerHTML=range(options.attempts).map(i=>{
      const guess=guesses[i];
      const marks=guess?feedback(guess):[];
      return `<div>${range(n).map(j=>`<span class="${marks[j]||''}">${options.brackets&&marks[j]==='misplaced'?'['+guess[j]+']':guess?.[j]||''}</span>`).join('')}</div>`;
    }).join('');
    const tools=$('#tools');
    tools.replaceChildren();
    if (done) return;
    tools.innerHTML=`<form><input id="guess" aria-label="Guess" autocomplete="off" autocapitalize="off"
      spellcheck="false" placeholder="guess" maxlength="${n}"><button>enter ↵</button></form>`;
    if (options.keyboard) keyboard();
    tools.firstChild.onsubmit=e=>{
      e.preventDefault();
      submit($('#guess').value.trim().toUpperCase());
    };
  }

  function hint() {
    const {solution}=puzzle;
    const {board,path,boxes,guesses}=state;
    const coord=i=>String.fromCharCode(65+col(i))+(row(i)+1);
    if (words()) {
      const i=range(n).find(j=>!guesses.some(g=>g[j]===puzzle.answer[j]));
      return i===undefined?'Combine the green letters.':`Letter ${i+1} is ${puzzle.answer[i]}`;
    }
    if (tracing()) {
      const off=path.findIndex((v,i)=>v!==solution[i]);
      return off<0?'Next step: '+coord(solution[path.length]):'Try another route from '+coord(path[off-1]);
    }
    if (kind==='patches') {
      for (const [a,b] of solution) {
        const box=range(n*n).filter(i=>row(i)>=row(a)&&row(i)<=row(b)&&col(i)>=col(a)&&col(i)<=col(b));
        if (!boxes.some(piece=>piece.some(i=>box.includes(i)))) return coord(a)+' → '+coord(b);
      }
      return 'Try undoing a rectangle.';
    }
    if (kind==='fusion') {
      const replay=puzzle.board.slice();
      for (const [from,to] of solution) {
        if (replay.every((v,i)=>v===board[i])) return coord(from)+' → '+coord(to);
        replay[to]=2*Math.max(replay[from],replay[to]);
        replay[from]=0;
      }
      const source=board.findIndex((v,i)=>v&&board.some((w,j)=>near(i,j)&&w&&(w===v||w===-1||v===-1)));
      return source<0?'Undo the last merge.':'Check the neighbours of '+coord(source);
    }
    if (kind==='crowns') {
      const misplaced=board.findIndex((v,i)=>v===2&&!solution.includes(i));
      if (misplaced>=0) return 'Check '+coord(misplaced);
      const free=solution.find(i=>board[i]!==2);
      return free===undefined?'Check the board.':'Queen at '+coord(free);
    }
    const wrong=board.findIndex((v,i)=>v && v!==solution[i]);
    if (wrong>=0) return 'Check '+coord(wrong);
    const i=board.indexOf(0);
    if (i<0) return 'Check the board.';
    const symbols=config.symbols?.[options.pieces]||config.symbols?.Sky;
    return coord(i)+' → '+(symbols?symbols[solution[i]-1]:solution[i]);
  }

  const directions={ArrowLeft:'h',ArrowDown:'j',ArrowUp:'k',ArrowRight:'l'};
  const theme=()=>document.querySelector('#theme-toggle').click();
  function move(key) {
    const dx=key==='h'?-1:key==='l'?1:0;
    const dy=key==='k'?-1:key==='j'?1:0;
    if (words()) {
      const rows=[...root.querySelectorAll('.game-keys div')];
      if (!rows.length) return;
      const active=document.activeElement;
      const y=rows.indexOf(active.parentElement);
      const x=y<0?0:[...rows[y].children].indexOf(active);
      const line=rows[Math.min(rows.length-1,Math.max(0,y+dy))];
      line.children[Math.min(line.children.length-1,Math.max(0,x+dx))].focus();
      return;
    }
    const j=cursor+dy*n+dx;
    if (j<0||j>=n*n||!near(cursor,j)) return;
    if (tracing()) cell(j);
    else if (held) cell(j,held.value,held);
    else {
      cursor=j;
      if (kind==='sudoku' && (options.peers||options.matches)) render();
      if (kind==='patches') preview(cursor);
    }
    $('#puzzle').children[cursor].focus({preventScroll:true});
  }

  function menuKey(key) {
    const links=[...root.querySelectorAll('.arcade a')];
    const i=Math.max(0,links.indexOf(document.activeElement));
    if (['h','j','k','l'].includes(key)) {
      const step=key==='k'||key==='h'?-1:1;
      links[(i+step+links.length)%links.length].focus();
    } else if (/^[1-7]$/.test(key)) links[+key-1].click();
    else if (key==='Enter'||key===' ') links[i].click();
    else if (key==='q'||key==='Escape') location.hash='home';
    else if (key==='t') theme();
    else if (key==='?'||key==='!') $('#menu-help').hidden=!$('#menu-help').hidden;
    else if (['s','#','n','d'].includes(key)) {
      menuAction=key;
      links[i].click();
    } else return false;
    return true;
  }

  function settingsKey(key) {
    const controls=[...root.querySelectorAll('.fields input,.fields select')];
    const i=controls.indexOf(document.activeElement);
    if (key==='j'||key==='k') controls[(i+(key==='j'?1:-1)+controls.length)%controls.length].focus();
    else if (i>=0 && ['h','l','Enter',' '].includes(key)) {
      const field=controls[i];
      if (field.type==='checkbox') field.checked=!field.checked;
      else field.selectedIndex=(field.selectedIndex+(key==='h'?-1:1)+field.length)%field.length;
      field.onchange();
    } else if (key==='x') $('#defaults').click();
    else if (key==='d') $('#cancel').click();
    else if (key==='a'||key==='`') $('#apply').click();
    else if (key==='q') { $('#apply').click(); location.hash='games'; }
    else if (key==='t') theme();
    else if (key==='?'||key==='r') {
      $('dialog').close();
      $(key==='?'?'#rules-toggle':'#reset').click();
    } else return false;
    return true;
  }

  function gameKey(key,repeat) {
    const typing=words()&&!state.done;
    if (key==='Escape' && !$('#rules').hidden) $('#rules-toggle').click();
    else if (key==='Escape'||key==='q') location.hash='games';
    else if (key==='?'||key==='!') $('#rules-toggle').click();
    else if (key==='`') openSettings();
    else if (key==='t') theme();
    else if (key==='s'||key==='#') { $('#seed').focus(); $('#seed').select(); }
    else if (key==='n'||(state.done&&key==='Enter')) $('.actions a').click();
    else if (key==='d') {
      const today=new Date();
      location.hash=url([today.getFullYear(),today.getMonth()+1,today.getDate()].map(v=>String(v).padStart(2,'0')).join('-'));
    }
    else if (key==='r') reset();
    else if (key==='u') { held=null; undo(); }
    else if (key==='i'&&!state.done) $('[role=status]').textContent=hint();
    else if (key==='p') {
      options.style=options.style==='Pixel art'?'Text':'Pixel art';
      saveOptions();
      const entry=$('#guess')?.value;
      render();
      if (entry) $('#guess').value=entry;
    }
    else if (state.done) return false;
    else if (['h','j','k','l'].includes(key)) move(key);
    else if (typing) {
      if (key==='Enter') $('#tools form').requestSubmit();
      else if (key==='Backspace') $('#guess').value=$('#guess').value.slice(0,-1);
      else return false;
    }
    else if (paintable() && key==='c') $('#check').click();
    else if (kind==='sudoku' && key==='m') $('#pencil').click();
    else if (paintable() && (key===' '||key==='Backspace'||/^[0-9]$/.test(key))) {
      const value=key===' '?puzzle.board?.[cursor]||cycle(cursor):key==='Backspace'?0:+key;
      if (!repeat && value<=(kind==='sudoku'?n:2)) {
        held=options.hold?{...stroke(cursor,value),key}:null;
        cell(cursor,value,held);
        $('#puzzle').children[cursor].focus({preventScroll:true});
      }
    }
    else if (key==='Backspace') {
      if (state.pick!==null) {state.pick=null;render();}
      else if (tracing() && state.path.length>1) {
        remember();
        state.path.pop();
        cursor=state.path.at(-1);
        note='';
        render();
      } else undo();
    }
    else if (key==='Enter'||key===' ') cell(cursor);
    else return false;
    return true;
  }

  root.addEventListener('focusin',e=>{
    if (!tracing() && e.target.matches('.tile')) cursor=+e.target.dataset.index;
  });
  document.addEventListener('keydown',e=>{
    if (root.hidden||e.altKey||e.metaKey||e.isComposing||e.target.matches('#cmd,textarea')) return;
    const ctrl={z:'u',n:'n',r:'r',t:'t',s:'#',d:'q',c:'q'};
    let key=e.ctrlKey?ctrl[e.key]:directions[e.key]||e.key;
    if (!key) return;
    if (e.ctrlKey && (e.target.matches('input')||window.getSelection()?.toString()) && ['c','z'].includes(e.key)) return;
    if (!kind) {
      if (['Enter',' '].includes(key) && e.target.matches('button,a')) return;
      if (menuKey(key)) e.preventDefault();
      return;
    }
    if (!$('#puzzle')) return;
    if ($('dialog').open) {
      if (settingsKey(key)) e.preventDefault();
      return;
    }
    if (e.target.id==='seed') {
      if (e.ctrlKey && key==='n') { e.preventDefault(); gameKey('n'); }
      if (key==='#') {
        e.preventDefault();
        navigator.clipboard?.writeText(location.href).then(()=>{ $('[role=status]').textContent='Link copied'; }).catch(()=>$('#seed').select());
      }
      return;
    }
    if (['Enter',' '].includes(key) && e.target.matches('button:not(.tile),a')) return;
    if (words() && !e.ctrlKey) {
      if (e.target.id==='guess' && ['Enter','Backspace','ArrowLeft','ArrowRight'].includes(e.key)) return;
      if (/^[a-zA-Z]$/.test(e.key)) {
        if ('HJKLUIPQSTRND'.includes(e.shiftKey?e.key.toUpperCase():e.key)) key=e.key.toLowerCase();
        else if (!state.done) {
          if (e.target.id!=='guess') {
            const input=$('#guess');
            input.focus();
            if (input.value.length<n) input.value+=e.key;
            e.preventDefault();
          }
          return;
        }
      }
    }
    if (e.repeat && !['h','j','k','l','Backspace','u'].includes(key)) {e.preventDefault();return;}
    if (gameKey(key,e.repeat)) e.preventDefault();
  });
  document.addEventListener('keyup',e=>{ if (held?.key===e.key) held=null; });
  window.addEventListener('blur',()=>{ held=null; });
  KX.games={show,list:()=>Object.values(games).map(g=>g[0])};
})();
