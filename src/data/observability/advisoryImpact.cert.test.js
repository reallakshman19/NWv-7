import {describe,it,expect} from 'vitest';
import {normalizeReceipt} from './contracts.js';
import {applyReceipt,getProjection} from './projection.js';
import {healthSignature} from './healthView.js';
const now=Date.parse('2026-12-08T18:00:00Z');
function e(n,raw){return normalizeReceipt({moduleId:'market',operation:'fx-reference',scopeId:'FX:USD:INR',outcome:'failed',usable:false,reasonCodes:['FEED-09'],...raw},{sessionId:'test',eventId:'e'+n,sequence:n,observedAt:now+n});}
describe('advisory evidence and diagnostic health',()=>{
 it('reports actual advisory failures before aggregate data, without inventing a critical outage',()=>{const states=new Map();applyReceipt(states,e(1,{}));const p=getProjection(states,now+2);expect(p.pages.markets.severity).toBe('degraded');expect(p.modules.market).toMatchObject({operation:'fx-reference',aggregateObserved:false,advisoryImpact:true});});
 it('does not mark page healthy solely because an optional source recovered',()=>{const states=new Map();applyReceipt(states,e(1,{}));applyReceipt(states,e(2,{outcome:'success',usable:true,reasonCodes:[]}));expect(getProjection(states,now+3).pages.markets.severity).toBe('unknown');});
 it('does not overwrite critical page severity or attribute worker loss to the feed',()=>{const p={pages:{main:{severity:'critical',condition:'FEED-01',activity:true,issues:[]}}};expect(healthSignature(p,'main','summary',{persistenceAvailable:false})).toBe('critical|FEED-01|1|0|OBS-03');});
 it('exposes unsupported worker even when there is no projection',()=>expect(healthSignature(null,'main','summary',{workerUnsupported:true})).toBe('unknown|FEED-14|0|0|OBS-02'));
});
