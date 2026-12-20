import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {normalizeFundDirectory,normalizeAmfiDirectory,mergeMaster,EMPTY_MASTER,buildMasterSearch,normalizeEquityCsv} from '../src/market/features/catalog/instrumentMaster.js';
const root=process.argv[2];
if(!root)throw new Error('Supply actual acquisition directory');
const now=new Date().toISOString();
const official=normalizeAmfiDirectory(fs.readFileSync(path.join(root,'amfi-official.body'),'utf8'),now,'NAVAll.txt');
let master=mergeMaster(EMPTY_MASTER,official,{kind:'import',venue:'AMFI',checkedAt:now});
const equity=normalizeEquityCsv(fs.readFileSync(path.join(root,'nse-archive.body'),'utf8'),'NSE',now,'EQUITY_L.csv');
master=mergeMaster(master,equity,{kind:'import',venue:'NSE',checkedAt:now});
const officialCodes=new Set(official.records.map(r=>r.code)), directoryCodes=new Set();
let rawRows=0, rejected=0, pages=0;
for(const file of fs.readdirSync(root).filter(n=>/^mf-page-\d+\.body$/.test(n)).sort()){
  let rows;try{rows=JSON.parse(fs.readFileSync(path.join(root,file),'utf8'));}catch{continue;}
  if(!Array.isArray(rows))continue;
  const batch=normalizeFundDirectory(rows,now);rawRows+=rows.length;rejected+=batch.rejected.length;pages++;
  batch.records.forEach(r=>directoryCodes.add(r.code));
  master=mergeMaster(master,batch,{kind:'page',offset:(pages-1)*1000,limit:1000,checkedAt:now});
}
const search=buildMasterSearch(master.records), tests=[], time=[];
const check=(label,run)=>{try{run();tests.push({label,pass:true});}catch(e){tests.push({label,pass:false,error:e.message});}};
const sample=official.records.filter(r=>r.isins.length).filter((_,i)=>i%Math.max(1,Math.floor(official.records.length/250))===0).slice(0,200);
check('200 exact official scheme identities',()=>{assert.equal(sample.length,200);for(const r of sample){const t=performance.now();const matches=search(r.id);time.push(performance.now()-t);assert.equal(matches[0]?.id,r.id);}});
const officialMatches=master.records.filter(r=>r.type==='FUND'&&officialCodes.has(r.code));
check('official denominator, every unique scheme retained',()=>assert.equal(officialMatches.length,officialCodes.size));
check('wrong exchange isolated; invalid CSV does not overwrite',()=>{assert.throws(()=>normalizeEquityCsv('scheme code,scheme name\n'+sample[0].code+','+sample[0].name,'NSE',now,'wrong.csv'));assert.equal(search('NSE:'+sample[0].code).length,0);});
const common=official.records.filter(r=>r.plan&&r.option).slice(0,50);
check('50 plan/option and ISIN identities not conflated',()=>{assert.equal(common.length,50);for(const r of common){const match=search(r.id)[0];assert.equal(match.id,r.id);assert.equal(match.plan,r.plan);assert.equal(match.option,r.option);}});
check('50 actual distinct ISIN collision controls retain prior exact identity',()=>{
 for(let i=0;i<50;i++){
  const prior=master.records.find(r=>r.id===sample[i].id), other=sample.find(r=>r.isins[0]!==prior.isins[0]);
  const result=mergeMaster(master,{records:[{...prior,isins:other.isins}],received:1,rejected:[]},{kind:'page',offset:999999,limit:1,checkedAt:now});
  assert.ok(result.conflicts.some(c=>c.id===prior.id));assert.deepEqual(result.records.find(r=>r.id===prior.id).isins,prior.isins);
 }
});
check('50 rename controls preserve actual names; no new identifier',()=>{
 const records=sample.slice(0,50).map(r=>{const prior=master.records.find(v=>v.id===r.id);return {...prior,name:prior.name+' (negative control rename)'};});
 const result=mergeMaster(master,{records,received:records.length,rejected:[]},{kind:'import',checkedAt:now});
 assert.equal(result.records.length,master.records.length);
 for(const r of records)assert.ok(result.records.find(v=>v.id===r.id).aliases.includes(master.records.find(v=>v.id===r.id).name));
});
check('200 actual NSE listing identities resolve exact venue and series; cross-venue securities distinct',()=>{
 const sampleEquity=equity.records.slice(0,200);assert.equal(sampleEquity.length,200);
 for(const r of sampleEquity){assert.equal(search(r.id)[0].id,r.id);assert.equal(search(r.id)[0].isins[0],r.isins[0]);}
 const e=sampleEquity[0], control={...e,id:'BSE:999999',key:'BSE:999999',venue:'BSE',code:'999999'};
 const result=mergeMaster(master,{records:[control],received:1,rejected:[]},{kind:'import',checkedAt:now});
 assert.ok(result.records.some(r=>r.id===e.id));assert.ok(result.records.some(r=>r.id===control.id));
});
check('NAV prices dropped from official catalogue and no publication capability',()=>{for(const r of master.records){assert.equal(r.nav,undefined);assert.equal(r.value,undefined);}});
for(const r of sample){const t=performance.now();search(r.name.split(' ').slice(0,3).join(' '));time.push(performance.now()-t);}
time.sort((a,b)=>a-b);
const output={nseRows:equity.received,nseValid:equity.records.length,nseUnique:new Set(equity.records.map(r=>r.id)).size,nseRejected:equity.rejected.length,officialRows:official.received,officialValid:official.records.length,officialUnique:officialCodes.size,officialRejected:official.rejected.length,
 mfapiPages:pages,mfapiRows:rawRows,mfapiUnique:directoryCodes.size,mfapiRejected:rejected,
 intersection:[...officialCodes].filter(c=>directoryCodes.has(c)).length,masterRecords:master.records.length,conflictCount:master.conflicts.length,
 performance:{measurements:time.length,p95Ms:time[Math.floor(time.length*.95)],maxMs:time.at(-1)},tests};
console.log(JSON.stringify(output,null,2));if(tests.some(t=>!t.pass))process.exitCode=1;
