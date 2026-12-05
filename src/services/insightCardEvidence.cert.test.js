import { describe, expect, it } from 'vitest';
import { buildInsightCardEvidence } from './insightCardEvidence.js';

const now=Date.parse('2026-12-05T06:00:00Z');
const setup=(extra={})=>{
 const parent={
  firstSeenAt:now-3600000,clusterStoryIds:['root','wire1','wire2','wrapper','delta','hidden'],childStoryIds:['wire1','wire2','wrapper','delta','hidden'],
  hiddenDuplicateIds:['hidden'],...extra,
 };
 const story=(id,sourceGroup,fields={})=>({id,sourceGroup,source:sourceGroup,title:id,publishedAt:now-1800000,
  url:'https://report.example/'+id,...fields});
 const rows=[
  story('root','the_hindu',{title:'Library closes for renovation',publishedAt:parent.firstSeenAt}),
  story('wire1','financial_express',{byline:'Reuters',title:'Library work begins'}),
  story('wire2','market_weekly',{summary:'Reuters: Library work begins'}),
  story('wrapper','google_news_world',{sourceDistributionType:'aggregator'}),
  story('delta','indian_express',{
   title:'Library confirms it will reopen Monday',evolutionRole:'fact_update',publishedAt:now-900000,
   informationDelta:{deltaScore:.35,newEntities:['Library Board']},timestampConfidence:'high',
  }),
  story('hidden','agency_duplicate',{byline:'AP',evolutionRole:'fact_update',publishedAt:now-10000,
   informationDelta:{deltaScore:.9,newNumbers:['3']}}),
 ];
 return {parent,rows:new Map(rows.map(row=>[row.id,row]))};
};

describe('Insight reporting origin and material change presentation',()=>{
 it('credits one explicit wire dispatch across publications and no independent origin to a wrapper or hidden repeat',()=>{
  const {parent,rows}=setup();
  const r=buildInsightCardEvidence(parent,rows,now);
  expect(r.reportCount).toBe(5);
  expect(r.origins.map(o=>[o.family,o.count])).toEqual([['the_hindu',1],['reuters',2],['indian_express',1]]);
  expect(r.hiddenRepeatCount).toBe(1);
  expect(r.unattributedCount).toBe(1);
  expect(r.reportById.get('wire2').wireLabel).toBe('Reuters');
  expect(r.reportById.get('wrapper').family).toBe(null);
  expect(r.update).toMatchObject({id:'delta',url:'https://report.example/delta',publishedAt:now-900000});
 });
 it('keeps relative age or score changes, wrapper recency, and unattributed headlines out of What changed',()=>{
  const {parent,rows}=setup();
  rows.set('delta',{...rows.get('delta'),informationDelta:{deltaScore:.9,newKeywords:['untrusted headline wording']},publishedAt:now-500});
  rows.set('wrapper',{...rows.get('wrapper'),evolutionRole:'fact_update',informationDelta:{deltaScore:1,newNumbers:['5']}});
  expect(buildInsightCardEvidence(parent,rows,now).update).toBeNull();
 });
 it('only displays the dated correction if the link, cadence and date are verified and the item is not repeated text',()=>{
  const {parent,rows}=setup();
  const admitted={...rows.get('delta'),evolutionRole:undefined,informationDelta:undefined,correctionMarker:true};
  for(const patch of [
    {url:'javascript:alert(1)'},{publishedAt:now+3600000},{timestampConfidence:'inferred'},{publishedAt:parent.firstSeenAt},
  ]){
    rows.set('delta',{...admitted,...patch});expect(buildInsightCardEvidence(parent,rows,now).update).toBeNull();
  }
  rows.set('root',{...rows.get('root'),canonicalTextHash:'duplicate'});
  rows.set('delta',{...admitted,canonicalTextHash:'duplicate'});expect(buildInsightCardEvidence(parent,rows,now).update).toBeNull();
  rows.set('delta',admitted);
  expect(buildInsightCardEvidence(parent,rows,now).update?.correction).toBe(true);
 });
});
