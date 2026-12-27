// node experiments/check-projects.cjs
const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require('playwright');

const order=['renderer','bta','neural','budget','monte','mcdev','anywhere','fracta','boredom','koi',
  'squid','shotlab','fly','diaries','orion'];
const results={
  rust:['bta','mcdev','anywhere','shotlab'],
  python:['neural','budget','monte','boredom','koi','squid','fly'],
  javascript:['renderer','neural','budget','monte','fracta','boredom','fly'],
  typescript:['anywhere','boredom','squid'],
  java:['bta','mcdev','anywhere','diaries'],
  'c++':['neural','budget','monte','koi'],
  c:['renderer'],go:['boredom'],wgsl:['renderer','bta'],glsl:['renderer','neural','fracta','koi']
};

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME});
  try{
    for(const viewport of [{width:1440,height:900},{width:360,height:640}]){
      // Each first visit starts with its own saved mode and double-click guard.
      const page=await browser.newPage({viewport,reducedMotion:'reduce'});
      await page.route('**/*',route=>{
        const url=new URL(route.request().url());
        if(url.origin!=='https://local.test')return route.fulfill({body:'',contentType:'text/css'});
        return route.fulfill({path:path.join(__dirname,'..',url.pathname)});
      });
      const projects='https://local.test/index.html#projects';
      const onEntry=viewport.width<=620?10:15;
      await page.goto(projects);
      assert.equal(await page.locator('.works a:visible').count(),onEntry);
      assert.deepEqual(await page.locator('.works a').evaluateAll(links=>links.map(a=>a.hash)),order.map(slug=>'#projects/'+slug));
      await page.locator('.works a[href="#projects/mcdev"]').click();
      await page.locator('.work-description h2',{hasText:'mcdev'}).waitFor();
      await page.reload();
      await page.locator('.work-description h2').waitFor();
      assert.equal(await page.locator('.work-description h2').innerText(),'mcdev');
      await page.goto(projects+'/budget');
      await page.locator('.work-description h2',{hasText:'SDF Budget Lab'}).waitFor();
      assert.equal(await page.locator('.earlier-work').getAttribute('href'),'#projects/neural');
      assert.equal(await page.locator('.later-work').getAttribute('href'),'#projects/monte');
      await page.goto(projects);
      await page.locator('.works a[href="#projects/mcdev"]').waitFor();
      await page.locator('#leave-ink').click();
      assert.equal(await page.locator('.project-card:visible').count(),onEntry);
      assert.deepEqual(await page.locator('[data-work="squid"] .tag').allTextContents(),['typescript','python','pytorch']);
      for(const [language,expected] of Object.entries(results)){
        await page.getByRole('button',{name:language+' '+expected.length,exact:true}).click();
        const visible=await page.locator('.project-card:visible').evaluateAll(cards=>cards.map(c=>c.dataset.work));
        assert.deepEqual(visible,expected,language);
      }
      await page.getByRole('button',{name:'all 15',exact:true}).click();
      assert.deepEqual(await page.locator('.project-card:not([hidden])').evaluateAll(cards=>cards.map(c=>c.dataset.work)),order);
      await page.goto(projects+'/shotlab');
      await page.locator('[data-work="shotlab"]').waitFor();
      await page.locator('#enter-ink').click();
      await page.locator('.work-description h2').waitFor();
      await page.close();
    }
  }finally{await browser.close()}
})();
