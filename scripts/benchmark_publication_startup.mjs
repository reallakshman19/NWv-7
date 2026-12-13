// 10 alternating pairs per existing desktop job; 30 pairs across repetitions.
// Genuine frozen baseline JSON; no synthetic news and no performance gate.
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {once} from 'node:events';
const baseline=resolve(process.argv[2]),rep=Number(process.argv[3]);
const roots=[{mode:'baseline',root:resolve(baseline,'dist')},{mode:'summary',root:resolve('dist-obs-summary')}];
const data=resolve(baseline,'public'),out='artifacts/observability';
const section=JSON.parse(await readFile(resolve(data,'newsdata/sections_latest.json'),'utf8'));
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
const servers=[],results=[];let browser;
await mkdir(out,{recursive:true});
try{
 for(const row of roots){
  const server=createServer(async(req,res)=>{try{const p=new URL(req.url,'http://localhost').pathname;const base=/^\/(data|newsdata)\//.test(p)&&p.endsWith('.json')?data:row.root;const file=resolve(base,'.'+(p==='/'?'/index.html':p));if(!file.startsWith(base+sep))throw Error('outside');const bytes=await readFile(file);res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream','Cache-Control':'no-store'});res.end(bytes);}catch{res.writeHead(404);res.end();}});
  server.listen(0,'127.0.0.1');await once(server,'listening');servers.push(server);row.url='http://127.0.0.1:'+server.address().port;
 }
 browser=await chromium.launch({headless:true});
 for(let pair=0;pair<10;pair++)for(const row of ((pair+rep)%2?roots.slice().reverse():roots)){
  const ctx=await browser.newContext({viewport:{width:1366,height:900},serviceWorkers:'block'});
  const errors=[];let external=0;
  await ctx.route('**/*',r=>r.request().url().startsWith(row.url+'/')?r.continue():(external++,r.abort()));
  await ctx.addInitScript(()=>{localStorage.setItem('preferSnapshots','true');localStorage.setItem('dailyEventAI_settings',JSON.stringify({uiMode:'classic'}));window.__startupTasks=[];try{new PerformanceObserver(list=>window.__startupTasks.push(...list.getEntries().map(e=>({start:e.startTime,duration:e.duration})))).observe({type:'longtask',buffered:true});}catch{/* optional metric */}});
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
  const cdp=await ctx.newCDPSession(page);await cdp.send('Performance.enable');
  await page.clock.setFixedTime(new Date(Number(section.fetchedAt)+15*60000));
  const started=performance.now();let result={rep,pair,mode:row.mode};
  try{
   await page.goto(row.url+'/#/',{waitUntil:'domcontentloaded',timeout:30000});
   await page.locator('nav.bottom-nav').waitFor({state:'visible',timeout:30000});
   result.shellMs=performance.now()-started;
   await page.locator('#world-news article,#top-stories article').first().waitFor({state:'visible',timeout:30000});
   result.firstNewsMs=performance.now()-started;
   result.browser=await page.evaluate(()=>({at:performance.now(),resources:performance.getEntriesByType('resource').map(r=>({path:new URL(r.name).pathname,kind:r.initiatorType,start:r.startTime,end:r.responseEnd,bytes:r.transferSize})),longTasks:window.__startupTasks,headline:document.querySelector('#world-news article,#top-stories article')?.innerText?.slice(0,160)}));
   result.cpu=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.filter(x=>/Duration|JSHeapUsedSize/.test(x.name)).map(x=>[x.name,x.value]));
  }catch(error){result.error=error.message;}
  result.errors=errors;result.external=external;results.push(result);
  const resources=result.browser?.resources||[],tasks=result.browser?.longTasks||[];
  const attribution={cpu:result.cpu,resourceCount:resources.length,newsRequests:resources.filter(r=>r.path.endsWith('/newsdata/sections_latest.json')),slowestResources:[...resources].sort((a,b)=>(b.end-b.start)-(a.end-a.start)).slice(0,5),longTaskCount:tasks.length,longTaskMs:tasks.reduce((n,x)=>n+x.duration,0),browserAt:result.browser?.at};
  console.log('PAIRED_STARTUP '+JSON.stringify({rep,pair,mode:row.mode,shellMs:result.shellMs,firstNewsMs:result.firstNewsMs,error:result.error,errors,attribution}));await ctx.close();
  await writeFile(out+'/paired-startup-'+rep+'.json',JSON.stringify({scope:'10 desktop cold-start pairs, frozen real baseline bytes, external and SW unavailable',results},null,2));
 }
}finally{await browser?.close();for(const s of servers){s.closeAllConnections?.();await new Promise(r=>s.close(r));}}
