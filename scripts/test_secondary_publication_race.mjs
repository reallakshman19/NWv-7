// Actual production adapters, immutable producer bytes over sockets, no substituted fetch/data.
// Scope: acquisition ownership only; not actual visible route certification.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {mkdir,writeFile,rm} from 'node:fs/promises';
import {startPublicationBrowserServers} from './shared_publication_browser_server.mjs';
import {gitPublicationBytes} from './publication_git_editions.mjs';
const out='artifacts/secondary-publication-race',entry='__secondary_publication_probe.html';
const cases=[
 {name:'buzz',path:'newsdata/buzz_retained_latest.json',clock:'generatedAt',revisions:['0472668ce672531a964451fc42a26ba5005dd84e','22a45b3558fa6aa9f3c282aed20d66d17dd0af20']},
 {name:'breaking',path:'newsdata/breaking_latest.json',clock:'fetchedAt',revisions:['98b7b5c1dbf3306afe15d65c9e36c65b59dfbdd3','c2c3d1554de4a999d6b0e96a6813d7ad6f6ec8dd']}
];
const results=[];let vite,browser;
await mkdir(out,{recursive:true});await writeFile(entry,'<!doctype html><title>Actual secondary publication ownership</title>',{flag:'wx'});
try{
 vite=await createServer({publicDir:false,server:{host:'127.0.0.1',port:0,strictPort:true,hmr:false},logLevel:'error'});await vite.listen();
 const origin='http://127.0.0.1:'+vite.httpServer.address().port;
 browser=await chromium.launch({headless:true,...(process.env.NW_BROWSER?{executablePath:process.env.NW_BROWSER}:{})});
 for(const fixture of cases){
  const servers=await startPublicationBrowserServers(undefined,{revisions:fixture.revisions});
  try{
   const values=fixture.revisions.map(ref=>JSON.parse(gitPublicationBytes(ref,fixture.path)));
   assert.ok(values[1][fixture.clock]>values[0][fixture.clock]);
   for(const width of [1366,390]){
    const ctx=await browser.newContext({viewport:{width,height:900},ignoreHTTPSErrors:true});
    const page=await ctx.newPage();const result={name:fixture.name,width,pass:false};
    try{
     const allowed=new Set([origin,new URL(servers.shared).origin]);
     await ctx.route('**/*',r=>{const u=new URL(r.request().url());return allowed.has(u.origin)&&!(u.origin===origin&&u.pathname==='/'+fixture.path)?r.continue():r.abort();});
     await page.goto(origin+'/'+entry);
     await page.clock.setFixedTime(new Date(servers.editions[1].committedAt+60000));
     servers.setPhase('edition-old');const start=servers.log.length;servers.delayNextPinned(1800,fixture.path);
     await page.evaluate(async({shared,name})=>{
      const p=await import('/src/utils/publicationEdition.js');
      const {saveSharedPublicationBase}=await import('/src/utils/sharedPublication.js');
      saveSharedPublicationBase(shared);
      const edition=await(await fetch(shared+'publication-manifest.json')).json();p.acceptPublicationEdition(shared,edition,Date.now()+3600000);
      window.__load=name==='buzz'?(await import('/src/adapters/buzzRetentionFetcher.js')).loadBuzzRetainedSnapshot:(await import('/src/adapters/breakingSnapshotFetcher.js')).loadBreakingSnapshot;
      const tasks=Array.from({length:20},()=>window.__load());window.__old=Promise.all(tasks);
      window.__oldJoined=tasks.every(x=>x===tasks[0]);
     },{shared:servers.shared,name:fixture.name});
     const until=Date.now()+10000;while(!servers.log.slice(start).some(x=>x.started)&&Date.now()<until)await new Promise(r=>setTimeout(r,25));
     assert.ok(servers.log.slice(start).some(x=>x.started),'old real socket not held');
     servers.setPhase('edition-new');
     const receipt=await page.evaluate(async({shared,clock})=>{
      const p=await import('/src/utils/publicationEdition.js');
      const next=await(await fetch(shared+'publication-manifest.json')).json();p.acceptPublicationEdition(shared,next,Date.now()+3600000);
      const tasks=Array.from({length:20},()=>window.__load());const joined=tasks.every(x=>x===tasks[0]);
      const rows=await Promise.all(tasks),old=await window.__old;
      return {oldJoined:window.__oldJoined,newJoined:joined,newSame:rows.every(x=>x===rows[0]),newAt:rows[0]?.[clock],oldAt:old[0]?.[clock]??null};
     },{shared:servers.shared,clock:fixture.clock});
     const reads=fixture.revisions.map(ref=>servers.log.slice(start).filter(x=>x.remote&&x.status===200&&x.file==='edition/'+ref+'/'+fixture.path).length);
     Object.assign(result,receipt,{reads,expected:values[1][fixture.clock]});
     assert.ok(receipt.oldJoined&&receipt.newJoined&&receipt.newSame);
     assert.equal(receipt.newAt,values[1][fixture.clock]);assert.deepEqual(reads,[1,1]);
     result.pass=true;
    }catch(error){result.error=error.message;}
    finally{results.push(result);console.log('SECONDARY_PUBLICATION_RACE '+JSON.stringify(result));await ctx.close();}
   }
  }finally{await servers.close();}
 }
}finally{await browser?.close();await vite?.close();await rm(entry,{force:true});await writeFile(out+'/results.json',JSON.stringify({scope:'actual adapters over real sockets, not visible UI',results},null,2));}
assert.equal(results.filter(x=>x.pass).length,4);
