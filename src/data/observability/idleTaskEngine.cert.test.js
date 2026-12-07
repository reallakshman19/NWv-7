import {describe,it,expect} from 'vitest';
import {createIdleTaskEngine} from './idleTaskEngine.js';
import {createIdleOpportunityBroker} from './idleOpportunity.js';
import {createPeerActivity} from './peerActivity.js';
const idle={mode:'idle',cpuAvailable:true,networkAvailable:true,opportunityGeneration:1};
const busy={mode:'busy',cpuAvailable:false,networkAvailable:false,opportunityGeneration:2};
describe('renewable diagnostic execution',()=>{
 it('never starts without a fresh grant, revokes old generations, and resumes the same task',async()=>{
  let now=0,ran=0;const demands=[];const e=createIdleTaskEngine({request:x=>demands.push(x),clock:()=>now});
  const result=e.enqueue(()=>++ran);expect(demands).toHaveLength(0);e.update(idle);const first=demands.at(-1);
  e.update(busy);expect(await e.offer({...first,expiresAt:100,budgetMs:5,maxOperations:12})).toBe(false);expect(ran).toBe(0);
  e.update({...idle,opportunityGeneration:3});const second=demands.at(-1);now=100;
  expect(await e.offer({...second,expiresAt:100})).toBe(false);expect(ran).toBe(0);
  expect(await e.offer({...demands.at(-1),expiresAt:200,budgetMs:5,maxOperations:12})).toBe(true);expect(await result).toBe(1);expect(e.status().pending).toBe(0);
 });
 it('resumes after unavailable cross-tab lock without dropping or running the task',async()=>{
  const demands=[];let lock=false,ran=0;const e=createIdleTaskEngine({request:x=>demands.push(x),clock:()=>0,withLock:async fn=>{if(lock)await fn();}});
  e.update(idle);const p=e.enqueue(()=>++ran);await e.offer({...demands.at(-1),expiresAt:100});expect(ran).toBe(0);lock=true;await e.offer({...demands.at(-1),expiresAt:100});expect(await p).toBe(1);
 });
 it('prioritizes investigation without starving routine work and cancels queued requests',async()=>{
  const demands=[],order=[];const e=createIdleTaskEngine({request:x=>demands.push(x),clock:()=>0});
  const p=[e.enqueue(()=>order.push('routine')),...Array.from({length:5},(_,i)=>e.enqueue(()=>order.push('i'+i),{priority:'interactive'}))];
  const controller=new AbortController();const cancelled=e.enqueue(()=>order.push('cancelled'),{signal:controller.signal});controller.abort();await expect(cancelled).rejects.toThrow('HISTORY_CANCELLED');
  e.update(idle);while(e.status().pending)await e.offer({...demands.at(-1),expiresAt:100});await Promise.all(p);
  expect(order).toEqual(['i0','i1','i2','routine','i3','i4']);
 });
 it('does not use a previously confirmed idle state to run repeated tasks without a new browser callback',()=>{
  let now=0,id=0;const timers=new Map(),callbacks=new Map(),sent=[];
  const win={setTimeout:(fn,ms)=>{timers.set(++id,{fn,ms});return id;},clearTimeout:i=>timers.delete(i),requestIdleCallback:fn=>{callbacks.set(++id,fn);return id;},cancelIdleCallback:i=>callbacks.delete(i)};
  const b=createIdleOpportunityBroker({win,clock:()=>now,send:x=>sent.push(x)});b.update(idle);b.demand({id:1,generation:1});
  const fire=()=>{const [i,t]=[...timers][0];timers.delete(i);now+=t.ms;t.fn();};
  fire();expect(sent).toHaveLength(0);const [i,cb]=[...callbacks][0];callbacks.delete(i);cb({timeRemaining:()=>5});expect(sent).toHaveLength(1);
  b.demand({id:2,generation:1});fire();const stale=[...callbacks.values()][0];b.update(busy);stale({timeRemaining:()=>5});expect(sent).toHaveLength(1);b.close();expect(timers.size+callbacks.size).toBe(0);
 });
 it('forwards peer production pressure without persistent storage and expires crashed peers',()=>{
  let now=0,n=0,listener;const timers=new Map(),messages=[];
  const channel={postMessage:()=>{},addEventListener:(_,cb)=>{listener=cb;},removeEventListener:()=>{},close:()=>{}};
  const peer=createPeerActivity({channel,id:'own',clock:()=>now,schedule:(fn,ms)=>{timers.set(++n,{fn,ms});return n;},cancel:i=>timers.delete(i),onChange:s=>messages.push(s),ttl:100});
  peer.update(idle);listener({data:{id:'other',type:'state',busy:true,network:true}});expect(peer.combined()).toEqual({peerBusy:true,peerNetwork:true,peerDiscovering:true});
  now=101;const [key,task]=[...timers][0];timers.delete(key);task.fn();
  // The crashed peer's lease expires independently of initial discovery.
  expect(peer.combined()).toEqual({peerBusy:false,peerNetwork:false,peerDiscovering:true});expect(messages.at(-1).peerBusy).toBe(false);
  now=250;const [discoveryKey,discoveryTask]=[...timers][0];timers.delete(discoveryKey);discoveryTask.fn();
  expect(peer.combined()).toEqual({peerBusy:false,peerNetwork:false,peerDiscovering:false});expect(messages.at(-1).peerDiscovering).toBe(false);peer.close();expect(timers.size).toBe(0);
 });
});
