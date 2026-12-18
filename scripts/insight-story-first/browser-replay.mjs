// Actual generated publication and real browser requests; no mocks.
import {expectedAgeOrder} from './age-replay-oracle.mjs';
import {selectDistinctIssues} from '../../src/services/insightIssuePresentation.mjs';
import {chromium} from 'playwright';
import {observePhotoDelivery,settleReaderPhoto,inspectReaderDisclosures} from './browser-photo-evidence.mjs';
import {createServer} from 'vite';
import {cp,mkdir,readFile,writeFile,rename,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {performance} from 'node:perf_hooks';
const [publication,evidenceDir,repetitionsArg]=process.argv.slice(2);
const repetitions=Number(repetitionsArg||0);
if(!publication||!evidenceDir)throw Error('Explicit publication and evidence directory required');
const manifest=JSON.parse(await readFile(join(publication,'manifest.json'),'utf8'));
await mkdir(evidenceDir,{recursive:true});
await cp(publication,'public/newsdata/insight_story_first',{recursive:true});
const server=await createServer({server:{host:'127.0.0.1',port:4173,strictPort:true}});
await server.listen();
let browser;const results=[];
try{
 browser=await chromium.launch({headless:true,...(process.env.INSIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.INSIGHT_CHROMIUM_EXECUTABLE}:{})});
 const base=server.resolvedUrls.local[0];
 const viewports=[{width:1440,height:900},{width:390,height:844},{width:1024,height:768},{width:1920,height:1080},{width:320,height:740},{width:360,height:800},{width:430,height:932}];
 const selectedWidths=process.env.INSIGHT_BROWSER_VIEWPORTS?.split(',').map(Number);
 for(const viewport of viewports.filter(v=>!selectedWidths||selectedWidths.includes(v.width))){
  const context=await browser.newContext({viewport}),page=await context.newPage(),errors=[],requests=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>requests.push(r.url()));
  const row={viewport,errors,journeys:[],manifestStories:manifest.stories.length,photoDelivery:observePhotoDelivery(page),photoChecks:[],disclosureChecks:[]};results.push(row);
  const capture=async(name,run)=>{
   const at=performance.now();
   try{await run();row.journeys.push({name,passed:true,elapsedMs:Math.round(performance.now()-at)});}
   catch(error){row.journeys.push({name,passed:false,error:String(error),elapsedMs:Math.round(performance.now()-at)});}
   try{if(name.startsWith('story-'))await root.locator('.ib-story-heading').scrollIntoViewIfNeeded();await page.screenshot({path:join(evidenceDir,viewport.width+'-'+name+'.png'),fullPage:true});}catch(error){row.screenshotError=String(error);}
  };
  const publicationRequests=()=>requests.filter(url=>url.includes('/insight_story_first/')).length;
  const legacyRequests=()=>requests.filter(url=>/\/pages\/InsightPage\.jsx(?:\?|$)/.test(url)).length;
  await capture('main-startup',async()=>{
   const at=performance.now();await page.goto(base+'#/',{waitUntil:'domcontentloaded'});
   await page.locator('main.main-content').waitFor({timeout:30000});
   row.mainMs=Math.round(performance.now()-at);row.mainInsightRequests=publicationRequests();row.mainLegacyRequests=legacyRequests();
   if(row.mainInsightRequests||row.mainLegacyRequests)throw Error('Unexpected Insight requests during Main startup');
  });
  const root=page.locator('[data-insight-source="story-first-publication"]'),cards=root.locator('.ib-story-card'),timeline=root.locator('[aria-label="Story timeline"]');
  await capture('cold-reader',async()=>{
   const at=performance.now();await page.goto(base+'#/insight',{waitUntil:'domcontentloaded'});await root.waitFor({timeout:30000});
   row.readerMs=Math.round(performance.now()-at);row.count=await cards.count();
   if(!row.count)throw Error('No selected stories in actual reader edition');
   if(viewport.width<=720){row.hiddenDetailRequests=requests.filter(url=>/\/insight_story_first\/detail-[a-f0-9]+\.json/.test(url)).length;if(row.hiddenDetailRequests||await root.locator('.ib-detail').count())throw Error('Mobile list fetched or rendered hidden detail');}
  });
  for(let i=0;i<(row.count||0);i++){
   // Separate image readiness from route timing. Scroll to each actual lazy thumbnail.
   try{row.photoChecks.push({i,placement:'list',...await settleReaderPhoto(page,cards.nth(i))});}catch(error){row.photoChecks.push({i,placement:'list',error:String(error)});}
   await capture('story-'+i,async()=>{
    await cards.nth(i).locator('button').click();await timeline.waitFor({timeout:30000});
    const day=timeline.locator('details.ib-day-disclosure').first();
    await day.waitFor({timeout:15000});
    const before=publicationRequests();
    try{row.photoChecks.push({i,placement:'detail',...await settleReaderPhoto(page,root.locator('.ib-story-heading'))});}catch(error){row.photoChecks.push({i,placement:'detail',error:String(error)});}
    if(i===0&&[390,1440].includes(viewport.width)){
     try{row.disclosureChecks.push({i,...await inspectReaderDisclosures(root.locator('.ib-detail'))});}catch(error){row.disclosureChecks.push({i,error:String(error)});}
    }
    const toggle=day.locator(':scope > summary.ib-day-summary');
    if(await day.evaluate(el=>el.open))await toggle.click();
    await toggle.evaluate(el=>{delete el.closest('details').dataset.expandPaintMs;el.addEventListener('click',()=>{
     const start=performance.now(),day=el.closest('details');
     const done=()=>{if(!day.querySelector('.ib-day-claim'))return false;requestAnimationFrame(()=>requestAnimationFrame(()=>{day.dataset.expandPaintMs=String(performance.now()-start);}));return true;};
     if(!done()){const observer=new MutationObserver(()=>{if(done())observer.disconnect();});observer.observe(day,{childList:true,subtree:true});}
    },{once:true});});
    const at=performance.now();await toggle.click();if(!await day.evaluate(el=>el.open))throw Error('Day did not expand');
    await timeline.locator('details.ib-day-disclosure[open][data-expand-paint-ms]').first().waitFor({timeout:15000});
    const expandMs=Math.round(performance.now()-at);
    const expandPaintMs=Number(await day.getAttribute('data-expand-paint-ms'));
    const sources=day.locator('.ib-day-claim details').first();
    if(!await sources.evaluate(el=>el.open))await sources.locator(':scope > summary').click();
    if(!await sources.evaluate(el=>el.open))throw Error('Source disclosure did not expand');
    await sources.locator('a[href^="http"]').first().waitFor({timeout:15000});
    const sourceLinks=await sources.locator('a[href^="http"]').count();
    row.stories??=[];row.stories.push({i,days:await timeline.locator('.ib-day-disclosure').count(),expandMs,expandPaintMs,sourceLinks,expansionRequests:publicationRequests()-before});
    if(!sourceLinks||publicationRequests()!==before)throw Error('Missing source links or expansion network regression');
    // Photo delivery is advisory: missing publisher images must not prevent reading.
    const photo=root.locator('.ib-story-heading figure[data-photo-state="decoded"] img');
    if(await photo.count()&&await photo.evaluate(el=>el.getBoundingClientRect().height>(innerWidth<=720?100:160)+2))row.photoLayoutWarning=true;
    if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2))throw Error('Reader horizontal overflow');
   });
   if(viewport.width<=720)await capture('mobile-back-'+i,async()=>{await root.getByRole('button',{name:/All stories/}).click();await cards.nth(i).waitFor();});
  }
  if(viewport.width===1440&&manifest.stories[0]?.alternateBriefings?.length)await capture('alternate-briefing',async()=>{
   await cards.first().locator('button').click();
   await timeline.waitFor({timeout:30000});
   const section=root.locator('details').filter({has:page.getByText(/Other angles on this issue/)}).first();
   await section.locator(':scope > summary').click();
   const alt=manifest.stories[0].alternateBriefings[0];
   await section.getByRole('button',{name:alt.title,exact:true}).click();
   await page.waitForFunction(title=>document.querySelector('.ib-detail h2')?.textContent===title,alt.title,{timeout:15000});
   await timeline.waitFor({timeout:30000});
   await section.getByRole('button',{name:manifest.stories[0].title,exact:true}).click();
  });
  await capture('warm-reader',async()=>{
   const at=performance.now();await page.reload({waitUntil:'domcontentloaded'});await root.waitFor({timeout:30000});row.warmReaderMs=Math.round(performance.now()-at);
  });
  row.warmRouteSamples=[];
  for(let i=0;i<([1440,390].includes(viewport.width)?repetitions:0);i++){
   try{
    await page.evaluate(()=>{location.hash='#/';});await page.locator('main.main-content').waitFor({timeout:30000});
    const at=performance.now();
    await page.evaluate(()=>{location.hash='#/insight';});await root.waitFor({timeout:30000});
    row.warmRouteSamples.push(Math.round(performance.now()-at));
   }catch(error){row.routeSampleError=String(error);break;}
  }
  const sorted=[...row.warmRouteSamples].sort((a,b)=>a-b);
  row.warmRouteP95=sorted.length?sorted[Math.ceil(sorted.length*.95)-1]:null;
  if(manifest.candidatePool&&viewport.width===1440)await capture('personal-editorial-weights',async()=>{
   const settings=root.locator('details').filter({has:page.getByText('Editorial ranking settings',{exact:true})}).first();
   const before=publicationRequests();
   await settings.locator(':scope > summary').click();
   for(const input of await settings.locator('input[type=number]').all())await input.fill('0');
   await settings.getByRole('spinbutton',{name:'Recency weight'}).fill('100');
   const response=page.waitForResponse(r=>r.url().includes(manifest.candidatePool.file)&&r.ok(),{timeout:15000});
   await settings.getByRole('button',{name:'Apply ranking'}).click();
   await response;
   const pool=JSON.parse(await readFile(join(publication,manifest.candidatePool.file),'utf8'));
   const base=pool.stories.map((s,i)=>({s,i})).sort((a,b)=>b.s.editorialScore.values.recency-a.s.editorialScore.values.recency||(a.s.ageRanking?.baseRank??a.i)-(b.s.ageRanking?.baseRank??b.i)||a.i-b.i).map(x=>x.s);
   const ranked=expectedAgeOrder(base,pool.editionIntegrity?.decisionAt??pool.referenceMs,pool.agePolicy);
   const expected=selectDistinctIssues(ranked,manifest.stories.length).map(s=>s.title);
   await page.waitForFunction(titles=>[...document.querySelectorAll('.ib-story-headline')].map(el=>el.textContent.replace(/^\d+\.\s*/, '')).join('\n')===titles.join('\n'),expected,{timeout:15000});
   row.personalPoolCount=pool.stories.length;row.personalPoolRequests=publicationRequests()-before;
   await settings.getByRole('button',{name:'Use published ranking'}).click();
  });
  // Real HTTP recovery on a new browser, using actual generated bytes.
  // Remove the current pointer only in the ephemeral replay checkout.
  if(viewport.width===1440)await capture('cold-previous-edition',async()=>{
   const dir='public/newsdata/insight_story_first',current=join(dir,'manifest.json'),backup=join(dir,'manifest.previous.json'),hidden=current+'.replay-hidden';
   const original=await readFile(backup).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
   const fresh=await browser.newContext({viewport});
   try{
    if(!original)await writeFile(backup,await readFile(current));
    await rename(current,hidden);
    const expected=JSON.parse(await readFile(backup,'utf8'));
    const tab=await fresh.newPage();
    await tab.goto(base+'#/insight',{waitUntil:'domcontentloaded'});
    await tab.getByText('Reading the previous published edition.',{exact:false}).waitFor({timeout:30000});
    const titles=await tab.locator('.ib-story-headline').allTextContents();
    if(titles.length!==expected.stories.length)throw Error('Previous edition story count changed');
    await tab.locator('[aria-label="Story timeline"]').waitFor({timeout:30000});
    await tab.screenshot({path:join(evidenceDir,'1440-cold-previous-edition-actual.png'),fullPage:true});
    row.previousEditionStories=titles.length;
   }finally{
    await fresh.close();
    await rename(hidden,current).catch(e=>{if(e.code!=='ENOENT')throw e;});
    if(!original)await unlink(backup).catch(e=>{if(e.code!=='ENOENT')throw e;});
   }
  });
  row.legacyRequests=legacyRequests();await context.close();
 }
}finally{
 await writeFile(join(evidenceDir,'browser-replay.json'),JSON.stringify(results,null,2));
 await browser?.close();await server.close();
}
console.log(JSON.stringify(results));
if(results.some(r=>r.errors.length||r.journeys.some(j=>!j.passed)))process.exitCode=1;
