import {describe,it,expect} from 'vitest';
import {modelPayloadReceipt} from './weatherReceipt.js';
describe('advisory model payload assessment',()=>{
it('does not equate non-null JSON with usable forecast',()=>expect(modelPayloadReceipt({error:true})).toMatchObject({outcome:'failed',usable:false,coverage:'none'}));
it('distinguishes partial coverage from complete basic fields',()=>{expect(modelPayloadReceipt({current:{temperature_2m:31}})).toMatchObject({outcome:'partial',coverage:'partial'});expect(modelPayloadReceipt({current:{temperature_2m:31},hourly:{time:['2026-12-06T00:00'],temperature_2m:[30]}})).toMatchObject({outcome:'success',coverage:'full'});});
});
