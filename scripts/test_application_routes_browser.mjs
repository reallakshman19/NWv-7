// Actual application routing and inspector interaction, using the same local
// browser environment as the existing recovery and ownership tests.
// This tests offline/degraded delivery; it does not simulate live-provider success.
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
if(process.platform==='win32')assert.equal(path.parse(process.cwd()).root.toLowerCase(),'d:\\','Browser workspace must be D:');
const base='http://127.0.0.1:4221';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4221','--strictPort','--base','/'],{stdio:'ignore'});
const routes=[
 ['/','main.main-content',null],
 ['/weather','.weather-page',null],
 ['/up-ahead','.up-ahead-page',null],
 ['/markets','#market-workspace',null],
 ['/insight','.modern-container',null],
 ['/newspaper','.mode-newspaper',null],
 ['/following','.following-page__content','Following'],
 ['/following/route-smoke-not-found','main.following-page','Topic not found'],
 ['/my-planner','main.main-content','My Planner'],
 ['/settings','.settings-content','Settings'],
 ['/refresh','.refresh-page','Refresh Content'],
 ['/tech-social','main.main-content','Buzz Hub'],
 ['/more','.dashboard-grid','More'],
 ['/data-health','.obs-inspector','Data Health — Operations Console'],
];
let browser;const results=[];
const record=async(meta,task)=>{try{await task();results.push({...meta,ok:true});}catch(error){results.push({...meta,ok:false,error:String(error)});console.warn('Route check failed',meta,String(error));}};
const checkInspector=async(page)=>{
 const control=page.getByTestId('unified-health-control');
 assert.equal(await control.count(),1,'unified control');
 if(await page.locator('#operations-console-page').count()){
  await control.click();
  await page.locator('#operations-console-page').locator('.obs-inspector').waitFor({state:'visible'});
  assert.equal(await page.getByRole('dialog',{name:'Developer health'}).count(),0);
  return;
 }
 await control.click();
 const dialog=page.getByRole('dialog',{name:'Developer health'});
 await dialog.waitFor({state:'visible'});
 await dialog.locator('.obs-quick').waitFor({state:'visible'});
 assert.equal(await dialog.getAttribute('aria-modal'),'false');
 await dialog.getByRole('button',{name:'Operations console',exact:true}).click();
 await dialog.locator('.obs-inspector').waitFor({state:'visible'});
 await dialog.getByRole('button',{name:'Quick view',exact:true}).click();
 await dialog.locator('.obs-quick').waitFor({state:'visible'});
 await dialog.getByRole('button',{name:'Close developer health'}).click();
 await dialog.waitFor({state:'hidden'});
};
try{
 let ready=false;
 for(let i=0;i<100;i++){try{if((await fetch(base)).ok){ready=true;break;}}catch{/* starting */}await new Promise(r=>setTimeout(r,300));}
 assert.ok(ready,'Vite ready');browser=await chromium.launch({headless:true});
 for(const width of [1366,390]){
  const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
  await context.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
  const page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  for(const [route,selector,heading] of routes){
   await record({width,route},async()=>{
    await page.goto(base+'/#'+route,{waitUntil:'domcontentloaded'});
    await page.locator(selector).first().waitFor({state:'visible',timeout:90000});
    if(heading)await page.getByRole('heading',{name:heading,exact:true}).first().waitFor({state:'visible',timeout:90000});
    assert.equal(await page.locator('.error-boundary').count(),0,route+' error boundary');
    await checkInspector(page);
   });
   // A failed route must not leave an open inspector or poisoned page.
   if(!results.at(-1).ok)await page.goto('about:blank').catch(()=>{});
  }
  await record({width,route:'followed-topic-detail'},async()=>{
   await page.goto(base+'/#/following',{waitUntil:'domcontentloaded'});
   const topic='R13 local weather';
   await page.getByRole('textbox',{name:'Topic name'}).fill(topic);
   await page.getByRole('button',{name:'Follow',exact:true}).click();
   await page.getByRole('link',{name:topic,exact:true}).click();
   await page.getByRole('heading',{name:topic,exact:true}).waitFor({state:'visible',timeout:90000});
   await checkInspector(page);
  });
  if(width===390)await record({width,route:'mobile-console-workflow'},async()=>{
   await page.goto(base+'/#/data-health',{waitUntil:'domcontentloaded'});
   const consoleRoot=page.locator('#operations-console-page .obs-inspector');
   await consoleRoot.waitFor({state:'visible'});
   const screenshot=async name=>{await mkdir('artifacts/observability',{recursive:true});await page.screenshot({path:'artifacts/observability/mobile-console-'+name+'.png',fullPage:true});};
   const checkWidth=async()=>{const box=await consoleRoot.boundingBox();assert.ok(box&&box.x>=-1&&box.x+box.width<=width+1,'Console exceeds mobile viewport');};
   await checkWidth();await screenshot('overview');
   await consoleRoot.getByRole('button',{name:'Incidents',exact:true}).click();
   await consoleRoot.getByRole('group',{name:'Incident scope'}).getByRole('button',{name:'Application',exact:true}).click();
   await consoleRoot.getByRole('group',{name:'Incident state'}).getByRole('button',{name:'All',exact:true}).click();
   await consoleRoot.getByRole('heading',{name:'Incident chronology',exact:true}).waitFor({state:'visible'});
   await checkWidth();assert.ok(await consoleRoot.locator('.obs-issue').count()<=8,'Mobile incident page exceeds its eight-row budget');await screenshot('incidents');
   const next=consoleRoot.getByRole('button',{name:'Next incidents',exact:true});
   if(await next.count()&&await next.isEnabled()){await next.click();assert.ok(await consoleRoot.getByRole('button',{name:'Previous incidents',exact:true}).isEnabled(),'Incident pagination did not advance');await consoleRoot.getByRole('button',{name:'Previous incidents',exact:true}).click();}
   const issue=consoleRoot.locator('.obs-issue').first();
   if(await issue.count()){await issue.click();await consoleRoot.getByLabel('Identifier',{exact:true}).waitFor({state:'visible'});assert.ok(await consoleRoot.getByLabel('Identifier',{exact:true}).inputValue(),'Incident investigation identity');await consoleRoot.getByRole('heading',{name:'Incident chronology',exact:true}).waitFor({state:'visible'});await page.waitForFunction(()=>{const el=document.querySelector('.obs-investigation');if(!el)return false;const r=el.getBoundingClientRect();return r.top>=-2&&r.top<innerHeight-80;});await screenshot('incident-selection');}
   await consoleRoot.getByRole('button',{name:'Traces',exact:true}).click();
   await consoleRoot.getByRole('heading',{name:'Execution investigation',exact:true}).waitFor({state:'visible'});
   await checkWidth();await screenshot('traces');
   await consoleRoot.getByRole('button',{name:'Storage',exact:true}).click();
   await consoleRoot.getByRole('heading',{name:'Recording and storage',exact:true}).waitFor({state:'visible'});
   await consoleRoot.getByLabel('Repository',{exact:true}).waitFor({state:'visible'});
   assert.equal(await consoleRoot.getByRole('button',{name:'Connect',exact:true}).isEnabled(),false,'Unspecified private target must not connect');
   await checkWidth();await screenshot('storage');
  });
  await record({width,route:'uncaught-page-errors'},async()=>assert.deepEqual(errors,[]));
  await context.close();
 }
 const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
 await context.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
 await context.addInitScript(()=>{
  window.__diagnosticDenials=0;
  const Native=window.Worker;
  window.Worker=class extends Native{
   constructor(url,options){
    if(String(url).includes('/data/observability/worker.js')){window.__diagnosticDenials++;throw new DOMException('Diagnostic worker denied by browser test','SecurityError');}
    super(url,options);
   }
  };
 });
 const page=await context.newPage();
 for(const [route,selector] of routes.filter(row=>['/','/markets','/following','/settings'].includes(row[0]))){
  await record({width:390,route,diagnosticWorkerDenied:true},async()=>{
   await page.goto(base+'/#'+route,{waitUntil:'domcontentloaded'});
   await page.locator(selector).first().waitFor({state:'visible',timeout:90000});
   assert.equal(await page.locator('.error-boundary').count(),0);
   await page.waitForFunction(()=>window.__diagnosticDenials>0);
   await checkInspector(page);
  });
  if(!results.at(-1).ok)await page.goto('about:blank').catch(()=>{});
 }
 await context.close();
}finally{
 await mkdir('artifacts/observability',{recursive:true});
 await writeFile('artifacts/observability/application-route-reconciliation.json',JSON.stringify({scope:'local offline/degraded browser route and inspector checks; no production deployment',results},null,2));
 console.log(JSON.stringify({results},null,2));
 await browser?.close();server.kill();
 if(results.some(row=>!row.ok))process.exitCode=1;
}
