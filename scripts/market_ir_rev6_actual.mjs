// Actual original MFapi bytes, supplied explicitly by operator; no network/mock.
// The Python oracle is independently constructed from the same provider bytes.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {parseMfapiHistoryFile,MFAPI_HISTORY_LOCAL} from '../src/market/features/nav/mfapiHistoryFile.js';
import {normalizeCatalogueImport} from '../src/market/features/catalog/catalogImport.js';
import {EMPTY_MASTER,mergeMaster,buildMasterSearch,normalizeFundDirectory} from '../src/market/features/catalog/instrumentMaster.js';
import {reconcileSourceInventories} from '../src/market/features/catalog/catalogSourceInventory.js';
import {listingFromCatalogue,portfolioPositionKey,listingFingerprint,holdingIdentity,parsePortfolioPositionKey} from '../src/market/features/portfolio/listingIdentity.js';
import {replayPortfolio} from '../src/market/features/portfolio/portfolioAccounting.js';
import {encodeAccountBackup,decodeAccountBackup} from '../src/market/features/portfolio/portfolioUnifiedBackup.js';
import {replayAccountEvents} from '../src/market/features/portfolio/portfolioEvents.js';
import {validLocalSourceMark} from '../src/market/features/portfolio/localSourceMark.js';
const [dirPath,histPath,oraclePath,outPath]=process.argv.slice(2);
const [dir,hist,oracleText]=await Promise.all([dirPath,histPath,oraclePath].map(p=>fs.readFile(p,'utf8')));
const o=JSON.parse(oracleText),hash=x=>createHash('sha256').update(x).digest('hex'),today='2026-12-20',checkedAt=today+'T10:02:04Z';
assert.equal(hash(dir),o.receipts[0].sha256);assert.equal(hash(hist),o.receipts[1].sha256);
const batch=normalizeCatalogueImport({kind:'import',venue:'MFapi',csv:dir,fileName:'actual-directory.json',checkedAt});
const next=normalizeCatalogueImport({kind:'import',venue:'MFapi',csv:hist,fileName:'actual-history.json',checkedAt});
const master=mergeMaster(mergeMaster(EMPTY_MASTER,batch.batch,batch.receipt),next.batch,next.receipt),search=buildMasterSearch(master.records);
const controls=[],run=(id,test)=>{try{test();controls.push({id,pass:true});}catch(e){controls.push({id,pass:false,error:e.message});}};
const raw=JSON.parse(dir),h=JSON.parse(hist),parsed=parseMfapiHistoryFile(hist,today),map=new Map(parsed.rows.map(r=>[r.date,r]));
let cataloguePassed=0,historyPassed=0,adversePassed=0,markPassed=0,accountPassed=0;
for(const claim of o.claims){const match=search(claim.code,{limit:1})[0];assert.equal(match.code,claim.code);assert.equal(match.name,claim.name);assert.deepEqual([...match.isins].sort(),claim.isins);cataloguePassed++;}
for(const r of o.rows){const v=map.get(r.date);assert.equal(v.navText,r.nav);assert.equal(v.sourceRow,r.row);assert.equal(v.code,o.scheme.code);assert.deepEqual(v.isins,o.scheme.isins);historyPassed++;}
const candidates=raw.filter(r=>r.isinGrowth||r.isinDivReinvestment);
for(const a of candidates.slice(0,100)){
  // Replace the first available ISIN with a different real ISIN from this actual
  // directory; this is a deliberate adverse mutation, not a new source report.
  const ids=[a.isinGrowth,a.isinDivReinvestment].filter(Boolean);
  const replacement=candidates.flatMap(r=>[r.isinGrowth,r.isinDivReinvestment]).find(x=>x&&!ids.includes(x));
  const mutation={...a,isinGrowth:replacement,isinDivReinvestment:null};
  const b=normalizeFundDirectory([mutation],checkedAt),m=mergeMaster(master,b,{kind:'import',venue:'MFapi',checkedAt});
  const id='FUND:'+a.schemeCode;assert.ok(m.conflicts.some(x=>x.id===id));
  assert.deepEqual(m.records.find(x=>x.id===id).isins,master.records.find(x=>x.id===id).isins);adversePassed++;
}
const row=master.records.find(r=>r.code===o.scheme.code),identity=listingFromCatalogue(row),base=row.key;
const trade=(id,kind,record,qty,fee)=>({id,type:kind,date:record.date,sequenceIndex:1,quantity:Number(qty),price:Number(record.nav),fee:Number(fee),instrumentKey:base,listingIdentity:identity});
const key=portfolioPositionKey(trade('ref','BUY',o.rows.at(-1),1,0)),canonical=hash(JSON.stringify(parsed.rows));
const mark=(r)=>({price:Number(r.nav),asOfDate:r.date,localSource:{kind:MFAPI_HISTORY_LOCAL,key,date:r.date,price:Number(r.nav),identityFingerprint:listingFingerprint(identity),sourceRow:r.row,reportDigest:o.receipts[1].sha256,decodedDigest:o.receipts[1].sha256,canonicalSha256:canonical,fileName:'actual-history.json',observationId:o.scheme.code+'|'+r.date}});
const outcomes=[];
for(const r of o.marks){const m=mark(r);assert.equal(map.get(r.date).nav,m.price);assert.ok(validLocalSourceMark(m.localSource,key,m.price,r.date,[trade('ref','BUY',o.rows.at(-1),1,0)]));markPassed++;}
for(const c of o.cases){const [a,b,s,m]=c.records,txs=[trade(c.id+'b1','BUY',a,c.quantities[0],c.fees[0]),trade(c.id+'b2','BUY',b,c.quantities[1],c.fees[1]),trade(c.id+'s','SELL',s,c.quantities[2],c.fees[2])];
  const events=[{id:c.id+'d',type:'DEPOSIT',date:a.date,sequenceIndex:0,amount:Number(c.deposit)}];
  const r=replayAccountEvents(txs,events,{[key]:mark(m)},m.date),p=r.positions[0];
  assert.equal(r.complete,true,r.warnings.join(';'));const actual={cash:r.cash,units:p.units,basis:p.basis,realized:r.realized,value:p.value,unrealized:r.unrealized,total:r.total};
  let maxAbsoluteError=0;
  for(const [k,v] of Object.entries(actual)){const err=Math.abs(v-Number(c.expected[k]));assert.ok(err<=(k==='units'?1e-8:0.01),c.id+' '+k+' '+err);maxAbsoluteError=Math.max(err,maxAbsoluteError);}
  outcomes.push({id:c.id,maxAbsoluteError,pass:true});accountPassed++;
}
// 5 critical+2 general source-derived falsifiers; mutations are not data feeds.
const mutate=fn=>{const copy=structuredClone(h);fn(copy);return JSON.stringify(copy);};
run('C1 wrong scheme response rejected as exact selected identity',()=>{const other=parseMfapiHistoryFile(mutate(x=>{x.meta.scheme_code=100027;}),today);assert.notEqual(other.rows[0].key,base);});
run('C2 conflicting value same date',()=>assert.throws(()=>parseMfapiHistoryFile(mutate(x=>x.data.push({...x.data[0],nav:String(Number(x.data[0].nav)+1)})),today),/Conflicting/));
run('C3 wrong or absent successful metadata',()=>assert.throws(()=>parseMfapiHistoryFile(mutate(x=>delete x.meta),today)));
run('C4 future observation rejected without date substitution',()=>{const r=parseMfapiHistoryFile(mutate(x=>x.data.unshift({...x.data[0],date:'21-12-2026'})),today);assert.equal(r.rejected,1);assert.equal(r.rows.length,parsed.rows.length);});
run('C5 nonpositive NAV rejected',()=>{const r=parseMfapiHistoryFile(mutate(x=>x.data[0].nav='0'),today);assert.equal(r.rejected,1);assert.equal(r.rows.length,parsed.rows.length-1);});
run('G1 identical same-date replay idempotent',()=>{const r=parseMfapiHistoryFile(mutate(x=>x.data.push(x.data[0])),today);assert.equal(r.rows.length,parsed.rows.length);assert.equal(r.duplicates,1);});
run('G2 actual scheme identity and date exact',()=>assert.deepEqual(holdingIdentity([trade('ref','BUY',o.rows.at(-1),1,0)],key,o.marks[0].date).identity,identity));
// Exact-listing bucket adverse controls using an ISIN from another actual
// provider row, intentionally relabelled to the same scheme code. This is
// a conflict control, not a claim that such a second scheme exists.
const reference=o.marks[0],otherIsin=candidates.flatMap(x=>[x.isinGrowth,x.isinDivReinvestment]).find(x=>x&&!identity.isins.includes(x));
const t1=trade('side-a','BUY',reference,3,0),t2={...trade('side-b','BUY',reference,7,0),listingIdentity:{...identity,isins:[otherIsin],isin:otherIsin}};
const otherKey=portfolioPositionKey(t2),t0={...trade('legacy','BUY',reference,2,0),listingIdentity:null};
const pairMarks={[key]:{price:Number(reference.nav),asOfDate:reference.date},[otherKey]:{price:Number(reference.nav),asOfDate:reference.date}};
run('I-C1 complete identities sharing a base code separate positions',()=>{const r=replayPortfolio([t1,t2],pairMarks);assert.equal(r.positions.length,2);assert.equal(r.positions.find(p=>p.positionKey===key).currentQty,3);assert.equal(r.positions.find(p=>p.positionKey===otherKey).currentQty,7);});
run('I-C2 sale cannot consume another exact identity',()=>{const r=replayPortfolio([t1,t2,{...t1,id:'oversell',type:'SELL',quantity:4,sequenceIndex:2}],pairMarks);assert.equal(r.hasInvalidLedger,true);});
run('I-C3 base mark cannot price qualified holdings',()=>{const r=replayPortfolio([t1,t2],{[base]:pairMarks[key]});assert.equal(r.totalCurrentValue,null);});
run('I-C4 code-only trade remains separately unqualified',()=>{const r=replayPortfolio([t1,t0],{...pairMarks,[base]:pairMarks[key]});assert.equal(r.positions.length,2);assert.equal(r.positions.find(p=>p.positionKey===base).currentQty,2);});
run('I-C5 source receipt for one listing cannot mark another',()=>assert.equal(validLocalSourceMark(mark(reference).localSource,otherKey,Number(reference.nav),reference.date,[t1,t2]),false));
run('I-G1 exact key roundtrip and malformed key rejected',()=>{assert.equal(parsePortfolioPositionKey(key).base,base);assert.equal(parsePortfolioPositionKey(key+'x'),null);assert.notEqual(otherKey,key);});
run('I-G2 complete backup preserves distinct slot marks and ledger',()=>{const data=decodeAccountBackup(encodeAccountBackup({name:'Designed adverse identity case',transactions:[t1,t2],manualPriceMarks:pairMarks},[]));assert.deepEqual(Object.keys(data.portfolio.manualPriceMarks).sort(),[key,otherKey].sort());assert.equal(replayPortfolio(data.portfolio.transactions,data.portfolio.manualPriceMarks).positions.length,2);});
// Further source-priced adverse ledger controls on the first independently
// reconciled actual NAV case. Mutate transactions/fees, not the source feed.
const c=o.cases[0],[b1,b2,ss,md]=c.records,ts=[trade('b1','BUY',b1,c.quantities[0],2),trade('b2','BUY',b2,c.quantities[1],3),trade('sale','SELL',ss,c.quantities[2],4)];
const es=[{id:'funding',type:'DEPOSIT',date:b1.date,sequenceIndex:0,amount:Number(c.deposit)}],ms={[key]:mark(md)};
const ar=(tr=ts,events=es,marks=ms,d=md.date)=>replayAccountEvents(tr,events,marks,d);
run('A-C1 altered same-date value with retained receipt rejected',()=>assert.equal(ar(ts,es,{[key]:{...ms[key],price:ms[key].price+1}}).total,null));
run('A-C2 future receipt not carried backward',()=>assert.equal(ar(ts,es,ms,ss.date).total,null));
run('A-C3 duplicate sale cannot credit proceeds twice',()=>assert.equal(ar([...ts,ts[2]]).complete,false));
run('A-C4 sale cannot oversell quantity',()=>assert.equal(ar([ts[0],ts[1],{...ts[2],quantity:99999}]).complete,false));
run('A-C5 omitted fee cannot be treated as confirmed zero',()=>{const r=ar([{...ts[0],fee:null},...ts.slice(1)]);assert.equal(r.cash,null);assert.equal(r.total,null);});
run('A-G1 complete account backup preserves actual source receipts and balances',()=>{const b=decodeAccountBackup(encodeAccountBackup({name:'Designed actual-NAV scenario',transactions:ts,manualPriceMarks:ms},es));assert.equal(ar(b.portfolio.transactions,b.events,b.portfolio.manualPriceMarks).total,ar().total);});
run('A-G2 insufficient cash and absent funding remain explicit',()=>{assert.equal(ar(ts,[{...es[0],amount:1}]).total,null);assert.equal(ar(ts,[]).total,null);});
const inventory=reconcileSourceInventories(master.records,master.conflicts,master.inventories).map(x=>({profile:x.profile,eligible:x.eligible,matched:x.matched,codeOnly:x.codeOnly,ambiguous:x.ambiguous,conflict:x.conflict,missing:x.missing}));
assert.ok(controls.every(x=>x.pass),JSON.stringify(controls.filter(x=>!x.pass)));
const out={scope:o.source,cataloguePassed,historyPassed,adversePassed,markPassed,accountPassed,controls,inventory,accounts:outcomes,receipts:o.receipts,precision:'INR 0.01 / quantity 1e-8; source NAV string/row/date/ISIN exact; source marks via actual archive UI separately'};
await fs.writeFile(outPath,JSON.stringify(out,null,2));console.log(JSON.stringify(out,null,2));
