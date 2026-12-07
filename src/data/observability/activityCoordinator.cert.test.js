import {describe,it,expect,vi} from 'vitest';
import {createActivityCoordinator} from './activityCoordinator.js';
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
