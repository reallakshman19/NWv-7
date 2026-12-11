import fs from 'node:fs';
import {it,expect} from 'vitest';
import {readDatedHeadlineScope,conflictingDatedHeadlineScopes} from '../insight/src/cluster/datedHeadlineScope.js';
import {hasConflictingEventIdentity} from '../insight/src/cluster/eventOccurrenceIdentity.ts';
import {buildEditorialBrief,sourceExcerpt,editorialEvidenceFor} from './insightEditorialBrief.js';
import {sourceRevisionChronology} from './insightSourceVersions.js';
import {isInsightReportCurrent,isInsightSnapshotReportCurrent,INSIGHT_RETENTION_MS,INSIGHT_SNAPSHOT_MS} from './insightRetention.js';
const fixture=JSON.parse(fs.readFileSync('benchmarks/insight/r8-r10-source-observations.json','utf8'));
const report=(row,anchor)=>({...row,excerpt:row.summary,occurrenceAnchorId:anchor,hidden:false,publisher:row.source});
it('keeps explicit different dated editions separate using genuine recurring headlines',()=>{
 for(const group of fixture.datedGroups)for(let i=0;i<group.length;i++)for(let j=i+1;j<group.length;j++){
  const a=group[i],b=group[j];
  expect(conflictingDatedHeadlineScopes(readDatedHeadlineScope(a.title),readDatedHeadlineScope(b.title))).toBe(true);
  expect(hasConflictingEventIdentity(a,b)).toBe(true);
 }
 expect(conflictingDatedHeadlineScopes(...fixture.brazil.map(row=>readDatedHeadlineScope(row.title)))).toBe(false);
});
it('retains different supplied excerpts without crediting repeated headlines as corroboration',()=>{
 const rows=fixture.brazil.map(row=>report(row,'controlled-same-occurrence'));
 const result=buildEditorialBrief({lead:rows[0],reports:rows});
 expect(result.supporting).toHaveLength(1);
 expect(result.supporting[0].unmatchedContext).toEqual([rows[1].summary]);
 expect(result.supporting[0].sentences).toEqual([]);
 expect(buildEditorialBrief({lead:rows[0],reports:[rows[0],...fixture.repeat.map(row=>report(row,'controlled-same-occurrence'))]}).supporting).toHaveLength(0);
 expect(buildEditorialBrief({lead:rows[0],reports:[rows[0],report(fixture.brazil[1],'different-occurrence')]}).supporting).toHaveLength(0);
});
it('preserves same-URL publisher revision clocks and excludes expired versions',()=>{
 for(const {before,after} of fixture.revisions){
  const row=report(after,'controlled-source-version');
  row.revisionObservedAt=after.observedAt;
  row.revisionHistory=[{revisionId:before.id+'@'+before.observedAt,title:before.title,summary:before.summary,publishedAt:before.publishedAt,observedAt:before.observedAt,replacedAt:after.observedAt}];
  const versions=sourceRevisionChronology({reports:[row]},after.observedAt,48);
  const eligible=isInsightReportCurrent(before,after.observedAt)&&isInsightReportCurrent(after,after.observedAt)&&after.observedAt-before.observedAt<=INSIGHT_RETENTION_MS;
  if(eligible){
   expect(versions).toHaveLength(1);
   expect(versions[0].versions[0].title).toBe(before.title);
   expect(versions[0].versions[0].publishedAt).toBe(before.publishedAt);
   expect(versions[0].versions[1].title).toBe(after.title);
   expect(versions[0].versions[1].observedAt).toBe(after.observedAt);
  }else expect(versions).toHaveLength(0);
  expect(sourceRevisionChronology({reports:[row]},Math.max(before.publishedAt,after.publishedAt,after.observedAt)+INSIGHT_RETENTION_MS+1,48)).toEqual([]);
 }
});
it('retains exact reader and collector age boundaries on genuine reports',()=>{
 for(const row of fixture.datedGroups.flat()){
  expect(isInsightReportCurrent(row,row.publishedAt+INSIGHT_RETENTION_MS)).toBe(true);
  expect(isInsightReportCurrent(row,row.publishedAt+INSIGHT_RETENTION_MS+1)).toBe(false);
  expect(isInsightSnapshotReportCurrent(row,row.publishedAt+INSIGHT_SNAPSHOT_MS)).toBe(true);
  expect(isInsightSnapshotReportCurrent(row,row.publishedAt+INSIGHT_SNAPSHOT_MS+1)).toBe(false);
 }
});
it('reuses evidence without stale results when real observed wording changes',()=>{
 for(const {before,after} of fixture.revisions){
  const row=report(before,'controlled-version');
  const old=editorialEvidenceFor(row);
  expect(editorialEvidenceFor(row)).toBe(old);
  const initial=sourceExcerpt(row);
  row.title=after.title;row.excerpt=after.summary;
  const fresh=editorialEvidenceFor(row);
  expect(fresh).not.toBe(old);
  const projection=brief=>[brief.kind,brief.sentences,brief.context];
  expect(projection(sourceExcerpt(row))).toEqual(projection(sourceExcerpt(report(after,'controlled-version'))));
  expect(initial.source).toBe(row);
 }
});
