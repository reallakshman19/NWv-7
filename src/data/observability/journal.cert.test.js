// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {makeSegment,verifySegment,canonical} from './journal.js';
import {normalizeReceipt} from './contracts.js';
const event=(n)=>normalizeReceipt({moduleId:'sections',operation:'acquire',outcome:'success'},{sessionId:'s',sequence:n,eventId:'e'+n,observedAt:1000+n});
describe('local journal segment integrity',()=>{
 it('canonical representation is independent of key order',()=>expect(canonical({b:1,a:2})).toBe(canonical({a:2,b:1})));
 it('links segments and detects modification',async()=>{const a=await makeSegment([event(1)],null,1000);const b=await makeSegment([event(2)],a,2000);expect(await verifySegment(a,null)).toBe(true);expect(await verifySegment(b,a.hash)).toBe(true);expect(await verifySegment({...b,events:[event(3)]},a.hash)).toBe(false);expect(await verifySegment(b,null)).toBe(false);});
 it('refuses mixed session segments',async()=>{await expect(makeSegment([event(1),{...event(2),sessionId:'other'}])).rejects.toThrow('MIXED_SESSIONS');});
});
