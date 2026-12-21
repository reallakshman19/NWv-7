import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {parseEodSession,intakeDecision,collectIdentitySeries,receiptOf} from '../src/market/features/eod/eodSession.js';
import {decodeBhavcopyFile} from '../src/market/features/eod/bhavcopyZip.js';
import {mergeMaster,normalizeEquityCsv,EMPTY_MASTER,buildMasterSearch,parseCatalogueCsv} from '../src/market/features/catalog/instrumentMaster.js';
import {normalizeNseChanges,normalizeObservedListingRows} from '../src/market/features/catalog/listingChanges.js';
import {computeResearchIndicators} from '../src/market/features/history/researchIndicators.js';
import {replayAccountEvents,normalizePortfolioEvent} from '../src/market/features/portfolio/portfolioEvents.js';
import {auditSessionRange,sessionSchedule} from '../src/market/features/eod/eodCalendar.js';
import {parseReceiptManifest,reconcileReceipts,verifyManifestSession} from '../src/market/features/eod/eodManifest.js';
import {catalogueCoverage} from '../src/market/features/catalog/catalogCoverage.js';
import {normalizeAmfiDirectory} from '../src/market/features/catalog/instrumentMaster.js';
import {adjustResearchHistory} from '../src/market/features/eod/corporateActionAdjustment.js';
import {encodeAccountBackup,decodeAccountBackup} from '../src/market/features/portfolio/portfolioUnifiedBackup.js';
import {calculateFifoLots} from '../src/market/features/portfolio/portfolioResearch.js';
import {mappedPortfolioCsv} from '../src/market/features/portfolio/portfolioImportMapping.js';
const dir=process.argv[2],raw=path.join(dir,'raw'),old=process.argv[3],expected=JSON.parse(await fs.readFile(path.join(dir,'expected.json'))),results=[],timing=[];
const timestamp='2026-12-20T00:00:00Z',opt={venue:'NSE',today:'2026-12-20',importedAt:timestamp};
const check=(name,fn)=>{try{const detail=fn();results.push({name,pass:true,detail});}catch(e){results.push({name,pass:false,detail:e.message});}};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7*Math.max(1,Math.abs(b)),a+' vs '+b);
const sessions=[];
for(const e of expected.sessions){
 const p=path.join(dir,e.file),buf=await fs.readFile(p);
 const file=new File([buf],path.basename(p).replace('.body','.csv')),decoded=await decodeBhavcopyFile(file);
 const session=parseEodSession(decoded,{...opt,venue:e.venue});sessions.push(session);
 check('M02D session '+e.venue+' '+e.date,()=>{assert.equal(session.accepted,e.accepted);assert.equal(session.digest,e.sha256);assert.equal(session.date,e.date);return {accepted:session.accepted,invalid:session.invalid,excluded:session.excluded};});
}
const latest=sessions.find(s=>s.id==='NSE|2026-12-18'),bse=sessions.find(s=>s.id==='BSE|2026-12-18'),prior=sessions.find(s=>s.id==='BSE|2026-12-17');
let comparison=0,calc=0,dc=0;
for(const b of expected.benchmarks){
 check('M03D exact 60+ history '+b.key,()=>{
  const s=collectIdentitySeries(sessions,b.key).find(s=>s.id===b.id);assert.equal(s.bars.length,b.bars.length);
  for(let i=0;i<b.bars.length;i++){for(const field of ['date','isin','securityId','open','high','low','close','previousClose','volume'])assert.equal(s.bars[i][field],b.bars[i][field],field);comparison++;}
  const got=computeResearchIndicators(s.bars,{period:14,fast:12,slow:26,signal:9,interval:'1d'});
  for(const [m,v] of Object.entries(b.metrics)){close(got[m],v);calc++;}
  assert.equal(got.vwapApprox,null);dc+=s.discontinuities.length;
  return {observations:s.bars.length,indicators:Object.keys(b.metrics).length,discontinuities:s.discontinuities.length};
 });
}
const bseMap=new Map(bse.rows.map(r=>[r.id,r]));
for(const r of expected.bseChecks)check('M01D actual BSE '+r.key,()=>{const v=bseMap.get(r.id);assert.ok(v);for(const k of ['isin','date','open','high','low','close','volume'])assert.equal(v[k],r[k]);assert.ok(prior.rows.some(o=>o.id===r.id));});
const text=async f=>fs.readFile(path.join(raw,f),'utf8');
const equity=normalizeEquityCsv(await fs.readFile(path.join(old,'raw/nse-archive.body'),'utf8'),'NSE',timestamp,'EQUITY_L.csv');
const etf=normalizeEquityCsv(await text('nse-etf-archive.body'),'NSE',timestamp,'ETF.csv');
let master=EMPTY_MASTER;const merge=batch=>{master=mergeMaster(master,batch,{kind:'import',checkedAt:timestamp});};
merge(equity);merge(etf);merge(normalizeObservedListingRows(bse.rows,timestamp,'BSE.csv'));merge(normalizeObservedListingRows(latest.rows,timestamp,'NSE.csv'));
const symbol=normalizeNseChanges(await text('nse-symbolchange-archive.body'),timestamp,'symbolchange.csv'),name=normalizeNseChanges(await text('nse-namechange-archive.body'),timestamp,'namechange.csv');merge(symbol);merge(name);
const search=buildMasterSearch(master.records);
for(const e of expected.etfChecks)check('M01D ETF '+e.key,()=>{assert.ok(search(e.key).some(r=>r.key===e.key&&r.assetClass==='ETF'&&r.isins.includes(e.isin)));});
const nameKey=s=>s.toUpperCase().replace(/[^A-Z0-9]/g,'');
for(const c of [...master.changes.filter(c=>c.linked).slice(0,50),...master.changes.filter(c=>!c.linked).slice(0,50)])check('M01D change '+c.kind+' '+c.newSymbol+' '+c.date,()=>{const candidates=master.records.filter(r=>r.key===c.key);if(c.linked){assert.equal(candidates.length,1);assert.ok(candidates[0].listingChanges.some(v=>v.id===c.id));assert.ok([candidates[0].name,...candidates[0].aliases].map(nameKey).includes(nameKey(c.newName)));}else assert.ok(!candidates.some(r=>r.listingChanges?.some(v=>v.id===c.id)));});
for(let i=0;i<30;i++){const key=expected.benchmarks[i].key,t=performance.now();assert.ok(search(key).length);timing.push(performance.now()-t);}
const actualText=await fs.readFile(path.join(dir,expected.sessions.find(s=>s.venue==='NSE'&&s.date==='2026-12-18').file),'utf8'),lines=actualText.trimEnd().split(/\r?\n/);
function parse(t,venue='NSE',inner='actual.csv'){return parseEodSession({text:t,inner,digest:'different',fileName:inner},{...opt,venue});}
const retain=(n,fn)=>check('M02D falsifier '+n,fn);
retain('wrong venue',()=>assert.throws(()=>parse(actualText,'BSE')));
retain('future date',()=>assert.throws(()=>parse(actualText.replaceAll('2026-12-18','2030-12-18'))));
retain('wrong named date',()=>assert.throws(()=>parse(actualText,'NSE','BhavCopy_NSE_CM_0_0_0_20261217_F_0000.csv')));
retain('missing header',()=>assert.throws(()=>parse(actualText.replace('HghPric','Missing'))));
retain('mixed day',()=>assert.throws(()=>parse(lines[0]+'\n'+lines[1]+'\n'+lines[2].replaceAll('2026-12-18','2026-12-17'))));
retain('idempotent actual receipt',()=>assert.equal(intakeDecision(receiptOf(latest),latest).state,'IDENTICAL'));
retain('changed digest retains prior',()=>assert.equal(intakeDecision(receiptOf(latest),{...latest,digest:'changed'}).state,'CONFLICT'));
const headers=lines[0].split(','),rows=lines.slice(1).filter(l=>l.split(',')[8]==='EQ');
for(let i=0;i<23;i++)retain('invalid observed row '+i,()=>{const fields=rows[i].split(',');fields[headers.indexOf(i%2?'HghPric':'OpnPric')]='-1';assert.throws(()=>parse(lines[0]+'\n'+fields.join(',')));});
for(const a of expected.accounts)check('M04D source-priced independent account '+a.key,()=>{
 const t={id:'trade',instrumentKey:a.key,type:'BUY',date:a.buyDate,sequenceIndex:1,quantity:a.quantity,price:a.buyPrice,fee:0};
 const e={id:'fund',type:'DEPOSIT',date:a.buyDate,sequenceIndex:0,amount:a.deposit};
 const r=replayAccountEvents([t],[e],{[a.key]:{price:a.mark,asOfDate:a.endDate}},a.endDate);
 close(r.cash,a.cash);close(r.positions[0].basis,a.basis);close(r.total,a.total);close(r.xirr.rate,a.rate);return 'Analytical trade priced from actual source; not executed';
});
const a=expected.accounts[0],t={id:'trade',instrumentKey:a.key,type:'BUY',date:a.buyDate,sequenceIndex:1,quantity:a.quantity,price:a.buyPrice,fee:0},fund={id:'fund',type:'DEPOSIT',date:a.buyDate,sequenceIndex:0,amount:a.deposit},marks={[a.key]:{price:a.mark,asOfDate:a.endDate}};
for(const [n,event,verify] of [
 ['split ratio',{type:'SPLIT',numerator:5,denominator:2},r=>{close(r.positions[0].units,25);close(r.positions[0].basis,a.basis);}],
 ['bonus ratio',{type:'BONUS',numerator:1,denominator:1},r=>{close(r.positions[0].units,20);close(r.positions[0].basis,a.basis);}],
 ['dividend credit',{type:'DIVIDEND',amount:260},r=>close(r.cash,a.cash+260)],
 ['expense',{type:'FEE',amount:10},r=>close(r.cash,a.cash-10)],
 ['withdrawal',{type:'WITHDRAWAL',amount:10},r=>close(r.cash,a.cash-10)],
 ['fractional entitlement',{type:'SPLIT',numerator:1,denominator:3},r=>assert.equal(r.total,null)],
 ['same-date ambiguous sequence',{type:'SPLIT',numerator:2,denominator:1,date:a.buyDate,sequenceIndex:1},r=>assert.equal(r.total,null)]
])check('M04D event '+n,()=>verify(replayAccountEvents([t],[fund,{id:'action',instrumentKey:a.key,date:a.endDate,sequenceIndex:2,...event}],marks,a.endDate)));
check('M04D stale marks withheld',()=>assert.equal(replayAccountEvents([t],[fund],{[a.key]:{price:a.mark,asOfDate:a.buyDate}},a.endDate).total,null));
check('M04D no funding withheld',()=>assert.equal(replayAccountEvents([t],[],marks,a.endDate).total,null));
const bulk=await text('nse-bulk.body'),m=mappedPortfolioCsv(bulk,{date:'0',symbol:'1',type:'4',quantity:'5',price:'6',fixedExchange:'NSE',feePolicy:'CONFIRMED_ZERO',dateFormat:'DMY_MON',sideFormat:'WORDS'});
check('M04D actual public bulk deal mapping, gross only',()=>{assert.equal(m.errors.length,0);assert.equal(m.valid,expected.bulk.rows);const parsed=parseCatalogueCsv(m.csv).slice(1);close(parsed.reduce((s,r)=>s+Number(r[5]),0),expected.bulk.quantity);close(parsed.reduce((s,r)=>s+Number(r[5])*Number(r[6]),0),expected.bulk.notional);return {rows:m.valid,fees:'Not disclosed; gross-only analytical mapping, not actual fee records'};});
check('M04D absent fees not presumed',()=>assert.throws(()=>mappedPortfolioCsv(bulk,{date:'0',symbol:'1',type:'4',quantity:'5',price:'6',fixedExchange:'NSE',dateFormat:'DMY_MON'})));
// Targeted negative controls are mutations of captured actual records, never a fake price feed.
const controls=[
 ['M01D no ISIN identity',()=>assert.equal(normalizeObservedListingRows([{...bse.rows[0],isin:''}],timestamp,'BSE.csv').records.length,0)],
 ['M01D distinct ISIN remains conflicting',()=>{const a=normalizeObservedListingRows([bse.rows[0]],timestamp,'BSE.csv'),b=normalizeObservedListingRows([{...bse.rows[0],isin:bse.rows[1].isin}],timestamp,'BSE.csv');const first=mergeMaster(EMPTY_MASTER,a,{kind:'import'}),second=mergeMaster(first,b,{kind:'import'});assert.equal(second.conflicts.length,1);assert.equal(second.records[0].isins[0],bse.rows[0].isin);}],
 ['M01D BSE identity is not NSE',()=>assert.ok(search(bse.rows[0].key).every(r=>r.venue==='BSE'||r.key!==bse.rows[0].key))],
 ['M01D rename missing name disallowed',()=>assert.throws(()=>normalizeNseChanges('SYMBOL,OLD NAME OF THE COMPANY,EFFECTIVE DATE\n'+name.changes[0].oldSymbol+',x,01-JAN-2026',timestamp,'bad.csv'))],
 ['M01D wrong issuer name unlinked',()=>{const linked=master.changes.find(c=>c.linked),changed={...linked,id:'negative-name',newName:'Unrelated issuer'};const m=mergeMaster(master,{records:[],changes:[changed],received:1,rejected:[]},{kind:'import'});assert.equal(m.changes.find(c=>c.id==='negative-name').linked,false);}],
 ['M01D future alias unlinked',()=>{const linked=master.changes.find(c=>c.linked);const m=mergeMaster(master,{records:[],changes:[{...linked,id:'future',date:'2030-01-01'}],received:1,rejected:[]},{kind:'import'});assert.equal(m.changes.find(c=>c.id==='future').linked,false);}],
 ['M01D unknown key no invented result',()=>assert.equal(search('UNKNOWN-NOT-A-LISTING-2000').length,0)],
 ['M03D exact venue segregates bars',()=>assert.equal(collectIdentitySeries(sessions,'BSE:'+primaryCode()).length,0)],
 ['M03D exact security ID change kept separate',()=>{const r=latest.rows[0],old=structuredClone(latest);old.date='2026-12-17';old.rows=[{...r,date:old.date,id:r.id+'different',securityId:'900000'}];assert.equal(collectIdentitySeries([latest,old],r.key).length,2);}],
 ['M03D insufficient bar period unavailable',()=>assert.equal(computeResearchIndicators(primaryBars().slice(0,2),{period:14,fast:12,slow:26,signal:9,interval:'1d'}).rsi,null)],
 ['M03D daily VWAP withheld',()=>assert.equal(computeResearchIndicators(primaryBars(),{period:14,fast:12,slow:26,signal:9,interval:'1d'}).vwapApprox,null)],
 ['M03D invalid periods rejected',()=>assert.throws(()=>computeResearchIndicators(primaryBars(),{period:14,fast:26,slow:12,signal:9,interval:'1d'}))],
 ['M03D source close unchanged after discontinuity',()=>{const b=expected.benchmarks[0];const without=sessions.filter(s=>s.date!=='2026-11-08');const missing=collectIdentitySeries(without,b.key).find(v=>v.id===b.id),s=collectIdentitySeries(sessions,b.key).find(v=>v.id===b.id);assert.ok(missing.discontinuities.length>s.discontinuities.length);assert.equal(s.discontinuities.length,b.discontinuities.length);assert.equal(s.bars.at(-1).close,b.bars.at(-1).close);}],
 ['M03D unknown exact listing returns no series',()=>assert.equal(collectIdentitySeries(sessions,'NSE:NO-UNKNOWN-KEY').length,0)],
 ['M04D invalid event ratio rejected',()=>assert.throws(()=>normalizePortfolioEvent({id:'wrong',type:'SPLIT',date:a.endDate,sequenceIndex:0,instrumentKey:a.key,numerator:2,denominator:0}))],
 ['M04D oversold positions withheld',()=>assert.equal(replayAccountEvents([t,{...t,id:'sell',type:'SELL',quantity:t.quantity+1,date:a.endDate}],[fund],marks,a.endDate).total,null)],
 ['M04D unconfigured exchange rejected',()=>assert.throws(()=>mappedPortfolioCsv(bulk,{date:'0',symbol:'1',type:'4',quantity:'5',price:'6',feePolicy:'CONFIRMED_ZERO',dateFormat:'DMY_MON'}))]
];
function primaryCode(){return '999999999999999';}
function primaryBars(){return expected.benchmarks[0].bars;}
for(const [name,fn] of controls)check(name,fn);
let specialRecovered=0;
for(const b of expected.benchmarks)check('M03D official special Sunday reconciling '+b.key,()=>{
 const without=collectIdentitySeries(sessions.filter(s=>s.date!=='2026-11-08'),b.key).find(v=>v.id===b.id);
 const withSpecial=collectIdentitySeries(sessions,b.key).find(v=>v.id===b.id);
 assert.ok(without.scheduledReportGaps.includes('2026-11-08'));assert.ok(!withSpecial.scheduledReportGaps.includes('2026-11-08'));
 const nov8=b.bars.find(x=>x.date==='2026-11-08'),nov9=b.bars.find(x=>x.date==='2026-11-09'),prev=b.bars.filter(x=>x.date<'2026-11-08').at(-1);
 const expectedBreak=!!(nov8&&nov9&&prev&&nov9.previousClose!==prev.close);
 assert.equal(without.discontinuities.some(d=>d.date==='2026-11-09'),expectedBreak);
 assert.ok(!withSpecial.discontinuities.some(d=>d.date==='2026-11-09'));if(expectedBreak)specialRecovered++;
});
check('M04D documented TECHM 1:1 bonus, price-based analytical calculation',()=>{
 const b=expected.benchmarks.find(v=>v.key==='NSE:TECHM'),before=b.bars.find(v=>v.date==='2026-11-27'),after=b.bars.find(v=>v.date==='2026-11-30');
 const r=replayAccountEvents([{id:'trade',instrumentKey:b.key,type:'BUY',date:before.date,sequenceIndex:1,quantity:10,price:before.close,fee:0}],
 [{id:'fund',type:'DEPOSIT',date:before.date,sequenceIndex:0,amount:before.close*20},{id:'bonus',type:'BONUS',instrumentKey:b.key,date:after.date,sequenceIndex:0,numerator:1,denominator:1,reference:'NSE Clearing public 1:1 bonus circular; analytical illustration'}],
 {[b.key]:{price:after.close,asOfDate:after.date}},after.date);
 close(r.positions[0].units,20);close(r.positions[0].basis,before.close*10);close(r.total,before.close*10+after.close*20);return 'Documented ratio applied to analytical holding, never claim actual entitlement';
});

