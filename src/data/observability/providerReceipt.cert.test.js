import {describe,it,expect} from 'vitest';
import {httpReceipt,exceptionReceipt} from './providerReceipt.js';
import {normalizeReceipt} from './contracts.js';
import {applyReceipt,getProjection} from './projection.js';
describe('provider diagnostics',()=>{
it('classifies HTTP errors without interpreting an endpoint 410 as confirmed feed retirement',()=>{expect(httpReceipt(410).reasonCodes).toEqual(['FEED-17']);expect(httpReceipt(429).reasonCodes).toEqual(['FEED-08']);expect(httpReceipt(503).reasonCodes).toEqual(['FEED-04']);});
it('distinguishes intentional cancellation and timeout',()=>{expect(exceptionReceipt({name:'AbortError'}).outcome).toBe('cancelled');expect(exceptionReceipt({name:'TimeoutError'}).reasonCodes).toEqual(['FEED-10']);});
it('individual provider failure does not override a usable aggregate',()=>{const s=new Map();const e=(n,operation,outcome,usable)=>normalizeReceipt({moduleId:'weather',operation,outcome,usable,producerTimestamp:1000},{sessionId:'s',sequence:n,eventId:'e'+n,observedAt:1000+n});applyReceipt(s,e(1,'provider-transport','failed',false));applyReceipt(s,e(2,'city-output','success',true));expect(getProjection(s,2000).modules.weather.severity).toBe('healthy');expect(getProjection(s,2000).operations.some(x=>x.diagnosticOnly&&x.severity==='degraded')).toBe(true);});
});
