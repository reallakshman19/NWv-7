import {describe,it,expect} from 'vitest';
import {normalizeReceipt} from './contracts.js';
import {applyReceipt,getProjection} from './projection.js';
const now=Date.parse('2026-12-06T12:00:00Z');
const receipt=(n,moduleId,operation,extra)=>normalizeReceipt({moduleId,operation,stage:'storage',scopeId:'default',outcome:'failed',usable:false,...extra},{sessionId:'s',sequence:n,eventId:'e'+n,observedAt:now+n});
describe('operation impact',()=>{
 it('does not label saved preference write failure a dead feed',()=>{const states=new Map();applyReceipt(states,receipt(1,'settings','preferences-write',{reasonCodes:['STORE-03']}));expect(getProjection(states,now+10).modules.settings).toMatchObject({severity:'major',condition:'STORE-03'});});
 it('preserves critical inaccessible saved planner data',()=>{const states=new Map();applyReceipt(states,receipt(1,'planner','plan-read',{reasonCodes:['STORE-01']}));expect(getProjection(states,now+10).modules.planner).toMatchObject({severity:'critical',condition:'STORE-01'});});
 it('cache success cannot clear original FX acquisition incident',()=>{const states=new Map();applyReceipt(states,receipt(1,'market','fx-reference',{scopeId:'FX:USD:INR',reasonCodes:['FEED-09']}));applyReceipt(states,receipt(2,'market','fx-cache-output',{scopeId:'FX:USD:INR',outcome:'success',usable:true,marketClockPolicy:'ecb-day',producerClockLabel:'2026-12-04'}));const rows=getProjection(states,now+10).operations;expect(rows.find(r=>r.operation==='fx-reference').incident.state).toBe('active');expect(rows.find(r=>r.operation==='fx-cache-output').marketFreshness).toBe('current');});
});
