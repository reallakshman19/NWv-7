import {describe,it,expect} from 'vitest';
import archive from '../../audit/evidence/insight-story-progression-20261211.json';
import contexts from '../../audit/evidence/insight-story-context-20261211.json';
import {reportedStageProgressions} from './insightStoryProgression.js';
import {completeReaderPassage,repeatsReaderPassage} from './insightReaderPassages.js';
import {reportedContextRole,reportedSequence,ownSourceText} from './insightStoryContext.js';
const rows=new Map(archive.rows.map(row=>[row.id,row]));
const originals=new Map(contexts.sourceRows.map(row=>[row.id,row]));
const event=spec=>({lead:rows.get(spec.lead),leadMatchesHeadline:true,reports:spec.ids.map(id=>rows.get(id))});
describe('Actual source passage and explicitly linked stage comparisons',()=>{
 it('C1 repairs both publisher passages split at honorifics',()=>{
  const repaired=archive.contextReplay.filter(x=>x.before!==x.after);
  expect(repaired).toHaveLength(2);
  for(const item of repaired){const row=originals.get(item.reportId);expect(completeReaderPassage(row,item.before)).toBe(item.after);expect(ownSourceText(row,item.after)).toBe(true);expect(reportedContextRole(row,item.after)?.id).toBe(item.newRole);}
 });
 it('C2 rejects five misleading context selections',()=>{
  for(const item of archive.contextReplay.filter(x=>!x.newRole))expect(reportedContextRole(originals.get(item.reportId),item.after)).toBeNull();
  expect(archive.contextReplay.filter(x=>!x.newRole)).toHaveLength(5);
 });
 it('C3 compares actual prospective reports and later decisions, not taking office',()=>{
  const pairs=archive.positiveEvents.flatMap(spec=>reportedStageProgressions(event(spec)));
  expect(pairs.map(p=>p.family)).toEqual(['office-appointment','leadership-decision']);
  for(const p of pairs){expect(p.before.row.publishedAt).toBeLessThan(p.after.row.publishedAt);expect(p.before.row.url).not.toBe(p.after.row.url);expect(ownSourceText(p.before.row,p.before.text)).toBe(true);expect(ownSourceText(p.after.row,p.after.text)).toBe(true);}
 });
 it('C4 rejects actual reverse-clock, unrelated and unlinked comparisons',()=>{for(const spec of archive.negativeEvents)expect(reportedStageProgressions(event(spec))).toEqual([]);expect(archive.negativeEvents).toHaveLength(5);});
 it('C5 preserves additional facts and suppresses contained repeated wording',()=>{
  const item=archive.contextReplay.find(x=>x.reportId==='77957745439295d6');
  expect(repeatsReaderPassage(item.after,item.before)).toBe(false);
  expect(repeatsReaderPassage(item.before,item.after)).toBe(true);
 });
 it('G1 retains original wording across 75 actual passages',()=>{expect(archive.contextReplay).toHaveLength(75);for(const item of archive.contextReplay)expect(ownSourceText(originals.get(item.reportId),item.after)).toBe(true);});
 it('G2 retains the earlier 60+60 semantic/source negative controls',()=>{for(const item of contexts.semantic)expect(reportedSequence(originals.get(item.reportId),item.text)).toBeNull();for(const item of contexts.contexts.slice(0,60)){const wrong=contexts.sourceRows.find(row=>row.id!==item.reportId&&!ownSourceText(row,item.text));expect(reportedContextRole(wrong,item.text)).toBeNull();expect(reportedSequence(wrong,item.text)).toBeNull();}});
});
