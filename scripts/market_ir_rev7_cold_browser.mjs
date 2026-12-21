// Real static app, explicitly supplied retained MFapi response and independent oracle.
// Observe actual UI click/worker/DOM timing without replacing worker messages or data.
import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
const [out,historyFile,oracleFile]=process.argv.slice(2);
const oracle=JSON.parse(await fs.readFile(oracleFile,'utf8')),scheme=oracle.scheme.code;
const base=process.env.MARKET_BROWSER_URL||'http://127.0.0.1:4184/';
const comparison=process.env.MARKET_BROWSER_COMPARE_URL||null;
const browser=await chromium.launch({headless:true,executablePath:process.env.MARKET_BROWSER_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote']});
const records=[],errors=[];
const scope='Actual MFapi retained history, one new context per viewport; reload starts new document and worker with retained data. Same-date warm retry. Browser timing observer only, no mocked source.';
try{
 for(const [index,[name,width,height]] of [['desktop',1440,900],['mobile',390,844]].entries()){
  async function createPage(url){
  const ctx=await browser.newContext({viewport:{width,height},serviceWorkers:'block'});
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());return u.hostname==='127.0.0.1'||['blob:','data:'].includes(u.protocol)?r.continue():r.abort('blockedbyclient');});
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push({name,message:e.message}));
  page.setDefaultTimeout(15000);
  await page.addInitScript(()=>{
   const trace={click:null,send:null,response:null,dom:null,longTasks:[]};globalThis.__navTrace=trace;
   const native=Worker.prototype.postMessage;const seen=new WeakSet();
   Worker.prototype.postMessage=function(data,...rest){
    if(data?.kind==='amfi-query'){
     trace.send=performance.now();
     if(!seen.has(this)){seen.add(this);this.addEventListener('message',e=>{if(trace.send!==null&&trace.response===null&&e.data?.ok!==undefined)trace.response=performance.now();});}
    }
    return native.call(this,data,...rest);
   };
   document.addEventListener('click',e=>{if(e.target.closest('button')?.textContent.trim()==='Find local dated NAV'){trace.click=performance.now();trace.send=null;trace.response=null;trace.dom=null;}},true);
   new MutationObserver(()=>{if(trace.click!==null&&trace.dom===null&&trace.expected&&[...document.querySelectorAll('[role="status"]')].some(e=>e.textContent.includes(trace.expected.date)&&e.textContent.includes('₹'+trace.expected.nav)&&e.textContent.includes('Original SHA-256')))trace.dom=performance.now();}).observe(document,{subtree:true,childList:true,characterData:true});
   try{new PerformanceObserver(list=>{for(const e of list.getEntries())trace.longTasks.push(e.duration);}).observe({entryTypes:['longtask']});}catch{ /* unavailable */ }
  });
  const work=page.locator('details.market-data-workbench'),nav=page.locator('details:has(> summary:text("Local AMFI daily NAV archive"))');
  const open=async d=>{await d.waitFor();if(!await d.evaluate(e=>e.open))await d.locator('summary').first().click();};
  async function ready(){await open(work);await open(nav);}
  await page.goto(url+'#/markets',{waitUntil:'domcontentloaded'});await ready();
  await nav.getByText('0 local NAV reports',{exact:true}).waitFor();
  await nav.getByLabel('Import original MFapi history JSON').setInputFiles(historyFile);
  await nav.getByText(/SAVED · 3230 dated MFapi NAVs/).waitFor();
  await nav.getByRole('table',{name:'AMFI local source receipts'}).getByText(/MFapi history/).waitFor();
  async function query(record){
   await nav.getByLabel('NAV report source').selectOption('MFAPI_HISTORY_LOCAL');
   await nav.getByLabel('Exact AMFI scheme code').fill(scheme);
   await nav.getByLabel('NAV observation date').fill('');await nav.getByLabel('NAV observation date').fill(record.date);
   await page.evaluate(r=>{Object.assign(globalThis.__navTrace,{click:null,send:null,response:null,dom:null,expected:r});},record);
   const t=performance.now();await nav.getByRole('button',{name:'Find local dated NAV'}).click();
   const clickWall=performance.now()-t;
   const status=nav.getByRole('status').filter({hasText:record.date}).filter({hasText:'₹'+record.nav});
   await status.waitFor();assert.ok((await status.innerText()).includes('Original SHA-256'));
   const wall=performance.now()-t;
   const x=await page.evaluate(()=>globalThis.__navTrace);
   assert.ok(x.click!==null&&x.send!==null&&x.response!==null&&x.dom!==null,JSON.stringify(x));
   assert.ok(x.dom>=x.click&&x.response>=x.send);
   return {wallMs:wall,automationClickMs:clickWall,eventToDOMMs:x.dom-x.click,clickToPostMs:x.send-x.click,workerRoundTripMs:x.response-x.send,replyToDOMMs:x.dom-x.response,mainLongTasks:x.longTasks.length};
  }
  async function measure(record,i){
   const t=performance.now();await page.reload({waitUntil:'domcontentloaded'});await ready();await nav.getByRole('table',{name:'AMFI local source receipts'}).getByText(/MFapi history/).waitFor();
   const reloadReadyMs=performance.now()-t;
   const first=await query(record),repeat=await query(record);
   return {viewport:name,index:i,date:record.date,reloadReadyMs,first,repeat,matched:true};
  }
  return {ctx,measure};
  }
  const dates=oracle.historyQueries.slice(index*30,index*30+(comparison?6:30));
  const a=await createPage(base),b=comparison?await createPage(comparison):null;
  try{
   for(const [i,record] of dates.entries()){
    if(b){
     // Alternate order under the same Chromium process; separate origin and DB.
     let baseline,candidate;
     if(i%2===0){baseline=await a.measure(record,i);candidate=await b.measure(record,i);}
     else{candidate=await b.measure(record,i);baseline=await a.measure(record,i);}
     records.push({viewport:name,index:i,date:record.date,baseline,candidate});
     console.log(name,i+1,JSON.stringify({baseline:baseline.first.eventToDOMMs,candidate:candidate.first.eventToDOMMs}));
    }else{
     const sample=await a.measure(record,i);records.push(sample);
     if((i+1)%5===0)console.log(name,i+1,JSON.stringify(sample.first));
    }
   }
  }finally{await a.ctx.close();if(b)await b.ctx.close();}
 }
 assert.equal(errors.length,0);
 assert.equal(records.length,comparison?12:60);
}finally{await browser.close();await fs.writeFile(out,JSON.stringify({scope:comparison?'12 interleaved paired comparisons, distinct origins and isolated contexts, same Chromium process and actual retained MFapi data. '+scope:scope,records,errors},null,2));}
