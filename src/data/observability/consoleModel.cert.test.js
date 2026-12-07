import {describe,it,expect} from 'vitest';
import {makeConsoleModel,filterOperations,compareRuns,traceEvents,scopeLabel,incidentList} from './consoleModel.js';
import {setScopeLabel} from './scopeLabels.js';
describe('operations console model',()=>{
 it('uses page dependencies and deduplicates incidents rather than inflating counts',()=>{
  const a={key:'a',moduleId:'sections',operation:'dataset-load',severity:'critical',incident:{id:'same'}},b={...a,key:'b',moduleId:'main'},c={key:'c',moduleId:'market',severity:'major'};
  const p={operations:[c,b,a],modules:{sections:a,main:b,market:c},pages:{main:{dependencies:[a,b],issues:[a,b]}}};
  const m=makeConsoleModel(p,'main',null,{},'page');expect(m.issues).toHaveLength(1);expect(m.counts.critical).toBe(1);expect(m.rows.map(x=>x.moduleId)).not.toContain('market');
  expect(makeConsoleModel(p,'main',null,{},'all').counts.major).toBe(1);
 });
 it('uses local labels only for display and sorts without changing source rows',()=>{
  const row={moduleId:'market',scopeId:'custom-fund-1',operation:'fund-nav',severity:'degraded'};
  setScopeLabel('market',row.scopeId,'Fund 123');expect(scopeLabel(row)).toBe('Fund 123');expect(filterOperations([row],{query:'Fund 123'})).toEqual([row]);expect(row.scopeId).toBe('custom-fund-1');
 });
 it('deduplicates trace events and distinguishes missing metrics from zero',()=>{
  const a={eventId:'a',observedAt:2,sequence:2,stage:'ranking',operation:'rank',outcome:'success',metrics:{inputCount:3}},b={...a,eventId:'b',observedAt:1,sequence:1,metrics:{outputCount:0}};
  expect(traceEvents({rows:[{events:[a,b,a]}]}).map(x=>x.eventId)).toEqual(['b','a']);
  expect(compareRuns([a],[b]).find(x=>x.key==='rank / outputCount')).toMatchObject({a:null,b:0,delta:null});
 });
});
it('does not substitute healthy global scope for unknown selected scope',()=>{
 const global={moduleId:'weather',severity:'healthy',scopeId:'other'},selected={moduleId:'weather',severity:'unknown',scopeId:'selected'};
 const p={modules:{weather:global},pages:{weather:{dependencies:[selected],issues:[]}},operations:[]};
 expect(makeConsoleModel(p,'weather',null,{},'page').modules.find(x=>x.moduleId==='weather').severity).toBe('unknown');
});

it('counts the unobserved worker on its dedicated page instead of showing misleading all-zero coverage',()=>{const model=makeConsoleModel(null,'data-health',null,{},'page');expect(model.counts.unknown).toBe(1);expect(model.modules.map(x=>x.moduleId)).toEqual(['diagnostics']);});

it('keeps every bounded closed episode searchable, including retired scope and recurrent history',()=>{
 const archive=Array.from({length:70},(_,i)=>({key:'a'+i,moduleId:'sections',operation:'dataset-load',severity:'major',historical:true,disposition:i%2?'retired':'recovered',incident:{id:'i'+i,state:i%2?'active':'recovered'},lastResultAt:i}));
 const p={historicalIncidents:archive},live={...archive[0],historical:false,severity:'healthy'},model={rows:[live],modules:[{moduleId:'sections'}]};
 expect(incidentList(model,p,{filter:'all'})).toHaveLength(70);
 expect(incidentList(model,p,{filter:'recovered'})).toHaveLength(35);
 expect(incidentList({...model,rows:[]},p,{scope:'retired',filter:'all'})).toHaveLength(35);
 expect(incidentList(model,p,{filter:'all'}).find(x=>x.incident.id==='i0').historical).toBe(false);
});
