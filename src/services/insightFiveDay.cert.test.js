import fs from 'node:fs';
import {describe,it,expect} from 'vitest';
import {compactRankObservation,rankHistoryBuckets,storyRankHistory,observeInsightRank} from './insightRankHistory.js';
import {INSIGHT_HISTORY_MS,INSIGHT_RANK_INTERVAL_MS as D} from './insightHistoryPolicy.js';
import {isInsightHistoricalReport,isInsightReportCurrent} from './insightRetention.js';
import {distinctRankedAngles} from './insightRankedSelection.js';
import {ownSourceText} from './insightStoryContext.js';
import {classifyReportingKind} from './insightNewsFacets.js';
import {newsUrl} from './newsStoryIdentity.js';
import {prepareSectionRanking} from './topStories/sectionsRanking.js';
import {evaluateTopStoriesCore,TOP_STORIES_RANKER_VERSION} from './topStories/topStoriesCore.js';
import {getTopStoriesPolicy} from './topStories/topStoriesPolicy.js';
import {getAgeBand} from './topStories/topStoriesEvidenceAdmission.js';
import {getAgeHours,getTimestampConfidence} from './topStories/topStoriesSignals.js';
import {expandNewsEvidenceRows} from './newsClusterEvidence.js';
import {buildInsightRankAuthority} from './insightRankAuthority.js';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const section=read('public/newsdata/sections_latest.json'),now=Number(section.fetchedAt);
const source=read('audit/evidence/insight-angle-20261211.json').cases.map(row=>({...row,excerpt:row.summary,kind:classifyReportingKind(row)}));
const policy=getTopStoriesPolicy();
const timeEligibleItems=expandNewsEvidenceRows(Object.entries(section.sections).flatMap(([section,rows])=>rows.map(row=>({...row,section:row.section||section,sourceSection:row.sourceSection||section})))).filter(row=>!['expired','rejected'].includes(getAgeBand({ageHours:getAgeHours(row,now),timestampConfidence:getTimestampConfidence(row,now)},policy)));
const {input}=prepareSectionRanking({timeEligibleItems,topFeedEvidence:timeEligibleItems.filter(row=>row.section==='topStories'||row.sourceSection==='topStories'),settings:{},nowMs:now});
const evaluation=evaluateTopStoriesCore(input,{limit:policy.limit}),mainBefore=JSON.stringify(evaluation.selected);
const authority={...buildInsightRankAuthority(evaluation),preferenceFingerprint:'actual-frozen-replay'};
const current=compactRankObservation(authority);
describe('Five-day original-source and edition contracts',()=>{
 it('F1 current authority is actual core rank, no rank 51 or duplicate rank',()=>{
  expect(current).toBeTruthy();expect(current.rows.every((r,i)=>r.rank===i+1&&r.rank<=50)).toBe(true);
  expect(current.rankingPolicyVersion).toBe(TOP_STORIES_RANKER_VERSION);
  expect(compactRankObservation({...authority,rows:authority.rows.map((r,i)=>i===0?{...r,rank:51}:r)})).toBeNull();
 });
 it('F2 repeated actual source clauses do not add angle families or duplicate contributions',()=>{
  for(const row of source){const a=distinctRankedAngles([row]),b=distinctRankedAngles([row,row,row]);expect(b).toEqual(a);for(const g of a)for(const c of g.contributions)expect(ownSourceText(c.row,c.evidence.scope)).toBe(true);}
 });
 it('F3 same topic without a witnessed URL is not a historical rank match',()=>{
  const result=storyRankHistory(current,[],source.filter(row=>!current.rows.some(r=>r.url===newsUrl(row))).map(newsUrl));
  expect(result.daysRanked).toBe(0);expect(result.availableDays).toBe(1);
 });
 it('F4 distinct source-local clauses in an existing family remain traceable',()=>{
  for(const row of source)for(const group of distinctRankedAngles([row])){expect(group.contributions.length).toBeGreaterThan(0);expect(group.contributions.every(x=>ownSourceText(x.row,x.evidence.scope))).toBe(true);}
 });
 it('F5 120h expiry, no future, missing editions remain unknown, incompatible history excluded',()=>{
  const row=source.find(x=>x.publishedAt>0&&isInsightHistoricalReport(x,x.publishedAt));
  expect(row).toBeTruthy();expect(isInsightHistoricalReport(row,row.publishedAt+INSIGHT_HISTORY_MS)).toBe(true);expect(isInsightHistoricalReport(row,row.publishedAt+INSIGHT_HISTORY_MS+1)).toBe(false);expect(isInsightReportCurrent(row,row.publishedAt+3*D)).toBe(false);
  expect(rankHistoryBuckets(current,[{...current,rankedAt:now-D,preferenceFingerprint:'incompatible'},{...current,rankedAt:now+1}]).map(x=>!!x.edition)).toEqual([true,false,false,false,false]);
 });
 it('G1 core selection immutable; repeated edition observation is idempotent',()=>{
  expect(JSON.stringify(evaluation.selected)).toBe(mainBefore);
  const a=observeInsightRank(authority,{storage:null,now}),b=observeInsightRank(authority,{storage:null,now});
  expect(a).toEqual(b);expect(storyRankHistory(current,b,[current.rows[0].url]).daysRanked).toBe(1);
 });
 it('G2 production reader contains single ranked list and relocates preferences',()=>{
  const page=fs.readFileSync('src/components/insight/InsightEventBriefing.jsx','utf8'),settings=fs.readFileSync('src/pages/SettingsPage.jsx','utf8');
  expect(page).not.toMatch(/className="ib-(lanes|toolbar|reading-options)"/);expect(page).toContain('const displayed=events');expect(settings).toContain('<InsightReaderPreferences />');
 });
});
