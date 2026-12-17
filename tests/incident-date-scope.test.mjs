import test from 'node:test';
import assert from 'node:assert/strict';
import {inferPastIncidentWeekday} from '../src/utils/dateExtractor.js';
import {parentIncidentMentions} from '../src/services/newsIntelligence/parentIncident.mjs';

const cases=[
 [
  "The explosion happened on Sunday.",
  "The explosion occurred at Silvergate No. 3 Colliery on 13 December 2026.",
  true
 ],
 [
  "The explosion took place around 8 pm on Sunday.",
  "An explosion occurred at Silvergate No. 3 Colliery, an underground mine near Riverton, on Sunday evening, 13 December 2026.",
  true
 ],
 [
  "The explosion happened on Sunday.",
  "Rescue continued at Silvergate No. 3 Colliery following the explosion on 2026-12-13.",
  true
 ],
 [
  "No explosion occurred on Sunday.",
  "No explosion occurred at Silvergate No. 3 Colliery on 13 December 2026.",
  false
 ],
 [
  "If an explosion occurred on Sunday, officials would investigate.",
  "If an explosion occurred at Silvergate No. 3 Colliery on 13 December 2026, officials would investigate.",
  false
 ],
 [
  "The explosion happened before crews arrived on Sunday.",
  "The explosion occurred at Silvergate No. 3 Colliery before crews arrived on 13 December 2026.",
  false
 ],
 [
  "The explosion occurred. Inspectors came on Sunday.",
  "An explosion occurred at Silvergate No. 3 Colliery, and inspectors arrived on 13 December 2026.",
  false
 ],
 [
  "Officials denied that the explosion happened on Sunday.",
  "Officials denied that the explosion occurred at Silvergate No. 3 Colliery on 13 December 2026.",
  false
 ],
 [
  "Did the explosion occur on Sunday?",
  "The explosion occurred at Silvergate No. 3 Colliery on 13 December 2026?",
  false
 ]
];
const clock='2026-12-14T16:44:15+05:30';
const explicit=summary=>parentIncidentMentions({url:'https://paper.example/report',summary},{nonPlaceWords:[]}).map(x=>x.occurrenceDate).filter(Boolean);
for(const [weekday,absolute,expected] of cases){
 test('weekday: '+weekday,()=>assert.equal(inferPastIncidentWeekday(weekday,clock)?.dateKey??null,expected?'2026-12-13':null));
 test('calendar: '+absolute,()=>assert.deepEqual(explicit(absolute),expected?['2026-12-13']:[]));
}
test('the month of May is not a modal verb',()=>{
 assert.deepEqual(explicit('The explosion occurred at Silvergate No. 3 Colliery on May 13, 2026.'),['2026-05-13']);
});
test('an official-style location appositive still allows the incident date',()=>{
 assert.deepEqual(explicit('An explosion occurred at Silvergate No. 3 Colliery, an auctioned mine located within the Riverton Coalfields Limited (RCL) area in Millton near Glenford, West Bengal, on Sunday evening, 13 December 2026.'),['2026-12-13']);
});
