// Derived lookup records, independent from hashed segment bytes. One bounded
// row per segment, compound multi-entry keys preserve time and tie-break order.
const INDEX_VERSION=2;
const DIMENSIONS=new Set(['module','provider','trace','run','session','operation','condition','incident','scope']);
const ID=/^[A-Za-z0-9_.:|-]{1,192}$/;
const valid=v=>typeof v==='string'&&ID.test(v);
export function makeHistoryIndex(segment,incidentIds=[]){
 const pairs=new Set();
 const add=(d,v)=>{if(valid(v))pairs.add(d+'\0'+v);};
 add('session',segment.sessionId);
 for(const e of segment.events||[]){
  add('module',e.moduleId);add('provider',e.providerId);add('trace',e.traceId);add('run',e.runId);add('operation',e.operation);if(valid(e.moduleId)&&valid(e.scopeId))add('scope',e.moduleId+'|'+e.scopeId);
  for(const reason of e.reasonCodes||[])add('condition',reason);
 }
 for(const id of incidentIds)add('incident',id);
 return {id:segment.id,createdAt:segment.createdAt,indexVersion:INDEX_VERSION,keys:[...pairs].map(pair=>{const [d,v]=pair.split('\0');return [d,v,segment.createdAt,segment.id];})};
}
export function normalizeHistoryQuery(raw={}){
 const dimension=DIMENSIONS.has(raw.dimension)?raw.dimension:null;
 const value=dimension&&valid(raw.value)?raw.value:null;
 if(raw.dimension&&(!dimension||!value))throw Error('INVALID_HISTORY_FILTER');
 const from=Number.isFinite(raw.from)?Math.max(0,raw.from):0;
 const to=Number.isFinite(raw.to)?Math.max(from,raw.to):Date.now();
 return {dimension,value,from,to,limit:Math.max(1,Math.min(20,Math.floor(Number(raw.limit)||10))),
  before:raw.before&&Number.isFinite(raw.before.createdAt)&&valid(raw.before.id)?{createdAt:raw.before.createdAt,id:raw.before.id}:null};
}
export function eventMatches(e,q){
 if(e.observedAt<q.from||e.observedAt>q.to)return false;
 switch(q.dimension){
 case 'module':return e.moduleId===q.value;
 case 'scope':return e.moduleId+'|'+e.scopeId===q.value;
 case 'provider':return e.providerId===q.value;
 case 'trace':return e.traceId===q.value;
 case 'run':return e.runId===q.value;
 case 'session':return e.sessionId===q.value;
 case 'operation':return e.operation===q.value;
 case 'condition':return e.reasonCodes?.includes(q.value);
 default:return true;
 }
}
// Search time is segment commit time, not event observation time. Return full
// matching segments for forensic context, with matching event IDs separately.
export function matchingEventIds(segment,q){
 if(q.dimension==='incident')return null;
 return (segment.events||[]).filter(e=>eventMatches(e,{...q,from:0,to:Number.MAX_SAFE_INTEGER})).map(e=>e.eventId);
}
export async function searchJournal(db,raw={},signal){
 signal?.throwIfAborted();
 const q=normalizeHistoryQuery(raw);
 const tx=db.transaction(['segments','historyIndex','meta'],'readonly'),segments=tx.objectStore('segments'),lookup=tx.objectStore('historyIndex');
 const source=q.dimension?lookup.index('keys'):lookup.index('createdAt');
 const upper=Math.min(q.to,q.before?.createdAt??q.to);
 if(upper<q.from)return {rows:[],next:null,indexComplete:false,timeBasis:'segment-commit'};
 const range=q.dimension?IDBKeyRange.bound([q.dimension,q.value,q.from,''],[q.dimension,q.value,upper,q.before&&upper===q.before.createdAt?q.before.id:'\uffff'],false,!!q.before&&upper===q.before.createdAt):IDBKeyRange.bound(q.from,upper);
 return new Promise((resolve,reject)=>{
  const rows=[];let complete=false;
  const abort=()=>{try{tx.abort();}catch{/* completed */}reject(Error('HISTORY_CANCELLED'));};
  const cleanup=()=>signal?.removeEventListener('abort',abort);
  signal?.addEventListener('abort',abort,{once:true});tx.oncomplete=cleanup;
  const meta=tx.objectStore('meta').get('history-index');
  meta.onsuccess=()=>{complete=meta.result?.complete===true&&meta.result?.version===INDEX_VERSION;};
  tx.onabort=()=>{cleanup();reject(tx.error||Error('HISTORY_QUERY_ABORT'));};
  tx.onerror=()=>{cleanup();reject(tx.error||Error('HISTORY_QUERY_ERROR'));};
  const req=source.openCursor(range,'prev');
  req.onsuccess=()=>{
   const c=req.result;
   if(!c||rows.length>=q.limit){const last=rows.at(-1)?.segment;cleanup();resolve({rows,next:c&&last?{createdAt:last.createdAt,id:last.id}:null,indexComplete:complete,filter:q.dimension,timeBasis:'segment-commit',incidentIndexCoverage:q.dimension==='incident'?'post-upgrade-only':null});return;}
   const row=c.value;
   if(!q.dimension&&q.before&&row.createdAt===q.before.createdAt&&row.id>=q.before.id){c.continue();return;}
   const get=segments.get(row.id);get.onsuccess=()=>{if(get.result)rows.push({segment:get.result,matchingEventIds:q.dimension==='incident'?(row.transitions||[]).filter(x=>x.incidentId===q.value).map(x=>x.eventId):matchingEventIds(get.result,q),incidentTransitions:q.dimension==='incident'?(row.transitions||[]).filter(x=>x.incidentId===q.value):[]});c.continue();};
  };
 });
}
// Backfill legacy segments in primary-key order. New writes are indexed
// atomically; persisted cursor avoids rescanning on reload. No eager migration.
export async function backfillHistoryIndex(db,max=20){
 const tx=db.transaction(['segments','historyIndex','meta'],'readwrite'),meta=tx.objectStore('meta'),index=tx.objectStore('historyIndex');
 return new Promise((resolve,reject)=>{
  let count=0,done=false;
  tx.oncomplete=()=>resolve({count,complete:done});tx.onabort=()=>reject(tx.error||Error('INDEX_ABORT'));tx.onerror=()=>reject(tx.error||Error('INDEX_ERROR'));
  const state=meta.get('history-index');state.onsuccess=()=>{
   const previous=state.result?.version===INDEX_VERSION?state.result:null;
   if(previous?.complete){done=true;return;}
   const range=previous?.cursor?IDBKeyRange.lowerBound(previous.cursor,true):undefined;
   const req=tx.objectStore('segments').openCursor(range);
   let last=previous?.cursor??null;
   req.onsuccess=()=>{
    const c=req.result;
    if(!c||count>=max){done=!c;meta.put({id:'history-index',version:INDEX_VERSION,cursor:last,complete:done});return;}
    const segment=c.value,existing=index.get(segment.id);
    existing.onsuccess=()=>{
      const old=existing.result;
      if(old?.indexVersion!==INDEX_VERSION){
       const incidents=(old?.keys||[]).filter(k=>k[0]==='incident').map(k=>k[1]);
       index.put({...makeHistoryIndex(segment,incidents),...(old?.transitions?{transitions:old.transitions}:{})});
      }
      last=c.primaryKey;count++;c.continue();
    };
   };
  };
 });
}
