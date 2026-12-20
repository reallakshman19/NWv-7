import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const [dir,raw,old]=process.argv.slice(2),o=JSON.parse(await fs.readFile(path.join(dir,'oracle-private.json'))),url=process.env.MARKET_BROWSER_URL||'http://127.0.0.1:5182/';
const browser=await chromium.launch({headless:true,executablePath:process.env.MARKET_BROWSER_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote'],...(process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY,bypass:'127.0.0.1,localhost'}}:{})});
const ctx=await browser.newContext({viewport:{width:1420,height:900},serviceWorkers:'block',ignoreHTTPSErrors:true});
const page=await ctx.newPage();page.setDefaultTimeout(20000);
const out={checks:[],historyTimings:[],catalogueTimings:[],errors:[]};
page.on('pageerror',e=>out.errors.push(e.message));
const save=()=>fs.writeFile(path.join(dir,'browser-results.json'),JSON.stringify(out,null,2));
async function check(label,fn){console.log('START',label);try{out.checks.push({label,pass:true,detail:await fn()});console.log('PASS',label);}catch(e){out.checks.push({label,pass:false,detail:e.message.slice(0,1800)});console.log('FAIL',label,e.message.slice(0,500));await page.screenshot({path:path.join(dir,'failure-'+out.checks.length+'.png')}).catch(()=>{});}await save();}
const work=page.locator('.market-data-workbench'),panel=work.locator('details:has(> summary:text("Local daily report database (ZIP / CSV)"))'),manage=work.locator('details:has(> summary:text("Manage local catalogue"))');
const open=async el=>{await el.waitFor();if(!await el.evaluate(n=>n.open))await el.locator(':scope > summary').click();};
async function market(){await page.goto(url+'#/markets',{waitUntil:'domcontentloaded'});}
async function query(key){await panel.getByLabel('Research exact instrument').fill(key);await panel.getByRole('button',{name:'Load observed daily history'}).click();await page.waitForFunction(k=>Array.from(document.querySelectorAll('select[aria-label="Exact listing"] option')).some(n=>n.textContent.startsWith(k+' ·')),key);}
async function photo(name,el){await el.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(dir,name+'.png')});}
const ids=o.histories.map(h=>h.key),first=o.histories[0],bse=o.histories.find(h=>h.key.startsWith('BSE:'));
const m='/src/market/features/eod/eodStore.js';
async function read(key,scan=false){return page.evaluate(async({m,key,scan})=>{const mod=await import(m);return (scan?mod.querySeriesScan:mod.querySeries)(key);},{m,key,scan});}
function projection(series,expected){return series.map(s=>({id:s.id,bars:s.bars.map(row=>Object.fromEntries(Object.keys(expected.series[0].bars[0]).map(k=>[k,row[k]])))})).sort((a,b)=>a.id.localeCompare(b.id));}
function equalOracle(series,expected){assert.deepEqual(projection(series,expected),[...expected.series].sort((a,b)=>a.id.localeCompare(b.id)));}
async function status(){return page.evaluate(async m=>(await import(m)).historyIndexStatus(),m);}
async function receipts(){return page.evaluate(async m=>(await import(m)).listSessions(),m);}
async function maintain(){return page.evaluate(async m=>(await import(m)).maintainHistoryIndex(),m);}
const filePaths=(await fs.readdir(path.join(raw,'local-intake-real'))).sort().map(f=>path.resolve(raw,'local-intake-real',f));
async function importOriginal(files,legacy=false,mode='normal'){
 await page.evaluate(()=>{document.getElementById('benchfile')?.remove();const i=document.createElement('input');i.id='benchfile';i.type='file';i.multiple=true;document.body.append(i);});
 await page.locator('#benchfile').setInputFiles(files);
 return page.evaluate(async({m,legacy,mode})=>{
   const db=await import(legacy?'/artifacts/market-benchmark/eodStore-v1.mjs':m);
   const {decodeBhavcopyFile}=await import('/src/market/features/eod/bhavcopyZip.js'),{parseEodSession}=await import('/src/market/features/eod/eodSession.js');
   const files=[...document.getElementById('benchfile').files],out=[];
   for(let file of files){try{
     if(mode==='changed')file=new File([await file.arrayBuffer(),'\n'],file.name);
     if(mode==='corrupt'){const v=new Uint8Array(await file.arrayBuffer());v[100]^=127;file=new File([v],file.name);}
     const venue=file.name.includes('_BSE_')?'BSE':'NSE',d=await decodeBhavcopyFile(file);
     const s=parseEodSession(d,{venue:mode==='wrongVenue'?(venue==='NSE'?'BSE':'NSE'):venue});const result=await db.commitSession(s);
     out.push({state:result.state,id:s.id,digest:s.digest,accepted:s.accepted});
   }catch(e){out.push({state:'REJECTED',error:e.message});}}
   document.getElementById('benchfile').remove();return out;
 },{m,legacy,mode});
}
async function damage(key,which){return page.evaluate(async({key,which})=>{
 const {bucketNumber,bucketPrefix}=await import('/src/market/features/eod/eodIndex.js');
 const req=q=>new Promise((r,j)=>{q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error);});
 const db=await req(indexedDB.open('nw-market-eod-sessions'));
 const tx=db.transaction(['historyBuckets','historyIndexState'],'readwrite'),s=tx.objectStore('historyBuckets'),p=bucketPrefix(key.split(':')[0],bucketNumber(key));
 const buckets=await req(s.getAll(IDBKeyRange.bound(p,p+'\uffff'))),b=buckets.find(b=>b.rows.some(r=>r.key===key));
 if(!b)throw Error('No actual bucket');if(which==='delete')s.delete(b.id);else{if(which==='payload'){b.rows.find(r=>r.key===key).close+=1;}else b.digest='diagnostic-invalid-digest';s.put(b);}
 await new Promise((r,j)=>{tx.oncomplete=r;tx.onerror=j;tx.onabort=j;});db.close();return b.sessionId;
},{key,which});}
async function master(){return page.evaluate(async()=>{const {getIdbCache}=await import('/src/services/indexedDbCache.js');return getIdbCache('market-instrument-master-v1');});}
try{
 // A plain same-origin page prevents candidate UI from opening v2 before legacy seeding.
 await page.goto(url+'@vite/client',{waitUntil:'domcontentloaded'});
 await check('V1 actual original intake and independent 64 source digests/counts',async()=>{
  const r=await importOriginal(filePaths,true);assert.equal(r.length,64);assert.equal(r.filter(v=>v.state==='SAVED').length,64);
  for(const s of o.sessions){const a=r.find(v=>v.id===s.venue+'|'+s.date);assert.equal(a.digest,s.sha256);assert.equal(a.accepted,s.accepted);}
  return {sessions:r.length,observations:r.reduce((a,b)=>a+b.accepted,0),digests:r.length};
 });
 await check('V1 original history oracle',async()=>{const s=await page.evaluate(async key=>(await import('/artifacts/market-benchmark/eodStore-v1.mjs')).querySeries(key),first.key);equalOracle(s,first);return s.reduce((n,v)=>n+v.bars.length,0);});
 await check('V2 upgrade leaves all originals queryable before backfill',async()=>{const s=await status();assert.equal(s.total,64);assert.equal(s.ready,0);equalOracle(await read(first.key),first);return s;});
 await check('Background repair interruption by real browser reload',async()=>{
  await page.evaluate(m=>{void import(m).then(mod=>mod.maintainHistoryIndex());},m);
  await page.waitForFunction(async m=>{const s=await (await import(m)).historyIndexStatus();return s.ready>0&&s.ready<s.total;},m,{polling:50});
  const partial=await status();await page.reload({waitUntil:'domcontentloaded'});const resumed=await status();assert.ok(resumed.ready>0&&resumed.ready<64);equalOracle(await read(first.key),first);return {partial,resumed};
 });
 await check('Resumed backfill 64/64, all canonical receipts unchanged',async()=>{const t=performance.now();const indexed=await maintain();const s=await status();assert.equal(s.ready,64);const r=await receipts();for(const e of o.sessions){const a=r.find(v=>v.id===e.venue+'|'+e.date);assert.equal(a.digest,e.sha256);assert.equal(a.accepted,e.accepted);}return {indexed,resumeMs:performance.now()-t,...s};});
 await check('60 paired candidate vs canonical scans and independent exact OHLCV',async()=>{
  let matched=0,bars=0;for(const [i,h] of o.histories.entries()){
   const r=await page.evaluate(async({m,key,i})=>{const mod=await import(m);let scan,index,scanMs,indexMs;for(const mode of i%2?['index','scan']:['scan','index']){const t=performance.now();const result=await (mode==='scan'?mod.querySeriesScan:mod.querySeries)(key);const ms=performance.now()-t;if(mode==='scan'){scan=result;scanMs=ms;}else{index=result;indexMs=ms;}}return {scan,index,scanMs,indexMs};},{m,key:h.key,i});
   assert.deepEqual(r.index,r.scan);equalOracle(r.index,h);matched++;bars+=r.index.reduce((n,v)=>n+v.bars.length,0);out.historyTimings.push({venue:h.key.split(':')[0],scanMs:r.scanMs,indexMs:r.indexMs});}
  return {matched,bars};
 });
 await check('Missing derived bucket falls back to actual original',async()=>{const id=await damage(first.key,'delete');equalOracle(await read(first.key),first);await maintain();assert.equal((await status()).ready,64);return id.split('|')[0]+' shard repaired';});
 await check('Derived digest corruption falls back to actual original',async()=>{await damage(first.key,'digest');equalOracle(await read(first.key),first);await maintain();assert.equal((await status()).ready,64);return 'repaired';});
 await check('Same-count numeric payload corruption detected and repaired',async()=>{await damage(first.key,'payload');equalOracle(await read(first.key),first);await maintain();assert.equal((await status()).ready,64);return 'actual altered derived close rejected';});
 const bf=filePaths.filter(p=>p.includes('_BSE_')).at(-1),nf=filePaths.filter(p=>p.includes('_NSE_')).at(-1);
 await check('Actual replay idempotent',async()=>{assert.equal((await importOriginal([bf]))[0].state,'IDENTICAL');assert.equal((await status()).total,64);});
 await check('Altered identical-date source bytes rejected',async()=>{assert.equal((await importOriginal([bf],false,'changed'))[0].state,'CONFLICT');assert.equal((await status()).total,64);});
 await check('Wrong exchange and corrupt ZIP rejected',async()=>{assert.equal((await importOriginal([nf],false,'wrongVenue'))[0].state,'REJECTED');assert.equal((await importOriginal([nf],false,'corrupt'))[0].state,'REJECTED');assert.equal((await status()).total,64);});
 await check('Delete actual session and restore original atomically',async()=>{const h=bse,latest=o.sessions.filter(s=>s.venue==='BSE').at(-1);const id='BSE|'+latest.date;
  await page.evaluate(async({m,id})=>(await import(m)).deleteSession(id),{m,id});assert.equal((await status()).total,63);assert.ok((await read(h.key)).flatMap(s=>s.bars).every(b=>b.date!==latest.date));assert.equal((await importOriginal([bf]))[0].state,'SAVED');equalOracle(await read(h.key),h);assert.equal((await status()).ready,64);});
 await check('Unknown exact key and same symbol across venues',async()=>{assert.deepEqual(await read('NSE:NO-UNKNOWN-KEY-2000'),[]);equalOracle(await read(bse.key),bse);assert.ok((await read(first.key)).every(s=>s.key===first.key));});
 await check('Repeated maintenance does not rewrite qualified receipts',async()=>{assert.equal(await maintain(),0);assert.equal((await status()).ready,64);});
 await market();await open(work);await open(panel);
 await check('UI original session receipts and ready index',async()=>{await panel.getByText(/64\/64 sessions indexed/).waitFor();await photo('desktop-index-ready',panel.getByLabel('Local history index'));return '64/64';});
 await check('Desktop and mobile, six retained identities × online/offline/reload',async()=>{
  let journeys=0;const ks=[...ids.slice(0,5),bse.key];for(const [i,key] of ks.entries()){
   await ctx.setOffline(false);await page.setViewportSize({width:i%2?390:1420,height:900});await page.reload({waitUntil:'domcontentloaded'});await open(work);await open(panel);await panel.getByText(/64\/64 sessions indexed/).waitFor();await query(key);journeys++;
   await ctx.setOffline(true);try{await query(key);assert.match(await panel.innerText(),/not live/);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+3));journeys++;if(i===5)await photo('mobile-retained-history',panel.getByLabel('Exact listing'));}finally{await ctx.setOffline(false);}
  }return journeys;});
 await page.setViewportSize({width:1420,height:900});await open(manage);
 await check('Actual source directory imports through UI and dated report identities',async()=>{
   for(const [venue,file,source] of [['NSE','EQUITY_L.csv',path.join(old,'raw/nse-archive.body')],['NSE','eq_etfseclist.csv',path.join(raw,'raw/nse-etf-archive.body')],['NSE changes','symbolchange.csv',path.join(raw,'raw/nse-symbolchange-archive.body')],['NSE changes','namechange.csv',path.join(raw,'raw/nse-namechange-archive.body')],['AMFI','NAVAll.txt',path.join(old,'raw/amfi-official.body')]]){
    await manage.getByLabel('Catalogue source').selectOption(venue);await manage.getByLabel('Import catalogue').setInputFiles({name:file,mimeType:'text/csv',buffer:await fs.readFile(source)});await page.waitForFunction(()=>!document.querySelector('input[aria-label="Import catalogue"]').disabled,null,{timeout:60000});
   }
   for(const v of ['BSE','NSE']){await panel.getByLabel('Report exchange').selectOption(v);await panel.getByRole('button',{name:'Add latest report identities to catalogue'}).click();await panel.getByText(new RegExp('observed '+v+' identities submitted')).waitFor({timeout:60000});}
   const a=await master();assert.equal(Object.keys(a.inventories).length,5);return {records:a.records.length,profiles:Object.keys(a.inventories)};
 });
 await check('Five denominators, 1000 independently sampled exact source claims',async()=>{
  const a=await master();assert.ok(a);
  const normalize=v=>JSON.stringify({key:v.key,series:v.series??null,securityId:v.securityId??null,isins:[...v.isins].sort()});
  for(const [p,e] of Object.entries(o.profiles)){const s=a.inventories[p];assert.equal(s.claims.length,e.eligible,p);assert.equal(s.uniqueKeys,e.uniqueKeys,p);}
  const sets=Object.fromEntries(Object.entries(a.inventories).map(([p,s])=>[p,new Set(s.claims.map(normalize))]));
  let matches=0;const detail={};for(const r of o.samples){if(sets[r.profile].has(normalize(r)))matches++;else detail[r.profile]=(detail[r.profile]??0)+1;}
  out.catalogueCoverage=await page.evaluate(async()=>{const {getIdbCache}=await import('/src/services/indexedDbCache.js'),{reconcileSourceInventories}=await import('/src/market/features/catalog/catalogSourceInventory.js');const a=await getIdbCache('market-instrument-master-v1');return reconcileSourceInventories(a.records,a.conflicts,a.inventories);});
  out.identitySamples={total:o.samples.length,matches,mismatches:detail};assert.equal(matches,1000);for(const s of out.catalogueCoverage)assert.equal(s.eligible,s.matched+s.codeOnly+s.ambiguous+s.conflict+s.missing);
  return out.identitySamples;
 });
 await check('50 original rename records and 50 adverse actual-source ISIN mismatch cases',async()=>{
  const result=await page.evaluate(async({rename,samples})=>{const {getIdbCache}=await import('/src/services/indexedDbCache.js'),{mergeMaster,EMPTY_MASTER}=await import('/src/market/features/catalog/instrumentMaster.js');const a=await getIdbCache('market-instrument-master-v1');let found=0,linked=0,safe=0,conflicts=0;
   for(const e of rename){const c=a.changes.find(v=>v.id===e.id);if(!c)continue;found++;const rows=a.records.filter(r=>r.key===e.key);if(c.linked){linked++;if(rows.length===1&&rows[0].listingChanges?.some(v=>v.id===c.id))safe++;}else if(rows.length!==1||!rows[0]?.listingChanges?.some(v=>v.id===c.id))safe++;}
   const eligible=a.records.filter(r=>r.venue==='NSE'&&r.isins.length===1);for(let i=0;i<50;i++){const r=eligible[i],other=eligible.find((s,j)=>j>i&&s.isins[0]!==r.isins[0]);const changed={...r,isins:other.isins};const prior={...EMPTY_MASTER,records:[r]};const result=mergeMaster(prior,{records:[changed],rejected:[],received:1},{kind:'import',checkedAt:r.checkedAt});if(result.conflicts.length===1&&result.records[0].isins[0]===r.isins[0])conflicts++;}
   return {found,linked,safe,conflicts};},{rename:o.rename,samples:o.samples});
  assert.equal(result.found,50);assert.equal(result.safe,50);assert.equal(result.conflicts,50);return result;
 });
 await check('Actual source snapshot retained on empty/older import; scoped totals reconcile',async()=>{
  const r=await page.evaluate(async()=>{const {getIdbCache}=await import('/src/services/indexedDbCache.js'),{mergeMaster}=await import('/src/market/features/catalog/instrumentMaster.js');const a=await getIdbCache('market-instrument-master-v1'),p=a.inventories.NSE_EQUITY,actual=a.records.find(r=>r.key===p.claims[0].key&&r.series===p.claims[0].series),older={...actual,checkedAt:'2000-01-01T00:00:00Z'},receipt={kind:'import',profile:'NSE_EQUITY',checkedAt:'2000-01-01T00:00:00Z'};const empty=mergeMaster(a,{records:[],received:0,rejected:[]},receipt),stale=mergeMaster(a,{records:[older],received:1,rejected:[]},receipt);return {empty:empty.inventories.NSE_EQUITY.claims.length===p.claims.length,older:stale.inventories.NSE_EQUITY.claims.length===p.claims.length};});assert.ok(r.empty&&r.older);return r;
 });
 await check('60 paired search timings and exact result parity using actual catalogue',async()=>{
  const result=await page.evaluate(async samples=>{const {getIdbCache}=await import('/src/services/indexedDbCache.js'),{buildMasterSearch}=await import('/src/market/features/catalog/instrumentMaster.js');const a=await getIdbCache('market-instrument-master-v1'),index=buildMasterSearch(a.records);const entries=a.records.map(r=>({r,text:[r.id,r.code,r.name,r.venue,r.ticker,r.assetClass,r.underlying,...r.isins,...r.aliases].join(' ').toLowerCase()}));const out=[];
   for(const [i,s] of samples.entries()){const q=s.key.toLowerCase(),t=performance.now();const run=()=>entries.filter(e=>e.text.includes(q)).sort((a,b)=>Number([b.r.id,b.r.key,b.r.code,...b.r.isins].some(v=>v.toLowerCase()===q))-Number([a.r.id,a.r.key,a.r.code,...a.r.isins].some(v=>v.toLowerCase()===q))).slice(0,30).map(e=>e.r.id);let baseline,indexed,scanMs,indexMs;
    for(const mode of i%2?['index','scan']:['scan','index']){const start=performance.now();if(mode==='scan'){baseline=run();scanMs=performance.now()-start;}else{indexed=index(s.key).map(r=>r.id);indexMs=performance.now()-start;}}
    out.push({scanMs,indexMs,equal:JSON.stringify(baseline)===JSON.stringify(indexed),exact:indexed.some(v=>v.startsWith(s.key))});}return out;
  },o.samples.filter((_,i)=>i%16===0).slice(0,60));out.catalogueTimings=result;assert.equal(result.filter(v=>v.equal&&v.exact).length,60);return '60/60 search parity';
 });
 await check('60 actual UI input-to-ready timings, 30 desktop + 30 mobile',async()=>{
  const samples=o.samples.filter((_,i)=>i%16===0).slice(0,60),timings=[];
  for(const [i,s] of samples.entries()){
   if(i===30)await page.setViewportSize({width:390,height:844});
   const t=performance.now();await work.getByLabel('Search instruments').fill(s.key);
   await page.waitForFunction(k=>document.querySelector('.market-data-results')?.textContent.includes(k),s.key);timings.push({viewport:i<30?'desktop':'mobile',ms:performance.now()-t});
  }
  out.uiSearchTimings=timings;return {total:timings.length};
 });
 await page.setViewportSize({width:1420,height:900});
 await check('UI scope and coverage labels (desktop and mobile)',async()=>{const coverage=work.locator('details:has(> summary:text("Source-file coverage"))');await open(coverage);await coverage.getByRole('table',{name:'Source file coverage'}).waitFor();assert.equal(await coverage.locator('tbody tr').count(),5);assert.match(await coverage.innerText(),/BSE complete catalogue denominator: unknown/);await photo('desktop-source-file-coverage',coverage.locator('summary'));await page.setViewportSize({width:390,height:844});await photo('mobile-source-file-coverage',coverage.locator('summary'));assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+3));});
}finally{await save();await browser.close();}
if(out.checks.some(r=>!r.pass)||out.errors.length)process.exitCode=1;
