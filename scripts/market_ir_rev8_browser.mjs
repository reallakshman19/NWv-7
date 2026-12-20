// Live local built app, actual retained reports, owner-authorized local imports.
// The v1 migration blocker and altered source receipt are labeled adverse controls.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
const [out,privateDir,directoryFile,historyFile,datedOracleFile]=process.argv.slice(2);
const o=JSON.parse(await fs.readFile(datedOracleFile,'utf8')),source=await fs.readFile(historyFile);
const hash=b=>createHash('sha256').update(b).digest('hex'),digest=hash(source);
assert.equal(digest,o.historySha256);
const base=process.env.MARKET_BROWSER_URL||'http://127.0.0.1:4187/';
await fs.mkdir(out,{recursive:true});await fs.mkdir(privateDir,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.MARKET_BROWSER_EXECUTABLE,downloadsPath:path.resolve(privateDir),args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote']});
const results=[],errors=[],marks=[],blockedHosts=new Set();
const money=v=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(Number(v));
const selected='MFAPI_HISTORY_LOCAL';
for(const [vi,[name,width,height]] of [['desktop',1440,900],['mobile',390,844]].entries()){
 const ctx=await browser.newContext({viewport:{width,height},serviceWorkers:'block',acceptDownloads:true});
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='127.0.0.1'||['blob:','data:'].includes(u.protocol))return r.continue();blockedHosts.add(u.hostname);return r.abort('blockedbyclient');});
 const old=await ctx.newPage(),p=await ctx.newPage();for(const page of [old,p]){page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push({name,message:e.message}));}
 const work=p.locator('details.market-data-workbench'),nav=p.locator('details:has(> summary:text("Local AMFI daily NAV archive"))'),port=p.locator('.portfolio-workspace'),ledger=port.getByRole('region',{name:'Account event ledger'}),review=ledger.getByRole('region',{name:'Local source dated account valuation'});
 const receipts=nav.getByRole('table',{name:'AMFI local source receipts'}),input=nav.getByLabel('Import original MFapi history JSON');
 const open=async d=>{await d.waitFor();if(!await d.evaluate(e=>e.open))await d.locator('summary').first().click();};
 const go=async(view='overview')=>{await p.goto(base+'candidate/#/markets'+(view==='overview'?'':'?view='+view),{waitUntil:'domcontentloaded'});};
 const openNav=async()=>{await open(work);await open(nav);};
 let originalPath=path.resolve(privateDir,name+'-verified-mfapi.json');
 async function act(id,fn){try{const detail=await fn();results.push({name,id,pass:true,detail});console.log('PASS',name,id,detail??'');}catch(e){results.push({name,id,pass:false,error:e.message});console.log('FAIL',name,id,e.message);await p.screenshot({path:path.join(out,name+'-'+id.replace(/[^a-z0-9]/gi,'_')+'-failure.png')}).catch(()=>{});throw e;}}
 async function query(r){await nav.getByLabel('NAV report source').selectOption(selected);await nav.getByLabel('Exact AMFI scheme code').fill(o.scheme.code);await nav.getByLabel('NAV observation date').fill(r.date);await nav.getByRole('button',{name:'Find local dated NAV'}).click();const status=nav.getByRole('status').filter({hasText:r.date}).filter({hasText:'₹'+r.nav});await status.waitFor();assert.match(await status.innerText(),new RegExp('record '+r.row));}
 async function download(){const [dl]=await Promise.all([p.waitForEvent('download'),nav.getByRole('button',{name:'Save verified original local copy'}).click()]);await dl.saveAs(originalPath);assert.equal(hash(await fs.readFile(originalPath)),digest);}
 async function restore(backup=o.backup){const unified=port.locator('details:has(> summary:text("Complete account backup / restore"))');await open(unified);await unified.getByLabel('Open complete account backup').setInputFiles({name:'designed-dated-actual-nav.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});await unified.getByRole('button',{name:'Restore as new account'}).click();await p.getByText('Complete account restored as a new portfolio.').waitFor();await port.getByLabel('Holdings accounting view').selectOption('ACCOUNT');}
 async function accountBackup(){const unified=port.locator('details:has(> summary:text("Complete account backup / restore"))');await open(unified);const [dl]=await Promise.all([p.waitForEvent('download'),unified.getByRole('button',{name:'Export complete account backup'}).click()]);return JSON.parse(await fs.readFile(await dl.path(),'utf8'));}
 async function focusIs(loc){
    for(let i=0;i<20;i++){if(await loc.evaluate(e=>e===document.activeElement))return;await p.waitForTimeout(50);}
    const expected=await loc.evaluate(e=>e.id||e.textContent);
    const active=await p.evaluate(()=>document.activeElement?.id||document.activeElement?.tagName);
    assert.fail('Expected focus on '+expected+'; actual '+active);
  }
 async function closeEscape(d,opener){await p.keyboard.press('Escape');await d.waitFor({state:'hidden'});await focusIs(opener);}
 async function focusLoop(d){
   const first=d.getByRole('button',{name:'Close dialog'}),last=d.locator('button:not([disabled])').last();
   await first.focus();await p.keyboard.press('Shift+Tab');await focusIs(last);await p.keyboard.press('Tab');await focusIs(first);
 }
 try{
  // Recovery: real previous app creates actual v1 data; a separate connection
  // deliberately stays open until the warning is observed.
  await act('R1 actual v1 original admitted',async()=>{
   await old.goto(base+'legacy/#/markets',{waitUntil:'domcontentloaded'});await open(old.locator('details.market-data-workbench'));const n=old.locator('details:has(> summary:text("Local AMFI daily NAV archive"))');await open(n);await n.getByLabel('Import original MFapi history JSON').setInputFiles(historyFile);await n.getByText(/SAVED · 3230 dated MFapi NAVs/).waitFor();await old.evaluate(async()=>{window.__holdNavDb=await new Promise((resolve,reject)=>{const q=indexedDB.open('nw-market-amfi-local-nav',1);q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});});
  });
  await act('R2 blocked upgrade warns without overwriting',async()=>{await go();await openNav();await nav.getByText(/Local NAV database upgrade waiting/).waitFor();await nav.screenshot({path:path.join(out,name+'-blocked-upgrade.png')});});
  await act('R3 close old connection and explicit refresh',async()=>{await old.evaluate(()=>window.__holdNavDb.close());await old.close();await p.bringToFront();await nav.getByRole('button',{name:'Refresh local receipts'}).click();await receipts.getByText(/Original copy not retained/).waitFor();await query(o.samples[0]);});
  await act('R4 opt-in retained copy verifies byte-exact',async()=>{await nav.getByLabel('Keep original bytes locally for recovery on import').check();await input.setInputFiles(historyFile);await nav.getByText(/REVERIFIED · 3230 dated MFapi NAVs/).waitFor();await download();assert.equal(await receipts.locator('tbody tr').count(),1);});
  await act('R5 cancelled raw-only deletion preserves verified copy',async()=>{p.once('dialog',d=>d.dismiss());await nav.getByRole('button',{name:'Remove original copy only'}).click();await download();});
  await act('R6 confirmed raw-only deletion preserves report/date/receipt',async()=>{p.once('dialog',d=>d.accept());await nav.getByRole('button',{name:'Remove original copy only'}).click();await nav.getByText(/Original local copy removed; NAV history and receipt retained/).waitFor();await receipts.getByText(/Original copy not retained/).waitFor();await query(o.samples[6]);assert.equal(await receipts.locator('tbody tr').count(),1);assert.equal(await nav.getByRole('button',{name:'Save verified original local copy'}).count(),0);});
  await act('R7 reattach exact downloaded original and reload',async()=>{await input.setInputFiles(originalPath);await nav.getByText(/REVERIFIED · 3230 dated MFapi NAVs/).waitFor();await p.reload({waitUntil:'domcontentloaded'});await openNav();await receipts.getByRole('button',{name:'Save verified original local copy'}).waitFor();await download();await query(o.samples[12]);await nav.screenshot({path:path.join(out,name+'-recovered-archive.png')});});
  // Directory metadata via actual permitted files, no external network.
  await open(work.locator('details:has(> summary:text("Manage local catalogue"))'));await work.getByLabel('Catalogue source').selectOption('MFapi');await work.getByLabel('Import catalogue').setInputFiles(directoryFile);await work.getByText(/1000 source rows received/).waitFor();await work.getByLabel('Import catalogue').setInputFiles(historyFile);await work.getByText(/1 source rows received/).waitFor();
  const tabs=p.getByRole('tablist',{name:(vi===0?'Desktop':'Mobile')+' workspaces'});
  const tab=idx=>tabs.getByRole('tab').nth(idx);
  await act('K1 active workspace is single direct Tab stop',async()=>{await tab(0).waitFor();assert.equal(await tab(0).getAttribute('tabindex'),'0');assert.equal(await tab(1).getAttribute('tabindex'),'-1');await tab(0).focus();});
  await act('K2 ArrowRight activates actual second workspace',async()=>{await p.keyboard.press('ArrowRight');await tab(1).waitFor();await focusIs(tab(1));assert.equal(await tab(1).getAttribute('aria-selected'),'true');assert.equal(await tab(0).getAttribute('tabindex'),'-1');});
  await act('K3 Home End and wrap activate actual workspaces',async()=>{await p.keyboard.press('End');const last=tabs.getByRole('tab').last();await focusIs(last);assert.equal(await last.getAttribute('aria-selected'),'true');await p.keyboard.press('ArrowRight');await focusIs(tab(0));assert.equal(await tab(0).getAttribute('aria-selected'),'true');});
  await act('K4 keyboard navigate to portfolio',async()=>{if(vi===1){const more=p.getByRole('button',{name:'More workspaces'});await more.focus();await p.keyboard.press('Enter');const menu=p.getByRole('dialog',{name:'More market workspaces'});await menu.getByRole('menuitem').first().waitFor();await p.keyboard.press('End');await focusIs(menu.getByRole('menuitem').last());await p.keyboard.press('Escape');await focusIs(more);await p.keyboard.press('Enter');await p.keyboard.press('Home');await p.keyboard.press('Enter');}else{const item=tabs.getByRole('tab',{name:/Portfolio/});await item.focus();await p.keyboard.press('Enter');}await port.waitFor();});
  const add=port.getByRole('button',{name:'+ Add Transaction',exact:true}),importButton=port.getByRole('button',{name:/^Import/}).first();
  await act('K5 transaction dialog keyboard open and initial focus',async()=>{await add.focus();await p.keyboard.press('Enter');const d=p.getByRole('dialog',{name:'Record Transaction'});await d.waitFor();await focusIs(d.getByRole('button',{name:'Close dialog'}));});
  await act('K6 native Tab and ShiftTab contained',async()=>{const d=p.getByRole('dialog',{name:'Record Transaction'});await focusLoop(d);});
  await act('K7 Escape cancels and restores transaction opener',async()=>{await closeEscape(p.getByRole('dialog',{name:'Record Transaction'}),add);});
  await act('K8 actual catalogue manual code not attached',async()=>{await add.focus();await p.keyboard.press('Enter');const d=p.getByRole('dialog',{name:'Record Transaction'});await d.getByLabel('Exchange').selectOption('FUND');await d.getByLabel('AMFI Scheme Code (Symbol)').fill(o.scheme.code);await d.getByText(/Catalogue candidate, not attached/).waitFor();});
  await act('K9 exact catalogue selection by keyboard keeps focus',async()=>{const d=p.getByRole('dialog',{name:'Record Transaction'}),search=d.getByLabel('Find instrument in local catalogue');await search.fill(o.scheme.code);const pick=d.locator('.market-data-result').filter({hasText:'FUND:'+o.scheme.code}).getByRole('button',{name:'Select'});await pick.focus();await p.keyboard.press('Enter');await focusIs(search);await d.getByText(/Recorded exact listing matches local catalogue metadata/).waitFor();await d.getByText(/Recorded listing:/).waitFor();assert.ok((await d.innerText()).includes(o.scheme.isins[0]));await closeEscape(d,add);});
  await act('K10 portfolio import modal opens and traps keyboard',async()=>{await importButton.focus();await p.keyboard.press('Enter');const d=p.getByRole('dialog',{name:'Import Portfolio Data'});await d.waitFor();await focusIs(d.getByRole('button',{name:'Close dialog'}));await focusLoop(d);});
  await act('K11 portfolio import Escape returns opener, no imported records',async()=>{await closeEscape(p.getByRole('dialog',{name:'Import Portfolio Data'}),importButton);});
  await restore();const day=o.samples.at(-1).date;await ledger.getByLabel('Account valuation date').fill(day);
  await act('K12 mark dialog trap and Escape restores exact holding action',async()=>{const mark=ledger.getByRole('table',{name:'Event-aware holdings'}).getByRole('button',{name:'Mark price'});await mark.focus();await p.keyboard.press('Enter');const d=p.getByRole('dialog',{name:/Manual Price Mark/});await d.waitFor();await focusIs(d.getByRole('button',{name:'Close dialog'}));await focusLoop(d);await d.screenshot({path:path.join(out,name+'-mark-keyboard.png')});await closeEscape(d,mark);});
  const prior=(await accountBackup()).portfolio.manualPriceMarks;
  const sourcePicker=review.getByLabel('Fund NAV source for account review'),calculate=review.getByRole('button',{name:'Calculate from local reports'});
  async function verify(s){
    await ledger.getByLabel('Account valuation date').fill(s.date);
    if(await sourcePicker.inputValue()!==selected)await sourcePicker.selectOption(selected);
    await calculate.click();await review.getByText('Local source account value: '+money(s.expected.total),{exact:true}).waitFor();
    const line=await review.getByRole('table',{name:'Local source account marks'}).locator('tbody tr').innerText();
    assert.ok(line.includes(String(Number(s.nav)))&&line.includes(s.date)&&line.includes('record '+s.row)&&line.includes(digest.slice(0,16)));
    const all=await review.innerText();for(const k of ['cash','realized','basis','value','unrealized'])assert.ok(all.includes(money(s.expected[k])),k+': '+money(s.expected[k]));
    assert.ok(line.includes(String(Number(s.expected.units))));
    marks.push({name,date:s.date,row:s.row,pass:true});
  }
  await act('A1 fifteen exact dated marks and FIFO accounts',async()=>{for(const s of o.samples.slice(vi*15,vi*15+15))await verify(s);await review.screenshot({path:path.join(out,name+'-exact-dated-account.png')});});
  await act('A2 wrong official source stays unavailable, no fallback',async()=>{await sourcePicker.selectOption('AMFI_NAVALL_LOCAL');await calculate.click();await review.getByText('Local source account value: Unavailable',{exact:true}).waitFor();await review.getByText(/No locally admitted NAV for this exact scheme\/date and selected source/).waitFor();});
  await act('A3 missing observation does not substitute a nearby date',async()=>{await sourcePicker.selectOption(selected);await ledger.getByLabel('Account valuation date').fill('2026-12-20');await calculate.click();await review.getByText('Local source account value: Unavailable',{exact:true}).waitFor();});
  await act('A4 empty and future dates do not fall back to today',async()=>{const date=ledger.getByLabel('Account valuation date');await date.fill('');await ledger.getByText(/Choose a valid account valuation date no later/).waitFor();assert.equal(await review.count(),0);await date.fill('2026-12-21');await ledger.getByText(/Choose a valid account valuation date no later/).waitFor();assert.equal(await review.count(),0);await date.fill(day);});
  await act('A5 source/date change invalidates displayed result',async()=>{await verify(o.samples[0]);await ledger.getByLabel('Account valuation date').fill(day);assert.equal(await review.getByText(/Local source account value:/).count(),0);marks.pop();});
  await act('A6 read-only review leaves original marks and ledger untouched',async()=>{const after=await accountBackup();assert.deepEqual(after.portfolio.manualPriceMarks,prior);assert.equal(after.portfolio.transactions.length,3);assert.equal(after.events.length,3);});
  await act('A7 reload and repeat exact date from retained archive offline',async()=>{await p.reload({waitUntil:'domcontentloaded'});await port.waitFor();await port.getByLabel('Holdings accounting view').selectOption('ACCOUNT');await verify(o.samples[5]);marks.pop();assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));});
  await act('A8 before first trade requires no fund source or future mark',async()=>{
    const before=new Date(o.samples[0].date+'T00:00:00Z');before.setUTCDate(before.getUTCDate()-1);
    await ledger.getByLabel('Account valuation date').fill(before.toISOString().slice(0,10));
    assert.equal(await sourcePicker.count(),0);await calculate.click();
    await review.getByText(/0 of 0 open holdings have exact source marks/).waitFor();
    await review.getByText('Local source account value: Unavailable',{exact:true}).waitFor();
    assert.equal(await review.getByRole('table',{name:'Local source account marks'}).locator('tbody tr').count(),0);
  });
 }catch(e){console.log(name,'dependent journeys not run:',e.message);}finally{await ctx.close();}
}
await browser.close();
await fs.writeFile(path.join(out,'results.json'),JSON.stringify({scope:o.scope,results,errors,marks,blockedHosts:[...blockedHosts]},null,2));
assert.equal(results.filter(x=>x.pass&&x.id.startsWith('K')).length,24);
assert.equal(results.filter(x=>x.pass&&x.id.startsWith('R')).length,14);
assert.equal(results.filter(x=>x.pass&&x.id.startsWith('A')).length,16);
assert.equal(marks.length,30);assert.equal(errors.length,0);
