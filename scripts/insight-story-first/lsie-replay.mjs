// Actual immutable ranked editions and actual generated reader details only.
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {reconcileRankLedger,rankCandidateIndex,storyRankEvidence} from './rolling-rank-ledger.mjs';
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
const sourceFor=(detail,witness)=>detail.days.some(d=>d.angles.some(a=>a.contributions.some(c=>c.key===witness.key&&c.sourceStatements?.some(s=>s.url===witness.url&&s.text===witness.text&&s.publishedAt===witness.reportedAt))));
const checks={
 C1_actual_edition_provenance:ledger.editions.length>0&&ledger.editions.every(e=>expected.some(x=>isDeepStrictEqual(x,e))),
 C2_exact_union:index.size===expectedUrls.size&&[...index.keys()].every(u=>expectedUrls.has(u)),
 C3_no_future_or_expired_rank:ledger.editions.every(e=>e.rankedAt>=cutoff&&e.rankedAt<=args.referenceMs),
 C4_actual_rank_witness:ledger.editions.every(e=>e.rows.every(r=>storyRankEvidence([r.url],index).some(x=>x.rankedAt===e.rankedAt&&x.rank===r.rank&&x.sourceSnapshotHash===e.sourceSnapshotHash))),
 C5_knowledge_source_custody:details.length>0&&details.every(d=>d.knowledgeState?.differences?.every(x=>x.before.reportedAt<x.after.reportedAt&&sourceFor(d,x.before)&&sourceFor(d,x.after))),
 G1_main_rank_parity:ranks.every(r=>!r.error&&r.mainUnchanged&&r.evaluationUnchanged&&r.prefixPreserved),
 G2_idempotent_ledger_and_projection:isDeepStrictEqual(ledger,unchanged)&&details.every(d=>{const k=buildIssueKnowledge(d.days);return d.knowledgeState?.reportedDifferenceCount===k.reportedDifferenceCount&&isDeepStrictEqual(d.knowledgeState.differences,k.differences);})
};
const result={scope:'actual pinned contributor rank editions and generated source-grounded reader; structural custody, not independent editorial accuracy',inputEditions:observations.length,retainedEditions:ledger.editions.length,uniqueCandidateUrls:index.size,conflictingClocks:ledger.conflictingClocks,selected:details.length,typedTracks:details.reduce((n,d)=>n+(d.knowledgeState?.typedTrackCount||0),0),differences:details.reduce((n,d)=>n+(d.knowledgeState?.reportedDifferenceCount||0),0),checks};
await writeFile(join(root,'lsie-replay.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
if(Object.values(checks).some(x=>!x))process.exitCode=1;
