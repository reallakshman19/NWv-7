import {beforeAll,describe,it,expect} from 'vitest';
import fs from 'node:fs';
import {prepareSectionRanking} from './topStories/sectionsRanking.js';
import {evaluateTopStoriesCore} from './topStories/topStoriesCore.js';
import {getTopStoriesPolicy} from './topStories/topStoriesPolicy.js';
import {getAgeBand} from './topStories/topStoriesEvidenceAdmission.js';
import {getAgeHours,getTimestampConfidence} from './topStories/topStoriesSignals.js';
import {expandNewsEvidenceRows} from './newsClusterEvidence.js';
import {newsUrl} from './newsStoryIdentity.js';
import {buildInsightRankAuthority,rankedInsightAnchors,compactInsightRankAuthority} from './insightRankAuthority.js';
import {rankedEvidenceForSlot} from '../adapters/insightRankedEvidence.js';
import {normalizeRawStories} from '../adapters/insightNormalizeRows.js';
import {DEFAULT_CONFIG,runInsightPipeline} from '../insight/src/index.ts';
import {SNAPSHOT_SLOTS} from '../insight/src/types/index.ts';
import {getSnapshotStorySlot} from '../adapters/insightSnapshotIntake.js';
import {buildEventBriefings} from './insightEventBriefing.js';
import {reconcileStoryRegistry} from './insightStoryRegistry.js';
import {selectRankedInsightStories,distinctRankedAngles} from './insightRankedSelection.js';
import {classifyReportingKind} from './insightNewsFacets.js';
import {ownSourceText} from './insightStoryContext.js';
import {isInsightReportCurrent} from './insightRetention.js';
import {collectInsightSupportPool} from './insightSupportPool.js';

const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const editionRoot=process.env.INSIGHT_RANKED_EDITION_ROOT;
const editionFile=name=>editionRoot?editionRoot+'/public/newsdata/'+name+'_latest.json':'public/newsdata/'+name+'_latest.json';
const sections=read(editionFile('sections'));
const publication=read(editionFile('insight'));
const archived=read('audit/evidence/insight-angle-20261211.json');
const now=Number(sections.fetchedAt);
let evaluation,authority,events,selected,rowsBySlot,sourceEvidence,mainBefore,scoreBefore;
const realRows=archived.cases.map(row=>({...row,excerpt:row.summary,kind:classifyReportingKind(row)}));

beforeAll(async()=>{
 const policy=getTopStoriesPolicy(),eligible=row=>!['expired','rejected'].includes(getAgeBand({ageHours:getAgeHours(row,now),timestampConfidence:getTimestampConfidence(row,now)},policy));
 // Preserve the source section exactly as the Sections acquisition does.
 // Flattening unlabelled rows makes the whole edition hit maxPerSection=9.
 const timeEligibleItems=expandNewsEvidenceRows(Object.entries(sections.sections).flatMap(([section,rows])=>rows.map(row=>({...row,section:row.section||section,sourceSection:row.sourceSection||section})))).filter(eligible);
 const topFeedEvidence=timeEligibleItems.filter(row=>row.section==='topStories'||row.sourceSection==='topStories');
 const {input}=prepareSectionRanking({timeEligibleItems,topFeedEvidence,settings:{},nowMs:now});
 evaluation=evaluateTopStoriesCore(input,{limit:policy.limit});
 mainBefore=JSON.stringify(evaluation.selected);scoreBefore=JSON.stringify(evaluation.scoredCandidates);
 authority={...buildInsightRankAuthority(evaluation),supportingReports:collectInsightSupportPool(timeEligibleItems,now)};
 sourceEvidence=SNAPSHOT_SLOTS.flatMap(slot=>rankedEvidenceForSlot(authority,slot,now));
 rowsBySlot=new Map();
 for(const slot of SNAPSHOT_SLOTS){
  const retained=publication.stories.filter(row=>isInsightReportCurrent(row,now)&&getSnapshotStorySlot(row,now)===slot);
  const urls=new Set(retained.map(newsUrl));
  const additional=rankedEvidenceForSlot(authority,slot,now).filter(row=>!urls.has(newsUrl(row)));
  rowsBySlot.set(slot,await normalizeRawStories([...retained,...additional],slot,DEFAULT_CONFIG,now));
 }
 const result=await runInsightPipeline(async slot=>rowsBySlot.get(slot)||[],DEFAULT_CONFIG,new Map(),undefined,undefined,{referenceMs:now});
 result.storyRegistry=reconcileStoryRegistry(result,null,now);
 events=buildEventBriefings(result);
 const decisions=[];
 selected=selectRankedInsightStories(events,authority,now,{observe:decision=>decisions.push(decision)});
 console.info('[Insight ranked decisions]',JSON.stringify({admitted:evaluation.admittedCandidates.length,sections:[...new Set(timeEligibleItems.map(row=>row.section))],decisions}));
 console.info('[Insight Top50 real replay]',JSON.stringify({edition:editionRoot||'native-latest',sectionsClock:sections.fetchedAt,insightClock:publication.fetchedAt,sections:timeEligibleItems.length,ranked:authority.rows.length,main:evaluation.selected.length,retainedRankedReports:sourceEvidence.length,events:events.length,selected:selected.map(row=>({rank:row.topStoryRank,angles:row.distinctAngleCount,headline:row.headline})),unmatched:authority.rows.filter(({story})=>!events.some(event=>event.memberUrls.some(url=>newsUrl({url})===newsUrl(story)))).length}));
},120000);

