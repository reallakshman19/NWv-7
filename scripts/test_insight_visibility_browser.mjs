// Actual browser tab lifecycle and actual hook over historical Git publication sockets.
import assert from 'node:assert/strict';
import {startNativeChromium} from './native_chromium_session.mjs';
import {createServer} from 'vite';
import {mkdir,writeFile,rm} from 'node:fs/promises';
import {startPublicationBrowserServers} from './shared_publication_browser_server.mjs';
import {gitPublicationBytes,INSIGHT_INCIDENT_OLD,INSIGHT_INCIDENT_NEW} from './publication_git_editions.mjs';
const dependencies='__insight_visibility_dependencies.js';
const entry='__insight_visibility_probe.html',out='artifacts/insight-visibility-browser';
const path='newsdata/insight_story_first/manifest.json';
let vite,servers,browser,native;
const results=[],preconditions=[];
await mkdir(out,{recursive:true});
await writeFile(entry,'<!doctype html><html><body><main id="root"></main></body></html>',{flag:'wx'});
await writeFile(dependencies,"export {default as React} from 'react'; export {createRoot} from 'react-dom/client';",{flag:'wx'});
try{
 servers=await startPublicationBrowserServers(undefined,{revisions:[INSIGHT_INCIDENT_OLD,INSIGHT_INCIDENT_NEW]});
 const [old,next]=servers.editions;
 const oldManifest=JSON.parse(gitPublicationBytes(old.revision,path)),newManifest=JSON.parse(gitPublicationBytes(next.revision,path));
 assert.ok(newManifest.referenceMs-oldManifest.referenceMs>=7*3600000,'actual reader reference must advance over the incident');
 const oldTitles=new Set(oldManifest.stories.map(s=>s.title));
 const newTitle=newManifest.stories[0].title;
 assert.ok(!oldTitles.has(newTitle),'genuine new-only reader headline required');
 assert.notEqual(old.files[path].blob,next.files[path].blob,'reader content must change');
 console.log('INSIGHT_VISIBILITY_INPUT '+JSON.stringify({old:old.revision,next:next.revision,oldReference:oldManifest.referenceMs,newReference:newManifest.referenceMs,oldBlob:old.files[path].blob,newBlob:next.files[path].blob}));
 vite=await createServer({publicDir:false,server:{host:'127.0.0.1',port:0,strictPort:true,hmr:false},logLevel:'error'});
 await vite.listen();
 const origin='http://127.0.0.1:'+vite.httpServer.address().port;
 // Headful Chromium under Xvfb, not a replaced visibilityState getter.
 native=await startNativeChromium();browser=native.browser;
 for(const width of [1366,390]){
  const ctx=await browser.newContext({viewport:{width,height:900},ignoreHTTPSErrors:true});
  const page=await ctx.newPage();
  const allowed=new Set([origin,new URL(servers.shared).origin]);
  await ctx.route('**/*',r=>allowed.has(new URL(r.request().url()).origin)?r.continue():r.abort());
  servers.setPhase('edition-old');
  await page.goto(origin+'/'+entry);
  await page.bringToFront();
  await page.evaluate(async({shared})=>{
   const {React,createRoot}=await import('/__insight_visibility_dependencies.js');
   const {useStoryFirstPublication}=await import('/src/hooks/useStoryFirstPublication.js');
   const {saveSharedPublicationBase}=await import('/src/utils/sharedPublication.js');
   const p=await import('/src/utils/publicationEdition.js');
   saveSharedPublicationBase(shared);
   const edition=await(await fetch(shared+'publication-manifest.json')).json();
   p.acceptPublicationEdition(shared,edition,Date.now()+3600000);
   function Probe(){const value=useStoryFirstPublication();return React.createElement('article',{'data-reference':value.manifest?.referenceMs||0},value.manifest?.stories?.[0]?.title||value.error||'Loading');}
   createRoot(document.getElementById('root')).render(React.createElement(Probe));
  },{shared:servers.shared});
  await page.locator('article[data-reference="'+oldManifest.referenceMs+'"]').waitFor({timeout:30000});
  assert.equal(await page.locator('article').textContent(),oldManifest.stories[0].title);
  const before=await page.evaluate(()=>performance.timeOrigin);
  // Chromium's automation focus emulation can keep every document visible.
  // Disable it for both actual tabs. Open a normal sibling tab in the same window.
  const cdp=await ctx.newCDPSession(page);
  await cdp.send('Emulation.setFocusEmulationEnabled',{enabled:false});
  const opened=ctx.waitForEvent('page');
  await page.evaluate(url=>window.open(url,'_blank'),origin+'/'+entry);
  const sibling=await opened;
  await sibling.waitForLoadState('domcontentloaded');
  const siblingCdp=await ctx.newCDPSession(sibling);
  await siblingCdp.send('Emulation.setFocusEmulationEnabled',{enabled:false});
  const primaryTarget=(await cdp.send('Target.getTargetInfo')).targetInfo.targetId;
  const siblingTarget=(await siblingCdp.send('Target.getTargetInfo')).targetInfo.targetId;
  const primaryWindow=await cdp.send('Browser.getWindowForTarget',{targetId:primaryTarget});
  const siblingWindow=await siblingCdp.send('Browser.getWindowForTarget',{targetId:siblingTarget});
  await siblingCdp.send('Target.activateTarget',{targetId:siblingTarget});
  const state=()=>page.evaluate(()=>({visibility:document.visibilityState,focus:document.hasFocus()}));
  console.log('INSIGHT_VISIBILITY_TAB '+JSON.stringify({width,primaryWindow:primaryWindow.windowId,siblingWindow:siblingWindow.windowId,primary:await state(),sibling:await sibling.evaluate(()=>({visibility:document.visibilityState,focus:document.hasFocus()}))}));
  assert.equal(primaryWindow.windowId,siblingWindow.windowId,'both must be actual tabs in same browser window');
  const precondition={width,initial:await state(),sameWindow:primaryWindow.windowId===siblingWindow.windowId,status:'NOT_OBSERVED'};
  preconditions.push(precondition);
  try{
   await page.waitForFunction(()=>document.visibilityState==='hidden',null,{polling:100,timeout:15000});
   precondition.status='OBSERVED';
  }catch(error){
   precondition.final=await state();
   precondition.reason='Chromium never exposed native hidden visibility after sibling activation';
   console.warn('INSIGHT_VISIBILITY_PRECONDITION '+JSON.stringify(precondition));
   await page.screenshot({path:out+'/precondition-'+width+'.png'}).catch(()=>{});
   await ctx.close();
   continue; // Record both viewport preconditions; do not pass an unobserved case.
  }
  const start=servers.log.length;
  servers.setPhase('edition-new');
  const changed=await page.evaluate(async({shared,path})=>{
   const p=await import('/src/utils/publicationEdition.js');
   const edition=await(await fetch(shared+'publication-manifest.json')).json();
   const paths=p.acceptPublicationEdition(shared,edition,Date.now()+3600000);
   if(!paths?.includes(path))throw Error('actual reader pointer unchanged');
   for(let i=0;i<3;i++)window.dispatchEvent(new CustomEvent(p.PUBLICATION_CHANGE_EVENT,{detail:{paths,revision:edition.revision}}));
   return {visibility:document.visibilityState,paths:paths.length};
  },{shared:servers.shared,path});
  assert.equal(changed.visibility,'hidden');
  await new Promise(r=>setTimeout(r,750));
  assert.equal(servers.log.slice(start).filter(x=>x.file.endsWith(path)).length,0,'no hidden reader acquisition');
  assert.equal(await page.locator('article').getAttribute('data-reference'),String(oldManifest.referenceMs));
  assert.equal(await page.locator('article').textContent(),oldManifest.stories[0].title);
  await cdp.send('Target.activateTarget',{targetId:primaryTarget});
  await page.waitForFunction(()=>document.visibilityState==='visible',null,{polling:100,timeout:15000});
  await page.locator('article[data-reference="'+newManifest.referenceMs+'"]').waitFor({timeout:30000});
  assert.equal(await page.locator('article').textContent(),newTitle,'new-only reader title rendered');
  const reads=servers.log.slice(start).filter(x=>x.remote&&x.file==='edition/'+next.revision+'/'+path&&x.status===200);
  assert.equal(reads.length,1,'three invalidations coalesce into one reader fetch');
  assert.equal(await page.evaluate(()=>performance.timeOrigin),before);
  results.push({width,old:oldManifest.referenceMs,next:newManifest.referenceMs,hiddenReads:0,visibleReads:reads.length,invalidations:3,oldTitle:oldManifest.stories[0].title,newTitle,documentUnchanged:true});
  await page.screenshot({path:out+'/hook-'+width+'.png'});await ctx.close();
 }
}finally{
 await native?.close();await vite?.close();await servers?.close();await rm(entry,{force:true});await rm(dependencies,{force:true});
 await writeFile(out+'/results.json',JSON.stringify({scope:'actual hook and headful tab visibility; not full Insight route',preconditions,results},null,2));
}
assert.equal(results.length,2,'Both real hidden/resume journeys must execute; consult preconditions for unobserved environments');console.log('INSIGHT_VISIBILITY_BROWSER '+JSON.stringify(results));
