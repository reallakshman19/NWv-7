import {newId} from './contracts.js';
import {retentionPrefixKey,validRetentionPrefix} from './retentionPrefix.js';
const DAY=86400000,AGE=90*DAY;
const SUMMARY='retired-session-summary';
export function sessionDay(id){const match=/^session-day-(\d+)-[A-Za-z0-9-]+$/.exec(id||'');return match?Number(match[1]):null;}
export function createJournalSession(clock=Date.now,idFactory=newId){
 let day=Math.floor(clock()/DAY),id=idFactory('session-day-'+day);
 return ()=>{const next=Math.floor(clock()/DAY);if(next>day){day=next;id=idFactory('session-day-'+day);}return id;};
}
export function expiredSession(id,now=Date.now()){
 const day=sessionDay(id);return day!==null&&Number.isSafeInteger(day)&&(day+1)*DAY+AGE<now;
}
export function mayRetireSession(head,prefix,now){
 return !!head&&expiredSession(head.sessionId,now)&&validRetentionPrefix(prefix,head)&&prefix.lastOrdinal===head.ordinal&&prefix.lastHash===head.hash&&Number.isFinite(prefix.lastPrunedAt)&&prefix.lastPrunedAt+AGE<now;
}
export function readRetiredSessions(db){
 return new Promise((resolve,reject)=>{const req=db.transaction('meta','readonly').objectStore('meta').get(SUMMARY);req.onsuccess=()=>resolve(req.result||{sessions:0,segments:0,lastRetiredAt:null});req.onerror=()=>reject(req.error);});
}
// Only daily-rollover sessions can expire safely. Pre-upgrade sessions retain
// their heads because an older open tab could still append to them.
export function compactExpiredSessions(db,now=Date.now(),limit=20){
 const tx=db.transaction(['heads','segments','meta'],'readwrite'),heads=tx.objectStore('heads'),meta=tx.objectStore('meta');
 return new Promise((resolve,reject)=>{
  let scanned=0,retired=0,segments=0;
  tx.oncomplete=()=>resolve({scanned,retired,segments});tx.onabort=()=>reject(tx.error||Error('SESSION_COMPACTION_ABORT'));tx.onerror=()=>reject(tx.error);
  const state=meta.get('session-compaction');state.onsuccess=()=>{
   let last=state.result?.cursor??null;
   const req=heads.openCursor(last?IDBKeyRange.lowerBound(last,true):undefined);
   req.onsuccess=()=>{
    const c=req.result;if(!c||scanned>=limit){
     meta.put({id:'session-compaction',cursor:c?last:null});
     if(retired){const get=meta.get(SUMMARY);get.onsuccess=()=>meta.put({id:SUMMARY,sessions:(get.result?.sessions||0)+retired,segments:(get.result?.segments||0)+segments,lastRetiredAt:now});}
     return;
    }
    scanned++;last=c.primaryKey;const head=c.value;
    if(!expiredSession(head.sessionId,now)){c.continue();return;}
    const prefix=meta.get(retentionPrefixKey(head.sessionId));
    prefix.onsuccess=()=>{
     if(!mayRetireSession(head,prefix.result,now)){c.continue();return;}
     const count=tx.objectStore('segments').index('session').count(IDBKeyRange.bound([head.sessionId,0],[head.sessionId,Number.MAX_SAFE_INTEGER]));
     count.onsuccess=()=>{if(count.result===0){meta.delete(retentionPrefixKey(head.sessionId));c.delete();retired++;segments+=head.ordinal;}c.continue();};
    };
   };
  };
 });
}
export function splitSessionRuns(events){
 const groups=[];for(const e of events){const last=groups.at(-1);if(last?.[0].sessionId===e.sessionId)last.push(e);else groups.push([e]);}return groups;
}
