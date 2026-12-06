import {describe,it,expect,vi} from 'vitest';
import {createWorkerRoster,RETIRED_PREVIEW_LIMIT} from './workerRoster.js';
import {applyReceipt} from './projection.js';
import {normalizeReceipt} from './contracts.js';
import {createDispatch} from './dispatch.js';
import {makeHistoryIndex,matchingEventIds,normalizeHistoryQuery} from './historyIndex.js';
const e=(n,scopeId,extra={})=>normalizeReceipt({moduleId:'following',operation:'topic-lookup',scopeId,outcome:'failed',usable:false,spanId:'s'+n,traceId:'t'+n,...extra},{eventId:'e'+n,sequence:n,sessionId:'s',observedAt:1000+n});
describe('worker roster lifetime',()=>{
 it('reclaims removed active incidents, retains bounded historical summary and excludes late results',()=>{const states=new Map(),roster=createWorkerRoster(()=>3000);applyReceipt(states,e(1,'custom-topic-a'));applyReceipt(states,e(2,'custom-topic-b'));expect(roster.update({following:{ids:['custom-topic-b'],cutoffs:{}}},states)).toBe(1);expect(states.size).toBe(1);expect(roster.summary().recent[0]).toMatchObject({scopeId:'custom-topic-a',historical:true,incident:{state:'active'}});expect(roster.accepts(e(3,'custom-topic-a'))).toBe(false);});
 it('reactivation excludes old in-flight acquisition but accepts new one',()=>{const roster=createWorkerRoster(),states=new Map();roster.update({following:{ids:['custom-topic-a'],cutoffs:{'custom-topic-a':2000}}},states);expect(roster.accepts(e(2000,'custom-topic-a',{startedAt:1500}))).toBe(false);expect(roster.accepts(e(2001,'custom-topic-a',{startedAt:2001}))).toBe(true);});
 it('keeps the retirement preview bounded',()=>{const states=new Map(),roster=createWorkerRoster();for(let i=1;i<=40;i++)applyReceipt(states,e(i,'custom-topic-'+i));roster.update({following:{ids:[],cutoffs:{}}},states);expect(states.size).toBe(0);expect(roster.summary()).toMatchObject({retiredCount:40,limit:RETIRED_PREVIEW_LIMIT});expect(roster.summary().recent).toHaveLength(RETIRED_PREVIEW_LIMIT);});
 it('replays roster before queued receipts without creating worker for settings changes',()=>{const w={postMessage:vi.fn(),terminate:vi.fn()},factory=vi.fn(()=>w),d=createDispatch({createWorker:factory});d.setRoster({following:{ids:[],cutoffs:{}}});expect(factory).not.toHaveBeenCalled();d.submit(e(1,'custom-topic-a'));d.flush();expect(w.postMessage.mock.calls.map(([x])=>x.type)).toEqual(['scope-roster','append']);d.close();});
 it('indexes exact compound scope without private topic name',()=>{const segment={id:'s:1',sessionId:'s',createdAt:2000,events:[e(1,'custom-topic-a'),e(2,'custom-topic-b')]};expect(makeHistoryIndex(segment).keys).toContainEqual(['scope','following|custom-topic-a',2000,'s:1']);expect(matchingEventIds(segment,normalizeHistoryQuery({dimension:'scope',value:'following|custom-topic-a'}))).toEqual(['e1']);});
});
