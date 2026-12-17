import test from 'node:test';
import assert from 'node:assert/strict';
import {extractDate,inferPastIncidentWeekday} from '../src/utils/dateExtractor.js';

const w=(s,clock='2024-03-27T08:41:35+01:00')=>inferPastIncidentWeekday(s,clock)?.dateKey??null;
test('an active collapse attaches its weekday, not a subsequent search day',()=>{
 assert.equal(w('A Baltimore bridge collapsed on Tuesday, and the search for survivors was postponed until Wednesday morning.'),'2024-03-26');
 assert.equal(w('The swimmers missing after a bridge collapsed on Tuesday are reported missing, and the rescue was postponed until Wednesday.'),'2024-03-26');
 assert.equal(w('The bridge gave way on Tuesday.'),'2024-03-26');
});
test('an active fire accepts late and a bounded locative, retaining the source weekday',()=>{
 assert.equal(w('The blaze broke out late on Thursday evening.','2025-03-21T20:41:16+00:00'),'2025-03-20');
 assert.equal(w('A fire broke out at the hospital on Saturday night.','2024-05-29T04:05:00+05:30'),'2024-05-25');
 assert.equal(w('The blaze broke out late on Thursday evening.','2025-03-21T20:41:16Z'),null);
});
test('active predicates do not promote nonphysical events or dates belonging to other actions',()=>{
 for(const text of [
  'The deal collapsed on Tuesday.',
  'The bridge collapsed before inspectors arrived on Tuesday.',
  'The bridge collapsed and the search started on Tuesday.',
  'The bridge collapsed on Tuesday and the roof collapsed on Monday.',
  'The bridge collapsed on Tuesday or Wednesday.',
  'The bridge collapsed on Tuesday, and the search resumed after the fire on Wednesday.',
  'The bridge collapsed on Tuesday, or the search lasted until Wednesday.',
  'The roof did not collapse on Tuesday.',
  'If the bridge collapsed on Tuesday, the team would respond.',
  'The bridge collapsed on Tuesday?',
 ])assert.equal(w(text),null,text);
});
test('same-day and the separate UpAhead upcoming rules remain unchanged',()=>{
 assert.equal(w('The bridge collapsed on Wednesday.'),null);
 assert.equal(extractDate('The workshop starts this Sunday.','2024-03-27')?.startKey,'2024-03-31');
});
