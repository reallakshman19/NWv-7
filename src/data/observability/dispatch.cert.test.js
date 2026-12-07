import {describe,it,expect,vi} from 'vitest';
import {createDispatch} from './dispatch.js';
describe('bounded dispatch',()=>{
 it('does not create a worker or persist synchronously on submit',()=>{const factory=vi.fn(()=>({postMessage:vi.fn(),terminate:vi.fn()}));const d=createDispatch({createWorker:factory});d.submit({sequence:1});expect(factory).not.toHaveBeenCalled();d.close();});
 it('retains one batch in flight and bounds backlog',()=>{const w={postMessage:vi.fn(),terminate:vi.fn()};const d=createDispatch({createWorker:()=>w,gapFactory:g=>({sequence:9999,gap:g})});for(let i=0;i<800;i++)d.submit({sequence:i});expect(d.status().queued).toBe(500);expect(d.status().dropped).toBe(300);d.flush();expect(w.postMessage).toHaveBeenCalledTimes(1);expect(d.status().inFlight).toBe(101);d.flush();expect(w.postMessage).toHaveBeenCalledTimes(1);w.onmessage({data:{type:'ack',batchId:1}});d.flush();expect(w.postMessage).toHaveBeenCalledTimes(2);d.close();});
 it('worker failure stays isolated',()=>{const d=createDispatch({createWorker:()=>{throw Error('unavailable');}});d.submit({sequence:1});expect(()=>d.flush()).not.toThrow();expect(d.status().failures).toBe(1);expect(d.status().queued).toBe(1);d.close();});
});

describe('two-stage worker custody',()=>{
 it('acknowledges health ingestion before journal settlement',()=>{
  const w={postMessage:vi.fn(),terminate:vi.fn()};const d=createDispatch({createWorker:()=>w});
  d.submit({sequence:1,outcome:'failed'});d.flush();w.onmessage({data:{type:'ack',batchId:1,pending:1}});
  expect(d.status()).toMatchObject({inFlight:0,unsettled:1,workerPending:1,persistenceAvailable:null});
  d.submit({sequence:2,outcome:'failed'});d.flush();expect(w.postMessage).toHaveBeenCalledTimes(2);
  w.onmessage({data:{type:'ack',batchId:2,pending:2}});
  w.onmessage({data:{type:'persist-result',sequences:[1,2],persisted:true,pending:0}});
  expect(d.status()).toMatchObject({unsettled:0,workerPending:0,persistenceAvailable:true});d.close();
 });
 it('tracks failed persistence and records bounded delivery gap',()=>{
  const w={postMessage:vi.fn(),terminate:vi.fn()};const d=createDispatch({createWorker:()=>w,gapFactory:g=>({sequence:99,operation:'journal-delivery',gap:g})});
  d.submit({sequence:1});d.flush();w.onmessage({data:{type:'ack',batchId:1,pending:1}});
  w.onmessage({data:{type:'persist-result',sequences:[1],persisted:false,pending:0}});
  expect(d.status()).toMatchObject({unsettled:0,dropped:1,unpersisted:1,persistenceAvailable:false});
  d.submit({sequence:2});d.flush();expect(w.postMessage.mock.calls.at(-1)[0].events.at(-1).gap).toMatchObject({count:1,firstSequence:1,lastSequence:1});d.close();
 });
 it('reports uncertain delivery and invalidates current health after worker loss',()=>{
  const w={postMessage:vi.fn(),terminate:vi.fn()};const project=vi.fn();const d=createDispatch({createWorker:()=>w,onProjection:project});
  d.submit({sequence:1});d.flush();w.onmessage({data:{type:'ack',batchId:1,pending:1}});
  w.onerror();expect(d.status()).toMatchObject({unsettled:0,dropped:1,workerAvailable:false,failures:1});expect(project).toHaveBeenCalledWith(null);d.close();
 });
 it('accelerates an urgent event without creating worker on producer thread',()=>{
  vi.useFakeTimers();const w={postMessage:vi.fn(),terminate:vi.fn()};const factory=vi.fn(()=>w);const d=createDispatch({createWorker:factory});
  d.submit({sequence:1,outcome:'success'});d.submit({sequence:2,outcome:'failed'});expect(factory).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);expect(w.postMessage).toHaveBeenCalledTimes(1);
  d.close();vi.useRealTimers();
 });
 it('forwards workload changes only as control messages',()=>{
  const w={postMessage:vi.fn(),terminate:vi.fn()};const d=createDispatch({createWorker:()=>w});
  d.setWorkload({mode:'busy'});d.submit({sequence:1});d.flush();
  expect(w.postMessage.mock.calls[0][0].workload.mode).toBe('busy');
  d.setWorkload({mode:'idle'});expect(w.postMessage.mock.calls.at(-1)[0]).toMatchObject({type:'workload',workload:{mode:'idle'}});d.close();
 });
});

