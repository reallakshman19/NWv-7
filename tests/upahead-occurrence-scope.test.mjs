import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeUpAheadItems,sameUpAheadOccurrence,sameUpAheadDisplayOccurrence,upAheadOccurrenceKey} from '../src/services/upAheadLifecycle.js';

const url='https://events.example/concert-series';
const a={id:'local-a',occurrenceId:'provider:series',category:'events',title:'Concert series',city:'Muscat',venue:'Venue',url,eventStartAt:'2027-01-05T19:00:00+04:00',eventDateKey:'2027-01-05',observedAt:Date.parse('2027-01-01T10:00:00Z')};
const b={...a,id:'local-b',eventStartAt:'2027-01-06T19:00:00+04:00',eventDateKey:'2027-01-06',observedAt:a.observedAt+1000};
const keys=rows=>rows.map(upAheadOccurrenceKey).sort();

test('a repeated provider ID and series URL cannot collapse separate timed showings',()=>{
 for(const mode of [false,true]){
  const rows=mergeUpAheadItems([a,b],{preferEventCategory:mode});
  assert.equal(rows.length,2);
  assert.equal(new Set(keys(rows)).size,2);
  assert.deepEqual(keys(rows),keys(mergeUpAheadItems([b,a],{preferEventCategory:mode})));
  assert.deepEqual(keys(rows),keys(mergeUpAheadItems(rows,{preferEventCategory:mode})));
 }
 assert.equal(sameUpAheadOccurrence(a,b),false);
 assert.equal(sameUpAheadDisplayOccurrence(a,b),false);
});
test('only an issuer-backed explicit revision may retime the same occurrence',()=>{
 const revised={...b,revisionOf:a.occurrenceId};
 assert.equal(mergeUpAheadItems([a,revised]).length,1);
 assert.equal(mergeUpAheadItems([a,revised])[0].eventStartAt,b.eventStartAt);
 assert.equal(mergeUpAheadItems([a,{...revised,url:'https://other.example/other'}]).length,2);
 assert.equal(mergeUpAheadItems([a,{...revised,city:'Salalah'}]).length,2);
});
test('a day-only row cannot bridge two timed occurrences with the same reused ID',()=>{
 const extended={...a,id:'local-c',eventStartAt:'2027-01-05T21:00:00+04:00'};
 const vague={...a,id:'day-only',eventStartAt:null,observedAt:a.observedAt+2000};
 assert.equal(sameUpAheadOccurrence(a,vague),false);
 assert.equal(sameUpAheadOccurrence(vague,extended),false);
 assert.equal(mergeUpAheadItems([a,vague,extended]).length,3);
});
