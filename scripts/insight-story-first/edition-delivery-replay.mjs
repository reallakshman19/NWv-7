// Actual production build, actual HTTPS requests and exact producer bytes.
// Faults are deliberate transport/status interventions, never invented stories.
import {chromium} from 'playwright';
import {build,preview} from 'vite';
import {createServer} from 'node:https';
import {readFile,mkdir,writeFile,readdir,copyFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash,X509Certificate} from 'node:crypto';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const exec=promisify(execFile);
const [older,newer,certPath,keyPath,evidenceDir,third,gitStore,gitReceiptPath]=process.argv.slice(2);
if(!older||!newer||!certPath||!keyPath||!evidenceDir)throw Error('Two actual producer directories, local test certificate/key and evidence path required');
const read=async(dir,file)=>JSON.parse(await readFile(join(dir,file),'utf8'));
const a=await read(older,'manifest.json'),b=await read(newer,'manifest.json'),status=await read(newer,'status.json');
assert.ok(b.referenceMs>a.referenceMs||b.editionIntegrity.decisionAt>a.editionIntegrity.decisionAt,'Strictly newer actual edition required');
const c=third?await read(third,'manifest.json'):null;
if(c)assert.ok(c.referenceMs>b.referenceMs||c.editionIntegrity.decisionAt>b.editionIntegrity.decisionAt,'Third edition must be newer');
const commits=gitReceiptPath?JSON.parse(await readFile(gitReceiptPath,'utf8')):null;
if(Boolean(gitStore)!==Boolean(commits))throw Error('Git store and receipt must be paired');
const gitBytes=async(revision,name)=>(await exec('git',['-C',gitStore,'show',revision+':'+name],{encoding:'buffer',maxBuffer:4*1024*1024})).stdout;
const cert=await readFile(certPath),key=await readFile(keyPath),pin=createHash('sha256').update(new X509Certificate(cert).publicKey.export({type:'spki',format:'der'})).digest('base64');
await mkdir(evidenceDir,{recursive:true});
const requests=[],results=[];
let mode='older';
const data=createServer({key,cert},async(req,res)=>{
 const name=new URL(req.url,'https://localhost').pathname.split('/').at(-1);
 res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');
 if(!/^(?:status|manifest(?:\.previous)?|(?:detail|candidates)-[a-f0-9]{64})\.json$/.test(name)){res.writeHead(404).end();return;}
 const generation=mode==='older'?'older':mode==='third'?'third':'newer',dir=generation==='older'?older:generation==='third'?third:newer;
 const commit=commits?.[generation];
 if(commit){res.setHeader('Access-Control-Expose-Headers','X-NW-Publication-Commit, X-NW-Publication-Committed-At');res.setHeader('X-NW-Publication-Commit',commit.revision);res.setHeader('X-NW-Publication-Committed-At',commit.committedAt);}
 try{
  if(mode==='unavailable'&&name==='manifest.json'){requests.push({mode,name,status:503});res.writeHead(503).end();return;}
  const bytes=mode==='acquisition-failed'&&name==='status.json'?JSON.stringify({...status,acquisitionOutcome:'failure'}):
   mode==='publication-failed'&&name==='status.json'?JSON.stringify({...status,projectionOutcome:'failure'}):
   mode==='digest-conflict'&&name==='status.json'?JSON.stringify({...status,manifestSha256:createHash('sha256').update(await readFile(join(older,'manifest.json'))).digest('hex')}):
   commit?await gitBytes(commit.revision,name):await readFile(join(dir,name));
  requests.push({mode,name,status:200,...(commit?{revision:commit.revision}:{}),sha256:createHash('sha256').update(bytes).digest('hex')});res.end(bytes);
 }catch{requests.push({mode,name,status:404});res.writeHead(404).end();}
});
await new Promise((resolve,reject)=>data.listen(0,'127.0.0.1',resolve).on('error',reject));
const dataBase='https://127.0.0.1:'+data.address().port+'/';
let web,browser;
try{
 const outDir=process.env.INSIGHT_REPLAY_BUILD_DIR??'dist';
 // The operator config is applied once before build, never by browser entry.
 process.env.VITE_INSIGHT_PUBLICATION_BASE_URL=dataBase;
 await build({build:{outDir,emptyOutDir:true}});
 const bundle=join(outDir,'newsdata/insight_story_first');
 await rm(bundle,{recursive:true,force:true});await mkdir(bundle,{recursive:true});
 for(const name of (await readdir(older)).filter(x=>x.endsWith('.json')))await copyFile(join(older,name),join(bundle,name));
 web=await preview({build:{outDir},preview:{host:'127.0.0.1',port:Number(process.env.INSIGHT_REPLAY_PORT??4174),strictPort:true,open:false}});
 browser=await chromium.launch({headless:true,args:['--ignore-certificate-errors-spki-list='+pin],...(process.env.INSIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.INSIGHT_CHROMIUM_EXECUTABLE}:{})});
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  mode='older';const context=await browser.newContext({viewport});
  // Prior version's obsolete browser override must not affect transport.
  await context.addInitScript(()=>localStorage.setItem('nw_insight_data_base:/','https://obsolete.invalid/'));
  const page=await context.newPage();
  const root=page.locator('[data-insight-source="story-first-publication"]'),summary=root.locator('summary').filter({hasText:'Refresh status'});
  const row={viewport,journeys:[],pageErrors:[]};results.push(row);page.on('pageerror',e=>row.pageErrors.push(e.message));
  const refresh=()=>page.getByRole('button',{name:'Refresh Insight publication'}).click();
  const state=async(text)=>{await summary.filter({hasText:text}).waitFor({timeout:20000});return summary.textContent();};
  const receipt=async(text)=>root.getByText(text,{exact:false}).first().waitFor({timeout:20000,state:'visible'});
  const titles=async(m)=>page.waitForFunction(expected=>[...document.querySelectorAll('.ib-story-headline')].map(el=>el.textContent.replace(/^\d+\.\s*/, '')).join('\n')===expected.join('\n'),m.stories.map(s=>s.title),{timeout:20000});
  const capture=async(name,run)=>{
   const startedAt=Date.now(),start=performance.now(),before=requests.length;
   try{await run();row.journeys.push({name,passed:true,startedAt,observedAt:Date.now(),ms:Math.round(performance.now()-start),network:requests.length-before,stage:await summary.textContent()});}
   catch(e){row.journeys.push({name,passed:false,startedAt,observedAt:Date.now(),error:String(e),ms:Math.round(performance.now()-start),network:requests.length-before});}
   await page.screenshot({path:join(evidenceDir,viewport.width+'-'+name+'.png'),fullPage:true}).catch(()=>{});
  };
  await capture('bundled-real-edition',async()=>{await page.goto(web.resolvedUrls.local[0]+'#/insight');await root.waitFor();await titles(a);await summary.click();});
  await capture('automatic-independent-https',async()=>{await receipt('Data delivery: Independent publication');await receipt('digest verified');assert.equal(await root.getByLabel('Independent Insight data endpoint').count(),0);assert.equal(await root.getByRole('button',{name:'Save and refresh'}).count(),0);assert.ok(!(await root.innerText()).includes(new URL(dataBase).origin));if(commits)assert.ok(requests.some(r=>r.mode==='older'&&r.name==='manifest.json'&&r.revision===commits.older.revision&&r.sha256===commits.older.manifestSha256));});
  await capture('new-data-same-app-build',async()=>{mode='newer';await refresh();await titles(b);await receipt('digest verified');await state('reader: current');if(commits){await receipt('Data delivery: Independent publication');assert.ok(requests.some(r=>r.mode==='newer'&&r.name==='manifest.json'&&r.revision===commits.newer.revision&&r.sha256===commits.newer.manifestSha256));}});
  await capture('remote-unavailable-no-regression',async()=>{mode='unavailable';await refresh();await state('reader: stale');await titles(b);assert.ok(requests.some(x=>x.mode===mode&&x.status===503));});
  await capture('remote-recovers',async()=>{mode='newer';await refresh();await state('reader: current');await titles(b);await receipt('digest verified');});
  await capture('acquisition-failed-not-reader',async()=>{mode='acquisition-failed';await refresh();await state('acquisition: stale; publication: current; reader: current');});
  await capture('publication-failed-not-reader',async()=>{mode='publication-failed';await refresh();await state('publication: stale; reader: current');});
  await capture('digest-mismatch',async()=>{mode='digest-conflict';await refresh();await state('reader: stale');await receipt('digest mismatch');});
  await capture('digest-recovery',async()=>{mode='newer';await refresh();await state('reader: current');await receipt('digest verified');await titles(b);});
  if(c)await capture('third-real-git-generation',async()=>{mode='third';await refresh();await titles(c);await state('reader: current');await receipt('digest verified');if(commits){await receipt('Data delivery: Independent publication');assert.ok(requests.some(r=>r.mode==='third'&&r.name==='manifest.json'&&r.revision===commits.third.revision&&r.sha256===commits.third.manifestSha256));}});
  await context.close();
 }
}finally{
 await writeFile(join(evidenceDir,'delivery-replay.json'),JSON.stringify({older:a.referenceMs,newer:b.referenceMs,third:c?.referenceMs??null,commits,localCertPin:pin,results,requests},null,2));
 await browser?.close();await new Promise(r=>web?.httpServer?web.httpServer.close(r):r());await new Promise(r=>data.close(r));
}
if(results.some(r=>r.pageErrors.length||r.journeys.some(j=>!j.passed)))process.exitCode=1;
