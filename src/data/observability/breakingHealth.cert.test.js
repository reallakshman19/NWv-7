import {describe,it,expect} from 'vitest';
import {applyReceipt,getProjection} from './projection.js';
import {normalizeReceipt} from './contracts.js';
const now=1780000000000;
const receipt=(seq,raw)=>normalizeReceipt({moduleId:'breaking',operation:'snapshot-acquisition',stage:'acquisition',spanId:'s'+seq,runId:'r'+seq,traceId:'r'+seq,...raw},{sessionId:'session',sequence:seq,eventId:'e'+seq,observedAt:now+seq});
describe('Breaking News health ownership',()=>{
 it('healthy empty is not a dead producer and render receipt cannot change acquisition health',()=>{
  const states=new Map();applyReceipt(states,receipt(1,{outcome:'empty',usable:true,coverage:'full',delivery:'primary',producerTimestamp:now,reasonCodes:['DATA-14']}));
  applyReceipt(states,receipt(2,{operation:'banner-render',stage:'render',outcome:'empty',usable:true,coverage:'full',delivery:'primary'}));
  expect(getProjection(states,now+2).modules.breaking.severity).toBe('healthy');
 });
 it('stale producer remains an incident independently of render or other modules',()=>{
  const states=new Map();applyReceipt(states,receipt(1,{outcome:'failed',usable:false,producerTimestamp:now-4*3600000,reasonCodes:['FRESH-02']}));
  applyReceipt(states,receipt(2,{operation:'banner-render',stage:'render',outcome:'success',usable:true,coverage:'full',delivery:'primary'}));
  expect(getProjection(states,now+2).pages.main.issues.some(row=>row.moduleId==='breaking'&&row.severity==='critical')).toBe(true);
 });
});

it('transport loss and recovery on the same producer epoch do not erase producer state',()=>{
 const states=new Map();
 applyReceipt(states,receipt(1,{outcome:'empty',usable:true,coverage:'full',delivery:'primary',producerTimestamp:now,sourceObservedAt:now}));
 applyReceipt(states,receipt(2,{operation:'snapshot-delivery',outcome:'failed',usable:false,reasonCodes:['FEED-01']}));
 expect(getProjection(states,now+2).modules.breaking.severity).toBe('critical');
 applyReceipt(states,receipt(3,{operation:'snapshot-delivery',outcome:'success',usable:true,coverage:'full',delivery:'primary'}));
 expect(getProjection(states,now+3).modules.breaking.severity).toBe('healthy');
 expect(getProjection(states,now+4*3600000).modules.breaking.severity).toBe('critical');
});
