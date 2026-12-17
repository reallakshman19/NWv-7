import test from 'node:test';
import assert from 'node:assert/strict';
import {buildInsightIdentifierProfile as profile,compareInsightIdentifierProfiles as compare} from '../src/services/insightIdentifierVenn.mjs';

function make(id,dt,text,actor=['mine','officials']){
 const url='https://news.example/'+id,ms=Date.parse(dt);
 const sources=[{url,publishedAt:ms}],sourceStatements=[{url,publishedAt:ms,text}];
 const key=JSON.stringify(['institutional-response','reported','typed','stated','publisher assertion','affirmative',actor,[],[],[]]);
 return [{id,anchorUrl:url},{id,days:[{day:dt.slice(0,10),angles:[{label:'Institutional response',contributions:[{sources,sourceStatements,typedStatements:[{url,publishedAt:ms,key,text}]}]}]}]}];
}
const wording=(unit,date)=>'An explosion occurred at Silvergate No. '+unit+' Colliery on '+date+'.';
test('shows 12 slots, and a shared explicit date holds full weight through Day 14',()=>{
 const a=profile(...make('a','2026-12-14T16:00:00Z',wording(3,'13 December 2026')));
 const b=profile(...make('b','2026-12-27T16:00:00Z',wording(3,'13 December 2026')));
 const r=compare(a,b);assert.equal(r.rows.length,12);assert.equal(r.dayNumber,14);assert.equal(r.factor,0);
 assert.equal(r.rows.find(x=>x.id==='asset').base,3);assert.equal(r.rows.find(x=>x.id==='asset').adjusted,0);
 assert.equal(r.rows.find(x=>x.id==='incidentDay').adjusted,6);assert.equal(r.conflict,false);
});
test('rejects wrong anchors, uses neither for unknowns, and keeps report dates out of score',()=>{
 const [story,d]=make('a','2026-12-14T16:00:00Z',wording(3,'13 December 2026'));
 const profileA=profile(story,{...d,id:'another'});
 const r=compare(profileA,profileA);assert.equal(r.shared,0);assert.equal(r.neither,12);
 const b=profile(story,d);const same=compare(b,b);
 assert.equal(same.rows.find(x=>x.id==='reportDay').base,0);
 assert.equal(same.rows.find(x=>x.id==='window').base,0);
});
test('different exact units or explicit dates never become a shared occurrence anchor',()=>{
 const a=profile(...make('a','2026-12-14T16:00:00Z',wording(3,'13 December 2026')));
 const b=profile(...make('b','2026-12-14T19:00:00Z',wording(2,'14 December 2026')));
 const r=compare(a,b);assert.equal(r.dayNumber,1);assert.equal(r.factor,1);assert.equal(r.conflict,true);
 assert.equal(r.rows.find(x=>x.id==='incidentDay').matching,false);assert.equal(r.rows.find(x=>x.id==='asset').matching,false);
});
test('Day 7 scales common and proper evidence, and does not blend cross-slot values',()=>{
 const a=profile(...make('a','2026-12-14T16:00:00Z',wording(3,'13 December 2026')));
 const b=profile(...make('b','2026-12-20T19:00:00Z',wording(3,'13 December 2026')));
 const r=compare(a,b);assert.equal(r.dayNumber,7);assert.equal(r.factor,7/13);
 assert.equal(r.rows.find(x=>x.id==='asset').adjusted,21/13);
 assert.equal(r.rows.find(x=>x.id==='angle').adjusted,7/13);
 const rows=b.slots.map(s=>s.id==='event'?{...s,evidence:{value:'stated'}}:s);
 assert.equal(compare(a,{...b,slots:rows}).rows.find(x=>x.id==='event').matching,false);
});

test('headline fallback stays weak and does not create a confirmed site or incident date',()=>{
 const [story,d]=make('headline','2026-12-14T16:00:00Z','Rescue crews arrived.');
 story.title='At least 50 workers still trapped after deadly Asansol mine blast';
 d.title=story.title;d.days[0].angles[0].contributions=[];
 d.evolution={occurrenceGroups:[{reportUrls:[story.anchorUrl],firstReportedAt:1797335850000,lastReportedAt:1797335850000}]};
 const view=profile(story,d),slots=new Map(view.slots.map(s=>[s.id,s]));
 assert.equal(slots.get('locality').evidence.value,'asansol');
 assert.equal(slots.get('locality').evidence.origin,'Headline only');
 assert.equal(slots.get('locality').weight,1);
 assert.equal(slots.get('asset').evidence,null);
 assert.equal(slots.get('incidentDay').evidence,null);
 assert.equal(slots.get('reportDay').evidence.value,'2026-12-15');
});

test('same calendar date has zero identity weight when unit, facility type or occurrence type conflicts',()=>{
 const makeProfile=(id,text)=>profile(...make(id,'2026-12-14T16:00:00Z',text));
 const a=makeProfile('mine',wording(3,'13 December 2026'));
 const positives=compare(a,makeProfile('same-mine',wording(3,'13 December 2026')));
 assert.equal(positives.rows.find(x=>x.id==='incidentDay').base,6);
 const cases=[
  [wording(2,'13 December 2026'),false],
  ['An explosion occurred at Silvergate No. 3 Warehouse on 13 December 2026.',false],
  ['A collapse occurred at Silvergate No. 3 Colliery on 13 December 2026.',true],
 ];
 for(const [text,assetMatches] of cases){
  const r=compare(a,makeProfile('other',text));
  const date=r.rows.find(x=>x.id==='incidentDay'),asset=r.rows.find(x=>x.id==='asset');
  assert.equal(date.matching,true,text);
  assert.equal(date.withheld,true,text);
  assert.equal(date.base,0,text);
  assert.equal(date.adjusted,0,text);
  assert.equal(asset.matching,assetMatches,text);
  assert.equal(r.conflict,true,text);
 }
});
