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
    await terminal.click();
    assert.ok((await tarot.boundingBox()).height>=44);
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
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
})();
