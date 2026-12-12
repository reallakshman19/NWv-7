import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {createServer} from 'vite';
const [root,out]=process.argv.slice(2);
if(!root||!out)throw Error('Pinned source root and output required');
const read=async file=>JSON.parse(await readFile(file,'utf8'));
const pinned=await read('benchmarks/insight/r25-pinned-editions.json');
const verified=await read(join(root,'verified.json'));
const server=await createServer({configFile:false,server:{middlewareMode:true,watch:null},appType:'custom',logLevel:'error'});
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const results=[];
try{
 const {compactRankObservation}=await server.ssrLoadModule('/src/services/insightRankHistory.js');
 const {buildPublishedRankEvaluation}=await server.ssrLoadModule('/src/services/insightPublishedRankHistory.js');
 const {buildInsightRankAuthority}=await server.ssrLoadModule('/src/services/insightRankAuthority.js');
 const {newsUrl}=await server.ssrLoadModule('/src/services/newsStoryIdentity.js');
 const {getDefaultSettings}=await server.ssrLoadModule('/src/utils/storage.js');
 for(const edition of [...pinned.editions,...pinned.rankOnlyEditions]){
  try{
   const source=verified.find(x=>x.edition===edition.id&&x.blob===edition.sections);
   if(!source)throw Error('Pinned section blob not verified');
   const snapshot=await read(join(root,edition.id,source.source));
   const start=performance.now(),result=buildPublishedRankEvaluation(snapshot,getDefaultSettings(),'pinned-default-profile');
   if(!result)throw Error('No original rank evidence');
   const {evaluation}=result,mainBefore=digest(evaluation.selected),allBefore=digest(evaluation);
   const authority=buildInsightRankAuthority(evaluation);
   const observation=compactRankObservation({...authority,preferenceFingerprint:'pinned-default-profile',sourceSnapshotAt:snapshot.fetchedAt,sourceSnapshotHash:snapshot.contentHash,provenance:'snapshot-reference'});
   const rows=authority.rows.map(r=>({rank:r.rank,url:newsUrl(r.story)}));
   const reasons={},rejectedExamples={};
   for(const row of evaluation.scoredCandidates){const r=row._topStoryRank||{},reason=r.admissionReason||'unknown';reasons[reason]=(reasons[reason]||0)+1;if(reason!=='admitted'){const list=rejectedExamples[reason]??=[];if(list.length<3)list.push({url:newsUrl(row),title:row.title,ageHours:r.ageHours,score:r.normalizedScore,threshold:r.admissionThreshold,independent:r.independentEvidenceCount,topFeedHits:r.topFeedHits});}}
   const underfill={sourceRows:result.sourceRows.length,rawInput:evaluation.rawInputCount,scored:evaluation.scoredCandidates.length,admitted:evaluation.admittedCandidates.length,ranked:rows.length,reasons,rejectedExamples};
   results.push({id:edition.id,blob:source.blob,clock:snapshot.fetchedAt,mainBefore,mainAfter:digest(evaluation.selected),evaluationUnchanged:allBefore===digest(evaluation),mainUnchanged:mainBefore===digest(evaluation.selected),prefixPreserved:evaluation.selected.every((s,i)=>newsUrl(s)===rows[i]?.url),rankDiagnostics:authority.rankDiagnostics,underfill,rows,observation,elapsedMs:Math.round(performance.now()-start)});
  }catch(error){results.push({id:edition.id,error:String(error)});}
 }
}finally{await server.close();await mkdir(out,{recursive:true});await writeFile(join(out,'rank-replay.json'),JSON.stringify(results,null,2));}
console.log(JSON.stringify(results.map(({rows,observation,...r})=>({...r,ranked:rows?.length}))));
if(results.some(r=>r.error||!r.mainUnchanged||!r.evaluationUnchanged||!r.prefixPreserved))process.exitCode=1;
