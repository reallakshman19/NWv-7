import {describe,it,expect} from 'vitest';
import {normalizeReceipt} from './contracts.js';
import {applyReceipt,getProjection} from './projection.js';
import {weatherDeliveryReceipt} from './weatherDelivery.js';
const now=Date.parse('2026-12-08T18:00:00Z');
const e=(n,raw)=>normalizeReceipt({moduleId:'weather',operation:'city-output',scopeId:'muscat',outcome:'success',usable:true,producerTimestamp:now,...raw},{sessionId:'test',sequence:n,eventId:'e'+n,observedAt:now+n});
describe('actual scoped consumer output',()=>{
 it('retained forecast preserves service despite failed acquisition',()=>{const s=new Map();applyReceipt(s,e(1,{outcome:'failed',usable:false}));applyReceipt(s,e(2,{operation:'city-delivery',...weatherDeliveryReceipt({current:{temperature:20},producerTimestamp:now,sourceMode:'cache',isStale:true})}));const p=getProjection(s,now+3);expect(p.scopes['weather|muscat'].severity).toBe('degraded');expect(p.operations.find(x=>x.operation==='city-output').severity).toBe('critical');});
 it('new verified FX rate supersedes older expired cache',()=>{const s=new Map(),fx={moduleId:'market',scopeId:'FX:USD:INR',marketClockPolicy:'ecb-day'};applyReceipt(s,e(1,{...fx,operation:'fx-cache-output',producerClockLabel:'2026-12-04',outcome:'partial',usable:false}));applyReceipt(s,e(2,{...fx,operation:'fx-reference',producerClockLabel:'2026-12-08'}));expect(getProjection(s,now+3).scopes['market|FX:USD:INR'].severity).toBe('healthy');});
 it('new valid FX cache does not erase acquisition failure',()=>{const s=new Map(),fx={moduleId:'market',scopeId:'FX:USD:INR',marketClockPolicy:'ecb-day'};applyReceipt(s,e(1,{...fx,operation:'fx-reference',outcome:'failed',usable:false}));applyReceipt(s,e(2,{...fx,operation:'fx-cache-output',producerClockLabel:'2026-12-08',delivery:'cache'}));expect(getProjection(s,now+3).scopes['market|FX:USD:INR'].severity).toBe('degraded');});
});
