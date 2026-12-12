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
const report={checks,cold:cold.metrics,warm:warm.metrics,ranked:cold.anchors.length,selected:after.stories.length,scope:'identical actual archive; not incremental change or independent editorial label proof'};
await writeFile(join(root,'cache-replay.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
if(Object.values(checks).some(value=>!value))process.exitCode=1;
