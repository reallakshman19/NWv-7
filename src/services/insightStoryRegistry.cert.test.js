import fs from 'node:fs';
import {describe,it,expect} from 'vitest';
import {prepareFeaturedEditorialEvidence} from './insightEditorialBrief.js';
import {readScopedReferences} from '../insight/src/cluster/scopedReferences.js';
import {reconcileStoryRegistry} from './insightStoryRegistry.js';
import {readEditorialEvidence} from '../insight/src/cluster/sourceAssertion.js';
const edition=JSON.parse(fs.readFileSync('public/newsdata/insight_latest.json','utf8'));
const rows=edition.stories.filter(row=>row.id&&row.url&&row.title);
const make=(id,members)=>({parents:[{parentId:id,clusterStoryIds:members.map(x=>x.id),canonicalHeadline:members[0].title}],storiesById:new Map(members.map(x=>[x.id,{...x,canonicalUrl:x.url}]))});
describe('actual-source continuity and editorial contributions',()=>{
 it('retains unique source identity and does not silently inherit a split',()=>{
  const stamp=Number(edition.fetchedAt),a=make('earlier',rows.slice(0,3));
  a.storyRegistry=reconcileStoryRegistry(a,null,stamp);
  const b=make('later',rows.slice(1,4));
  const next=reconcileStoryRegistry(b,a,stamp+1000);
  expect(next.active[0][1]).toBe(a.storyRegistry.active[0][1]);
  const split={parents:[...make('left',rows.slice(0,1)).parents,...make('right',rows.slice(1,3)).parents],storiesById:a.storiesById};
  expect(reconcileStoryRegistry(split,a,stamp+1000).active.every(([,id])=>id!==a.storyRegistry.active[0][1])).toBe(true);
 });
 it('preserves original evidence and distinguishes broad retrieval from direct assertions',()=>{
  let broad=0;
  for(const row of rows){const e=readEditorialEvidence(row);for(const c of [...e.titleClaims,...e.excerptClaims]){expect(c.span).toContain(c.scope);if(c.basis==='role-action')broad++;}}
  expect(broad).toBeGreaterThan(0);
 });
});

describe('reader preparation and chronology scope',()=>{
 it('prepares source evidence without altering core membership, preserving reuse',()=>{
  const result=make('actual',rows.slice(0,12));
  const original=JSON.stringify([...result.storiesById]);
  prepareFeaturedEditorialEvidence(result);
  expect(JSON.stringify([...result.storiesById])).toBe(original);
  const prior=new Map([...result.storiesById].map(([id,row])=>[id,{title:row.title,summary:row.summary,editorialEvidence:result.editorialEvidenceById[id]}]));
  const later=make('actual',rows.slice(0,12));prepareFeaturedEditorialEvidence(later,prior);
  expect(later.editorialEvidenceById).toEqual(result.editorialEvidenceById);
  for(const id of Object.keys(later.editorialEvidenceById))expect(later.editorialEvidenceById[id]).toBe(result.editorialEvidenceById[id]);
 });
 it('retains prospective wording of genuine declared attendance reports',()=>{
  const matching=rows.filter(row=>/to skip|to attend|plans to attend/i.test(row.title)).flatMap(row=>readEditorialEvidence(row).titleClaims).filter(c=>c.predicate==='attendance-decision');
  for(const claim of matching)expect(claim.modality).toBe('prospective');
 });
});


describe('historical scoped-reference continuity on genuine archived reports',()=>{
 it('links disjoint filing reports without transferring occurrence identity',()=>{
  const paths=['2026-12-08','2026-12-09','2026-12-10'].filter(date=>fs.existsSync('public/newsdata/insight_'+date+'.json'));
  const actual=new Map(paths.flatMap(date=>JSON.parse(fs.readFileSync('public/newsdata/insight_'+date+'.json','utf8')).stories).map(row=>[row.id,row]));
  const a=actual.get('5e7ba8c9aa31c2d5'),b=actual.get('9efe2c4593d40265');
  if(!a||!b)return; // companion corpus can differ; no invented records
  const stamp=Number(a.publishedAt),old=make('earlier-filing',[a]);
  old.storyRegistry=reconcileStoryRegistry(old,null,stamp);
  const next=reconcileStoryRegistry(make('later-filing',[b]),old,Math.max(stamp+1,Number(b.publishedAt)));
  expect(next.active[0][1]).not.toBe(old.storyRegistry.active[0][1]);
  expect(next.records[0].linkEvidence.some(link=>link.other.reportId===a.id&&link.current.reportId===b.id)).toBe(true);
  expect(readScopedReferences(a).thread.some(key=>readScopedReferences(b).thread.includes(key))).toBe(true);
 });
});

