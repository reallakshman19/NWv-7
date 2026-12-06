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
  const old=await new Promise((resolve,reject)=>{const req=indexedDB.open('NWv7_Observability',2);req.onerror=()=>reject(req.error);req.onupgradeneeded=()=>{
   const db=req.result,s=db.createObjectStore('segments',{keyPath:'id'});s.createIndex('createdAt','createdAt');s.createIndex('session',['sessionId','ordinal'],{unique:true});
   db.createObjectStore('heads',{keyPath:'sessionId'});db.createObjectStore('retention',{keyPath:'id'}).createIndex('createdAt','createdAt');db.createObjectStore('meta',{keyPath:'id'});db.createObjectStore('incidents',{keyPath:'id'}).createIndex('updatedAt','updatedAt');
   const h=db.createObjectStore('historyIndex',{keyPath:'id'});h.createIndex('keys','keys',{multiEntry:true});h.createIndex('createdAt','createdAt');db.createObjectStore('aggregates',{keyPath:'id'}).createIndex('bucketAt','bucketAt');
  };req.onsuccess=()=>resolve(req.result);});
  const event=C.normalizeReceipt({moduleId:'sections',operation:'dataset-load',outcome:'success',usable:true,traceId:'legacy-trace'},{sessionId:'legacy-session',eventId:'legacy-event',sequence:1,observedAt:Date.now()});
  const segment=await J.makeSegment([event]);
  await new Promise((resolve,reject)=>{const tx=old.transaction(['segments','heads','meta'],'readwrite');tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);tx.objectStore('segments').add(segment);tx.objectStore('heads').put({sessionId:segment.sessionId,ordinal:segment.ordinal,hash:segment.hash,lastSequence:1});tx.objectStore('meta').put({id:'size',bytes:segment.bytes});});old.close();
  const db=await J.openJournal();checks.push(check(db.version===3,'v2 to v3 migration'));
  await H.backfillHistoryIndex(db,20);const found=await H.searchJournal(db,{dimension:'trace',value:'legacy-trace'});checks.push(check(found.rows.length===1&&found.rows[0].segment.hash===segment.hash,'legacy segment indexed without modifying bytes'));db.close();
  const R=await import('/src/data/observability/runtime.js');const request=R.requestDiagnosticHistory;
  const policy=await request('retention-set',{days:14,targetMiB:15,hardMiB:30});checks.push(check(policy.policy.days===14&&policy.policy.targetMiB===15,'worker persists retention configuration'));
  const manifest=await request('archive-manifest');const exported=await request('archive-page',{manifest});checks.push(check(exported.done&&exported.summary.verified===1,'worker verifies real retained journal'));
  const before=await request('retention-get');const beforeOperations=JSON.stringify(R.getHealthProjection()?.operations||[]);await request('verify-start',{restore:true});const lines=[JSON.stringify(manifest),...exported.text.trimEnd().split('\n')];await request('verify-chunk',{lines});const restored=await request('verify-finish');checks.push(check(restored.complete&&restored.recovery.restored===1,'verified historical restore'));
  const copy=await request('recovered-history',{dimension:'trace',value:'legacy-trace'});checks.push(check(copy.rows.length===1&&copy.rows[0].segment.hash===segment.hash,'restored segment original hash preserved'));
  const after=await request('retention-get');checks.push(check(before.payloadBytes===after.payloadBytes&&JSON.stringify(R.getHealthProjection()?.operations||[])===beforeOperations,'restore leaves live payload and health untouched'));
  await request('verify-start',{restore:true});await request('verify-chunk',{lines});await request('verify-cancel');const oldCopy=await request('recovered-history');checks.push(check(oldCopy.archive.archiveId===copy.archive.archiveId,'cancel preserves previous recovered copy'));
  R.submitReceipt(R.makeReceipt({moduleId:'sections',operation:'dataset-load',traceId:'fresh-trace',spanId:'fresh-span',outcome:'failed',usable:false,reasonCodes:['FEED-09']}));R.flushReceipts();
  let persisted=false;for(let i=0;i<90;i++){await new Promise(resolve=>setTimeout(resolve,500));const data=await request('search',{dimension:'trace',value:'fresh-trace'});if(data.rows.length){persisted=true;break;}}
  checks.push(check(persisted,'actual worker receipt persisted after restore'));R.closeObservability();return {checks,restored:restored.recovery.restored,dbVersion:3};
 });
 assert.equal(report.checks.length,9);await mkdir('artifacts/observability',{recursive:true});await writeFile('artifacts/observability/browser-recovery.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));await context.close();
}finally{await browser?.close();server.kill();}
