import test from 'node:test';
import assert from 'node:assert/strict';
import {createCivicLoader,normalizeSnapshot,visibleNotices,selectCities,civicPlannerItem} from '../../src/features/civic/civicService.js';
const now=1796380000000,city={id:'muscat',name:'Muscat',timezone:'Asia/Muscat'},other={id:'chennai',name:'Chennai',timezone:'Asia/Kolkata'};
const row={id:'c1',cityId:'muscat',title:'Traffic diversions',url:'https://example.org/a',expiresAt:now+3600000,impactWindows:[],priority:2};
const snapshot={schemaVersion:1,cityId:'muscat',fetchedAt:now,items:[row,{...row,id:'foreign',cityId:'chennai'}]};
const response=raw=>new Response(JSON.stringify(raw),{headers:{'content-type':'application/json'}});
test('city scoping and expiry',()=>{
 const snap=normalizeSnapshot(snapshot,city);assert.equal(snap.items.length,1);assert.equal(visibleNotices(snap,now).length,1);assert.equal(visibleNotices(snap,row.expiresAt).length,0);assert.deepEqual(selectCities([city,other],['Muscat']),[city]);
});
test('raw/static fallback and last-good cache preserve usable notices',async()=>{
 let offline=false;const values=new Map(),reads=[];
 const loader=createCivicLoader({urls:()=>['raw','static'],clock:()=>now,storage:()=>({getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)}),fetcher:async url=>{reads.push(url);if(offline||url==='raw')throw Error('unavailable');return response(snapshot);}});
 const a=await loader.load(city);assert.equal(a.snapshot.items.length,1);assert.deepEqual(reads,['raw','static']);
 offline=true;const b=await loader.load(city,{force:true});assert.equal(b.fromCache,true);assert.equal(b.snapshot.items.length,1);
 assert.equal(values.has('nw_civic_v2_muscat'),true);assert.equal(loader.cached(other),null);
});
test('Planner adapter does not invent event timing',()=>{
 const r=civicPlannerItem({...row,city:'Muscat',kind:'road',timezone:'Asia/Muscat'});
 assert.equal(r.eventStartAt,null);assert.equal(r.eventEndAt,null);assert.equal(r.datePrecision,'unknown');
});

test('Planner keeps independent restriction windows without inventing a continuous interval',()=>{
 const first={startAt:Date.parse('2026-12-05T03:00Z'),endAt:Date.parse('2026-12-05T06:30Z'),precision:'time'};
 const second={startAt:Date.parse('2026-12-05T11:00Z'),endAt:Date.parse('2026-12-05T14:00Z'),precision:'time'};
 const scheduled={...row,city:'Muscat',kind:'road',timezone:city.timezone,impactWindows:[second,first]};
 const saved=civicPlannerItem(scheduled);
 assert.equal(saved.eventDateKey,'2026-12-05');assert.equal(saved.datePrecision,'day');
 assert.equal(saved.eventStartAt,null);assert.equal(saved.eventEndAt,null);
 assert.deepEqual(saved.impactWindows,scheduled.impactWindows);
 assert.equal(saved.occurrenceKey,civicPlannerItem({...scheduled,impactWindows:[second]}).occurrenceKey);
 assert.equal(civicPlannerItem({...scheduled,impactWindows:[first]}).eventStartAt,first.startAt);
 assert.equal(civicPlannerItem({...scheduled,status:'resolved',impactWindows:[first]}).eventEndAt,null);
});

test('concurrent refresh shares one request and an older response cannot replace last-good data',async()=>{
 let calls=0, hold;
 const ready=new Promise(resolve=>{hold=resolve;});
 const fetcher=async()=>{
  calls++;
  if(calls===1){await ready;return response(snapshot);}
  return response({...snapshot,items:[],fetchedAt:now-1});
 };
 const loader=createCivicLoader({urls:()=>['primary'],storage:()=>{throw Error('storage unavailable');},fetcher,clock:()=>now});
 const one=loader.load(city,{force:true}),two=loader.load(city,{force:true});
 assert.equal(calls,1);hold();
 const [a,b]=await Promise.all([one,two]);assert.deepEqual(a,b);
 assert.equal(a.snapshot.items.length,1);
 const old=await loader.load(city,{force:true});
 assert.match(old.error,/Older civic snapshot/);assert.equal(old.snapshot.items.length,1);
});
