import {describe,it,expect} from 'vitest';
import fixture from '../../benchmarks/insight/r03-succession-source-controls.json';
import {readLeadershipSuccession} from '../insight/src/cluster/leadershipSuccession.js';
import {semanticStoryWitness,rankedSemanticPeers,rankedStorySource} from './insightSemanticStory.js';
import {selectRankedInsightStories,distinctRankedAngles} from './insightRankedSelection.js';
import {storyRankHistory,compactRankObservation} from './insightRankHistory.js';
import {readScopedReferences,compareScopedReferences} from '../insight/src/cluster/scopedReferences.js';
import {ownSourceText} from './insightStoryContext.js';
import {classifyReportingKind} from './insightNewsFacets.js';
import {newsUrl} from './newsStoryIdentity.js';
const get=id=>fixture.records.find(r=>r.id===id);
const a=get('f4cbe82d73e49020'),b=get('eeaf2a46a2990dd9'),earlier=get('f5d718c8eb806de1'),unrelated=get('e65aea59ae383442'),now=Number(fixture.clock);
const row=r=>({...r,excerpt:r.summary,publisher:r.source,kind:classifyReportingKind(r),occurrenceAnchorId:r.id,hidden:false});
const make=r=>({id:r.id,lead:row(r),reports:[row(r)],memberUrls:[r.url],memberIds:[r.id],topics:[],related:[],internalThreadWitnesses:[]});
const authority={version:1,rankedAt:now,preferenceFingerprint:'frozen-source-controls',rankingPolicyVersion:'frozen-policy',rows:[{rank:1,story:a},{rank:2,story:b}]};
describe('Actual source succession and rank witness controls',()=>{
 it('F1 — two original publisher headlines have directly witnessed succession; stages stay separate',()=>{
  expect(readLeadershipSuccession(a)).toBeTruthy();expect(semanticStoryWitness(a,b,now,120)).toBe(true);
  expect(semanticStoryWitness(a,earlier,now,120)).toBe(true);expect(readLeadershipSuccession(earlier).stage).toBe('prospective');
  expect(compareScopedReferences(readScopedReferences(a),readScopedReferences(b)).direct).toEqual([]);
 });
 it('F2 — related judicial appointments, profile and congratulation do not establish succession',()=>{
  for(const r of [unrelated,get('06faf1c38a44dc11'),get('8328e7a2347b436b')])expect(semanticStoryWitness(a,r,now,120)).toBe(false);
 });
 it('F3 — actual prior report supplies rank history only with original witness and compatible edition',()=>{
  const current=compactRankObservation(authority);
  const old=compactRankObservation({...authority,rankedAt:now-24*3600000,rows:[{rank:1,story:earlier}]});
  // The original prospective source was published after this chosen prior clock;
  // never count it as a past ranked edition in the strict history fixture.
  const actualClock=earlier.publishedAt+1;
  const compatible=compactRankObservation({...authority,rankedAt:actualClock,rows:[{rank:1,story:earlier}]});
  expect(rankedStorySource(earlier)).toBeTruthy();
  expect(storyRankHistory(current,[{...compatible,preferenceFingerprint:'other'}],[newsUrl(a)],120,{anchor:a}).daysRanked).toBe(1);
  expect(old.rows[0].source).toBeUndefined();
  expect(compatible.rows[0].source.title).toBe(earlier.title);
 });
 it('F4 — actual old or future source is not a semantic witness',()=>{
  expect(semanticStoryWitness(a,b,b.publishedAt-1,120)).toBe(false);
  expect(semanticStoryWitness(a,b,now+120*3600000,120)).toBe(false);
 });
 it('F5 — source-local semantic evidence remains attached to its original clause and repeated reports are idempotent',()=>{
  for(const r of fixture.records){const original=distinctRankedAngles([row(r)]);expect(distinctRankedAngles([row(r),row(r)])).toEqual(original);for(const group of original)for(const c of group.contributions)expect(ownSourceText(c.row,c.evidence.scope)).toBe(true);}
 });
 it('G1 — directly witnessed ranked peers retain highest current rank, never add an unrelated story',()=>{
  const events=[make(a),make(b),make(unrelated)];const peers=rankedSemanticPeers(row(a),[{event:events[1],anchor:row(b)},{event:events[2],anchor:row(unrelated)}],now,120);
  expect(peers.map(p=>p.anchor.id)).toEqual([b.id]);
  const selected=selectRankedInsightStories(events,authority,now);expect(selected.length).toBeLessThanOrEqual(1);
  if(selected.length){expect(selected[0].topStoryRank).toBe(1);expect(selected[0].reports.some(r=>newsUrl(r)===newsUrl(b))).toBe(true);}
  expect(distinctRankedAngles([row(a),row(b)]).filter(g=>/leadership|confidence vote/i.test(g.evidence.label)).length).toBeLessThanOrEqual(1);
 });
 it('G2 — current edition is always bucket zero; original article rank is not synthesized',()=>{
  const current=compactRankObservation(authority);const history=storyRankHistory(current,[],[newsUrl(a),newsUrl(b)],120,{anchor:a});
  expect(history.days[0].rank).toBe(1);expect(history.days.slice(1).every(x=>x.state==='unknown')).toBe(true);
 });
});
