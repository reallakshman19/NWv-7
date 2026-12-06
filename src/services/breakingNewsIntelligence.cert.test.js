import {describe,it,expect} from 'vitest';
import {evaluateBreakingRows,independentReportingOrigins,freshPublication,sameBreakingEvent} from './breakingNewsIntelligence.js';
import {isBreakingStory} from './breakingNewsService.js';
const now=1700000000000;
const row=(title,source,age=10,extra={})=>({title,source,publishedAt:now-age*60000,publishedAtSource:'feed_published',...extra});
describe('shared breaking intelligence',()=>{
 it('uses publication only and explicit negative decisions',()=>{
  expect(freshPublication(row('Flood','bbc',10,{publishedAtSource:'updated_parsed'}),now)).toBe(false);
  expect(freshPublication(row('Flood','bbc',-1),now)).toBe(false);
  expect(isBreakingStory({isBreaking:false,breakingScore:9})).toBe(false);
 });
 it('matches server event paraphrases and preserves event conflicts',()=>{
  const a=row('Major earthquake hits region, buildings collapse','bbc');
  const b=row('Earthquake strikes region as buildings collapse','reuters',20);
  expect(sameBreakingEvent(a,b)).toBe(true);
  expect(evaluateBreakingRows([a,b],now).items[0].sourceCount).toBe(2);
  expect(sameBreakingEvent({...a,city:'Muscat'},{...b,city:'Chennai'})).toBe(false);
 });
 it('counts one wire origin, not two outlets or duplicate rows',()=>{
  const a=row('Central bank announces unexpected interest rate reduction','a',5,{author:'Reuters'});
  const b=row(a.title,'b',6,{summary:'By Reuters'});
  expect(independentReportingOrigins([a,b,a])).toEqual(['reuters']);
  expect(evaluateBreakingRows([a,b],now).items).toEqual([]);
 });
 it('rejects retrospective, figurative and routine crime stories',()=>{
  const rows=[row('One year on from coastal shooting, residents remember','a'),row('Celebrity criticises driver','b',5,{summary:'A war of words.'}),row('Two arrested for passport fraud','c'),row('Suspect arrested after fatal shooting','d')];
  expect(evaluateBreakingRows(rows,now).items.map(x=>x.source)).toEqual(['d']);
 });
 it('is input-order independent for distinct article timestamps',()=>{
  const a=row('Major earthquake hits region, buildings collapse','bbc',5);
  const b=row('Earthquake strikes region as buildings collapse','reuters',6);
  expect(evaluateBreakingRows([a,b],now).items).toEqual(evaluateBreakingRows([b,a],now).items);
 });
});
