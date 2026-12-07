// Compare compiled applications on the same runner, with identical viewport,
// route sequence, CPU throttle and external-request policy. Not a runtime gate.
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {performance} from 'node:perf_hooks';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {collectCpuProfile} from './insight_cpu_profile.mjs';
const profileMode=process.argv.includes('--profile');
const output=profileMode?'artifacts/observability/cpu-profile':'artifacts/observability';
if(process.platform==='win32')assert.equal(path.parse(process.cwd()).root.toLowerCase(),'d:\\','Browser workspace must be D:');
const baseline=path.resolve(process.argv[2]||'../baseline');
const widthFilter=Number(process.argv[3])||null;
const viewports=[{width:1366,height:900},{width:390,height:844}].filter(v=>!widthFilter||v.width===widthFilter);
assert.ok(viewports.length,'Unsupported viewport');
const selectedRep=process.argv[4]===undefined?null:Number(process.argv[4]);
const repetitions=selectedRep===null?[0,1,2]:[selectedRep];
assert.ok(repetitions.every(rep=>Number.isInteger(rep)&&rep>=0&&rep<3),'Invalid repetition');
const runs=[{mode:'baseline',cwd:baseline,dist:'dist',port:4210},...['off','summary','detailed','full'].map((mode,i)=>({mode,cwd:process.cwd(),dist:'dist-obs-'+mode,port:4211+i}))].filter(x=>!profileMode||['baseline','summary'].includes(x.mode)).map(x=>profileMode?{...x,dist:x.dist+'-profile'}:x);
const expected=viewports.length*runs.length*repetitions.length;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const routes=['/','/weather','/up-ahead','/markets','/insight',...profileMode?[]:['/newspaper','/following','/my-planner','/settings','/refresh','/tech-social','/more']];
const servers=[];
let browser;
const results=[];
const fixtureRoot=path.resolve(baseline,'public');
const fixtureCache=new Map();
async function frozenFixture(pathname){
 if(!/^\/(?:data|newsdata)\/[^?#]+\.json$/.test(pathname))return undefined;
 const file=path.resolve(fixtureRoot,'.'+pathname);
 if(!file.startsWith(fixtureRoot+path.sep))return null;
 if(!fixtureCache.has(file))fixtureCache.set(file,readFile(file).catch(()=>null));
 return fixtureCache.get(file);
}
await mkdir(output,{recursive:true});
const savePartial=()=>writeFile(output+'/partial.json',JSON.stringify({completed:results.length,expected,results},null,2));
async function start(spec){
 const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',String(spec.port),'--strictPort','--base','/','--outDir',spec.dist],{cwd:spec.cwd,stdio:'ignore'});
 servers.push(server);
 const url='http://127.0.0.1:'+spec.port;
 for(let i=0;i<120;i++){try{if((await fetch(url)).ok)return url;}catch{}await delay(250);}
 throw Error('Preview unavailable: '+spec.mode);
}
const median=arr=>{const s=arr.filter(Number.isFinite).sort((a,b)=>a-b);return s.length?s[Math.floor(s.length/2)]:null;};
try{
 for(const spec of runs)spec.url=await start(spec);
 browser=await chromium.launch({headless:true});
 for(const viewport of viewports){
  for(const rep of repetitions){
   // Alternate order to reduce warm-run bias.
   const order=rep%2?[...runs].reverse():runs;
   for(const spec of order){
    const context=await browser.newContext({viewport,serviceWorkers:'block'});
    let local=0,external=0,dataRequests=0;const errors=[];
    await context.route('**/*',async route=>{const url=route.request().url();if(url.startsWith(spec.url+'/')){local++;if(/\/(data|newsdata)\/|\.json(?:\?|$)/.test(url))dataRequests++;const fixture=await frozenFixture(new URL(url).pathname);if(fixture!==undefined)return fixture?route.fulfill({status:200,contentType:'application/json',body:fixture}):route.fulfill({status:404,body:'Frozen fixture unavailable'});return route.continue();}external++;return route.abort();});
    await context.addInitScript(()=>{window.__obsBenchLong=[];window.__obsBenchShell=null;const mark=()=>{if(window.__obsBenchShell===null&&document.querySelector('nav.bottom-nav')){window.__obsBenchShell=performance.now();observer.disconnect();}};const observer=new MutationObserver(mark);observer.observe(document,{childList:true,subtree:true});try{new PerformanceObserver(list=>{for(const e of list.getEntries())if(window.__obsBenchLong.length<5000)window.__obsBenchLong.push({start:e.startTime,duration:e.duration});}).observe({type:'longtask',buffered:true});}catch{}});
    // Benchmark-only numeric message measurements, no payload retention.
    await context.addInitScript(()=>{
      const NativeWorker=window.Worker,workers=[];
      window.__obsBenchWorkers=workers;
      if(!NativeWorker)return;
      window.Worker=class extends NativeWorker {
        constructor(...args){
          super(...args);
          const send=super.postMessage.bind(this),row={sent:{},received:{},projectionRows:0,receiptCount:0,metrics:null,measured:false,createdAt:performance.now(),firstAppendAt:null,firstProjectionAt:null};
          workers.push(row);
          this.addEventListener('message',({data})=>{
            const type=data?.type||'other';row.received[type]=(row.received[type]||0)+1;
            if(type==='projection'){row.firstProjectionAt??=performance.now();row.projectionRows+=data.projection?.operations?.length||0;}
            if(type==='history-response'&&data.requestId==='benchmark-metrics-read')row.metrics=data.value;
          });
          this.postMessage=(data,...rest)=>{
            const type=data?.type||'other';row.sent[type]=(row.sent[type]||0)+1;
            if(type==='append'){
              row.firstAppendAt??=performance.now();row.receiptCount+=data.events?.length||0;
              if(!row.measured){row.measured=true;send({type:'history-request',requestId:'benchmark-metrics-start',action:'metrics-start'});}
            }
            return send(data,...rest);
          };
          row.read=()=>{if(row.measured)send({type:'history-request',requestId:'benchmark-metrics-read',action:'metrics-read'});};
        }
      };
    });
    const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));const cdp=await context.newCDPSession(page);
    await cdp.send('Performance.enable');await cdp.send('Emulation.setCPUThrottlingRate',{rate:viewport.width<500?4:1});
    if(profileMode){await cdp.send('Profiler.enable');await cdp.send('Profiler.setSamplingInterval',{interval:1000});await cdp.send('Profiler.start');}
    const startAt=performance.now();
    try {
     await page.goto(spec.url+'/#/',{waitUntil:'domcontentloaded',timeout:90000});
     await page.locator('nav.bottom-nav').waitFor({state:'visible',timeout:90000});
    } catch(error) {
     results.push({mode:spec.mode,viewport,rep,startupMs:null,startupFailure:String(error),nav:[],errors:[...errors,'Startup failure'],local,external,dataRequests});
     if(profileMode)await collectCpuProfile(cdp,spec,'startup-failed',output);
     await savePartial();await context.close();continue;
    }
    const startupMs=performance.now()-startAt,nav=[];
    const startupMetrics=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
    const startupNavigation=await page.evaluate(()=>performance.getEntriesByType('navigation').map(x=>({responseEnd:x.responseEnd,domInteractive:x.domInteractive,domContentLoaded:x.domContentLoadedEventEnd,load:x.loadEventEnd})));
    const startupAttribution=await page.evaluate(()=>({shellAttachedAt:window.__obsBenchShell,observedAt:performance.now(),workers:(window.__obsBenchWorkers||[]).map(({createdAt,firstAppendAt,firstProjectionAt})=>({createdAt,firstAppendAt,firstProjectionAt})),resources:performance.getEntriesByType('resource').slice(0,120).map(e=>({type:e.initiatorType,start:e.startTime,end:e.responseEnd,duration:e.duration,bytes:e.transferSize})),longTasks:[...(window.__obsBenchLong||[])]}));
    if(profileMode)await collectCpuProfile(cdp,spec,'startup',output);
    for(const route of routes.slice(1)){
     const routeStart=await page.evaluate(()=>performance.now()).catch(()=>null);
     const beforeRoute=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
     if(profileMode&&route==='/insight')await cdp.send('Profiler.start');
     const t=performance.now();
     try{
      await page.goto(spec.url+'/#'+route,{waitUntil:'commit',timeout:90000});
      // Match the intended router link, not the first active link. A mobile
      // layout may contain more than one active marker. Hash alone is not proof.
      await page.locator('nav.bottom-nav a.bottom-nav__item[href="#'+route+'"]').and(page.locator('.active, [aria-current="page"]')).waitFor({state:'attached',timeout:90000});
      assert.equal(new URL(page.url()).hash,'#'+route);
      const shellMs=performance.now()-t;
       let mountMs=null,readyMs=null,readiness=null,content=null;
       if(route==='/newspaper'||route==='/insight'||route==='/more'){
         const selector=route==='/newspaper'?'.mode-newspaper':route==='/insight'?'.modern-container':'.page-container .dashboard-grid';
         await page.locator(selector).first().waitFor({state:'visible',timeout:90000});
         mountMs=performance.now()-t;
         if(route!=='/more'){
           try{
             await page.waitForFunction(route=>{
               if(route==='/newspaper')return !!document.querySelector('.mode-newspaper .newspaper-content,.mode-newspaper .empty-state')&&!document.querySelector('.mode-newspaper .loading__spinner');
               const root=document.querySelector('.modern-container');
               return !!root&&!root.textContent.includes('Running AI pipeline')&&!!root.querySelector('.icard,.empty-state');
             },route,{timeout:30000});
             readyMs=performance.now()-t;readiness='terminal-content';
             content=await page.evaluate(route=>{const root=document.querySelector(route==='/insight'?'.modern-container':'.mode-newspaper');return {cards:root?.querySelectorAll('.icard').length||0,links:root?.querySelectorAll('a[href]').length||0,empty:!!root?.querySelector('.empty-state')};},route);
           }catch{
             readiness='not-ready-in-window';
             // Do not turn terminal error/empty diagnostics into usable-content success.
             // Preserve the actual first divergence for both baseline and candidate.
             content=await page.evaluate(route=>{
               const root=document.querySelector(route==='/insight'?'.modern-container':'.mode-newspaper');
               return {mounted:!!root,cards:root?.querySelectorAll('.icard').length||0,empty:!!root?.querySelector('.empty-state'),retry:!!root?.querySelector('.data-retry-section'),boundary:root?.querySelector('[data-state]')?.getAttribute('data-state')||null,dataset:root?.dataset.insightDataset||null,pipeline:root?.dataset.insightPipeline||null,view:root?.dataset.insightReadiness||null,source:root?.dataset.insightSource||null,loading:!!root?.textContent.includes('Running AI pipeline'),heading:root?.querySelector('h3')?.textContent?.slice(0,120)||null};
             },route).catch(()=>null);
             await page.screenshot({path:output+'/readiness-'+spec.mode+'-'+viewport.width+'-'+rep+'-'+route.replaceAll('/','_')+'.png'}).catch(()=>{});
           }
         }
       }
       const routeEnd=await page.evaluate(()=>performance.now()).catch(()=>null);
       const afterRoute=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
       nav.push({route,ms:shellMs,ok:true,mountMs,readyMs,readiness,content,routeStart,routeEnd,mainTaskSeconds:afterRoute.TaskDuration-beforeRoute.TaskDuration,scriptSeconds:afterRoute.ScriptDuration-beforeRoute.ScriptDuration,layoutSeconds:afterRoute.LayoutDuration-beforeRoute.LayoutDuration});
       if(readiness==='not-ready-in-window')errors.push('Data readiness '+route+' not observed');
     }catch(error){
      const detail=await page.evaluate(()=>({hash:location.hash,nav:[...document.querySelectorAll('nav.bottom-nav a')].map(a=>({href:a.getAttribute('href'),active:a.classList.contains('active'),current:a.getAttribute('aria-current')})),body:document.body?.innerText?.slice(0,700)})).catch(()=>null);
      nav.push({route,ms:performance.now()-t,ok:false,detail});
      errors.push('Navigation '+route+': '+error.name);
      await page.screenshot({path:output+'/route-'+spec.mode+'-'+viewport.width+'-'+rep+'-'+route.replaceAll('/','_')+'.png'}).catch(()=>{});
      console.warn('Navigation failure',spec.mode,viewport.width,rep,route,JSON.stringify(detail));
     }
     if(profileMode&&route==='/insight')await collectCpuProfile(cdp,spec,'insight',output);
     await delay(700);
    }
    await delay(4000);
    await page.evaluate(()=>{for(const row of window.__obsBenchWorkers||[])row.read();}).catch(()=>{});
    await delay(300);
    const preGC=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
    await cdp.send('HeapProfiler.collectGarbage');
    const metrics=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
    const state=await page.evaluate(async()=>({longTasks:window.__obsBenchLong||[],workerMeasurements:(window.__obsBenchWorkers||[]).map(({read,...row})=>row),originStorage:await navigator.storage?.estimate?.().catch(()=>null),navigation:performance.getEntriesByType('navigation').map(x=>({domContentLoaded:x.domContentLoadedEventEnd,load:x.loadEventEnd}))}));
    results.push({mode:spec.mode,viewport,rep,startupMs,startupMetrics,startupNavigation,startupAttribution,nav,local,external,dataRequests,errors,workers:page.workers().length,heapBytes:metrics.JSHeapUsedSize,preGCHeapBytes:preGC.JSHeapUsedSize,mainTaskSeconds:preGC.TaskDuration,longTaskCount:state.longTasks.length,longTaskMs:state.longTasks.reduce((a,b)=>a+b.duration,0),longTasks:state.longTasks,workerMeasurements:state.workerMeasurements,originStorage:state.originStorage,navigation:state.navigation});
    await savePartial();console.log('Completed',spec.mode,viewport.width,rep+1,'of 3');
    await context.close();
   }
  }
 }
 const summary=[];
 for(const {width} of viewports)for(const spec of runs){const samples=results.filter(x=>x.mode===spec.mode&&x.viewport.width===width);summary.push({width,mode:spec.mode,samples:samples.length,startupMedianMs:median(samples.map(x=>x.startupMs)),routeMedianMs:median(samples.flatMap(x=>x.nav.filter(n=>n.ok).map(n=>n.ms))),startupFailures:samples.filter(x=>x.startupFailure).length,navigationFailures:samples.flatMap(x=>x.nav.filter(n=>!n.ok)).length,heapMedianBytes:median(samples.map(x=>x.heapBytes)),preGCHeapMedianBytes:median(samples.map(x=>x.preGCHeapBytes)),longTaskMedianMs:median(samples.map(x=>x.longTaskMs)),dataRequestsMedian:median(samples.map(x=>x.dataRequests)),externalAttemptsMedian:median(samples.map(x=>x.external)),browserErrors:samples.reduce((n,x)=>n+x.errors.length,0)});}
 await mkdir(output,{recursive:true});await writeFile(output+'/comparison.json',JSON.stringify({profileMode,scope:'compiled builds with shared baseline public data/newsdata JSON fixtures, blocked external requests; shell timings plus targeted Insight/Newspaper/More mount and terminal-state timing; external/SW blocked; origin storage not journal-only; worker wall time and message counts, not CPU',results,summary},null,2));
 const failed=x=>Boolean(x.startupFailure||x.nav.some(n=>!n.ok)||x.errors.length);
 const failures={baseline:results.filter(x=>x.mode==='baseline'&&failed(x)).map(x=>({viewport:x.viewport,rep:x.rep,errors:x.errors})),candidate:results.filter(x=>x.mode!=='baseline'&&failed(x)).map(x=>({mode:x.mode,viewport:x.viewport,rep:x.rep,errors:x.errors}))};
 await writeFile(output+'/failure-attribution.json',JSON.stringify(failures,null,2));
 console.log(JSON.stringify({summary,failures},null,2));
 // Keep incomplete baseline comparisons visible as failed, not candidate regressions.
 if(results.length!==expected||!profileMode&&(failures.baseline.length||failures.candidate.length))process.exitCode=1;
 // Profiles are separate measurements with sampling overhead; readiness
 // failures remain in their report and do not replace ordinary comparisons.
}finally{await browser?.close();for(const server of servers)server.kill();}