it('does not persist generic site words as historical scope',()=>{
 const row=rows.find(row=>readScopedReferences(row).thread.some(key=>key==='named-legal-site:outside'||key==='named-wildlife-search:track'));
 if(!row)return;
 const registry=reconcileStoryRegistry(make('actual-generic-scope',[row]),null,Number(edition.fetchedAt));
 expect(registry.records[0].scopeReferences.every(ref=>!ref.key.endsWith(':outside')&&!ref.key.endsWith(':track'))).toBe(true);
});

// Genuine archived source records; explicit graph inputs below challenge the
// membership mechanics, not the correctness of automatic semantic labelling.
import {assignStoryThreads,qualifiedThreadKey,indexStoryThreads} from './insightStoryThread.js';
import {groupReportPerspectives,perspectiveHighlights,buildAngleBriefing} from './insightEditorialBrief.js';
it('does not turn an unqualified recurring filing into a unique thread',()=>{
 const actual=rows.filter(row=>/10[- ]q/i.test(row.title));
 for(const row of actual)for(const key of readScopedReferences(row).thread.filter(k=>k.startsWith('regulatory-filing:'))){
  if(!/\b(?:Q[1-4]\s*(?:FY\s*)?20\d{2}|20\d{2}\s*Q[1-4])\b/i.test(row.title))expect(qualifiedThreadKey(key,row)).toBeNull();
 }
 const registry=reconcileStoryRegistry(make('actual',rows.slice(0,12)),null,Number(edition.fetchedAt));
 expect(registry.records.every(row=>!row.threadId||row.threadBasis)).toBe(true);
});
it('preserves explicit reference membership without inheriting an ambiguous anchor',()=>{
 const [a,b,c]=rows;
 const stamp=Number(edition.fetchedAt);
 const record=(row,refs=[])=>({id:row.id,parentId:row.id,keys:['id:'+row.id],refs,scopeReferences:[],headline:row.title,observedAt:stamp});
 const first=assignStoryThreads([record(a),record(b,['id:'+a.id])],[],[a.id,b.id]);
 expect(first[0].threadId).toBeTruthy();expect(first[0].threadId).toBe(first[1].threadId);expect(first[0].id).not.toBe(first[1].id);
 const next=assignStoryThreads([first[0],record(c,['id:'+a.id])],first,[c.id]);
 expect(next[1].threadId).toBe(first[0].threadId);
 const ambiguous=assignStoryThreads([record(a),record(b),record(c,['id:'+a.id,'id:'+b.id])],[],[a.id,b.id,c.id]);
 expect(ambiguous[2].threadId).toBeNull();expect(ambiguous[2].threadAmbiguous).toBe(true);
 expect(indexStoryThreads({records:first,active:first.map(row=>[row.parentId,row.id])}).get(first[0].threadId).occurrences).toHaveLength(2);
});
it('presents attributable clause scopes without promoting unanchored neighbors into the overview',()=>{
 const reports=rows.map(row=>({...row,excerpt:row.summary,publisher:row.source,hidden:false}));
 let highlights=0;
 for(const group of groupReportPerspectives(reports))for(const item of perspectiveHighlights(group)){expect(item.sourceSpan).toContain(item.text);expect(item.reportIds).toContain(item.row.id);highlights++;}
 expect(highlights).toBeGreaterThan(0);
 const lead=reports.find(row=>readEditorialEvidence(row).titleClaims.length>0);expect(lead).toBeTruthy();
 for(const item of buildAngleBriefing({lead,reports}))expect(item.contribution.row.id).toBe(lead.id);
});

