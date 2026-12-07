// Test-only IR-R01 replay. No changes to application scheduling or ranking.
// Profiling overhead is deliberately separate from uninstrumented timing.
import {chromium} from 'playwright';
import {spawn,execFileSync} from 'node:child_process';
import {mkdir,readFile,writeFile,open} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {createHash} from 'node:crypto';
const root=process.cwd(),out=path.join(root,'artifacts','ir-profile');
assert.equal(process.platform,'win32','Owner requires Windows Chromium');
assert.equal(path.parse(root).root.toLowerCase(),'d:\\','Owner requires D:');
await mkdir(out,{recursive:true});
const builds=[{id:'A',cwd:path.resolve(process.argv[2]),port:4310},{id:'B',cwd:path.resolve(process.argv[3]),port:4311},{id:'C',cwd:root,port:4312}];
const git=cwd=>execFileSync('git',['rev-parse','HEAD'],{cwd,encoding:'utf8'}).trim();
for(const b of builds){b.sha=git(b.cwd);b.url='http://127.0.0.1:'+b.port;}
assert.equal(builds[0].sha,'8a87dd2ee43e8c687722e6df9fd1953eba951ece');
assert.equal(builds[1].sha,'23ddda7ba7be00dc41a68a65270e62cafbfdbf08');
const fixtureRoot=path.resolve(builds[0].cwd,'public'),fixtures=new Map(),manifest={};
const raw=await readFile(path.join(fixtureRoot,'newsdata','sections_latest.json'));
const referenceMs=Number(JSON.parse(raw).fetchedAt)+3600000;
assert.ok(Number.isFinite(referenceMs));
async function fixture(name){
 if(!/^\\/(?:data|newsdata)\\/[^?#]+\\.json$/.test(name))return undefined;
 const file=path.resolve(fixtureRoot,'.'+name);
 if(!file.startsWith(fixtureRoot+path.sep))return null;
 if(!fixtures.has(name))fixtures.set(name,readFile(file).catch(()=>null));
 const bytes=await fixtures.get(name);
 manifest[name]=bytes?createHash('sha256').update(bytes).digest('hex'):null;
 return bytes;
}
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const servers=[],results=[],profileStatus=[];
let browser;
const save=()=>writeFile(path.join(out,'replay.json'),JSON.stringify({scope:'Frozen original Main publication replay; external network and service workers disabled. Separate profiling trials; not live acquisition or total CPU speedup.',referenceMs,builds,manifest,results,profileStatus,environment:{platform:process.platform,workspace:root,node:process.version,chromium:browser?.version(),playwright:JSON.parse(execFileSync('npm.cmd',['ls','playwright','--json'],{cwd:root,encoding:'utf8',shell:true})).dependencies?.playwright?.version}},null,2));
async function start(b){
 const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',String(b.port),'--strictPort','--base','/','--outDir','dist'],{cwd:b.cwd,stdio:'ignore'});
 servers.push(server);
 for(let i=0;i<120;i++){try{if((await fetch(b.url)).ok)return;}catch{}await delay(250);}
 throw Error('Preview unavailable '+b.id);
}
async function setup(b){
 const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',timezoneId:'Etc/GMT-4'});
 await context.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.origin!==b.url)return route.abort();
  const bytes=await fixture(url.pathname);
  if(bytes!==undefined)return bytes?route.fulfill({status:200,contentType:'application/json',body:bytes}):route.fulfill({status:404,body:'Not present in frozen publication'});
  return route.continue();
 });
 const page=await context.newPage();
 // All builds see the same historical article clock; native timers still run.
 await page.clock.setFixedTime(new Date(referenceMs));
 const cdp=await context.newCDPSession(page);
 await cdp.send('Performance.enable');
 await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
 return {context,page,cdp};
}
const metrics=async cdp=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
async function readContent(page,b,route){
 const started=performance.now();
 await page.goto(b.url+'/#'+route,{waitUntil:'domcontentloaded',timeout:90000});
 const selector=route==='/insight'?'.modern-container':'.main-content';
 await page.locator(selector).first().waitFor({state:'visible',timeout:90000});
 const mountMs=performance.now()-started;
 let state='not-ready-in-window',count=0;
 try{
  await page.waitForFunction(({route,selector})=>{
   const el=document.querySelector(selector);if(!el)return false;
   if(route==='/insight')return !el.textContent.includes('Running AI pipeline')&&!!el.querySelector('.icard,.empty-state,.data-retry-section');
   return !!el.querySelector('.modern-news-card,.breaking-news-item,.empty-state,.data-retry-section');
  },{route,selector},{timeout:60000});
  const v=await page.locator(selector).first().evaluate(el=>({count:el.querySelectorAll('.modern-news-card,.breaking-news-item,.icard').length,empty:!!el.querySelector('.empty-state'),unavailable:!!el.querySelector('.data-retry-section')}));
  count=v.count;state=v.unavailable?'terminal-unavailable':v.empty?'terminal-empty':count?'terminal-content':'unverified-terminal';
 }catch(error){if(error.name!=='TimeoutError')throw error;}
 return {route,mountMs,elapsedMs:performance.now()-started,readyMs:state==='terminal-content'?performance.now()-started:null,state,count};
}
async function trial(b,rep,phase){
 const {context,page,cdp}=await setup(b),errors=[],nav=[];
 page.on('pageerror',error=>errors.push(error.message));
 try{
  for(const route of ['/','/insight']){const before=await metrics(cdp);const result=await readContent(page,b,route);const after=await metrics(cdp);nav.push({...result,taskSeconds:after.TaskDuration-before.TaskDuration,scriptSeconds:after.ScriptDuration-before.ScriptDuration,layoutSeconds:after.LayoutDuration-before.LayoutDuration});}
  if(phase==='cold-and-warm'){for(const route of ['/','/insight']){const before=await metrics(cdp);const result=await readContent(page,b,route);const after=await metrics(cdp);nav.push({...result,warm:true,taskSeconds:after.TaskDuration-before.TaskDuration});}}
 }catch(error){errors.push(String(error));}
 finally{const before=await metrics(cdp).catch(()=>({}));await cdp.send('HeapProfiler.collectGarbage').catch(()=>{});const after=await metrics(cdp).catch(()=>({}));results.push({build:b.id,sha:b.sha,rep,phase,nav,errors,preGC:before,postGC:after});await context.close();await save();}
}
async function traceStream(session,file){
 const event=new Promise(resolve=>session.once('Tracing.tracingComplete',resolve));
 await session.send('Tracing.end');
 const {stream}=await event;
 if(!stream)throw Error('No trace stream');
 const target=await open(file,'w');
 try{for(;;){const chunk=await session.send('IO.read',{handle:stream,size:1048576});await target.write(chunk.base64Encoded?Buffer.from(chunk.data,'base64'):Buffer.from(chunk.data));if(chunk.eof)break;}}
 finally{await target.close();await session.send('IO.close',{handle:stream}).catch(()=>{});}
}
async function profile(b){
 const {context,page,cdp}=await setup(b),session=await browser.newBrowserCDPSession(),prefix=path.join(out,b.id+'-profile');
 const status={build:b.id,sha:b.sha,cpuTrace:'NOT_RUN',mainCPU:'NOT_RUN',allocation:'NOT_RUN',heap:'NOT_RUN',errors:[],nav:[]};
 const waterfall=[];
 context.on('request',r=>{try{const u=new URL(r.url());waterfall.push({type:'request',url:u.origin+u.pathname,method:r.method(),at:performance.now()});}catch{}});
 context.on('response',r=>{try{const u=new URL(r.url());waterfall.push({type:'response',url:u.origin+u.pathname,status:r.status(),at:performance.now()});}catch{}});
 context.on('requestfailed',r=>{try{const u=new URL(r.url());waterfall.push({type:'failure',url:u.origin+u.pathname,reason:r.failure()?.errorText,at:performance.now()});}catch{}});
 let tracing=false,sampling=false,cpu=false;
 try{
  await session.send('Tracing.start',{categories:'devtools.timeline,disabled-by-default-devtools.timeline,disabled-by-default-devtools.timeline.stack,v8,disabled-by-default-v8.cpu_profiler,disabled-by-default-v8.gc,blink.user_timing,loading',transferMode:'ReturnAsStream'});tracing=true;
  await cdp.send('Profiler.enable');await cdp.send('Profiler.start');cpu=true;
  await cdp.send('HeapProfiler.enable');await cdp.send('HeapProfiler.startSampling',{samplingInterval:32768});sampling=true;
  for(const route of ['/','/insight'])status.nav.push(await readContent(page,b,route));
 }catch(error){status.errors.push(String(error));}
 finally{
  if(cpu)try{await writeFile(prefix+'.cpuprofile',JSON.stringify((await cdp.send('Profiler.stop')).profile));status.mainCPU='CAPTURED';}catch(e){status.errors.push(String(e));}
  if(sampling)try{await writeFile(prefix+'.heapprofile',JSON.stringify((await cdp.send('HeapProfiler.stopSampling')).profile));status.allocation='CAPTURED';}catch(e){status.errors.push(String(e));}
  if(tracing)try{await traceStream(session,prefix+'.trace.json');status.cpuTrace='CAPTURED';}catch(e){status.errors.push(String(e));}
  // Stream snapshot chunks to disk rather than retaining the object graph in JS.
  let file;
  try{
   file=await open(prefix+'.heapsnapshot','w');let writes=Promise.resolve();
   const handler=({chunk})=>{writes=writes.then(()=>file.write(chunk));};
   cdp.on('HeapProfiler.addHeapSnapshotChunk',handler);
   try{await cdp.send('HeapProfiler.takeHeapSnapshot',{reportProgress:false});await writes;status.heap='CAPTURED';}finally{cdp.off('HeapProfiler.addHeapSnapshotChunk',handler);}
  }catch(e){status.errors.push(String(e));}finally{await file?.close();}
  await writeFile(prefix+'.network.json',JSON.stringify(waterfall));profileStatus.push(status);await session.detach();await context.close();await save();
 }
}
try{
 for(const b of builds)await start(b);
 browser=await chromium.launch({headless:true});
 // Three balanced rotations; cold and warm are recorded separately per trial.
 // Full 10-trial repetitions and 60-minute multi-tab endurance remain separate.
 for(let rep=0;rep<3;rep++)for(const b of [...builds.slice(rep),...builds.slice(0,rep)])await trial(b,rep,'cold-and-warm');
 for(const b of builds)await profile(b);
}finally{await save().catch(()=>{});await browser?.close();for(const server of servers)server.kill();}
