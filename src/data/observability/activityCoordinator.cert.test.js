import {describe,it,expect,vi} from 'vitest';
import {createActivityCoordinator,attachBrowserActivity} from './activityCoordinator.js';
import {planWorkerTask,enqueueJournal,projectionDelay,createIdleGrantController} from './workerScheduler.js';
describe('idle-first production workload coordination',()=>{
 it('protects startup and heavy work; network wait alone is not heavy',()=>{
   let now=0;const c=createActivityCoordinator({clock:()=>now});
   const net=c.begin('network','acquisition');
   expect(c.snapshot().mode).toBe('startup');
   now=8000;expect(c.snapshot()).toMatchObject({mode:'idle',network:1});
   const done=c.begin('rank','ranking');expect(c.snapshot()).toMatchObject({mode:'busy',heavy:1});
   now=9000;done();expect(c.snapshot().mode).toBe('settling');
   now=11001;expect(c.snapshot().mode).toBe('idle');net();c.close();
 });
 it('expires forgotten leases and resumes without blocking production',()=>{
   let now=0;const c=createActivityCoordinator({clock:()=>now,policy:{startupMs:0,maxLeaseMs:100,idleConfirmationMs:10}});
   c.begin('x','ranking');now=200;expect(c.snapshot().heavy).toBe(0);c.close();
 });
 it('never forces deferred writes during heavy work, even under pressure',()=>{
   expect(planWorkerTask({now:2000,oldestAt:0,pending:100,workload:{mode:'busy'}}).kind).toBe('wait');
   expect(planWorkerTask({now:30000,oldestAt:0,pending:500,workload:{mode:'busy'}})).toEqual({kind:'wait',delay:null});
   expect(planWorkerTask({now:3600000,oldestAt:0,pending:500,workload:{mode:'idle',hidden:true}})).toEqual({kind:'wait',delay:null});
   expect(planWorkerTask({now:2000,oldestAt:0,pending:100,workload:{mode:'idle'}})).toMatchObject({kind:'persist',count:20});
 });
 it('does not run maintenance during heavy or hidden work',()=>{
   expect(planWorkerTask({now:0,maintenanceDue:true,workload:{mode:'busy'}}).kind).toBe('wait');
   expect(planWorkerTask({now:0,maintenanceDue:true,workload:{mode:'idle',hidden:true}}).kind).toBe('wait');
   expect(planWorkerTask({now:0,maintenanceDue:true,workload:{mode:'idle'}}).kind).toBe('maintenance');
 });
 it('retains urgent incident evidence preferentially under pressure',()=>{
   const q=[];enqueueJournal(q,[{sequence:1,outcome:'failed'},{sequence:2,outcome:'success'}],0,2);
   const lost=enqueueJournal(q,[{sequence:3,outcome:'success'}],1,2);
   expect(lost.map(x=>x.sequence)).toEqual([2]);expect(q.map(x=>x.event.sequence)).toEqual([1,3]);
 });
 it('coalesces user interaction and handles hidden-tab signals',()=>{
   let now=6000;const c=createActivityCoordinator({clock:()=>now,policy:{startupMs:0,idleConfirmationMs:0}});
   const listen=vi.fn();const unsub=c.subscribe(listen);
   c.interaction();expect(c.snapshot().mode).toBe('busy');c.setHidden(true);expect(c.snapshot().hidden).toBe(true);
   now+=1200;expect(c.snapshot().mode).toBe('idle');unsub();c.close();
 });
});

it('bounds urgent projection bursts while keeping normal updates coalesced',()=>{
 expect(projectionDelay(1000,900,true)).toBe(150);
 expect(projectionDelay(1000,900,false)).toBe(1900);
 expect(projectionDelay(1200,900,true)).toBe(0);
 expect(projectionDelay(3000,900,false)).toBe(0);
});

it('revokes an idle grant immediately on busy/hidden transitions and never revives an old generation',()=>{
 let now=0;const g=createIdleGrantController({clock:()=>now,grantMs:8});
 expect(g.claim()).toBeNull();g.update({mode:'idle'});const first=g.claim();expect(g.valid(first)).toBe(true);
 g.update({mode:'busy'});expect(g.valid(first)).toBe(false);g.update({mode:'idle'});expect(g.valid(first)).toBe(false);
 const second=g.claim();now=8;expect(g.valid(second)).toBe(false);const third=g.claim();g.update({mode:'idle',hidden:true});expect(g.valid(third)).toBe(false);
});

it('explicit startup and real content ownership survive elapsed time until released',()=>{
 let now=0;const c=createActivityCoordinator({clock:()=>now,explicitStartup:true,policy:{idleConfirmationMs:10,maxLeaseMs:100}});
 now=1000000;expect(c.snapshot().mode).toBe('startup');const a=c.begin('same','content-readiness'),b=c.begin('same','content-readiness');c.markStartupSettled();
 now+=1000000;expect(c.snapshot()).toMatchObject({mode:'busy',heavy:2});a();expect(c.snapshot().heavy).toBe(1);b();now+=11;
 const s=c.snapshot();expect(s.mode).toBe('idle');expect(s.cpuAvailable).toBe(false);expect(c.confirmIdle(s.opportunityGeneration)).toBe(true);expect(c.snapshot().cpuAvailable).toBe(true);c.close();
});
it('separates network contention and rejects stale browser opportunity',()=>{
 let now=0;const c=createActivityCoordinator({clock:()=>now,explicitStartup:true,policy:{idleConfirmationMs:0}});c.markStartupSettled();
 const first=c.snapshot().opportunityGeneration;expect(c.confirmIdle(first)).toBe(true);const net=c.begin('provider','acquisition');expect(c.snapshot()).toMatchObject({cpuAvailable:false,networkAvailable:false});
 const parse=c.begin('parse','parse');expect(c.snapshot().cpuAvailable).toBe(false);parse();expect(c.confirmIdle(first)).toBe(false);expect(c.confirmIdle(c.snapshot().opportunityGeneration)).toBe(true);net();expect(c.snapshot()).toMatchObject({cpuAvailable:true,networkAvailable:true});c.close();
});
it('waits for a browser-confirmed idle opportunity and cancels it on interaction',()=>{
 let now=0,next=0;const callbacks=new Map();const listeners=new Map();
 const win={requestIdleCallback:cb=>{callbacks.set(++next,cb);return next;},cancelIdleCallback:id=>callbacks.delete(id),addEventListener:(name,cb)=>listeners.set(name,cb),removeEventListener:name=>listeners.delete(name)};
 const doc={hidden:false,addEventListener:()=>{},removeEventListener:()=>{}};
 const c=createActivityCoordinator({clock:()=>now,explicitStartup:true,policy:{idleConfirmationMs:0,interactionQuietMs:1000}});
 const cleanup=attachBrowserActivity(c,{win,doc,Observer:null});c.markStartupSettled();expect(callbacks.size).toBe(1);expect(c.snapshot().cpuAvailable).toBe(false);
 const callback=[...callbacks.values()][0];listeners.get('pointerdown')();expect(callbacks.size).toBe(0);callback({timeRemaining:()=>10});expect(c.snapshot().cpuAvailable).toBe(false);
 cleanup();c.close();
});
it('does not treat mode idle alone as an execution opportunity',()=>{
 expect(planWorkerTask({pending:20,workload:{mode:'idle',cpuAvailable:false}})).toEqual({kind:'wait',delay:null});
 expect(planWorkerTask({pending:20,workload:{mode:'idle',cpuAvailable:true}}).kind).toBe('persist');
});
