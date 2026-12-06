import {verifySegment} from './journal.js';
import {readRetiredSessions} from './sessionRetention.js';
import {retentionPrefixKey,validRetentionPrefix} from './retentionPrefix.js';
// Portable JSONL pages. Export uses a fixed per-session high-water mark and
// reports missing segments; it never claims a live database snapshot.
const MAX_PAGE=12,MAX_HEADS=2000,MAX_LINE_BYTES=4*1024*1024;
const get=(db,store,key)=>new Promise((resolve,reject)=>{const req=db.transaction(store,'readonly').objectStore(store).get(key);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
export function readArchiveHeads(db){
 return new Promise((resolve,reject)=>{
  const req=db.transaction('heads','readonly').objectStore('heads').openCursor(),heads=[];
  req.onerror=()=>reject(req.error);req.onsuccess=()=>{const c=req.result;if(!c||heads.length>=MAX_HEADS){resolve({heads,truncated:!!c});return;}heads.push(c.value);c.continue();};
 });
}
export async function createArchiveManifest(db,now=Date.now()){
 const {heads,truncated}=await readArchiveHeads(db);
 const retired=await readRetiredSessions(db);
 return {type:'manifest',format:'newsweather-observability-jsonl',version:1,createdAt:now,heads,headsTruncated:truncated,retiredSessions:{sessions:retired.sessions,segments:retired.segments,lastRetiredAt:retired.lastRetiredAt},integrity:'local-hash-chain-not-authentication',scope:'persisted-journal-only'};
}
export function initialArchiveCursor(){return {headIndex:0,ordinal:1,previousHash:null,verified:0,pruned:0,missing:0,invalid:0,unanchored:0};}
export function checkArchiveCursor(manifest,cursor){
 if(!manifest||manifest.type!=='manifest'||manifest.format!=='newsweather-observability-jsonl'||manifest.version!==1||!Array.isArray(manifest.heads)||manifest.heads.length>MAX_HEADS)throw Error('INVALID_MANIFEST');
 if(!Number.isSafeInteger(cursor.headIndex)||cursor.headIndex<0||cursor.headIndex>manifest.heads.length||!Number.isSafeInteger(cursor.ordinal)||cursor.ordinal<1)throw Error('INVALID_CURSOR');
}
function validAnchor(row,sessionId,ordinal){return row?.sessionId===sessionId&&row?.ordinal===ordinal&&typeof row.hash==='string'&&/^[a-f0-9]{64}$/.test(row.hash);}
export async function archivePage(db,manifest,cursor=initialArchiveCursor(manifest),{limit=MAX_PAGE,yieldTask=async()=>{}}={}){
 checkArchiveCursor(manifest,cursor);
 const next={...cursor},records=[];
 const max=Math.max(1,Math.min(MAX_PAGE,Math.floor(Number(limit)||MAX_PAGE)));
 while(next.headIndex<manifest.heads.length&&records.length<max){
  const head=manifest.heads[next.headIndex];
  if(typeof head.sessionId!=='string'||!Number.isSafeInteger(head.ordinal)||head.ordinal<1)throw Error('INVALID_HEAD');
  if(next.ordinal>head.ordinal){
   const matches=next.previousHash===head.hash;
   records.push({type:'session-end',sessionId:head.sessionId,ordinal:head.ordinal,headMatches:matches});
   if(!matches)next.invalid++;
   next.headIndex++;next.ordinal=1;next.previousHash=null;continue;
  }
  if(next.ordinal===1){
   const prefix=await get(db,'meta',retentionPrefixKey(head.sessionId));
   if(validRetentionPrefix(prefix,head)){
    records.push({type:'retention-prefix',prefix});next.pruned+=prefix.prunedCount;next.previousHash=prefix.lastHash;next.ordinal=prefix.lastOrdinal+1;await yieldTask();continue;
   }
  }
  const id=head.sessionId+':'+next.ordinal;
  const segment=await get(db,'segments',id);
  if(segment){
   const linked=next.previousHash!==undefined;
   const bodyValid=await verifySegment(segment,segment.previousHash).catch(()=>false);
   const previousMatches=linked&&segment.previousHash===next.previousHash;
   const valid=bodyValid&&validAnchor(segment,head.sessionId,next.ordinal)&&segment.id===id&&previousMatches;
   if(!bodyValid||!validAnchor(segment,head.sessionId,next.ordinal)||linked&&!previousMatches)next.invalid++;
   else if(!linked)next.unanchored++;
   else next.verified++;
   records.push({type:'segment',segment,bodyValid,previousMatches,verified:valid});
   next.previousHash=bodyValid?segment.hash:undefined;
  }else{
   const anchor=await get(db,'retention',id);
   if(validAnchor(anchor,head.sessionId,next.ordinal)){
    const previousMatches=next.previousHash!==undefined&&anchor.previousHash===next.previousHash;
    if(!previousMatches&&next.previousHash!==undefined)next.invalid++;
    next.pruned++;
    records.push({type:'retention',anchor,previousMatches});
    next.previousHash=anchor.hash;
   }else{
    next.missing++;records.push({type:'missing',sessionId:head.sessionId,ordinal:next.ordinal});next.previousHash=undefined;
   }
  }
  next.ordinal++;await yieldTask();
 }
 const done=next.headIndex>=manifest.heads.length;
 return {records,next:done?null:next,summary:{verified:next.verified,pruned:next.pruned,missing:next.missing,invalid:next.invalid,unanchored:next.unanchored,retiredSessions:manifest.retiredSessions?.sessions||0,complete:done&&!manifest.headsTruncated&&!manifest.retiredSessions?.sessions&&!next.missing&&!next.invalid&&!next.unanchored&&!next.pruned},done};
}
export function encodeArchiveLines(records){return records.map(r=>JSON.stringify(r)).join('\n')+'\n';}
// Read-only archive review, not destructive restoration. The caller supplies
// chunks of complete lines. Verify segment bytes and links, never trust the
// exporter-supplied verification flags or execute content.
export function createArchiveVerifier({onSegment=null}={}){
 let manifest=null,headIndex=0,ordinal=1,previous=null,finished=false;
 const counts={verified:0,pruned:0,missing:0,invalid:0,unanchored:0};
 async function accept(record){
  if(finished)throw Error('ARCHIVE_FINISHED');
  if(!manifest){checkArchiveCursor(record,initialArchiveCursor(record));manifest=record;return;}
  const head=manifest.heads[headIndex];if(!head)throw Error('EXTRA_ARCHIVE_RECORD');
  if(record.type==='session-end'){
   if(record.sessionId!==head.sessionId||ordinal!==head.ordinal+1||previous!==head.hash)counts.invalid++;
   headIndex++;ordinal=1;previous=null;return;
  }
  if(ordinal>head.ordinal)throw Error('MISSING_SESSION_END');
  if(record.type==='retention-prefix'){
   const prefix=record.prefix;
   if(ordinal!==1||!validRetentionPrefix(prefix,head))throw Error('INVALID_RETENTION_PREFIX');
   counts.pruned+=prefix.prunedCount;previous=prefix.lastHash;ordinal=prefix.lastOrdinal+1;return;
  }
  if(record.type==='segment'){
   const s=record.segment;
   const valid=validAnchor(s,head.sessionId,ordinal)&&s.id===head.sessionId+':'+ordinal&&await verifySegment(s,s.previousHash).catch(()=>false);
   if(!valid||previous!==undefined&&s.previousHash!==previous)counts.invalid++;
   else if(previous===undefined)counts.unanchored++;else counts.verified++;
   if(valid&&onSegment&&Array.isArray(s.events)&&s.events.length>0&&s.events.length<=101&&Number.isFinite(s.createdAt)&&s.events.every(e=>e&&typeof e==='object'&&typeof e.eventId==='string'&&typeof e.moduleId==='string'&&(!e.reasonCodes||Array.isArray(e.reasonCodes))))await onSegment(s,previous===undefined?'unanchored':s.previousHash===previous?'linked':'broken-link');
   previous=valid?s.hash:undefined;
  }else if(record.type==='retention'){
   const a=record.anchor;
   if(!validAnchor(a,head.sessionId,ordinal)||previous!==undefined&&a.previousHash!==previous)counts.invalid++;
   counts.pruned++;previous=validAnchor(a,head.sessionId,ordinal)?a.hash:undefined;
  }else if(record.type==='missing'){
   if(record.sessionId!==head.sessionId||record.ordinal!==ordinal)counts.invalid++;
   counts.missing++;previous=undefined;
  }else throw Error('UNKNOWN_ARCHIVE_RECORD');
  ordinal++;
 }
 return {async push(lines){for(const line of lines){if(typeof line!=='string'||line.length>MAX_LINE_BYTES)throw Error('ARCHIVE_LINE_LIMIT');if(line.trim())await accept(JSON.parse(line));}},
  finish(){finished=true;const complete=!!manifest&&headIndex===manifest.heads.length&&!manifest.headsTruncated&&!manifest.retiredSessions?.sessions&&!counts.invalid&&!counts.missing&&!counts.unanchored&&!counts.pruned;return {...counts,complete,structurallyComplete:!!manifest&&headIndex===manifest.heads.length,headsTruncated:manifest?.headsTruncated??true,retiredSessions:manifest?.retiredSessions?.sessions||0};}};
}
