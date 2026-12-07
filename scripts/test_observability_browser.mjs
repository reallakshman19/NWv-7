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
  const policy=await request('retention-set',{days:14,targetMiB:15,hardMiB:30});checks.push(check(policy.policy.days===14&&policy.policy.targetMiB===15,'worker persists retention configuration'));
  const manifest=await request('archive-manifest');const exported=await request('archive-page',{manifest});checks.push(check(exported.done&&exported.summary.verified===1,'worker verifies real retained journal'));
  const before=await request('retention-get');const beforeOperations=JSON.stringify(R.getHealthProjection()?.operations||[]);await request('verify-start',{restore:true});const lines=[JSON.stringify(manifest),...exported.text.trimEnd().split('\n')];await request('verify-chunk',{lines});const restored=await request('verify-finish');checks.push(check(restored.complete&&restored.recovery.restored===1,'verified historical restore'));
  const copy=await request('recovered-history',{dimension:'trace',value:'legacy-trace'});checks.push(check(copy.rows.length===1&&copy.rows[0].segment.hash===segment.hash,'restored segment original hash preserved'));
  const after=await request('retention-get');checks.push(check(before.payloadBytes===after.payloadBytes&&JSON.stringify(R.getHealthProjection()?.operations||[])===beforeOperations,'restore leaves live payload and health untouched'));
  await request('verify-start',{restore:true});await request('verify-chunk',{lines});await request('verify-cancel');const oldCopy=await request('recovered-history');checks.push(check(oldCopy.archive.archiveId===copy.archive.archiveId,'cancel preserves previous recovered copy'));
  R.submitReceipt(R.makeReceipt({moduleId:'sections',operation:'dataset-load',traceId:'fresh-trace',spanId:'fresh-span',outcome:'failed',usable:false,reasonCodes:['FEED-09']}));R.flushReceipts();
  let persisted=false;for(let i=0;i<90;i++){await new Promise(resolve=>setTimeout(resolve,500));const data=await request('search',{dimension:'trace',value:'fresh-trace'});if(data.rows.length){persisted=true;break;}}
  checks.push(check(persisted,'actual worker receipt persisted after restore'));
  // Stress the actual worker in a controlled synthetic diagnostic workload.
  // The application remains nonblocking; no network or domain data mutations.
  const samples=[];
  const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  async function drain(){for(let i=0;i<180;i++){const s=R.getDispatchStatus();if(!s.queued&&!s.inFlight&&!s.unsettled)return s;R.flushReceipts();await sleep(250);}throw Error('Worker did not settle bounded workload');}
  const initial=await drain();await request('metrics-start');
  for(let batch=0;batch<15;batch++){
   const t=performance.now();
   for(let i=0;i<40;i++)R.submitReceipt(R.makeReceipt({moduleId:'diagnostics',operation:'stress-observation',scopeId:'synthetic',traceId:'stress-trace',spanId:'stress-'+batch+'-'+i,outcome:'success',usable:true}));
   samples.push(performance.now()-t);R.flushReceipts();await sleep(150);
  }
  const settled=await drain();
  const timing=await request('metrics-stop');
  checks.push(check(timing.receipts>=600&&timing.persisted===600&&timing.failed===0&&settled.totalDropped===initial.totalDropped,'600 sustained receipts settled without loss'));
  const beforeBurst=R.getDispatchStatus();
  for(let i=0;i<800;i++)R.submitReceipt(R.makeReceipt({moduleId:'diagnostics',operation:'stress-overflow',scopeId:'synthetic',traceId:'overflow-trace',spanId:'overflow-'+i,outcome:'success',usable:true}));
  R.submitReceipt(R.makeReceipt({moduleId:'diagnostics',operation:'stress-critical',scopeId:'synthetic',traceId:'overflow-critical',spanId:'overflow-critical',outcome:'failed',usable:false,reasonCodes:['APP-02']}));
  const duringBurst=R.getDispatchStatus();R.flushReceipts();const afterBurst=await drain();
  checks.push(check(duringBurst.queued<=500&&afterBurst.totalDropped>beforeBurst.totalDropped,'burst backlog stays bounded and records loss'));
  const critical=await request('search',{dimension:'trace',value:'overflow-critical'});
  checks.push(check(critical.rows.length>0,'critical receipt survives ordinary-event overflow'));
  const gap=await request('search',{dimension:'operation',value:'journal-delivery'});
  checks.push(check(gap.rows.length>0,'explicit persisted loss declaration'));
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
  checks.push(check(traces.includes('retirement-before')&&traces.includes('retirement-late'),'Retired and delayed receipts remain searchable by exact scope'));
  checks.push(check(!R.getHealthProjection()?.operations?.some(row=>row.scopeId===slot),'Delayed receipt does not recreate retired registry state'));
  scopeRoster.release('following',owner);
  R.setCaptureMode('off');const liveOnly=R.makeReceipt({moduleId:'application',operation:'route-render',scopeId:'main',stage:'render',traceId:'off-live-only',spanId:'off-live-only',outcome:'failed',usable:false,reasonCodes:['APP-02']});R.submitReceipt(liveOnly);R.flushReceipts();await drain();
  await waitProjection(p=>p?.operations?.some(row=>row.operation==='route-render'&&row.scopeId==='main'&&row.severity!=='healthy'),'Capture off hid live route failure');
  const notRecorded=await request('search',{dimension:'trace',value:'off-live-only'});checks.push(check(notRecorded.rows.length===0,'capture off retains live health without persisting the observation'));
  R.closeObservability();return {checks,restored:restored.recovery.restored,dbVersion:3,stress:{timing,samples,afterBurst}};
 });
 assert.equal(report.checks.length,16);
 // Two real tabs, separate workers, one browser-origin IndexedDB. Foreign
 // persisted observations are searchable but cannot invent live tab health.
 const second=await context.newPage();await second.goto(base+'/obs-browser-test');
 const crossTab=await second.evaluate(async()=>{
  const R=await import('/src/data/observability/runtime.js');R.markProductionStartupSettled();const request=R.requestDiagnosticHistory;
  const found=await request('search',{dimension:'trace',value:'fresh-trace'});
  if(!found.rows.length)throw Error('Other tab committed receipt missing');
  if(R.getHealthProjection()?.operations?.some(x=>x.moduleId==='sections'))throw Error('Foreign committed data treated as live health');
  R.submitReceipt(R.makeReceipt({moduleId:'sections',operation:'dataset-load',traceId:'cross-tab-recovery',spanId:'cross-tab-recovery',outcome:'success',usable:true,producerTimestamp:Date.now(),coverage:'full'}));R.flushReceipts();
  for(let i=0;i<90;i++){await new Promise(r=>setTimeout(r,500));const data=await request('search',{dimension:'trace',value:'cross-tab-recovery'});if(data.rows.length){R.closeObservability();return {sharedRead:true,foreignLiveIsolation:true,secondWriter:true};}}
  throw Error('Second tab receipt not persisted');
 });
 const checkpoint=await page.evaluate(async()=>{const J=await import('/src/data/observability/journal.js');const db=await J.openJournal();try{return (await J.readIncidentCheckpoint(db)).find(x=>x.moduleId==='sections'&&x.operation==='dataset-load')?.state?.incident?.state;}finally{db.close();}});
 assert.equal(checkpoint,'recovered','shared incident checkpoint reflects second writer');report.crossTab={...crossTab,checkpoint};report.checks.push('two real tab workers share persisted incident recovery without importing foreign live state');await second.close();
 await mkdir('artifacts/observability',{recursive:true});await writeFile('artifacts/observability/browser-recovery.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));await context.close();
}finally{await browser?.close();server.kill();}
