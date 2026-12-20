import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const [out,raw,old]=process.argv.slice(2),browser=await chromium.launch({headless:true,executablePath:process.env.MARKET_BROWSER_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote'],...(process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY,bypass:'127.0.0.1,localhost'}}:{})});
const ctx=await browser.newContext({viewport:{width:1420,height:900},serviceWorkers:'block'}),p=await ctx.newPage(),errors=[],checks=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(30000);
const work=p.locator('.market-data-workbench'),panel=work.locator('details:has(> summary:text("Local daily report database (ZIP / CSV)"))'),manage=work.locator('details:has(> summary:text("Manage local catalogue"))'),coverage=work.locator('details:has(> summary:text("Source-file coverage"))');
const open=async el=>{await el.waitFor();if(!await el.evaluate(n=>n.open))await el.locator(':scope > summary').click();};
try{
 await p.goto((process.env.MARKET_BROWSER_URL||'http://127.0.0.1:5182/')+'#/markets',{waitUntil:'domcontentloaded'});await open(work);await open(manage);
 for(const [venue,file,source] of [['NSE','EQUITY_L.csv',path.join(old,'raw/nse-archive.body')],['NSE','eq_etfseclist.csv',path.join(raw,'raw/nse-etf-archive.body')],['AMFI','NAVAll.txt',path.join(old,'raw/amfi-official.body')]]){
  await manage.getByLabel('Catalogue source').selectOption(venue);await manage.getByLabel('Import catalogue').setInputFiles({name:file,mimeType:'text/csv',buffer:await fs.readFile(source)});await p.waitForFunction(()=>!document.querySelector('input[aria-label="Import catalogue"]').disabled);
 }
 await open(panel);
 for(const venue of ['BSE','NSE']){
  const files=(await fs.readdir(path.join(raw,'local-intake-real'))).filter(x=>x.includes('_'+venue+'_')).sort();
  await panel.getByLabel('Report exchange').selectOption(venue);await panel.getByLabel('Import dated reports').setInputFiles(path.resolve(raw,'local-intake-real',files.at(-1)));
  await panel.getByText(/1 new sessions/).waitFor();await panel.getByRole('button',{name:'Add latest report identities to catalogue'}).click();await panel.getByText(new RegExp('observed '+venue+' identities submitted')).waitFor();
 }
 await open(coverage);const table=coverage.getByRole('table',{name:'Source file coverage'});await table.waitFor();
 assert.equal(await table.locator('tbody tr').count(),5);checks.push('five actual source profiles');
 assert.equal(await table.locator('tbody tr td:first-child > div').count(),15);checks.push('source label, receipt metadata and digest on separate lines');
 assert.ok(await table.locator('tbody tr td:first-child small[title]').evaluateAll(els=>els.every(e=>/^[0-9a-f]{64}$/.test(e.title))));checks.push('full 64-digit source/report hashes available on hover');
 await coverage.locator('summary').scrollIntoViewIfNeeded();await p.screenshot({path:path.join(out,'desktop-source-file-coverage-final.png')});
 await p.setViewportSize({width:390,height:844});await table.scrollIntoViewIfNeeded();assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+3));checks.push('mobile no page overflow');
 await p.screenshot({path:path.join(out,'mobile-source-file-coverage-final.png')});assert.equal(errors.length,0);
} finally {await fs.writeFile(path.join(out,'coverage-presentation-results.json'),JSON.stringify({checks,errors},null,2));await browser.close();}
