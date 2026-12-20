import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const dir=process.argv[2],old=process.argv[3],tag=process.env.MARKET_BROWSER_TAG||'',base=process.env.MARKET_BROWSER_URL||'http://127.0.0.1:5173/';
const read=async f=>JSON.parse(await fs.readFile(path.join(dir,f),'utf8'));
const nse=await read('nse-expected.json'),expected=await read('expected.json');
const browser=await chromium.launch({headless:true,executablePath:process.env.MARKET_BROWSER_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote'],...(process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY,bypass:'127.0.0.1,localhost'}}:{})});
const context=await browser.newContext({viewport:{width:1420,height:900},serviceWorkers:'block',ignoreHTTPSErrors:true,acceptDownloads:true});
const page=await context.newPage(),results=[],network=[],errors=[];
page.setDefaultTimeout(16000);
page.on('pageerror',e=>errors.push(e.message));
context.on('response',r=>{if(/https:\/\/(api\.mfapi\.in|api\.frankfurter\.dev|data-api\.ecb\.europa\.eu|allratestoday\.com)\//.test(r.url()))network.push({url:r.url(),status:r.status()});});
async function check(label,fn){console.log('START',label);try{const detail=await fn();results.push({label,pass:true,detail});console.log('PASS',label);}catch(e){results.push({label,pass:false,detail:e.message});console.log('FAIL',label,e.message);await page.screenshot({path:path.join(dir,tag+'failure-'+results.length+'.png')}).catch(()=>{});}await fs.writeFile(path.join(dir,tag+'browser-results.json'),JSON.stringify({results,network,errors},null,2));}
const work=page.locator('.market-data-workbench');
async function open(selector,root=work){const el=root.locator(selector);await el.waitFor();if(!await el.evaluate(x=>x.open))await el.locator(':scope > summary').click();return el;}
async function workbench(){await work.waitFor();if(!await work.evaluate(x=>x.open))await work.locator(':scope > summary').click();}
const code=expected.ledger.find(r=>r.code==='135762')?.code??expected.ledger[0].code;
const chosen=expected.ledger.find(r=>r.code===code);
const equity=nse.benchmarks[0],equitySymbol=equity.key.split(':')[1];
const equityFiles=nse.files.map(f=>path.join(dir,f));
async function photo(name){await page.screenshot({path:path.join(dir,tag+name+'.png'),fullPage:false});}
try{
 await page.goto(base+'#/markets',{waitUntil:'domcontentloaded'});await workbench();
 await check('M01 actual official master in browser, exact equity/fund lookup',async()=>{
  const manage=await open('details:has(summary:text("Manage local catalogue"))');
  for(const [venue,name,file] of [['NSE','EQUITY_L.csv','nse-archive.body'],['AMFI','NAVAll.txt','amfi-official.body']]){
   await manage.getByLabel('Catalogue source',{exact:true}).selectOption(venue);
   await manage.getByLabel('Import catalogue',{exact:true}).setInputFiles({name,mimeType:'text/plain',buffer:await fs.readFile(path.join(old,'raw',file))});
   await page.waitForFunction(v=>document.querySelector('.market-data-workbench>summary').innerText.includes(v),venue==='NSE'?'2658 equity listings':'14540 fund schemes',{timeout:30000});
  }
  await work.getByLabel('Search instruments').fill(code);assert.match(await work.locator('.market-data-results').innerText(),new RegExp('FUND:'+code));
  await manage.locator(':scope > summary').click();return await work.locator(':scope > summary').innerText();
 });
 await check('M03 desktop import five native NSE bhavcopy files and worker research',async()=>{
  const panel=await open('details:has(summary:text("Equity history & indicators (local CSV)"))');
  await panel.getByLabel('Instrument key',{exact:true}).fill(equity.key);
  await panel.getByLabel('Interval',{exact:true}).selectOption('1d');await panel.getByLabel('Price basis',{exact:true}).selectOption('unadjusted');
  await panel.getByLabel('Import authorized OHLCV CSV').setInputFiles(equityFiles);
  await panel.getByText('Saved authorized history locally.').waitFor({timeout:30000});
  await panel.getByLabel('Period',{exact:true}).fill('2');
  await panel.locator('dt').filter({hasText:'Wilder ATR'}).waitFor();await page.waitForFunction(()=>[...document.querySelectorAll('dt')].some(dt=>dt.textContent==='Wilder ATR'&&dt.nextElementSibling.textContent!=='Unavailable'));
  assert.match(await panel.innerText(),/5 observations/);assert.match(await panel.innerText(),/NSE official bhavcopy/);
  await panel.getByText('Inspect source bars',{exact:true}).click();assert.equal(await panel.getByRole('table',{name:'Imported OHLCV observations'}).locator('tbody tr').count(),5);
  await panel.getByText('Inspect source bars',{exact:true}).click();
  await panel.locator('.market-research-metrics').scrollIntoViewIfNeeded();await photo('desktop-equity-research');return await panel.locator('.market-research-metrics').innerText();
 });
 await check('M03 persisted series after browser reload',async()=>{
  await page.reload({waitUntil:'domcontentloaded'});await workbench();
  const panel=await open('details:has(summary:text("Equity history & indicators (local CSV)"))');
  await panel.getByLabel('Saved series').selectOption({label:equity.key+' · 1d · unadjusted'});
  await panel.getByText(/5 observations/).waitFor();return await panel.getByText(/5 observations/).innerText();
 });
 await check('M03 mobile viewport native equity research',async()=>{
  await page.setViewportSize({width:390,height:844});
  const panel=work.locator('details:has(summary:text("Equity history & indicators (local CSV)"))');
  await panel.getByLabel('Period',{exact:true}).fill('2');await panel.getByText('Wilder ATR').waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+3));await panel.locator('.market-research-metrics').scrollIntoViewIfNeeded();await photo('mobile-equity-research');return '390 px, no document horizontal overflow';
 });
 await check('M02 opt-in schedule actual FX source attempt, stop',async()=>{
  await page.setViewportSize({width:1420,height:900});
  const panel=await open('details:has(summary:text("Automatic reference refresh (optional)"))');
  await panel.getByLabel('Saved NAVs',{exact:true}).uncheck();await panel.getByRole('button',{name:'Start automatic refresh'}).click();
  await panel.getByRole('button',{name:'Stop automatic refresh'}).waitFor();
  await page.waitForFunction(()=>document.querySelector('.market-data-workbench').innerText.match(/FX · (Scheduled|Backoff)/)&&document.querySelector('.market-data-workbench').innerText.includes('reported ·'),null,{timeout:45000});
  const detail=await panel.innerText();await photo('desktop-schedule');
  await panel.getByRole('button',{name:'Stop automatic refresh'}).click();await panel.getByText('Automatic refresh stopped; in-flight requests may finish.').waitFor();return detail;
 });
 await check('M03 full actual MFapi history UI and NAV indicators',async()=>{
  await work.getByLabel('Search instruments').fill(code);
  const row=work.locator('.market-data-results .market-data-result').filter({hasText:'FUND:'+code});
  await row.getByRole('button',{name:'Open'}).click();
  const research=page.getByText('NAV research indicators',{exact:true});await research.waitFor({timeout:45000});await research.click();
  const panel=page.getByRole('region',{name:'Historical research'}).last();
  await panel.getByText('Wilder RSI').waitFor({timeout:20000});assert.match(await panel.innerText(),/Reported NAV observations/);
  assert.match(await panel.innerText(),/volume/);await photo('desktop-fund-research');return await panel.innerText();
 });
 await check('M04 portfolio catalogue-assisted transaction from actual NAV observation',async()=>{
  await page.goto(base+'#/markets?view=portfolio',{waitUntil:'domcontentloaded'});
  const port=page.locator('.portfolio-workspace');
  if(!await port.isVisible()){await page.getByRole('button',{name:/Portfolio/i}).first().click();}
  await port.waitFor();await page.getByRole('button',{name:'+ Add Transaction'}).click();
  const dialog=page.getByRole('dialog',{name:'Record Transaction'});
  await dialog.getByLabel('Find instrument in local catalogue').fill(code);
  await dialog.getByRole('button',{name:'Select',exact:true}).click();
  assert.equal(await dialog.locator('#tx-symbol').inputValue(),code);
  const tx=chosen.transactions[0];
  await dialog.getByLabel('Trade Date').fill(tx.date);await dialog.getByLabel(/Units/i).fill(tx.quantity);
  await dialog.getByLabel(/Price/i).fill(tx.price);await dialog.getByLabel(/Total Fees/i).fill(tx.fee);
  await dialog.getByRole('button',{name:'Save Transaction'}).click();await port.getByRole('table',{name:'Holdings table'}).getByText('FUND:'+code,{exact:true}).waitFor();
  await photo('desktop-holdings');return 'Analytical buy entry using actual historical NAV, not an executed trade';
 });
 await check('M04 second purchase and partial redemption in ledger (real NAVs)',async()=>{
  for(const tx of chosen.transactions.slice(1,3)){
   await page.getByRole('button',{name:'+ Add Transaction'}).click();
   const dialog=page.getByRole('dialog',{name:'Record Transaction'});
   await dialog.getByLabel('Exchange').selectOption('FUND');await dialog.locator('#tx-symbol').fill(code);
   if(tx.type==='SELL')await dialog.getByRole('button',{name:/^SELL /}).click();
   await dialog.getByLabel('Trade Date').fill(tx.date);await dialog.getByLabel(/Units/i).fill(tx.quantity);
   await dialog.getByLabel(/Price/i).fill(tx.price);await dialog.getByLabel(/Total Fees/i).fill(tx.fee);
   await dialog.getByRole('button',{name:'Save Transaction'}).click();await dialog.waitFor({state:'hidden'});
  }
  return 'Two additional analytical trades persisted';
 });
 await check('M04 desktop FIFO analytical view and dated coverage',async()=>{
  const summary=page.getByText('Valuation coverage & FIFO lots',{exact:true});await summary.click();
  const table=page.getByRole('table',{name:'FIFO lots'});await table.getByText('FUND:'+code).waitFor();
  assert.match(await table.innerText(),/7\.6543/);await photo('desktop-fifo');return await table.innerText();
 });
 await check('M04 actual MFapi review and explicit application of qualified NAV',async()=>{
  await page.getByRole('button',{name:'Review MF NAVs'}).click();
  const preview=page.getByRole('region',{name:'NAV mark preview'});await preview.waitFor({timeout:45000});
  await photo('desktop-nav-preview');const detail=await preview.innerText();
  const apply=preview.getByRole('button',{name:'Apply eligible dated NAV marks'});
  if(await apply.isEnabled()){await apply.click();await page.getByText(/dated NAV mark\(s\) applied/).waitFor();assert.match(await page.getByRole('table',{name:'Holdings table'}).innerText(),/MFapi reported NAV/);}
  else {assert.match(detail,/mark unchanged|No newly qualified|differs|predates/i);await preview.getByRole('button',{name:'Cancel preview'}).click();}
  return detail;
 });
 await check('M04 mobile portfolio and export authorized analytical ledger',async()=>{
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('table',{name:'Holdings table'}).waitFor();await photo('mobile-holdings');
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Backup JSON'}).click()]);
  await download.saveAs(path.join(dir,tag+'analytical-portfolio-backup.json'));
  const payload=await read(tag+'analytical-portfolio-backup.json');assert.ok(JSON.stringify(payload).includes('FUND:'+code));
  return 'Local backup downloaded; private file not included in shared evidence';
 });
 await check('M05 mobile navigation weather and news, return to markets',async()=>{
  for(const route of ['/weather','/','/markets']){
   await page.goto(base+'#'+route,{waitUntil:'domcontentloaded'});
   await page.locator('.bottom-nav').waitFor();
   assert.equal(await page.evaluate(()=>location.hash.split('?')[0]),'#'+route);
  }
  await workbench();return 'Weather, news, market routes render';
 });
}finally{await fs.writeFile(path.join(dir,tag+'browser-results.json'),JSON.stringify({results,network,errors},null,2));await browser.close();}
if(results.some(r=>!r.pass)||errors.length)process.exitCode=1;
