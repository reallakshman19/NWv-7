import {describe,it,expect} from 'vitest';
import {civicCoverageReceipt,civicSourceReceipts,normalizeRunReceipt} from './civicObservability.js';
import {normalizeReceipt} from '../../data/observability/contracts.js';
import {reduceLifecycle,projectLifecycle} from '../../data/observability/lifecycle.js';
const now=10000000;
const source=(state,extra={})=>({state,checkedAt:now-1000,refreshMinutes:60,documents:0,...extra});
const snapshot=(sourceStatus)=>({cityId:'muscat',fetchedAt:now,sourceStatus,items:[]});
describe('producer Civic observations',()=>{
 it('empty successful search is distinct from all sources failing',()=>{expect(civicCoverageReceipt(snapshot({a:source('empty')}),now)).toMatchObject({outcome:'success',usable:true,coverage:'full'});expect(civicCoverageReceipt(snapshot({a:source('unavailable')}),now)).toMatchObject({outcome:'failed',usable:false,coverage:'none'});});
 it('missing or stale source coverage is not green',()=>{expect(civicCoverageReceipt(snapshot({}),now).usable).toBeNull();expect(civicCoverageReceipt(snapshot({a:source('empty',{checkedAt:1})}),now).usable).toBeNull();});
 it('uses actual checked timestamps and reported failures, not download repetition',()=>{const raw=civicSourceReceipts(snapshot({a:source('unavailable',{failures:3,nextExpectedAt:now+1000})}),now)[0];const r=normalizeReceipt(raw,{sessionId:'s',sequence:1,eventId:'e1',observedAt:now});let s=reduceLifecycle(null,r,{importance:'optional'});s=reduceLifecycle(s,{...r,sequence:2,eventId:'e2',observedAt:now+5000});expect(s.consecutiveFailures).toBe(3);expect(projectLifecycle(s,'civic',now+5000,{importance:'optional',staleAfterMs:null,expiredAfterMs:null}).overdue).toBe(true);});
 it('does not preserve arbitrary producer fields',()=>{expect(normalizeRunReceipt({schemaVersion:1,runId:'civic-muscat-'+now,observedAt:now,checkedCount:4,query:'private'}, {id:'muscat'},now)).not.toHaveProperty('query');});
});
