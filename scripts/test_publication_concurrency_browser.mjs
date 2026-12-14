// Real production source modules in Chromium, actual historical Git JSON
// over HTTPS sockets. No substituted loader, fetch implementation or feed data.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {mkdir,writeFile,rm} from 'node:fs/promises';
import {resolve} from 'node:path';
import {startPublicationBrowserServers} from './shared_publication_browser_server.mjs';

const out='artifacts/publication-concurrency-browser';
const entry='__publication_concurrency_probe.html';
await mkdir(out,{recursive:true});
await writeFile(entry,'<!doctype html><html><head><title>Publication concurrency probe</title></head><body><main>Actual publication module replay</main></body></html>',{flag:'wx'});
let vite,servers,browser;
const results=[];
try{
 servers=await startPublicationBrowserServers(resolve('dist'));
 vite=await createServer({publicDir:false,server:{host:'127.0.0.1',port:0,strictPort:true,hmr:false},logLevel:'error'});
 await vite.listen();
 const origin='http://127.0.0.1:'+vite.httpServer.address().port;
 browser=await chromium.launch({headless:true,...(process.env.NW_BROWSER?{executablePath:process.env.NW_BROWSER}:{})});
 for(const width of [1366,390]){
  const ctx=await browser.newContext({viewport:{width,height:900},isMobile:width===390,hasTouch:width===390,ignoreHTTPSErrors:true});
  const page=await ctx.newPage();
  const allowed=new Set([origin,new URL(servers.shared).origin]);
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());return allowed.has(u.origin)&&!(u.origin===origin&&u.pathname==='/newsdata/sections_latest.json')?r.continue():r.abort();});
  await page.goto(origin+'/'+entry,{waitUntil:'domcontentloaded'});
  await page.clock.setFixedTime(new Date(Number(servers.historical[1].fetchedAt)+15*60000));
  servers.setPhase('edition-old');
  const start=servers.log.length;
  const old=await page.evaluate(async({shared})=>{
   const publication=await import('/src/utils/publicationEdition.js');
   const {saveSharedPublicationBase}=await import('/src/utils/sharedPublication.js');
   const {saveFreshnessPreference}=await import('/src/utils/freshnessPreferences.js');
   const {loadSectionsSnapshot}=await import('/src/adapters/sectionsSnapshotLoader.js');
   saveSharedPublicationBase(shared);saveFreshnessPreference({mode:'snapshot'});
   localStorage.setItem('preferSnapshots','true');
   const edition=await (await fetch(shared+'publication-manifest.json')).json();
   publication.acceptPublicationEdition(shared,edition,Date.now()+12*3600000);
   const requests=await Promise.all(Array.from({length:20},()=>loadSectionsSnapshot({hard:true})));
   return {sameObject:requests.every(row=>row===requests[0]),at:requests[0].fetchedAt,hash:requests[0].contentHash,revision:edition.revision};
  },{shared:servers.shared});
  const count=(from,revision)=>servers.log.slice(from).filter(row=>row.remote&&row.status===200&&row.file==='edition/'+revision+'/newsdata/sections_latest.json').length;
  assert.equal(old.sameObject,true);assert.equal(old.at,servers.historical[0].fetchedAt);
  assert.equal(count(start,old.revision),1,'20 hard subscribers should issue one actual immutable transport request');
  const cacheStart=servers.log.length;
  const cached=await page.evaluate(async()=>{const {loadSectionsSnapshot}=await import('/src/adapters/sectionsSnapshotLoader.js');return (await loadSectionsSnapshot()).fetchedAt;});
  assert.equal(cached,old.at);assert.equal(count(cacheStart,old.revision),0);
  // No clock advancement or publication event: the prior cache remains
  // within its reuse TTL, so the new read must follow blob identity alone.
  servers.setPhase('edition-new');
  const newStart=servers.log.length;
  const updated=await page.evaluate(async({shared})=>{
   const {acceptPublicationEdition}=await import('/src/utils/publicationEdition.js');
   const {loadSectionsSnapshot}=await import('/src/adapters/sectionsSnapshotLoader.js');
   const edition=await (await fetch(shared+'publication-manifest.json')).json();
   acceptPublicationEdition(shared,edition,Date.now()+12*3600000);
   const requests=await Promise.all(Array.from({length:20},()=>loadSectionsSnapshot()));
   return {sameObject:requests.every(row=>row===requests[0]),at:requests[0].fetchedAt,hash:requests[0].contentHash,revision:edition.revision};
  },{shared:servers.shared});
  assert.equal(updated.sameObject,true);assert.equal(updated.at,servers.historical[1].fetchedAt);
  assert.notEqual(updated.hash,old.hash);assert.equal(count(newStart,updated.revision),1);
  // Twenty consumers of the actual dataset orchestrator request the same
  // edition. One shared envelope proves one loader completion, not merely
  // identical JSON. The underlying transport may reuse the accepted cache.
  const newRequests=count(newStart,updated.revision);
  const datasetStart=servers.log.length;
  const dataset=await page.evaluate(async revision=>{
   const {loadDataset}=await import('/src/data/orchestrator/useDataset.js');
   const start=performance.now();
   const values=await Promise.all(Array.from({length:20},()=>loadDataset('sections',{forceRefresh:true,publicationRevision:revision})));
   return {sameObject:values.every(row=>row===values[0]),ok:values[0].ok,fetchedAt:values[0].fetchedAt,elapsedMs:performance.now()-start};
  },updated.revision);
  assert.equal(dataset.sameObject,true,'edition callers must share the real dataset envelope');
  assert.equal(dataset.ok,true);assert.ok(count(datasetStart,updated.revision)<=1,'orchestrator must not amplify immutable transport');
  const orchestratorRequests=count(datasetStart,updated.revision);
  const forceStart=servers.log.length;
  const force=await page.evaluate(async()=>{
   const {loadDataset}=await import('/src/data/orchestrator/useDataset.js');
   const rows=await Promise.all(Array.from({length:20},()=>loadDataset('sections',{forceRefresh:true})));
   return {sameObject:rows.every(row=>row===rows[0]),ok:rows[0].ok};
  });
  assert.equal(force.sameObject,true);assert.equal(force.ok,true);
  const forcedRequests=count(forceStart,updated.revision);
  assert.ok(forcedRequests<=1);
  // Hold genuine immutable bytes on the socket, supersede only the owner,
  // then abandon one subscriber while the other 20 finish normally.
  const cancelStart=servers.log.length;servers.delayNextPinned(4000);
  await page.evaluate(async()=>{const {clearSectionsSnapshotLoadCache,loadSectionsSnapshot}=await import('/src/adapters/sectionsSnapshotLoader.js');clearSectionsSnapshotLoadCache();window.__oldAuthority=loadSectionsSnapshot({force:true}).then(()=>({cancelled:false}),error=>({cancelled:error.name==='AbortError'}));});
  const deadline=Date.now()+10000;while(!servers.log.slice(cancelStart).some(row=>row.started)&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,30));
  assert.ok(servers.log.slice(cancelStart).some(row=>row.started),'Delayed real publication not started');
  const cancellation=await page.evaluate(async()=>{const {loadSectionsSnapshot}=await import('/src/adapters/sectionsSnapshotLoader.js');const signalOwner=new AbortController();const abandoned=loadSectionsSnapshot({hard:true,signal:signalOwner.signal}).then(()=>false,e=>e.name==='AbortError');const survivors=Array.from({length:20},()=>loadSectionsSnapshot({hard:true}));signalOwner.abort();const [old,subscriber,rows]=await Promise.all([window.__oldAuthority,abandoned,Promise.all(survivors)]);return {oldCancelled:old.cancelled,subscriberCancelled:subscriber,sameObject:rows.every(row=>row===rows[0]),at:rows[0].fetchedAt};});
  assert.deepEqual(cancellation,{oldCancelled:true,subscriberCancelled:true,sameObject:true,at:updated.at});
  assert.equal(count(cancelStart,updated.revision),1,'Superseded request must not finish a successful transport');
  assert.ok(servers.log.slice(cancelStart).some(row=>row.aborted),'Superseded socket must close');
  servers.setPhase('edition-old');
  const raceStart=servers.log.length;
  // A fresh preference root lifecycle permits replaying the historical pair.
  await page.evaluate(async({shared})=>{const p=await import('/src/utils/publicationEdition.js');const s=await import('/src/adapters/sectionsSnapshotLoader.js');p.clearPublicationEdition();s.clearSectionsSnapshotLoadCache();const edition=await(await fetch(shared+'publication-manifest.json')).json();p.acceptPublicationEdition(shared,edition,Date.now()+12*3600000);},{shared:servers.shared});
  servers.delayNextPinned(4000);
  await page.evaluate(async()=>{const {loadAppSections}=await import('/src/data/orchestrator/appSectionsRequest.js');const {load}=await import('/src/data/datasets/sectionsDataset.js');window.__oldRows=[];window.__oldApp=loadAppSections(load,{hardRefresh:true,forceRefresh:true,preferenceKey:'real-race',onSection:row=>window.__oldRows.push(row.section)}).then(value=>({ok:value.ok}),error=>({cancelled:error.name==='AbortError'}));});
  const raceDeadline=Date.now()+10000;while(!servers.log.slice(raceStart).some(row=>row.started)&&Date.now()<raceDeadline)await new Promise(resolve=>setTimeout(resolve,30));
  assert.ok(servers.log.slice(raceStart).some(row=>row.started),'Old hard acquisition never reached actual socket');
  servers.setPhase('edition-new');
  const race=await page.evaluate(async({shared})=>{const p=await import('/src/utils/publicationEdition.js');const {loadAppSections}=await import('/src/data/orchestrator/appSectionsRequest.js');const {load}=await import('/src/data/datasets/sectionsDataset.js');const edition=await(await fetch(shared+'publication-manifest.json')).json();p.acceptPublicationEdition(shared,edition,Date.now()+12*3600000);const priorCount=window.__oldRows.length;const next=loadAppSections(load,{hardRefresh:true,forceRefresh:true,preferenceKey:'real-race'});const joined=loadAppSections(load,{reader:true,preferenceKey:'real-race'});const [old,value]=await Promise.all([window.__oldApp,next]);return {old,oldCallbacksAfterSwitch:window.__oldRows.length-priorCount,joined:next===joined,ok:value.ok,at:value.fetchedAt};},{shared:servers.shared});
  assert.equal(race.joined,true);assert.equal(race.ok,true);assert.equal(race.at,updated.at);assert.equal(race.oldCallbacksAfterSwitch,0);
  assert.ok(servers.log.slice(raceStart).some(row=>row.aborted),'Old edition socket did not cancel');
  const weatherStart=servers.log.length;
  const weather=await page.evaluate(async()=>{const {loadWeatherPublication,selectPublishedWeather,markWeatherPublicationApplied}=await import('/src/services/weatherPublicationDelivery.js');const {readPublicationClocks}=await import('/src/utils/publicationClocks.js');const value=await loadWeatherPublication();const usable=row=>Number.isFinite(Number(row?.current?.temp))&&Number(row?.fetchedAt)>0;const cities=Object.keys(value||{}).filter(city=>usable(value[city]));const forecasts=cities.map(city=>selectPublishedWeather(value,city,null,usable));const marked=forecasts.length?markWeatherPublicationApplied(forecasts[0]):false;return {scope:'module application receipt; not visible Weather UI',cities:cities.length,marked,clocks:readPublicationClocks('data/weather_snapshot.json'),at:value?.fetchedAt,allSnapshot:forecasts.every(row=>row.sourceMode==='snapshot')};});
  assert.ok(weather.cities>0&&weather.allSnapshot&&weather.marked);assert.equal(weather.clocks.acquiredAt,weather.at);assert.ok(weather.clocks.uiAppliedAt>=weather.clocks.deliveredAt);
  const weatherRequests=servers.log.slice(weatherStart).filter(row=>row.remote&&row.file==='edition/'+updated.revision+'/data/weather_snapshot.json'&&row.status===200).length;assert.equal(weatherRequests,1,'Multiple cities share one publication delivery');
  const result={width,weather:{...weather,weatherRequests},race,cancellation,forcedSubscribers:20,forcedRequests,hardSubscribers:20,oldRequests:count(start,old.revision),cachedRequests:count(cacheStart,old.revision),newSubscribers:20,newRequests,orchestratorSubscribers:20,orchestratorRequests,oldAt:old.at,newAt:updated.at,dataset,pass:true};
  results.push(result);console.log('PUBLICATION_CONCURRENCY '+JSON.stringify(result));
  await ctx.close();
 }
}finally{
 await browser?.close();await vite?.close();await servers?.close();await rm(entry,{force:true});
 await writeFile(out+'/results.json',JSON.stringify({scope:'Chromium/Vite actual production source modules with genuine Git editions over real HTTPS sockets; not deployed production',results},null,2));
}
assert.equal(results.length,2);
