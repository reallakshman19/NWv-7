// Real Chromium against built app; manual designed analytical ledger and
// adverse nonreport input only. No fake market feed, no external data requests.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
const dir=process.argv[2],base=process.env.MARKET_BROWSER_URL||'http://127.0.0.1:4183/';
await fs.mkdir(dir,{recursive:true});
const browser=await chromium.launch({headless:true,downloadsPath:path.resolve(dir,'downloads'),executablePath:process.env.MARKET_BROWSER_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote']});
const results=[],errors=[],blockedHosts=new Set();
const caseDay='2026-12-18';
for(const [name,width,height] of [['desktop',1440,900],['mobile',390,844]]){
  const context=await browser.newContext({viewport:{width,height},serviceWorkers:'block',acceptDownloads:true});
  await context.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='127.0.0.1'||u.protocol==='blob:'||u.protocol==='data:')return r.continue();blockedHosts.add(u.hostname);return r.abort('blockedbyclient');});
  const page=await context.newPage();page.on('pageerror',e=>errors.push({name,message:e.message}));page.setDefaultTimeout(10000);
  async function check(label,fn){
    try{const detail=await fn();results.push({name,label,pass:true,detail});console.log('PASS',name,label,detail??'');}
    catch(e){results.push({name,label,pass:false,error:e.message});console.log('FAIL',name,label,e.message);await page.screenshot({path:path.join(dir,name+'-'+results.length+'-failure.png')}).catch(()=>{});}
  }
  const open=async details=>{await details.waitFor();if(!await details.evaluate(e=>e.open))await details.locator('summary').first().click();};
  const port=page.locator('.portfolio-workspace');
  async function createTrade(type,date,qty,price,fee,symbol='IRCONTROL'){
    await port.getByRole('button',{name:'+ Add Transaction',exact:true}).click();
    const dialog=page.getByRole('dialog',{name:'Record Transaction'});await dialog.waitFor();
    if(type==='SELL')await dialog.getByRole('button',{name:'SELL',exact:false}).first().click();
    await dialog.locator('#tx-symbol').fill(symbol);await dialog.getByLabel('Trade Date').fill(date);
    await dialog.getByLabel('Same-Day Seq').fill('1');await dialog.getByLabel(/Quantity/i).fill(String(qty));await dialog.getByLabel(/Price/i).fill(String(price));
    await dialog.getByLabel(/Total Fees/i).fill(fee==null?'':String(fee));
    await dialog.getByRole('button',{name:'Save Transaction'}).click();await dialog.waitFor({state:'hidden'});
  }
  let backup;
  try{
    await check('01 built route and local archive visible',async()=>{
      await page.goto(base+'#/markets',{waitUntil:'domcontentloaded'});
      const work=page.locator('details.market-data-workbench');
      await open(work);
      const nav=page.locator('details:has(> summary:text("Local AMFI daily NAV archive"))');await open(nav);
      await nav.getByText('0 local NAV reports',{exact:true}).waitFor();return 'fresh actual IndexedDB';
    });
    await check('02 reject actual nonreport input and retain empty archive',async()=>{
      const nav=page.locator('details:has(> summary:text("Local AMFI daily NAV archive"))');
      const nonReport=await fs.readFile(new URL('../agents/PR322_workreport.md',import.meta.url));
      await nav.getByLabel('Import original AMFI NAVAll').setInputFiles({name:'workreport-not-market-report.txt',mimeType:'text/plain',buffer:nonReport});
      await nav.getByText(/Expected AMFI NAVAll/).waitFor();
      assert.equal(await nav.getByRole('table',{name:'AMFI local source receipts'}).locator('tbody tr').count(),0);
    });
    await check('03 navigate portfolio workspace',async()=>{await page.goto(base+'#/markets?view=portfolio',{waitUntil:'domcontentloaded'});await port.waitFor();});
    await check('04 deposit recorded via real UI',async()=>{
      await port.getByLabel('Holdings accounting view').selectOption('ACCOUNT');const ledger=port.getByRole('region',{name:'Account event ledger'});
      await ledger.getByLabel('Account event',{exact:true}).selectOption('DEPOSIT');await ledger.getByLabel('Event date').fill('2026-12-16');
      await ledger.getByLabel('Event sequence').fill('0');await ledger.getByLabel('Cash amount INR').fill('10000');await ledger.getByRole('button',{name:'Save account event'}).click();
      await ledger.getByRole('table',{name:'Account events'}).getByText('Deposit / opening funding').waitFor();
    });
    await check('05 first actual UI trade (designed, not quote)',async()=>{await createTrade('BUY','2026-12-16',10,100,2);});
    await check('06 second trade and partial FIFO disposal',async()=>{await createTrade('BUY','2026-12-17',10,200,3);await createTrade('SELL',caseDay,12,300,4);});
    await check('07 source mark refuses incomplete listing identity; manual mark remains available',async()=>{
      const holdings=port.getByRole('table',{name:'Event-aware holdings'});await holdings.getByRole('button',{name:'Mark price'}).click();
      const d=page.getByRole('dialog',{name:/Manual Price Mark/});await d.getByLabel('As of Date').fill(caseDay);
      await d.getByRole('button',{name:'Use exact local report for selected date'}).click();await d.getByText(/Select a complete exact listing for every trade/).waitFor();
      await d.getByLabel(/Unit Price/i).fill('250');await d.getByRole('button',{name:'Save Mark'}).click();await d.waitFor({state:'hidden'});
    });
    await check('08 exact FIFO cash/account reconciliation',async()=>{
      const ledger=port.getByRole('region',{name:'Account event ledger'});await ledger.getByLabel('Account valuation date').fill(caseDay);
      await ledger.getByText(/Account value: ₹12,591.00/).waitFor();
      const row=ledger.getByRole('table',{name:'Event-aware holdings'}).locator('tbody tr').first();
      const txt=await row.innerText();assert.match(txt,/₹1,602.40/);assert.match(txt,/₹2,000.00/);
      const ledgerText=await ledger.innerText();assert.match(ledgerText,/₹10,591.00/);assert.match(ledgerText,/₹2,193.40/);
      await ledger.screenshot({path:path.join(dir,name+'-fifo-account.png')});return 'cash 10591; realized 2193.40; basis 1602.40; total 12591';
    });
    await check('09 complete backup and preview cancel',async()=>{
      const unified=port.locator('details:has(> summary:text("Complete account backup / restore"))');await open(unified);
      const [dl]=await Promise.all([page.waitForEvent('download'),unified.getByRole('button',{name:'Export complete account backup'}).click()]);
      backup=await dl.path();await unified.getByLabel('Open complete account backup').setInputFiles(backup);
      await unified.getByRole('button',{name:'Cancel restore'}).click();assert.equal(await port.locator('#portfolio-select option').count(),1);
    });
    await check('10 restore new account and preserve original',async()=>{
      assert.ok(backup);const unified=port.locator('details:has(> summary:text("Complete account backup / restore"))');await unified.getByLabel('Open complete account backup').setInputFiles(backup);
      await unified.getByRole('button',{name:'Restore as new account'}).click();await page.waitForFunction(()=>document.querySelectorAll('#portfolio-select option').length===2);
      const ledger=port.getByRole('region',{name:'Account event ledger'});await ledger.getByLabel('Account valuation date').fill(caseDay);
      await ledger.getByText(/Account value: ₹12,591.00/).waitFor();
    });
    await check('11 duplicate backup rejection from actual exported ledger',async()=>{
      const raw=JSON.parse(await fs.readFile(backup,'utf8'));raw.events.push(raw.events[0]);const unified=port.locator('details:has(> summary:text("Complete account backup / restore"))');await open(unified);
      await unified.getByLabel('Open complete account backup').setInputFiles({name:'duplicate-control.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(raw))});
      await unified.getByText(/Repeated account event ID/).waitFor();assert.equal(await port.locator('#portfolio-select option').count(),2);
    });
    await check('12 reload completed ledger under external-network denial',async()=>{
      const id=await port.locator('#portfolio-select').inputValue();await page.reload({waitUntil:'domcontentloaded'});await port.waitFor();assert.equal(await port.locator('#portfolio-select').inputValue(),id);
      await port.getByLabel('Holdings accounting view').selectOption('ACCOUNT');
      const ledger=port.getByRole('region',{name:'Account event ledger'});await ledger.getByLabel('Account valuation date').fill(caseDay);await ledger.getByText(/Account value: ₹12,591.00/).waitFor();
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+3));
    });
    await check('13 omitted fee remains unknown and blocks net accounting',async()=>{
      await createTrade('BUY',caseDay,1,1,null,'IRUNKNOWN');await port.getByText(/Unknown transaction fees: net cost/).waitFor();
      const ledger=port.getByRole('region',{name:'Account event ledger'});await ledger.getByLabel('Account valuation date').fill(caseDay);await ledger.getByText(/Account value: Unavailable/).waitFor();await ledger.screenshot({path:path.join(dir,name+'-unknown-fee.png')});
    });
  }finally{await context.close();}
}
await browser.close();
await fs.writeFile(path.join(dir,'browser-receipt.json'),JSON.stringify({results,errors,blockedHosts:[...blockedHosts],sourceScope:'Designed manual accounting controls only; no actual original reports or price claims'},null,2));
if(results.some(r=>!r.pass)||errors.length)process.exitCode=1;
