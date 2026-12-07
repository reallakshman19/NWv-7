// Actual Chromium IndexedDB and dedicated worker integration, not a mocked DB.
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
if(process.platform==='win32')assert.equal(path.parse(process.cwd()).root.toLowerCase(),'d:\\','Browser workspace must be D:');
const base='http://127.0.0.1:4219';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4219','--strictPort','--base','/'],{stdio:'inherit'});
let browser;const delay=ms=>new Promise(r=>setTimeout(r,ms));
try{
 let ready=false;for(let i=0;i<80;i++){try{if((await fetch(base)).ok){ready=true;break;}}catch{}await delay(500);}assert.ok(ready,'Vite ready');
 browser=await chromium.launch({headless:true});const context=await browser.newContext({serviceWorkers:'block'});
 await context.route('**/obs-browser-test',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Local diagnostic browser integration</title>'}));
 await context.addInitScript(()=>{const Native=window.Worker;window.__testWorkers=[];window.Worker=class extends Native{constructor(...args){super(...args);if(String(args[0]).includes('/data/observability/worker.js'))window.__testWorkers.push(this);}};});
 const page=await context.newPage();await page.goto(base+'/obs-browser-test');
 const report=await page.evaluate(async()=>{
  const J=await import('/src/data/observability/journal.js'),C=await import('/src/data/observability/contracts.js'),H=await import('/src/data/observability/historyIndex.js');
  const check=(ok,label)=>{if(!ok)throw Error(label);return label;};const checks=[];
  const old=await new Promise((resolve,reject)=>{const req=indexedDB.open('NewsWeather_Observability',2);req.onerror=()=>reject(req.error);req.onupgradeneeded=()=>{
   const db=req.result,s=db.createObjectStore('segments',{keyPath:'id'});s.createIndex('createdAt','createdAt');s.createIndex('session',['sessionId','ordinal'],{unique:true});
   db.createObjectStore('heads',{keyPath:'sessionId'});db.createObjectStore('retention',{keyPath:'id'}).createIndex('createdAt','createdAt');db.createObjectStore('meta',{keyPath:'id'});db.createObjectStore('incidents',{keyPath:'id'}).createIndex('updatedAt','updatedAt');
   const h=db.createObjectStore('historyIndex',{keyPath:'id'});h.createIndex('keys','keys',{multiEntry:true});h.createIndex('createdAt','createdAt');db.createObjectStore('aggregates',{keyPath:'id'}).createIndex('bucketAt','bucketAt');
  };req.onsuccess=()=>resolve(req.result);});
  const event=C.normalizeReceipt({moduleId:'sections',operation:'dataset-load',outcome:'success',usable:true,traceId:'legacy-trace'},{sessionId:'legacy-session',eventId:'legacy-event',sequence:1,observedAt:Date.now()});
  const segment=await J.makeSegment([event]);
  await new Promise((resolve,reject)=>{const tx=old.transaction(['segments','heads','meta'],'readwrite');tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);tx.objectStore('segments').add(segment);tx.objectStore('heads').put({sessionId:segment.sessionId,ordinal:segment.ordinal,hash:segment.hash,lastSequence:1});tx.objectStore('meta').put({id:'size',bytes:segment.bytes});});old.close();
  const db=await J.openJournal();checks.push(check(db.version===3,'v2 to v3 migration'));
  await H.backfillHistoryIndex(db,20);const found=await H.searchJournal(db,{dimension:'trace',value:'legacy-trace'});checks.push(check(found.rows.length===1&&found.rows[0].segment.hash===segment.hash,'legacy segment indexed without modifying bytes'));db.close();
  const R=await import('/src/data/observability/runtime.js');R.markProductionStartupSettled();const request=R.requestDiagnosticHistory;
  const before=await request('retention-get');const manifest=await request('archive-manifest');const exported=await request('archive-page',{manifest});
  checks.push(check(exported.done&&exported.summary.verified===1,'legacy journal exported through worker without write'));
  await request('verify-start');const lines=[JSON.stringify(manifest),...exported.text.trimEnd().split('\n')];await request('verify-chunk',{lines});const verified=await request('verify-finish');checks.push(check(verified.complete,'legacy archive verified without restore'));
  const after=await request('retention-get');checks.push(check(before.payloadBytes===after.payloadBytes,'legacy bytes unchanged'));
  R.submitReceipt(R.makeReceipt({moduleId:'sections',operation:'dataset-load',traceId:'fresh-trace',spanId:'fresh-span',outcome:'failed',usable:false,reasonCodes:['FEED-09']}));R.flushReceipts();
  let captured=false;for(let i=0;i<30;i++){await new Promise(resolve=>setTimeout(resolve,250));const data=await request('search',{dimension:'trace',value:'fresh-trace'});if(data.rows.length){captured=true;break;}}
  checks.push(check(captured,'actual worker retained observation in volatile history'));
  // Stress the actual worker in a controlled synthetic diagnostic workload.
  // The application remains nonblocking; no network or domain data mutations.
  const samples=[];
  const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  async function drain(){for(let i=0;i<180;i++){const s=R.getDispatchStatus();if(!s.queued&&!s.inFlight&&!s.unsettled&&s.storage)return s;R.flushReceipts();await sleep(250);}throw Error('Worker did not settle bounded workload');}
  const initial=await drain();await request('metrics-start');
  for(let batch=0;batch<15;batch++){
   const t=performance.now();
   for(let i=0;i<40;i++)R.submitReceipt(R.makeReceipt({moduleId:'diagnostics',operation:'stress-observation',scopeId:'synthetic',traceId:'stress-trace',spanId:'stress-'+batch+'-'+i,outcome:'success',usable:true}));
   samples.push(performance.now()-t);R.flushReceipts();await sleep(150);
  }
  const settled=await drain();
  const timing=await request('metrics-stop');
  checks.push(check(timing.receipts>=600&&timing.persisted===0&&timing.failed===0&&settled.totalDropped===initial.totalDropped&&settled.storage.retained>=600,'600 sustained receipts accepted in volatile history without durable writes'));
  const beforeBurst=R.getDispatchStatus();
  for(let i=0;i<800;i++)R.submitReceipt(R.makeReceipt({moduleId:'diagnostics',operation:'stress-overflow',scopeId:'synthetic',traceId:'overflow-trace',spanId:'overflow-'+i,outcome:'success',usable:true}));
  R.submitReceipt(R.makeReceipt({moduleId:'diagnostics',operation:'stress-critical',scopeId:'synthetic',traceId:'overflow-critical',spanId:'overflow-critical',outcome:'failed',usable:false,reasonCodes:['APP-02']}));
  const duringBurst=R.getDispatchStatus();R.flushReceipts();const afterBurst=await drain();
  checks.push(check(duringBurst.queued<=500&&afterBurst.totalDropped>beforeBurst.totalDropped,'burst backlog stays bounded and records loss'));
  const critical=await request('search',{dimension:'trace',value:'overflow-critical'});
  checks.push(check(critical.rows.length>0,'critical receipt survives ordinary-event overflow'));
  const gap=await request('search',{dimension:'operation',value:'journal-delivery'});
  checks.push(check(gap.rows.length>0,'explicit retained loss declaration'));
  const {scopeRoster}=await import('/src/data/observability/scopeRoster.js');
  const owner={},slot='custom-topic-browser-retirement';
  scopeRoster.update('following',[slot],owner);
  const topicReceipt=(trace,startedAt)=>R.makeReceipt({moduleId:'following',operation:'topic-lookup',scopeId:slot,traceId:trace,spanId:trace,startedAt,outcome:'failed',usable:false,reasonCodes:['FEED-09']});
  const firstTopic=topicReceipt('retirement-before',Date.now());
  R.submitReceipt(firstTopic);R.flushReceipts();await drain();
  async function waitProjection(predicate,label){
   for(let i=0;i<60;i++){if(predicate(R.getHealthProjection()))return;R.refreshHealthProjection();await sleep(250);}
   throw Error(label);
  }
  await waitProjection(p=>p?.operations?.some(row=>row.scopeId===slot),'Topic observation never reached live projection');
  scopeRoster.update('following',[],owner);
  await waitProjection(p=>!p?.operations?.some(row=>row.scopeId===slot)&&p?.scopeRetirement?.recent?.some(row=>row.scopeId===slot),'Removed scope was not reclaimed');
  const late=topicReceipt('retirement-late',firstTopic.observedAt);
  R.submitReceipt(late);R.flushReceipts();await drain();
  const scopeHistory=await request('search',{dimension:'scope',value:'following|'+slot});
  const traces=scopeHistory.rows.flatMap(row=>row.segment.events.filter(e=>e.scopeId===slot).map(e=>e.traceId));
  checks.push(check(traces.includes('retirement-before')&&traces.includes('retirement-late'),'Retired and delayed receipts remain searchable by exact scope in volatile history'));
  checks.push(check(!R.getHealthProjection()?.operations?.some(row=>row.scopeId===slot),'Delayed receipt does not recreate retired registry state'));
  // Real worker termination with explicit error notification is fault injection,
  // not a production service substitute. Preserve unresolved evidence on restart.
  const fault=R.makeReceipt({moduleId:'sections',operation:'restart-recovery',scopeId:'default',outcome:'failed',usable:false,reasonCodes:['FEED-01']});R.submitReceipt(fault);R.flushReceipts();await drain();
  await waitProjection(p=>p?.operations?.some(x=>x.incident?.id==='inc-'+fault.eventId),'Fault not observed before restart');
  const victim=window.__testWorkers.at(-1);if(!victim)throw Error('Native worker reference unavailable');victim.terminate();victim.dispatchEvent(new ErrorEvent('error',{message:'Controlled worker termination'}));
  R.submitReceipt(R.makeReceipt({moduleId:'diagnostics',operation:'restart-trigger',outcome:'success',usable:true}));
  await drain();await waitProjection(p=>p?.continuity?.recoveredLiveFaults>0&&p.operations.some(x=>x.incident?.id==='inc-'+fault.eventId),'Restart did not restore unresolved fault identity');
  checks.push(check(R.getDispatchStatus().workerRestarts>0,'Native worker termination and live-fault identity recovery'));
  scopeRoster.release('following',owner);
  R.setCaptureMode('off');const liveOnly=R.makeReceipt({moduleId:'application',operation:'route-render',scopeId:'main',stage:'render',traceId:'off-live-only',spanId:'off-live-only',outcome:'failed',usable:false,reasonCodes:['APP-02']});R.submitReceipt(liveOnly);R.flushReceipts();await drain();
  await waitProjection(p=>p?.operations?.some(row=>row.operation==='route-render'&&row.scopeId==='main'&&row.severity!=='healthy'),'Capture off hid live route failure');
  const notRecorded=await request('search',{dimension:'trace',value:'off-live-only'});checks.push(check(notRecorded.rows.length===0,'capture off retains live health without persisting the observation'));
  const legacyAfter=await request('retention-get');checks.push(check(legacyAfter.payloadBytes===before.payloadBytes,'new observations do not change legacy storage'));R.closeObservability();return {checks,dbVersion:3,stress:{timing,samples,afterBurst}};
 });
 // A second tab has its own volatile receipts; old journal is still readable,
 // but foreign browser observations do not become local or durable history.
 const second=await context.newPage();await second.goto(base+'/obs-browser-test');
 const crossTab=await second.evaluate(async()=>{
  const R=await import('/src/data/observability/runtime.js');R.markProductionStartupSettled();const request=R.requestDiagnosticHistory;
  const found=await request('search',{dimension:'trace',value:'fresh-trace'});if(found.rows.length)throw Error('Foreign volatile receipt leaked across tabs');
  const manifest=await request('archive-manifest');if(!manifest.heads.some(x=>x.sessionId==='legacy-session'))throw Error('Legacy migration history unavailable');
  R.closeObservability();return {foreignSessionIsolated:true,legacyReadOnly:true};
 });
 report.crossTab=crossTab;report.checks.push('cross-tab volatile isolation and read-only legacy access');
 // Concurrent real tabs: an actual acquisition lease in tab A must defer
 // ordinary worker transfers in B, then release them without dropping data.
 await page.bringToFront();await page.evaluate(async()=>{const R=await import('/src/data/observability/runtime.js');R.setCaptureMode('summary');R.markProductionStartupSettled();await R.requestDiagnosticHistory('storage-status');window.__testRelease=R.beginProductionActivity('peer-browser-test','acquisition');});
 await second.bringToFront();
 const protectedResult=await second.evaluate(async()=>{const R=await import('/src/data/observability/runtime.js');R.markProductionStartupSettled();const pause=ms=>new Promise(r=>setTimeout(r,ms));R.submitReceipt(R.makeReceipt({moduleId:'diagnostics',operation:'peer-protection',outcome:'success',usable:true,traceId:'peer-protection'}));for(let i=0;i<40&&!R.getDispatchStatus().peerNetwork;i++)await pause(250);const before=R.getDispatchStatus();if(!before.peerNetwork)throw Error('Native peer acquisition lease not received: '+JSON.stringify(before));R.flushReceipts();await pause(300);return {before,after:R.getDispatchStatus()};});
 console.log(JSON.stringify({peerProtection:protectedResult}));
 assert.ok(protectedResult.after.peerNetwork&&protectedResult.after.cpuAvailable===false&&protectedResult.before.queued>0&&protectedResult.after.queued>0,'Peer acquisition must defer ordinary transfer: '+JSON.stringify(protectedResult));
 await page.evaluate(()=>window.__testRelease?.());
 await second.evaluate(async()=>{const R=await import('/src/data/observability/runtime.js');for(let i=0;i<100;i++){R.flushReceipts();const s=R.getDispatchStatus();if(!s.queued&&!s.inFlight&&!s.unsettled){const q=await R.requestDiagnosticHistory('search',{dimension:'trace',value:'peer-protection'});if(q.rows.length){R.closeObservability();return;}}await new Promise(r=>setTimeout(r,250));}throw Error('Peer release did not resume retained observation');});
 report.checks.push('real concurrent-tab acquisition deferral and release');await page.evaluate(async()=>{(await import('/src/data/observability/runtime.js')).closeObservability();});await second.close();
 await mkdir('artifacts/observability',{recursive:true});await writeFile('artifacts/observability/browser-recovery.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));await context.close();
}finally{await browser?.close();server.kill();}
