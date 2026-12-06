import {describe,it,expect} from 'vitest';
import {envelopeReceipt} from './envelopeReceipt.js';
describe('actual envelope receipts',()=>{
it('does not invent a producer timestamp from fetch time',()=>expect(envelopeReceipt({ok:true,data:{},source:'snapshot',fetchedAt:1000})).toMatchObject({producerTimestamp:null,delivery:'unknown'}));
it('normal authority snapshot is primary not fallback',()=>expect(envelopeReceipt({ok:true,data:{authority:{fallback:false,fetchedAt:1000}},source:'snapshot',fallbackUsed:true})).toMatchObject({delivery:'primary',outcome:'success',producerTimestamp:1000}));
it('actual fallback remains partial',()=>expect(envelopeReceipt({ok:true,data:{authority:{fallback:true}},source:'snapshot'})).toMatchObject({delivery:'fallback',outcome:'partial'}));
it('does not mark missing data or an empty failed search healthy',()=>expect(envelopeReceipt({ok:false,data:null,freshness:'empty'})).toMatchObject({outcome:'failed',usable:false}));
});
