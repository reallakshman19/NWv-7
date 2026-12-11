// Independent legacy reader evidence. The six public baseline files must be
// byte-identical to the separately inspected consumer code; no private code,
// credentials, or production deployment configuration is copied here.
import {readFile,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {createServer} from 'vite';
import {chromium} from 'playwright';
import {SHARED_PUBLICATION_PATHS} from '../src/utils/sharedPublication.js';
const root=process.env.INS_R01_BASELINE_DIR, folder=process.env.LEGACY_REPLAY_DIR;
if(!root||!folder)throw Error('Existing baseline worktree and replay directory required');
const hashes={
 'src/adapters/insightSnapshotFetcher.js':'b02b4d667940896c140d46cb06aa4c2f49871c05',
 'src/adapters/insightSnapshotSignalAdapter.js':'cda11670eac262987e995b5a5de04f191d2b76c0',
 'src/adapters/insightSnapshotIntake.js':'5c7783d8c97c963d7c6e70735b061b0c4b37d1ce',
 'src/adapters/nlpAdapter.js':'51736a044ec98454b775d7e3414bbbfd9794cc42',
 'src/utils/publishedSnapshotFetch.js':'2f8627f12407744d36420362212e49207d6936a8',
 'config/insight_policy.json':'16ce046e2b10676133d5533541bba71926d33a88'
};
const report={scope:'exact legacy reader, intake, signals, NLP, stream parser, policy; public shared transport, not private relay implementation',sourceMatches:[],editions:[],fallback:[],live:[]};
const save=async()=>{await writeFile(join(folder,'legacy-consumer-receipt.json'),JSON.stringify(report,null,2));console.log('LEGACY_CONSUMER '+JSON.stringify(report));};
for(const [path,expected] of Object.entries(hashes)){
 const actual=execFileSync('git',['hash-object',path],{cwd:root,encoding:'utf8'}).trim();
 report.sourceMatches.push({path,expected,actual,passed:actual===expected});
}
await save();
if(report.sourceMatches.some(row=>!row.passed))throw Error('Legacy reader source identity changed');
const bundled=JSON.parse(await readFile(join(root,'public/newsdata/insight_latest.json'),'utf8'));
let bytes=null,available=true,browser;
const server=await createServer({root,configFile:false,base:'/',server:{host:'127.0.0.1',port:0,https:{key:await readFile(process.env.LEGACY_TLS_KEY),cert:await readFile(process.env.LEGACY_TLS_CERT)}},plugins:[{
 name:'archived-publication-test-transport',
 configureServer(vite){
  vite.middlewares.use((req,res,next)=>{
   if(req.url==='/__legacy'){res.writeHead(200,{'Content-Type':'text/html'});res.end('<!doctype html><html><body>Legacy reader replay</body></html>');return;}
   if(req.url?.startsWith('/__candidate/newsdata/insight_latest.json')){
    if(!available||!bytes){res.writeHead(503);res.end();return;}
    res.writeHead(200,{'Content-Type':'application/json','Content-Length':bytes.length,'Cache-Control':'no-store'});res.end(bytes);return;
   }
   next();
  });
 }
}]});
try{
 await server.listen();
 const origin='https://127.0.0.1:'+server.httpServer.address().port;
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({ignoreHTTPSErrors:true});
 const page=await context.newPage();
 await page.goto(origin+'/__legacy');
 await page.evaluate(async()=>{const {saveSharedPublicationBase}=await import('/src/utils/sharedPublication.js');saveSharedPublicationBase(location.origin+'/__candidate/');});
 const read=()=>page.evaluate(async()=>{
  const api=await import('/src/adapters/insightSnapshotFetcher.js');
  const value=await api.loadInsightSnapshot({allowStale:true});
  if(!value)return null;
  const pool=api.buildInsightSnapshotPool(value,Date.now()).pool;
  const rows=await api.createSnapshotRawFetcher(value)('now');
  return {fetchedAt:value.fetchedAt,stories:value.stories.length,revisionRows:value.stories.filter(row=>row.revisionHistory?.length).length,
    registry:!!value.storyRegistry,pool:pool.length,nowRows:rows.length,allDated:pool.every(row=>row.publishedAt>0&&row.publishedAt<=Date.now())};
 });
 for(const day of ['08','09','10']){
  try{
   bytes=await readFile(join(folder,'edition-'+day+'.json'));
   const input=JSON.parse(bytes),clock=Number(input.fetchedAt);
   await page.clock.setFixedTime(new Date(clock+1000));
   const value=await read(),revisionRows=input.stories.filter(row=>row.revisionHistory?.length).length;
   report.editions.push({day,bytes:bytes.length,stories:input.stories.length,schema:input.schemaVersion,revisionRows,registryRecords:input.storyRegistry?.records?.length||0,reader:value,passed:bytes.length<=3000000&&!!input.storyRegistry&&value?.fetchedAt===clock&&value?.stories===input.stories.length&&value?.revisionRows===revisionRows&&value?.registry===true&&value?.pool>0&&value?.allDated===true});
  }catch(error){report.editions.push({day,passed:false,error:String(error)});}
  await save();
 }
 available=false;
 for(const [id,clock,expected] of [['usable-bundled-fallback',Number(bundled.fetchedAt)+1000,Number(bundled.fetchedAt)],['expired-bundled-fallback',Number(bundled.fetchedAt)+49*3600000,null]]){
  try{await page.clock.setFixedTime(new Date(clock));const actual=(await read())?.fetchedAt??null;report.fallback.push({id,expected,actual,passed:actual===expected});}
  catch(error){report.fallback.push({id,passed:false,error:String(error)});}
 }
 await context.close();
 const sites=[{label:'public producer',root:'https://reallakshman19.github.io/NWv-7/'}];
 if(process.env.NETLIFY_PUBLIC_URL)sites.push({label:'configured Netlify relay',root:new URL('/api/public/publication/',process.env.NETLIFY_PUBLIC_URL).href});
 else report.live.push({host:'configured Netlify relay',status:'NOT_RUN: no configured URL'});
 await Promise.all(sites.flatMap(site=>SHARED_PUBLICATION_PATHS.map(async path=>{
  try{const response=await fetch(new URL(path,site.root),{signal:AbortSignal.timeout(15000)});const raw=await response.text();JSON.parse(raw);report.live.push({host:site.label,path,status:response.status,bytes:Buffer.byteLength(raw),passed:response.ok});}
  catch(error){report.live.push({host:site.label,path,passed:false,error:String(error)});}
 })));
 await save();
 if(report.editions.filter(row=>row.passed).length!==3||report.fallback.some(row=>!row.passed)||report.live.some(row=>row.passed===false))process.exitCode=1;
}finally{await save();await browser?.close();await server.close();}
