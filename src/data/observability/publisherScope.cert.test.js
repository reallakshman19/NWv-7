import {describe,it,expect} from 'vitest';
import {publisherDeliveryReceipt} from './newspaperDelivery.js';
import {normalizeReceipt} from './contracts.js';
import {applyReceipt,getProjection} from './projection.js';
import {normalizeSelection,scopedPageHealth} from './scopeSelection.js';
const now=Date.parse('2026-12-06T12:00:00Z');
const status={count:3,latestPublishedAt:now-3600000,acquiredAt:now-1000,route:'publisher'};
const e=(n,id,raw={})=>normalizeReceipt({moduleId:'newspaper',operation:'publisher-delivery',scopeId:id,stage:'render',spanId:'s'+n,...publisherDeliveryReceipt(status),...raw},{eventId:'e'+n,sessionId:'s',sequence:n,observedAt:now+n});
const selection=id=>normalizeSelection({filters:{newspaper:[id]}});
describe('accepted publisher scope',()=>{
 it('isolates selected publisher from missing sibling coverage',()=>{const s=new Map();applyReceipt(s,e(1,'THE_HINDU'));applyReceipt(s,e(2,'DINAMANI',publisherDeliveryReceipt(null)));const p=getProjection(s,now+3);expect(scopedPageHealth(p,'newspaper',selection('THE_HINDU')).severity).toBe('healthy');expect(scopedPageHealth(p,'newspaper',selection('DINAMANI')).severity).toBe('critical');expect(scopedPageHealth(p,'newspaper',selection('DAILY_THANTHI')).severity).toBe('unknown');});
 it('expires accepted publisher by original clock rather than display time',()=>{const s=new Map();applyReceipt(s,e(1,'THE_HINDU'));expect(getProjection(s,now+48*3600000).scopes['newspaper|THE_HINDU'].severity).toBe('critical');});
 it('distinguishes retained output and missing publication clock',()=>{expect(publisherDeliveryReceipt({...status,route:'retained'})).toMatchObject({outcome:'partial',delivery:'retained',usable:true});expect(publisherDeliveryReceipt({...status,latestPublishedAt:null}).producerTimestamp).toBeNull();});
 it('does not use unaccepted acquisition as live consumer evidence',()=>{const s=new Map();applyReceipt(s,e(1,'THE_HINDU',{operation:'publisher-output'}));expect(scopedPageHealth(getProjection(s,now+3),'newspaper',selection('THE_HINDU')).severity).toBe('unknown');});
});
