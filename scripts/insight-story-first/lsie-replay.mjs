// Actual immutable ranked editions and actual generated reader details only.
import {expectedAgeOrder} from './age-replay-oracle.mjs';
import {groupIssueCandidates,selectDistinctIssues} from '../../src/services/insightIssuePresentation.mjs';
import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {reconcileRankLedger,rankCandidateIndex,storyRankEvidence} from './rolling-rank-ledger.mjs';
import {historicalAnchors,editorialEvidence,compareEditorial} from './historical-anchors.mjs';
import {editorialScore} from './editorial-score.mjs';
import {buildIssueInformation} from './issue-information.mjs';
import {buildReportedMilestones} from './reported-milestones.mjs';
import {buildIssueKnowledge} from './knowledge-state.mjs';
const [root,output]=process.argv.slice(2);
if(!root||!output)throw Error('Explicit actual replay and reader directories required');
const read=async file=>JSON.parse(await readFile(file,'utf8'));
const policy=await read('config/insight_story_first.json'),rankPolicy=await read('config/insight_ranked_briefing.json');
const ranks=await read(join(root,'rank-replay.json'));
const observations=ranks.map(r=>r.observation).filter(Boolean).sort((a,b)=>a.rankedAt-b.rankedAt);
const current=observations.at(-1);
if(!current)throw Error('No actual ranked observations');
const args={current,observations,referenceMs:current.rankedAt,historyHours:policy.historyHours,candidateLimit:rankPolicy.candidateLimit};
const ledger=reconcileRankLedger(args),index=rankCandidateIndex(ledger),cutoff=args.referenceMs-policy.historyHours*3600000;
const expected=observations.filter(e=>e.rankedAt>=cutoff&&e.rankedAt<=args.referenceMs&&e.preferenceFingerprint===current.preferenceFingerprint&&e.rankingPolicyVersion===current.rankingPolicyVersion);
const expectedUrls=new Set(expected.filter(e=>!ledger.conflictingClocks.includes(e.rankedAt)).flatMap(e=>e.rows.map(r=>r.url)));
const unchanged=reconcileRankLedger({...args,previous:ledger,observations:[]});
const manifest=await read(join(output,'manifest.json'));
const details=await Promise.all(manifest.stories.map(s=>read(join(output,s.detail))));
const pool=await read(join(output,manifest.candidatePool.file));
const allDetails=await Promise.all(pool.stories.map(s=>read(join(output,s.detail))));
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const sourceFor=(detail,witness)=>detail.days.some(d=>d.angles.some(a=>a.contributions.some(c=>c.key===witness.key&&c.sourceStatements?.some(s=>s.url===witness.url&&s.text===witness.text&&s.publishedAt===witness.reportedAt))));
const actualLedger=await read(join(root,'rank-ledger.json'));
const actualIndex=rankCandidateIndex(actualLedger),audit=await read(join(root,'relationship-audit.json'));
const actualAnchors=historicalAnchors(actualLedger,[],row=>row.url);
const actualRanked=new Map(actualAnchors.map(a=>[a.url,a]));
const reportedDifferences=details.flatMap(d=>(d.knowledgeState?.differences||[]).map(x=>({detail:d,change:x})));
const reportedPerspectives=details.flatMap(d=>(d.knowledgeState?.distinctPerspectives||[]).map(group=>({detail:d,group})));
const newDetails=details.flatMap(d=>(d.knowledgeState?.newDetails||[]).map(change=>({detail:d,change})));
const byDetail=new Map(allDetails.map(d=>[d.id,d]));
// Recover the original score order independently of the published adjusted order.
const base=pool.stories.map(({ageRanking,issueGroup,...s})=>s).sort((a,b)=>compareEditorial({detail:byDetail.get(a.id)},{detail:byDetail.get(b.id)}));
const original=groupIssueCandidates(base,audit.anchors,byDetail);
const grouped=expectedAgeOrder(original,manifest.referenceMs,pool.agePolicy);
const before=selectDistinctIssues(original,rankPolicy.storyLimit),after=selectDistinctIssues(grouped,rankPolicy.storyLimit);
const ageComparison={referenceMs:manifest.referenceMs,eligibleCandidates:original.length,distinctIssues:new Set(original.map(s=>s.issueGroup)).size,unchangedMainRankEvidence:grouped.every(s=>isDeepStrictEqual(s.rankAnchors,original.find(x=>x.id===s.id).rankAnchors)),before:before.map((s,i)=>({rank:i+1,id:s.id,title:s.title,age:s.editorialAge})),after:after.map((s,i)=>({rank:i+1,id:s.id,title:s.title,ageRanking:s.ageRanking,previousRank:before.findIndex(x=>x.id===s.id)+1||null})),replaced:before.filter(s=>!after.some(x=>x.issueGroup===s.issueGroup)).length};
await writeFile(join(root,'age-ranking-comparison.json'),JSON.stringify(ageComparison,null,2));
console.log('INSIGHT_AGE_REPLAY '+JSON.stringify({...ageComparison,before:ageComparison.before.map(({rank,id,title})=>({rank,id,title})),after:ageComparison.after.map(({rank,title,ageRanking,previousRank})=>({rank,title,ageRanking,previousRank}))}));
const allMilestones=allDetails.flatMap(detail=>(detail.reportedMilestones||[]).map(change=>({detail,change})));
const milestones=details.flatMap(detail=>(detail.reportedMilestones||[]).map(change=>({detail,change})));
const checks={
 C16_procedural_milestones:allDetails.every(d=>isDeepStrictEqual(d.reportedMilestones,buildReportedMilestones(d.days,d.title)))&&allMilestones.every(({detail,change})=>change.before.reportedAt<change.after.reportedAt&&change.before.order<change.after.order&&sourceFor(detail,change.before)&&sourceFor(detail,change.after)),
 C15_issue_group_custody:isDeepStrictEqual(grouped,pool.stories)&&isDeepStrictEqual(selectDistinctIssues(grouped,rankPolicy.storyLimit),manifest.stories)&&new Set(grouped.map(s=>s.issueGroup)).size===manifest.candidatePool.issueCount&&new Set(manifest.stories.map(s=>s.issueGroup)).size===manifest.stories.length,
 C13_candidate_pool_custody:pool.stories.length===manifest.candidatePool.count&&pool.referenceMs===manifest.referenceMs&&pool.preferenceFingerprint===manifest.preferenceFingerprint&&manifest.candidatePool.file==='candidates-'+hash(pool)+'.json'&&isDeepStrictEqual(selectDistinctIssues(pool.stories,rankPolicy.storyLimit),manifest.stories)&&allDetails.every((d,i)=>d.id===pool.stories[i].id&&pool.stories[i].detail==='detail-'+hash(d)+'.json'&&isDeepStrictEqual(d.editorialScore,pool.stories[i].editorialScore)),
 C14_new_information_custody:newDetails.length?newDetails.every(({detail,change})=>change.before.reportedAt<change.after.reportedAt&&sourceFor(detail,change.before)&&sourceFor(detail,change.after)):null,
 C12_editorial_score_custody:details.length>0&&details.every(d=>isDeepStrictEqual(d.editorialScore,editorialScore(d,{weights:rankPolicy.editorialWeights,candidateLimit:rankPolicy.candidateLimit,referenceMs:manifest.referenceMs,historyHours:policy.historyHours}))),
 C11_information_custody:details.length>0&&details.every(d=>isDeepStrictEqual(d.information,buildIssueInformation(d.days))&&d.information.chronology.every(x=>sourceFor(d,x.lead))),
 C10_perspective_source_custody:reportedPerspectives.length?reportedPerspectives.every(({detail,group})=>new Set(group.positions.map(p=>JSON.stringify(p.actor))).size>1&&group.positions.every(p=>sourceFor(detail,p))):null,
 C6_full_producer_union:manifest.selectionMode==='rolling-evidence'&&actualAnchors.length>0&&audit.anchors.length===actualAnchors.length&&audit.anchors.every(a=>{const r=actualRanked.get(a.anchorUrl);return r&&r.rank===a.rank&&r.rankedAt===a.rankedAt&&r.sourceSnapshotHash===a.sourceSnapshotHash;}),
 C7_published_rank_custody:manifest.stories.length>0&&manifest.stories.every(s=>s.rankAnchors.every(a=>actualIndex.get(a.url)?.some(x=>x.rank===a.rank&&x.rankedAt===a.rankedAt&&x.sourceSnapshotHash===a.sourceSnapshotHash))),
 C8_contribution_custody:details.length>0&&details.every(d=>isDeepStrictEqual(d.editorialEvidence,editorialEvidence(d.days))&&d.editorialEvidence.contributions>=rankPolicy.minimumDistinctAngles),
 C9_rank_highlight_custody:manifest.stories.every(s=>s.rankHighlight&&s.memberUrls.includes(s.rankHighlight.url)&&actualIndex.get(s.rankHighlight.url)?.some(x=>x.rank===s.rankHighlight.rank&&x.rankedAt===s.rankHighlight.rankedAt&&x.sourceSnapshotHash===s.rankHighlight.sourceSnapshotHash)),
 G3_editorial_order:isDeepStrictEqual(after,manifest.stories)&&isDeepStrictEqual(grouped,pool.stories)&&details.length<=rankPolicy.storyLimit&&ageComparison.unchangedMainRankEvidence,
 C17_age_policy_custody:isDeepStrictEqual(pool.agePolicy,manifest.editorialPolicy?.ageDegradation)&&isDeepStrictEqual(pool.agePolicy,rankPolicy.ageDegradation)&&allDetails.every((d,i)=>isDeepStrictEqual(d.editorialAge,pool.stories[i].editorialAge)),
 C1_actual_edition_provenance:ledger.editions.length>0&&ledger.editions.every(e=>expected.some(x=>isDeepStrictEqual(x,e))),
 C2_exact_union:index.size===expectedUrls.size&&[...index.keys()].every(u=>expectedUrls.has(u)),
 C3_no_future_or_expired_rank:ledger.editions.every(e=>e.rankedAt>=cutoff&&e.rankedAt<=args.referenceMs),
 C4_actual_rank_witness:ledger.editions.every(e=>e.rows.every(r=>storyRankEvidence([r.url],index).some(x=>x.rankedAt===e.rankedAt&&x.rank===r.rank&&x.sourceSnapshotHash===e.sourceSnapshotHash))),
 C5_knowledge_source_custody:reportedDifferences.length?reportedDifferences.every(({detail:d,change:x})=>x.before.reportedAt<x.after.reportedAt&&sourceFor(d,x.before)&&sourceFor(d,x.after)):null,
 G1_main_rank_parity:ranks.every(r=>!r.error&&r.mainUnchanged&&r.evaluationUnchanged&&r.prefixPreserved),
 G2_idempotent_ledger_and_projection:isDeepStrictEqual(ledger,unchanged)&&details.every(d=>{const k=buildIssueKnowledge(d.days);return d.knowledgeState?.reportedDifferenceCount===k.reportedDifferenceCount&&isDeepStrictEqual(d.knowledgeState.differences,k.differences)&&isDeepStrictEqual(d.knowledgeState.distinctPerspectives,k.distinctPerspectives)&&isDeepStrictEqual(d.knowledgeState.newDetails,k.newDetails);})
};
const result={scope:'actual pinned contributor rank editions and generated source-grounded reader; structural custody, not independent editorial accuracy',inputEditions:observations.length,retainedEditions:ledger.editions.length,uniqueCandidateUrls:index.size,conflictingClocks:ledger.conflictingClocks,actualProducerEditions:actualLedger.editions.length,actualProducerCandidates:actualIndex.size,actualEvaluated:audit.anchors.length,sourceEligibleAnchors:audit.anchors.filter(a=>a.status!=='missing-or-ambiguous-source').length,historicalOnlySelected:manifest.stories.filter(s=>!s.rankAnchors.some(a=>a.rankedAt===manifest.rankedAt)).length,selected:details.length,reportedMilestones:milestones.length,eligibleReportedMilestones:allMilestones.length,eligiblePool:allDetails.length,newDetails:newDetails.length,typedTracks:details.reduce((n,d)=>n+(d.knowledgeState?.typedTrackCount||0),0),differences:reportedDifferences.length,perspectives:reportedPerspectives.length,extractiveContributionDays:details.reduce((n,d)=>n+(d.information?.contributionDays||0),0),coverageNote:reportedDifferences.length?'Observed reported differences; structural custody only':'No observed differences: C5 not exercised, not a pass',checks};
await writeFile(join(root,'lsie-replay.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
if(Object.values(checks).some(x=>x===false))process.exitCode=1;
