// Optional bounded measurements, enabled only by an explicit local request.
// Sync wall time measures work plus OS scheduling; async wall time includes
// IDB/crypto wait. Neither is a claim of independently measured CPU usage.
export function createWorkerMeasurements(clock=()=>performance.now()){
 let state=null;
 const start=()=>{state={startedAt:clock(),receipts:0,ingestBatches:0,ingestMs:0,maxIngestMs:0,projections:0,projectionMs:0,maxProjectionMs:0,projectionSlices:0,projectionSliceMs:0,persisted:0,failed:0,persistBatches:0,persistMs:0,maxPersistMs:0,maxQueueAgeMs:0,maxPending:0,maintenanceRuns:0,maintenanceMs:0};};
 function time(){return state?clock():null;}
 function record(kind,at,count=0,extra={}){
  if(!state||at===null)return;
  const ms=Math.max(0,clock()-at);
  if(kind==='ingest'){state.receipts+=count;state.ingestBatches++;state.ingestMs+=ms;state.maxIngestMs=Math.max(state.maxIngestMs,ms);state.maxPending=Math.max(state.maxPending,extra.pending||0);}
  if(kind==='projection-slice'){state.projectionSlices++;state.projectionSliceMs+=ms;}
  if(kind==='projection'){state.projections++;state.projectionMs+=ms;state.maxProjectionMs=Math.max(state.maxProjectionMs,ms);}
  if(kind==='persist'){state.persistBatches++;state.persistMs+=ms;state.maxPersistMs=Math.max(state.maxPersistMs,ms);state.persisted+=extra.ok?count:0;state.failed+=extra.ok?0:count;state.maxQueueAgeMs=Math.max(state.maxQueueAgeMs,extra.age||0);}
  if(kind==='maintenance'){state.maintenanceRuns++;state.maintenanceMs+=ms;}
 }
 function read(){return state?{...state,elapsedMs:Math.max(0,clock()-state.startedAt),basis:'worker wall time, not CPU'}:null;}
 function stop(){const value=read();state=null;return value;}
 return {start,time,record,read,stop};
}
