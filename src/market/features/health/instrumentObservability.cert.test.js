import {describe,it,expect} from 'vitest';
import {fundScope,equityScope,quoteObservationReceipt,fundNavReceipt} from './instrumentObservability.js';
describe('instrument diagnostic privacy and delivery',()=>{
it('keeps private fund and equity identifiers out of receipts',()=>{const fund=fundScope('119551'),equity=equityScope('NSE:RELIANCE');expect(fund).toBeTruthy();expect(fund).not.toContain('119551');expect(fundScope('119551')).toBe(fund);expect(fundScope('119551',true)).not.toBe(fund);expect(equity).not.toContain('RELIANCE');});
it('does not manufacture a quote or a clock from hosted reference',()=>expect(quoteObservationReceipt(null)).toEqual({outcome:'unknown',usable:null,reasonCodes:['DATA-13']}));
it('uses source timestamp and excludes numeric price from diagnostics',()=>{const r=quoteObservationReceipt({value:200,observedAt:'2026-12-06T10:00:00Z',status:'Stale cached quote'});expect(r).toMatchObject({outcome:'partial',delivery:'retained',producerTimestamp:'2026-12-06T10:00:00Z'});expect(r).not.toHaveProperty('value');});
it('distinguishes failed lookup from unobserved NAV',()=>{expect(fundNavReceipt('119551',null,'error')).toMatchObject({outcome:'failed',usable:false});expect(fundNavReceipt('119551',null,'idle')).toMatchObject({outcome:'unknown',usable:null});});
});
