import {sealCanonicalSession,assertCanonicalShape,verifyCanonicalSession} from './eodIntegrity.js';
// Private local canonical session DB plus a derived, resumable hash-shard index.
// Schema upgrade creates empty stores only; originals never depend on indexing.
import {FINAL_CASH_PROFILE,intakeDecision,receiptOf,collectIdentitySeries} from './eodSession.js';
import {BUCKETS,INDEX_STATE,bucketNumber,bucketPrefix,createHistoryIndex,hasHistoryIndex,indexMatches,putSessionIndex,qualifiedBucket} from './eodIndex.js';
import {EOD_DB,scopedDatabase} from '../../contracts/marketWorkspaceState.js';
import {validDay} from '../history/historyQuality.js';
const REVISIONS='sessionRevisions';
const REVISION_CONTENT='sessionRevisionRows';
const BACKUP_STORES=['sessions','receipts',REVISIONS,REVISION_CONTENT];
const range=prefix=>IDBKeyRange.bound(prefix,prefix+'\uffff');
const request=q=>new Promise((resolve,reject)=>{q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});
let migrationWarning='',maintenance=null,maintenanceError='',generation=null;
export function setEodGeneration(value){generation=value??null;}
function openVersion(version,scope=generation){
  return new Promise((resolve,reject)=>{
    const name=scopedDatabase(EOD_DB,scope);
    const q=version?indexedDB.open(name,version):indexedDB.open(name);
    let abandoned=false;
    q.onupgradeneeded=()=>{
      if(abandoned){q.transaction.abort();return;}
      const db=q.result;
      if(!db.objectStoreNames.contains('sessions'))db.createObjectStore('sessions',{keyPath:'id'});
      if(!db.objectStoreNames.contains('receipts'))db.createObjectStore('receipts',{keyPath:'id'});
      if(version===3){
        if(!hasHistoryIndex(db))createHistoryIndex(db);
        if(!db.objectStoreNames.contains(REVISIONS)) db.createObjectStore(REVISIONS,{keyPath:'id'}).createIndex('session','sessionId');
        if(!db.objectStoreNames.contains(REVISION_CONTENT)) db.createObjectStore(REVISION_CONTENT,{keyPath:'id'});
      }
    };
    q.onblocked=()=>{abandoned=true;reject(Object.assign(new Error('Local database upgrade waiting for another Market tab. Close older tabs and retry; saved reports are unchanged.'),{blocked:true}));};
    q.onsuccess=()=>{const db=q.result;db.onversionchange=()=>db.close();if(abandoned){db.close();return;}resolve(db);};
    q.onerror=()=>reject(q.error);
  });
}
async function open(){
  if(migrationWarning)return openVersion();
  try{return await openVersion(3);}catch(error){
    if(error?.blocked)throw error;
    migrationWarning='Local revision or index schema unavailable: '+error.message+'; saved history remains readable.';
    return openVersion();
  }
}
async function transaction(db,stores,mode,run,options){
  const tx=db.transaction(stores,mode,options),done=new Promise((resolve,reject)=>{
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
  const stores=['sessions','receipts',REVISIONS,REVISION_CONTENT];
  if(indexed)stores.push(BUCKETS,INDEX_STATE);
  return transaction(db,stores,'readwrite',async tx=>{
    const receipts=tx.objectStore('receipts'),prior=await request(receipts.get(session.id)),result=intakeDecision(prior,session);
    // Repair or qualify an older receipt only from the same original bytes.
    if(result.state==='IDENTICAL'){
      const existing=await request(tx.objectStore('sessions').get(session.id));
      let repair=!prior.canonicalSha256||prior.profile!==FINAL_CASH_PROFILE||prior.backupOnly;
      if(!repair)try{assertCanonicalShape(existing,prior);repair=prior.canonicalSha256!==session.canonicalSha256;}catch{repair=true;}
      if(repair){
        const receipt={...receiptOf(session),revisionPending:prior.revisionPending,revisionDecision:prior.revisionDecision};
        if(indexed)await removeBuckets(tx,session.id);
        tx.objectStore('sessions').put(session);receipts.put(receipt);
        if(indexed)putSessionIndex(tx,session);
        return {state:'REVERIFIED',receipt,indexState:indexed?'INDEXED':'SCAN_FALLBACK'};
      }
    }
    if(result.state==='SAVED'){
      tx.objectStore('sessions').put(session);receipts.put(receiptOf(session));
      if(indexed)putSessionIndex(tx,session);
    }
    if(['CONFLICT','REPACKAGED'].includes(result.state)){
      const id=session.id+'|'+session.archiveDigest,revisions=tx.objectStore(REVISIONS);
      const previous=await request(revisions.get(id));
      if(previous){
        if(previous.receipt.backupOnly&&previous.state!=='REPACKAGED'&&previous.receipt.canonicalSha256===session.canonicalSha256&&previous.receipt.digest===session.digest){
          revisions.put({...previous,receipt:receiptOf(session)});
          tx.objectStore(REVISION_CONTENT).put({id,session});
          return {state:'REVERIFIED',receipt:prior,incoming:receiptOf(session),indexState:'UNCHANGED'};
        }
        return {state:'IDENTICAL',receipt:prior,incoming:previous.receipt,indexState:'UNCHANGED'};
      }
      const pending=result.state==='CONFLICT';
      revisions.add({id,sessionId:session.id,state:pending?'PENDING':'REPACKAGED',receipt:result.incoming});
      if(pending){
        tx.objectStore(REVISION_CONTENT).add({id,session});
        receipts.put({...prior,revisionPending:true});
      }
    }
    return {...result,indexState:result.state==='SAVED'?(indexed?'INDEXED':'SCAN_FALLBACK'):'UNCHANGED'};
  });
}
export async function commitSession(session){
  session=await sealCanonicalSession(session);
  return withDb(async db=>{
    if(!db.objectStoreNames.contains(REVISIONS))throw new Error('Local revision storage unavailable. Reopen Market before importing reports.');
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
  return withDb(db=>{
    const haveRevisions=db.objectStoreNames.contains(REVISIONS);
    return transaction(db,haveRevisions?['receipts',REVISIONS]:['receipts'],'readonly',async tx=>{
      const [receipts,revisions]=await Promise.all([request(tx.objectStore('receipts').getAll()),
        haveRevisions?request(tx.objectStore(REVISIONS).getAll()):[]]);
      const bySession=new Map();
      for(const {id,sessionId,state,receipt} of revisions){
        const entries=bySession.get(sessionId)??[];
        entries.push({id,state,receipt});bySession.set(sessionId,entries);
      }
      return receipts.sort((a,b)=>b.date.localeCompare(a.date)).map(r=>({...r,revisions:bySession.get(r.id)??[]}));
    });
  });
}
export async function resolveSessionRevision({id,choice,expected,pending,reference}){
  const authority=typeof reference==='string'?reference.trim():'';
  if(!authority||authority.length>1000||!Array.isArray(pending)||!pending.length)throw new Error('Select the reviewed report and enter its source correction or confirmation reference');
  return withDb(async db=>{
    const core=['sessions','receipts',REVISIONS,REVISION_CONTENT];
    const readChoice=async tx=>{
      const revisions=tx.objectStore(REVISIONS).index('session');
      const [prior,items]=await Promise.all([request(tx.objectStore('receipts').get(id)),request(revisions.getAll(id))]);
      const unreviewed=items.filter(r=>r.state==='PENDING');
      if(!prior?.revisionPending||(prior.archiveDigest??null)!==expected||
          JSON.stringify(unreviewed.map(r=>r.id).sort())!==JSON.stringify([...pending].sort()))throw new Error('Report revisions changed. Reload receipts and review again.');
      const selected=choice==='active'?{receipt:prior}:unreviewed.find(r=>r.id===choice);
      if(selected?.receipt.profile!==FINAL_CASH_PROFILE)throw new Error('Choose an eligible final version of this report');
      const session=choice==='active'?await request(tx.objectStore('sessions').get(id)):
        (await request(tx.objectStore(REVISION_CONTENT).get(choice)))?.session;
      return {prior,unreviewed,selected,session};
    };
    const observed=await transaction(db,core,'readonly',readChoice);
    await verifyCanonicalSession(observed.session,observed.selected.receipt);
    const indexed=hasHistoryIndex(db);
    return transaction(db,indexed?[...core,BUCKETS,INDEX_STATE]:core,'readwrite',async tx=>{
      const {prior,unreviewed,selected,session}=await readChoice(tx);
      assertCanonicalShape(session,observed.selected.receipt);
      const revisions=tx.objectStore(REVISIONS),content=tx.objectStore(REVISION_CONTENT);
      if(choice!=='active'){
        const superseded=await request(tx.objectStore('sessions').get(id));
        assertCanonicalShape(superseded,prior);
        const previousId=id+'|'+(prior.archiveDigest??'legacy-'+prior.digest);
        revisions.put({id:previousId,sessionId:id,state:'SUPERSEDED',receipt:prior});
        content.put({id:previousId,session:superseded});
        tx.objectStore('sessions').put(session);
        if(indexed){await removeBuckets(tx,id);putSessionIndex(tx,session);}
      }
      for(const r of unreviewed){
        if(r.id===choice){revisions.delete(r.id);content.delete(r.id);}
        else revisions.put({...r,state:'REVIEWED'});
      }
      const receipt={...selected.receipt,revisionPending:false,
        revisionDecision:{reference:authority,recordedAt:new Date().toISOString(),previousArchiveDigest:prior.archiveDigest??null}};
      tx.objectStore('receipts').put(receipt);
      return receipt;
    });
  });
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
export async function querySeries(key,{requireIndex=false}={}){
  return withDb(async db=>{
    if(!hasHistoryIndex(db)){
      if(requireIndex)throw new Error('History index unavailable');
      return scanInDb(db,key);
    }
    try{
      const {series,dirty,audit}=await indexedQuery(db,key);
      if(requireIndex&&audit.length)throw new Error('History query required canonical fallback');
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
      if(requireIndex||error?.canonicalIntegrity)throw error;
      maintenanceError='History index read failed; scanning canonical reports: '+error.message;
      return scanInDb(db,key);
    }
  });
}
export async function deleteSession(id){
  return withDb(db=>{
    const indexed=hasHistoryIndex(db),versioned=db.objectStoreNames.contains(REVISIONS),stores=['sessions','receipts'];
    if(indexed)stores.push(BUCKETS,INDEX_STATE);
    if(versioned)stores.push(REVISIONS,REVISION_CONTENT);
    return transaction(db,stores,'readwrite',async tx=>{
      if(versioned){
        const revisions=tx.objectStore(REVISIONS),content=tx.objectStore(REVISION_CONTENT);
        for(const key of await request(revisions.index('session').getAllKeys(id))){revisions.delete(key);content.delete(key);}
      }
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
      if(latest.revisionPending||latest.backupOnly||latest.profile!==FINAL_CASH_PROFILE)throw new Error('Resolve the latest report revision or reimport its eligible final original first');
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
    if(receipt.revisionPending)throw new Error('Report revisions conflict for this date. Review the retained versions before using an exact mark.');
    if(receipt.backupOnly||receipt.profile!==FINAL_CASH_PROFILE||!receipt.canonicalSha256||!receipt.archiveDigest)throw new Error('Reimport the authorized final original report to qualify this mark');
    await verifyCanonicalSession(session,receipt);
    const matches=session.rows.filter(r=>r.key===key&&r.series===listing.series&&r.securityId===listing.securityId&&r.isin===listing.isin);
    if(matches.length!==1)throw new Error('No unique exact listing observation in this dated report');
    return {row:matches[0],receipt};
  });
}

export async function snapshotEodArchive(){
  return withDb(db=>transaction(db,BACKUP_STORES.filter(name=>db.objectStoreNames.contains(name)),'readonly',async tx=>{
    const values=await Promise.all(BACKUP_STORES.map(name=>db.objectStoreNames.contains(name)?request(tx.objectStore(name).getAll()):[]));
    return Object.fromEntries(BACKUP_STORES.map((name,index)=>[name,values[index]]));
  }));
}

function eodBackupIndex(section,name){
  const rows=section?.[name];
  if(!Array.isArray(rows)||rows.some(row=>!row||typeof row.id!=='string'))throw new Error('Invalid exchange backup '+name);
  const map=new Map(rows.map(row=>[row.id,row]));
  if(map.size!==rows.length)throw new Error('Repeated exchange backup '+name+' ID');
  return map;
}

export async function verifyEodArchive(section,today){
  const [sessions,receipts,revisions,content]=BACKUP_STORES.map(name=>eodBackupIndex(section,name));
  if(sessions.size!==receipts.size)throw new Error('Exchange backup session and receipt counts differ');
  for(const r of receipts.values()){
    if(!['NSE','BSE'].includes(r.venue)||!validDay(r.date)||r.date>today||r.id!==r.venue+'|'+r.date)throw new Error('Invalid exchange backup receipt date or venue');
    await verifyCanonicalSession(sessions.get(r.id),r);
  }
  const conflicted=new Set();
  for(const revision of revisions.values()){
    const {id,sessionId,state,receipt}=revision;
    if(!receipts.has(sessionId)||receipt?.id!==sessionId||!['PENDING','REPACKAGED','REVIEWED','SUPERSEDED'].includes(state)||
      id!==sessionId+'|'+(receipt.archiveDigest??'legacy-'+receipt.digest))throw new Error('Unmatched exchange backup revision');
    if(state==='PENDING')conflicted.add(sessionId);
    if(state!=='REPACKAGED')await verifyCanonicalSession(content.get(id)?.session,receipt);
    else if(content.has(id))throw new Error('Unexpected rows for an alternate report package');
  }
  for(const id of content.keys())if(!revisions.has(id))throw new Error('Unmatched exchange backup revision content');
  for(const r of receipts.values())if(!!r.revisionPending!==conflicted.has(r.id))throw new Error('Exchange backup conflict status disagrees with its retained versions');
}

export async function stageEodArchive(section,today,scope){
  if(scope===null)throw new Error('Exchange restore requires an isolated workspace generation');
  await verifyEodArchive(section,today);
  const db=await openVersion(3,scope);
  try{
    await transaction(db,BACKUP_STORES,'readwrite',tx=>{
      for(const name of BACKUP_STORES)for(const row of section[name]){
        const restored=name==='receipts'?{...row,backupOnly:true}:name===REVISIONS?{...row,receipt:{...row.receipt,backupOnly:true}}:row;
        tx.objectStore(name).add(restored);
      }
    },{durability:'strict'});
  }finally{db.close();}
}
