import {expiredSession} from './sessionRetention.js';
import {checkpointRows} from './continuity.js';
import {makeHistoryIndex} from './historyIndex.js';
import {updateAggregates} from './historyAggregates.js';
import {foldRetentionPrefix,retentionPrefixKey} from './retentionPrefix.js';
// Worker-only persistent journal. Per-session sequence/hash chains avoid
// cross-tab contention; the manifest and segment are atomically committed.
const DB='NewsWeather_Observability',VERSION=3;
import {readRetention,retentionOptions} from './retentionPolicy.js';
const SEGMENT_LIMIT=101;
export function canonical(value) {
  if(value===null||typeof value!=='object')return JSON.stringify(value);
  if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
  return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
}
export async function digest(value, cryptoImpl=globalThis.crypto) {
  const bytes=new TextEncoder().encode(canonical(value));
  const hashed=await cryptoImpl.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hashed),x=>x.toString(16).padStart(2,'0')).join('');
}
const request = req => new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||new Error('IDB_REQUEST'));});
const completed = tx => new Promise((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error||new Error('IDB_TRANSACTION'));tx.onabort=()=>reject(tx.error||new Error('IDB_ABORT'));});
export function openJournal(idb=globalThis.indexedDB) {
  if(!idb)return Promise.reject(new Error('IDB_UNAVAILABLE'));
  return new Promise((resolve,reject)=>{
    const req=idb.open(DB,VERSION);
    req.onupgradeneeded=event=>{
      const db=req.result;
      if(event.oldVersion<1){
      const segments=db.createObjectStore('segments',{keyPath:'id'});
      segments.createIndex('createdAt','createdAt');
      segments.createIndex('session',['sessionId','ordinal'],{unique:true});
      db.createObjectStore('heads',{keyPath:'sessionId'});
      db.createObjectStore('retention',{keyPath:'id'}).createIndex('createdAt','createdAt');
      db.createObjectStore('meta',{keyPath:'id'});
      db.createObjectStore('incidents',{keyPath:'id'}).createIndex('updatedAt','updatedAt');
      }
      if(event.oldVersion<2){
        const index=db.createObjectStore('historyIndex',{keyPath:'id'});
        index.createIndex('keys','keys',{multiEntry:true});
        index.createIndex('createdAt','createdAt');
        const aggregates=db.createObjectStore('aggregates',{keyPath:'id'});
        aggregates.createIndex('bucketAt','bucketAt');
      }
      if(event.oldVersion<3){
        const restored=db.createObjectStore('recoveredSegments',{keyPath:['archiveId','ordinal']});
        restored.createIndex('archiveId','archiveId');
      }
    };
    req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>db.close();resolve(db);};
    req.onerror=()=>reject(req.error||new Error('IDB_OPEN'));
    req.onblocked=()=>reject(new Error('IDB_BLOCKED'));
  });
}
async function read(db,store,key){const tx=db.transaction(store,'readonly');return request(tx.objectStore(store).get(key));}
export async function makeSegment(events,head=null,now=Date.now()) {
  if(!events.length||events.length>SEGMENT_LIMIT)throw new Error('SEGMENT_SIZE');
  const sessionId=events[0].sessionId;
  if(events.some(e=>e.sessionId!==sessionId))throw new Error('MIXED_SESSIONS');
  const ordinal=(head?.ordinal||0)+1;
  // Sequence records submission order; a gap receipt may be created after
  // pending records. Preserve actual arrival order and report ranges explicitly.
  const seq=events.map(e=>e.sequence).filter(Number.isFinite);
  const body={schemaVersion:1,id:sessionId+':'+ordinal,sessionId,ordinal,
    previousHash:head?.hash||null,createdAt:now,firstSequence:Math.min(...seq),lastSequence:Math.max(...seq),events};
  const hash=await digest(body);
  return {...body,hash,bytes:new TextEncoder().encode(canonical({...body,hash})).length};
}
export async function verifySegment(segment, expectedPreviousHash) {
  const {hash,bytes:_bytes,...body}=segment;
  return body.previousHash===expectedPreviousHash&&await digest(body)===hash;
}
export async function appendSegment(db,events) {
  const head=await read(db,'heads',events[0].sessionId);
  // A suspended tab's expired backlog cannot recreate a retired chain.
  // Worker reports the unpersisted receipts as a gap; app remains available.
  if(!head&&expiredSession(events[0].sessionId))throw Error('SESSION_EXPIRED');
  const segment=await makeSegment(events,head);
  // No await of non-IDB work after opening write transaction.
  // Read current head within the transaction; abort rather than fork if a
  // concurrent writer somehow reused the same session identifier.
  const tx=db.transaction(['segments','heads','meta','historyIndex','aggregates'],'readwrite'),done=completed(tx);
  const heads=tx.objectStore('heads'),meta=tx.objectStore('meta');
  const existing=heads.get(segment.sessionId);
  existing.onsuccess=()=>{
    if((existing.result?.hash||null)!==segment.previousHash){tx.abort();return;}
    const size=meta.get('size');
    size.onsuccess=()=>{
      const total=(size.result?.bytes||0)+segment.bytes;
      const policy=meta.get('retention-policy');
      policy.onsuccess=()=>{
      if(total>retentionOptions(policy.result?.policy).hardBytes){tx.abort();return;}
      const checkpoint=meta.get('incident-checkpoint');
      checkpoint.onsuccess=()=>{
        try{
          const transitions=[];
          const rows=checkpointRows(checkpoint.result?.rows,events,segment.createdAt,row=>transitions.push(row));
          tx.objectStore('segments').add(segment);
          tx.objectStore('historyIndex').put({...makeHistoryIndex(segment,transitions.map(x=>x.incidentId)),transitions});
          updateAggregates(tx.objectStore('aggregates'),events);
          heads.put({sessionId:segment.sessionId,ordinal:segment.ordinal,hash:segment.hash,lastSequence:segment.lastSequence});
          meta.put({id:'size',bytes:total});
          meta.put({id:'incident-checkpoint',schemaVersion:1,updatedAt:segment.createdAt,rows});
        }catch{tx.abort();}
      };
      };
    };
  };
  await done;
  return segment;
}
// Delete only complete oldest segments. Retain their boundary hashes and
// explicitly report intended deletion. Limit each maintenance transaction.
export async function pruneJournal(db,now=Date.now(),options={}) {
  const policy=retentionOptions(await readRetention(db));
  const targetBytes=Math.min(policy.targetBytes,options.targetBytes??policy.targetBytes),retentionMs=policy.retentionMs,maxSegments=options.maxSegments??20;
  const tx=db.transaction(['segments','retention','meta','historyIndex'],'readwrite'),done=completed(tx);
  const meta=tx.objectStore('meta'),segments=tx.objectStore('segments'),log=tx.objectStore('retention');
  let count=0;
  const size=meta.get('size');
  size.onsuccess=()=>{
    let bytes=size.result?.bytes||0;
    const cursor=segments.index('createdAt').openCursor();
    cursor.onsuccess=()=>{
      const c=cursor.result;
      if(!c||count>=maxSegments){meta.put({id:'size',bytes});return;}
      const s=c.value;
      if(s.createdAt>=now-retentionMs&&bytes<=targetBytes){meta.put({id:'size',bytes});return;}
      const anchor={id:s.id,sessionId:s.sessionId,ordinal:s.ordinal,createdAt:now,originalCreatedAt:s.createdAt,
        hash:s.hash,previousHash:s.previousHash,firstSequence:s.firstSequence,lastSequence:s.lastSequence,
        reason:s.createdAt<now-retentionMs?'retention':'budget'};
      const prefix=meta.get(retentionPrefixKey(s.sessionId));
      prefix.onsuccess=()=>{
        const folded=foldRetentionPrefix(prefix.result,anchor);
        if(folded)meta.put(folded);else log.put(anchor);
        tx.objectStore('historyIndex').delete(s.id);
        c.delete();bytes=Math.max(0,bytes-s.bytes);count++;c.continue();
      };
    };
  };
  await done;return count;
}
export async function journalUsage(db){return (await read(db,'meta','size'))?.bytes||0;}

