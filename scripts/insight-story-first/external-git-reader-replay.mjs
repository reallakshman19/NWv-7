// Read-only immutable GitHub data generations. No deployment, branch write,
// request interception, browser route substitution, or fabricated stories.
import {chromium} from 'playwright';
import {preview} from 'vite';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const [archive,out,repo]=process.argv.slice(2);
if(!archive||!out||!repo||!/^[-\w.]+\/[-\w.]+$/u.test(repo))throw Error('Supply pinned archive, output, repository');
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const entries=(await read(join(archive,'index.json'))).sort((a,b)=>a.referenceMs-b.referenceMs);
const generations=[entries[1],entries[Math.floor(entries.length/2)],entries.at(-1)];
const prefix='https://raw.githubusercontent.com/'+repo+'/';
const manifest=async e=>read(join(archive,e.pin,'manifest.json'));
const hash=b=>createHash('sha256').update(b).digest('hex');
await mkdir(out,{recursive:true});
const results=[],responses=[],failures=[];
const server=await preview({build:{outDir:process.env.INSIGHT_REPLAY_BUILD_DIR??'dist'},preview:{host:'127.0.0.1',port:4176,strictPort:true,open:false}});
const testProxyPin=process.env.INSIGHT_TEST_PROXY_SPKI;
const browser=await chromium.launch({headless:true,
 ...(testProxyPin?{args:['--ignore-certificate-errors-spki-list='+testProxyPin]}:{}),
 ...(process.env.INSIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.INSIGHT_CHROMIUM_EXECUTABLE}:{}),
 ...(process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY,bypass:'127.0.0.1,localhost'}}:{})});
try{
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  const context=await browser.newContext({viewport}),page=await context.newPage();
  const row={viewport,journeys:[],pageErrors:[]};results.push(row);
  page.on('pageerror',e=>row.pageErrors.push(String(e)));
  page.on('requestfailed',r=>{if(r.url().startsWith(prefix))failures.push({url:r.url(),reason:r.failure()?.errorText,viewport:viewport.width});});
  page.on('response',r=>{if(r.url().startsWith(prefix))responses.push({url:r.url(),status:r.status(),viewport:viewport.width});});
  const root=page.locator('[data-insight-source="story-first-publication"]'),status=root.locator('summary').filter({hasText:'Refresh status'});
  await page.goto(server.resolvedUrls.local[0]+'#/insight');await root.waitFor({timeout:30000});await status.click();
  const endpoint=root.getByLabel('Independent Insight data endpoint'),save=root.getByRole('button',{name:'Save and refresh'});
  const openSettings=async()=>{if(!await endpoint.isVisible())await status.click();await endpoint.waitFor({timeout:8000});};
  async function check(name,fn){
   const start=performance.now();try{const value=await fn();row.journeys.push({name,passed:true,ms:Math.round(performance.now()-start),...value});}
   catch(e){row.journeys.push({name,passed:false,ms:Math.round(performance.now()-start),error:String(e)});}
   await page.screenshot({path:join(out,viewport.width+'-'+name+'.png'),fullPage:true}).catch(()=>{});
   await writeFile(join(out,'external-browser-replay.json'),JSON.stringify({generations,results,responses,failures,testProxyPin:testProxyPin??null},null,2));
  }
  const titles=m=>page.waitForFunction(t=>[...document.querySelectorAll('.ib-story-headline')].map(el=>el.textContent.replace(/^\d+\.\s*/, '')).join('\n')===t.join('\n'),m.stories.map(s=>s.title),{timeout:25000});
  const earlierDetails=new Set();
  for(const [i,e] of generations.entries()){
   const m=await manifest(e),base=prefix+e.pin+'/public/';
   await check('generation-'+i+'-manifest',async()=>{
    await openSettings();await endpoint.fill(base);
    const remote=page.waitForResponse(r=>r.url()===base+'newsdata/insight_story_first/manifest.json'&&r.status()===200,{timeout:25000});
    const [r]=await Promise.all([remote,save.click()]);
    const response=r,bytes=await response.body(),expected=await readFile(join(archive,e.pin,'manifest.json'));
    assert.equal(hash(bytes),hash(expected));await titles(m);
    await root.getByText('Data origin: https://raw.githubusercontent.com',{exact:false}).waitFor({timeout:25000});
    return {pin:e.pin,referenceMs:m.referenceMs,digest:hash(bytes),status:await status.textContent()};
   });
   await check('generation-'+i+'-detail',async()=>{
    const story=m.stories[0];
    // On desktop the first detail may have been prefetched by the manifest.
    // Pick a non-first story to verify an actual browser navigation request.
    const target=m.stories.slice(1).find(s=>!earlierDetails.has(s.detail))??m.stories[1]??story;
    const index=m.stories.findIndex(s=>s.id===target.id);
    const targetResponse=page.waitForResponse(r=>r.url()===base+'newsdata/insight_story_first/'+target.detail&&r.status()===200,{timeout:25000});
    const [r]=await Promise.all([targetResponse,root.locator('.ib-story-headline').nth(index).click()]);
    const bytes=await r.body();
    assert.equal(hash(bytes),target.detail.slice(7,-5));
    await page.waitForFunction(id=>document.querySelector('[data-insight-loaded-detail-id]')?.getAttribute('data-insight-loaded-detail-id')===id,target.id,{timeout:25000});
    if(viewport.width<600){await root.getByRole('button',{name:'All stories',exact:false}).click();await openSettings();}
    return {pin:e.pin,digest:hash(bytes),storyId:target.id};
   });
   for(const s of m.stories)earlierDetails.add(s.detail);
  }
  await check('unavailable-pin-no-regression',async()=>{
   const m=await manifest(generations.at(-1));
   const absent=prefix+'0'.repeat(40)+'/public/';
   await openSettings();await endpoint.fill(absent);
   const bad=page.waitForResponse(r=>r.url()===absent+'newsdata/insight_story_first/manifest.json'&&r.status()!==200,{timeout:25000});
   await Promise.all([bad,save.click()]);await titles(m);
   await status.filter({hasText:'reader: stale'}).waitFor({timeout:25000});return {status:await status.textContent()};
  });
  await check('restore-last-pin',async()=>{
   const e=generations.at(-1),m=await manifest(e),base=prefix+e.pin+'/public/';
   await openSettings();await endpoint.fill(base);
   const remote=page.waitForResponse(r=>r.url()===base+'newsdata/insight_story_first/manifest.json'&&r.status()===200,{timeout:25000});
   await Promise.all([remote,save.click()]);await titles(m);
   await root.getByText('Data origin: https://raw.githubusercontent.com',{exact:false}).waitFor({timeout:25000});
   return {status:await status.textContent()};
  });
  await context.close();
 }
}finally{await browser.close();await new Promise(r=>server.httpServer.close(r));}
await writeFile(join(out,'external-browser-replay.json'),JSON.stringify({scope:'Existing immutable remote Git commits; no public deployment; legacy statuses may be missing',generations,results,responses,failures,testProxyPin:testProxyPin??null},null,2));
console.log(JSON.stringify({passed:results.flatMap(r=>r.journeys).filter(x=>x.passed).length,total:results.flatMap(r=>r.journeys).length,responses:responses.length,failures:failures.length}));
