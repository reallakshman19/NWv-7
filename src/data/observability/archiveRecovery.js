// Isolated recovered history. No imported receipt can enter the live journal,
// incident checkpoint, aggregates or current health projection. One published
// archive plus one bounded staging slot; replacement is atomic at finish.
import {newId} from './contracts.js';
import {matchingEventIds,normalizeHistoryQuery} from './historyIndex.js';
const LIMIT=20*1024*1024,MAX_SEGMENTS=10000,LEASE=10*60000;
const ACTIVE='recovered-archive',STAGING='recovered-staging';
const done=tx=>new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error('RECOVERY_ABORT'));tx.onerror=()=>reject(tx.error||Error('RECOVERY_ERROR'));});
const read=(db,key)=>new Promise((resolve,reject)=>{const req=db.transaction('meta','readonly').objectStore('meta').get(key);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
const range=id=>IDBKeyRange.bound([id,0],[id,MAX_SEGMENTS]);
export async function startRecovery(db){
 const tx=db.transaction(['meta','recoveredSegments'],'readwrite'),complete=done(tx),meta=tx.objectStore('meta'),rows=tx.objectStore('recoveredSegments');
 const archiveId=newId('recovered'),now=Date.now();let refused=false;
 const req=meta.get(STAGING);req.onsuccess=()=>{
  const prior=req.result;
  if(prior&&now-prior.updatedAt<LEASE){refused=true;return;}
  if(prior)rows.delete(range(prior.archiveId));
  meta.put({id:STAGING,archiveId,updatedAt:now,bytes:0,count:0,omitted:0});
 };
 await complete;if(refused)throw Error('RECOVERY_BUSY');return archiveId;
}
export async function stageRecoveredSegment(db,archiveId,segment,integrity){
 const bytes=new TextEncoder().encode(JSON.stringify(segment)).length;
 const tx=db.transaction(['meta','recoveredSegments'],'readwrite'),complete=done(tx),meta=tx.objectStore('meta');
 let accepted=false,missing=false;const req=meta.get(STAGING);
 req.onsuccess=()=>{const s=req.result;if(s?.archiveId!==archiveId){missing=true;return;}
  if(s.bytes+bytes<=LIMIT&&s.count<MAX_SEGMENTS){
   s.count++;s.bytes+=bytes;
   tx.objectStore('recoveredSegments').add({archiveId,ordinal:s.count,segment,integrity});accepted=true;
  }else s.omitted++;
  s.updatedAt=Date.now();meta.put(s);
 };
 await complete;if(missing)throw Error('RECOVERY_EXPIRED');return accepted;
}
export async function finishRecovery(db,archiveId,report){
 const tx=db.transaction(['meta','recoveredSegments'],'readwrite'),complete=done(tx),meta=tx.objectStore('meta'),rows=tx.objectStore('recoveredSegments');
 let result=null;const req=meta.get(STAGING);req.onsuccess=()=>{
  const s=req.result;if(s?.archiveId!==archiveId)return;
  if(!s.count){meta.delete(STAGING);result={restored:0,omitted:s.omitted,report};return;}
  const old=meta.get(ACTIVE);old.onsuccess=()=>{
   if(old.result)rows.delete(range(old.result.archiveId));
   result={id:ACTIVE,archiveId,restored:s.count,omitted:s.omitted,bytes:s.bytes,restoredAt:Date.now(),report,historical:true};
   meta.put(result);meta.delete(STAGING);
  };
 };await complete;if(!result)throw Error('RECOVERY_EXPIRED');return result;
}
export async function cancelRecovery(db,archiveId){
 const tx=db.transaction(['meta','recoveredSegments'],'readwrite'),complete=done(tx),meta=tx.objectStore('meta');
 const req=meta.get(STAGING);req.onsuccess=()=>{if(req.result?.archiveId===archiveId){tx.objectStore('recoveredSegments').delete(range(archiveId));meta.delete(STAGING);}};await complete;
}
export async function recoveredHistory(db,raw={}){
 const archive=await read(db,ACTIVE);if(!archive)return {archive:null,rows:[],next:null};
 const q=normalizeHistoryQuery(raw),after=Number.isSafeInteger(raw.after)?Math.max(0,raw.after):0;
 if(after>=MAX_SEGMENTS)return {archive,rows:[],next:null};
 const tx=db.transaction('recoveredSegments','readonly'),store=tx.objectStore('recoveredSegments');
 return new Promise((resolve,reject)=>{
  const rows=[];let scanned=0,last=after;
  const req=store.openCursor(IDBKeyRange.bound([archive.archiveId,after],[archive.archiveId,MAX_SEGMENTS],true,false));
  req.onerror=()=>reject(req.error);req.onsuccess=()=>{const c=req.result;
   if(!c||rows.length>=q.limit||scanned>=100){resolve({archive,rows,next:c?last:null,scanLimited:!!c&&scanned>=100});return;}
   scanned++;const row=c.value;last=row.ordinal;
   const ids=matchingEventIds(row.segment,q);
   if(row.segment.createdAt>=q.from&&row.segment.createdAt<=q.to&&(!q.dimension||q.dimension!=='incident'&&ids?.length))rows.push({...row,matchingEventIds:ids});
   c.continue();
  };
 });
}
