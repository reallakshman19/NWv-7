import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const remote=process.env.INSIGHT_PUBLIC_URL;
const base=remote||'http://127.0.0.1:4196/';
const jsonPath='newsdata/insight_latest.json';
const snapshotResponse=remote?await fetch(base+jsonPath,{signal:AbortSignal.timeout(15000)}):null;
if(snapshotResponse)assert.equal(snapshotResponse.status,200);
const snapshot=JSON.parse(snapshotResponse?await snapshotResponse.text():await fs.readFile('public/'+jsonPath,'utf8'));
assert.ok(Array.isArray(snapshot.stories)&&snapshot.stories.length>20);
const fixed=new Date(Number(snapshot.fetchedAt)+120000);
const preview=remote?null:spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4196','--strictPort','--base','/'],{stdio:'inherit'});
let browser;
try{
 for(let i=0;i<55;i++){
  try{if((await fetch(base,{signal:AbortSignal.timeout(2500)})).ok)break;}catch{}
  if(i===54)throw Error('Insight preview did not start');
  await new Promise(r=>setTimeout(r,500));
 }
 browser=await chromium.launch({headless:true,...(process.env.INSIGHT_BROWSER_EXECUTABLE?{
  executablePath:process.env.INSIGHT_BROWSER_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']
 }: {})});
 const assets=new Map();
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  const context=await browser.newContext({viewport,serviceWorkers:'block'});
  await context.route('**/*',async route=>{
   const url=route.request().url();
   if(url.includes('/'+jsonPath))return route.fulfill({headers:{'access-control-allow-origin':'*'},json:snapshot});
   if(!url.startsWith(base))return route.fulfill({status:503});
   if(!remote)return route.continue();
   if(!assets.has(url))assets.set(url,fetch(url,{signal:AbortSignal.timeout(18000)}).then(async r=>({
    status:r.status,contentType:r.headers.get('content-type')||'application/octet-stream',body:Buffer.from(await r.arrayBuffer())
   })).catch(()=>({status:503,body:'Unavailable in verification network'})));
   return route.fulfill(await assets.get(url));
  });
  const page=await context.newPage();
  await page.clock.setFixedTime(fixed);
  const errors=[];page.on('pageerror',err=>errors.push(String(err)));
  await page.goto(base+'#/insight',{waitUntil:'domcontentloaded',timeout:90000});
  const cards=page.locator('.icard[data-top="true"]');
  await cards.first().waitFor({timeout:120000});
  const count=await cards.count();
  assert.ok(count>0);
  let recognized=0;
  for(let i=0;i<Math.min(5,count);i++){
   const card=cards.nth(i);
   await card.locator('.icard-top h3').click();
   const followup=card.getByRole('region',{name:'What changed',exact:true});
   const evidence=card.getByRole('region',{name:'Reporting origins',exact:true});
   await followup.waitFor();await evidence.waitFor();
   await evidence.getByText(/do not by themselves confirm a claim/).waitFor();
   const followLink=followup.getByRole('link');
   if(await followLink.count()){
    recognized++;
    assert.match(await followLink.getAttribute('href'),/^https?:\/\//);
    assert.ok(Number.isFinite(Date.parse(await followup.locator('time').getAttribute('datetime'))));
   }else await followup.getByText('No distinct factual update was recorded in this cluster.',{exact:true}).waitFor();
   assert.ok(await card.evaluate(node=>node.scrollWidth<=node.clientWidth+2));
  }
  assert.deepEqual(errors,[]);
  console.log('Insight browser replay',viewport.width,'snapshot rows',snapshot.stories.length,'cards',count,'source-linked factual follow-ups in first five',recognized);
  await context.close();
 }
}finally{await browser?.close();preview?.kill();}