describe('persistent delivery accounting',()=>{
 it('retains total loss accounting after the pending gap has been sent',()=>{
 const w={postMessage:vi.fn(),terminate:vi.fn()};const d=createDispatch({createWorker:()=>w,gapFactory:g=>({sequence:900,operation:'journal-delivery',metrics:{droppedCount:g.count,firstDroppedSequence:g.firstSequence,lastDroppedSequence:g.lastSequence}})});
 for(let i=1;i<=501;i++)d.submit({sequence:i});d.flush();expect(d.status()).toMatchObject({dropped:0,totalDropped:1});d.close();
 });
 it('does not lose a previous gap declaration if its persistence fails',()=>{
 const w={postMessage:vi.fn(),terminate:vi.fn()};let seq=900;const d=createDispatch({createWorker:()=>w,gapFactory:g=>({sequence:seq++,operation:'journal-delivery',metrics:{droppedCount:g.count,firstDroppedSequence:g.firstSequence,lastDroppedSequence:g.lastSequence}})});
 for(let i=1;i<=501;i++)d.submit({sequence:i});d.flush();w.onmessage({data:{type:'ack',batchId:1,pending:101}});w.onmessage({data:{type:'persist-result',sequences:[900],persisted:false,pending:100}});expect(d.status()).toMatchObject({dropped:1,totalDropped:1});d.close();
 });
});

it('does not wake worker for lease-count-only changes; sends actual scheduling changes',()=>{
 const w={postMessage:vi.fn(),terminate:vi.fn()};const d=createDispatch({createWorker:()=>w});
 d.setWorkload({mode:'busy',hidden:false,network:1});d.submit({sequence:1});d.flush();
 d.setWorkload({mode:'busy',hidden:false,network:2});d.setWorkload({mode:'busy',hidden:false,network:3});
 expect(w.postMessage).toHaveBeenCalledTimes(1);
 d.setWorkload({mode:'busy',hidden:true,network:3});
 expect(w.postMessage.mock.calls.at(-1)[0]).toMatchObject({type:'workload',workload:{hidden:true}});
 d.close();
});

it('does not treat intentional busy deferral as worker failure',()=>{
 vi.useFakeTimers();try{
 const w={postMessage:vi.fn(),terminate:vi.fn()};const d=createDispatch({createWorker:()=>w});
 d.setWorkload({mode:'busy'});d.submit({sequence:1});d.flush();w.onmessage({data:{type:'ack',batchId:1,pending:1}});
 vi.advanceTimersByTime(180000);expect(d.status()).toMatchObject({failures:0,unsettled:1});
 d.setWorkload({mode:'idle'});vi.advanceTimersByTime(89000);expect(d.status().failures).toBe(0);
 d.setWorkload({mode:'busy'});vi.advanceTimersByTime(180000);expect(d.status().failures).toBe(0);
 d.setWorkload({mode:'idle'});w.onmessage({data:{type:'persist-result',sequences:[1],persisted:true,pending:0}});
 vi.advanceTimersByTime(100000);expect(d.status()).toMatchObject({failures:0,unsettled:0});d.close();
 }finally{vi.useRealTimers();}
});

it('settles live-only observations without falsely declaring durable persistence',()=>{
 const w={postMessage:vi.fn(),terminate:vi.fn()};const d=createDispatch({createWorker:()=>w});d.submit({sequence:1,liveOnly:true});d.flush();w.onmessage({data:{type:'ack',batchId:1,pending:0}});w.onmessage({data:{type:'live-result',sequences:[1],pending:0}});
 expect(d.status()).toMatchObject({unsettled:0,persistenceAvailable:null,totalDropped:0,liveDropped:0});d.submit({sequence:2,liveOnly:true});d.flush();w.onerror();expect(d.status()).toMatchObject({totalDropped:0,liveDropped:1});d.close();
});
it('cancellation propagates to the worker and cleans up the pending request',async()=>{
 const w={postMessage:vi.fn(),terminate:vi.fn()};const d=createDispatch({createWorker:()=>w});const c=new AbortController();const p=d.requestHistory('search',{}, {signal:c.signal});c.abort();await expect(p).rejects.toThrow('HISTORY_CANCELLED');expect(w.postMessage.mock.calls.at(-1)[0]).toMatchObject({type:'history-cancel',requestId:'history-1'});d.close();
});

it('defers ordinary startup transfers on browser hosts but never requires a grant for critical delivery',()=>{
 vi.useFakeTimers();try{
  const worker={postMessage:vi.fn(),terminate:vi.fn()},createWorker=vi.fn(()=>worker);
  const win={setTimeout,clearTimeout};
  const d=createDispatch({createWorker,idleHost:{win}});
  d.setWorkload({mode:'startup',cpuAvailable:false});d.submit({sequence:1,outcome:'success'});vi.advanceTimersByTime(10000);expect(createWorker).not.toHaveBeenCalled();
  d.submit({sequence:2,outcome:'failed',usable:false});vi.advanceTimersByTime(1);expect(createWorker).toHaveBeenCalledTimes(1);expect(worker.postMessage.mock.calls.some(([msg])=>msg.type==='append'&&msg.events.length===1&&msg.events[0].sequence===2)).toBe(true);
  d.close();
 }finally{vi.useRealTimers();}
});

it('accounts for confirmed volatile loss separately from unsettled transfer on worker restart',()=>{const w={postMessage:vi.fn(),terminate:vi.fn()};const d=createDispatch({createWorker:()=>w});d.submit({sequence:1});d.flush();w.onmessage({data:{type:'ack',batchId:1}});w.onmessage({data:{type:'live-result',sequences:[1],pending:0}});w.onmessage({data:{type:'storage-status',storage:{retained:12,dropped:3,uploaded:5},github:{connected:true}}});w.onerror();expect(d.status()).toMatchObject({sessionLost:12,workerRestarts:1,priorSessionEvictions:3,priorPublished:5,unsettled:0});d.close();});
