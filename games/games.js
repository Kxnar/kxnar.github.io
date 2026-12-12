'use strict';
(() => {
  const root = document.querySelector('#games');
  const games = {
    binary: ['Binairo+', 'Balance the sky', '☀☾☀', '3 suns and 3 moons per row and column. No triples. = same, × opposite. Dotted cells are fixed.'],
    crowns: ['Crowns', 'One ruler per region', '·♛·', '1 crown per row, column and colour. No touching, diagonals included. Click cycles × / ♛ / empty. Right-click toggles ♛.'],
    circuit: ['Circuit', 'Trace a single path', '①─②', '1 → 2 → … in order. Use every cell once. No diagonals or crossing walls. Backtrack to erase.'],
    patches: ['Patchwork', 'Cut the grid into boxes', '▥▤▥', 'One clue per rectangle. Number = area. > wide, ^ tall, = square. Tap opposite corners. Tap a box to erase.'],
    sudoku: ['Mini Sudoku', 'Complete every box', '1·6', '1–6 once per row, column and box. Dotted cells are fixed.'],
    fusion: ['Fusion', 'Merge down to one', '2+2', 'Equal neighbours merge into the second cell. ×2 doubles a neighbour. Finish with one tile.'],
    trails: ['Word Trails', 'Trace hidden words', 'A↳Z', '5 words × 5 letters. Use every tile once. No diagonals.'],
    ladder: ['Ladder', 'Change one letter', '╞═╡', 'Four letters per clue. Solve the middle, swap rows to change one letter per step, then solve the ends.'],
    link: ['Link', 'Find the common thread', '○─○', 'Name the category in 5 guesses. Blank guess skips a clue.'],
    five: ['Five', 'Crack the hidden word', 'A?E', '5 letters, 6 guesses. Green = exact. Amber = wrong spot. Grey = absent or extra.'],
  };
  let kind, puzzle, n, state, history, note, loading;
  const $ = selector => root.querySelector(selector);
  const range = length => Array.from({length}, (_, i) => i);
  const row = i => Math.floor(i/n);
  const col = i => i%n;
  const near = (i,j) => Math.abs(row(i)-row(j))+Math.abs(col(i)-col(j))===1;
  const tracing = () => kind==='circuit'||kind==='trails';
  const words = () => ['five','link','ladder'].includes(kind);
  const url = game => '#games/'+kind+'/'+game.seed;

  function show() {
    const [,id,seed] = location.hash.split('/');
    kind = Object.hasOwn(games,id) ? id : null;
    if (!kind) {
      root.innerHTML = `<h1>games/</h1><p class="dim">10 puzzles from <a href="https://github.com/Kxnar/boredom">boredom ↗</a></p>
        <div class="arcade">${Object.entries(games).map(([key,[title,desc,icon]]) =>
          `<a href="#games/${key}/1"><span aria-hidden="true">${icon}</span><div><strong>${title}</strong><p>${desc}</p></div></a>`).join('')}</div>`;
      return;
    }
    if (!KX.puzzles) {
      root.textContent = 'Loading puzzles…';
      if (loading) return;
      loading = document.createElement('script');
      loading.src = 'games/puzzles.js';
      loading.onload = () => { if (!root.hidden) show(); };
      loading.onerror = () => {
        loading = null;
        if (!root.hidden && kind) root.innerHTML = 'Could not load puzzles. <a href="#games">Back to games</a>';
      };
      document.head.append(loading);
      return;
    }
    const pack = KX.puzzles[kind];
    puzzle = pack.find(p => p.seed===Number(seed)) || pack[0];
    n = puzzle.n;
    const next = pack[(pack.indexOf(puzzle)+1)%pack.length];
    root.innerHTML = `<div class="game-head"><a href="#games">← games/</a><strong>${games[kind][0]}</strong>
      <a href="${url(puzzle)}">#${puzzle.seed}</a></div>
      <div class="play"><div id="puzzle"></div><div class="guide">
      <div id="tools"></div><p role="status"></p>
      <div class="actions"><button id="undo">undo</button><button id="reset">restart</button>
      <button id="rules-toggle" aria-label="Rules" aria-expanded="false" aria-controls="rules">?</button>
      <a href="${url(next)}">next →</a></div>
      <p id="rules" hidden>${games[kind][3]}</p></div></div>`;
    $('#rules-toggle').onclick = () => {
      const rules = $('#rules');
      rules.hidden = !rules.hidden;
      $('#rules-toggle').setAttribute('aria-expanded', String(!rules.hidden));
    };
    $('#reset').onclick = reset;
    $('#undo').onclick = undo;
    reset();
  }

  function reset() {
    state = {board:puzzle.board?.slice() || Array(n*n).fill(0), pick:null, path:[], boxes:[],
      guesses:[], order:puzzle.order?.slice(), solved:[], stage:'solve', done:''};
    if (kind==='circuit') state.path.push(range(n*n).find(i=>puzzle.labels[i]===1));
    if (kind==='ladder') state.pick=state.order[0];
    if (kind==='sudoku') state.pick=state.board.indexOf(0);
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
    note='';
    render();
  }
  function render() {
    if (words()) renderWords();
    else renderGrid();
    $('[role=status]').textContent=state.done||note;
    $('#undo').disabled=!history.length;
  }

  function trace(i) {
    const {path,boxes,board}=state;
    if (boxes.some(box=>box.includes(i))) return;
    if (path.includes(i)) {
      if (path.at(-1)===i) return;
      remember();
      path.splice(path.indexOf(i)+1);
      return;
    }
    const prev=path.at(-1);
    if (path.length && !near(prev,i)) return 'Choose a neighbour';
    if (kind==='circuit') {
      if (puzzle.walls.some(edge=>edge.includes(i)&&edge.includes(prev))) return 'Wall';
      const need=1+path.filter(j=>puzzle.labels[j]).length;
      if (puzzle.labels[i] && puzzle.labels[i]!==need) return 'Visit '+need+' first';
      if (puzzle.labels[i]===Object.keys(puzzle.labels).length && path.length<n*n-1) return 'Save the last number for the end';
    }
    remember();
    path.push(i);
    if (path.length===n*n) state.done='Connected!';
    if (kind==='trails' && path.length===n) {
      const word=path.map(j=>board[j]).join('');
      state.path=[];
      if (!puzzle.words.includes(word)) return word+' is not a target';
      boxes.push(path);
      if (boxes.length===n) state.done='All words found!';
    }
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
    else if (!board.some((a,j)=>a && board.some((b,k)=>b && near(j,k) && (a===b||a===-1||b===-1))))
      return 'No merges left. Undo to try again.';
  }

  function cell(i,value) {
    if (state.done) return;
    const {board}=state;
    note='';
    if (tracing()) note=trace(i);
    else if (kind==='patches') note=patch(i);
    else if (kind==='fusion') note=merge(i);
    else if (kind==='crowns') {
      remember();
      board[i]=value??(board[i]+1)%3;
      const queens=range(n*n).filter(j=>board[j]===2);
      if (queens.some(a=>queens.some(b=>a!==b && (row(a)===row(b)||col(a)===col(b)||
        puzzle.regions[a]===puzzle.regions[b]||(Math.abs(row(a)-row(b))===1 && Math.abs(col(a)-col(b))===1))))) note='Crowns conflict';
      else if (queens.length===n) state.done='Crowned!';
    } else if (!puzzle.board[i]) {
      if (kind==='sudoku') state.pick=i;
      if (kind==='binary'||value!==undefined) {
        remember();
        board[i]=value??(board[i]+1)%3;
        if (board.every(Boolean)) {
          if (board.every((v,j)=>v===puzzle.solution[j])) state.done='Solved!';
          else note='Check the board';
        }
      }
    }
    render();
  }

  function renderGrid() {
    const {board,path,boxes,pick}=state;
    const grid=$('#puzzle');
    grid.className='grid '+kind;
    grid.style.setProperty('--n',n);
    const focus = document.activeElement.closest('#puzzle .tile')?.dataset.index;
    grid.replaceChildren();
    board.forEach((value,i)=>{
      const tile=document.createElement('button');
      tile.dataset.index=i;
      tile.className='tile';
      let label=value||'';
      if (kind==='binary') label=['','☀','☾'][value];
      if (kind==='crowns') label=['','×','♛'][value];
      if (kind==='fusion' && value===-1) label='×2';
      if (kind==='patches') label=puzzle.labels[i]?.join('')||'';
      if (kind==='circuit') label=puzzle.labels[i]||'';
      const text=document.createElement('span');
      text.textContent=label;
      tile.append(text);
      tile.setAttribute('aria-label',`Row ${row(i)+1}, column ${col(i)+1}, ${label||'empty'}`);
      if (['binary','sudoku'].includes(kind) && puzzle.board[i]) tile.classList.add('fixed');
      if (kind==='sudoku') {
        if (col(i)===3) tile.classList.add('left');
        if (row(i) && row(i)%2===0) tile.classList.add('top');
      }
      if (kind==='fusion' && !value) tile.classList.add('empty');
      const group=puzzle.regions?.[i]??boxes.findIndex(box=>box.includes(i));
      if (group>=0) {
        tile.style.setProperty('--hue',(group*137+165)%360);
        tile.classList.add('region');
        if (kind==='patches') {
          const box=boxes[group];
          for (const [side,j] of [['top',i-n],['bottom',i+n],['left',i-1],['right',i+1]]) {
            if (!near(i,j)||!box.includes(j)) tile.classList.add(side);
          }
        }
      }
      if (path.includes(i)) {
        tile.classList.add('traced');
        if (kind==='circuit') {
          const at=path.indexOf(i);
          for (const j of [path[at-1],path[at+1]]) {
            if (j===undefined) continue;
            const line=document.createElement('i');
            line.className=j===i+1?'east':j===i-1?'west':j>i?'south':'north';
            tile.append(line);
          }
          if (label) text.className='checkpoint';
        }
      }
      if (i===pick||i===path.at(-1)) tile.classList.add('picked');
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
      tile.onclick=()=>cell(i);
      if (kind==='crowns') tile.oncontextmenu=e=>{ e.preventDefault(); cell(i,value===2?0:2); };
      grid.append(tile);
    });
    if (focus!==undefined) grid.children[focus].focus({preventScroll:true});
    if (kind==='sudoku') {
      $('#tools').innerHTML=[1,2,3,4,5,6,0].map(v=>`<button data-digit="${v}">${v||'⌫'}</button>`).join('');
      $('#tools').onclick=e=>{ if (e.target.hasAttribute('data-digit')) cell(state.pick,+e.target.dataset.digit); };
    }
    if (kind==='trails') $('#tools').textContent=[...boxes,path].map(box=>box.map(i=>board[i]).join('')).join(' ');
    if (kind==='circuit') $('#tools').textContent=path.length+' / '+n*n+' squares';
  }

  // Keep pointer capture on the board while its children are redrawn.
  let pointer=null, last;
  root.addEventListener('pointerdown',e=>{
    if (!tracing()||e.button!==0||!e.isPrimary) return;
    const tile=e.target.closest('.tile');
    if (!tile) return;
    const grid=$('#puzzle');
    pointer=e.pointerId;
    grid.setPointerCapture(pointer);
    last=+tile.dataset.index;
    cell(last);
  });
  root.addEventListener('pointermove',e=>{
    if (pointer!==e.pointerId||!tracing()) return;
    const tile=document.elementFromPoint(e.clientX,e.clientY)?.closest('#puzzle .tile');
    if (tile && +tile.dataset.index!==last) cell(last=+tile.dataset.index);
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
  function matches(word) {
    const normal=s=>s.replace(/[^A-Z0-9]+/g,' ').trim().replace(/^(A |AN |THE |TYPES OF |KINDS OF )/,'');
    const guess=normal(word);
    return puzzle.names.some(name=>{
      const key=normal(name);
      return guess===key||guess===key+'S'||guess+'S'===key||guess===key.replace(/IES$/,'Y');
    });
  }

  function selectRung(i) {
    if (state.stage==='sort' && state.pick!==null) {
      const {order,pick}=state;
      state.pick=null;
      remember();
      const a=order.indexOf(i), b=order.indexOf(pick);
      [order[a],order[b]]=[order[b],order[a]];
      if (order.every((v,j)=>v===j+1)||order.every((v,j)=>v===n-2-j)) {
        state.stage='ends';
        state.pick=order[0]===1?0:n-1;
      }
    } else state.pick=i;
    note='';
    render();
    $('#guess')?.focus();
  }
  function submit(word) {
    note='';
    if (kind==='five') {
      if (!KX.puzzles.dictionary.has(word)) note=word.length===n?'Unknown word':'Enter five letters';
      else if (state.guesses.includes(word)) note='Already guessed';
      else {
        remember();
        state.guesses.push(word);
        if (word===puzzle.answer) state.done='Solved!';
        else if (state.guesses.length===6) state.done='Answer · '+puzzle.answer;
      }
    } else if (kind==='link') {
      remember();
      state.guesses.push(word||'—');
      if (matches(word)) state.done='Linked · '+puzzle.names[0];
      else if (state.guesses.length===n) state.done='Answer · '+puzzle.names[0];
    } else if (word!==puzzle.rungs[state.pick][0]) note='Try again';
    else {
      remember();
      state.solved.push(state.pick);
      if (state.solved.length===n) state.done='Complete!';
      else if (state.solved.length===n-2) {
        state.stage='sort';
        state.pick=null;
      } else state.pick=(state.stage==='ends'?[0,n-1]:state.order).find(i=>!state.solved.includes(i));
    }
    render();
    $('#guess')?.focus();
  }

  function renderWords() {
    const {guesses,order,solved,stage,pick,done}=state;
    const area=$('#puzzle');
    area.className='words '+kind;
    if (kind==='five') {
      area.innerHTML=range(6).map(i=>{
        const guess=guesses[i];
        const marks=guess?feedback(guess):[];
        return `<div>${range(n).map(j=>`<span class="${marks[j]||''}">${guess?.[j]||''}</span>`).join('')}</div>`;
      }).join('');
    } else if (kind==='link') {
      area.innerHTML=`<p class="dim">${puzzle.names[0].replace(/ /g,'').length} letters</p>`;
      puzzle.examples.forEach((example,i)=>{
        const line=document.createElement('p');
        line.textContent=(i+1)+'. '+(i<=guesses.length?example:'···')+(guesses[i]?'   /   '+guesses[i]:'');
        area.append(line);
      });
    } else {
      const reverse=order[0]===n-2;
      area.replaceChildren();
      for (const i of [reverse?n-1:0,...order,reverse?0:n-1]) {
        const [answer,clue]=puzzle.rungs[i];
        const end=i===0||i===n-1;
        const rung=document.createElement('button');
        rung.disabled=end?stage!=='ends'||solved.includes(i):stage!=='sort'&&solved.includes(i);
        rung.classList.toggle('picked',i===pick&&!done);
        rung.textContent=(solved.includes(i)?answer:'····')+'  '+(end&&stage!=='ends'?'locked':clue);
        rung.onclick=()=>selectRung(i);
        area.append(rung);
      }
    }
    const tools=$('#tools');
    tools.replaceChildren();
    if (done) return;
    if (stage==='sort') {
      tools.textContent='Select two rows to swap.';
      return;
    }
    tools.innerHTML=`<form><input id="guess" aria-label="Guess" autocomplete="off" autocapitalize="characters"
      spellcheck="false" placeholder="guess" maxlength="${kind==='link'?24:kind==='five'?5:4}"><button>enter ↵</button></form>`;
    tools.firstChild.onsubmit=e=>{
      e.preventDefault();
      submit($('#guess').value.trim().toUpperCase());
    };
    $('#guess').onkeydown=e=>{ if (e.key==='Escape') e.target.blur(); };
  }
  document.addEventListener('keydown',e=>{
    if (root.hidden||!kind||!$('#puzzle')||e.ctrlKey||e.metaKey||e.altKey||e.target.matches('input,textarea')) return;
    if (e.key==='Escape') location.hash='games';
    else if (e.key==='?') $('#rules-toggle').click();
    else if (!words() && ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)) {
      const index=e.target.closest('.tile')?.dataset.index;
      const i=index===undefined ? state.pick??state.path.at(-1)??0 : Number(index);
      const j=i+({ArrowUp:-n,ArrowDown:n,ArrowLeft:-1,ArrowRight:1})[e.key];
      if (j>=0 && j<n*n && near(i,j)) {
        if (kind==='circuit') cell(j);
        $('#puzzle').children[kind==='circuit'?state.path.at(-1):j].focus();
      }
    }
    else if (kind==='sudoku' && /^[0-6]$/.test(e.key)) {
      const index=e.target.closest('.tile')?.dataset.index;
      cell(index===undefined?state.pick:Number(index),+e.key);
    }
    else if ($('#guess') && /^[a-z]$/i.test(e.key)) {
      $('#guess').focus();
      $('#guess').value+=e.key;
    } else if (e.key==='Backspace') undo();
    else return;
    e.preventDefault();
  });
  KX.games={show,list:()=>Object.values(games).map(g=>g[0])};
})();
