// Built application with actual, explicitly supplied MFapi response files.
// No provider interception or simulated feeds. Mutations are labeled adverse controls.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {performance} from 'node:perf_hooks';
const [out,directoryFile,historyFile,oracleFile]=process.argv.slice(2);
const oracle=JSON.parse(await fs.readFile(oracleFile,'utf8')),original=JSON.parse(await fs.readFile(historyFile,'utf8'));
const base=process.env.MARKET_BROWSER_URL||'http://127.0.0.1:4183/';
await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.MARKET_BROWSER_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote']});
const results=[],errors=[],blocked=new Set(),searchTimes=[],historyPairs=[],marks=[];
const currency=n=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(Number(n));
const case1=oracle.cases[0],caseDay=case1.records[3].date,scheme=oracle.scheme.code,key='FUND:'+scheme;
for(const [index,[name,width,height]] of [['desktop',1440,900],['mobile',390,844]].entries()){
  const ctx=await browser.newContext({viewport:{width,height},serviceWorkers:'block',acceptDownloads:true});
  await ctx.route('**/*',r=>{const url=new URL(r.request().url());if(url.hostname==='127.0.0.1'||['blob:','data:'].includes(url.protocol))return r.continue();blocked.add(url.hostname);return r.abort('blockedbyclient');});
  const page=await ctx.newPage();page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push({name,message:e.message}));
  const work=page.locator('details.market-data-workbench'),nav=page.locator('details:has(> summary:text("Local AMFI daily NAV archive"))'),port=page.locator('.portfolio-workspace'),ledger=port.getByRole('region',{name:'Account event ledger'});
  const open=async d=>{await d.waitFor();if(!await d.evaluate(e=>e.open))await d.locator('summary').first().click();};
  async function check(label,fn){try{const detail=await fn();results.push({name,label,pass:true,detail});console.log('PASS',name,label,detail??'');}catch(e){results.push({name,label,pass:false,error:e.message});console.log('FAIL',name,label,e.message);await page.screenshot({path:path.join(out,name+'-'+results.length+'-failure.png')}).catch(()=>{});}}
  async function workspace(){await page.goto(base+'#/markets',{waitUntil:'domcontentloaded'});await open(work);await open(nav);}
  function exactStatus(r){return nav.getByRole('status').filter({hasText:r.date}).filter({hasText:'₹'+r.nav});}
  async function lookup(r,source='MFAPI_HISTORY_LOCAL'){
    await nav.getByLabel('NAV report source').selectOption(source);
    await nav.getByLabel('Exact AMFI scheme code').fill(scheme);
    await nav.getByLabel('NAV observation date').fill('');await nav.getByLabel('NAV observation date').fill(r.date);
    const start=performance.now();await nav.getByRole('button',{name:'Find local dated NAV'}).click();
    await exactStatus(r).waitFor();return performance.now()-start;
  }
  async function fillMark(record){
    await ledger.getByRole('table',{name:'Event-aware holdings'}).getByRole('button',{name:'Mark price'}).click();
    const d=page.getByRole('dialog',{name:/Manual Price Mark/});await d.getByLabel('As of Date').fill(record.date);
    await d.getByRole('button',{name:'Use exact local MFapi history for selected date'}).click();
    await d.getByRole('status').filter({hasText:'MFAPI_HISTORY_LOCAL'}).waitFor();
    const actual=await d.getByLabel(/Unit Price/i).inputValue();assert.equal(Number(actual),Number(record.nav));
    assert.match(await d.getByRole('status').filter({hasText:'MFAPI_HISTORY_LOCAL'}).innerText(),new RegExp('record '+record.row+' · '+record.date));
    await d.getByRole('button',{name:'Save Mark'}).click();await d.waitFor({state:'hidden'});
  }
  async function trade(kind,record,qty,fee){
    await port.getByRole('button',{name:'+ Add Transaction',exact:true}).click();
    const d=page.getByRole('dialog',{name:'Record Transaction'});await d.waitFor();if(kind==='SELL')await d.getByRole('button',{name:'SELL',exact:false}).first().click();
    await d.getByLabel('Find instrument in local catalogue').fill(scheme);
    const pick=d.locator('.market-data-result').filter({hasText:'FUND:'+scheme});await pick.getByRole('button',{name:'Select'}).click();
    await d.getByLabel('Trade Date').fill(record.date);await d.getByLabel('Same-Day Seq').fill('1');
    await d.getByLabel(/Quantity/i).fill(qty);await d.getByLabel(/Price/i).fill(record.nav);
    await d.getByLabel(/Total Fees/i).fill(fee);await d.getByRole('button',{name:'Save Transaction'}).click();await d.waitFor({state:'hidden'});
  }
  let backup;
  try{
    await check('01 actual static app / empty archive',async()=>{await workspace();await nav.getByText('0 local NAV reports',{exact:true}).waitFor();assert.equal(await nav.getByRole('table',{name:'AMFI local source receipts'}).locator('tbody tr').count(),0);});
    await check('02 import actual 1000-record directory',async()=>{
      await open(work.locator('details:has(> summary:text("Manage local catalogue"))'));await work.getByLabel('Catalogue source').selectOption('MFapi');
      await work.getByLabel('Import catalogue').setInputFiles(directoryFile);
      await work.getByLabel('Search instruments').fill(oracle.claims[0].code);
      await work.getByLabel('Instrument search results').getByText(oracle.claims[0].name,{exact:true}).first().waitFor();
    });
    await check('03 actual history metadata retains selected scheme ISIN',async()=>{
      await work.getByLabel('Import catalogue').setInputFiles(historyFile);
      await work.getByLabel('Search instruments').fill(scheme);
      await work.getByLabel('Instrument search results').getByText(oracle.scheme.name,{exact:true}).waitFor();
      assert.ok((await work.getByLabel('Instrument search results').innerText()).includes(oracle.scheme.isins[0]));
    });
    await check('04 positive actual MFapi archive receipt',async()=>{
      await nav.getByLabel('Import original MFapi history JSON').setInputFiles(historyFile);
      await nav.getByText(/SAVED · 3230 dated MFapi NAVs/).waitFor();
      const row=nav.getByRole('table',{name:'AMFI local source receipts'}).locator('tbody tr');
      assert.equal(await row.count(),1);assert.match(await row.innerText(),/MFapi history/);assert.match(await row.innerText(),/3230 \/ 0/);
      await nav.screenshot({path:path.join(out,name+'-actual-archive.png')});
    });
    await check('05 identical reimport and malformed original control',async()=>{
      await nav.getByLabel('Import original MFapi history JSON').setInputFiles(historyFile);
      await nav.getByText(/IDENTICAL · 3230 dated MFapi NAVs/).waitFor();
      await nav.getByLabel('Import original AMFI NAVAll').setInputFiles(historyFile);
      await nav.getByText(/Expected AMFI NAVAll semicolon header/).waitFor();assert.equal(await nav.getByRole('table',{name:'AMFI local source receipts'}).locator('tbody tr').count(),1);
      const mutated=structuredClone(original);mutated.data.push({...mutated.data[0],nav:String(Number(mutated.data[0].nav)+1)});
      await nav.getByLabel('Import original MFapi history JSON').setInputFiles({name:'adverse-conflicting-duplicate.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(mutated))});
      await nav.getByText(/Conflicting MFapi NAV observation/).waitFor();assert.equal(await nav.getByRole('table',{name:'AMFI local source receipts'}).locator('tbody tr').count(),1);
    });
    await check('06 exact source/date isolation and 30 identical-condition paired history queries',async()=>{
      const records=oracle.historyQueries.slice(index*30,index*30+30);
      for(const record of records){const first=await lookup(record),repeat=await lookup(record);historyPairs.push({name,date:record.date,firstMs:first,repeatMs:repeat,matched:true});}
      await nav.getByLabel('NAV report source').selectOption('AMFI_NAVALL_LOCAL');await nav.getByRole('button',{name:'Find local dated NAV'}).click();await nav.getByText(/No locally admitted NAV for this exact scheme\/date and selected source/).waitFor();
      return '30 exact paired lookups; selected source never silently substituted';
    });
    await check('07 30 actual catalogue input-to-ready timings',async()=>{
      for(const claim of oracle.claims.slice(index*30,index*30+30)){
        const start=performance.now();await work.getByLabel('Search instruments').fill(claim.code);
        const result=work.getByLabel('Instrument search results').locator('.market-data-result').first();await result.getByText(new RegExp('^FUND:'+claim.code+' ·')).waitFor();await result.getByText(claim.name,{exact:true}).waitFor();
        assert.match(await result.innerText(),new RegExp('FUND:'+claim.code+' ·'));searchTimes.push({name,ms:performance.now()-start,matched:true});
      }
      return '30 exact code/label comparisons';
    });
    await check('08 separate conflicting report and recover prior value',async()=>{
      const target=oracle.marks.at(-1),mutated=structuredClone(original);const item=mutated.data[target.row-1];item.nav=String(Number(item.nav)+1);
      await nav.getByLabel('Import original MFapi history JSON').setInputFiles({name:'adverse-conflict-not-source.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(mutated))});
      await nav.getByText(/SAVED · 3230 dated MFapi NAVs/).waitFor();
      await nav.getByLabel('NAV report source').selectOption('MFAPI_HISTORY_LOCAL');await nav.getByLabel('Exact AMFI scheme code').fill(scheme);await nav.getByLabel('NAV observation date').fill(target.date);
      await nav.getByRole('button',{name:'Find local dated NAV'}).click();await nav.getByText(/Conflicting NAV or identity in retained reports/).waitFor();
      page.once('dialog',d=>d.accept());await nav.getByRole('row').filter({hasText:'adverse-conflict-not-source.json'}).getByRole('button',{name:'Remove local report'}).click();
      await nav.getByRole('row').filter({hasText:'adverse-conflict-not-source.json'}).waitFor({state:'hidden'});await lookup(target);
    });
    await check('09 actual NAV-priced designed account and positive exact report mark',async()=>{
      await page.goto(base+'#/markets?view=portfolio',{waitUntil:'domcontentloaded'});await port.waitFor();
      await port.getByLabel('Holdings accounting view').selectOption('ACCOUNT');
      await ledger.getByLabel('Account event',{exact:true}).selectOption('DEPOSIT');await ledger.getByLabel('Event date').fill(case1.records[0].date);await ledger.getByLabel('Event sequence').fill('0');await ledger.getByLabel('Cash amount INR').fill(case1.deposit);
      await ledger.getByRole('button',{name:'Save account event'}).click();await ledger.getByRole('table',{name:'Account events'}).getByText('Deposit / opening funding').waitFor();
      for(let i=0;i<3;i++)await trade(i===2?'SELL':'BUY',case1.records[i],case1.quantities[i],case1.fees[i]);
      await fillMark(case1.records[3]);await ledger.getByLabel('Account valuation date').fill(caseDay);
      await ledger.getByText('Account value: '+currency(case1.expected.total),{exact:true}).waitFor();
      const text=await ledger.innerText();for(const k of ['cash','realized','basis','value','unrealized'])assert.ok(text.includes(currency(case1.expected[k])),k+' not displayed: '+currency(case1.expected[k]));
      await ledger.screenshot({path:path.join(out,name+'-actual-fifo-account.png')});
    });
    await check('10 save 15 exact positive source marks and restore account date',async()=>{
      for(const r of oracle.marks.slice(index*15,index*15+15)){await fillMark(r);marks.push({name,date:r.date,record:r.row,pass:true});}
      await fillMark(case1.records[3]);await ledger.getByLabel('Account valuation date').fill(caseDay);await ledger.getByText('Account value: '+currency(case1.expected.total),{exact:true}).waitFor();
    });
    await check('11 complete backup cancellation, restore new account',async()=>{
      const unified=port.locator('details:has(> summary:text("Complete account backup / restore"))');await open(unified);
      const [dl]=await Promise.all([page.waitForEvent('download'),unified.getByRole('button',{name:'Export complete account backup'}).click()]);backup=await dl.path();
      const obj=JSON.parse(await fs.readFile(backup,'utf8')),m=Object.values(obj.portfolio.manualPriceMarks)[0];assert.equal(m.localSource.kind,'MFAPI_HISTORY_LOCAL');assert.equal(m.localSource.reportDigest,oracle.receipts[1].sha256);
      await unified.getByLabel('Open complete account backup').setInputFiles(backup);await unified.getByRole('button',{name:'Cancel restore'}).click();assert.equal(await port.locator('#portfolio-select option').count(),1);
      await unified.getByLabel('Open complete account backup').setInputFiles(backup);await unified.getByRole('button',{name:'Restore as new account'}).click();await page.waitForFunction(()=>document.querySelectorAll('#portfolio-select option').length===2);
    });
    await check('12 actual offline retained mark/archive after reload, responsive width',async()=>{
      await page.reload({waitUntil:'domcontentloaded'});await port.waitFor();await port.getByLabel('Holdings accounting view').selectOption('ACCOUNT');await ledger.getByLabel('Account valuation date').fill(caseDay);await ledger.getByText('Account value: '+currency(case1.expected.total),{exact:true}).waitFor();
      await workspace();await lookup(oracle.marks[0]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
      await page.screenshot({path:path.join(out,name+'-offline-retained.png'),fullPage:false});
    });
  }finally{await ctx.close();}
}
await browser.close();
const receipt={scope:'Actual MFapi original directory/history, constructed portfolio scenarios, controlled mutations. No official original AMFI/exchange reports or fake provider responses.',results,errors,searchTimes,historyPairs,marks,blockedHosts:[...blocked]};
await fs.writeFile(path.join(out,'browser-receipt.json'),JSON.stringify(receipt,null,2));assert.ok(results.every(r=>r.pass)&&errors.length===0&&searchTimes.length===60&&historyPairs.length===60&&marks.length===30,JSON.stringify({failures:results.filter(r=>!r.pass),errors,search:searchTimes.length,pairs:historyPairs.length,marks:marks.length}));console.log('PASS all actual browser controls');
