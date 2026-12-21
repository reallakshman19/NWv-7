import {sealCanonicalSession,assertCanonicalShape,verifyCanonicalSession} from './eodIntegrity.js';
// Private local canonical session DB plus a derived, resumable hash-shard index.
// Schema upgrade creates empty stores only; originals never depend on indexing.
import {intakeDecision,receiptOf,collectIdentitySeries} from './eodSession.js';
import {BUCKETS,INDEX_STATE,bucketNumber,bucketPrefix,createHistoryIndex,hasHistoryIndex,indexMatches,putSessionIndex,qualifiedBucket} from './eodIndex.js';
const DB='nw-market-eod-sessions';
const range=prefix=>IDBKeyRange.bound(prefix,prefix+'\uffff');
const request=q=>new Promise((resolve,reject)=>{q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});
let migrationWarning='',maintenance=null,maintenanceError='';
function openVersion(version){
  return new Promise((resolve,reject)=>{
    const q=version?indexedDB.open(DB,version):indexedDB.open(DB);
    let abandoned=false;
    q.onupgradeneeded=()=>{
      const db=q.result;
      if(!db.objectStoreNames.contains('sessions'))db.createObjectStore('sessions',{keyPath:'id'});
      if(!db.objectStoreNames.contains('receipts'))db.createObjectStore('receipts',{keyPath:'id'});
      if(version===2&&!hasHistoryIndex(db))createHistoryIndex(db);
    };
    q.onblocked=()=>{abandoned=true;reject(Object.assign(new Error('Local database upgrade waiting for another Market tab. Close older tabs and retry; saved reports are unchanged.'),{blocked:true}));};
    q.onsuccess=()=>{const db=q.result;db.onversionchange=()=>db.close();if(abandoned){db.close();return;}resolve(db);};
    q.onerror=()=>reject(q.error);
  });
}
async function open(){
  if(migrationWarning)return openVersion();
  try{return await openVersion(2);}catch(error){
    if(error?.blocked)throw error;
    migrationWarning='Index schema unavailable: '+error.message+'; canonical scan remains available.';
    return openVersion();
  }
}
async function transaction(db,stores,mode,run){
  const tx=db.transaction(stores,mode),done=new Promise((resolve,reject)=>{
    tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error??new Error('Database transaction failed'));tx.onabort=()=>reject(tx.error??new Error('Database transaction aborted'));
  });
  done.catch(()=>{}); // a request may reject before the transaction aborts
  try{const result=await run(tx);await done;return result;}
  catch(error){try{tx.abort();}catch{/* already completed/aborted */}await done.catch(()=>{});throw error;}
}
async function withDb(run){const db=await open();try{return await run(db);}finally{db.close();}}
function removeBuckets(tx,id){
  return new Promise((resolve,reject)=>{
    const cursor=tx.objectStore(BUCKETS).index('session').openKeyCursor(IDBKeyRange.only(id));
    cursor.onsuccess=()=>{const c=cursor.result;if(!c){resolve();return;}tx.objectStore(BUCKETS).delete(c.primaryKey);c.continue();};
    cursor.onerror=()=>reject(cursor.error);
  });
}
async function commit(db,session,indexed){
  return transaction(db,indexed?['sessions','receipts',BUCKETS,INDEX_STATE]:['sessions','receipts'],'readwrite',async tx=>{
    const receipts=tx.objectStore('receipts'),prior=await request(receipts.get(session.id)),result=intakeDecision(prior,session);
    // Reimporting the exact decoded source can establish provenance on an older
    // receipt or repair canonical corruption. Never repair from unverified memory.
    if(result.state==='IDENTICAL'){
      const existing=await request(tx.objectStore('sessions').get(session.id));
      let repair=!prior.canonicalSha256;
      if(!repair)try{assertCanonicalShape(existing,prior);repair=prior.canonicalSha256!==session.canonicalSha256;}catch{repair=true;}
      if(repair){if(indexed)await removeBuckets(tx,session.id);tx.objectStore('sessions').put(session);receipts.put(receiptOf(session));if(indexed)putSessionIndex(tx,session);return {state:'REVERIFIED',receipt:receiptOf(session),indexState:indexed?'INDEXED':'SCAN_FALLBACK'};}
    }
    if(result.state==='SAVED'){
      tx.objectStore('sessions').put(session);receipts.put(receiptOf(session));
      if(indexed)putSessionIndex(tx,session);
    }
    return {...result,indexState:result.state==='SAVED'?(indexed?'INDEXED':'SCAN_FALLBACK'):'UNCHANGED'};
  });
}
export async function commitSession(session){
  session=await sealCanonicalSession(session);
  return withDb(async db=>{
    if(!hasHistoryIndex(db))return commit(db,session,false);
    try{return await commit(db,session,true);}catch(error){
      // Derived index/quota errors must not discard an otherwise valid report.
      // Only retry after the first transaction has fully aborted.
      maintenanceError='Index write failed; original report retained when canonical commit succeeds: '+error.message;
      return commit(db,session,false);
    }
  });
}
export async function listSessions(){
  return withDb(db=>transaction(db,['receipts'],'readonly',async tx=>(await request(tx.objectStore('receipts').getAll())).sort((a,b)=>b.date.localeCompare(a.date))));
}
async function scanInDb(db,key){
  const venue=key.split(':')[0];
  const [sessions,receipts]=await transaction(db,['sessions','receipts'],'readonly',tx=>Promise.all([
    request(tx.objectStore('sessions').getAll(range(venue+'|'))),request(tx.objectStore('receipts').getAll(range(venue+'|')))]));
  const byId=new Map(sessions.map(s=>[s.id,s]));
  if(sessions.length!==receipts.length)throw Object.assign(new Error('Canonical session and receipt counts disagree'),{canonicalIntegrity:true});
  const matched=[];
  for(const r of receipts){const session=byId.get(r.id);await verifyCanonicalSession(session,r);matched.push({...r,rows:session.rows.filter(row=>row.key===key)});}
  return collectIdentitySeries(matched,key);
}
// Same canonical scan as the v1 implementation; also a genuine fallback.
export async function querySeriesScan(key){return withDb(db=>scanInDb(db,key));}
async function indexedQuery(db,key){
  const venue=key.split(':')[0],n=bucketNumber(key);
  const query=await transaction(db,['sessions','receipts',BUCKETS,INDEX_STATE],'readonly',async tx=>{
    const [receipts,states,buckets]=await Promise.all([
      request(tx.objectStore('receipts').getAll(range(venue+'|'))),
      request(tx.objectStore(INDEX_STATE).getAll(range(venue+'|'))),
      request(tx.objectStore(BUCKETS).getAll(range(bucketPrefix(venue,n))))
    ]);
    const stateById=new Map(states.map(s=>[s.id,s])),bucketById=new Map(buckets.map(b=>[b.sessionId,b]));
    const dirty=[],audit=[];
    const matched=await Promise.all(receipts.map(async r=>{
      const bucket=bucketById.get(r.id),state=stateById.get(r.id);
      if(qualifiedBucket(r,state,bucket,n))return {...r,rows:(bucket?.rows??[]).filter(row=>row.key===key)};
      if(indexMatches(r,state))dirty.push({id:r.id,digest:r.digest});
      const original=await request(tx.objectStore('sessions').get(r.id));
      assertCanonicalShape(original,r);audit.push([original,r]);
      return {...r,rows:original.rows.filter(row=>row.key===key)};
    }));
    return {series:collectIdentitySeries(matched,key),dirty,audit};
  });
  for(const [original,r] of query.audit)await verifyCanonicalSession(original,r);
  return query;
}
export async function querySeries(key){
  return withDb(async db=>{
    if(!hasHistoryIndex(db))return scanInDb(db,key);
    try{
      const {series,dirty}=await indexedQuery(db,key);
      if(dirty.length){
        try{
          await transaction(db,[INDEX_STATE],'readwrite',async tx=>{
            const store=tx.objectStore(INDEX_STATE);
            for(const entry of dirty){const state=await request(store.get(entry.id));if(state?.digest===entry.digest)store.delete(entry.id);}
          });
          maintenanceError='Derived index inconsistency detected; original observations used and repair scheduled.';
          void maintainHistoryIndex();
        }catch(e){maintenanceError='Original observations used; index repair could not be scheduled: '+e.message;}
      }
      return series;
    }catch(error){
      if(error?.canonicalIntegrity)throw error;
      maintenanceError='History index read failed; scanning canonical reports: '+error.message;
      return scanInDb(db,key);
    }
  });
}
export async function deleteSession(id){
  return withDb(db=>{
    const indexed=hasHistoryIndex(db);
    return transaction(db,indexed?['sessions','receipts',BUCKETS,INDEX_STATE]:['sessions','receipts'],'readwrite',async tx=>{
      if(indexed){await removeBuckets(tx,id);tx.objectStore(INDEX_STATE).delete(id);}
      tx.objectStore('sessions').delete(id);tx.objectStore('receipts').delete(id);
    });
  });
}
export async function observedListings(venue){
  return withDb(async db=>{
    const result=await transaction(db,['sessions','receipts'],'readonly',async tx=>{
      const receipts=await request(tx.objectStore('receipts').getAll(range(venue+'|'))),latest=receipts.at(-1);
      if(!latest)throw new Error('No saved '+venue+' session');
      return {latest,session:await request(tx.objectStore('sessions').get(latest.id))};
    });
    await verifyCanonicalSession(result.session,result.latest);
    return {receipt:result.latest,rows:result.session.rows.map(({key,date,series,securityId,isin,ticker,name})=>({key,date,series,securityId,isin,ticker,name}))};
  });
}
async function indexPlan(){
  return withDb(db=>transaction(db,hasHistoryIndex(db)?['receipts',INDEX_STATE]:['receipts'],'readonly',async tx=>{
    const receipts=await request(tx.objectStore('receipts').getAll());
    if(!hasHistoryIndex(db))return {available:false,total:receipts.length,ready:0,pending:[]};
    const state=new Map((await request(tx.objectStore(INDEX_STATE).getAll())).map(s=>[s.id,s]));
    const pending=receipts.filter(r=>!indexMatches(r,state.get(r.id))).map(r=>r.id);
    return {available:true,total:receipts.length,ready:receipts.length-pending.length,pending};
  }));
}
export async function historyIndexStatus(){
  const {available,total,ready}=await indexPlan();
  return {available,total,ready,running:!!maintenance,warning:maintenanceError||migrationWarning};
}
async function indexOne(id){
  return withDb(async db=>{
    const originalPair=await transaction(db,['sessions','receipts',INDEX_STATE],'readonly',async tx=>{
      const r=await request(tx.objectStore('receipts').get(id));if(!r)return null;
      const state=await request(tx.objectStore(INDEX_STATE).get(id));if(indexMatches(r,state))return null;
      return {r,original:await request(tx.objectStore('sessions').get(id))};
    });
    if(!originalPair)return false;
    await verifyCanonicalSession(originalPair.original,originalPair.r);
    return transaction(db,['sessions','receipts',BUCKETS,INDEX_STATE],'readwrite',async tx=>{
      const r=await request(tx.objectStore('receipts').get(id));if(!r||r.digest!==originalPair.r.digest||r.canonicalSha256!==originalPair.r.canonicalSha256)return false;
      const state=await request(tx.objectStore(INDEX_STATE).get(id));if(indexMatches(r,state))return false;
      const original=await request(tx.objectStore('sessions').get(id));assertCanonicalShape(original,r);
      await removeBuckets(tx,id);putSessionIndex(tx,original);return true;
    });
  });
}
// One atomic session at a time: interrupted repair resumes from committed
// markers. Queries can interleave and scan only unmatched canonical sessions.
export function maintainHistoryIndex({retry=false}={}){
  if(maintenance)return maintenance;
  if(retry)migrationWarning='';
  maintenanceError='';
  const work=(async()=>{
    const plan=await indexPlan();
    let indexed=0;
    if(plan.available)for(const id of plan.pending){
      if(await indexOne(id))indexed++;
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    return indexed;
  })();
  maintenance=work.catch(e=>{maintenanceError='Index repair incomplete: '+e.message+'; unindexed reports use canonical scan.';return 0;}).finally(()=>{maintenance=null;});
  return maintenance;
}

// Portfolio marking always checks the canonical source, not the derived index.
// An older receipt without source/canonical seals cannot claim this provenance.
export async function lookupExactEodMark(key,date,listing){
  const venue=key.split(':')[0],id=venue+'|'+date;
  return withDb(async db=>{
    const [session,receipt]=await transaction(db,['sessions','receipts'],'readonly',tx=>Promise.all([
      request(tx.objectStore('sessions').get(id)),request(tx.objectStore('receipts').get(id))]));
    if(!session||!receipt)throw new Error('No local report for this venue and date');
    if(!receipt.canonicalSha256||!receipt.archiveDigest)throw new Error('Reimport the authorized original report to qualify this mark');
    await verifyCanonicalSession(session,receipt);
    const matches=session.rows.filter(r=>r.key===key&&r.series===listing.series&&r.securityId===listing.securityId&&r.isin===listing.isin);
    if(matches.length!==1)throw new Error('No unique exact listing observation in this dated report');
    return {row:matches[0],receipt};
  });
}
