// Compact stable hash shards. Session receipts and originals remain authoritative.
// 128 shards avoid one IDB write per observation while bounding query reads.
export const SHARDS=128;
export const BUCKETS='historyBuckets', INDEX_STATE='historyIndexState';
export function bucketNumber(key){
  let h=2166136261;
  for(let i=0;i<key.length;i++)h=Math.imul(h^key.charCodeAt(i),16777619);
  return (h>>>0)%SHARDS;
}
// Non-cryptographic checksum for accidental derived payload damage. The
// original report SHA-256 remains distinct and authoritative.
export function payloadChecksum(rows){
  const text=JSON.stringify(rows);
  let h=2166136261;
  for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);
  return h>>>0;
}
export const bucketPrefix=(venue,bucket)=>venue+'|'+String(bucket).padStart(3,'0')+'|';
export function createHistoryIndex(db){
  const buckets=db.createObjectStore(BUCKETS,{keyPath:'id'});
  buckets.createIndex('session','sessionId',{unique:false});
  db.createObjectStore(INDEX_STATE,{keyPath:'id'});
}
export function hasHistoryIndex(db){return db.objectStoreNames.contains(BUCKETS)&&db.objectStoreNames.contains(INDEX_STATE);}
export function indexMatches(receipt,state){
  return !!state&&state.id===receipt.id&&state.digest===receipt.digest&&state.accepted===receipt.accepted&&
    Array.isArray(state.counts)&&state.counts.length===SHARDS&&state.counts.every(n=>Number.isSafeInteger(n)&&n>=0)&&state.counts.reduce((a,b)=>a+b,0)===receipt.accepted&&
    Array.isArray(state.checksums)&&state.checksums.length===SHARDS&&state.checksums.every(n=>Number.isInteger(n)&&n>=0&&n<=0xffffffff)&&
    (!receipt.canonicalSha256||(state.counts.every((v,i)=>v===receipt.canonicalBucketCounts?.[i])&&state.checksums.every((v,i)=>v===receipt.canonicalBucketChecksums?.[i])));
}
export function buildSessionIndex(session){
  if(!Array.isArray(session.rows)||session.rows.length!==session.accepted||session.id!==session.venue+'|'+session.date)throw new Error('Original session/row count mismatch');
  const groups=new Map(),counts=Array(SHARDS).fill(0);
  for(const row of session.rows){
    if(!row.key?.startsWith(session.venue+':')||row.date!==session.date)throw new Error('Original session identity/date mismatch');
    const n=bucketNumber(row.key);
    if(!groups.has(n))groups.set(n,[]);
    groups.get(n).push(row);counts[n]++;
  }
  const checksums=Array(SHARDS).fill(0);
  for(const [n,rows] of groups)checksums[n]=payloadChecksum(rows);
  return {state:{id:session.id,digest:session.digest,accepted:session.accepted,counts,checksums},
    buckets:[...groups].map(([n,rows])=>({id:bucketPrefix(session.venue,n)+session.date,sessionId:session.id,digest:session.digest,rows}))};
}
export function putSessionIndex(tx,session){
  const {state,buckets}=buildSessionIndex(session);
  for(const b of buckets)tx.objectStore(BUCKETS).put(b);
  tx.objectStore(INDEX_STATE).put(state);
}
// Check the requested shard against the committed per-session count. Missing
// or incomplete derived records fall back to originals, not empty history.
export function qualifiedBucket(receipt,state,bucket,n){
  if(!indexMatches(receipt,state))return false;
  if(state.counts[n]===0)return !bucket;
  return !!bucket&&bucket.id===bucketPrefix(receipt.venue,n)+receipt.date&&bucket.sessionId===receipt.id&&bucket.digest===receipt.digest&&
    Array.isArray(bucket.rows)&&bucket.rows.length===state.counts[n]&&bucket.rows.every(r=>r.date===receipt.date&&r.key?.startsWith(receipt.venue+':')&&bucketNumber(r.key)===n)&&
    payloadChecksum(bucket.rows)===state.checksums[n];
}
