// Compact only contiguous pruned prefixes with matching hash links. A
// prefix is a local retention declaration, NOT verification of deleted bytes.
const hash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
export const retentionPrefixKey=sessionId=>'retention-prefix:'+sessionId;
export function foldRetentionPrefix(prefix,anchor){
 if(!anchor||!hash(anchor.hash)||!Number.isSafeInteger(anchor.ordinal)||anchor.ordinal<1)return null;
 if(prefix){
  if(prefix.sessionId!==anchor.sessionId||prefix.lastOrdinal+1!==anchor.ordinal||prefix.lastHash!==anchor.previousHash)return null;
 }else if(anchor.ordinal!==1||anchor.previousHash!==null)return null;
 return {id:retentionPrefixKey(anchor.sessionId),schemaVersion:1,sessionId:anchor.sessionId,firstOrdinal:1,lastOrdinal:anchor.ordinal,
  lastHash:anchor.hash,prunedCount:anchor.ordinal,firstSequence:prefix?.firstSequence??anchor.firstSequence,
  lastSequence:anchor.lastSequence,firstPrunedAt:prefix?.firstPrunedAt??anchor.createdAt,lastPrunedAt:anchor.createdAt,
  reasons:{retention:(prefix?.reasons?.retention||0)+(anchor.reason==='retention'?1:0),budget:(prefix?.reasons?.budget||0)+(anchor.reason==='budget'?1:0)}};
}
export function validRetentionPrefix(prefix,head){
 return prefix?.schemaVersion===1&&prefix.sessionId===head.sessionId&&prefix.firstOrdinal===1&&Number.isSafeInteger(prefix.lastOrdinal)&&prefix.lastOrdinal>=1&&prefix.lastOrdinal<=head.ordinal&&prefix.prunedCount===prefix.lastOrdinal&&hash(prefix.lastHash);
}
// Each maintenance pass visits a bounded set of old individual anchors.
// Cursor wraps only after reaching the end, so noncontiguous anchors do
// not starve later sessions. Deletion and prefix update are atomic.
export function compactRetentionAnchors(db,max=30){
 const tx=db.transaction(['retention','meta'],'readwrite'),meta=tx.objectStore('meta'),retention=tx.objectStore('retention');
 return new Promise((resolve,reject)=>{
  let scanned=0,folded=0;
  tx.oncomplete=()=>resolve({scanned,folded});tx.onabort=()=>reject(tx.error||Error('RETENTION_COMPACTION_ABORT'));tx.onerror=()=>reject(tx.error);
  const state=meta.get('retention-compaction');
  state.onsuccess=()=>{
   let last=state.result?.cursor??null;
   const req=retention.openCursor(last?IDBKeyRange.lowerBound(last,true):undefined);
   req.onsuccess=()=>{
    const c=req.result;
    if(!c||scanned>=max){meta.put({id:'retention-compaction',cursor:c?last:null});return;}
    scanned++;last=c.primaryKey;const anchor=c.value;
    const get=meta.get(retentionPrefixKey(anchor.sessionId));
    get.onsuccess=()=>{const next=foldRetentionPrefix(get.result,anchor);if(next){meta.put(next);c.delete();folded++;}c.continue();};
   };
  };
 });
}
