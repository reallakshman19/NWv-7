import {describe,it,expect} from 'vitest';
import {createProjectionCache} from './projectionCache.js';
import {applyReceipt,getProjection,aggregateScopedRows} from './projection.js';
import {normalizeReceipt} from './contracts.js';
import {createEmergencyHealth} from './emergencyHealth.js';
import {selectProjectionWork,needsFastProjection} from './projectionWork.js';
const base=Date.parse('2026-12-07T10:00:00Z');
describe('incremental production projection',()=>{
 it('reuses unchanged rows while matching canonical projection across real clock transitions',()=>{
  let now=base,seq=0;const states=new Map(),cache=createProjectionCache({clock:()=>now,monotonic:()=>0});
  const add=extra=>applyReceipt(states,normalizeReceipt({moduleId:'weather',operation:'city-output',scopeId:'city',outcome:'success',usable:true,coverage:'full',delivery:'primary',producerTimestamp:base,...extra},{sessionId:'s',eventId:'e'+(++seq),sequence:seq,observedAt:now}));
  const parity=()=>expect(cache.project(states)).toEqual(getProjection(states,now));
  for(let i=0;i<120;i++)add({scopeId:'city-'+i});parity();
  now+=12345;parity();expect(cache.metrics()).toMatchObject({evaluations:120,reused:120});
  add({scopeId:'city-3',outcome:'failed',usable:false});parity();expect(cache.metrics().evaluations).toBe(121);
  now=base+4*3600000-1;parity();now++;parity();now=base+12*3600000;parity();
  states.delete(states.keys().next().value);parity();
  now=base;states.clear();add({producerTimestamp:base+300001});parity();now++;parity();
  states.clear();add({outcome:'started',spanId:'working',producerTimestamp:null});now+=120000;parity();
  states.clear();add({moduleId:'breaking',operation:'snapshot-delivery',producerTimestamp:null,nextExpectedAt:base+180000,sourceObservedAt:base});now=cache.nextDeadline(states,now);expect(Number.isFinite(now)).toBe(true);parity();
 });
 it('has no periodic deadline for an unclocked settled operation',()=>{
  const states=new Map();applyReceipt(states,normalizeReceipt({moduleId:'settings',operation:'route-render',outcome:'success',usable:true,coverage:'full',delivery:'primary'},{sessionId:'s',sequence:1,eventId:'e1',observedAt:base}));
  expect(createProjectionCache({clock:()=>base}).nextDeadline(states)).toBe(Infinity);
 });
 it('does not erase an independent instrument failure when NAV is healthy',()=>{
  const row=aggregateScopedRows([{operation:'fund-nav',severity:'healthy'},{operation:'fund-history',severity:'major',activity:true}],'market');
  expect(row.severity).toBe('major');expect(row.scopeIssues).toHaveLength(1);
 });
 it('coalesces urgency without postponing the first publication or hiding transitions',()=>{
  const pending={fast:true,force:false,due:250};expect(selectProjectionWork(pending,{fast:false,force:false,due:2000})).toBe(pending);
  expect(selectProjectionWork(pending,{fast:true,force:false,due:250})).toBe(pending);
  const bad={incident:{id:'i',state:'active'},phase:'suspect',usable:false,coverage:'none',reasonCodes:['FEED-01']};
  expect(needsFastProjection(bad,{...bad},{})).toBe(false);expect(needsFastProjection(bad,{...bad,phase:'unavailable'},{})).toBe(true);
 });
 it('retains latest emergency evidence without making repeated identical failures urgent',()=>{
  const h=createEmergencyHealth({clock:()=>base}),raw={moduleId:'sections',operation:'dataset-load',scopeId:'default',sessionId:'s',eventId:'e5',sequence:5,observedAt:base,spanId:'a',outcome:'failed',usable:false,reasonCodes:['FEED-01']};
  expect(h.observe(raw)).toBe(true);expect(h.observe({...raw,sequence:6,eventId:'e6'})).toBe(false);expect(h.snapshot().operations[0].lastSequence).toBe(6);
  const success={...raw,outcome:'success',usable:true,coverage:'full',delivery:'primary',producerTimestamp:base,reasonCodes:[]};
  expect(h.observe({...success,sequence:4})).toBe(false);expect(h.observe({...success,sequence:7})).toBe(true);
 });
});
