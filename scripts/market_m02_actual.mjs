// Captured provider bytes from actual HTTP requests, replayed through the
// production adapter. Explicit failure injection is a falsifier, NOT an
// upstream source event. No invented observations or receipts.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fundClient} from '../src/market/features/funds/fundClient.js';
import {createPriceRefreshCoordinator} from '../src/market/services/priceRefreshCoordinator.js';
import {projectReferenceObservation} from '../src/market/services/referenceAcquisition.js';
import {mayPerformSourceAction} from '../src/market/registry/sourceRegistry.js';
const raw=process.argv[2];if(!raw)throw new Error('Provide actual-source capture directory');
const load=name=>JSON.parse(fs.readFileSync(path.join(raw,name),'utf8'));
const latest=new Map(),windows=new Map();
for(const name of fs.readdirSync(raw)){
  if(!/^(mf-nav|nav-\d+|active-nav-\d+|matched-nav-\d+|active-window-\d+)\.body$/.test(name))continue;
  try{
    const obj=load(name);if(obj.status!=='SUCCESS'||!obj.data?.length||!obj.meta?.scheme_code)continue;
    const map=name.includes('window')?windows:latest;map.set(String(obj.meta.scheme_code),{name,obj});
  }catch{}
}
const results=[], control=(name,fn)=>Promise.resolve().then(fn).then(detail=>results.push({name,pass:true,detail})).catch(e=>results.push({name,pass:false,detail:e.message}));
const response=(obj,status=200)=>new Response(JSON.stringify(obj),{status,headers:{'content-type':'application/json'}});
const now=Date.now(), iso=date=>date.split('-').reverse().join('-');
const current=[...windows].filter(([code,w])=>latest.has(code)&&w.obj.data.some(r=>r.date===latest.get(code).obj.data[0].date));
for(const [code,w] of current){
  const l=latest.get(code), other=[...latest].find(([id])=>id!==code)[1];
  for(const mode of ['503','network','timeout','wrong-identity','older-http-200']){
    await control(code+' '+mode+' → actual 14-day window',async()=>{
      const urls=[],notBefore=iso(l.obj.data[0].date);
      const old=w.obj.data.find(r=>iso(r.date)<notBefore);
      if(mode==='older-http-200'&&!old)throw new Error('No genuine older observation available');
      const item=await fundClient.fetchLatestNav(code,{now,notBefore,fetchImpl:async url=>{
        urls.push(url);
        if(url.includes('/latest')){
          if(mode==='503')return response({},503);
          if(mode==='network')throw new TypeError('deliberate transport interruption');
          if(mode==='timeout')throw new DOMException('deliberate timeout','TimeoutError');
          if(mode==='wrong-identity')return response(other.obj);
          return response({...w.obj,data:[old]});
        }
        return response(w.obj);
      }});
      assert.equal(item.schemeCode,code);assert.equal(item.date,notBefore);assert.equal(item.deliveryTier,2);assert.equal(item.receipt.providerAsOf,notBefore);assert.equal(urls.length,2);
      return {source:l.name,secondary:w.name,date:item.date,tier:item.deliveryTier};
    });
  }
}
const code='125497', l=latest.get(code);
if(l){
 const item=await fundClient.fetchLatestNav(code,{now,fetchImpl:async()=>response(l.obj)});
 const instrument={instrumentId:'FUND:'+code,type:'FUND',currency:'INR',displayName:l.obj.meta.scheme_name};
 const request={sourceId:'mfapi',action:'BROWSER_FETCH',kind:'NAV',instrument,url:'https://api.mfapi.in/mf/'+code+'/latest'};
 const coordinator=createPriceRefreshCoordinator({timeoutMs:35,maxRetries:0});
 const projected=projectReferenceObservation(request,item,item.nav);
 await coordinator.refresh(request,async()=>projected);
 await control('Actual prior survives enforced coordinator timeout without new source clock',async()=>{
   const result=await coordinator.refresh(request,()=>new Promise(()=>{}));
   assert.equal(result.reasonCode,'TIMEOUT');assert.equal(result.retainedObservation.observedAt,item.date);assert.equal(result.observation,null);return result.reasonCode;
 });
 await control('429 does not retry even when marked transient',async()=>{
   let count=0;const c=createPriceRefreshCoordinator({maxRetries:2});
   await c.refresh(request,async()=>projected);
   const result=await c.refresh(request,async()=>{count++;throw Object.assign(new Error('deliberate 429'),{status:429,retryable:true});});
   assert.equal(count,1);assert.equal(result.reasonCode,'RATE_LIMITED');assert.equal(result.retainedObservation.observedAt,item.date);return {count};
 });
 await control('Same-day conflicting observation rejected (fault injection using different actual value)',async()=>{
   const different=[...latest].find(([id,obj])=>id!==code&&Number(obj.obj.data[0].nav)!==item.nav)[1];
   const result=await coordinator.refresh(request,async()=>({...projected,observation:{...projected.observation,value:Number(different.obj.data[0].nav)}}));
   assert.equal(result.reasonCode,'OLDER_OR_CONFLICTING_OBSERVATION');assert.equal(result.retainedObservation.value,item.nav);return result.reasonCode;
 });
 await control('Public snapshot permission rejected before any adapter runs',async()=>{
   let ran=false;const result=await coordinator.refresh({...request,action:'PUBLIC_SNAPSHOT'},async()=>{ran=true;return projected;});
   assert.equal(ran,false);assert.equal(result.state,'SOURCE_RESTRICTED');assert.equal(result.retainedObservation,null);assert.equal(mayPerformSourceAction('mfapi','PUBLIC_SNAPSHOT'),false);return result.reasonCode;
 });
 await control('Actual 429 cooldown suppresses immediate second provider request',async()=>{
   let count=0;
   try{
    const fetchImpl=async()=>{count++;return new Response('',{status:429,headers:{'Retry-After':'90'}});};
    await assert.rejects(fundClient.fetchLatestNav(code,{now,fetchImpl}));
    await assert.rejects(fundClient.fetchLatestNav(code,{now,fetchImpl}));
    assert.equal(count,1);return {count};
   }finally{fundClient.clearCooldown();}
 });
}
const output={mode:'actual captured source data with explicit transport/identity injection',actualLatest:latest.size,matchingActualWindows:current.length,
 recoveryControls:results.filter(r=>r.name.includes('→')).length,
 passed:results.filter(r=>r.pass).length,failed:results.filter(r=>!r.pass).length,results};
console.log(JSON.stringify(output,null,2));if(output.failed)process.exitCode=1;
