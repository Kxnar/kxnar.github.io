// node experiments/check-modes.cjs
const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require('playwright');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME});
  try{
    const page=await browser.newPage({reducedMotion:'reduce'}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin!=='https://local.test')return route.fulfill({body:'',contentType:'text/css'});
      return route.fulfill({path:path.join(__dirname,'..',url.pathname)});
    });
    const site='https://local.test/index.html';
    const terminal=page.getByRole('button',{name:/Terminal Mode/});
    const tarot=page.getByRole('button',{name:'Tarot Mode',exact:true});
    await page.goto(site+'#ink');
    const before=await terminal.boundingBox();
    await page.mouse.dblclick(before.x+before.width/2,before.y+before.height/2);
    const after=await tarot.boundingBox();
    assert.ok(after.height>=44);
    for(const key of ['x','y','width','height'])assert.ok(Math.abs(after[key]-before[key])<1,key);
    await page.reload();
    await tarot.press('Enter');
    await terminal.waitFor();
    await page.reload();
    await terminal.waitFor();
    await page.goto(site+'#games');
    await page.locator('.arcade').waitFor();
    await tarot.click();
    await terminal.waitFor();
    assert.equal(new URL(page.url()).hash,'#home');
    for(const [width,height] of [[1440,900],[1920,1080],[1180,820],[1024,768],[1023,768],[768,1024],[390,844],[360,640]]){
      await page.setViewportSize({width,height});
      await page.evaluate(()=>document.fonts.ready);
      const profiles=page.locator('#arcana .profiles');
      for(const name of ['GitHub','LinkedIn']){
        const link=page.getByRole('link',{name,exact:true});
        assert.equal(await link.count(),1);
        const box=await link.boundingBox();
        assert.ok(box && box.width>=44 && box.height>=44,name);
        assert.ok(box.x>=0 && box.y>=0 && box.x+box.width<=width && box.y+box.height<=height,name);
        if(width>=1024){
          const phases=await page.locator('.phases').boundingBox();
          const clock=await page.locator('.timezone').boundingBox();
          assert.ok(box.x>=phases.x+phases.width+12 && box.x+box.width<=clock.x-12,name);
        }else{
          const card=await page.locator('.hand a').last().boundingBox();
          const frame=await page.locator('.vista').boundingBox();
          assert.ok(box.y>=card.y+card.height && box.y+box.height/2<frame.y+frame.height,name);
        }
        await link.click({trial:true});
      }
      const unchanged=await profiles.evaluate(links=>{
        const bounds=()=>[...document.querySelectorAll('.mast h1,.mast p,.major,.hand a')].map(el=>el.getBoundingClientRect().toJSON());
        const shown=bounds();
        links.hidden=true;
        const hidden=bounds();
        links.hidden=false;
        return {shown,hidden};
      });
      assert.deepEqual(unchanged.shown,unchanged.hidden);
      const from=await terminal.boundingBox();
      await terminal.press('Enter');
      const to=await tarot.boundingBox();
      for(const key of ['x','y','width','height'])assert.ok(Math.abs(from[key]-to[key])<1,key);
      await tarot.press('Enter');
    }
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
})();