describe('Top50 → Top10, real published Sections and Insight replay',()=>{
 it('F1 — rank 51 cannot enter the ranked list',()=>{
  expect(authority.rows.length).toBeGreaterThan(0);
  const source=authority.rows.find(row=>row.rank===selected[0]?.topStoryRank)||authority.rows[0];
  expect(selectRankedInsightStories(events,{...authority,rows:[{...source,rank:51}]},now)).toEqual([]);
  expect(selected.every(row=>row.topStoryRank>=1&&row.topStoryRank<=50)).toBe(true);
 });
 it('F2 — every selected parent has at least two distinct, source-grounded editorial angles',()=>{
  expect(selected.every(row=>row.distinctAngleCount>=2&&new Set(row.rankedAngleEvidence.map(x=>x.evidence.label)).size===row.distinctAngleCount)).toBe(true);
  for(const row of selected)for(const angle of row.rankedAngleEvidence)expect(ownSourceText(angle.row,angle.evidence.scope)).toBe(true);
  // A real single-report event whose report provides fewer than two angles
  // must not be promoted merely because it has a high rank.
  const single=events.find(event=>event.visibleCount===1&&distinctRankedAngles(event.reports).length<2&&event.lead?.url&&!(event.related||[]).some(link=>link.relation==='thread')&&!(event.continuity?.thread?.occurrences?.length>1)&&!event.continuity?.observations?.length&&rankedInsightAnchors({...authority,rows:[{rank:1,story:event.lead}]},now).length===1);
  expect(single).toBeTruthy();
  const singleAuthority={...authority,rows:[{rank:1,story:single.lead}]};
  expect(selectRankedInsightStories(events,singleAuthority,now)).toEqual([]);
 });
 it('F3 — repeating actual source reports cannot increase distinct angle count',()=>{
  const original=realRows[0];
  expect(distinctRankedAngles([original,original,original]).map(x=>x.evidence.label)).toEqual(distinctRankedAngles([original]).map(x=>x.evidence.label));
  expect(distinctRankedAngles(realRows).length).toBeGreaterThan(1);
 });
 it('F4 — source URL must match an actual occurrence; no topic-only or unrelated promotion',()=>{
  const indexed=new Map(authority.rows.map(row=>[row.rank,newsUrl(row.story)]));
  for(const row of selected){
   expect(row.rankedAnchorUrl).toBe(indexed.get(row.topStoryRank));
   expect(row.rankedAngleEvidence.every(angle=>row.reports.some(report=>report.id===angle.row.id&&report.url===angle.row.url))).toBe(true);
  }
  const unrelated=events.find(event=>event.lead?.url&&!authority.rows.some(({story})=>event.memberUrls.some(url=>newsUrl({url})===newsUrl(story))));
  expect(unrelated).toBeTruthy();
  expect(selectRankedInsightStories([unrelated],authority,now)).toEqual([]);
 });
 it('F5 — no filler, no duplicate parent, maximum ten and deterministic ordering',()=>{
  expect(selected.length).toBeLessThanOrEqual(10);
  expect(new Set(selected.map(row=>row.id)).size).toBe(selected.length);
  expect(selected.map(row=>row.topStoryRank)).toEqual(selected.map(row=>row.topStoryRank).slice().sort((a,b)=>a-b));
  expect(selectRankedInsightStories(events,{...authority,rows:[]},now)).toEqual([]);
  expect(selectRankedInsightStories(events,{...authority,rows:authority.rows.slice(0,1)},now).length).toBeLessThanOrEqual(1);
 });
 it('G1 — Main selected prefix and existing ranking trace are unchanged',()=>{
  expect(authority.rows.length).toBeLessThanOrEqual(50);
  expect(authority.rows.slice(0,evaluation.selected.length).map(({story})=>newsUrl(story))).toEqual(evaluation.selected.map(newsUrl));
  expect(JSON.stringify(evaluation.selected)).toBe(mainBefore);
  expect(JSON.stringify(evaluation.scoredCandidates)).toBe(scoreBefore);
 });
 it('G2 — retained sources and compact authority replay preserve original URLs, clocks, and rank membership',()=>{
  expect(sourceEvidence.length).toBeGreaterThan(0);
  const rankedUrls=new Set(authority.rows.map(({story})=>newsUrl(story)));
  expect(sourceEvidence.some(row=>!rankedUrls.has(newsUrl(row)))).toBe(true);
  for(const row of sourceEvidence)expect(isInsightReportCurrent(row,now)).toBe(true);
  const compact=JSON.parse(JSON.stringify(compactInsightRankAuthority(authority)));
  expect(compact.supportingReports).toBeUndefined();
  expect(rankedInsightAnchors(compact,now).map(row=>row.rank)).toEqual(rankedInsightAnchors(authority,now).map(row=>row.rank));
  expect(selectRankedInsightStories(events,compact,now).map(row=>row.id)).toEqual(selected.map(row=>row.id));
 });
});
