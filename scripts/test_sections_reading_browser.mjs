// Windows Chromium incident replay against an already built Vite preview.
import {chromium} from 'playwright';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const raw=execFileSync('git',['show','964b178:public/newsdata/sections_latest.json'],{encoding:'utf8',maxBuffer:10e6});
const old=JSON.parse(raw);
const base=process.env.SECTIONS_REPLAY_BASE || 'http://127.0.0.1:4198/';
const origin=new URL(base).origin;
const cache=process.env.SECTIONS_REPLAY_BROWSER_CACHE;
(async()=>{const browser=await chromium.launch({executablePath:process.env.NW_BROWSER,headless:true,args:cache?['--disk-cache-dir='+cache]:[]});try{
for(const [mode,width] of [['classic',1366],['classic',390],['timeline',390],['newspaper',390]]){const page=await browser.newPage({viewport:{width,height:900},isMobile:width===390,hasTouch:width===390,serviceWorkers:'block'});const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.addInitScript(m=>localStorage.setItem('dailyEventAI_settings',JSON.stringify({uiMode:m,homeExecutionPolicy:'on-demand'})),mode);
await page.clock.setFixedTime(new Date(old.fetchedAt+14*3600000+1000));
let served=raw; await page.route('**/*',async r=>{const url=new URL(r.request().url());if(url.origin!==origin)return r.abort();
if(url.searchParams.has('health_check') && ![new URL('pages-data-receipt.json',base).pathname,new URL('newsdata/sections_latest.json',base).pathname].includes(url.pathname))return r.fulfill({status:404});
if(url.pathname.endsWith('/pages-data-receipt.json'))return r.fulfill({json:{version:1,snapshots:{'newsdata/sections_latest.json':createHash('sha256').update(served).digest('hex')}}});
if(url.pathname.endsWith('/newsdata/sections_latest.json'))return r.fulfill({contentType:'application/json',body:served});
if(url.pathname.includes('/newsdata/')&& !url.pathname.endsWith('/newsdata/sections_latest.json'))return r.abort(); return r.continue();});
await page.goto(base,{waitUntil:'domcontentloaded'});
if(mode==='classic'){for(const lane of ['Top Stories','World']){const scope=page.getByRole('region',{name:lane+' reading fallback'});await scope.getByText('Refresh delayed',{exact:false}).waitFor({timeout:25000});assert.ok(await scope.getByRole('link').count()>0);const links=new Set(old.sections[lane==='World'?'world':'topStories'].map(r=>r.url||r.link||r.guid));for(const href of await scope.getByRole('link').evaluateAll(nodes=>nodes.map(a=>a.getAttribute('href'))))assert.ok(links.has(href));}
}
if(mode==='classic' && width===1366){
  const region=page.getByRole('region',{name:'Top Stories reading fallback'});
  const before=await region.getByRole('link').evaluateAll(nodes=>nodes.map(a=>a.getAttribute('href')));
  assert.ok(before.length>=2);
  const [removed,retained]=before;
  const newer={...old,fetchedAt:old.fetchedAt+30*60000,contentHash:'b1b2b3b4b5b6',
    sections:{topStories:[{url:removed,status:'retracted'}],world:old.sections.world}};
  served=JSON.stringify(newer);
  await region.getByRole('button',{name:'Retry Top Stories'}).click();
  await page.waitForFunction(({removed,retained})=>{
    const links=[...document.querySelectorAll('[aria-label="Top Stories reading fallback"] a')].map(a=>a.getAttribute('href'));
    return links.includes(retained)&&!links.includes(removed);
  },{removed,retained},{timeout:15000});
  // A late replay cannot bring the retracted link back.
  served=raw;
  await region.getByRole('button',{name:'Retry Top Stories'}).click();
  await region.getByRole('button',{name:'Retry Top Stories'}).waitFor();
  assert.equal(await region.locator('a').evaluateAll((nodes,href)=>nodes.some(a=>a.getAttribute('href')===href),removed),false);
  served=JSON.stringify(newer);
}
if(mode!=='classic'){await page.locator(mode==='timeline'?'.home-timeline':'.home-newspaper').waitFor({timeout:20000});await page.waitForFunction(hrefs=>[...document.querySelectorAll('main a[href^="https://"]')].some(a=>hrefs.includes(a.getAttribute('href'))&&a.textContent.trim()),Object.values(old.sections).flat().map(r=>r.url||r.link||r.guid),{timeout:22000});await page.getByText('Refresh delayed',{exact:false}).first().waitFor({timeout:15000});}
await page.evaluate(()=>location.hash='/data-health');const details=page.getByText('Existing dataset provenance and quality diagnostics',{exact:true});await details.click();await page.getByText('Last reading fallback observed in this session').waitFor({timeout:15000}); if(mode!=='classic') await page.getByText(new RegExp('^'+(mode==='timeline'?'Timeline':'Newspaper')+': Refresh delayed')).waitFor();await page.getByRole('button',{name:'Verify live snapshot'}).click();await page.getByText('Public snapshot verified · Refresh delayed',{exact:false}).waitFor();await page.getByRole('button',{name:'Investigate Sections'}).click();await page.getByRole('heading',{name:'Execution investigation'}).waitFor();assert.ok(await page.getByRole('textbox',{name:'Identifier'}).inputValue());

assert.deepEqual(errors,[]);console.log(JSON.stringify({mode,width,passed:true}));await page.close();}
}finally{await browser.close()}})().catch(e=>{console.error(e.stack);process.exitCode=1;});