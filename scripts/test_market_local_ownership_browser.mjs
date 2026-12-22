// Real browser storage and actual production Market write methods.
// Separate documents share the same origin and exercise native Web Locks.
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
if(process.platform==='win32')assert.equal(path.parse(process.cwd()).root.toLowerCase(),'d:\\','Browser workspace must be D:');
const base='http://127.0.0.1:4220';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4220','--strictPort','--base','/'],{stdio:'ignore'});
let browser;
const checks=[];
try{
 let ready=false;
 for(let i=0;i<100;i++){try{if((await fetch(base)).ok){ready=true;break;}}catch{/* starting */}await new Promise(r=>setTimeout(r,300));}
 assert.ok(ready,'Vite ready');
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({serviceWorkers:'block'});
 await context.route('**/market-local-browser-test',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Market storage integration</title>'}));
 const a=await context.newPage(),b=await context.newPage();
 await Promise.all([a.goto(base+'/market-local-browser-test'),b.goto(base+'/market-local-browser-test')]);
 const load=page=>page.evaluate(async()=>{
  const P=await import('/src/market/features/portfolio/portfolioStore.js');
  const W=await import('/src/market/features/equity/watchlistStore.js');
  const F=await import('/src/market/features/funds/fundStore.js');
  const R=await import('/src/market/contracts/localRecordReconciliation.js');
  window.marketTest={P,W,F,R};
  return !!navigator.locks;
 });
 assert.equal(await load(a),true);assert.equal(await load(b),true);
 const add=(page,quantity)=>page.evaluate(quantity=>{
  const {P}=window.marketTest;
  return P.portfolioStore.runOwnedMutation(()=>P.portfolioStore.addTransaction('default',{type:'BUY',instrumentKey:'NSE:INFY',date:'2026-11-20',quantity,price:100,fee:0}));
 },quantity);
 const added=await Promise.all([add(a,2),add(b,3)]);
 assert.ok(added.every(x=>x.ok));
 const readLedger=page=>page.evaluate(()=>JSON.parse(localStorage.getItem(window.marketTest.P.PORTFOLIO_STORAGE_KEY)));
 let ledger=await readLedger(a);
 assert.deepEqual(ledger.portfolios[0].transactions.map(x=>x.quantity).sort((a,b)=>a-b),[2,3]);
 checks.push('two real tab portfolio writes preserve both independent transactions');
 const original=ledger.portfolios[0].transactions.find(x=>x.quantity===2);
 const update=(page,quantity)=>page.evaluate(({original,quantity})=>{
  const {P}=window.marketTest;
  return P.portfolioStore.runOwnedMutation(()=>P.portfolioStore.updateTransaction('default',original.id,{...original,quantity},original));
 },{original,quantity});
 assert.equal((await update(a,4)).ok,true);
 assert.equal((await update(b,5)).ok,false);
 ledger=await readLedger(a);
 assert.equal(ledger.portfolios[0].transactions.find(x=>x.id===original.id).quantity,4);
 const recovery=await b.evaluate(()=>window.marketTest.P.portfolioStore.recoveryRecords());
 assert.ok(recovery.some(x=>JSON.parse(x.raw).portfolios[0].transactions.some(t=>t.id===original.id&&t.quantity===5)));
 checks.push('competing transaction edit retains explicit recoverable copy instead of overwriting');
 const watch=(page,key)=>page.evaluate(key=>{
  const {W,R}=window.marketTest;return R.runMarketWrite(W.WATCHLIST_V2_KEY,()=>W.defaultWatchlistStore.addKey(key));
 },key);
 assert.ok((await Promise.all([watch(a,'INFY'),watch(b,'TCS')])).every(x=>x.ok));
 assert.deepEqual(await a.evaluate(()=>JSON.parse(localStorage.getItem(window.marketTest.W.WATCHLIST_V2_KEY)).keys.sort()),['NSE:INFY','NSE:TCS']);
 checks.push('two real tab equity-watchlist additions reconcile');
 const fund=(page,key)=>page.evaluate(key=>{
  const {F}=window.marketTest;return F.fundStore.runOwnedSavedMutation(()=>F.fundStore.saveFund(key));
 },key);
 assert.ok((await Promise.all([fund(a,'125497'),fund(b,'120503')])).every(x=>x.ok));
 assert.deepEqual(await a.evaluate(()=>JSON.parse(localStorage.getItem(window.marketTest.F.SAVED_FUNDS_STORAGE_KEY)).sort()),['120503','125497']);
 checks.push('two real tab saved-fund additions reconcile');
 const mark=(page,key,price)=>page.evaluate(({key,price})=>{
  const {P}=window.marketTest;return P.portfolioStore.runOwnedMutation(()=>P.portfolioStore.setManualPriceMark('default',key,price,'2026-11-20'));
 },{key,price});
 assert.ok((await Promise.all([mark(a,'NSE:INFY',150),mark(b,'NSE:TCS',200)])).every(x=>x.ok));
 ledger=await readLedger(a);
 assert.equal(ledger.portfolios[0].manualPriceMarks['NSE:INFY'].price,150);
 assert.equal(ledger.portfolios[0].manualPriceMarks['NSE:TCS'].price,200);
 checks.push('independent price marks survive concurrent writes');
 const deletion=await a.evaluate(original=>{
  const {P}=window.marketTest;return P.portfolioStore.runOwnedMutation(()=>P.portfolioStore.deleteTransaction('default',original.id,original));
 },original);
 assert.equal(deletion.ok,false);
 assert.equal((await readLedger(a)).portfolios[0].transactions.find(x=>x.id===original.id).quantity,4);
 checks.push('stale delete cannot erase updated transaction');
 const tx=(await readLedger(a)).portfolios[0].transactions.find(x=>x.id===original.id);
 assert.equal((await a.evaluate(tx=>{
  const {P}=window.marketTest;return P.portfolioStore.runOwnedMutation(()=>P.portfolioStore.deleteTransaction('default',tx.id,tx));
 },tx)).ok,true);
 assert.ok(!(await readLedger(a)).portfolios[0].transactions.some(x=>x.id===original.id));
 const doImport=(page,id)=>page.evaluate(id=>{
  const {P}=window.marketTest;return P.portfolioStore.runOwnedMutation(()=>P.portfolioStore.importJson(JSON.stringify({version:1,portfolio:{id,name:id,transactions:[],manualPriceMarks:{}}}),'NEW_PORTFOLIO'));
 },id);
 assert.ok((await Promise.all([doImport(a,'import-a'),doImport(b,'import-b')])).every(x=>x.ok));
 assert.deepEqual((await readLedger(a)).portfolios.map(p=>p.id).sort(),['default','import-a','import-b']);
 checks.push('concurrent independent portfolio imports survive');
 await a.waitForFunction(()=>window.marketTest.W.defaultWatchlistStore.getState().keys.includes('NSE:TCS'));
 await a.evaluate(()=>{const {W,R}=window.marketTest;return R.runMarketWrite(W.WATCHLIST_V2_KEY,()=>W.defaultWatchlistStore.removeKey('TCS'));});
 await b.waitForFunction(()=>!window.marketTest.W.defaultWatchlistStore.getState().keys.includes('NSE:TCS'));
 await b.evaluate(()=>{const {F}=window.marketTest;return F.fundStore.runOwnedSavedMutation(()=>F.fundStore.removeFund('120503'));});
 await a.reload();await load(a);
 assert.deepEqual(await a.evaluate(()=>window.marketTest.W.defaultWatchlistStore.getState().keys),['NSE:INFY']);
 assert.deepEqual(await a.evaluate(()=>JSON.parse(localStorage.getItem(window.marketTest.F.SAVED_FUNDS_STORAGE_KEY))),['125497']);
 assert.ok((await a.evaluate(()=>window.marketTest.P.portfolioStore.recoveryRecords())).length>0);
 checks.push('removals converge and recovery remains available after reload');
 await context.close();
 // Exercise the actual application dialogs in two independent tabs, not just the stores.
 const ui=await browser.newContext({viewport:{width:1366,height:900},serviceWorkers:'block',acceptDownloads:true});
 await ui.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
 const u=await ui.newPage(),v=await ui.newPage();
 const openPortfolio=async page=>{
  await page.goto(base+'/#/market-classic',{waitUntil:'domcontentloaded'});
  await page.locator('#market-tab-portfolio').click({timeout:90000});
  await page.getByRole('button',{name:'+ Add Transaction',exact:true}).waitFor({state:'visible',timeout:90000});
 };
 await Promise.all([openPortfolio(u),openPortfolio(v)]);
 const openNew=async(page,quantity,notes)=>{
  await page.getByRole('button',{name:'+ Add Transaction',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Record Transaction'});
  await dialog.locator('#tx-symbol').fill('INFY');
  await dialog.locator('#tx-date').fill('2026-11-20');
  await dialog.locator('#tx-quantity').fill(String(quantity));
  await dialog.locator('#tx-price').fill('100');
  await dialog.locator('#tx-notes').fill(notes);
  return dialog;
 };
 const [du,dv]=await Promise.all([openNew(u,2,'r13-ui-a'),openNew(v,3,'r13-ui-b')]);
 await Promise.all([du.getByRole('button',{name:'Save Transaction'}).click(),dv.getByRole('button',{name:'Save Transaction'}).click()]);
 await Promise.all([du.waitFor({state:'hidden'}),dv.waitFor({state:'hidden'})]);
 const ledgerKey='newsapp.market-portfolio.v1';
 const quantities=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)).portfolios[0].transactions.map(x=>x.quantity).sort((a,b)=>a-b),ledgerKey);
 assert.deepEqual(await quantities(u),[2,3]);
 checks.push('actual concurrent Portfolio transaction dialogs preserve independent writes');
 // Deny native lock acquisition and all portfolio writes, including recovery.
 // Other application storage is left alone.
 await v.evaluate(key=>{
  if(navigator.locks)Object.defineProperty(navigator.locks,'request',{configurable:true,value:()=>Promise.reject(new DOMException('test denial','SecurityError'))});
  const native=Storage.prototype.setItem;
  Storage.prototype.setItem=function(k,value){
   if(k===key||k.startsWith(key+'.conflict.'))throw new DOMException('test storage denial','QuotaExceededError');
   return native.call(this,k,value);
  };
 },ledgerKey);
 const failed=await openNew(v,7,'r13-unsaved-first');
 await failed.getByRole('button',{name:'Save Transaction'}).click();
 await failed.getByRole('alert').waitFor({state:'visible'});
 await failed.locator('#tx-quantity').fill('8');
 await failed.locator('#tx-notes').fill('r13-unsaved-second');
 await failed.getByRole('button',{name:'Save Transaction'}).click();
 await failed.getByRole('alert').waitFor({state:'visible'});
 await failed.getByRole('button',{name:'Cancel',exact:true}).click();
 const copies=v.getByRole('button',{name:/Download recovery copy/});
 await copies.nth(1).waitFor({state:'visible'});
 const proposals=await v.evaluate(async()=>{
  const {portfolioStore}=await import('/src/market/features/portfolio/portfolioStore.js');
  return portfolioStore.recoveryRecords().map(row=>JSON.parse(row.raw));
 });
 for(const note of ['r13-unsaved-first','r13-unsaved-second'])assert.ok(proposals.some(p=>p.portfolios.some(x=>x.transactions.some(t=>t.notes===note))));
 assert.deepEqual(await quantities(u),[2,3]);
 checks.push('actual dialog denial retains both unsaved proposals without modifying durable ledger');
 await ui.close();
 await mkdir('artifacts/observability',{recursive:true});
 await writeFile('artifacts/observability/market-local-ownership.json',JSON.stringify({checks,nativeWebLocks:true,tabs:2},null,2));
 console.log(JSON.stringify({checks},null,2));
}finally{await browser?.close();server.kill();}
