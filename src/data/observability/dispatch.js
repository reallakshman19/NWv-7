import {resolveSmartPolicy} from './smartWorkerPolicy.js';
// Bounded ingress; ACK means worker accepted receipt, NOT persisted.
// Pending custody is tracked until journal result. No producer waits.
import {isUrgent,canRunDeferred} from './workerScheduler.js';
import {createMemoryMailbox} from './memoryMailbox.js';
import {createIdleOpportunityBroker} from './idleOpportunity.js';
const LIMIT=500,BATCH=100,DELAY=2000,ACK_TIMEOUT=15000,MAX_CUSTODY=702;
export function createDispatch({createWorker,schedule=setTimeout,cancel=clearTimeout,
 clock=Date.now,onStatus=()=>{},onProjection=()=>{},gapFactory=()=>null,recoverySeeds=()=>[],idleHost=null}={}){
 let profile=idleHost?.profile||'balanced',overrides=idleHost?.overrides||{},revision=idleHost?.revision||0;const queue=createMemoryMailbox({capacity:LIMIT,isUrgent});
 let lastBusyTransfer=-Infinity,lastLossNotify=-Infinity,lossTimer=null;
 const protectedWork=()=>!!idleHost&&!canRunDeferred(workload);
 let effectivePolicy=resolveSmartPolicy({mobile:idleHost?.mobile,profile,overrides,revision});
 const policy=()=>effectivePolicy;
 let worker=null,inFlight=null,timer=null,timerAt=0,ackTimer=null,stopped=false,
 dropped=0,firstDropped=null,lastDropped=null,batchId=0,failures=0,nextRetryAt=0,
 unpersisted=0,totalDropped=0,liveDropped=0,persistenceAvailable=null,workload={mode:'startup'},workerPending=0,custodyTimer=null;
 const custody=new Map();let broker=null,storage=null,github=null,sessionLost=0,workerRestarts=0,priorSessionEvictions=0,priorPublished=0,priorUncertainBatches=0,priorCustodyEvictions=0;
 const requests=new Map(),projectionResets=new Map();let requestSequence=0,roster=null;
 function rejectRequests(reason){for(const entry of requests.values()){cancel(entry.timer);entry.cleanup?.();entry.reject(Error(reason));}requests.clear();}
 const status=()=>({queued:queue.length,inFlight:inFlight?.sequences.length||0,dropped,
  workerAvailable:!!worker,failures,unpersisted,totalDropped,liveDropped,persistenceAvailable,workerPending,
  unsettled:custody.size,workload:workload.mode,cpuAvailable:workload.cpuAvailable??null,networkAvailable:workload.networkAvailable??null,peerBusy:!!workload.peerBusy,peerNetwork:!!workload.peerNetwork,peerDiscovering:!!workload.peerDiscovering,storage,github,sessionLost,workerRestarts,priorSessionEvictions,priorPublished,priorUncertainBatches,priorCustodyEvictions});
 const notify=()=>{if(lossTimer!==null){cancel(lossTimer);lossTimer=null;}lastLossNotify=clock();try{onStatus(status());}catch{/* advisory */}};
 function notifyLoss(){
   // Loss accounting is synchronous; React notifications are not proportional
   // to every dropped receipt in a burst. First loss is immediately visible.
   if(clock()-lastLossNotify>=250){notify();return;}
   if(lossTimer===null)lossTimer=schedule(()=>{lossTimer=null;notify();},Math.max(1,250-(clock()-lastLossNotify)));
 }
 function drop(events){
   for(const event of events){
     if(event?.liveOnly){liveDropped++;continue;}
     if(event?.operation==='journal-delivery'){
       // If a gap declaration itself is lost, carry its reported count forward.
       dropped+=event.metrics?.droppedCount||0;
       const first=event.metrics?.firstDroppedSequence,last=event.metrics?.lastDroppedSequence;
       if(Number.isFinite(first))firstDropped=firstDropped===null?first:Math.min(firstDropped,first);
       if(Number.isFinite(last))lastDropped=lastDropped===null?last:Math.max(lastDropped,last);
       continue;
     }
     dropped++;totalDropped++;
     if(Number.isFinite(event?.sequence)){
       firstDropped=firstDropped===null?event.sequence:Math.min(firstDropped,event.sequence);
       lastDropped=lastDropped===null?event.sequence:Math.max(lastDropped,event.sequence);
     }
   }
 }
 function clearTimer(){if(timer!==null){cancel(timer);timer=null;timerAt=0;}}
 function clearAck(){if(ackTimer!==null){cancel(ackTimer);ackTimer=null;}}
 function clearCustodyTimer(){if(custodyTimer!==null){cancel(custodyTimer);custodyTimer=null;}}
 function watchCustody(){
   // ACK timeout still detects a failed worker; accepted receipts are allowed
   // to remain pending indefinitely while production owns the resources.
   if(!custody.size||!canRunDeferred(workload)){clearCustodyTimer();return;}
   if(custodyTimer!==null)return;
   custodyTimer=schedule(()=>{custodyTimer=null;if(custody.size&&canRunDeferred(workload))failure();},90000);
 }
 function arm(delay=DELAY){
   if(stopped||inFlight||!queue.length)return;
   // Production host never starts ordinary worker transfers during protected
   // startup/CPU work. Critical health and explicit flush remain available.
   if(idleHost&&!queue.hasUrgent&&!canRunDeferred(workload))return;
   const at=Math.max(clock()+delay,protectedWork()?lastBusyTransfer+policy().busyIntervalMs:0);
   if(timer!==null&&timerAt<=at)return;
   clearTimer();timerAt=at;timer=schedule(()=>{timer=null;timerAt=0;if(!idleHost||queue.hasUrgent||canRunDeferred(workload))flush();},Math.max(0,at-clock()));
 }
 function failure(){
   clearAck();clearCustodyTimer();rejectRequests('WORKER_UNAVAILABLE');
   // Unacknowledged and accepted-but-unsettled delivery is uncertain.
   drop([...custody.values()]);custody.clear();
   inFlight=null;workerPending=0;
   broker?.close();broker=null;
   const old=worker;worker=null;try{old?.terminate();}catch{/* advisory */}
   failures++;workerRestarts++;persistenceAvailable=null;
   // Last confirmed retained records cannot survive worker termination.
   sessionLost+=storage?.retained||0;priorSessionEvictions+=storage?.dropped||0;priorPublished+=storage?.uploaded||0;priorUncertainBatches+=(github?.uncertainBatches||0)+(github?.uncertainEvictions||0);priorCustodyEvictions+=(github?.pendingBatches||0)+(github?.custodyEvictions||0);storage=null;github=null;
   try{onProjection(null);}catch{/* stale projection must not stay green */}
   nextRetryAt=clock()+Math.min(60000,1000*2**Math.min(failures,6));notify();
   arm(Math.max(DELAY,nextRetryAt-clock()));
 }
 function settle(data,emit=true){
   const missing=[];
   for(const seq of data.sequences||[]){
     const e=custody.get(seq);if(!e)continue;
     custody.delete(seq);
     if(data.persisted===false)missing.push(e);
   }
   if(missing.length){unpersisted+=missing.length;drop(missing);}
   if(typeof data.persisted==='boolean')persistenceAvailable=data.persisted;
   if(Number.isFinite(data.pending))workerPending=data.pending;
   clearCustodyTimer();watchCustody();
   if(emit)notify();arm(queue.hasUrgent||queue.length>=BATCH?0:DELAY);
 }
 function connect(){
   if(worker)return true;if(clock()<nextRetryAt)return false;
   try{
     const instance=createWorker();worker=instance;
     instance.onmessage=({data})=>{
       if(worker!==instance)return;
       if(data?.type==='idle-demand'){broker?.demand(data);return;}
       if(data?.type==='idle-withdraw'){broker?.withdraw(data);return;}
       if(data?.type==='storage-status'){storage=data.storage;github=data.github;notify();return;}
       if(data?.projection){try{onProjection(data.projection);}catch{/* advisory */}}
       if(data?.type==='history-response'){
         const entry=requests.get(data.requestId);if(!entry)return;
         requests.delete(data.requestId);cancel(entry.timer);entry.cleanup?.();
         if(data.ok)entry.resolve(data.value);else entry.reject(Error(data.reason||'HISTORY_UNAVAILABLE'));return;
       }
       if(data?.type==='ack'&&data.batchId===inFlight?.id){
         clearAck();
         // Compatibility with prior combined acknowledgement protocol.
         if(data.volatileAccepted===true||typeof data.persisted==='boolean')settle({...data,sequences:inFlight.sequences},false);
         if(Number.isFinite(data.pending))workerPending=data.pending;
         inFlight=null;failures=0;nextRetryAt=0;notify();
         arm(queue.hasUrgent||queue.length>=BATCH?0:DELAY);
       }else if(data?.type==='persist-result'||data?.type==='live-result')settle(data);
       else if(data?.type==='nack'&&data.batchId===inFlight?.id)failure();
       else if(data?.type==='worker-status'){workerPending=data.pending??workerPending;notify();}
     };
     instance.onerror=()=>{if(worker===instance)failure();};
     instance.onmessageerror=()=>{if(worker===instance)failure();};
     for(const reset of [...projectionResets.values()].sort((a,b)=>a.revision-b.revision))instance.postMessage({type:'capture-reset',reset});
     if(roster)instance.postMessage({type:'scope-roster',roster});
     if(idleHost){broker=createIdleOpportunityBroker({...idleHost,profile,overrides,revision,clock,send:message=>{if(worker===instance)try{instance.postMessage(message);}catch{failure();}}});broker.update(workload);instance.postMessage({type:'worker-policy',policy:{publicationBatch:policy().publicationBatch,publicationIntervalMs:policy().publicationIntervalMs,revision,version:policy().version}});instance.postMessage({type:'workload',workload});}
     if(workerRestarts>0){const seeds=recoverySeeds();if(seeds.length)instance.postMessage({type:'restore-live-faults',events:seeds.slice(0,64)});}
     return true;
   }catch{failure();return false;}
 }
 function flush(){
   clearTimer();
   if(stopped||inFlight||!queue.length)return;
   const busy=protectedWork();
   // Even repeated explicit flush calls cannot bypass the busy-period budget.
   if(busy&&!queue.hasUrgent)return;
   if(busy&&clock()<lastBusyTransfer+policy().busyIntervalMs){arm(0);return;}
   // Bound custody even if a worker is accepting but not settling messages.
   if(custody.size+BATCH+1>MAX_CUSTODY)return; // settlement/workload transition re-arms
   if(!connect()){arm(Math.max(DELAY,nextRetryAt-clock()));return;}
   const events=busy?queue.takeUrgent(policy().busyBatch):queue.take(BATCH);
   if(busy)lastBusyTransfer=clock();
   if(dropped&&!busy){
     const gap=gapFactory({count:dropped,firstSequence:firstDropped,lastSequence:lastDropped});
     if(gap)events.push(gap);
     dropped=0;firstDropped=null;lastDropped=null;
   }
   if(!events.length)return;
   inFlight={id:++batchId,sequences:events.map(e=>e.sequence)};
   // Keep only the information necessary to account for loss after transfer.
   // No duplicate detailed receipt payload is held in main-thread custody.
   for(const e of events)custody.set(e.sequence,e.operation==='journal-delivery'
     ?{sequence:e.sequence,operation:e.operation,metrics:e.metrics}
     :{sequence:e.sequence,liveOnly:e.liveOnly===true});
   watchCustody();
   try{
     worker.postMessage({type:'append',batchId:inFlight.id,events,workload});
     ackTimer=schedule(failure,ACK_TIMEOUT);
   }catch{failure();}
 }
 function submit(event){
   if(stopped)return;
   const lost=queue.push(event);
   if(lost){const first=totalDropped===0&&liveDropped===0;drop([lost]);if(first)notify();else notifyLoss();}
   arm(queue.hasUrgent||queue.length>=BATCH?0:DELAY);
 }
 function setWorkload(value){
   if(!value)return;
   // The worker scheduler consumes mode/visibility, not lease counts.
   const schedulingChanged=value.mode!==workload.mode||!!value.hidden!==!!workload.hidden||value.cpuAvailable!==workload.cpuAvailable||value.networkAvailable!==workload.networkAvailable||!!value.peerBusy!==!!workload.peerBusy||!!value.peerNetwork!==!!workload.peerNetwork||!!value.peerDiscovering!==!!workload.peerDiscovering||value.opportunityGeneration!==workload.opportunityGeneration;
   workload=value;
   if(!schedulingChanged)return;
   broker?.update(workload);
   if(canRunDeferred(workload))watchCustody();else clearCustodyTimer();
   try{worker?.postMessage({type:'workload',workload});}catch{failure();}
   notify();
   if(canRunDeferred(value))arm(0);else if(idleHost&&!queue.hasUrgent)clearTimer();
 }
 function resetProjection(reset){
   if(!reset.moduleId)projectionResets.clear();
   projectionResets.set(reset.moduleId||'*',reset);
   try{worker?.postMessage({type:'capture-reset',reset});}catch{failure();}
 }
 function setRoster(value){
   roster=value;
   try{worker?.postMessage({type:'scope-roster',roster});}catch{failure();}
 }
 function requestProjection(){try{if(queue.length&&!inFlight&&(!protectedWork()||queue.hasUrgent))flush();worker?.postMessage({type:'projection'});}catch{/* advisory */}}
 function requestHistory(action,args={},options={}){
   const signal=options.signal;
   if(signal?.aborted)return Promise.reject(Error('HISTORY_CANCELLED'));
   if(stopped||requests.size||!connect())return Promise.reject(Error(requests.size?'HISTORY_BUSY':'WORKER_UNAVAILABLE'));
   return new Promise((resolve,reject)=>{
     const requestId='history-'+(++requestSequence);
     function abort(reason){
       const entry=requests.get(requestId);if(!entry)return;
       requests.delete(requestId);cancel(entry.timer);entry.cleanup?.();
       try{worker?.postMessage({type:'history-cancel',requestId});}catch{/* advisory */}
       reject(Error(reason));
     }
     const listener=()=>abort('HISTORY_CANCELLED');
     const timer=schedule(()=>abort('HISTORY_TIMEOUT'),120000);
     requests.set(requestId,{resolve,reject,timer,cleanup:()=>signal?.removeEventListener('abort',listener)});
     signal?.addEventListener('abort',listener,{once:true});
     try{worker.postMessage({type:'history-request',requestId,action,args});}catch{abort('HISTORY_UNAVAILABLE');}
   });
 }
 function close(){stopped=true;if(lossTimer!==null){cancel(lossTimer);lossTimer=null;}broker?.close();broker=null;clearTimer();clearAck();clearCustodyTimer();rejectRequests('WORKER_CLOSED');try{worker?.terminate();}catch{/* advisory */}worker=null;queue.clear();inFlight=null;custody.clear();}
 function configureWorker(value,settings={},nextRevision=revision+1){if(!['conservative','balanced'].includes(value))return;profile=value;overrides=settings;revision=nextRevision;effectivePolicy=resolveSmartPolicy({mobile:idleHost?.mobile,profile,overrides,revision});broker?.configure(profile,overrides,revision);try{worker?.postMessage({type:'worker-policy',policy:{publicationBatch:policy().publicationBatch,publicationIntervalMs:policy().publicationIntervalMs,revision,version:policy().version}});}catch{failure();}}
 function setWorkerProfile(value){configureWorker(value,{},revision+1);}
 function schedulingStatus(){return broker?.status()||{...policy(),pending:false,browserIdle:null,workerNotStarted:true};}
 return {submit,flush,close,status,setWorkerProfile,configureWorker,schedulingStatus,requestProjection,resetProjection,setWorkload,setRoster,requestHistory};
}
