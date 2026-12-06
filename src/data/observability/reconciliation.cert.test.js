import {describe,it,expect} from 'vitest';
import {normalizeReceipt} from './contracts.js';
import {reduceLifecycle,projectLifecycle} from './lifecycle.js';
import {applyReceipt,getProjection} from './projection.js';
import {envelopeReceipt} from './envelopeReceipt.js';
const r=(n,extra={})=>normalizeReceipt({moduleId:'sections',operation:'dataset-load',stage:'acquisition',spanId:'s'+n,outcome:'success',usable:true,producerTimestamp:1000,...extra},{sessionId:'s',sequence:n,eventId:'e'+n,observedAt:1000+n});
describe('integrated severity reconciliation',()=>{
 it('does not inherit a previous producer clock or coverage from a different result',()=>{let s=reduceLifecycle(null,r(1,{coverage:'full'}));s=reduceLifecycle(s,r(2,{producerTimestamp:null}));expect(s.coverage).toBe('unknown');expect(projectLifecycle(s,'sections',2000)).toMatchObject({severity:'unknown',condition:'FRESH-10'});});
 it('does not mark an unknown result healthy after a previous success',()=>{let s=reduceLifecycle(null,r(1));s=reduceLifecycle(s,r(2,{outcome:'unknown',usable:null}));expect(projectLifecycle(s,'sections',2000).severity).toBe('unknown');});
 it('fallback remains an incident until actual primary recovery',()=>{let s=reduceLifecycle(null,r(1,{outcome:'failed',usable:false}));s=reduceLifecycle(s,r(2,{delivery:'fallback',coverage:'full'}));expect(projectLifecycle(s,'sections',2000).severity).toBe('degraded');expect(s.incident.state).toBe('active');s=reduceLifecycle(s,r(3,{delivery:'primary',coverage:'full'}));expect(s.incident.state).toBe('recovered');});
 it('retained data with a failed acquisition remains degraded',()=>{const receipt=envelopeReceipt({ok:false,source:'cache',data:{items:[1]},freshness:'stale',producerTimestamp:1000});expect(receipt).toMatchObject({outcome:'partial',usable:true,delivery:'retained'});expect(projectLifecycle(reduceLifecycle(null,r(1,receipt)),'sections',2000).severity).toBe('degraded');});
 it('route render failure affects its own page but not unrelated routes',()=>{const states=new Map();applyReceipt(states,r(1,{moduleId:'application',operation:'route-render',scopeId:'weather',stage:'render',outcome:'failed',usable:false,reasonCodes:['APP-02']}));expect(getProjection(states,2000).pages.weather.severity).toBe('critical');expect(getProjection(states,2000).pages.main.severity).not.toBe('critical');applyReceipt(states,r(2,{moduleId:'application',operation:'route-render',scopeId:'weather',stage:'render'}));expect(getProjection(states,2000).pages.weather.severity).toBe('unknown');});
});
