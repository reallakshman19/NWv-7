import {describe,it,expect} from 'vitest';
import {newspaperEditionReceipt,PAPER_SOURCES} from '../../services/newspaperEditionService.js';
describe('newspaper output receipt',()=>{
it('does not mark a partial publication fully healthy or use the newest acquisition time for all publishers',()=>{const now=Date.now();const sourceStatus={THE_HINDU:{count:2,acquiredAt:now,route:'publisher'},INDIAN_EXPRESS:{count:1,acquiredAt:now-3600000,route:'retained'}};expect(newspaperEditionReceipt({sourceStatus})).toMatchObject({usable:true,outcome:'partial',coverage:'partial',producerTimestamp:now-3600000,delivery:'retained',metrics:{expectedCount:4,successfulCount:2,failedCount:2,outputCount:3}});});
it('full publisher coverage uses actual oldest covered publication',()=>{const now=Date.now();const sourceStatus=Object.fromEntries(Object.keys(PAPER_SOURCES).map((id,i)=>[id,{count:1,acquiredAt:now-i*1000,route:'publisher'}]));expect(newspaperEditionReceipt({sourceStatus})).toMatchObject({outcome:'success',usable:true,coverage:'full',producerTimestamp:now-3000});});
});
