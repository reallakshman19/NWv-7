// Exact-source checks on retained actual files; adverse controls mutate only
// the explicit fields under review. No mock source or invented market price.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {normalizeCatalogueImport} from '../src/market/features/catalog/catalogImport.js';
import {EMPTY_MASTER,mergeMaster} from '../src/market/features/catalog/instrumentMaster.js';
import {listingFromCatalogue,listingFingerprint,portfolioPositionKey} from '../src/market/features/portfolio/listingIdentity.js';
import {reviewCatalogueListing} from '../src/market/features/portfolio/catalogueListingReview.js';
import {validLocalSourceMark} from '../src/market/features/portfolio/localSourceMark.js';
import {replayAccountEvents} from '../src/market/features/portfolio/portfolioEvents.js';
import {parseMfapiHistoryFile,MFAPI_HISTORY_LOCAL} from '../src/market/features/nav/mfapiHistoryFile.js';
const [directoryPath,historyPath,priorOraclePath,datedOraclePath,out]=process.argv.slice(2);
const d=await fs.readFile(directoryPath),h=await fs.readFile(historyPath),prior=JSON.parse(await fs.readFile(priorOraclePath)),o=JSON.parse(await fs.readFile(datedOraclePath));
const sha=b=>createHash('sha256').update(b).digest('hex'),today='2026-12-20';
assert.equal(sha(d),o.directorySha256);assert.equal(sha(h),o.historySha256);
const directory=normalizeCatalogueImport({kind:'import',venue:'MFapi',csv:d.toString(),fileName:'actual-directory.json',checkedAt:today+'T10:02:04Z'});
const history=normalizeCatalogueImport({kind:'import',venue:'MFapi',csv:h.toString(),fileName:'actual-history.json',checkedAt:today+'T10:02:04Z'});
const master=mergeMaster(mergeMaster(EMPTY_MASTER,directory.batch,directory.receipt),history.batch,history.receipt);
const controls=[],run=(id,fn)=>{try{fn();controls.push({id,pass:true});}catch(e){controls.push({id,pass:false,error:e.message});}};
let identityCases=0;
for(const claim of prior.claims.filter(c=>c.isins.length).slice(100,200)){
  const base='FUND:'+claim.code,row=master.records.find(r=>r.key===base),id=listingFromCatalogue(row);
  assert.deepEqual(id.isins,claim.isins);assert.equal(row.name,claim.name);
  assert.equal(reviewCatalogueListing(master.records,master.conflicts,base,id).state,'EXACT_RECORDED');
  assert.equal(reviewCatalogueListing(master.records,master.conflicts,base,null).state,'CANDIDATE_ONLY');identityCases++;
}
assert.equal(identityCases,100);
const base='FUND:'+o.scheme.code,row=master.records.find(r=>r.key===base),identity=listingFromCatalogue(row),tx=o.backup.portfolio.transactions,events=o.backup.events,key=portfolioPositionKey(tx[0]);
const different=master.records.find(r=>r.key!==base&&r.isins.length&&r.isins[0]!==identity.isins[0]);
const record=o.samples.at(-1),canonical=sha(Buffer.from(JSON.stringify(parseMfapiHistoryFile(h.toString(),today).rows)));
const receipt=r=>({kind:MFAPI_HISTORY_LOCAL,key,date:r.date,price:Number(r.nav),identityFingerprint:listingFingerprint(identity),sourceRow:r.row,reportDigest:sha(h),decodedDigest:sha(h),canonicalSha256:canonical,fileName:'actual-history.json',observationId:o.scheme.code+'|'+r.date});
const r=receipt(record);
run('M01-C1 manual code candidate does not attach identity',()=>assert.equal(reviewCatalogueListing(master.records,[],base,null).state,'CANDIDATE_ONLY'));
run('M01-C2 different actual ISIN on same code is mismatch',()=>assert.equal(reviewCatalogueListing(master.records,[],base,{...identity,isins:different.isins}).state,'MISMATCH'));
run('M01-C3 actual exact record marked conflict is not corroborated',()=>assert.equal(reviewCatalogueListing(master.records,[{id:row.id}],base,identity).state,'MISMATCH'));
run('M01-C4 incomplete actual scheme identity not exact',()=>assert.equal(reviewCatalogueListing(master.records,[],base,{...identity,isins:[]}).state,'INCOMPLETE'));
run('M01-C5 another actual code cannot be used for selected base',()=>assert.equal(reviewCatalogueListing(master.records,[],base,listingFromCatalogue(different)).state,'MISMATCH'));
run('M01-G1 matching actual row without mutation',()=>{const before=JSON.stringify(identity);assert.equal(reviewCatalogueListing(master.records,[],base,identity).state,'EXACT_RECORDED');assert.equal(JSON.stringify(identity),before);});
run('M01-G2 absent directory not silently promoted',()=>assert.equal(reviewCatalogueListing([],[],base,identity).state,'NOT_FOUND'));
run('M04-C1 same-value wrong observation id rejected',()=>assert.equal(validLocalSourceMark({...r,observationId:o.scheme.code+'|'+o.samples[0].date},key,r.price,r.date,tx),false));
run('M04-C2 original and decoded digest inconsistency',()=>assert.equal(validLocalSourceMark({...r,decodedDigest:sha(d)},key,r.price,r.date,tx),false));
run('M04-C3 date substitution despite unchanged price rejected',()=>assert.equal(validLocalSourceMark(r,key,r.price,o.samples[0].date,tx),false));
run('M04-C4 base-only position cannot use exact source mark',()=>assert.equal(validLocalSourceMark(r,base,r.price,r.date,tx),false));
run('M04-C5 same-code conflicting actual ISIN rejected',()=>assert.equal(validLocalSourceMark(r,key,r.price,r.date,tx.map(t=>({...t,listingIdentity:{...identity,isins:different.isins}}))),false));
run('M04-G1 authentic receipt shape and exact identity/date',()=>assert.equal(validLocalSourceMark(r,key,r.price,r.date,tx),true));
run('M04-G2 actual-date replay never mutates saved ledger',()=>{const before=JSON.stringify(o.backup);replayAccountEvents(tx,events,{[key]:{price:r.price,asOfDate:r.date,localSource:r}},r.date);assert.equal(JSON.stringify(o.backup),before);});
const dates=[];
for(const s of o.samples){
 const source=receipt(s),marks={[key]:{price:source.price,asOfDate:s.date,localSource:source}};
 const a=replayAccountEvents(tx,events,marks,s.date),p=a.positions.find(x=>x.key===key),values={cash:a.cash,realized:a.realized,units:p.units,basis:p.basis,value:p.value,unrealized:a.unrealized,total:a.total};
 const errors=Object.entries(values).map(([k,v])=>Math.abs(v-Number(s.expected[k])));
 assert.equal(a.complete,true);assert.ok(errors.every((v,i)=>v<=(Object.keys(values)[i]==='units'?1e-8:.01)));
 dates.push({date:s.date,row:s.row,pass:true,maxError:Math.max(...errors)});
}
assert.ok(controls.every(c=>c.pass),JSON.stringify(controls.filter(c=>!c.pass)));
await fs.writeFile(out,JSON.stringify({scope:o.scope,identityCases,receiptBindingControls:controls,datedCases:dates},null,2));
console.log('PASS',identityCases,'actual identity review cases,',controls.length,'falsifiers,',dates.length,'Decimal dated account scenarios');
