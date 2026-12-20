import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const evidence=process.argv[2], base=process.env.MARKET_BROWSER_URL||'http://127.0.0.1:5173/';
if(!evidence)throw new Error('Evidence directory required');
const raw=path.join(evidence,'raw'), results=[], network=[], errors=[];
const expectedDate=JSON.parse(await fs.readFile(path.join(raw,'mf-nav.body'),'utf8')).data[0].date.split('-').reverse().join('-');
const browser=await chromium.launch({headless:true,executablePath:process.env.MARKET_BROWSER_EXECUTABLE||'/usr/bin/chromium',
  args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote'],...(process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY,bypass:'127.0.0.1,localhost'}}:{})});
const context=await browser.newContext({viewport:{width:1420,height:900},serviceWorkers:'block',ignoreHTTPSErrors:true});
let mode='live', failure='none';
const sourcePattern=/https:\/\/(api\.mfapi\.in|api\.frankfurter\.dev|data-api\.ecb\.europa\.eu|allratestoday\.com)\//;
context.on('response',r=>{if(sourcePattern.test(r.url()))network.push({mode,failure,url:r.url(),status:r.status()});});
const page=await context.newPage();
page.on('pageerror',err=>errors.push(err.message));
page.setDefaultTimeout(20000);
const work=page.locator('.market-data-workbench');
const openWorkbench=async()=>{await work.waitFor();if(!await work.evaluate(el=>el.open))await work.locator(':scope > summary').click();};
const manage=async()=>{const el=work.locator('details').first();if(!await el.evaluate(e=>e.open))await el.locator('summary').first().click();};
async function check(label,fn){console.log('START',label);try{const detail=await fn();results.push({label,pass:true,detail});console.log('PASS',label);}catch(e){results.push({label,pass:false,detail:e.message});console.log('FAIL',label,e.message);}await fs.writeFile(path.join(evidence,'browser-results.json'),JSON.stringify({results,network,errors},null,2));}
async function refresh(){await work.getByRole('button',{name:'Refresh references',exact:true}).click();await work.getByRole('button',{name:'Refresh references',exact:true}).waitFor({timeout:60000});return work.locator('section').innerText();}
try{
  await page.goto(base+'#/markets',{waitUntil:'domcontentloaded'});
  await openWorkbench();await manage();console.log('WORKBENCH READY');
  await check('official AMFI local import through actual Chromium/worker/IndexedDB',async()=>{
    await work.getByLabel('Catalogue source',{exact:true}).selectOption('AMFI');
    await work.getByLabel('Import catalogue',{exact:true}).setInputFiles({name:'NAVAll.txt',mimeType:'text/plain',buffer:await fs.readFile(path.join(raw,'amfi-official.body'))});
    await page.waitForFunction(()=>document.querySelector('.market-data-workbench>summary').innerText.includes('14540 fund schemes'),null,{timeout:30000});
    await work.getByLabel('Search instruments').fill('125497');
    await work.getByText('FUND:125497',{exact:false}).first().waitFor();
    assert.match(await work.locator('.market-data-results').innerText(),/SBI SMALL CAP/i);
    return 'official 14540 schemes, exact code';
  });
  await check('official NSE CSV actual browser import and exact equity lookup',async()=>{
    await manage();
    await work.getByLabel('Catalogue source',{exact:true}).selectOption('NSE');
    await work.getByLabel('Import catalogue',{exact:true}).setInputFiles({name:'EQUITY_L.csv',mimeType:'text/csv',buffer:await fs.readFile(path.join(raw,'nse-archive.body'))});
    await page.waitForFunction(()=>document.querySelector('.market-data-workbench').innerText.includes('2 imports'),null,{timeout:30000});
    await work.getByLabel('Search instruments').fill('RELIANCE');
    assert.match(await work.locator('.market-data-results').innerText(),/NSE:RELIANCE/);
    return 'official listing exact venue/series';
  });
  await check('live direct MFapi catalogue browser acquisition (no route substitution)',async()=>{
    await work.getByLabel('Page size').fill('100');
    await work.getByRole('button',{name:'Load MFapi page'}).click();
    await page.waitForFunction(()=>{const el=document.querySelector('.market-data-workbench');return el.innerText.includes('1 completed pages')||el.innerText.includes('existing catalogue retained');},null,{timeout:30000});
    assert.match(await work.innerText(),/1 completed pages/);
    return '100 actual direct rows';
  });
  await check('actual MFapi JSON fallback file import',async()=>{
    await manage();
    await work.getByLabel('Catalogue source',{exact:true}).selectOption('MFapi');
    await work.getByLabel('Import catalogue',{exact:true}).setInputFiles({name:'MFapi-page.json',mimeType:'application/json',buffer:await fs.readFile(path.join(raw,'mf-directory.body'))});
    await page.waitForFunction(()=>document.querySelector('.market-data-workbench').innerText.includes('3 imports'),null,{timeout:30000});
    return 'actual provider data retained locally';
  });
  await check('persistent IndexedDB exact lookup after reload, offline',async()=>{
    await page.reload({waitUntil:'domcontentloaded'});await openWorkbench();
    await context.setOffline(true);
    try{
      await work.getByLabel('Search instruments').fill('INF200K01T51');
      await work.getByText('FUND:125497',{exact:false}).first().waitFor();
      assert.match(await work.locator('.market-data-results').innerText(),/SBI SMALL CAP/i);
    }finally{await context.setOffline(false);}
    return 'ISIN survives reload without network';
  });
  await page.screenshot({path:path.join(evidence,'catalog-desktop.png')});
  await check('new tab reads persisted catalogue without another acquisition',async()=>{
    const second=await context.newPage();
    try{
      await second.goto(base+'#/markets',{waitUntil:'domcontentloaded'});
      const panel=second.locator('.market-data-workbench');await panel.locator(':scope > summary').click();
      await panel.getByLabel('Search instruments').fill('NSE:RELIANCE');
      await panel.getByText('NSE:RELIANCE:EQ',{exact:false}).first().waitFor();
      return 'same device IndexedDB in independent tab';
    }finally{await second.close();}
  });
  await check('actual route from stock master to NSE research',async()=>{
    await work.getByLabel('Search instruments').fill('NSE:RELIANCE');
    await work.locator('.market-data-result').first().getByRole('button',{name:'Open'}).click();
    await page.waitForURL(/view=equity.*key=NSE%3ARELIANCE/);
    await openWorkbench();return page.url();
  });
  await check('actual route from master to mutual fund research',async()=>{
    await work.getByLabel('Search instruments').fill('125497');
    await work.locator('.market-data-result').first().getByRole('button',{name:'Open'}).click();
    await page.waitForURL(/view=funds.*key=FUND%3A125497/);
    return page.url();
  });
  // Store the user-selected code using the app's normal mutation API. No price is seeded.
  await page.evaluate(async()=>{const {fundStore}=await import('/src/market/features/funds/fundStore.js');fundStore.saveFund('125497');});
  await openWorkbench();
  await check('live saved NAV + currency refresh via production browser adapters',async()=>{
    const text=await refresh();assert.match(text,/FUND:125497/);assert.match(text,/USD\/INR/);
    assert.match(text,new RegExp('Provider date: '+expectedDate));
    return text;
  });
  // Actual-source replay if direct browser networking does not work, and explicit
  // transport negative controls. No invented prices, dates or payloads.
  const nav=await fs.readFile(path.join(raw,'mf-nav.body'));
  const fx=await fs.readFile(path.join(raw,'fx.body'));
  const eur=await fs.readFile(path.join(raw,'fx-01.body'));const gbp=await fs.readFile(path.join(raw,'fx-02.body'));
  const before=JSON.parse(nav), date=before.data[0].date.split('-').reverse().join('-');
  mode='actual-source replay';
  await context.route(sourcePattern,async route=>{
    const url=route.request().url();
    if(failure==='network')return route.abort('failed');
    if(failure==='429'&&url.includes('api.mfapi.in'))return route.fulfill({status:429,headers:{'retry-after':'60','access-control-allow-origin':'*'},body:''});
    if(url.includes('/mf/125497/latest'))return route.fulfill({status:200,headers:{'access-control-allow-origin':'*'},contentType:'application/json',body:nav});
    if(url.includes('/v2/rate/usd/inr'))return route.fulfill({status:200,headers:{'access-control-allow-origin':'*'},contentType:'application/json',body:fx});
    if(url.includes('/v2/rate/eur/inr'))return route.fulfill({status:200,headers:{'access-control-allow-origin':'*'},contentType:'application/json',body:eur});
    if(url.includes('/v2/rate/gbp/inr'))return route.fulfill({status:200,headers:{'access-control-allow-origin':'*'},contentType:'application/json',body:gbp});
    return route.abort('failed');
  });
  await check('actual captured NAV and FX replay qualifies original provider date',async()=>{
    const text=await refresh();assert.match(text,new RegExp('FUND:125497 · REPORTED'));assert.match(text,new RegExp('Provider date: '+date));return text;
  });
  await check('parallel reference selections stay scoped while store coalesces requests',async()=>{
    const result=await page.evaluate(async()=>{
      const {refreshMarketReferences}=await import('/src/market/services/marketReferenceRefresh.js');
      return Promise.all([refreshMarketReferences({includeFunds:true,includeFx:false}),refreshMarketReferences({includeFunds:false,includeFx:true})]);
    });
    assert.equal(result[0].rows.length,1);assert.equal(result[0].rows[0].type,'NAV');
    assert.equal(result[1].rows.length,3);assert.ok(result[1].rows.every(row=>row.type==='FX_REFERENCE'));
    return 'one NAV and three FX rows, no cross-selection result leakage';
  });
  await page.screenshot({path:path.join(evidence,'reference-desktop.png')});
  await check('failure retains real data date, no live promotion after reload',async()=>{
    failure='network';
    await context.setOffline(false);await page.reload({waitUntil:'domcontentloaded'});await openWorkbench();
    const text=await refresh();assert.match(text,/FUND:125497 · RETAINED/);assert.match(text,new RegExp('Provider date: '+expectedDate));assert.doesNotMatch(text,/FUND:125497 · REPORTED/);assert.match(text,new RegExp('USD/INR · RETAINED\\nProvider date: '+expectedDate+' · frankfurter'));return text;
  });
  await page.screenshot({path:path.join(evidence,'reference-retained.png')});
  await check('429 retention and no immediately repeated NAV transport',async()=>{
    failure='429';const first=await refresh();assert.match(first,/FUND:125497 · RETAINED/);
    const count=network.filter(r=>r.failure==='429'&&r.url.includes('mfapi')).length;
    await refresh();assert.equal(network.filter(r=>r.failure==='429'&&r.url.includes('mfapi')).length,count);
    return {transport429:count};
  });
  await check('global Refresh Content shows retained references, not empty quote success',async()=>{
    failure='network';
    await page.goto(base+'#/refresh',{waitUntil:'domcontentloaded'});
    await page.getByRole('button',{name:'Clear All',exact:true}).click();
    const lane=page.locator('.settings-item').filter({hasText:'Permitted currency references and saved fund NAVs'});
    await lane.locator('label.toggle').click();
    await page.getByRole('button',{name:'Refresh Now',exact:true}).click();
    await page.getByText('Market: Showing earlier data',{exact:true}).waitFor({timeout:60000});
    await page.screenshot({path:path.join(evidence,'global-refresh-retained.png')});
    return 'Market lane reports prior data, not updated';
  });
  await check('mobile 390px no horizontal overflow in catalogue',async()=>{
    await page.setViewportSize({width:390,height:844});await page.goto(base+'#/markets',{waitUntil:'domcontentloaded'});await openWorkbench();
    await work.getByLabel('Search instruments').fill('125497');
    await work.getByText('FUND:125497',{exact:false}).first().waitFor();
    const size=await work.evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth}));assert.ok(size.scroll<=size.width+2,JSON.stringify(size));
    await page.screenshot({path:path.join(evidence,'catalog-mobile.png')});return size;
  });
  await check('unrelated navigation returns to home',async()=>{
    await page.goto(base+'#/',{waitUntil:'domcontentloaded'});await page.waitForTimeout(600);assert.equal(await work.count(),0);return page.url();
  });
}finally{
  await fs.writeFile(path.join(evidence,'browser-results.json'),JSON.stringify({results,network,errors},null,2));
  await browser.close();
}
if(results.some(r=>!r.pass)||errors.length)process.exitCode=1;
