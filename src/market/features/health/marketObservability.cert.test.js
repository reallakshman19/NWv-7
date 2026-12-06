import {describe,it,expect} from 'vitest';
import {marketReceiptObservation} from './marketObservability.js';
describe('Market receipt bridge',()=>{
it('keeps date granularity and does not synthesize freshness',()=>{const r=marketReceiptObservation({sourceId:'ecb',state:'HISTORICAL',validity:'VALID',checkedAt:'2026-12-06T00:00:00Z',providerAsOf:'2026-12-04',providerClockGranularity:'day'});expect(r).toMatchObject({outcome:'success',producerTimestamp:null,producerClockLabel:'2026-12-04',marketState:'HISTORICAL'});});
it('keeps failed and unverified separate',()=>{expect(marketReceiptObservation({sourceId:'ecb',state:'FAILED',checkedAt:'2026-12-06T00:00:00Z',transportStatus:429})).toMatchObject({outcome:'failed',reasonCodes:['FEED-08']});expect(marketReceiptObservation({sourceId:'ecb',state:'UNVERIFIED',checkedAt:'2026-12-06T00:00:00Z'}).usable).toBeNull();});
});