const manifest=parseReceiptManifest(JSON.parse(await fs.readFile(path.join(dir,'manifest.json'),'utf8')));
const coverage=auditSessionRange('NSE','2026-09-21','2026-12-18',sessions);
const comparisonManifest=reconcileReceipts(manifest,sessions);
check('M02D actual calendar coverage entire acquired interval',()=>{assert.equal(coverage.expected.length,62);assert.equal(coverage.missing.length,0);assert.equal(coverage.unexpected.length,0);assert.equal(coverage.unknown.length,0);return {scheduled:coverage.expected.length,missing:coverage.missing.length};});
check('M02D 64 real producer receipts independently match decoded CSV',()=>{assert.equal(manifest.length,64);assert.equal(comparisonManifest.filter(r=>r.state==='MATCHED').length,64);for(const s of sessions)verifyManifestSession(s,manifest);});
for(const [name,fn] of [
 ['missing special Sunday',()=>assert.deepEqual(auditSessionRange('NSE','2026-11-08','2026-11-09',sessions.filter(s=>s.date!=='2026-11-08')).missing,['2026-11-08'])],
 ['closed October holidays',()=>{assert.equal(sessionSchedule('NSE','2026-10-02'),'CLOSED');assert.equal(sessionSchedule('NSE','2026-10-20'),'CLOSED');}],
 ['unqualified BSE / other year',()=>{assert.equal(sessionSchedule('BSE','2026-12-18'),'UNKNOWN');assert.equal(sessionSchedule('NSE','2027-01-04'),'UNKNOWN');}],
 ['wrong digest',()=>assert.throws(()=>verifyManifestSession({...latest,digest:'0'.repeat(64)},manifest))],
 ['wrong count',()=>assert.throws(()=>verifyManifestSession({...latest,accepted:latest.accepted+1},manifest))],
 ['duplicate receipt',()=>assert.throws(()=>parseReceiptManifest({version:1,receipts:[manifest[0],manifest[0]]}))],
 ['path traversal',()=>assert.throws(()=>parseReceiptManifest({version:1,receipts:[{...manifest[0],fileName:'../wrong'}]}))],
 ['missing and conflicting state',()=>{const r=manifest[0];assert.equal(reconcileReceipts([r],[])[0].state,'MISSING');assert.equal(reconcileReceipts([r],[{...r,digest:'0'.repeat(64)}])[0].state,'CONFLICT');}]
])check('M02D manifest/calendar '+name,fn);
const funds=normalizeAmfiDirectory(await fs.readFile(path.join(old,'raw/amfi-official.body'),'utf8'),timestamp,'NAVAll.txt');
merge(funds);const fundSearch=buildMasterSearch(master.records);let fundValidated=0;
for(const f of expected.funds)check('M01D actual AMFI scheme '+f.code,()=>{const r=fundSearch('FUND:'+f.code,{venue:'AMFI'}).find(x=>x.code===f.code);assert.ok(r);assert.equal(r.schemeName,f.name.trim());for(const isin of f.isins)assert.ok(r.isins.includes(isin));fundValidated++;});
const inventory=catalogueCoverage(master.records);
check('M01D observed catalogue reconciles unique counts',()=>assert.equal(inventory.groups.reduce((n,r)=>n+r.count,0),master.records.length));
check('M01D exact cross-venue ISIN remains distinct',()=>{const [isin,items]=[...inventory.byIsin].find(([,r])=>new Set(r.map(x=>x.venue)).size>1);assert.ok(items.some(r=>r.venue==='BSE')&&items.some(r=>r.venue==='NSE'));assert.equal(new Set(items.map(r=>r.id)).size,items.length);assert.ok(fundSearch(isin,{venue:'BSE'}).every(r=>r.venue==='BSE'));});
check('M01D ETF filter cannot include unqualified cash instruments',()=>assert.ok(fundSearch('',{assetClass:'ETF',limit:10000}).every(r=>r.assetClass==='ETF')));
const tech=collectIdentitySeries(sessions,'NSE:TECHM')[0],action={identity:tech.id,type:'BONUS',date:'2026-11-30',numerator:1,denominator:1,reference:'NSE Clearing / issuer published bonus 1:1; 2026-11-30'};
const adjusted=adjustResearchHistory(tech,[action]);let adjustedFields=0;
check('M03D TECHM adjusted OHLCV against Decimal oracle',()=>{for(let i=0;i<adjusted.length;i++){for(const k of ['open','high','low','close','volume','previousClose']){close(adjusted[i][k],expected.adjustedBars[i][k]);adjustedFields++;}assert.equal(tech.bars[i].close,expected.benchmarks.find(b=>b.key==='NSE:TECHM').bars[i].close);}return {bars:adjusted.length,fields:adjustedFields};});
check('M03D adjusted research indicators against independent Decimal oracle',()=>{const out=computeResearchIndicators(adjusted,{period:14,fast:12,slow:26,signal:9,interval:'1d'});for(const [k,v] of Object.entries(expected.adjustedMetrics))close(out[k],v);});
for(const [name,change] of [
 ['wrong listing',{identity:'NSE:OTHER'}],['missing effective date',{date:'2026-10-02'}],['no earlier history',{date:tech.bars[0].date}],['zero denominator',{denominator:0}],['no provenance',{reference:''}],['dividend price adjustment',{type:'DIVIDEND'}]
])check('M03D adjustment '+name,()=>assert.throws(()=>adjustResearchHistory(tech,[{...action,...change}])));
check('M03D duplicate action rejected',()=>assert.throws(()=>adjustResearchHistory(tech,[action,action])));
check('M03D raw series immutable',()=>assert.equal(tech.bars.find(r=>r.date==='2026-11-27').close,1813.9));
let unifiedChecks=0;
for(const a of expected.accounts){
 const trades=[{id:'trade',instrumentKey:a.key,type:'BUY',date:a.buyDate,sequenceIndex:1,quantity:a.quantity,price:a.buyPrice,fee:0}],events=[{id:'deposit',type:'DEPOSIT',date:a.buyDate,sequenceIndex:0,amount:a.deposit}];
 const portfolio={id:'source-account',name:'Source priced analytical account',transactions:trades,manualPriceMarks:{[a.key]:{price:a.mark,asOfDate:a.endDate}}};
 check('M04D unified backup replay '+a.key,()=>{const restored=decodeAccountBackup(encodeAccountBackup(portfolio,events)),out=replayAccountEvents(restored.portfolio.transactions,restored.events,restored.portfolio.manualPriceMarks,a.endDate);close(out.total,a.total);close(out.xirr.rate,a.rate);close(out.cash,a.cash);unifiedChecks++;});
}
const one=expected.accounts[0],trial={name:'Analytical',transactions:[{id:'trade',instrumentKey:one.key,type:'BUY',date:one.buyDate,sequenceIndex:1,quantity:one.quantity,price:one.buyPrice,fee:0}],manualPriceMarks:{}},deposit={id:'fund',type:'DEPOSIT',date:one.buyDate,sequenceIndex:0,amount:one.deposit};
const validBackup=JSON.parse(encodeAccountBackup(trial,[deposit]));
for(const [name,mutate] of [
 ['bad format',x=>x.format='unknown'],['duplicate event',x=>x.events.push(x.events[0])],['duplicate trade',x=>x.portfolio.transactions.push(x.portfolio.transactions[0])],['invalid amount',x=>x.events[0].amount=-1],['invalid trade',x=>x.portfolio.transactions[0].price=-1],['missing marks',x=>delete x.portfolio.manualPriceMarks],['missing events',x=>delete x.events]
])check('M04D unified backup '+name,()=>{const x=structuredClone(validBackup);mutate(x);assert.throws(()=>decodeAccountBackup(JSON.stringify(x)));});

