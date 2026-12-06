// Compare compiled applications on the same runner, with identical viewport,
// route sequence, CPU throttle and external-request policy. Not a runtime gate.
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {performance} from 'node:perf_hooks';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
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
const expected=viewports.length*4*repetitions.length;
const runs=[{mode:'baseline',cwd:baseline,dist:'dist',port:4210},...['off','summary','full'].map((mode,i)=>({mode,cwd:process.cwd(),dist:'dist-obs-'+mode,port:4211+i}))];
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const routes=['/','/weather','/up-ahead','/markets','/insight','/newspaper','/following','/my-planner','/settings','/refresh','/tech-social','/more'];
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
    await context.addInitScript(()=>{window.__obsBenchLong=[];try{new PerformanceObserver(list=>{for(const e of list.getEntries())if(window.__obsBenchLong.length<5000)window.__obsBenchLong.push(e.duration);}).observe({type:'longtask',buffered:true});}catch{}});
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
    for(const route of routes.slice(1)){
     const t=performance.now();
     try{
      await page.goto(spec.url+'/#'+route,{waitUntil:'commit',timeout:90000});
      // Match the intended router link, not the first active link. A mobile
      // layout may contain more than one active marker. Hash alone is not proof.
      await page.locator('nav.bottom-nav a.bottom-nav__item[href="#'+route+'"]').and(page.locator('.active, [aria-current="page"]')).waitFor({state:'attached',timeout:90000});
      assert.equal(new URL(page.url()).hash,'#'+route);
      nav.push({route,ms:performance.now()-t,ok:true});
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
    const preGC=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
    await cdp.send('HeapProfiler.collectGarbage');
    const metrics=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
    const state=await page.evaluate(async()=>({longTasks:window.__obsBenchLong||[],originStorage:await navigator.storage?.estimate?.().catch(()=>null),navigation:performance.getEntriesByType('navigation').map(x=>({domContentLoaded:x.domContentLoadedEventEnd,load:x.loadEventEnd}))}));
    results.push({mode:spec.mode,viewport,rep,startupMs,nav,local,external,dataRequests,errors,workers:page.workers().length,heapBytes:metrics.JSHeapUsedSize,preGCHeapBytes:preGC.JSHeapUsedSize,mainTaskSeconds:preGC.TaskDuration,longTaskCount:state.longTasks.length,longTaskMs:state.longTasks.reduce((a,b)=>a+b,0),originStorage:state.originStorage,navigation:state.navigation});
    await savePartial();console.log('Completed',spec.mode,viewport.width,rep+1,'of 3');
    await context.close();
   }
  }
 }
 const summary=[];
 for(const {width} of viewports)for(const spec of runs){const samples=results.filter(x=>x.mode===spec.mode&&x.viewport.width===width);summary.push({width,mode:spec.mode,samples:samples.length,startupMedianMs:median(samples.map(x=>x.startupMs)),routeMedianMs:median(samples.flatMap(x=>x.nav.filter(n=>n.ok).map(n=>n.ms))),startupFailures:samples.filter(x=>x.startupFailure).length,navigationFailures:samples.flatMap(x=>x.nav.filter(n=>!n.ok)).length,heapMedianBytes:median(samples.map(x=>x.heapBytes)),preGCHeapMedianBytes:median(samples.map(x=>x.preGCHeapBytes)),longTaskMedianMs:median(samples.map(x=>x.longTaskMs)),dataRequestsMedian:median(samples.map(x=>x.dataRequests)),externalAttemptsMedian:median(samples.map(x=>x.external)),browserErrors:samples.reduce((n,x)=>n+x.errors.length,0)});}
 await mkdir('artifacts/observability',{recursive:true});await writeFile('artifacts/observability/comparison.json',JSON.stringify({scope:'compiled builds with shared baseline public data/newsdata JSON fixtures, blocked external requests; shell timing not full data readiness; origin storage not journal-only; worker CPU not measured',results,summary},null,2));
 console.log(JSON.stringify(summary,null,2));
 if(results.length!==expected||results.some(x=>x.startupFailure||x.nav.some(n=>!n.ok)||x.errors.length))process.exitCode=1;
}finally{await browser?.close();for(const server of servers)server.kill();}
