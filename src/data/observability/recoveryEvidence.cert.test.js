import {describe,it,expect} from 'vitest';
import {normalizeReceipt} from './contracts.js';
import {reduceLifecycle,projectLifecycle} from './lifecycle.js';
import {applyReceipt,getProjection} from './projection.js';
const now=Date.parse('2026-12-08T18:00:00Z');
const e=(n,raw={})=>normalizeReceipt({moduleId:'main',operation:'page-projection',stage:'render',spanId:'s'+n,producerTimestamp:now,coverage:'full',outcome:'success',usable:true,...raw},{sessionId:'test',sequence:n,eventId:'e'+n,observedAt:now+n});
describe('current-data recovery evidence',()=>{
 it.each([null,now+600000,now-13*3600000])('does not close incident with an unverified or stale clock %s',producerTimestamp=>{let s=reduceLifecycle(null,e(1,{outcome:'failed',usable:false}));s=reduceLifecycle(s,e(2,{producerTimestamp}));expect(s.incident.state).toBe('active');expect(projectLifecycle(s,'main',now+3).severity).not.toBe('healthy');s=reduceLifecycle(s,e(3));expect(s.incident.state).toBe('recovered');});
 it('breaks a recovery streak on unknown outcome',()=>{const policy={recoverySuccessThreshold:2};let s=reduceLifecycle(null,e(1,{outcome:'failed',usable:false}),policy);s=reduceLifecycle(s,e(2),policy);s=reduceLifecycle(s,e(3,{outcome:'unknown',usable:null}),policy);s=reduceLifecycle(s,e(4),policy);expect(s.incident.state).toBe('active');s=reduceLifecycle(s,e(5),policy);expect(s.incident.state).toBe('recovered');});
 it('does not let expired activity mask freshness warning',()=>{let s=reduceLifecycle(null,e(1,{producerTimestamp:now-11.9*3600000}));s=reduceLifecycle(s,e(2,{outcome:'started'}));expect(projectLifecycle(s,'main',now+600000)).toMatchObject({severity:'degraded',condition:'FRESH-07',activity:false});});
 it('preserves valid empty condition',()=>expect(projectLifecycle(reduceLifecycle(null,e(1,{outcome:'empty'})),'main',now+2)).toMatchObject({severity:'healthy',condition:'DATA-14'}));
 it('does not close FX incident with an expired fixing or a missing date',()=>{const states=new Map();const fx={moduleId:'market',operation:'fx-reference',scopeId:'FX:USD:INR',marketClockPolicy:'ecb-day'};applyReceipt(states,e(1,{...fx,outcome:'failed',usable:false}));applyReceipt(states,e(2,{...fx,producerClockLabel:'2026-12-04'}));expect(getProjection(states,now+3).operations[0].incident.state).toBe('active');applyReceipt(states,e(3,{...fx,producerClockLabel:null}));expect(getProjection(states,now+4).operations[0].incident.state).toBe('active');applyReceipt(states,e(4,{...fx,producerClockLabel:'2026-12-08'}));expect(getProjection(states,now+5).operations[0].incident.state).toBe('recovered');});
});
