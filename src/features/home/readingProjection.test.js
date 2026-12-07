import {describe,it,expect} from 'vitest';
import {createBreakingRowProjection,evaluateBreakingRows,BREAKING_POLICY} from '../../services/breakingNewsIntelligence.js';
import {publisherExcerpt,presentArticle} from './articlePresentation.js';
const now=1700000000000;
const rows=[
 {id:'a',url:'https://bbc.com/a',source:'BBC',title:'Severe earthquake kills residents in coastal city',summary:'Emergency teams respond to the earthquake.',publishedAt:now-1000},
 {id:'b',url:'https://reuters.com/b',source:'Reuters',title:'Severe earthquake kills residents in coastal city',summary:'Local rescuers report casualties.',publishedAt:now-2000},
 {id:'future',url:'https://bbc.com/future',source:'BBC',title:'Flood emergency warning issued',publishedAt:now+5000},
];
describe('reading projections preserve content and temporal boundaries',()=>{
 it('retains exact breaking verdicts during reuse, future admission, expiry and backwards time',()=>{
  const project=createBreakingRowProjection(rows);
  for(const at of [now,now+100,now+5000,now+6000,now+BREAKING_POLICY.maxAgeMs-1000,now+BREAKING_POLICY.maxAgeMs+1,now-1000]){
   expect(project(at)).toEqual(evaluateBreakingRows(rows,at));
  }
  const first=project(now);
  if(first.items.length)first.items[0].breakingReasons.push('not actual evidence');
  expect(project(now)).toEqual(evaluateBreakingRows(rows,now));
 });
 it('reuses publisher excerpt projection without hiding revised content',()=>{
  const row={title:'Headline',summary:'<p>Actual &amp; complete publisher description.</p>',description:'<p>Actual &amp; complete publisher description.</p>',link:'https://bbc.com/a'};
  const original=publisherExcerpt(row,1000);
  expect(original).toContain('Actual & complete publisher description.');
  expect(publisherExcerpt(row,12)).toEqual(original.slice(0,12).trimEnd()+'…');
  expect(presentArticle(row,false,12).summary).toEqual(publisherExcerpt(row,12));
  row.summary='Updated publisher report with additional details and actual evidence.';
  expect(publisherExcerpt(row,1000)).toEqual(row.summary);
 });
});
