// Colour individual dots in the source drawing. Each braille cell is a 2×4 grid.
window.KX = window.KX || {};
KX.portrait = function (slot) {
  const original = document.querySelector('#blog .eevee');
  const art = original.cloneNode(true);
  slot.append(art);
  const figure = art.querySelector('.umbreon');
  const rows = figure.textContent.trim().split('\n');
  const grid = rows.map(row=>[...row].map(c=>c.charCodeAt(0)-0x2800));
  const dot = (x,y)=>1<<[[0,1,2,6],[3,4,5,7]][x%2][y%4];
  const ink=(x,y)=>grid[y>>2][x>>1]&dot(x,y);
  const accents=grid.map(row=>row.map(()=>0));
  // The original bands and eyes are drawn as holes in a solid silhouette.
  for(let y=0;y<grid.length*4;y++){
    const runs=y<22?[[0,22],[36,57]]:y<58?[[0,40],[41,57]]:[[0,57]];
    for(let [a,b] of runs){
      while(a<b&&!ink(a,y))a++;
      while(b>a&&!ink(b,y))b--;
      for(let x=a;x<=b;x++){
        const band=(y>8&&y<18)||(x>41&&y>=53&&y<=62);
        const ring=y>=25&&y<=34&&x>=25&&x<=33;
        const leg=y>=71&&y<81&&(x<=20||x>=38);
        if(!ink(x,y)&&(band||ring||leg)) accents[y>>2][x>>1]|=dot(x,y);
      }
    }
  }
  const layer=document.createElement('span');
  layer.className='markings';
  layer.textContent=accents.map(row=>row.map(bits=>String.fromCharCode(0x2800+bits)).join('')).join('\n');
  figure.textContent=rows.join('\n');
  figure.append(layer);
};
