import {describe,it,expect} from 'vitest';
import {evaluateMarketClock} from './marketClock.js';
import {fxOutputReceipt,fxScope} from '../../market/features/health/fxObservability.js';
describe('dated FX diagnostic policy',()=>{
it('does not treat a normal weekend as a missed ECB fixing',()=>expect(evaluateMarketClock('ecb-day','2026-12-04',Date.parse('2026-12-06T12:00:00Z'))).toMatchObject({freshness:'current',missedExpectedFixings:0}));
it('reports one missed fixing and then historical expiry',()=>{expect(evaluateMarketClock('ecb-day','2026-12-04',Date.parse('2026-12-07T18:00:00Z'))).toMatchObject({severity:'degraded',missedExpectedFixings:1});expect(evaluateMarketClock('ecb-day','2026-12-04',Date.parse('2026-12-08T18:00:00Z'))).toMatchObject({severity:'major',missedExpectedFixings:2});});
it('uses a public configured pair only',()=>{expect(fxScope('USD','INR')).toBe('FX:USD:INR');expect(fxScope('private','INR')).toBeNull();});
it('does not invent a clock for unavailable rates',()=>expect(fxOutputReceipt(null)).toMatchObject({outcome:'unknown',usable:null}));
});
