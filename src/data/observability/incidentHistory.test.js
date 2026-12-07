import {describe,it,expect} from 'vitest';
import {createIncidentHistory} from './incidentHistory.js';
import {createWorkerRoster} from './workerRoster.js';
import {applyReceipt,projectOperation,operationKey} from './projection.js';
import {normalizeReceipt} from './contracts.js';
import {createSessionHistory} from './sessionHistory.js';
const t=1796632596742;
function receipt(n,outcome,scopeId='default',extra={}){
 return normalizeReceipt({moduleId:'sections',operation:'dataset-load',scopeId,outcome,usable:outcome==='success',coverage:outcome==='success'?'full':'none',delivery:'primary',producerTimestamp:t+n,spanId:'span-'+n,...extra},{sessionId:'s',eventId:'e'+n,sequence:n,observedAt:t+n});
}
describe('bounded observed incident history',()=>{
 it('keeps recovered episode and links recurrence to original identity',()=>{
  const states=new Map(),h=createIncidentHistory(),one=receipt(1,'failed');applyReceipt(states,one);applyReceipt(states,receipt(2,'success'));
  h.record(projectOperation(states.get(operationKey(one)),t+2),'recovered',t+2);
  applyReceipt(states,receipt(3,'failed'));const active=states.get(operationKey(one)).state.incident;
  expect(active).toMatchObject({id:'inc-e3',previousIncidentId:'inc-e1',lineageId:'inc-e1',recurrence:1,state:'active'});
  expect(h.summary().rows[0]).toMatchObject({incident:{id:'inc-e1',state:'recovered'},disposition:'recovered'});
 });
 it('retirement keeps distinct membership episodes without calling them recovery',()=>{
  let now=t+10;const states=new Map(),roster=createWorkerRoster(()=>now),h=createIncidentHistory();
  const slot='custom-topic-a',e=n=>receipt(n,'failed',slot,{moduleId:'following',operation:'topic-lookup'});
  const retire=()=>roster.update({following:{ids:[],cutoffs:{}}},states,row=>h.record(row,'retired',now));
  applyReceipt(states,e(1));retire();roster.update({following:{ids:[slot],cutoffs:{[slot]:t+20}}},states);
  expect(roster.accepts(e(2))).toBe(false);applyReceipt(states,e(21));now=t+30;retire();
  expect(roster.summary().recent).toHaveLength(2);expect(new Set(roster.summary().recent.map(x=>x.key)).size).toBe(2);
  expect(h.summary().rows.map(x=>x.disposition)).toEqual(['retired','retired']);expect(h.summary().rows.every(x=>x.incident.state==='active')).toBe(true);
 });
 it('counts eviction of closed summaries independently of retained receipts',()=>{
  const h=createIncidentHistory(1);h.record({key:'a',incident:{id:'a',state:'active'}},'retired',t);h.record({key:'b',incident:{id:'b',state:'recovered'}},'recovered',t+1);
  expect(h.summary()).toMatchObject({evicted:1,limit:1});expect(h.summary().rows[0].incident.id).toBe('b');
 });
 it('does not retain a duplicate previously acknowledged receipt',()=>{
  const h=createSessionHistory(),e=receipt(1,'failed');h.append(e);h.acknowledge([e.eventId],'hash');h.append(e);expect(h.status()).toMatchObject({retained:0,uploaded:1});
 });
});
