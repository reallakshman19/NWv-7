// Compare compiled applications on the same runner, with identical viewport,
// route sequence, CPU throttle and external-request policy. Not a runtime gate.
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {performance} from 'node:perf_hooks';
import {mkdir,writeFile,readFile,appendFile} from 'node:fs/promises';
import {assessComparison,numericMedian} from './observabilityBenchmarkContract.mjs';
import path from 'node:path';
import assert from 'node:assert/strict';
if(process.platform==='win32')assert.equal(path.parse(process.cwd()).root.toLowerCase(),'d:\\','Browser workspace must be D:');
const baseline=path.resolve(process.argv[2]||'../baseline');
const widthFilter=Number(process.argv[3])||null;
const viewports=[{width:1366,height:900},{width:390,height:844}].filter(v=>!widthFilter||v.width===widthFilter);
assert.ok(viewports.length,'Unsupported viewport');
const selectedRep=process.argv[4]===undefined?null:Number(process.argv[4]);
const repetitions=selectedRep===null?[0,1,2]:[selectedRep];
assert.ok(repetitions.every(rep=>Number.isInteger(rep)&&rep>=0&&rep<3),'Invalid repetition');
const expected=viewports.length*5*repetitions.length;
const runs=[{mode:'baseline',cwd:baseline,dist:'dist',port:4210},...['off','summary','detailed','full'].map((mode,i)=>({mode,cwd:process.cwd(),dist:'dist-obs-'+mode,port:4211+i}))];
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const routes=['/','/weather','/up-ahead','/market-s','/insight','/newspaper','/following','/my-planner','/settings','/refresh','/tech-social','/more'];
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
await mkdir('artifacts/observability',{recursive:true});
const savePartial=()=>writeFile('artifacts/observability/partial.json',JSON.stringify({completed:results.length,expected,results},null,2));
async function start(spec){
 const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',String(spec.port),'--strictPort','--base','/','--outDir',spec.dist],{cwd:spec.cwd,stdio:'ignore'});
 servers.push(server);
 const url='http://127.0.0.1:'+spec.port;
 for(let i=0;i<120;i++){try{if((await fetch(url)).ok)return url;}catch{}await delay(250);}
 throw Error('Preview unavailable: '+spec.mode);
}
const median=numericMedian;
try{
 for(const spec of runs)spec.url=await start(spec);
 browser=await chromium.launch({headless:true});
 for(const viewport of viewports){
  for(const rep of repetitions){
   // Rotate all five modes, so each occupies a different position on each
   // repetition (three samples are not a fully balanced five-mode design).
   const offset=(rep*2)%runs.length;
   const order=[...runs.slice(offset),...runs.slice(0,offset)];
   for(const spec of order){
    const context=await browser.newContext({viewport,serviceWorkers:'block'});
    let local=0,external=0,dataRequests=0;const errors=[];
    await context.route('**/*',async route=>{const url=route.request().url();if(url.startsWith(spec.url+'/')){local++;if(/\/(data|newsdata)\/|\.json(?:\?|$)/.test(url))dataRequests++;const fixture=await frozenFixture(new URL(url).pathname);if(fixture!==undefined)return fixture?route.fulfill({status:200,contentType:'application/json',body:fixture}):route.fulfill({status:404,body:'Frozen fixture unavailable'});return route.continue();}external++;return route.abort();});
    await context.addInitScript(()=>{window.__obsBenchLong=[];try{new PerformanceObserver(list=>{for(const e of list.getEntries())if(window.__obsBenchLong.length<5000)window.__obsBenchLong.push({start:e.startTime,duration:e.duration});}).observe({type:'longtask',buffered:true});}catch{}});
    // Benchmark-only numeric message measurements, no payload retention.
    await context.addInitScript(()=>{
      const NativeWorker=window.Worker,workers=[];
      window.__obsBenchWorkers=workers;
      if(!NativeWorker)return;
      window.Worker=class extends NativeWorker {
        constructor(...args){
          super(...args);
          const send=super.postMessage.bind(this),row={sent:{},received:{},projectionRows:0,receiptCount:0,metrics:null,measured:false,insightSelections:[]};
          workers.push(row);
          this.addEventListener('message',({data})=>{
            const type=data?.type||'other';row.received[type]=(row.received[type]||0)+1;
            if(type==='projection')row.projectionRows+=data.projection?.operations?.length||0;
            if(type==='progress'&&data.event?.phase==='selection'){
              const e=data.event;
              row.insightSelections.push({compact:e.compact===true,rankedCount:e.rankedCount??e.ranked?.length,outputCount:e.outputCount??e.topParents?.length,parentRows:e.parentRows?.length??null,exclusionRows:e.exclusionRows?.length??null,rawRankedGraph:Array.isArray(e.ranked),captureLimit:e.captureLimit??null});
            }
            if(type==='history-response'&&data.requestId==='benchmark-metrics-read')row.metrics=data.value;
          });
          this.postMessage=(data,...rest)=>{
            const type=data?.type||'other';row.sent[type]=(row.sent[type]||0)+1;
            if(type==='append'){
              row.receiptCount+=data.events?.length||0;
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
    const startAt=performance.now();
    try {
     await page.goto(spec.url+'/#/',{waitUntil:'domcontentloaded',timeout:90000});
     await page.locator('nav.bottom-nav').waitFor({state:'visible',timeout:90000});
    } catch(error) {
     results.push({mode:spec.mode,viewport,rep,startupMs:null,startupFailure:String(error),nav:[],errors:[...errors,'Startup failure'],local,external,dataRequests});
     await savePartial();await context.close();continue;
    }
    const startupMs=performance.now()-startAt,nav=[];
    const startupMetrics=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
    const startupNavigation=await page.evaluate(()=>performance.getEntriesByType('navigation').map(x=>({responseEnd:x.responseEnd,domInteractive:x.domInteractive,domContentLoaded:x.domContentLoadedEventEnd,load:x.loadEventEnd})));
    // Each build is measured on the Market page in its own menu. A baseline from before Market_S has /markets there.
    const marketRoute=await page.locator('nav.bottom-nav a[href="#/market-s"]').count()?'/market-s':'/markets';
    for(const route of routes.slice(1).map(path=>path==='/market-s'?marketRoute:path)){
     const routeStart=await page.evaluate(()=>performance.now()).catch(()=>null);
     const beforeRoute=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
     const t=performance.now();
     try{
      await page.goto(spec.url+'/#'+route,{waitUntil:'commit',timeout:90000});
      // Match the intended router link, not the first active link. A mobile
      // layout may contain more than one active marker. Hash alone is not proof.
      await page.locator('nav.bottom-nav a.bottom-nav__item[href="#'+route+'"]').and(page.locator('.active, [aria-current="page"]')).waitFor({state:'attached',timeout:90000});
      assert.equal(new URL(page.url()).hash,'#'+route);
      const shellMs=performance.now()-t;
      const shellAt=await page.evaluate(()=>performance.now());
       let mountMs=null,readyMs=null,terminalMs=null,readiness=null,content=null;
       if(route==='/newspaper'||route==='/insight'||route==='/more'||route===marketRoute){
         // More: .dashboard-grid is the layout of baselines from before its places were grouped.
         const selector=route==='/newspaper'?'.mode-newspaper':route==='/insight'?'.modern-container':route==='/market-s'?'.ms':route==='/markets'?'#market-workspace':'.page-container .more-page, .page-container .dashboard-grid';
         await page.locator(selector).first().waitFor({state:'visible',timeout:90000});
         mountMs=performance.now()-t;
         if(route==='/newspaper'||route==='/insight'){
           try{
             await page.waitForFunction(route=>{
               if(route==='/newspaper')return !!document.querySelector('.mode-newspaper .newspaper-content,.mode-newspaper .empty-state,.mode-newspaper .data-retry-section')&&!document.querySelector('.mode-newspaper .loading__spinner');
               const root=document.querySelector('.modern-container');
               return !!root&&!root.textContent.includes('Running AI pipeline')&&!!root.querySelector('[data-insight-briefing] .ib-event,.icard,.empty-state,.data-retry-section');
             },route,{timeout:30000});
             terminalMs=performance.now()-t;
             content=await page.evaluate(route=>{const root=document.querySelector(route==='/insight'?'.modern-container':'.mode-newspaper');return {cards:root?.querySelectorAll('[data-insight-briefing] .ib-event,.icard').length||0,links:root?.querySelectorAll('a[href]').length||0,empty:!!root?.querySelector('.empty-state'),unavailable:!!root?.querySelector('.data-retry-section')};},route);
             readiness=content.unavailable?'terminal-unavailable':content.empty?'terminal-empty':'terminal-content';
             if(readiness==='terminal-content')readyMs=terminalMs;
           }catch{
             readiness='not-ready-in-window';
             content=await page.evaluate(()=>({body:document.querySelector('.modern-container')?.innerText?.slice(0,800),workers:(window.__obsBenchWorkers||[]).map(row=>({sent:row.sent,received:row.received})),recentLongTasks:(window.__obsBenchLong||[]).slice(-10)})).catch(()=>null);
             await page.screenshot({path:'artifacts/observability/readiness-'+spec.mode+'-'+viewport.width+'-'+rep+'-'+route.replaceAll('/','_')+'.png'}).catch(()=>{});
           }
         }
       }
       const routeEnd=await page.evaluate(()=>performance.now()).catch(()=>null);
       const afterRoute=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
       nav.push({route,ms:shellMs,ok:true,mountMs,readyMs,terminalMs,readiness,content,routeStart,shellAt,routeEnd,mainTaskSeconds:afterRoute.TaskDuration-beforeRoute.TaskDuration,scriptSeconds:afterRoute.ScriptDuration-beforeRoute.ScriptDuration,layoutSeconds:afterRoute.LayoutDuration-beforeRoute.LayoutDuration,recalcStyleSeconds:afterRoute.RecalcStyleDuration-beforeRoute.RecalcStyleDuration,unclassifiedTaskSeconds:afterRoute.TaskOtherDuration-beforeRoute.TaskOtherDuration});
       if(readiness==='not-ready-in-window')errors.push('Data readiness '+route+' not observed');
     }catch(error){
      const detail=await page.evaluate(()=>({hash:location.hash,nav:[...document.querySelectorAll('nav.bottom-nav a')].map(a=>({href:a.getAttribute('href'),active:a.classList.contains('active'),current:a.getAttribute('aria-current')})),body:document.body?.innerText?.slice(0,700)})).catch(()=>null);
      nav.push({route,ms:performance.now()-t,ok:false,detail});
      errors.push('Navigation '+route+': '+error.name);
      await page.screenshot({path:'artifacts/observability/route-'+spec.mode+'-'+viewport.width+'-'+rep+'-'+route.replaceAll('/','_')+'.png'}).catch(()=>{});
      console.warn('Navigation failure',spec.mode,viewport.width,rep,route,JSON.stringify(detail));
     }
     await delay(700);
    }
    await delay(4000);
    await page.evaluate(()=>{for(const row of window.__obsBenchWorkers||[])row.read();}).catch(()=>{});
    await delay(300);
    const preGC=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
    await cdp.send('HeapProfiler.collectGarbage');
    const metrics=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
    const state=await page.evaluate(async()=>({longTasks:window.__obsBenchLong||[],workerMeasurements:(window.__obsBenchWorkers||[]).map(({read,...row})=>row),originStorage:await navigator.storage?.estimate?.().catch(()=>null),navigation:performance.getEntriesByType('navigation').map(x=>({domContentLoaded:x.domContentLoadedEventEnd,load:x.loadEventEnd}))}));
    results.push({mode:spec.mode,viewport,rep,startupMs,startupMetrics,startupNavigation,nav,local,external,dataRequests,errors,workers:page.workers().length,heapBytes:metrics.JSHeapUsedSize,preGCHeapBytes:preGC.JSHeapUsedSize,mainTaskSeconds:preGC.TaskDuration,longTaskCount:state.longTasks.length,longTaskMs:state.longTasks.reduce((a,b)=>a+b.duration,0),longTasks:state.longTasks,workerMeasurements:state.workerMeasurements,originStorage:state.originStorage,navigation:state.navigation});
    await savePartial();console.log('Completed',spec.mode,viewport.width,rep+1,'of 3');
    await context.close();
   }
  }
 }
 const summary=[];
 for(const {width} of viewports)for(const spec of runs){const samples=results.filter(x=>x.mode===spec.mode&&x.viewport.width===width);summary.push({width,mode:spec.mode,samples:samples.length,startupMedianMs:median(samples.map(x=>x.startupMs)),routeMedianMs:median(samples.flatMap(x=>x.nav.filter(n=>n.ok).map(n=>n.ms))),startupFailures:samples.filter(x=>x.startupFailure).length,navigationFailures:samples.flatMap(x=>x.nav.filter(n=>!n.ok)).length,unavailableTerminalCount:samples.flatMap(x=>x.nav.filter(n=>n.readiness==='terminal-unavailable')).length,emptyTerminalCount:samples.flatMap(x=>x.nav.filter(n=>n.readiness==='terminal-empty')).length,heapMedianBytes:median(samples.map(x=>x.heapBytes)),preGCHeapMedianBytes:median(samples.map(x=>x.preGCHeapBytes)),longTaskMedianMs:median(samples.map(x=>x.longTaskMs)),dataRequestsMedian:median(samples.map(x=>x.dataRequests)),externalAttemptsMedian:median(samples.map(x=>x.external)),browserErrors:samples.reduce((n,x)=>n+x.errors.length,0)});}
 await mkdir('artifacts/observability',{recursive:true});await writeFile('artifacts/observability/comparison.json',JSON.stringify({scope:'compiled builds with shared baseline public data/newsdata JSON fixtures, blocked external requests; shell timings plus visible Market/Insight/Newspaper/More mount and targeted Insight/Newspaper terminal-state timing; external/SW blocked; origin storage not journal-only; worker wall time and message counts, not CPU',results,summary},null,2));
 const expectedSamples=viewports.flatMap(viewport=>repetitions.flatMap(rep=>runs.map(({mode})=>({viewport,rep,mode}))));
 const assessment=assessComparison(results,expectedSamples);
 const {failures}=assessment;
 await writeFile('artifacts/observability/failure-attribution.json',JSON.stringify(failures,null,2));
 await writeFile('artifacts/observability/comparison-status.json',JSON.stringify(assessment,null,2));
 console.log(JSON.stringify({summary,assessment},null,2));
 const statusLine='Performance comparison: '+assessment.status+'; baseline failed samples '+failures.baseline.length+'; candidate failed samples '+failures.candidate.length;
 if(process.env.GITHUB_STEP_SUMMARY)await appendFile(process.env.GITHUB_STEP_SUMMARY,'## '+statusLine+'\n\nBaseline-only timeouts make comparative conclusions inconclusive. They do not establish a candidate regression. All failure artifacts retained.\n');
 if(assessment.status==='inconclusive-baseline')console.warn('::warning title=Baseline comparison inconclusive::'+statusLine);
 if(assessment.exitCode)process.exitCode=assessment.exitCode;
}finally{await browser?.close();for(const server of servers)server.kill();}
