import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium,devices} from 'playwright';

const base='http://127.0.0.1:4293/';
const tabPaths=['/','/insight','/up-ahead','/my-planner','/market-new','/weather','/newspaper',
  '/tech-social','/settings','/following','/refresh','/more','/markets'];
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4293','--strictPort','--outDir',process.env.NAV_LOOP_DIST||'dist'],{stdio:'inherit'});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
let browser;
try {
  let ready=false;
  for(let i=0;i<40&&!ready;i++){try{ready=(await fetch(base)).ok;}catch{await delay(250);}}
  assert.ok(ready);
  browser=await chromium.launch({channel:process.env.NAV_BROWSER_CHANNEL||undefined,headless:true});
  for(const width of [320,390]){
    const page=await browser.newPage({...devices['Pixel 7'],viewport:{width,height:850},serviceWorkers:'block'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
    await page.goto(base+'#/more',{waitUntil:'domcontentloaded'});
    const nav=page.getByRole('navigation',{name:'Mobile navigation'});
    const rail=nav.locator('.bottom-nav__items');
    const primary=rail.locator('[data-nav-cycle="primary"]');
    await primary.getByRole('link',{name:'Main',exact:true}).waitFor();
    assert.deepEqual(await nav.getByRole('link').evaluateAll(links=>links.map(link=>link.dataset.navPath)),tabPaths);
    assert.equal(await rail.locator('[data-nav-copy] a,[data-nav-copy] button,[data-nav-copy] [tabindex]').count(),0);
    const length=await primary.evaluate(n=>n.getBoundingClientRect().width);
    assert.ok(Math.abs(await rail.evaluate(n=>n.scrollLeft)-length)<2,'initial view shows Main first');
    const cdp=await page.context().newCDPSession(page);
    async function swipe(forward){
      const bounds=await rail.boundingBox();
      const y=Math.round(bounds.y+bounds.height/2);
      const left=Math.round(bounds.x+36),right=Math.round(bounds.x+bounds.width-36);
      const [from,to]=forward?[right,left]:[left,right];
      const move=(type,x)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]});
      await move('touchStart',from);
      for(let i=1;i<=12;i++){await move('touchMove',Math.round(from+(to-from)*i/12));await delay(18);}
      await move('touchEnd',to);
    }
    // Keep the start inside the real band, then cross the seam with native touch events.
    await rail.evaluate((n,w)=>{n.scrollLeft=2*w-75;},length);
    await swipe(true);
    await page.waitForFunction(w=>{
      const n=document.querySelector('.bottom-nav__items');
      return n.scrollLeft>=w&&n.scrollLeft<w+Math.min(420,w/2);
    },length,{timeout:6000}).catch(async err=>{ console.error({width,length,rail:await rail.evaluate(n=>({x:n.scrollLeft,view:n.clientWidth,total:n.scrollWidth,focus:document.activeElement?.outerHTML.slice(0,200)}))});throw err;});
    assert.equal(new URL(page.url()).hash,'#/more','a swipe is not a tab click');
    await rail.evaluate((n,w)=>{n.scrollLeft=w+55;},length);
    await swipe(false);
    await page.waitForFunction(w=>{
      const n=document.querySelector('.bottom-nav__items');
      return n.scrollLeft>w+w/2&&n.scrollLeft<2*w;
    },length,{timeout:6000}).catch(async err=>{ console.error({width,length,rail:await rail.evaluate(n=>({x:n.scrollLeft,view:n.clientWidth,total:n.scrollWidth,focus:document.activeElement?.outerHTML.slice(0,200)}))});throw err;});
    assert.equal(new URL(page.url()).hash,'#/more');
    const main=primary.getByRole('link',{name:'Main',exact:true});
    await main.focus();
    // Keyboard still walks the one canonical set, including the final tab.
    for(const path of tabPaths.slice(1)){
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('data-nav-path')),path);
    }
    const classic=primary.getByRole('link',{name:'Market',exact:true});
    const visible=await classic.evaluate(n=>{const a=n.getBoundingClientRect(),b=n.closest('.bottom-nav__items').getBoundingClientRect();return a.right>b.left&&a.left<b.right;});
    assert.ok(visible);
    // Tap Main on the duplicated side of the real seam.
    await rail.evaluate((n,w)=>{document.activeElement.blur();n.scrollLeft=2*w-60;},length);
    await rail.locator('[data-nav-copy="after"] [data-nav-path="/"]').tap();
    await page.waitForURL(u=>u.hash==='#/'||u.hash==='');
    assert.deepEqual(errors,[]);
    await page.close();
    console.log('PASS '+width+'px: two native swipes, seam tap, '+tabPaths.length+' keyboard links');
  }
  const desktop=await browser.newPage({viewport:{width:1440,height:900},serviceWorkers:'block'});
  await desktop.goto(base+'#/more',{waitUntil:'domcontentloaded'});
  const nav=desktop.getByRole('navigation',{name:'Desktop navigation'});
  await nav.waitFor();
  assert.equal(await nav.locator('[data-nav-copy]').count(),0);
  assert.deepEqual(await nav.locator('a').evaluateAll(links=>links.map(link=>link.dataset.navPath)),tabPaths);
  await desktop.close();
  console.log('PASS desktop: one set of links in the expected order');
} finally {await browser?.close();server.kill();}
