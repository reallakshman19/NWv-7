// Main-thread dispatch: bounded queue, single batch in flight, no network,
// no awaiting persistence, no raw payloads. Worker failures never escape.
const LIMIT=500, BATCH=100, DELAY=2000, ACK_TIMEOUT=15000;
export function createDispatch({createWorker, schedule=setTimeout, cancel=clearTimeout,
  clock=Date.now, onStatus=()=>{}, onProjection=()=>{}, gapFactory=()=>null}={}) {
  let worker=null, queue=[], inFlight=null, timer=null, ackTimer=null, stopped=false,
    dropped=0, firstDropped=null,lastDropped=null, batchId=0, failures=0, nextRetryAt=0, unpersisted=0,persistenceAvailable=null;
  const status = () => ({queued:queue.length,inFlight:inFlight?.events.length||0,
    dropped,workerAvailable:!!worker,failures,unpersisted,persistenceAvailable});
  const notify=()=>{try{onStatus(status());}catch{/* advisory */}};
  function drop(events) {
    if(!events.length)return;
    dropped+=events.length;
    for(const event of events) {
      if(Number.isFinite(event?.sequence)){
        firstDropped=firstDropped===null?event.sequence:Math.min(firstDropped,event.sequence);
        lastDropped=lastDropped===null?event.sequence:Math.max(lastDropped,event.sequence);
      }
    }
  }
  function clearTimer(){if(timer!==null){cancel(timer);timer=null;}}
  function clearAck(){if(ackTimer!==null){cancel(ackTimer);ackTimer=null;}}
  function arm(delay=DELAY){if(stopped||timer!==null||inFlight||!queue.length)return;timer=schedule(()=>{timer=null;flush();},delay);}
  function failure() {
    clearAck();
    // In-flight acknowledgement may have been lost after a commit. A gap
    // describes uncertain delivery rather than asserting the journal lost bytes.
    if(inFlight){drop(inFlight.events);inFlight=null;}
    const old=worker;worker=null;
    try{old?.terminate();}catch{/* advisory */}
    failures++;
    nextRetryAt=clock()+Math.min(60000,1000*2**Math.min(failures,6));
    notify();arm(Math.max(DELAY,nextRetryAt-clock()));
  }
  function connect() {
    if(worker)return true;
    if(clock()<nextRetryAt)return false;
    try {
      const instance=createWorker();
      worker=instance;
      instance.onmessage=({data})=>{
        if(worker!==instance)return;
        if(data?.projection){try{onProjection(data.projection);}catch{/* advisory */}}
        if(data?.type==='ack'&&data.batchId===inFlight?.id) {
          clearAck();
          persistenceAvailable=data.persisted!==false;
          if(!persistenceAvailable){const lost=inFlight.events.filter(e=>e.operation!=='journal-delivery');unpersisted+=lost.length;drop(lost);}
          inFlight=null;failures=0;nextRetryAt=0;notify();arm(queue.length>=BATCH?0:DELAY);
        } else if(data?.type==='nack'&&data.batchId===inFlight?.id)failure();
      };
      instance.onerror=()=>{if(worker===instance)failure();};
      instance.onmessageerror=()=>{if(worker===instance)failure();};
      return true;
    } catch {failure();return false;}
  }
  function flush() {
    clearTimer();
    if(stopped||inFlight||!queue.length)return;
    if(!connect()){arm(Math.max(DELAY,nextRetryAt-clock()));return;}
    const events=queue.splice(0,BATCH);
    if(dropped){
      const gap=gapFactory({count:dropped,firstSequence:firstDropped,lastSequence:lastDropped});
      if(gap)events.push(gap);
      dropped=0;firstDropped=null;lastDropped=null;
    }
    if(!events.length)return;
    inFlight={id:++batchId,events};
    try{
      worker.postMessage({type:'append',batchId:inFlight.id,events});
      ackTimer=schedule(failure,ACK_TIMEOUT);
    }catch{failure();}
  }
  function submit(event) {
    if(stopped)return;
    // Drop oldest pending events on pressure; preserve explicit delivery gaps.
    if(queue.length>=LIMIT)drop([queue.shift()]);
    queue.push(event);
    arm(queue.length>=BATCH?0:DELAY);
  }
  function requestProjection(){try{worker?.postMessage({type:'projection'});}catch{/* advisory */}}
  function close(){stopped=true;clearTimer();clearAck();try{worker?.terminate();}catch{/* advisory */}worker=null;queue=[];inFlight=null;}
  return {submit,flush,close,status,requestProjection};
}
