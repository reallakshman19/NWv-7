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
const runs=[{mode:'baseline',cwd:baseline,dist:'dist',port:4210},...['off','summary','full'].map((mode,i)=>({mode,cwd:process.cwd(),dist:'dist-obs-'+mode,port:4211+i}))];
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const routes=['/','/weather','/up-ahead','/markets','/insight','/newspaper','/following','/my-planner','/settings','/refresh'];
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
const savePartial=()=>writeFile('artifacts/observability/partial.json',JSON.stringify({completed:results.length,expected:24,results},null,2));
async function start(spec){
 const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',String(spec.port),'--strictPort','--base','/','--outDir',spec.dist],{cwd:spec.cwd,stdio:'ignore'});
 servers.push(server);
 const url='http://127.0.0.1:'+spec.port;
 for(let i=0;i<120;i++){try{if((await fetch(url)).ok)return url;}catch{}await delay(250);}
 throw Error('Preview unavailable: '+spec.mode);
}
const median=arr=>{const s=[...arr].sort((a,b)=>a-b);return s.length?s[Math.floor(s.length/2)]:null;};
try{
 for(const spec of runs)spec.url=await start(spec);
 browser=await chromium.launch({headless:true});
 for(const viewport of [{width:1366,height:900},{width:390,height:844}]){
  for(let rep=0;rep<3;rep++){
   // Alternate order to reduce warm-run bias.
   const order=rep%2?[...runs].reverse():runs;
   for(const spec of order){
    const context=await browser.newContext({viewport,serviceWorkers:'block'});
    let local=0,external=0,dataRequests=0;const errors=[];
    await context.route('**/*',async route=>{const url=route.request().url();if(url.startsWith(spec.url+'/')){local++;if(/\/(data|newsdata)\/|\.json(?:\?|$)/.test(url))dataRequests++;const fixture=await frozenFixture(new URL(url).pathname);if(fixture!==undefined)return fixture?route.fulfill({status:200,contentType:'application/json',body:fixture}):route.fulfill({status:404,body:'Frozen fixture unavailable'});return route.continue();}external++;return route.abort();});
    await context.addInitScript(()=>{window.__obsBenchLong=[];try{new PerformanceObserver(list=>{for(const e of list.getEntries())if(window.__obsBenchLong.length<5000)window.__obsBenchLong.push(e.duration);}).observe({type:'longtask',buffered:true});}catch{}});
    const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));const cdp=await context.newCDPSession(page);
    await cdp.send('Performance.enable');await cdp.send('Emulation.setCPUThrottlingRate',{rate:viewport.width<500?4:1});
    const startAt=performance.now();await page.goto(spec.url+'/#/',{waitUntil:'domcontentloaded'});await page.locator('nav.bottom-nav').waitFor({state:'visible',timeout:30000});
    const startupMs=performance.now()-startAt,nav=[];
    for(const route of routes.slice(1)){
     const t=performance.now();await page.evaluate(route=>{location.hash='#'+route;},route);
     // Navigation measurement is shell selection, not dataset completion.
     await page.waitForFunction(route=>location.hash==='#'+route&&document.querySelector('nav.bottom-nav .bottom-nav__item.active')?.getAttribute('href')?.endsWith('#'+route),route,{timeout:15000});
     nav.push({route,ms:performance.now()-t});await delay(700);
    }
    await delay(4000);
    const metrics=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
    const state=await page.evaluate(async()=>({longTasks:window.__obsBenchLong||[],originStorage:await navigator.storage?.estimate?.().catch(()=>null),navigation:performance.getEntriesByType('navigation').map(x=>({domContentLoaded:x.domContentLoadedEventEnd,load:x.loadEventEnd}))}));
    results.push({mode:spec.mode,viewport,rep,startupMs,nav,local,external,dataRequests,errors,workers:page.workers().length,heapBytes:metrics.JSHeapUsedSize,mainTaskSeconds:metrics.TaskDuration,longTaskCount:state.longTasks.length,longTaskMs:state.longTasks.reduce((a,b)=>a+b,0),originStorage:state.originStorage,navigation:state.navigation});
    await savePartial();console.log('Completed',spec.mode,viewport.width,rep+1,'of 3');
    await context.close();
   }
  }
 }
 const summary=[];
 for(const width of [1366,390])for(const spec of runs){const samples=results.filter(x=>x.mode===spec.mode&&x.viewport.width===width);summary.push({width,mode:spec.mode,samples:samples.length,startupMedianMs:median(samples.map(x=>x.startupMs)),routeMedianMs:median(samples.flatMap(x=>x.nav.map(n=>n.ms))),heapMedianBytes:median(samples.map(x=>x.heapBytes)),longTaskMedianMs:median(samples.map(x=>x.longTaskMs)),dataRequestsMedian:median(samples.map(x=>x.dataRequests)),externalAttemptsMedian:median(samples.map(x=>x.external)),browserErrors:samples.reduce((n,x)=>n+x.errors.length,0)});}
 await mkdir('artifacts/observability',{recursive:true});await writeFile('artifacts/observability/comparison.json',JSON.stringify({scope:'compiled builds with shared baseline public data/newsdata JSON fixtures, blocked external requests; shell timing not full data readiness; origin storage not journal-only; worker CPU not measured',results,summary},null,2));
 console.log(JSON.stringify(summary,null,2));
}finally{await browser?.close();for(const server of servers)server.kill();}
