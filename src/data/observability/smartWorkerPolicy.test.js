import {describe,it,expect,vi} from 'vitest';
import {createAdaptiveBudget} from './smartWorkerPolicy.js';
import {createIdleOpportunityBroker} from './idleOpportunity.js';
import {createIdleTaskEngine} from './idleTaskEngine.js';
import {createDispatch} from './dispatch.js';
import {createSessionHistory} from './sessionHistory.js';
import {reduceLifecycle} from './lifecycle.js';
const idle={mode:'idle',cpuAvailable:true,networkAvailable:true,opportunityGeneration:1};
const busy={mode:'busy',cpuAvailable:false,networkAvailable:false,opportunityGeneration:2};
function host(){
 let now=0,id=0;const timers=new Map(),callbacks=new Map(),win={setTimeout:(fn,ms)=>{timers.set(++id,{fn,at:now+ms});return id;},clearTimeout:i=>timers.delete(i),requestIdleCallback:fn=>{callbacks.set(++id,fn);return id;},cancelIdleCallback:i=>callbacks.delete(i)};
 const fire=()=>{const [k,t]=[...timers].sort((a,b)=>a[1].at-b[1].at)[0];timers.delete(k);now=t.at;t.fn();};
 const confirm=ms=>{const [k,cb]=[...callbacks][0];callbacks.delete(k);cb({timeRemaining:()=>ms});};
 return {clock:()=>now,timers,callbacks,win,fire,confirm};
}
describe('smart worker resource budget and nonblocking priority delivery',()=>{
 it('backs off on actual synchronous overrun and recovers gradually without counting network delay',()=>{
  const p=createAdaptiveBudget({mobile:true});expect(p.grant(10).budgetMs).toBe(2);
  p.feedback({id:1,sync:true,elapsedMs:8,budgetMs:2});expect(p.snapshot()).toMatchObject({budgetMs:1,effectiveCooldownMs:240,overruns:1});
  for(let id=2;id<10;id++)p.feedback({id,sync:true,elapsedMs:.5,budgetMs:1});
  expect(p.snapshot()).toMatchObject({budgetMs:2,effectiveCooldownMs:120});
  p.feedback({id:10,sync:false,elapsedMs:500,budgetMs:2});expect(p.snapshot().overruns).toBe(1);
  p.setProfile('conservative');expect(p.snapshot()).toMatchObject({profile:'conservative',maxMs:2});
  expect(p.grant(10,false).budgetMs).toBe(1);
 });
 it('backs off when browser deadline is too small and removes abandoned demands',()=>{
  const h=host(),sent=[];const b=createIdleOpportunityBroker({win:h.win,clock:h.clock,send:x=>sent.push(x)});
  b.update(idle);b.demand({id:1,generation:1});h.fire();h.confirm(.2);
  expect(sent).toHaveLength(0);expect(h.timers.size).toBe(1);
  b.withdraw({id:1,generation:1});expect(h.timers.size+h.callbacks.size).toBe(0);
  b.demand({id:2,generation:1});h.fire();const stale=[...h.callbacks.values()][0];b.update(busy);stale({timeRemaining:()=>10});expect(sent).toHaveLength(0);b.close();
 });
 it('feeds synchronous execution measurements into the next grant and exposes cooperative deadline',async()=>{
  let mono=0;const demands=[];const e=createIdleTaskEngine({request:x=>demands.push(x),clock:()=>0,monotonic:()=>mono});
  e.update(idle);const p=e.enqueue(grant=>{mono+=9;return grant.shouldYield();});const q=e.enqueue(()=>42);
  await e.offer({...demands.at(-1),expiresAt:100,budgetMs:2});expect(await p).toBe(true);expect(demands.at(-1).feedback).toMatchObject({elapsedMs:9,budgetMs:2,sync:true});expect(e.status().overruns).toBe(1);
  await e.offer({...demands.at(-1),expiresAt:100,budgetMs:2});expect(await q).toBe(42);expect(e.status().awaitingGrant).toBe(false);e.close();
 });
 it('does not drain ordinary history or bypass busy-period budget even on explicit flush',()=>{
  const h=host(),messages=[];const w={postMessage:m=>messages.push(m),terminate:()=>{}};const createWorker=vi.fn(()=>w);
  const d=createDispatch({createWorker,clock:h.clock,schedule:h.win.setTimeout,cancel:h.win.clearTimeout,idleHost:{win:h.win,mobile:true}});
  d.setWorkload(busy);for(let i=1;i<=100;i++)d.submit({sequence:i,outcome:'success'});d.flush();
  expect(createWorker).not.toHaveBeenCalled();expect(h.timers.size).toBe(0);
  for(let i=101;i<=120;i++)d.submit({sequence:i,outcome:'failed'});h.fire();
  const batches=()=>messages.filter(x=>x.type==='append');
  expect(batches()[0].events.map(e=>e.sequence)).toEqual([101,102,103,104,105,106,107,108]);
  w.onmessage({data:{type:'ack',batchId:1}});w.onmessage({data:{type:'live-result',sequences:batches()[0].events.map(x=>x.sequence),pending:0}});
  d.flush();expect(batches()).toHaveLength(1);h.fire();expect(h.clock()).toBeGreaterThanOrEqual(150);expect(batches()[1].events).toHaveLength(8);expect(d.status().queued).toBe(104);d.close();
 });
 it('coalesces repeated overflow notifications without losing exact accounting',()=>{
  const h=host(),status=[];const d=createDispatch({createWorker:()=>{throw Error('unexpected worker');},clock:h.clock,schedule:h.win.setTimeout,cancel:h.win.clearTimeout,idleHost:{win:h.win},onStatus:s=>status.push(s)});
  d.setWorkload(busy);for(let i=1;i<=600;i++)d.submit({sequence:i,outcome:'success'});
  expect(d.status().totalDropped).toBe(100);expect(status.at(-1).totalDropped).toBe(1);expect(h.timers.size).toBe(1);
  h.fire();expect(status.at(-1).totalDropped).toBe(100);d.close();expect(h.timers.size).toBe(0);
 });
 it('resumes the same search cursor after cooperative yield',()=>{
  const history=createSessionHistory({capacity:20});for(let i=1;i<=12;i++)history.append({eventId:'e'+i,sequence:i,observedAt:1000,moduleId:'main',outcome:'success'});
  const job=history.createSearch({to:1000,limit:20});let n=0;expect(job.step(12,()=>++n>3)).toBe(false);while(!job.step(4)){/* resume search cursor */}
  expect(job.result().rows).toHaveLength(12);expect(new Set(job.result().rows.map(r=>r.segment.id)).size).toBe(12);
 });
 it('late starts cannot reopen completed or cancelled spans after urgent reordering',()=>{
  const make=(spanId,observedAt,outcome,sequence)=>({moduleId:'main',operation:'route-render',sessionId:'s',spanId,eventId:'e'+sequence,sequence,observedAt,outcome,usable:outcome==='failed'?false:null});
  let s=reduceLifecycle(null,make('a',2000,'failed',2));s=reduceLifecycle(s,make('b',4000,'cancelled',4));s=reduceLifecycle(s,make('c',6000,'failed',6));
  s=reduceLifecycle(s,make('a',1000,'started',1));s=reduceLifecycle(s,make('b',3000,'started',3));s=reduceLifecycle(s,make('c',5000,'started',5));
  expect(s.activeSpans).toEqual([]);s=reduceLifecycle(s,make('d',7000,'started',7));expect(s.activeSpans).toEqual(['d']);
 });
});
