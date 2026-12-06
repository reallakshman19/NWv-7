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
 await mkdir('artifacts/observability',{recursive:true});
 await writeFile('artifacts/observability/market-local-ownership.json',JSON.stringify({checks,nativeWebLocks:true,tabs:2},null,2));
 console.log(JSON.stringify({checks},null,2));await context.close();
}finally{await browser?.close();server.kill();}
