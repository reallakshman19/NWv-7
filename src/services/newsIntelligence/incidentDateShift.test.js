import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'vitest';
import {isIncidentDateAttachment} from '../../utils/incidentDateScope.js';
import {articleParentMentions} from './articleWitnesses.mjs';

const policy=JSON.parse(readFileSync(new URL('../../../config/news_intelligence.json',import.meta.url))).mentionPolicy;
const url='https://paper.example/report';
const intro='An explosion occurred at the Meridian No. 3 Mine';
const bridge=' under the South Basin Area of Arc Mining Limited (AML) during the second shift, at around 19:00 hrs';
const sentence=intro+bridge+' on 13 December 2026';
const evidence=(...spans)=>articleParentMentions(url,{precision:'dated-unit',spans},policy)
 .map(({site,unit,occurrenceDate})=>[site,unit,occurrenceDate]);

test('official dispatch keeps the explicit date attached across a named area, shift, and clock',()=>{
 assert.equal(isIncidentDateAttachment(bridge),true);
 assert.deepEqual(evidence(sentence),[['meridian','3','2026-12-13']]);
 for(const time of ['19:00','at 19:00 hours','at about 9:05 hrs','approximately 23:59 hr']){
  const phrasing=bridge.replace('at around 19:00 hrs',time);
  assert.equal(isIncidentDateAttachment(phrasing),true,time);
 }
});

test('rescue, arrival, protest, and publication dates cannot become incident dates',()=>{
 for(const followUp of ['; crews arrived',' when the rescue began',' after rescue teams arrived',
  ', and relatives protested',' and unions demanded answers',' but the report was published',
  ' while grief-stricken relatives protested']){
  assert.deepEqual(evidence(intro+bridge+followUp+' on 14 December 2026'),[],followUp);
 }
});

test('partial dates, denial, another facility, and invalid clocks are not positive matches',()=>{
 for(const span of [
  sentence.replace('December 2026','December'),
  sentence.replace('explosion occurred','explosion was not reported'),
  sentence.replace('19:00','25:00'),
  sentence.replace('19:00','19:60'),
  sentence.replace('during the second shift','during the rescue'),
  sentence.replace('under the South Basin Area','under questioning in South Basin Area'),
  sentence.replace('19:00 hrs','19:00 hrs after a second explosion'),
  sentence.replace('19:00 hrs','19:00 hrs at the Borealis Mine'),
  sentence.replace('13 December','32 December')
 ]) assert.deepEqual(evidence(span),[],span);
});

test('changing the mine unit or date yields distinct keys and mixed spans abstain',()=>{
 const otherUnit=sentence.replace('No. 3','No. 2');
 const otherDate=sentence.replace('13 December','14 December');
 assert.deepEqual(evidence(otherUnit),[['meridian','2','2026-12-13']]);
 assert.deepEqual(evidence(otherDate),[['meridian','3','2026-12-14']]);
 assert.deepEqual(evidence(sentence,otherUnit),[]);
 assert.deepEqual(evidence(sentence,otherDate),[]);
});

test('simple occurrence wording still works without the official dispatch grammar',()=>{
 assert.deepEqual(evidence(intro+' on 13 December 2026'),[['meridian','3','2026-12-13']]);
 assert.equal(isIncidentDateAttachment(' during the second shift'),true);
 assert.equal(isIncidentDateAttachment(' at 19:00 hours during the second shift'),true);
 assert.equal(isIncidentDateAttachment(' during the rescue'),false);
});
