import fs from 'node:fs';
import {it,expect} from 'vitest';
import {projectSourceVersions} from './insightSourceVersions.js';
import {compareReportedContributions,compareStoryAngleHistory,groupReportPerspectives,perspectiveHighlights} from './insightEditorialBrief.js';
import {isInsightReportCurrent,withinInsightWindow,INSIGHT_RETENTION_MS} from './insightRetention.js';
const archive=JSON.parse(fs.readFileSync('benchmarks/insight/r8-r10-source-observations.json','utf8'));
const fixture=JSON.parse(fs.readFileSync('benchmarks/insight/r12-source-comparisons.json','utf8'));
const byId=new Map(fixture.records.map(r=>[r.id,r]));
const report=(row,anchor)=>({...row,excerpt:row.summary,occurrenceAnchorId:anchor,hidden:false,publisher:row.source});
it('uses one eligible revision authority across all reader views',()=>{
 for(const {before,after} of archive.revisions){
  const row=report(after,'observed-version');row.revisionObservedAt=after.observedAt;
  row.revisionHistory=[{...before,revisionId:before.id+'@'+before.observedAt,replacedAt:after.observedAt}];
  const event={reports:[row]},clock=after.observedAt,p=projectSourceVersions(event,clock,48);
  const eligible=isInsightReportCurrent(before,clock)&&isInsightReportCurrent(after,clock)&&withinInsightWindow(before.observedAt,clock,48);
  expect(p.count).toBe(Number(eligible));expect(p.count).toBe((p.byReportId.get(row.id)||[]).length);
  if(eligible){
   expect(p.byReportId.get(row.id)[0].title).toBe(before.title);
   const end=Math.min(before.publishedAt+INSIGHT_RETENTION_MS,before.observedAt+INSIGHT_RETENTION_MS,after.publishedAt+INSIGHT_RETENTION_MS);
   if(end>=clock){expect(projectSourceVersions(event,end,48).count).toBe(1);expect(projectSourceVersions(event,end+1,48).count).toBe(0);}
  }
 }
});
it('retains actual reported variations without claiming incompatible dates or unverified contradictions',()=>{
 for(const ids of fixture.groups){
  const reports=ids.map(id=>report(byId.get(id),'controlled-comparison'));
  const variations=compareReportedContributions({reports,lead:reports[0]});
  expect(variations.length).toBeGreaterThan(0);
  expect(variations.every(group=>!group.possibleConflict)).toBe(true);
  for(const group of variations)for(const {row,claim} of group.variants)expect(claim.field==='title'?row.title:row.excerpt).toContain(claim.scope);
  const separate=reports.map(row=>({...row,occurrenceAnchorId:row.id}));
  expect(compareReportedContributions({reports:separate,lead:separate[0]})).toEqual([]);
 }
});
it('exposes a real attributed prospective position variation across linked occurrences',()=>{
 const rows=fixture.groups[0].map(id=>report(byId.get(id),id));
 const groups=groupReportPerspectives(rows).map(g=>({kind:g.kind,items:perspectiveHighlights(g).map(item=>({...item,occurrenceId:item.row.id,relatedOnly:false}))}));
 const changes=compareStoryAngleHistory(groups);
 expect(changes.some(c=>c.before.row.id===rows[0].id&&c.after.row.id===rows[1].id&&c.axes.includes('state'))).toBe(true);
 expect(compareStoryAngleHistory(groups.map(g=>({...g,items:g.items.map(item=>({...item,relatedOnly:true}))})))).toEqual([]);
});


it('does not infer a temporal change from genuine opposed positions assigned the same publication clock or URL',()=>{
 const rows=fixture.groups[0].map(id=>report(byId.get(id),id));
 const groupFor=reports=>groupReportPerspectives(reports).map(g=>({kind:g.kind,items:perspectiveHighlights(g).map(item=>({...item,occurrenceId:item.row.id,relatedOnly:false}))}));
 expect(compareStoryAngleHistory(groupFor(rows)).length).toBeGreaterThan(0);
 const simultaneous=rows.map(row=>({...row,publishedAt:rows[0].publishedAt}));
 expect(compareStoryAngleHistory(groupFor(simultaneous))).toEqual([]);
 const revision=rows.map(row=>({...row,url:rows[0].url}));
 expect(compareStoryAngleHistory(groupFor(revision))).toEqual([]);
});
