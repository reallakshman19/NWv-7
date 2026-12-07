import {describe,it,expect} from 'vitest';
import {createProjectionCache} from './projectionCache.js';
import {applyReceipt,getProjection} from './projection.js';
import {normalizeReceipt} from './contracts.js';
describe('resumable projection',()=>{
 it('matches canonical projection, invalidates updated rows, and removes retired rows',()=>{
  let now=Date.parse('2026-12-07T10:00:00Z');const states=new Map(),cache=createProjectionCache({clock:()=>now,monotonic:()=>0});
  for(let i=0;i<20;i++)applyReceipt(states,normalizeReceipt({moduleId:'weather',operation:'city-output',scopeId:'city-'+i,outcome:'success',usable:true,coverage:'full',producerTimestamp:now},{sessionId:'test',eventId:'e-'+i,sequence:i,observedAt:now}));
  const job=cache.createJob(states);expect(job.step(4,2)).toBe(false);while(!job.step(4,2)){/* bounded slices */}expect(job.result()).toEqual(getProjection(states,now));
  const key=states.keys().next().value;states.delete(key);expect(cache.project(states)).toEqual(getProjection(states,now));
  now+=13*3600000;expect(cache.project(states)).toEqual(getProjection(states,now));
 });
});
