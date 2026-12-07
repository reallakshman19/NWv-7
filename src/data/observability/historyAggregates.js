// Incremental counters are derived from *committed* receipts only. They count
// observations, not distinct incidents or real-world coverage. Legacy segments
// are deliberately not backfilled into aggregates (avoid double accounting).
const HOUR=3600000,DAY=24*HOUR;
export function aggregateDelta(events){
 const rows=new Map();
 for(const e of events){
  if(!Number.isFinite(e.observedAt)||e.outcome==='started'||e.operation==='audit-detail')continue;
  for(const [period,width] of [['hour',HOUR],['day',DAY]]){
   const bucketAt=Math.floor(e.observedAt/width)*width,id=period+':'+bucketAt+':'+e.moduleId;
   const row=rows.get(id)||{id,period,bucketAt,moduleId:e.moduleId,count:0,failed:0,partial:0,unknown:0,success:0,empty:0,skipped:0,dropped:0,durationMs:0,timed:0};
   row.count++;if(['failed','partial','unknown','success','empty','skipped'].includes(e.outcome))row[e.outcome]++;
   row.dropped+=Number(e.metrics?.droppedCount)||0;
   if(Number.isFinite(e.durationMs)&&e.durationMs>0){row.durationMs+=e.durationMs;row.timed++;}
   rows.set(id,row);
  }
 }
 return [...rows.values()];
}
export function updateAggregates(store,events){
 for(const delta of aggregateDelta(events)){
  const req=store.get(delta.id);
  req.onsuccess=()=>{const next={...delta};for(const key of ['count','failed','partial','unknown','success','empty','skipped','dropped','durationMs','timed'])next[key]+=(req.result?.[key]||0);store.put(next);};
 }
}
export function readAggregates(db,{from=Date.now()-7*DAY,to=Date.now(),period='day',moduleId=null,limit=250}={},signal){
 signal?.throwIfAborted();
 const tx=db.transaction('aggregates','readonly'),idx=tx.objectStore('aggregates').index('bucketAt'),max=Math.max(1,Math.min(500,Math.floor(Number(limit)||250)));
 return new Promise((resolve,reject)=>{
  const rows=[];let scanned=0;
  const abort=()=>{try{tx.abort();}catch{/* completed */}reject(Error('HISTORY_CANCELLED'));};
  const cleanup=()=>signal?.removeEventListener('abort',abort);
  signal?.addEventListener('abort',abort,{once:true});tx.oncomplete=cleanup;tx.onabort=()=>{cleanup();reject(tx.error||Error('HISTORY_QUERY_ABORT'));};
  const req=idx.openCursor(IDBKeyRange.bound(from,to),'prev');
  req.onerror=()=>{cleanup();reject(req.error);};req.onsuccess=()=>{const c=req.result;if(!c||rows.length>=max||scanned>=2000){cleanup();resolve({rows,truncated:!!c,coverage:'post-upgrade-persisted-receipts'});return;}
   scanned++;const row=c.value;if(row.period===period&&(!moduleId||row.moduleId===moduleId))rows.push(row);c.continue();};
 });
}
export async function pruneAggregates(db,now=Date.now(),limit=100){
 const tx=db.transaction('aggregates','readwrite'),store=tx.objectStore('aggregates');
 return new Promise((resolve,reject)=>{
  let removed=0;tx.oncomplete=()=>resolve(removed);tx.onabort=()=>reject(tx.error);
  const req=store.index('bucketAt').openCursor(IDBKeyRange.upperBound(now-90*DAY));
  req.onsuccess=()=>{const c=req.result;if(!c||removed>=limit)return;c.delete();removed++;c.continue();};
 });
}
