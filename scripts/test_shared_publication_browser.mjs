// Actual Vite build, real committed publication bytes, actual browser requests.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {novelPublicationRows,visibleNovelPublication} from './publication_novelty.mjs';
import {startPublicationBrowserServers} from './shared_publication_browser_server.mjs';
const root='artifacts/shared-publication-browser';
const section='newsdata/sections_latest.json';
const results=[];
const servers=await startPublicationBrowserServers();
const browser=await chromium.launch({headless:true, ...(process.env.NW_BROWSER?{executablePath:process.env.NW_BROWSER}:{})});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function eventually(fn,label,timeout=25000){
 const end=Date.now()+timeout;
 do{if(await fn())return;await wait(150);}while(Date.now()<end);
 throw Error(label);
}
try{
 await mkdir(root,{recursive:true});
 for(const mount of servers.mounts)for(const width of [1366,390]){
   const other=servers.mounts.find(m=>m!==mount);
   let ctx=await browser.newContext({viewport:{width,height:900},isMobile:width===390,hasTouch:width===390,ignoreHTTPSErrors:true,serviceWorkers:'allow'});
   let page=await ctx.newPage();const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   // Only the two real local socket origins participate. External-provider
   // unavailability is intentional; no provider response is fabricated.
   const allowed=new Set([servers.origin,new URL(servers.shared).origin]);
   await ctx.route('**/*',r=>allowed.has(new URL(r.request().url()).origin)?r.continue():r.abort());
   await page.addInitScript(()=>{
     localStorage.setItem('preferSnapshots','true');
     if(!localStorage.getItem('dailyEventAI_settings'))localStorage.setItem('dailyEventAI_settings',JSON.stringify({uiMode:'classic'}));
   });
   await page.clock.setFixedTime(new Date(Number(servers.sections.fetchedAt)+15*60000));
   const base=servers.origin+mount;
   let documents=0;page.on('framenavigated',frame=>{if(frame===page.mainFrame()&&!frame.url().includes('#'))documents++;});
   const go=async route=>{await page.evaluate(route=>{location.hash=route;},route);};
   const settings=async()=>{
     await go('/settings');await page.getByRole('button',{name:'Advanced',exact:true}).click({timeout:30000});
     return page.getByRole('textbox',{name:'Public HTTPS publication root'});
   };
   const save=async value=>{
     const input=await settings();await input.fill(value);
     const before=await page.evaluate(()=>performance.timeOrigin);
     await page.getByRole('button',{name:'Save publication settings',exact:true}).click();
     await page.getByText('Saved. New requests use these settings; existing content remains visible.',{exact:true}).waitFor();
     assert.equal(await page.evaluate(()=>performance.timeOrigin),before,'settings must not reload document');
     assert.equal(await input.inputValue(),value);
   };
   const sectionRequests=(start,remote,status,hard=false)=>servers.log.slice(start).some(x=>x.file===section&&x.remote===remote&&x.status===status&&(remote||x.mount===mount)&&(!hard||x.token));
   const home=async()=>{
     await go('/');
     for(const lane of ['#top-stories article','#world-news article'])await page.locator(lane).first().waitFor({state:'visible',timeout:40000});
     assert.equal(await page.locator('.error-boundary').count(),0);
   };
   const refresh=async()=>{
     await go('/refresh');
     await page.getByRole('button',{name:'Clear All',exact:true}).click();
     await page.locator('.refresh-page .settings-item').filter({hasText:'World News'}).locator('input[type=checkbox]').check();
     const start=servers.log.length;
     const action=page.getByRole('button',{name:'Refresh Now',exact:true});
     assert.equal(await action.count(),1,'exact accessible Refresh Now button: '+await page.locator('.refresh-btn').ariaSnapshot());
     assert.ok(await action.isEnabled(),'selected World News must enable refresh');
     await action.click();
     await page.getByRole('list',{name:'Refresh results'}).getByText(/^World News: /).waitFor({timeout:40000});
     return start;
   };
   const record=async(name,task)=>{
     try{await task();results.push({mount,width,name,pass:true});console.log(JSON.stringify(results.at(-1)));}
     catch(e){
       const control=await page.locator('.refresh-btn').ariaSnapshot({timeout:1000}).catch(()=>null);
       results.push({mount,width,name,pass:false,error:e.message,control});
       await page.screenshot({path:root+'/failure-'+mount.slice(1,-1)+'-'+width+'-'+name+'.png'}).catch(()=>{});
       console.error(JSON.stringify(results.at(-1)));
     }
   };
   servers.setPhase('healthy');
   await page.goto(base+'#/settings',{waitUntil:'domcontentloaded'});
   await record('G1-config-persist-scope',async()=>{
     assert.equal(await (await settings()).inputValue(),'');
     await save(servers.shared);
     const sibling=await ctx.newPage();
     try{
       await sibling.goto(servers.origin+other+'#/settings',{waitUntil:'domcontentloaded'});
       await sibling.getByRole('button',{name:'Advanced',exact:true}).click({timeout:30000});
       assert.equal(await sibling.getByRole('textbox',{name:'Public HTTPS publication root'}).inputValue(),'');
       await sibling.evaluate(()=>navigator.serviceWorker.ready);
       await page.evaluate(()=>navigator.serviceWorker.ready);
       const caches=await page.evaluate(()=>window.caches.keys());
       for(const m of [mount,other])assert.ok(caches.some(k=>k.startsWith('news-weather-app-scope-'+encodeURIComponent(m)+'-')),m+' cache missing');
       assert.equal(await page.evaluate(()=>navigator.serviceWorker.getRegistration().then(r=>new URL(r.scope).pathname)),mount);
     }finally{await sibling.close();}
   });
   await record('C1-shared-only-home-and-all-15-receipts',async()=>{
     servers.setPhase('shared-only');
     const start=servers.log.length;
     // New document discards in-memory authority state; local Sections is
     // actually HTTP 503, so the real shared publication must supply Home.
     await page.goto(base+'#/',{waitUntil:'domcontentloaded'});await page.reload({waitUntil:'domcontentloaded'});
     await home();
     await eventually(()=>sectionRequests(start,true,200)&&sectionRequests(start,false,503),'Shared-only path not observed');
     const checks=await page.evaluate(async({shared,expected})=>{
       const response=await fetch(shared+'pages-data-receipt.json',{cache:'no-store',credentials:'omit'});
       if(!response.ok)throw Error('Receipt unavailable');const receipt=await response.json();
       return Promise.all(Object.entries(expected).map(async([file,hash])=>{
         const r=await fetch(shared+file,{cache:'no-store',credentials:'omit'});
         const bytes=await r.arrayBuffer();
         const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
         return {file,ok:r.ok&&digest===hash&&receipt.snapshots[file]===hash};
       }));
     },{shared:servers.shared,expected:servers.receipt.snapshots});
     assert.equal(checks.length,15);assert.ok(checks.every(c=>c.ok),JSON.stringify(checks));
   });
   await record('C2-manual-refresh-no-document-reload',async()=>{
     servers.setPhase('healthy');
     const before=await page.evaluate(()=>performance.timeOrigin);
     const start=await refresh();
     await eventually(()=>sectionRequests(start,true,200,true),'Hard refresh did not request shared Sections');
     assert.equal(await page.evaluate(()=>performance.timeOrigin),before);
   });
   await record('C3-outage-falls-back-to-local-real-bytes',async()=>{
     servers.setPhase('outage');const start=servers.log.length;
     await page.reload({waitUntil:'domcontentloaded'});await home();
     await eventually(()=>sectionRequests(start,true,503)&&sectionRequests(start,false,200),'Outage/fallback path missing');
     await page.screenshot({path:root+'/fallback-'+mount.slice(1,-1)+'-'+width+'.png'});
   });
   await record('G2-recovery-fresh-request',async()=>{
     servers.setPhase('healthy');const start=await refresh();
     await eventually(()=>sectionRequests(start,true,200,true),'Recovery did not re-request upstream');
     await home();
   });
   await record('G3-clear-shared-setting-and-local-boot',async()=>{
     await save('');servers.setPhase('healthy');
     const start=servers.log.length;
     await page.reload({waitUntil:'domcontentloaded'});await home();
     await eventually(()=>sectionRequests(start,false,200),'Local authority not restored');
     assert.equal(servers.log.slice(start).filter(x=>x.remote&&x.file===section).length,0);
     assert.deepEqual(errors,[]);
   });
   await ctx.close();
   servers.setPhase('edition-old');
   ctx=await browser.newContext({viewport:{width,height:900},isMobile:width===390,hasTouch:width===390,ignoreHTTPSErrors:true,serviceWorkers:'allow'});
   await ctx.route('**/*',r=>allowed.has(new URL(r.request().url()).origin)?r.continue():r.abort());
   await ctx.addInitScript(()=>{localStorage.setItem('preferSnapshots','true');if(!localStorage.getItem('dailyEventAI_settings'))localStorage.setItem('dailyEventAI_settings',JSON.stringify({uiMode:'classic'}));});
   page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
   await record('C4-data-only-update-unchanged-app',async()=>{
     await page.clock.setFixedTime(new Date(Number(servers.historical[1].fetchedAt)+15*60000));
     await page.goto(base+'#/settings',{waitUntil:'domcontentloaded'});
     const input=await settings();await input.fill(servers.shared);
     await page.getByLabel('Independent publication check interval (minutes; blank disables)').fill('1');
     // Save starts reconciliation immediately. Count receipts from before the
     // actual triggering action, not from after the click promise resolves.
     const start=servers.log.length;
     await page.getByRole('button',{name:'Save publication settings',exact:true}).click();
     await eventually(()=>servers.log.slice(start).some(x=>x.remote&&x.file==='publication-manifest.json'&&x.status===200),'Old publication manifest not requested',40000);
     await go('/');
     const oldPath='edition/'+servers.editions[0].revision+'/'+section;
     try{
       await eventually(()=>servers.log.slice(start).some(x=>x.remote&&x.file===oldPath&&x.status===200),'Old immutable data not requested',40000);
     }catch(error){
       console.error('PUBLICATION_UI_FAILURE '+JSON.stringify({mount,width,phase:'old-immutable',requests:servers.log.slice(start).filter(row=>row.file.includes(section)||row.file==='publication-manifest.json'),visibility:await page.evaluate(()=>document.visibilityState),errors}));throw error;
     }
     const novel=novelPublicationRows(servers.historical[1],servers.historical[0]);
     assert.ok(novel.length,'Historical editions contain no new-only core identities');
     const articleSelector='#world-news article,#top-stories article';
     await home();
     const oldOnly=novelPublicationRows(servers.historical[0],servers.historical[1]);
     let oldWitness;
     await eventually(async()=>Boolean(oldWitness=visibleNovelPublication(oldOnly,await page.locator(articleSelector).allTextContents())),'No old-only historical headline rendered before switch',40000);
     assert.equal(visibleNovelPublication(novel,await page.locator(articleSelector).allTextContents()),null,'New-only headline already present before publication change');
     const before=await page.evaluate(()=>({origin:performance.timeOrigin,scripts:[...document.scripts].map(x=>x.src)}));
     servers.setPhase('edition-new');
     await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
     const newPath='edition/'+servers.editions[1].revision+'/'+section;
     await eventually(()=>servers.log.slice(start).some(x=>x.file===newPath&&x.status===200),'New immutable data not requested',40000);
     await home();
     let witness;
     try{await eventually(async()=>Boolean(witness=visibleNovelPublication(novel,await page.locator(articleSelector).allTextContents())),'No new-only historical headline rendered',40000);}catch(error){
       console.error('PUBLICATION_UI_FAILURE '+JSON.stringify({mount,width,requests:servers.log.slice(start).filter(row=>row.file.includes(section)||row.file==='publication-manifest.json'),visible:(await page.locator(articleSelector).allTextContents()).map(x=>x.slice(0,200)),errors}));throw error;
     }
     console.log('PUBLICATION_UI_NOVELTY '+JSON.stringify({mount,width,candidates:novel.length,oldWitness,witness}));
     assert.deepEqual(await page.evaluate(()=>({origin:performance.timeOrigin,scripts:[...document.scripts].map(x=>x.src)})),before);
     await page.screenshot({path:root+'/data-only-'+mount.slice(1,-1)+'-'+width+'.png'});
   });
   await ctx.close();
 }
}finally{
 await browser.close();await servers.close();
 await writeFile(root+'/results.json',JSON.stringify({scope:'candidate build, two project mounts, real committed snapshots; not deployed applications',results},null,2));
}
assert.equal(results.length,28);assert.equal(results.filter(r=>r.pass).length,28,JSON.stringify(results.filter(r=>!r.pass)));
console.log('PASS 28/28 shared publication browser scenarios');
