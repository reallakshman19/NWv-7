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
 ['/data-health','.obs-inspector','Data Health'],
];
let browser;const results=[];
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
   await page.goto(base+'/#'+route,{waitUntil:'domcontentloaded'});
   await page.locator(selector).first().waitFor({state:'visible',timeout:90000});
   if(heading)await page.getByRole('heading',{name:heading,exact:true}).first().waitFor({state:'visible',timeout:90000});
   assert.equal(await page.locator('.error-boundary').count(),0,route+' error boundary');
   const control=page.getByTestId('unified-health-control');
   assert.equal(await control.count(),1,route+' unified control');
   await control.click();
   const dialog=page.getByRole('dialog',{name:'Developer health'});
   await dialog.waitFor({state:'visible'});
   await dialog.locator('.obs-inspector').waitFor({state:'visible'});
   await dialog.getByRole('button',{name:'Close developer health'}).click();
   await dialog.waitFor({state:'hidden'});
   results.push({width,route,rendered:true,inspector:true});
  }
  assert.deepEqual(errors,[],width+' uncaught page errors');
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
  await page.goto(base+'/#'+route,{waitUntil:'domcontentloaded'});
  await page.locator(selector).first().waitFor({state:'visible',timeout:90000});
  assert.equal(await page.locator('.error-boundary').count(),0);
  results.push({width:390,route,rendered:true,diagnosticWorkerDenied:true});
 }
 await page.waitForFunction(()=>window.__diagnosticDenials>0);
 await page.getByTestId('unified-health-control').click();
 await page.getByRole('dialog',{name:'Developer health'}).locator('.obs-inspector').waitFor({state:'visible'});
 await page.getByRole('button',{name:'Close developer health'}).click();
 await context.close();
}finally{
 await mkdir('artifacts/observability',{recursive:true});
 await writeFile('artifacts/observability/application-route-reconciliation.json',JSON.stringify({scope:'local offline/degraded browser route and inspector checks; no production deployment',results},null,2));
 console.log(JSON.stringify({results},null,2));
 await browser?.close();server.kill();
}