let fifoValidated=0;
for(const a of expected.fifo)check('M04D Decimal FIFO source-priced trades '+a.key,()=>{
 const tx=[['BUY',10],['BUY',5],['SELL',11]].map(([type,quantity],i)=>({id:'fifo-'+i,instrumentKey:a.key,type,quantity,price:a.prices[i],fee:0,date:a.dates[i],sequenceIndex:0}));
 const p=calculateFifoLots(tx,a.dates[2])[0];assert.ok(p.valid);close(p.quantity,a.quantity);close(p.cost,a.cost);close(p.realized,a.realized);fifoValidated++;
});
const summary={fifoValidated,calendarScheduled:coverage.expected.length,calendarMissing:coverage.missing.length,manifestMatched:comparisonManifest.filter(r=>r.state==='MATCHED').length,fundValidated,adjustedFields,unifiedChecks,specialRecovered,sessions:sessions.length,observations:sessions.reduce((n,s)=>n+s.accepted,0),series:expected.benchmarks.length,barComparisons:comparison,indicatorComparisons:calc,discontinuities:dc,bseRows:bse.rows.length,etfs:etf.records.length,changes:master.changes.length,linked:master.changes.filter(c=>c.linked).length,masterRecords:master.records.length,searchP95Ms:timing.slice().sort((a,b)=>a-b)[28],publicTradeRows:m.valid,passed:results.filter(r=>r.pass).length,failed:results.filter(r=>!r.pass).length};
await fs.writeFile(path.join(dir,'actual-results.json'),JSON.stringify({summary,timing,results},null,2));console.log(summary);for(const r of results.filter(r=>!r.pass))console.log(r.name,r.detail);
if(summary.failed)process.exitCode=1;