// Bounded segment pagination using a compound cursor (same-time segments are
// not skipped). History is intentionally separate from current-session health.
export async function readHistoryPage(db,before=null,limit=20){
  const max=Math.max(1,Math.min(50,Math.floor(Number(limit)||20)));
  const tx=db.transaction('segments','readonly'),index=tx.objectStore('segments').index('createdAt');
  const range=before&&Number.isFinite(before.createdAt)?IDBKeyRange.upperBound(before.createdAt):undefined;
  return new Promise((resolve,reject)=>{
    const rows=[];const req=index.openCursor(range,'prev');
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{
      const c=req.result;
      if(!c||rows.length>=max){
        const last=rows.at(-1);
        resolve({segments:rows,next:c&&last?{createdAt:last.createdAt,id:last.id}:null});return;
      }
      const s=c.value;
      if(before&&s.createdAt===before.createdAt&&String(s.id)>=String(before.id)){c.continue();return;}
      rows.push(s);c.continue();
    };
  });
}

export async function readIncidentCheckpointSnapshot(db){const value=await read(db,'meta','incident-checkpoint');return {updatedAt:value?.updatedAt??null,rows:value?.schemaVersion===1&&Array.isArray(value.rows)?checkpointRows(value.rows,[]):[]};}
export async function readIncidentCheckpoint(db){return (await readIncidentCheckpointSnapshot(db)).rows;}

// Legacy migration opens an existing database without upgrading or creating it.
// Aborting onupgradeneeded prevents even an empty new diagnostic database.
export function openLegacyJournal(idb=globalThis.indexedDB){
 if(!idb)return Promise.reject(Error('LEGACY_UNAVAILABLE'));
 return new Promise((resolve,reject)=>{
   const req=idb.open(DB);let absent=false;
   req.onupgradeneeded=()=>{absent=true;req.transaction.abort();};
   req.onerror=()=>reject(Error(absent?'LEGACY_NOT_FOUND':'LEGACY_UNAVAILABLE'));
   req.onblocked=()=>reject(Error('LEGACY_UNAVAILABLE'));
   req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>db.close();resolve(db);};
 });
}
