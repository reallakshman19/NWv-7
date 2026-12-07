import {describe,it,expect} from 'vitest';
import {snapshotObservation,expandObservation} from './compactObservation.js';
import {normalizeReceipt} from './contracts.js';
import {createMemoryMailbox} from './memoryMailbox.js';
import {isUrgent} from './workerScheduler.js';
const id={sessionId:'session-1',sequence:1,eventId:'session-1-1',observedAt:1760000000000};
describe('compact producer boundary',()=>{
 it('preserves canonical receipt fields including zero, timestamps, flags and metrics',()=>{
  const raw={moduleId:'market',operation:'quote',scopeId:'custom-1',traceId:'trace-1',runId:'run-1',spanId:'span-1',stage:'render',outcome:'partial',usable:false,coverage:'full',delivery:'retained',producerTimestamp:'2026-12-04T00:00:00+05:30',sourceObservedAt:1760000000000,producerClockGranularity:'day',producerClockLabel:'2026-12-04',marketClockPolicy:'dated-fx',marketState:'HISTORICAL',reportedFailures:0,durationMs:0,reasonCodes:['REC-06','REC-06'],metrics:{outputCount:0,visibleCount:2},payloadHash:'abcd1234'};
  expect(expandObservation(snapshotObservation(raw,id))).toEqual(normalizeReceipt(raw,id));
 });
 it('snapshots caller-owned arrays and metrics and excludes unknown payloads',()=>{
  const raw={moduleId:'news',reasonCodes:['FEED-01'],metrics:{inputCount:3,privateValue:100},url:'https://secret',holdings:[123],scopeId:'private value'};
  const compact=snapshotObservation(raw,id);raw.reasonCodes[0]='FEED-02';raw.metrics.inputCount=999;
  expect(compact).not.toHaveProperty('url');expect(compact).not.toHaveProperty('holdings');
  expect(compact).not.toHaveProperty('scopeId');expect(compact.metrics).toEqual({inputCount:3});
  expect(expandObservation(compact).reasonCodes).toEqual(['FEED-01']);
 });
 it('retains canonical legacy input unchanged',()=>{const canonical=normalizeReceipt({},id);expect(expandObservation(canonical)).toBe(canonical);});
});
describe('bounded ordered ingress',()=>{
 it('evicts routine events first without reordering retained observations',()=>{
  const q=createMemoryMailbox({capacity:3,isUrgent});
  q.push({sequence:1,outcome:'failed'});q.push({sequence:2,outcome:'success'});q.push({sequence:3,outcome:'failed'});
  expect(q.push({sequence:4,outcome:'success'}).sequence).toBe(2);
  expect(q.hasUrgent).toBe(true);expect(q.take(2).map(x=>x.sequence)).toEqual([1,3]);expect(q.hasUrgent).toBe(false);expect(q.take(2).map(x=>x.sequence)).toEqual([4]);
 });
 it('rejects routine arrivals when full of urgent observations and declares urgent eviction',()=>{
  const q=createMemoryMailbox({capacity:2,isUrgent});q.push({sequence:1,usable:false});q.push({sequence:2,outcome:'failed'});
  expect(q.push({sequence:3}).sequence).toBe(3);expect(q.push({sequence:4,usable:false}).sequence).toBe(1);
  expect(q.take(9).map(x=>x.sequence)).toEqual([2,4]);expect(q.length).toBe(0);
 });
 it('keeps exact capacity across sustained enqueue and drain',()=>{
  const q=createMemoryMailbox({capacity:256,isUrgent});let lost=0,drained=0;
  for(let i=0;i<10000;i++){if(q.push({sequence:i,outcome:i%13?'success':'failed'}))lost++;if(i%17===0)drained+=q.take(4).length;expect(q.length).toBeLessThanOrEqual(256);}
  drained+=q.take(256).length;expect(lost+drained).toBe(10000);q.clear();expect(q.hasUrgent).toBe(false);
 });
});
