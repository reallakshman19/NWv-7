import {describe,it,expect} from 'vitest';
import {refreshLaneReceipt,refreshAggregateReceipt} from './localOperations.js';
describe('manual refresh facts',()=>{
 it('does not treat unchanged data as failed refresh',()=>expect(refreshLaneReceipt('unchanged')).toMatchObject({outcome:'success',usable:true}));
 it('distinguishes unconfirmed and unavailable',()=>{expect(refreshLaneReceipt('unconfirmed').usable).toBeNull();expect(refreshLaneReceipt('unavailable').usable).toBe(false);});
 it('retains partial service without falsely confirming refresh',()=>expect(refreshAggregateReceipt({weather:'retained',market:'unconfirmed',world:'unavailable'})).toMatchObject({outcome:'partial',usable:true,coverage:'partial',metrics:{expectedCount:3,successfulCount:0,failedCount:1,skippedCount:1}}));
 it('does not classify unconfirmed-only result as proven failure',()=>expect(refreshAggregateReceipt({market:'unconfirmed'})).toMatchObject({outcome:'unknown',usable:null}));
});
