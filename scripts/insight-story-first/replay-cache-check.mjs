import {isDeepStrictEqual} from 'node:util';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {bestRanked} from './incremental-cache.mjs';
const [root,output]=process.argv.slice(2);
if(!root||!output)throw Error('Explicit cold and warm publication roots required');
const read=async name=>JSON.parse(await readFile(name,'utf8'));
const cold=await read(join(root,'cold-audit.json')),warm=await read(join(root,'relationship-audit.json'));
const before=await read(join(root,'cold-reader.json')),after=await read(join(output,'manifest.json'));
const compare=(a,b)=>b.score-a.score||a.url.localeCompare(b.url);
const retrieval=await read(join(root,'retrieval-cache.json'));
const ranked=[...new Map(retrieval.entries.flatMap(([,r])=>r.rows).map(row=>[row.url,row])).values()];
const rankLimit=JSON.parse(await readFile('config/insight_story_first.json','utf8')).retrieval.initialCandidateCount;
const checks={
 C1_nonempty:cold.anchors.some(a=>a.status==='selected-candidate')&&before.stories.length>0,
 C2_relationship_reuse:warm.metrics.relationshipCache.reused>0&&warm.metrics.relationshipCache.computed===0,
 C3_retrieval_reuse:warm.metrics.retrieval.reused>0&&warm.metrics.retrieval.computed===0,
 C4_editorial_reuse:warm.metrics.editorialCache.reused>0&&warm.metrics.editorialCache.computed===0,
 C7_story_projection_reuse:warm.metrics.storyProjection.reused>0&&warm.metrics.storyProjection.computed===0,
 C5_exact_edges:JSON.stringify(cold.anchors)===JSON.stringify(warm.anchors),
 C6_exact_publication:JSON.stringify(before)===JSON.stringify(after),
 G1_rank_prefix:before.rankDiagnostics?.prefixPreserved===true&&after.rankDiagnostics?.prefixPreserved===true,
 G2_exact_bounded_heap:ranked.length>rankLimit&&JSON.stringify(bestRanked([...ranked],rankLimit,compare))===JSON.stringify([...ranked].sort(compare).slice(0,rankLimit))
};
const known=new Set((await Promise.all((await read(join(root,'manifest.json'))).shards.map(name=>read(join(root,name))))).flat().map(r=>r.url));
const actualRankUrls=new Set(warm.anchors.map(a=>a.anchorUrl));
const memberTypes=new Set(['same-report','same-occurrence','same-story']);
const publishedDetails=await Promise.all(after.stories.map(s=>read(join(output,s.detail))));
const registry=await read(join(root,'story-identity-registry.json'));
const {editorialStoryIdentity}=await import('./story-identity.mjs');
const {filterPublishedDays}=await import('../../src/services/insightDailyAngles.js');
const configuredHours=JSON.parse(await readFile('config/insight_story_first.json','utf8')).historyHours;
const renderedDays=days=>days.map(d=>({...d,angles:d.angles.map(a=>({...a,contributions:a.contributions.map(c=>({...c,differingPosition:Boolean(c.differingPosition)}))}))}));
const hasSource=(url,detail)=>detail.days.some(d=>d.angles.some(a=>a.contributions.some(c=>c.sources.some(s=>s.url===url))));
const structural={
 C1_all_actual_anchors:warm.anchors.length>0&&warm.anchors.every(a=>!a.evolution||a.memberUrls.includes(a.anchorUrl)),
 C2_source_membership:warm.anchors.every(a=>(a.memberUrls||[]).every(url=>known.has(url))),
 C3_direct_or_two_witnesses:warm.anchors.every(a=>!a.evolution||a.evolution.paths.every(p=>p.via?a.extended.some(x=>x.url===p.url&&x.first?.rightUrl===p.via&&x.second?.leftUrl===p.via&&x.second?.rightUrl===p.url&&memberTypes.has(x.first.type)&&memberTypes.has(x.second.type)):a.edges.some(e=>e.rightUrl===p.url&&memberTypes.has(e.type))||a.extended.some(x=>x.url===p.url&&memberTypes.has(x.direct?.type)))),
 C4_occurrence_partition:warm.anchors.every(a=>!a.evolution||JSON.stringify(a.evolution.occurrenceGroups.flatMap(g=>g.reportUrls).sort())===JSON.stringify([...a.memberUrls].sort())),
 C4b_complete_link:warm.anchors.every(a=>!a.evolution||a.evolution.occurrenceGroups.every(g=>g.reportUrls.every((url,i)=>g.reportUrls.slice(i+1).every(other=>a.occurrenceWitnesses?.some(e=>e.type==='same-occurrence'&&((e.leftUrl===url&&e.rightUrl===other)||(e.leftUrl===other&&e.rightUrl===url))))))),
 C5_material_source_custody:publishedDetails.every(detail=>detail.days.every(d=>d.angles.every(a=>a.contributions.every(c=>(c.developments||[]).every(x=>x.priorReportedAt<c.sources[0].publishedAt&&hasSource(x.priorUrl,detail)))))),
 C7_identity_registry:registry.entries.length===warm.anchors.filter(a=>a.storyIdentity).length&&registry.entries.every(e=>{const a=warm.anchors.find(x=>x.anchorUrl===e.anchorUrl&&x.rank===e.rank);return a&&JSON.stringify(e.identity)===JSON.stringify(editorialStoryIdentity(e.anchorUrl,a.evolution.paths))&&e.identity.witnessUrls.every(url=>a.memberUrls.includes(url));}),
 C8_full_window_projection:publishedDetails.every(d=>d.historyHours===configuredHours&&d.fullWindowProjected===true&&isDeepStrictEqual(renderedDays(d.days),renderedDays(filterPublishedDays(d.days,after.referenceMs-configuredHours*3600000)))),
 C9_evidence_anchor_custody:publishedDetails.every(d=>d.anchorUrl===d.evolution.anchorUrl&&d.memberUrls.includes(d.anchorUrl)),
 C6_outside_rank_count:warm.anchors.every(a=>!a.memberUrls||a.historicalOutsideRank===a.memberUrls.filter(url=>!actualRankUrls.has(url)).length),
 G1_rank_anchor_membership:after.stories.every(s=>s.rankAnchors.every(a=>actualRankUrls.has(a.url)&&s.memberUrls.includes(a.url))),
 G2_no_story_quota:after.stories.length<=JSON.parse(await readFile('config/insight_ranked_briefing.json','utf8')).storyLimit
};
// Actual evidence only. Zero bridges/changes are coverage gaps, not proof
// that the new architecture generalizes to unseen reports.
const evolution={checks:structural,anchors:warm.anchors.length,extended:warm.anchors.reduce((n,a)=>n+(a.extended||[]).length,0),outsideRank:warm.anchors.reduce((n,a)=>n+(a.historicalOutsideRank||0),0),multiDay:publishedDetails.filter(d=>d.days.length>1).length,materialChanges:publishedDetails.reduce((n,d)=>n+d.days.flatMap(x=>x.angles).flatMap(x=>x.contributions).reduce((m,c)=>m+(c.developments||[]).length,0),0)};
const report={checks,evolution,cold:cold.metrics,warm:warm.metrics,ranked:cold.anchors.length,selected:after.stories.length,scope:'identical actual archive; not incremental change or independent editorial label proof'};
await writeFile(join(root,'cache-replay.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
if([...Object.values(checks),...Object.values(structural)].some(value=>!value))process.exitCode=1;
