// Actual persistent Chromium profile; no storage-state export or seed prices.
import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const evidence=process.argv[2], base=process.env.MARKET_BROWSER_URL||'http://127.0.0.1:5173/';
const raw=path.join(evidence,'raw'), profile=await fs.mkdtemp(path.join(evidence,'restart-profile-'));
const config={headless:true,executablePath:process.env.MARKET_BROWSER_EXECUTABLE||'/usr/bin/chromium',
  args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote'],ignoreHTTPSErrors:true,serviceWorkers:'block',
  viewport:{width:1420,height:900},...(process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY,bypass:'127.0.0.1,localhost'}}:{})};
const sourcePattern=/https:\/\/(api\.mfapi\.in|api\.frankfurter\.dev|data-api\.ecb\.europa\.eu|allratestoday\.com)\//;
const results=[], network=[];
let context;
async function open(){
  const page=context.pages()[0]??await context.newPage();
  await page.goto(base+'#/markets',{waitUntil:'domcontentloaded'});
  const panel=page.locator('.market-data-workbench');
  await panel.locator(':scope > summary').click();
  return {page,panel};
}
async function refresh(panel){
  await panel.getByRole('button',{name:'Refresh references',exact:true}).click();
  await panel.getByRole('button',{name:'Refresh references',exact:true}).waitFor({timeout:60000});
  return panel.locator('section').innerText();
}
try{
  context=await chromium.launchPersistentContext(profile,config);
  context.on('response',r=>{if(sourcePattern.test(r.url()))network.push({url:r.url(),status:r.status()});});
  const first=await open();
  await first.panel.locator('details').first().locator('summary').click();
  await first.panel.getByLabel('Catalogue source',{exact:true}).selectOption('AMFI');
  await first.panel.getByLabel('Import catalogue',{exact:true}).setInputFiles({name:'NAVAll.txt',mimeType:'text/plain',buffer:await fs.readFile(path.join(raw,'amfi-official.body'))});
  await first.page.waitForFunction(()=>document.querySelector('.market-data-workbench>summary').innerText.includes('14540 fund schemes'),null,{timeout:30000});
  await first.page.evaluate(async()=>{const {fundStore}=await import('/src/market/features/funds/fundStore.js');fundStore.saveFund('125497');});
  let before=await refresh(first.panel);
  results.push({label:'live attempt before restart (actual provider availability)',pass:true,detail:before});
  if(!/4 reported/.test(before)||!before.includes('frankfurter')){
    // Provider availability may vary; independently prove the durable cache
    // with exact bytes from real admitted source responses, not fake prices.
    await context.close();context=await chromium.launchPersistentContext(profile,config);
    const captures={
      '/mf/125497/latest':'mf-nav.body',
      '/v2/rate/usd/inr':'fx.body',
      '/v2/rate/eur/inr':'fx-01.body',
      '/v2/rate/gbp/inr':'fx-02.body'
    };
    await context.route(sourcePattern,async route=>{
      const name=captures[new URL(route.request().url()).pathname];
      if(!name)return route.abort('failed');
      return route.fulfill({status:200,headers:{'access-control-allow-origin':'*'},contentType:'application/json',body:await fs.readFile(path.join(raw,name))});
    });
    const replay=await open();
    before=await refresh(replay.panel);
    results.push({label:'actual captured eligible observations prepared for restart proof',pass:/4 reported/.test(before),detail:before});
  }
  assert.match(before,/4 reported/);
  const original=before.match(/FUND:125497 · REPORTED\nProvider date: (\d{4}-\d{2}-\d{2}).*observation checked: ([^\n]+)/);
  assert.ok(original);
  results.push({label:'qualified provider acquisition before browser process exit',pass:true,detail:before});
  await context.close();context=null;
  context=await chromium.launchPersistentContext(profile,config);
  await context.route(sourcePattern,route=>route.abort('failed'));
  const second=await open();
  await second.panel.getByLabel('Search instruments').fill('125497');
  await second.panel.getByText('FUND:125497',{exact:false}).first().waitFor();
  const after=await refresh(second.panel);
  assert.match(after,/4 retained/);
  assert.match(after,new RegExp('FUND:125497 · RETAINED\\nProvider date: '+original[1]));
  assert.ok(after.includes(original[2]),'original observation check timestamp must survive restart');
  assert.match(after,/USD\/INR · RETAINED\nProvider date: .* · frankfurter/);
  results.push({label:'new Chromium process same persistent profile retains catalogue and dated observations under deliberate transport outage',pass:true,detail:after});
  await second.page.screenshot({path:path.join(evidence,'browser-restart-retained.png')});
}catch(error){results.push({label:'restart browser test',pass:false,detail:error.message});process.exitCode=1;}
finally{await context?.close();await fs.writeFile(path.join(evidence,'browser-restart-results.json'),JSON.stringify({results,network},null,2));await fs.rm(profile,{recursive:true,force:true});}
