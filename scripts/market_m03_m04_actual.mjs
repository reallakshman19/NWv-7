import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {navSeriesQuality,normalizeEquityHistory} from '../src/market/features/history/historyQuality.js';
import {computeResearchIndicators} from '../src/market/features/history/researchIndicators.js';
import {calculateFifoLots,datedCoverage,qualifiedNavMark} from '../src/market/features/portfolio/portfolioResearch.js';
import {describePortfolioValuation} from '../src/market/features/portfolio/portfolioValuation.js';
import {normalizeEquityCsv} from '../src/market/features/catalog/instrumentMaster.js';
import {fundClient} from '../src/market/features/funds/fundClient.js';
import {createReferenceSchedule} from '../src/market/services/referenceSchedule.js';
import {describeReferenceRefresh} from '../src/market/services/marketReferenceRefresh.js';
const dir=process.argv[2],old=process.argv[3],read=f=>JSON.parse(fs.readFileSync(path.join(dir,f),'utf8'));
const expected=read('expected.json'),nse=read('nse-expected.json'),checks=[],maxError={};let numeric=0;
const now=Date.parse('2026-12-20T04:45:00Z'),marketDay='2026-12-20';
function check(label,test){try{test();checks.push({label,ok:true});}catch(e){checks.push({label,ok:false,error:e.message});}}
async function asyncCheck(label,test){try{await test();checks.push({label,ok:true});}catch(e){checks.push({label,ok:false,error:e.message});}}
function near(label,actual,reference){numeric++;if(reference===null){assert.equal(actual,null);return;}const delta=Math.abs(actual-Number(reference)),err=delta/Math.max(1,Math.abs(Number(reference)));maxError[label]=Math.max(maxError[label]??0,err);assert.ok(Number.isFinite(actual)&&err<1e-8,label+': '+actual+' vs '+reference);}
const navRaw=code=>read('raw/history-'+code+'.body');
const obs=code=>navRaw(code).data.map(r=>({date:r.date.split('-').reverse().join('-'),nav:Math.round(Number(r.nav)*10000)/10000}));
const settings={period:14,fast:12,slow:26,signal:9,interval:'1d'};
for(const s of expected.series)check('M03A/B actual NAV '+s.code,()=>{
  const series=navSeriesQuality(obs(s.code),{today:marketDay});assert.equal(series.quality.accepted,s.count);
  const actual=computeResearchIndicators(series.bars,settings);
  for(const [key,val] of Object.entries(s.expected))near(key,actual[key],val);
  for(const key of ['atr','vwapApprox','relativeVolume'])assert.equal(actual[key],null);
});
for(const s of expected.ledger)check('M04 FIFO analytical ledger '+s.code,()=>{
  const [result]=calculateFifoLots(s.transactions,marketDay);assert.ok(result.valid);
  near('quantity',result.quantity,s.quantity);near('basis',result.cost,s.cost);near('realized',result.realized,s.realized);
});
const files=nse.files.map(f=>fs.readFileSync(path.join(dir,f),'utf8'));
const stockOptions=key=>({instrumentKey:key,interval:'1d',priceBasis:'unadjusted',fileName:'actual NSE bhavcopy',now});
for(const s of nse.benchmarks)check('M03A/B actual equity '+s.key,()=>{
  const result=normalizeEquityHistory(files,stockOptions(s.key));assert.equal(result.bars.length,s.count);
  const actual=computeResearchIndicators(result.bars,{period:2,fast:2,slow:3,signal:2,interval:'1d'});
  for(const k of ['atr','relativeVolume','sma'])near(k,actual[k],s[k]);
  assert.equal(actual.vwapApprox,null);
});
const native=normalizeEquityHistory(files,stockOptions(nse.benchmarks[0].key));
const base=expected.series.find(s=>s.count>30),source=obs(base.code),actual=navRaw(base.code);
check('M01 actual NSE master intake',()=>{
  const result=normalizeEquityCsv(fs.readFileSync(path.join(old,'raw/nse-archive.body'),'utf8'),'NSE',new Date(now).toISOString(),'official NSE');
  const keys=new Set(result.records.map(r=>r.key));
  assert.equal(result.rejected.length,0);
  assert.ok(nse.identitySample.length>=200);
  for(const row of nse.identitySample)assert.ok(result.records.some(r=>r.key==='NSE:'+row.symbol&&r.isins.includes(row.masterIsin))&&row.match);
  assert.ok(nse.benchmarks.filter(s=>keys.has(s.key)).length>=20);
});
check('M03A source cross-check',()=>assert.ok(expected.comparisons.filter(r=>r.status==='MATCH').length>=100));
check('M03A reject actual zero NAV scheme',()=>{const s=navSeriesQuality(obs(expected.rejected[0].code),{today:marketDay});assert.equal(s.quality.invalid,expected.rejected[0].invalid);assert.equal(s.bars.length,0);});
await asyncCheck('M03A production client rejects actual zero NAV HTTP 200 payload',async()=>{
  await assert.rejects(()=>fundClient.fetchFundHistory(expected.rejected[0].code,{now,fetchImpl:async()=>new Response(JSON.stringify(navRaw(expected.rejected[0].code)),{headers:{'content-type':'application/json'}})}),/invalid observations/i);
});
check('M03A reject conflicting actual dates',()=>assert.throws(()=>navSeriesQuality([...source,{...source[0],nav:source[0].nav+1}],{today:marketDay}),/conflicting/i));
check('M03A detect duplicate, no extra point',()=>{const r=navSeriesQuality([...source,source[0]],{today:marketDay});assert.equal(r.quality.duplicates,1);assert.equal(r.bars.length,source.length);});
check('M03A reject future observation',()=>assert.equal(navSeriesQuality([{...source[0],date:'2026-12-21'}],{today:marketDay}).quality.invalid,1));
check('M03A reject native adjustment mismatch',()=>assert.throws(()=>normalizeEquityHistory(files,{...stockOptions(native.instrumentKey),priceBasis:'adjusted supplied'}),/unadjusted/));
check('M03A reject native wrong instrument',()=>assert.throws(()=>normalizeEquityHistory(files,stockOptions('BSE:500001')),/NSE identity/));
const csv='instrumentKey,interval,date,open,high,low,close,volume\n'+native.bars.map(b=>[native.instrumentKey,'1d',b.date,b.open,b.high,b.low,b.close,b.volume].join(',')).join('\n');
check('M03B exact standardized/native parity',()=>assert.deepEqual(normalizeEquityHistory(csv,stockOptions(native.instrumentKey)).bars,native.bars));
check('M03B no fabricated intraday or NAV volume',()=>{const r=computeResearchIndicators(navSeriesQuality(source,{today:marketDay}).bars,settings);for(const k of ['atr','vwapApprox','relativeVolume'])assert.equal(r[k],null);});
check('M03B insufficient observations without extrapolation',()=>{let r=computeResearchIndicators(native.bars,settings);assert.equal(r.sma,null);assert.equal(r.rsi,null);assert.equal(r.macd,null);});
check('M03B invalid settings',()=>assert.throws(()=>computeResearchIndicators(native.bars,{...settings,slow:12}),/fast below slow/));
check('M03A mismatch CSV key',()=>assert.throws(()=>normalizeEquityHistory(csv,stockOptions(nse.benchmarks[1].key)),/mismatch/));
check('M03A reject impossible bar',()=>{const altered=csv.split('\n');const cells=altered[1].split(',');cells[4]='0';altered[1]=cells.join(',');assert.equal(normalizeEquityHistory(altered.join('\n'),stockOptions(native.instrumentKey)).quality.invalid,1);});
check('M04 FIFO rejects oversell',()=>{const tx=expected.ledger[0].transactions[2];assert.equal(calculateFifoLots([tx],marketDay)[0].valid,false);});
check('M04 no FIFO on future trade',()=>assert.equal(calculateFifoLots([{...expected.ledger[0].transactions[0],date:'2026-12-21'}],marketDay)[0].valid,false));
check('M04 split-date coverage no blended value',()=>{
 const tx=expected.ledger.slice(0,2).flatMap(x=>x.transactions),a=expected.ledger[0],b=expected.ledger[1];
 const marks={['FUND:'+a.code]:{price:Number(a.transactions[3].price),asOfDate:'2026-12-18'},['FUND:'+b.code]:{price:Number(b.transactions[3].price),asOfDate:'2026-12-19'}};
 const result=describePortfolioValuation(tx,marks,marketDay);assert.equal(result.totalCurrentValue,null);assert.equal(datedCoverage(result).groups.length,2);
});
check('M04 unpriced position visible',()=>assert.equal(datedCoverage(describePortfolioValuation(expected.ledger[0].transactions,{},marketDay)).missing.length,1));
check('M04 no source receipt no apply',()=>assert.equal(qualifiedNavMark({instrumentKey:'FUND:'+base.code,symbol:base.code},{schemeCode:base.code,date:source[0].date,nav:source[0].nav},null,marketDay,'2026-01-01').ok,false));
// Actual recorded series passed into the real client parser as captured-source replay, not fabricated prices.
await asyncCheck('M03A real captured source response qualifies',async()=>{
 const series=await fundClient.fetchFundHistory(base.code,{now,fetchImpl:async()=>new Response(JSON.stringify(actual),{headers:{'content-type':'application/json'}})});
 assert.equal(series.observations.length,base.count);
 assert.equal(series.receipt.providerAsOf,base.last);
 const position={instrumentKey:'FUND:'+base.code,symbol:base.code};
 assert.equal(qualifiedNavMark(position,{schemeCode:base.code,nav:series.latestNav,date:series.latestDate,delivery:'cache',receipt:series.receipt},null,marketDay,'2026-01-01').ok,false);
});
// Scheduler state-machine fault injections: virtual time, actual source-dated observation values.
// Each fault run is separately named, with no fake market data and no live request claims.
const modes=['transport-error','retained-cache','unavailable','missing-row','exception'];
for(const mode of modes)for(const [family,threshold,baseMs,jitter] of [['funds',1,120000,0],['funds',2,180000,.1],['funds',3,240000,.25],['funds',1,600000,.5]])
 await asyncCheck('M02B '+mode+' threshold '+threshold+' base '+baseMs+' jitter '+jitter,async()=>{
 let t=now,fn=null,delay=0,updates,calls=0,active=true;
 const reference={date:source[0].date,delivery:mode==='retained-cache'?'cache':'provider',nav:source[0].nav};
 const random=.5,intervalMs=60000,maxMs=600000;
 const schedule=createReferenceSchedule({clock:()=>t,random:()=>random,schedule:(f,ms)=>{fn=f;delay=ms;return 1;},cancel:()=>{fn=null;},
   onUpdate:s=>{updates=s;},refresh:async()=>{calls++;
     if(mode==='exception')throw new Error('Deliberate transport exception');
     return {expected:1,rows:mode==='missing-row'?[]:[describeReferenceRefresh({key:'FUND:'+base.code,type:'NAV',
       value:mode==='unavailable'?null:reference,error:mode==='transport-error'?new Error('Deliberate outage'):null,checkedAt:new Date(t).toISOString(),now:t})]};}});
 schedule.start({funds:family==='funds',fx:false,intervalMs,baseMs,maxMs,threshold,jitter,active:()=>active});
 for(let attempt=1;attempt<=threshold+1;attempt++){
   fn();await new Promise(r=>setImmediate(r));
   assert.equal(updates.families.funds.failures,attempt);
   const expectedDelay=Math.round(Math.min(maxMs,(attempt>=threshold?Math.max(intervalMs,Math.min(maxMs,baseMs*2**(attempt-threshold))):intervalMs)*(1+jitter*random)));
   assert.equal(updates.families.funds.nextAt-t,expectedDelay);
   if(mode==='transport-error'||mode==='retained-cache')assert.equal(updates.families.funds.lastResult.rows[0].date,reference.date);
   active=false;schedule.wake();assert.equal(fn,null);active=true;schedule.wake();assert.equal(delay,expectedDelay);t+=expectedDelay;
 }
 schedule.stop();assert.equal(fn,null);assert.equal(calls,threshold+1);
});
await asyncCheck('M02B independent family state and successful dated results reset',async()=>{
 let t=now,fn,updates,recover=false;
 const fx=JSON.parse(fs.readFileSync(path.join(old,'raw/fx.body'),'utf8'));
 const schedule=createReferenceSchedule({clock:()=>t,random:()=>0,schedule:f=>{fn=f;return 1;},cancel:()=>{fn=null;},onUpdate:s=>updates=s,
  refresh:async options=>({expected:1,rows:[describeReferenceRefresh({key:options.includeFunds?'FUND:'+base.code:'USD/INR',type:options.includeFunds?'NAV':'FX_REFERENCE',
   value:options.includeFunds?{date:source[0].date,nav:source[0].nav}:{date:fx.date,rate:fx.rate,referenceProvider:'ecb'},
   error:options.includeFunds&&!recover?new Error('Local outage control'):null,now:t})]})});
 schedule.start({funds:true,fx:true,intervalMs:60000,baseMs:120000,maxMs:600000,threshold:1,jitter:0,active:()=>true});
 fn();await new Promise(r=>setImmediate(r));assert.equal(updates.families.funds.failures,1);assert.equal(updates.families.fx.failures,0);
 recover=true;t+=120000;fn();await new Promise(r=>setImmediate(r));assert.equal(updates.families.funds.failures,0);assert.equal(updates.families.fx.failures,0);schedule.stop();
});
const summary={passed:checks.filter(x=>x.ok).length,failed:checks.filter(x=>!x.ok).length,numericComparisons:numeric,maxError,checks};
fs.writeFileSync(path.join(dir,'production-checks.json'),JSON.stringify(summary,null,2));console.log(JSON.stringify({...summary,checks:checks.filter(x=>!x.ok)}));
if(summary.failed)process.exitCode=1;
