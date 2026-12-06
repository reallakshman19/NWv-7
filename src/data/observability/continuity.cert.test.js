import {describe,it,expect} from 'vitest';
import {checkpointRows,mergeHistoricalCheckpoint,historicalIncidents} from './continuity.js';
import {applyReceipt,getProjection} from './projection.js';
import {normalizeReceipt} from './contracts.js';
const now=Date.now();
const e=(session,n,outcome,usable)=>normalizeReceipt({moduleId:'sections',operation:'rss-feed',scopeId:'world',providerId:'feed-0',outcome,usable,spanId:'span-'+session+n},{sessionId:session,sequence:n,eventId:session+n,observedAt:now+n});
describe('durable incident continuity',()=>{
 it('reuses incident identity after restart; prior state is not published as current',()=>{
 const old=checkpointRows([], [e('old',1,'failed',false)],now);
 const states=new Map(),next=e('new',2,'failed',false);
 expect(getProjection(states,now).operations).toEqual([]);
 applyReceipt(states,next);expect(mergeHistoricalCheckpoint(states,old,[next])).toBe(true);
 const row=[...states.values()][0];expect(row.state.incident.id).toBe(old[0].state.incident.id);expect(row.state.consecutiveFailures).toBe(2);
 expect(historicalIncidents(old)[0].historical).toBe(true);
 });
 it('does not resurrect an old busy span or unreobserved source',()=>{const old=checkpointRows([], [e('old',1,'failed',false)],now);const s=new Map();mergeHistoricalCheckpoint(s,old,[]);expect(s.size).toBe(0);expect(old[0].state.activeSpans).toEqual([]);});
 it('tracks recovery across sessions',()=>{const old=checkpointRows([], [e('old',1,'failed',false)],now);const next=checkpointRows(old,[e('new',2,'success',true)],now);expect(next[0].state.incident).toMatchObject({id:old[0].state.incident.id,state:'recovered'});});
});