// Real negative controls discovered in the archived NW source corpus.
it('distinguishes discourse attribution from an idiomatic claim or embedded actor',()=>{
 const byId=new Map(rows.map(row=>[row.id,row]));
 for(const id of ['138a7ed68f4a118f','d4c20ab5fff35827']){const row=byId.get(id);if(row)expect(readEditorialEvidence(row).titleClaims.some(c=>c.predicate==='attributed-position')).toBe(false);}
 for(const id of ['523cd0cb0571dfaa','4e73755f5a9ae35c','fc020ef4d35979cc']){const row=byId.get(id);if(row){const claims=readEditorialEvidence(row).titleClaims.filter(c=>c.predicate==='attributed-position');expect(claims.length).toBeGreaterThan(0);expect(claims.every(c=>c.basis==='role-action')).toBe(true);}}
});

import {storyRegistryIndex} from './insightStoryRegistry.js';
import {storyAngleHistory} from './insightEditorialBrief.js';
it('compositional candidates preserve original wording and never become direct proof',()=>{
 const byId=new Map(rows.map(row=>[row.id,row]));
 for(const id of ['e5e5cdaaafecfbef','24254ab27dd82d52','2de75af40dad7e54','138a7ed68f4a118f','d4c20ab5fff35827']){
  const row=byId.get(id);if(row)expect(readEditorialEvidence(row).titleClaims.some(c=>c.predicate==='compositional-action')).toBe(false);
 }
 for(const id of ['68c8b6e73d6cf02a','ab3347cb823d8348','faf565e2b19a3c9c','560d233663ff5547','2fa4f96266bd06cb']){
  const row=byId.get(id);if(!row)continue;
  const claims=readEditorialEvidence(row).titleClaims.filter(c=>c.predicate==='compositional-action');
  expect(claims.length).toBeGreaterThan(0);
  expect(claims.every(c=>c.basis==='role-action'&&c.span.includes(c.scope))).toBe(true);
  if(['faf565e2b19a3c9c','2fa4f96266bd06cb'].includes(id))expect(claims.every(c=>c.modality==='prospective')).toBe(true);
 }
});
it('preserves the original source and observation clock when a representative changes',()=>{
 const stamp=Number(edition.fetchedAt),a=make('actual-1',rows.slice(0,3));
 a.storyRegistry=reconcileStoryRegistry(a,null,stamp);
 const b=make('actual-2',rows.slice(1,4)),reg=reconcileStoryRegistry(b,a,stamp+1000);
 const row=reg.records.find(r=>r.id===reg.active[0][1]);
 expect(row.id).toBe(a.storyRegistry.active[0][1]);
 expect(row.firstObservedAt).toBe(stamp);
 expect(row.observations.some(x=>x.source.reportId===rows[0].id&&x.observedAt===stamp)).toBe(true);
 const restored=JSON.parse(JSON.stringify(reg));
 const projected=storyRegistryIndex({storyRegistry:restored}).get('actual-2');
 expect(projected.observations[0].source.url).toBe(row.observations[0].source.url);
 const lead={...rows[1],publisher:rows[1].source,excerpt:rows[1].summary,hidden:false};
 const event={id:'actual-2',lead,reports:[lead]};
 const groups=storyAngleHistory(event,projected,new Map([[event.id,event]]));
 expect(groups.flatMap(g=>g.items).some(item=>item.historical&&item.row.url===projected.observations[0].source.url)).toBe(true);
});
it('replays available dated collector sketches without losing source provenance or assigning duplicate active identities',()=>{
 const snapshots=['2026-12-07','2026-12-08','2026-12-09','2026-12-10'].filter(date=>fs.existsSync('public/newsdata/insight_'+date+'.json')).map(date=>JSON.parse(fs.readFileSync('public/newsdata/insight_'+date+'.json','utf8'))).sort((a,b)=>Number(a.fetchedAt)-Number(b.fetchedAt));
 let previous=null,transitions=0;
 for(const snapshot of snapshots){
  const sourceRows=new Map(snapshot.stories.filter(r=>r.id&&r.url).map(r=>[r.id,{...r,canonicalUrl:r.url}]));
  const parents=(snapshot.eventSketches||[]).map(s=>({parentId:s.id,clusterStoryIds:s.storyIds.filter(id=>sourceRows.has(id)),canonicalHeadline:s.representativeTitle})).filter(p=>p.clusterStoryIds.length);
  if(!parents.length)continue;
  const result={parents,storiesById:sourceRows},stamp=Number(snapshot.fetchedAt);
  const reg=reconcileStoryRegistry(result,previous,stamp);
  expect(new Set(reg.active.map(([,id])=>id)).size).toBe(reg.active.length);
  const indexed=storyRegistryIndex({storyRegistry:reg});
  expect(indexed.size).toBe(reg.active.length);
  for(const row of reg.records){
   expect(row.observedAt).toBeLessThanOrEqual(stamp);
   for(const obs of row.observations||[]){expect(obs.source.url).toMatch(/^https?:\/\//);expect(obs.observedAt).toBeLessThanOrEqual(row.observedAt);}
  }
  if(previous)transitions++;
  previous={storyRegistry:JSON.parse(JSON.stringify(reg))};
 }
 console.log('INS_R3_REGISTRY_REPLAY '+JSON.stringify({snapshots:snapshots.length,transitions,mode:'collector sketches, not independent story oracle'}));
});

import {INSIGHT_RETENTION_MS,INSIGHT_SNAPSHOT_MS,isInsightReportCurrent,isInsightSnapshotReportCurrent} from './insightRetention.js';
import {pruneInsightResult,nextInsightExpiry} from './insightRetentionResult.js';
import {getSnapshotStorySlot,selectSnapshotStoriesForSlot} from '../adapters/insightSnapshotIntake.js';
import upahead from '../../config/upahead_retention_policy.json';
it('enforces separate inclusive 48h reader and 60h snapshot boundaries on genuine archived source reports and preserves UpAhead',()=>{
 expect(INSIGHT_RETENTION_MS).toBe(48*3600000);
 expect(INSIGHT_SNAPSHOT_MS).toBe(60*3600000);
 expect(upahead.maximumActiveWindowHours).toBe(168);
 for(const row of rows){
  const at=Number(row.publishedAt)+INSIGHT_RETENTION_MS;
  if(!isInsightReportCurrent(row,Number(row.publishedAt)))continue;
  expect(isInsightReportCurrent(row,at)).toBe(true);
  expect(isInsightReportCurrent(row,at+1)).toBe(false);
  expect(getSnapshotStorySlot(row,at)).toBe('minus48h');
  expect(isInsightSnapshotReportCurrent(row,at+1)).toBe(true);
  const cutoff=Number(row.publishedAt)+INSIGHT_SNAPSHOT_MS;
  expect(isInsightSnapshotReportCurrent(row,cutoff)).toBe(true);
  expect(getSnapshotStorySlot(row,cutoff)).toBe('minus48h');
  expect(isInsightSnapshotReportCurrent(row,cutoff+1)).toBe(false);
  expect(getSnapshotStorySlot(row,cutoff+1)).toBe('older');
 }
 const stamp=Number(edition.fetchedAt)+24*3600000;
 for(const slot of ['now','minus4h','minus12h','minus24h','minus36h','minus48h']){
  const selected=selectSnapshotStoriesForSlot(edition,slot,{nowMs:stamp,maxFallbackAgeHours:168});
  expect(selected.every(row=>isInsightSnapshotReportCurrent(row,stamp))).toBe(true);
 }
});
it('prunes expired member and retains current sibling with real source wording',()=>{
 const actual=rows.filter(r=>isInsightReportCurrent(r,r.publishedAt)).sort((a,b)=>a.publishedAt-b.publishedAt);
 const older=actual[0],at=older.publishedAt+INSIGHT_RETENTION_MS+1;
 // The latest corpus now covers up to 60h; choose a genuine sibling already published at the expiry instant.
 const newer=actual.filter(row=>row.publishedAt>older.publishedAt&&row.publishedAt<=at).at(-1);
 expect(newer).toBeTruthy();
 const result=make('retention',[older,newer]),projected=pruneInsightResult(result,at);
 expect(projected.storiesById.has(older.id)).toBe(false);
 expect(projected.storiesById.has(newer.id)).toBe(true);
 expect(projected.parents[0].canonicalHeadline).toBe(newer.title);
 expect(nextInsightExpiry(projected,at)).toBe(newer.publishedAt+INSIGHT_RETENTION_MS+1);
 const again=pruneInsightResult(projected,at+1);
 expect(again.storiesById.has(older.id)).toBe(false);
});

 
// R6: archive-backed source mechanism tests. Controlled membership is not an independent association label.
import {readSourceAssertion,editorialClaimKey,supportsEditorialClaim} from '../insight/src/cluster/sourceAssertion.js';
import {pruneInsightRegistry} from './insightRetention.js';
const r6Archive='public/newsdata/insight_2026-12-10.json';
const r6Rows=fs.existsSync(r6Archive)?JSON.parse(fs.readFileSync(r6Archive,'utf8')).stories:[];
const r6ById=new Map(r6Rows.map(row=>[row.id,row]));
it.runIf(['8dba21bd6df4a743','e5bf6a3a7380637c','92134afafd81eb9f','a0b2a1cc4327d17b','05f8d06a0a4219e9'].every(id=>r6ById.has(id)))('distinguishes explicit proposals from prospective commentary or requests for withdrawal',()=>{
 for(const id of ['8dba21bd6df4a743','e5bf6a3a7380637c'])expect(readSourceAssertion(r6ById.get(id))?.state).toBe('proposed');
 for(const id of ['92134afafd81eb9f','a0b2a1cc4327d17b','05f8d06a0a4219e9'])expect(['proposed','withdrawn']).not.toContain(readSourceAssertion(r6ById.get(id))?.state);
});
it.runIf(r6Rows.length>0)('keeps the entire source contribution history, independent of compact Overview limit',()=>{
 const reports=r6Rows.filter(row=>/Carney.*(?:attend|skip)|(?:attend|skip).*Carney/i.test(row.title)&&/Toronto|Modi/i.test(row.title)).map(row=>({...row,excerpt:row.summary,publisher:row.source,hidden:false,occurrenceAnchorId:'reviewed-attendance'}));
 expect(reports.length).toBeGreaterThan(1);
 const event={id:'reviewed-attendance',lead:reports[0],reports},continuity={id:'reviewed-attendance',firstObservedAt:Math.max(...reports.map(row=>row.publishedAt)),observations:[]};
 const expected=groupReportPerspectives(reports).flatMap(group=>perspectiveHighlights(group));
 const actual=storyAngleHistory(event,continuity,new Map([[event.id,event]])).flatMap(group=>group.items);
 expect(actual.map(item=>editorialClaimKey(item.claim)).sort()).toEqual(expected.map(item=>editorialClaimKey(item.claim)).sort());
 expect(actual.every(item=>item.sourceSpan.includes(item.text))).toBe(true);
 for(const row of reports)for(const c of readEditorialEvidence(row).titleClaims)if(c.basis==='role-action')expect(supportsEditorialClaim(c,c)).toBe(false);
});
it.runIf(['b13c84abb2432636','516b18510ce6b6aa'].every(id=>r6ById.has(id)))('retains the existing identity when its same-occurrence source expires and a current sibling survives',()=>{
 const [older,newer]=['b13c84abb2432636','516b18510ce6b6aa'].map(id=>({...r6ById.get(id),occurrenceAnchorId:'reviewed-fed-rate'})).sort((a,b)=>a.publishedAt-b.publishedAt);
 const result=make('reviewed-fed',[older,newer]),stamp=newer.publishedAt,cut=older.publishedAt+INSIGHT_RETENTION_MS+1;
 result.storyRegistry=reconcileStoryRegistry(result,null,stamp);
 const identity=result.storyRegistry.active[0][1],pruned=pruneInsightRegistry(result.storyRegistry,cut);
 expect(pruned.active[0][1]).toBe(identity);
 expect(pruned.records[0].source.reportId).toBe(newer.id);
 expect(pruned.records[0].memberSources.map(row=>row.reportId)).toEqual([newer.id]);
 expect(JSON.stringify(pruned)).not.toContain(older.url);
 const restored=pruneInsightRegistry(JSON.parse(JSON.stringify(pruned)),cut+1);
 expect(restored.records[0].id).toBe(identity);
 const distinct=make('reviewed-distinct',[older,{...newer,occurrenceAnchorId:'distinct'}]);
 expect(pruneInsightRegistry(reconcileStoryRegistry(distinct,null,stamp),cut).active).toHaveLength(0);
});


import {storyThreadBrief} from './insightEditorialBrief.js';
it('retires a direct thread witness even when its actual newer representative survives',()=>{
 const genuine=rows.filter(row=>isInsightReportCurrent(row,Number(edition.fetchedAt))).sort((a,b)=>a.publishedAt-b.publishedAt);
 const older=genuine[0],newer=genuine.find(row=>row.publishedAt>older.publishedAt),target=genuine.find(row=>row.id!==newer.id&&row.publishedAt>older.publishedAt);
 expect(older&&newer&&target).toBeTruthy();
 const left={...older,parentId:'left',occurrenceAnchorId:older.id},sibling={...newer,parentId:'left',occurrenceAnchorId:older.id},right={...target,parentId:'right',occurrenceAnchorId:target.id};
 const result={parents:[...make('left',[sibling,left]).parents,...make('right',[right]).parents],storiesById:new Map([left,sibling,right].map(row=>[row.id,row])),relatedOccurrences:[{leftId:left.id,rightId:right.id,leftParentId:'left',rightParentId:'right',relation:'thread'}]};
 const at=left.publishedAt+INSIGHT_RETENTION_MS;
 const registry=reconcileStoryRegistry(result,null,Math.max(...[left,sibling,right].map(row=>row.publishedAt)));
 const record=r=>r.records.find(row=>row.parentId==='left');
 expect(record(pruneInsightRegistry(registry,at)).refs).toContain('id:'+right.id);
 const beforeView=storyRegistryIndex({storyRegistry:registry,retentionReferenceMs:at});
 const leftView=beforeView.get('left'),rightView=beforeView.get('right');
 expect(leftView.linked.some(item=>item.parentId==='right'&&item.evidence.some(edge=>edge.current.reportId===left.id&&edge.other.reportId===right.id))).toBe(true);
 expect(rightView.linked.some(item=>item.parentId==='left'&&item.evidence.some(edge=>edge.current.reportId===right.id&&edge.other.reportId===left.id))).toBe(true);
 const afterView=storyRegistryIndex({storyRegistry:registry,retentionReferenceMs:at+1});
 expect(afterView.get('right').linked.some(item=>item.evidence.some(edge=>edge.other.reportId===left.id))).toBe(false);
 const after=record(pruneInsightRegistry(registry,at+1));
 expect(after.source.reportId).toBe(sibling.id);expect(after.refs).toEqual([]);expect(after.threadWitnesses).toEqual([]);
});
it('shows direct story references in either direction without transitive expansion',()=>{
 const [a,b,c]=rows.filter(row=>row.url&&row.title).slice(0,3).map(row=>({...row,excerpt:row.summary,occurrenceAnchorId:row.id,hidden:false}));
 b.threadReference={relation:'thread',anchorReportId:a.id};c.threadReference={relation:'thread',anchorReportId:b.id};
 const reports=[a,b,c];expect(storyThreadBrief({lead:a,reports}).map(x=>x.source.id)).toEqual([b.id]);
 expect(storyThreadBrief({lead:c,reports}).map(x=>x.source.id)).toEqual([b.id]);
 expect(storyThreadBrief({lead:b,reports}).map(x=>x.source.id).sort()).toEqual([a.id,c.id].sort());
});


it('retains only live direct witnesses when a different member expires',()=>{
 const actual=rows.filter(row=>isInsightReportCurrent(row,Number(edition.fetchedAt))).sort((a,b)=>a.publishedAt-b.publishedAt);
 const older=actual[0],a=actual.find(row=>row.publishedAt>older.publishedAt),b=actual.find(row=>row.id!==a.id&&row.publishedAt>older.publishedAt);
 const left={...a,parentId:'left'},right={...b,parentId:'right'},expired={...older,parentId:'left'};
 const result={parents:[...make('left',[expired,left]).parents,...make('right',[right]).parents],storiesById:new Map([expired,left,right].map(row=>[row.id,row])),relatedOccurrences:[{leftId:left.id,rightId:right.id,leftParentId:'left',rightParentId:'right',relation:'thread'},{leftId:expired.id,rightId:right.id,leftParentId:'left',rightParentId:'right',relation:'thread'}]};
 const out=pruneInsightResult(result,older.publishedAt+INSIGHT_RETENTION_MS+1);
 expect(out.relatedOccurrences.map(edge=>edge.leftId)).toEqual([left.id]);
 expect(out.storiesById.has(expired.id)).toBe(false);
});
