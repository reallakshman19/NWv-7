import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const dir=process.argv[2],base=process.env.MARKET_BROWSER_URL||'http://127.0.0.1:5180/';
const browser=await chromium.launch({headless:true,executablePath:process.env.MARKET_BROWSER_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote'],...(process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY,bypass:'127.0.0.1,localhost'}}:{})});
const context=await browser.newContext({viewport:{width:1420,height:900},serviceWorkers:'block',ignoreHTTPSErrors:true}),page=await context.newPage(),results=[],errors=[];
page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
const work=page.locator('.market-data-workbench'),panel=work.locator('details:has(> summary:text("Local daily report database (ZIP / CSV)"))');
async function open(el){await el.waitFor();if(!await el.evaluate(n=>n.open))await el.locator(':scope > summary').click();}
async function verify(id){
 await page.locator('#market-'+id+'-content').waitFor();await open(work);await open(panel);await panel.getByText(/2 locally saved venue\/session reports/).waitFor();
 await panel.getByLabel('Research exact instrument').fill('NSE:TECHM');await panel.getByRole('button',{name:'Load observed daily history'}).click();
 await panel.getByLabel('Exact listing').waitFor();assert.match(await panel.getByLabel('Exact listing').innerText(),/NSE:TECHM.*2 bars/);assert.match(await panel.innerText(),/not live/);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+3));
}
try{
 await page.goto(base+'#/markets',{waitUntil:'domcontentloaded'});await open(work);await open(panel);await panel.getByLabel('Report exchange').selectOption('NSE');
 const files=await Promise.all(['20261127','20261130'].map(async d=>({name:'BhavCopy_NSE_CM_0_0_0_'+d+'_F_0000.csv.zip',mimeType:'application/zip',buffer:await fs.readFile(path.join(dir,'raw','nse-bhav-'+d+'.body'))})));
 await panel.getByLabel('Import dated reports').setInputFiles(files);await panel.getByText(/2 new sessions/).waitFor({timeout:90000});
 const trips=[['equity','desktop'],['portfolio','desktop'],['funds','desktop'],['health','desktop'],['indices','desktop'],['currency-macro','desktop'],['lab','desktop'],['ipo-events','desktop'],['equity','mobile'],['funds','mobile'],['portfolio','mobile'],['overview','mobile']];
 for(const [id,device] of trips){
  try{
   await page.setViewportSize(device==='mobile'?{width:390,height:844}:{width:1420,height:900});
   if(device==='desktop')await page.locator('#market-tab-'+id).click();
   else if(['overview','indices','equity','funds'].includes(id))await page.locator('#market-mobile-tab-'+id).click();
   else{await page.locator('#market-mobile-more-btn').click();await page.getByRole('menuitem',{name:/Portfolio Personal portfolio/}).click();}
   await verify(id);results.push({id,device,pass:true});console.log('PASS',device,id);
   if(id==='portfolio'&&device==='mobile')await page.screenshot({path:path.join(dir,'mobile-cross-workspace-portfolio.png')});
  }catch(e){results.push({id,device,pass:false,detail:e.message});console.log('FAIL',device,id,e.message);}
 }
}finally{await fs.writeFile(path.join(dir,'workspace-results.json'),JSON.stringify({results,errors},null,2));await browser.close();}
if(results.some(r=>!r.pass)||errors.length)process.exitCode=1;
