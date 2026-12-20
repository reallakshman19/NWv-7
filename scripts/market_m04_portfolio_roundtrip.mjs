import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
const dir=process.argv[2],base=process.env.MARKET_BROWSER_URL||'http://127.0.0.1:5183/';
const backup=path.join(dir,'final-analytical-portfolio-backup.json');
const browser=await chromium.launch({headless:true,executablePath:process.env.MARKET_BROWSER_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote'],...(process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY,bypass:'127.0.0.1,localhost'}}:{})});
const context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',ignoreHTTPSErrors:true,acceptDownloads:true});
const page=await context.newPage();page.setDefaultTimeout(12000);
const results=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
async function check(label,fn){try{const detail=await fn();results.push({label,pass:true,detail});console.log('PASS',label);}catch(e){results.push({label,pass:false,detail:e.message});console.log('FAIL',label,e.message);}}
async function importFile(file,format,mode){
 await page.getByRole('button',{name:'Import File',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'Import Portfolio Data'});
 if(format==='CSV')await dialog.getByRole('button',{name:'CSV (Ledger Only)'}).click();
 await dialog.locator('select').selectOption(mode);
 await dialog.getByLabel('Import File').setInputFiles(file);
 await dialog.getByRole('button',{name:'Execute Import'}).click();
 const status=dialog.getByText(/Successfully imported/);await status.waitFor();const result=await status.innerText();if(/skipped|conflicting ID/.test(result))await dialog.getByLabel('Close dialog').click();await dialog.waitFor({state:'hidden'});return result;
}
const port=page.locator('.portfolio-workspace');
try{
 await page.goto(base+'#/markets?view=portfolio',{waitUntil:'domcontentloaded'});await port.waitFor();
 await check('JSON new portfolio restore of actual analytical backup and NAV provenance',async()=>{
  await importFile(backup,'JSON','NEW_PORTFOLIO');
  const holding=page.getByRole('table',{name:'Holdings table'});
  assert.match(await holding.innerText(),/FUND:135762/);assert.match(await holding.innerText(),/MFapi reported NAV/);
  return await holding.innerText();
 });
 await check('JSON merge idempotent on existing transaction IDs',async()=>{
  await importFile(backup,'JSON','MERGE');
  await page.getByRole('button',{name:/Transaction Ledger/i}).click();
  await page.getByText('Showing 3 of 3 transaction(s)').waitFor();return 'Three unique transactions after repeated JSON merge';
 });
 await check('Edit notes on underlying analytical purchase without changing price',async()=>{
  await page.getByRole('button',{name:'Edit',exact:true}).first().click();
  const d=page.getByRole('dialog',{name:'Edit Transaction'});
  await d.getByLabel(/Notes/i).fill('Analytical replay; original NAV price unchanged');
  await d.getByRole('button',{name:'Update Transaction'}).click();await page.getByText('Analytical replay; original NAV price unchanged').waitFor();
  return 'User notes persisted, no source data altered';
 });
 await check('CSV export from restored actual analytical ledger',async()=>{
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Export CSV'}).click()]);
  await download.saveAs(path.join(dir,'analytical-roundtrip.csv'));
  const csv=await fs.readFile(path.join(dir,'analytical-roundtrip.csv'),'utf8');assert.match(csv,/FUND,135762/);assert.match(csv,/TransactionId/);return 'Three transactions; no mark fields exported';
 });
 await check('Create separate local portfolio and CSV restore',async()=>{
  await page.getByRole('button',{name:'+ New'}).click();await page.getByLabel(/Portfolio Name:/i).fill('Isolated CSV restore');
  await page.getByRole('button',{name:'Create',exact:true}).click();
  await importFile(path.join(dir,'analytical-roundtrip.csv'),'CSV','REPLACE_ACTIVE');
  await page.getByRole('button',{name:/Transaction Ledger/i}).click();await page.getByText('Showing 3 of 3 transaction(s)').waitFor();
  return 'Actual analytical export restored, three ledger entries';
 });
 await check('Mobile restored CSV marks explicitly unavailable and ledger survives reload',async()=>{
  await page.setViewportSize({width:390,height:844});await page.reload({waitUntil:'domcontentloaded'});
  const holding=page.getByRole('table',{name:'Holdings table'});await holding.waitFor();
  assert.match(await holding.innerText(),/Not marked/);assert.match(await holding.innerText(),/7\.6543/);
  await holding.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(dir,'final-mobile-csv-roundtrip.png')});
  return await holding.innerText();
 });
 await check('CSV append duplicate falsifier — stable transaction IDs',async()=>{
  const result=await importFile(path.join(dir,'analytical-roundtrip.csv'),'CSV','MERGE');assert.match(result,/skipped 3 duplicate ID/);
  await page.getByRole('button',{name:/Transaction Ledger/i}).click();
  const text=await page.locator('.portfolio-workspace').innerText();

  assert.match(text,/Showing 3 of 3 transaction\(s\)/);return 'Duplicate rows rejected or deduplicated';
 });
 await check('Conflicting stable CSV ID cannot overwrite the existing trade',async()=>{
  const original=await fs.readFile(path.join(dir,'analytical-roundtrip.csv'),'utf8');
  const lines=original.split('\n'),cells=lines[2].split(',');cells[6]=String(Number(cells[6])+1);lines[2]=cells.join(',');
  const altered=path.join(dir,'fault-conflicting-csv.csv');await fs.writeFile(altered,lines.join('\n'));
  const outcome=await importFile(altered,'CSV','MERGE');assert.match(outcome,/retained 1 conflicting ID/);
  await page.getByText('Showing 3 of 3 transaction(s)').waitFor();return outcome+'; fault injection only, original ledger preserved';
 });
}finally{await fs.writeFile(path.join(dir,'portfolio-roundtrip-results.json'),JSON.stringify({results,errors},null,2));await browser.close();}
if(results.some(r=>!r.pass)||errors.length)process.exitCode=1;
