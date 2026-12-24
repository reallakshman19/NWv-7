// Actual application routing and inspector interaction, using the same local
// browser environment as the existing recovery and ownership tests.
// This tests offline/degraded delivery; it does not simulate live-provider success.
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fixtureTimezone} from './observabilityBenchmarkContract.mjs';
if(process.platform==='win32')assert.equal(path.parse(process.cwd()).root.toLowerCase(),'d:\\','Browser workspace must be D:');
const base='http://127.0.0.1:4221';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4221','--strictPort','--base','/'],{stdio:'ignore'});
const routes=[
 ['/','main.main-content',null],
 ['/weather','.weather-page',null],
 ['/up-ahead','.up-ahead-page',null],
 ['/market-s','.ms','Quick Market info'],
 ['/insight','.modern-container',null],
 ['/newspaper','.mode-newspaper',null],
 ['/following','.following-page__content','Following'],
 ['/following/route-smoke-not-found','main.following-page','Topic not found'],
 ['/my-planner','main.main-content','My Planner'],
 ['/settings','.settings-content','Settings'],
 ['/refresh','.refresh-page','Refresh Content'],
 ['/tech-social','main.main-content','Hub'],
 ['/more','.dashboard-grid','More'],
 ['/data-health','.obs-inspector','Data Health — Operations Console'],
];
let browser;const results=[];
const record=async(meta,task)=>{try{await task();results.push({...meta,ok:true});}catch(error){results.push({...meta,ok:false,error:String(error)});console.warn('Route check failed',meta,String(error));}};
const checkInspector=async(page)=>{
 const control=page.getByTestId('unified-health-control');
 assert.equal(await control.count(),1,'unified control');
 if(await page.locator('#operations-console-page').count()){
  await control.click();
  await page.locator('#operations-console-page').locator('.obs-inspector').waitFor({state:'visible'});
  assert.equal(await page.getByRole('dialog',{name:'Developer health'}).count(),0);
  return;
 }
 await control.click();
 const dialog=page.getByRole('dialog',{name:'Developer health'});
 await dialog.waitFor({state:'visible'});
 await dialog.locator('.obs-quick').waitFor({state:'visible'});
 assert.equal(await dialog.getAttribute('aria-modal'),'false');
 await dialog.getByRole('button',{name:'Operations console',exact:true}).click();
 await dialog.locator('.obs-inspector').waitFor({state:'visible'});
 await dialog.getByRole('button',{name:'Quick view',exact:true}).click();
 await dialog.locator('.obs-quick').waitFor({state:'visible'});
 await dialog.getByRole('button',{name:'Close developer health'}).click();
 await dialog.waitFor({state:'hidden'});
};
try{
 let ready=false;
 for(let i=0;i<100;i++){try{if((await fetch(base)).ok){ready=true;break;}}catch{/* starting */}await new Promise(r=>setTimeout(r,300));}
 assert.ok(ready,'Vite ready');browser=await chromium.launch({headless:true});
 for(const width of [1366,390]){
  const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
  await context.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
  const page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  for(const [route,selector,heading] of routes){
   await record({width,route},async()=>{
    await page.goto(base+'/#'+route,{waitUntil:'domcontentloaded'});
    await page.locator(selector).first().waitFor({state:'visible',timeout:90000});
    if(heading)await page.getByRole('heading',{name:heading,exact:true}).first().waitFor({state:'visible',timeout:90000});
    assert.equal(await page.locator('.error-boundary').count(),0,route+' error boundary');
    await checkInspector(page);
   });
   // A failed route must not leave an open inspector or poisoned page.
   if(!results.at(-1).ok)await page.goto('about:blank').catch(()=>{});
  }
  for(const mode of ['timeline','newspaper','classic']){
   await record({width,route:'home-layout-'+mode},async()=>{
    await page.goto(base+'/#/settings',{waitUntil:'domcontentloaded'});
    await page.locator('.settings-content').waitFor({state:'visible',timeout:90000});
    const layout=page.locator('select').filter({has:page.locator('option[value="timeline"]')}).first();
    await layout.selectOption(mode);
    await page.goto(base+'/#/',{waitUntil:'domcontentloaded'});
    await page.locator(mode==='newspaper'?'.mode-newspaper-home':'.mode-'+mode).first().waitFor({state:'visible',timeout:90000});
    assert.equal(await page.locator('.error-boundary').count(),0);
    assert.equal(await page.locator('.mode-classic,.mode-timeline,.mode-newspaper-home').count(),1);
    if(mode==='newspaper'){await page.locator('.home-newspaper .newspaper-masthead').waitFor({state:'visible'});await page.locator('[data-home-editorial-edition]').waitFor({state:'attached'});}
    if(mode==='timeline'){await page.getByRole('combobox',{name:'Timeline category'}).waitFor({state:'visible'});await page.getByRole('button',{name:'Images',exact:true}).click();assert.equal(await page.getByRole('button',{name:'Images',exact:true}).getAttribute('aria-pressed'),'false');await page.getByRole('button',{name:'Images',exact:true}).click();}
    await mkdir('artifacts/observability/home-layouts',{recursive:true});
    // Prefer populated reading content; if the real offline fixture has no rows,
    // capture its actual terminal screen rather than manufacturing article data.
    if(mode!=='classic')await page.waitForFunction(mode=>!!document.querySelector(mode==='timeline'?'.home-event-card':'.home-editorial-edition .home-paper-article')||/No articles|No reports/.test(document.querySelector('.home-reading-primary')?.textContent||''),mode,{timeout:30000}).catch(()=>{});
    await page.screenshot({path:'artifacts/observability/home-layouts/'+mode+'-'+width+'.png',fullPage:false});
    if(mode!=='classic'&&width===390){
      const headline=page.locator(mode==='timeline'?'.home-event-copy h3':'.headline-lead .image-card__headline').first();
      if(await headline.count()){
        const bounds=await headline.boundingBox();
        const viewport=page.viewportSize();
        assert.ok(bounds&&bounds.y<viewport.height-65,mode+' first headline should be within the mobile reading viewport');
      }
      await page.getByRole('button',{name:'Weather & digest',exact:true}).click();
      await page.locator('#home-utilities summary').first().waitFor({state:'visible'});
      assert.equal(await page.locator('#home-utilities summary').first().evaluate(el=>el===document.activeElement),true);
    }
    await checkInspector(page);
    await page.reload({waitUntil:'domcontentloaded'});
    await page.locator(mode==='newspaper'?'.mode-newspaper-home':'.mode-'+mode).first().waitFor({state:'visible',timeout:90000});
   });
  }
  await record({width,route:'followed-topic-detail'},async()=>{
   await page.goto(base+'/#/following',{waitUntil:'domcontentloaded'});
   const topic='R13 local weather';
   await page.getByRole('textbox',{name:'Topic name'}).fill(topic);
   await page.getByRole('button',{name:'Follow',exact:true}).click();
   await page.getByRole('link',{name:topic,exact:true}).click();
   // The list has the topic as a heading too. Only the topic's own page has it as its title.
   await page.getByRole('heading',{name:topic,exact:true,level:1}).waitFor({state:'visible',timeout:90000});
   await checkInspector(page);
  });
  if(width===390)await record({width,route:'mobile-console-workflow'},async()=>{
   await page.goto(base+'/#/data-health',{waitUntil:'domcontentloaded'});
   const consoleRoot=page.locator('#operations-console-page .obs-inspector');
   await consoleRoot.waitFor({state:'visible'});
   const screenshot=async name=>{await mkdir('artifacts/observability',{recursive:true});await page.screenshot({path:'artifacts/observability/mobile-console-'+name+'.png',fullPage:true});};
   const checkWidth=async()=>{const box=await consoleRoot.boundingBox();assert.ok(box&&box.x>=-1&&box.x+box.width<=width+1,'Console exceeds mobile viewport');};
   await checkWidth();await screenshot('overview');
   await consoleRoot.getByRole('button',{name:'Incidents',exact:true}).click();
   await consoleRoot.getByRole('group',{name:'Incident scope'}).getByRole('button',{name:'Application',exact:true}).click();
   await consoleRoot.getByRole('group',{name:'Incident state'}).getByRole('button',{name:'All',exact:true}).click();
   await consoleRoot.getByRole('heading',{name:'Incident chronology',exact:true}).waitFor({state:'visible'});
   await checkWidth();assert.ok(await consoleRoot.locator('.obs-issue').count()<=8,'Mobile incident page exceeds its eight-row budget');await screenshot('incidents');
   const next=consoleRoot.getByRole('button',{name:'Next incidents',exact:true});
   if(await next.count()&&await next.isEnabled()){await next.click();assert.ok(await consoleRoot.getByRole('button',{name:'Previous incidents',exact:true}).isEnabled(),'Incident pagination did not advance');await consoleRoot.getByRole('button',{name:'Previous incidents',exact:true}).click();}
   const issue=consoleRoot.locator('.obs-issue').first();
   if(await issue.count()){await issue.click();await consoleRoot.getByLabel('Identifier',{exact:true}).waitFor({state:'visible'});assert.ok(await consoleRoot.getByLabel('Identifier',{exact:true}).inputValue(),'Incident investigation identity');await consoleRoot.getByRole('heading',{name:'Incident chronology',exact:true}).waitFor({state:'visible'});await page.waitForFunction(()=>{const el=document.querySelector('.obs-investigation');if(!el)return false;const r=el.getBoundingClientRect();return r.top>=-2&&r.top<innerHeight-80;});await screenshot('incident-selection');}
   await consoleRoot.getByRole('button',{name:'Traces',exact:true}).click();
   await consoleRoot.getByRole('heading',{name:'Execution investigation',exact:true}).waitFor({state:'visible'});
   await checkWidth();await screenshot('traces');
   await consoleRoot.getByRole('button',{name:'Storage',exact:true}).click();
   await consoleRoot.getByRole('heading',{name:'Recording and storage',exact:true}).waitFor({state:'visible'});
   await consoleRoot.getByLabel('Repository',{exact:true}).waitFor({state:'visible'});
   assert.equal(await consoleRoot.getByRole('button',{name:'Connect',exact:true}).isEnabled(),false,'Unspecified private target must not connect');
   await checkWidth();await screenshot('storage');
  });
  await record({width,route:'uncaught-page-errors'},async()=>assert.deepEqual(errors,[]));
  await context.close();
 }
 const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
 await context.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
 await context.addInitScript(()=>{
  window.__diagnosticDenials=0;window.__priceWorkerDenials=0;
  const Native=window.Worker;
  window.Worker=class extends Native{
   constructor(url,options){
    if(String(url).includes('/features/home/')&&String(url).includes('.worker.js')){window.__homeWorkerDenials=(window.__homeWorkerDenials||0)+1;throw new DOMException('Home worker denied by browser test','SecurityError');}
    if(String(url).includes('/data/observability/worker.js')){window.__diagnosticDenials++;throw new DOMException('Diagnostic worker denied by browser test','SecurityError');}
    if(String(url).includes('/priceAlertWorker.js')){window.__priceWorkerDenials++;throw new DOMException('Obsolete price worker started','SecurityError');}
    super(url,options);
   }
  };
 });
 const page=await context.newPage();
 for(const [route,selector] of routes.filter(row=>['/','/market-s','/following','/settings'].includes(row[0]))){
  await record({width:390,route,diagnosticWorkerDenied:true},async()=>{
   await page.goto(base+'/#'+route,{waitUntil:'domcontentloaded'});
   await page.locator(selector).first().waitFor({state:'visible',timeout:90000});
   assert.equal(await page.locator('.error-boundary').count(),0);
   await page.waitForFunction(()=>window.__diagnosticDenials>0);
   assert.equal(await page.evaluate(()=>window.__priceWorkerDenials),0,'Obsolete mock price polling must not start');
   await checkInspector(page);
  });
  if(!results.at(-1).ok)await page.goto('about:blank').catch(()=>{});
 }
 for(const mode of ['timeline','newspaper'])await record({width:390,route:'home-worker-denied-'+mode},async()=>{
  await page.goto(base+'/#/settings',{waitUntil:'domcontentloaded'});
  await page.locator('.settings-content').waitFor({state:'visible',timeout:90000});
  await page.locator('select').filter({has:page.locator('option[value="timeline"]')}).first().selectOption(mode);
  await page.goto(base+'/#/',{waitUntil:'domcontentloaded'});
  await page.locator(mode==='timeline'?'.mode-timeline':'.mode-newspaper-home').waitFor({state:'visible',timeout:90000});
  await page.locator('.home-reading-status summary').filter({hasText:'Background processing unavailable; using cooperative processing.'}).waitFor({state:'visible',timeout:90000});
  assert.equal(await page.locator('.error-boundary').count(),0);
 });
 await context.close();
 // Real publication, real workers and a same-route mode change. No hidden
 // reading pages or synthetic article result may satisfy this check.
 const parallelPublication=JSON.parse(await readFile('public/newsdata/sections_latest.json','utf8'));
 const parallelClock=Number(parallelPublication.fetchedAt)+3600000;
 assert.ok(Number.isFinite(parallelClock),'Real publication reference time required');
 for(const width of [1366,390]){
  // The regular-card oracle requires a normal news segment. Preserve the
  // exact original UTC instant and age of the actual published reports.
  const parallel=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',timezoneId:fixtureTimezone(parallelClock,12)});
  await parallel.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
  await parallel.addInitScript(()=>{
   localStorage.setItem('dailyEventAI_settings',JSON.stringify({uiMode:'timeline',homeExecution:'parallel',timeline:{showImages:false},newspaper:{enableImages:false}}));
   window.__homeWorkers={timeline:{starts:0,results:0},newspaper:{starts:0,results:0}};
   const Native=window.Worker;
   window.Worker=class extends Native{
    constructor(url,options){
     super(url,options);
     const name=String(url).includes('/timeline.worker.js')?'timeline':String(url).includes('/newspaper.worker.js')?'newspaper':null;
     if(name){const item=window.__homeWorkers[name];item.starts++;this.addEventListener('message',({data})=>{
      const value=data?.value;
      if(Array.isArray(value)?value.length>0:(value?.headlines?.length||0)+(value?.leads?.length||0)+(value?.briefs?.length||0)>0)item.results++;
     });}
    }
   };
  });
  const page=await parallel.newPage();
  await page.clock.setFixedTime(new Date(parallelClock));
  const cdp=await parallel.newCDPSession(page);
  if(width===390)await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
  await record({width,route:'parallel-home-independent-composition'},async()=>{
   await page.goto(base+'/?preferSnapshots=true#/',{waitUntil:'domcontentloaded'});
   const segment=await page.evaluate(async()=>(await import('/src/utils/segmentScheduler.js')).getCurrentSegmentDefinition().id);
   assert.notEqual(segment,'urgent_only','Regular Classic card oracle requires a non-urgent segment');
   await page.locator('.mode-timeline .home-event-copy h3').first().waitFor({state:'visible',timeout:90000});
   await page.waitForFunction(()=>window.__homeWorkers.timeline.results>0&&window.__homeWorkers.newspaper.results>0,null,{timeout:90000});
   const before=await page.evaluate(()=>JSON.parse(JSON.stringify(window.__homeWorkers)));
   const switchMode=mode=>page.evaluate(mode=>{
    const key='dailyEventAI_settings',oldValue=localStorage.getItem(key),value=JSON.parse(oldValue);
    value.uiMode=mode;const newValue=JSON.stringify(value);localStorage.setItem(key,newValue);
    window.dispatchEvent(new StorageEvent('storage',{key,oldValue,newValue}));
   },mode);
   await switchMode('newspaper');
   await page.locator('.mode-newspaper-home .headline-lead .image-card__headline').first().waitFor({state:'visible',timeout:90000});
   assert.equal(await page.locator('.mode-classic,.mode-timeline,.mode-newspaper-home').count(),1);
   await switchMode('classic');
   try{
    await page.locator('.mode-classic .modern-news-card').first().waitFor({state:'visible',timeout:90000});
   }catch(error){
    await mkdir('artifacts/observability/home-layouts',{recursive:true});
    await page.screenshot({path:'artifacts/observability/home-layouts/parallel-classic-failure-'+width+'.png',fullPage:true});
    const state=await page.evaluate(async()=>{
      const {getCurrentSegmentDefinition}=await import('/src/utils/segmentScheduler.js');
      return {time:new Date().toISOString(),segment:getCurrentSegmentDefinition().id,
       mode:document.querySelector('[class*="page-container mode-"]')?.className,
       cards:document.querySelectorAll('.modern-news-card').length,
       sections:[...document.querySelectorAll('.mode-classic .news-section')].map(el=>({id:el.id,count:el.querySelectorAll('.modern-news-card').length,text:el.innerText.slice(0,250)})),
       mainText:document.querySelector('.mode-classic main')?.innerText.slice(0,5000),
       workers:window.__homeWorkers,resources:performance.getEntriesByType('resource').filter(e=>e.name.includes('/newsdata/')).map(e=>({name:new URL(e.name).pathname,duration:e.duration,transferSize:e.transferSize}))};
    });
    await writeFile('artifacts/observability/home-layouts/parallel-classic-failure-'+width+'.json',JSON.stringify(state,null,2));
    throw error;
   }
   await switchMode('timeline');
   await page.locator('.mode-timeline .home-event-copy h3').first().waitFor({state:'visible',timeout:90000});
   const after=await page.evaluate(()=>window.__homeWorkers);
   assert.equal(after.timeline.starts,before.timeline.starts,'timeline worker retained across mode switches');
   assert.equal(after.newspaper.starts,before.newspaper.starts,'newspaper worker retained across mode switches');
   assert.equal(await page.locator('.mode-classic,.mode-timeline,.mode-newspaper-home').count(),1);
   assert.equal(await page.locator('.error-boundary').count(),0);
   await mkdir('artifacts/observability/home-layouts',{recursive:true});
   await page.screenshot({path:'artifacts/observability/home-layouts/parallel-'+width+'.png'});
  });
  // Keep the actual publication and existing sessions alive through sustained
  // switching. Measure growth; do not invent a device-independent heap gate.
  if(results.at(-1)?.ok)await record({width,route:'parallel-home-sustained-switching'},async()=>{
   const samples=[],selectors={classic:'.mode-classic .modern-news-card',timeline:'.mode-timeline .home-event-copy h3',newspaper:'.mode-newspaper-home .headline-lead .image-card__headline'};
   await cdp.send('Performance.enable');
   const measure=async(cycle)=>{
    const metrics=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(row=>[row.name,row.value]));
    return {cycle,heapBytes:metrics.JSHeapUsedSize??null,taskSeconds:metrics.TaskDuration??null,documents:metrics.Documents??null,nodes:metrics.Nodes??null,workers:await page.evaluate(()=>JSON.parse(JSON.stringify(window.__homeWorkers)))};
   };
   const switchMode=mode=>page.evaluate(mode=>{
    const key='dailyEventAI_settings',oldValue=localStorage.getItem(key),value=JSON.parse(oldValue);
    value.uiMode=mode;const newValue=JSON.stringify(value);localStorage.setItem(key,newValue);
    window.dispatchEvent(new StorageEvent('storage',{key,oldValue,newValue}));
   },mode);
   await cdp.send('HeapProfiler.collectGarbage');
   samples.push(await measure(0));
   try{
    for(let cycle=1;cycle<=6;cycle++){
     for(const mode of ['newspaper','classic','timeline']){
      await switchMode(mode);
      await page.locator(selectors[mode]).first().waitFor({state:'visible',timeout:90000});
      assert.equal(await page.locator('.mode-classic,.mode-timeline,.mode-newspaper-home').count(),1,'Only selected reading surface');
     }
     assert.equal(await page.locator('.error-boundary').count(),0);
     samples.push(await measure(cycle));
    }
    await cdp.send('HeapProfiler.collectGarbage');
    const final=await measure('post-gc');samples.push(final);
    assert.equal(final.workers.timeline.starts,samples[0].workers.timeline.starts,'Timeline session survives sustained switching');
    assert.equal(final.workers.newspaper.starts,samples[0].workers.newspaper.starts,'Newspaper session survives sustained switching');
   }finally{
    await mkdir('artifacts/observability/home-layouts',{recursive:true});
    await writeFile('artifacts/observability/home-layouts/sustained-switching-'+width+'.json',JSON.stringify({width,referenceMs:parallelClock,samples},null,2));
    await page.screenshot({path:'artifacts/observability/home-layouts/sustained-switching-'+width+'.png'}).catch(()=>{});
   }
  });
  await parallel.close();
 }
 // Urgent hours must not hide the reading lanes. Use the same real snapshot
 // and publication instant as the other Home layout checks.
 const urgentContext=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',timezoneId:fixtureTimezone(parallelClock,2)});
 await urgentContext.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
 await urgentContext.addInitScript(()=>localStorage.setItem('dailyEventAI_settings',JSON.stringify({uiMode:'classic',homeExecution:'on-demand'})));
 const urgentPage=await urgentContext.newPage();
 await urgentPage.clock.setFixedTime(new Date(parallelClock));
 await record({width:390,route:'classic-urgent-segment'},async()=>{
  await urgentPage.goto(base+'/?preferSnapshots=true#/',{waitUntil:'domcontentloaded'});
  await urgentPage.locator('.mode-classic main.main-content').waitFor({state:'visible',timeout:90000});
  assert.equal(await urgentPage.evaluate(async()=>(await import('/src/utils/segmentScheduler.js')).getCurrentSegmentDefinition().id),'urgent_only');
  // The banner may appear before Sections. Wait for actual reading content.
  const readingCards=urgentPage.locator('.mode-classic .news-sections .modern-news-card');
  await urgentPage.locator('.mode-classic .news-sections #top-stories .modern-news-card').first().waitFor({state:'visible',timeout:90000});
  const breaking=await urgentPage.locator('.mode-classic .breaking-news-banner__headline').first().isVisible();
  const regularCards=await readingCards.count();
  assert.ok(regularCards>0,'Urgent mobile keeps regular sections visible, even with Breaking News');
  assert.equal(await urgentPage.locator('.error-boundary').count(),0);
  await mkdir('artifacts/observability/home-layouts',{recursive:true});
  await writeFile('artifacts/observability/home-layouts/classic-urgent-390.json',JSON.stringify({referenceMs:parallelClock,breaking,regularCards,branch:breaking?'urgent-with-breaking':'urgent-without-breaking'},null,2));
  await urgentPage.screenshot({path:'artifacts/observability/home-layouts/classic-urgent-390.png'});
 });
 await urgentContext.close();
 // Compare the worker and original core on the same actual snapshot, not a
 // fabricated cluster. Independent cold module/worker caches are intentional.
 const parityContext=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
 await parityContext.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
 const parityPage=await parityContext.newPage();
 await record({width:390,route:'insight-snapshot-worker-parity'},async()=>{
  await parityPage.goto(base+'/#/settings',{waitUntil:'domcontentloaded'});
  const parity=await parityPage.evaluate(async()=>{
   const {loadInsightSnapshot,createSnapshotRawFetcher}=await import('/src/adapters/insightSnapshotFetcher.js');
   const {runSnapshotInsightWorker,collectSnapshotInput}=await import('/src/adapters/insightSnapshotWorker.js');
   const {normalizeRawStories}=await import('/src/adapters/insightNormalizeRows.js');
   const {runInsightPipeline,DEFAULT_CONFIG}=await import('/src/insight/src/index.ts');
   const snapshot=await loadInsightSnapshot({allowStale:true});
   if(!snapshot?.stories?.length)return {unavailable:true};
   const raw=createSnapshotRawFetcher(snapshot);
   const prepared=await collectSnapshotInput(raw);
   const {slots,referenceMs}=prepared;
   const phases=[];const started=performance.now();
   const worker=await runSnapshotInsightWorker(raw,DEFAULT_CONFIG,undefined,event=>phases.push(event.phase),0,undefined,prepared);
   const workerMs=performance.now()-started,originalStart=performance.now();
   const original=await runInsightPipeline(async slot=>{
    if(slots[slot]?.failed)throw new Error('Snapshot slot unavailable');
    return normalizeRawStories(slots[slot]?.rows||[],slot,DEFAULT_CONFIG,referenceMs);
   },DEFAULT_CONFIG,undefined,undefined,undefined,{referenceMs});
   const {prepareFeaturedEditorialEvidence}=await import('/src/services/insightEditorialBrief.js');
   prepareFeaturedEditorialEvidence(original);
   const projection=result=>({editorialEvidence:result.editorialEvidenceById,parents:result.parents,stories:[...result.storiesById.entries()],excluded:[...result.excludedEvidence.entries()],eligible:[...result.eligibleStoryIds],hidden:[...result.hiddenIds],slots:result.slotsRefetched,ranAt:result.ranAt});
   return {snapshotHash:snapshot.contentHash,inputCount:Object.values(slots).reduce((n,slot)=>n+slot.rows.length,0),workerMs,originalMs:performance.now()-originalStart,phases,worker:projection(worker),original:projection(original)};
  });
  await mkdir('artifacts/observability',{recursive:true});
  await writeFile('artifacts/observability/insight-worker-parity.json',JSON.stringify(parity,null,2));
  if(!parity.unavailable){assert.ok(parity.inputCount>0);assert.ok(parity.phases.includes('selection'));assert.deepEqual(parity.worker,parity.original,'worker must preserve real cluster membership and exclusion evidence');}
  else console.warn('Insight worker parity unavailable: no usable published snapshot');
 });
 await record({width:390,route:'classic-ranking-worker-parity'},async()=>{
  const source=JSON.parse(await readFile('public/newsdata/sections_latest.json','utf8'));
  const actual=await parityPage.evaluate(async snapshot=>{
   const {prepareSectionRanking}=await import('/src/services/topStories/sectionsRanking.js');
   const {evaluateTopStoriesCore}=await import('/src/services/topStories/topStoriesCore.js');
   const {rankSectionPool}=await import('/src/services/topStories/sectionsRankingWorker.js');
   const {rankTopStories}=await import('/src/services/topStories/topStoriesRanker.js');
   const {expandNewsEvidenceRows}=await import('/src/services/newsClusterEvidence.js');
   const {getTopStoriesPolicy}=await import('/src/services/topStories/topStoriesPolicy.js');
   const {getAgeBand}=await import('/src/services/topStories/topStoriesEvidenceAdmission.js');
   const {getAgeHours,getTimestampConfidence}=await import('/src/services/topStories/topStoriesSignals.js');
   const nowMs=Number(snapshot.fetchedAt),settings={},policy=getTopStoriesPolicy();
   const eligible=row=>!['expired','rejected'].includes(getAgeBand({ageHours:getAgeHours(row,nowMs),timestampConfidence:getTimestampConfidence(row,nowMs)},policy));
   const timeEligibleItems=expandNewsEvidenceRows(Object.values(snapshot.sections||{}).filter(Array.isArray).flat()).filter(eligible);
   const topFeedEvidence=expandNewsEvidenceRows(snapshot.sections?.topStories||[]).filter(eligible);
   const pool={timeEligibleItems,topFeedEvidence,settings,nowMs};
   const {input,duplicateHints}=prepareSectionRanking(pool);
   const expected=evaluateTopStoriesCore(input,{limit:25}).selected;
   let fallback=false;
   const started=performance.now();
   const actual=await rankSectionPool(pool,{limit:25},(...args)=>{fallback=true;return rankTopStories(...args);});
   return {inputCount:timeEligibleItems.length,workerMs:performance.now()-started,fallback:fallback||actual.fallback,expected,actual:actual.frontPage,expectedHints:duplicateHints,actualHints:actual.duplicateHints};
  },source);
  await writeFile('artifacts/observability/classic-worker-parity.json',JSON.stringify(actual,null,2));
  assert.ok(actual.inputCount>0,'real candidate population');
  assert.equal(actual.fallback,false,'real browser ranking worker must execute');
  assert.ok(actual.expected.length>0,'real ranked result');
  assert.deepEqual(actual.actual,actual.expected,'ordered ranking and complete score evidence');
  assert.deepEqual(actual.actualHints,actual.expectedHints);
 });
 await parityContext.close();
 // Cold-start on the same real published file, with its original dates.
 // Advancing the browser clock reproduces an expired authority without
 // fabricating articles or allowing a warm Classic cache to mask the defect.
 const publication=JSON.parse(await readFile('public/newsdata/sections_latest.json','utf8'));
 for(const mode of ['timeline','newspaper']){
  const cold=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
  await cold.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
  await cold.addInitScript(mode=>{localStorage.setItem('dailyEventAI_settings',JSON.stringify({uiMode:mode}));},mode);
  const mobile=await cold.newPage();
  await record({width:390,route:'home-cold-stale-publication-'+mode},async()=>{
   await mobile.clock.setFixedTime(new Date(Number(publication.fetchedAt)+49*3600000));
   await mobile.goto(base+'/?preferSnapshots=true#/',{waitUntil:'domcontentloaded'});
   await mobile.locator(mode==='timeline'?'.mode-timeline':'.mode-newspaper-home').waitFor({state:'visible',timeout:90000});
   await mobile.locator('[data-home-retained-publication]').waitFor({state:'visible',timeout:30000});
   const headline=mobile.locator(mode==='timeline'?'.home-event-copy h3':'.headline-lead .image-card__headline').first();
   await headline.waitFor({state:'visible',timeout:30000});
   await mobile.locator('[data-home-older-reports]').waitFor({state:'visible',timeout:30000});
   const text=await headline.innerText();
   assert.ok(Object.values(publication.sections).flat().some(row=>String(row.title||row.headline||'').replace(/<[^>]+>/g,'').includes(text)||text.includes(String(row.title||row.headline||'').replace(/<[^>]+>/g,''))), 'headline comes from the retained publication');
   await mkdir('artifacts/observability/home-layouts',{recursive:true});
   await mobile.screenshot({path:'artifacts/observability/home-layouts/'+mode+'-390-cold-stale.png',fullPage:false});
   assert.equal(await mobile.locator('.error-boundary').count(),0);
  });
  await cold.close();
 }
}finally{
 await mkdir('artifacts/observability',{recursive:true});
 await writeFile('artifacts/observability/application-route-reconciliation.json',JSON.stringify({scope:'local offline/degraded browser route and inspector checks; no production deployment',results},null,2));
 console.log(JSON.stringify({results},null,2));
 await browser?.close();server.kill();
 if(results.some(row=>!row.ok))process.exitCode=1;
}
