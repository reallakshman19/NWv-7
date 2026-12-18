import {groupIssueCandidates,selectDistinctIssues} from '../src/services/insightIssuePresentation.mjs';
import {applyIncidentAuthority} from '../src/services/insightIncidentAuthority.mjs';
import {reconcileRankLedger,rankCandidateIndex,storyRankEvidence,readArchivedRankObservations} from './insight-story-first/rolling-rank-ledger.mjs';
import {deriveEditorialAge} from './insight-story-first/editorial-age.mjs';
import {orderAgeAdjustedIssues,validateAgePolicy} from '../src/services/insightAgeRanking.mjs';
import {editorialScore,validateEditorialWeights} from './insight-story-first/editorial-score.mjs';
import {historicalAnchors,editorialEvidence,compareEditorial} from './insight-story-first/historical-anchors.mjs';
import {reconcileIssueMemory} from './insight-story-first/issue-memory.mjs';
import {supplementTypedClaims,attachTypedStatements} from './insight-story-first/typed-claim-contributions.mjs';
import {buildIssueInformation} from './insight-story-first/issue-information.mjs';
import {buildReportedMilestones} from './insight-story-first/reported-milestones.mjs';
import {buildIssueKnowledge} from './insight-story-first/knowledge-state.mjs';
import {incrementalCache,digest} from './insight-story-first/incremental-cache.mjs';
import {storyIdentityRegistry} from './insight-story-first/story-identity.mjs';
import {observedSourceRevisions} from './insight-story-first/source-revisions.mjs';
import {proceduralClaimIdentity} from './insight-story-first/event-references.mjs';
import {readFile,writeFile,mkdir,rename,readdir,unlink} from 'node:fs/promises';
import {join,resolve as resolvePath,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {createServer} from 'vite';
import {buildEntityIndex,createCachedHybridRetriever} from './insight-story-first/hybrid-retrieval.mjs';
import {performance} from 'node:perf_hooks';
import {preparePreviousEdition,recoverReaderEdition} from './insight-story-first/reader-edition.mjs';
const arg=name=>{const at=process.argv.indexOf(name);return at<0?null:process.argv[at+1];};
const root=arg('--store')||'data/insight-story-first',source=arg('--source')||'public/newsdata',output=arg('--output')||'public/newsdata/insight_story_first';
const witnessPath=arg('--cnie-source-witnesses'), shadowPath=arg('--cnie-shadow-output');
const freshnessPath=arg('--cnie-freshness-shadow-output');
const pinnedReaderPath=arg('--cnie-pinned-reader-edition'),pinnedManifestSha=arg('--cnie-pinned-manifest-sha256');
const intakeLedgerPath=arg('--cnie-ingest-capture-ledger'),intakeLedgerSha=arg('--cnie-ingest-capture-sha256');
const exactAttachmentAudit=arg('--cnie-exact-attachment-audit')==='1';
const officialIntakeCapture=arg('--cnie-official-intake-capture');
const prospectiveFlag='--cnie-prospective-ranked-hosts';
const prospectiveRankedHosts=process.argv.includes(prospectiveFlag)?(arg(prospectiveFlag)??'').split(','):null;
const reviewedProof=arg('--cnie-reviewed-ranked-proof'),reviewedDigest=arg('--cnie-reviewed-ranked-proof-sha256'),
 reviewedOutput=arg('--cnie-reviewed-ranked-output');
const integrityEnabled=arg('--edition-integrity')==='1';
const incidentEnabled=(arg('--cnie-episode-publication')??process.env.INSIGHT_EPISODE_PUBLICATION)==='1';
const within=(path,root)=>resolvePath(path)===resolvePath(root)||resolvePath(path).startsWith(resolvePath(root)+'/')||resolvePath(path).startsWith(resolvePath(root)+'\\');
if(integrityEnabled&&(witnessPath||shadowPath||freshnessPath||pinnedReaderPath))throw Error('Live edition mode and private replay evidence must remain separate');
if(witnessPath&&((!shadowPath&&!freshnessPath)||incidentEnabled||!arg('--store')||!arg('--output')||
 [output,shadowPath,freshnessPath,witnessPath,arg('--cnie-shadow-cache')].filter(Boolean).some(path=>within(path,'public'))||within(root,'public')||within(root,'data/insight-story-first')))
 throw Error('Use copied producer data and private output paths to test article witnesses in an isolated shadow');
if(freshnessPath&&(incidentEnabled||!arg('--store')||!arg('--source')||!arg('--output')||
 [root,output,freshnessPath].some(path=>within(path,'public')||within(path,'data'))||
 within(freshnessPath,output)||within(freshnessPath,root)||
 (shadowPath&&resolvePath(shadowPath)===resolvePath(freshnessPath))))
 throw Error('Freshness replay requires copied producer inputs and a separate private output');
if((pinnedReaderPath||pinnedManifestSha)&&(!pinnedReaderPath||!pinnedManifestSha||!shadowPath||
 witnessPath||freshnessPath||incidentEnabled||!arg('--store')||!arg('--source')||!arg('--output')||
 [root,output,shadowPath,pinnedReaderPath].some(path=>within(path,'public')||within(path,'data'))||
 [output,root,shadowPath].some(path=>within(path,pinnedReaderPath)||within(pinnedReaderPath,path))))
 throw Error('Pinned automatic replay requires an independent digest, copied inputs, and no manual witnesses');
if((intakeLedgerPath||intakeLedgerSha)&&(!intakeLedgerPath||!intakeLedgerSha||!pinnedReaderPath||!shadowPath||
 witnessPath||freshnessPath||incidentEnabled||officialIntakeCapture||reviewedProof))
 throw Error('Bound intake requires an isolated pinned shadow with no other witness lanes');
if(exactAttachmentAudit&&!pinnedReaderPath)throw Error('Exact attachment audit requires pinned private replay');
if(officialIntakeCapture&&(!pinnedReaderPath||!pinnedManifestSha||!shadowPath||incidentEnabled||witnessPath||freshnessPath||
 ['public','data',root,output,pinnedReaderPath,shadowPath].some(path=>within(officialIntakeCapture,path))))
 throw Error('Official intake preview requires pinned private replay and a separate prospective capture folder');
if((reviewedProof||reviewedDigest||reviewedOutput)&&
 (!reviewedProof||!reviewedDigest||!reviewedOutput||!pinnedReaderPath||officialIntakeCapture||incidentEnabled))
 throw Error('Reviewed ranked replay requires a pinned private replay and separate proof, digest, and output');
if(prospectiveRankedHosts&&(!officialIntakeCapture||reviewedProof||!pinnedReaderPath||
 prospectiveRankedHosts.length>40||prospectiveRankedHosts.some(host=>!/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/u.test(host))))
 throw Error('Prospective ranked capture requires pinned private replay, a bounded publisher allowlist and official intake, without reviewed claims');
if(prospectiveRankedHosts){
 const {realpath}=await import('node:fs/promises');
 const {basename}=await import('node:path');
 const roots=await Promise.all(['public','data'].map(path=>realpath(path)));
 const targets=await Promise.all([root,source,output,shadowPath].map(async path=>{
  const full=resolvePath(path);
  return realpath(full).catch(async e=>{
   if(e.code!=='ENOENT')throw e;
   return join(await realpath(dirname(full)),basename(full));
  });
 }));
 if(targets.some(path=>roots.some(dir=>within(path,dir))))throw Error('Prospective capture cannot write to live paths');
}
const read=async path=>JSON.parse(await readFile(path,'utf8'));
const optional=async path=>{try{return await read(path);}catch(e){if(e.code==='ENOENT')return null;throw e;}};
const atomic=async(path,data)=>{await writeFile(path+'.tmp',JSON.stringify(data));await rename(path+'.tmp',path);};
const atomicIfChanged=async(path,data)=>{const serialized=JSON.stringify(data);try{if(await readFile(path,'utf8')===serialized)return false;}catch(error){if(error.code!=='ENOENT')throw error;}await writeFile(path+'.tmp',serialized);await rename(path+'.tmp',path);return true;};
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const started=performance.now();
const sameMemberScope=(a,b)=>a.length===b.length&&a.every(url=>b.includes(url));
const policy=await read('config/insight_story_first.json'),rankPolicy=await read('config/insight_ranked_briefing.json');
const manifest=await read(join(root,'manifest.json'));
const records=(await Promise.all(manifest.shards.map(name=>read(join(root,name))))).flat();
const intake=intakeLedgerPath?await (async()=>{
    const {readIntakeArticleEvidence}=await import('./news-intelligence/ingest-article-evidence.mjs');
    const {projectLedgerAt}=await import('../src/services/newsIntelligence/ledgerAt.mjs');
    return readIntakeArticleEvidence({path:intakeLedgerPath,sha256:intakeLedgerSha,
     blocked:['public','data',root,source,output,pinnedReaderPath,shadowPath],
     reports:projectLedgerAt([records],manifest.referenceMs,policy.historyHours),cutoff:manifest.referenceMs});
})():null;
const lexical=await read(join(root,manifest.index)),semantic=await optional(join(root,'semantic-index.json'));
const entities=buildEntityIndex(records,await optional(join(root,'entity-index.json')),policy.relationshipVersion);
const recoverCache=async name=>{try{return await optional(join(root,name));}catch(error){console.warn('[Insight] rebuilding invalid cache',name,error.message);return null;}};
const priorRetrieval=await recoverCache('retrieval-cache.json'),priorScores=await recoverCache('semantic-score-cache.json'),priorRelationships=await recoverCache('relationship-cache.json');
const priorProjection=await recoverCache('story-projection-cache.json');
const projectionCache=incrementalCache(priorProjection,digest(['story-projection-v17-lsie',policy,rankPolicy]));
const retrieve=createCachedHybridRetriever(lexical,entities,semantic,records,policy,manifest.index,priorRetrieval,priorScores);
const server=await createServer({configFile:false,server:{middlewareMode:true,watch:null},appType:'custom',logLevel:'error'});
try{
 const {buildEvidenceGraph}=await server.ssrLoadModule('/scripts/insight-story-first/evidence-graph.mjs');
 const {buildPublishedRankAuthority}=await server.ssrLoadModule('/src/services/insightPublishedRankHistory.js');
 const {compactRankObservation}=await server.ssrLoadModule('/src/services/insightRankHistory.js');
 const {buildPublishedRankObservation}=await server.ssrLoadModule('/src/services/insightPublishedRankHistory.js');
 const {rankedInsightAnchors}=await server.ssrLoadModule('/src/services/insightRankAuthority.js');
 const {getDefaultSettings}=await server.ssrLoadModule('/src/utils/storage.js');
 const {sectionPreferenceKey}=await server.ssrLoadModule('/src/data/orchestrator/appSectionsRequest.js');
 const {fingerprintPreference}=await server.ssrLoadModule('/src/services/sectionRefreshState.js');
 const {distinctRankedAngles}=await server.ssrLoadModule('/src/services/insightRankedSelection.js');
 const {projectDailyAngles,countPublishedAngles,filterPublishedDays}=await server.ssrLoadModule('/src/services/insightDailyAngles.js');
 const {independentReportingOrigins,reportingOrigin}=await server.ssrLoadModule('/src/services/breakingNewsIntelligence.js');
 const {newsUrl}=await server.ssrLoadModule('/src/services/newsStoryIdentity.js');
 const {sourceOriginEvidence}=await server.ssrLoadModule('/src/services/insightSourceOrigin.js');
 const {summarizeInsightOrigins}=await server.ssrLoadModule('/src/services/insightOriginSummary.js');
 const {classifyReportingKind}=await server.ssrLoadModule('/src/services/insightNewsFacets.js');
 const {ownSourceText}=await server.ssrLoadModule('/src/services/insightStoryContext.js');
 const {editorialClaimKey}=await server.ssrLoadModule('/src/insight/src/cluster/sourceAssertion.js');
 const {canonicalPropositionKey}=await server.ssrLoadModule('/src/services/insightPropositionSemantics.js');
 let priorClaims=null;
 try{priorClaims=await optional(join(root,'editorial-claim-cache.json'));}catch(error){console.warn('[Insight] rebuilding invalid editorial cache:',error.message);}
 const graph=buildEvidenceGraph(records,manifest.referenceMs,policy.historyHours,policy,priorClaims,priorRelationships);
 const snapshot=await read(join(source,'sections_latest.json'));
 const settings=getDefaultSettings(),fingerprint=fingerprintPreference(sectionPreferenceKey(settings));
 const authority=buildPublishedRankAuthority(snapshot,settings,fingerprint);
 if(!authority)throw Error('No genuine ranked snapshot authority; retain previous publication');
 const rankCache=incrementalCache(await recoverCache('rank-snapshot-cache.json'),digest(['rank-snapshot-v1',authority.rankingPolicyVersion,fingerprint]));
 const {collectStoryFirstMedia,storyFirstArchiveMedia}=await server.ssrLoadModule('/src/services/insightStoryFirstMedia.js');
 const mediaIndex=new Map();
 collectStoryFirstMedia(mediaIndex,snapshot,manifest.referenceMs);
 const historicalObservation=snapshot=>{
  collectStoryFirstMedia(mediaIndex,snapshot,manifest.referenceMs);
  return rankCache.get(digest(snapshot),()=>buildPublishedRankObservation(snapshot,settings,fingerprint));
 };
 const historical=await readArchivedRankObservations(source,historicalObservation);
 const recovery=process.env.INSIGHT_RANK_ARCHIVE?await readArchivedRankObservations(process.env.INSIGHT_RANK_ARCHIVE,historicalObservation).catch(error=>({observations:[],warnings:[{file:process.env.INSIGHT_RANK_ARCHIVE,message:error.message}]})):{observations:[],warnings:[]};
 const rankLedger=reconcileRankLedger({current:compactRankObservation(authority),previous:await recoverCache('rank-ledger.json'),observations:[...historical.observations,...recovery.observations],referenceMs:manifest.referenceMs,historyHours:policy.historyHours,candidateLimit:rankPolicy.candidateLimit});
 const rankIndex=rankCandidateIndex(rankLedger);
 const rankCoverage={editionCount:rankLedger.editions.length,candidateCount:rankIndex.size,editionClocks:rankLedger.editions.map(e=>e.rankedAt),conflictingClocks:rankLedger.conflictingClocks};
 for(const warning of [...historical.warnings,...recovery.warnings])console.warn('[Insight rank archive]',warning.file,warning.message);
 const priorPublication=await optional(join(output,'manifest.json')).catch(error=>{console.warn('[Insight] previous manifest unreadable:',error.message);return null;});
 const anchors=historicalAnchors(rankLedger,rankedInsightAnchors(authority,authority.rankedAt),newsUrl),details=new Map(),audits=[];
 const rankedUrls=new Set(anchors.map(a=>a.url));
 const recordsByUrl=new Map(records.map(r=>[r.url,r]));
 let semanticAvailable=false;
 for(const {rank,rankedAt,sourceSnapshotHash,provenance,story,url} of anchors){
  const anchorUrl=url,id=graph.lookup(anchorUrl);
  if(!id){audits.push({rank,rankedAt,sourceSnapshotHash,anchorUrl,status:'missing-or-ambiguous-source'});continue;}
  const candidates=retrieve.query(id);semanticAvailable||=candidates.semanticAvailable;
  const result=graph.evolve(graph.query(id,candidates.rows));
  const rows=result.members.map(row=>({...row,kind:classifyReportingKind(row)}));
  // Cache only the pure editorial projection by its exact member content
  // and metadata. Revisions, rank and evolution evidence are rebuilt.
  const cutoff=manifest.referenceMs-policy.historyHours*3600000;
  const projectionCutoff=rows.some(row=>row.publishedAt<cutoff)?cutoff:null;
  const projectionKey=digest([projectionCutoff,rows.map(({firstObservedAt,lastObservedAt,observedAt,...row})=>row)]);
  const {days,angleLabels,angleCount,reportingOrigins,originSummary,knowledge,editorial,information}=projectionCache.get(projectionKey,()=>{
   const claimKey=c=>canonicalPropositionKey(editorialClaimKey(c));
   const angles=supplementTypedClaims(distinctRankedAngles(rows),rows,{claimKey,ownSourceText});
   const rawDays=projectDailyAngles(angles,claimKey,(text,row)=>proceduralClaimIdentity(text,row,policy.referenceIdentity),reportingOrigin,sourceOriginEvidence);
   // The producer applies the same retention projection as the reader, even
   // for a full window. Null means every contributing row is in-window.
   const days=attachTypedStatements(filterPublishedDays(rawDays,projectionCutoff??-Infinity),rows,{claimKey,ownSourceText});
   return {days,information:buildIssueInformation(days),editorial:editorialEvidence(days),knowledge:buildIssueKnowledge(days),angleLabels:[...new Set(days.flatMap(day=>day.angles.map(a=>a.label)))],angleCount:countPublishedAngles(days),reportingOrigins:independentReportingOrigins(rows),originSummary:summarizeInsightOrigins(rows.map(row=>({...row,reportingOrigin:reportingOrigin(row),originEvidence:sourceOriginEvidence(row)})))};
  });
  const memberUrls=[...new Set(rows.map(row=>row.url))];
   const historicalRankEvidence=storyRankEvidence(memberUrls,rankIndex);
   const knowledgeState={version:knowledge.version,typedTrackCount:knowledge.typedTrackCount,untypedContributionCount:knowledge.untypedContributionCount,reportedDifferenceCount:knowledge.reportedDifferenceCount,differences:knowledge.differences,newDetails:knowledge.newDetails,distinctPerspectives:knowledge.distinctPerspectives};
  const eligible=editorial.contributions>=rankPolicy.minimumDistinctAngles&&days.length>0;
  audits.push({rank,rankedAt,sourceSnapshotHash,anchorUrl,storyId:result.storyId,storyIdentity:result.storyIdentity,status:eligible?'selected-candidate':'insufficient-claims',editorial,candidateCount:candidates.total,verifiedMembers:rows.length,angleCount,angleLabels,reportingOrigins,dayCounts:days.map(d=>({day:d.day,angles:d.angleCount,claims:d.claimCount})),memberUrls,edges:result.edges,evolution:result.evolution,extended:result.extended,occurrenceWitnesses:result.occurrenceWitnesses,historicalOutsideRank:memberUrls.filter(url=>!rankedUrls.has(url)).length,historicalRankEvidence,knowledge});
  if(!eligible)continue;
  // Evaluate all historical anchors before selecting the configured limit.
  // Stable issue keys require a current unambiguous direct witness. Do not
  // inherit an old publication ID merely from member URL overlap.
  let idKey=result.storyId;
  const reciprocal=[...details.entries()].filter(([,entry])=>entry.detail.memberUrls.includes(anchorUrl)&&entry.rankAnchors.every(a=>memberUrls.includes(a.url))&&sameMemberScope(entry.detail.memberUrls,memberUrls));
  if(reciprocal.length===1)idKey=reciprocal[0][0];
  const priorScope=details.get(idKey);
  if(priorScope&&(!priorScope.detail.memberUrls.includes(anchorUrl)||!priorScope.rankAnchors.every(a=>memberUrls.includes(a.url))||!sameMemberScope(priorScope.detail.memberUrls,memberUrls)))idKey='report:'+hash(anchorUrl);
  const revisions=observedSourceRevisions(memberUrls.map(url=>recordsByUrl.get(graph.lookup(url))).filter(Boolean),manifest.referenceMs,policy.historyHours);
  const leadTitle=rows.find(row=>row.url===anchorUrl)?.title||story.title;
  const detail={id:idKey,title:leadTitle,anchorUrl,memberUrls,historyHours:policy.historyHours,fullWindowProjected:true,reportDayCount:new Set(rows.map(r=>new Date(r.publishedAt).toISOString().slice(0,10))).size,evolution:result.evolution,knowledgeState,information,historicalRankEvidence,editorialEvidence:editorial,days,angleLabels,angleCount,reportingOrigins,originSummary,reportCount:rows.length,...(revisions.length?{revisions}:{})};
  // Only a source-verified direct scope may group ranked anchors; unrelated
  // reports cannot become a group through a chain of semantic neighbours.
  const prior=details.get(idKey);
  if(prior){
   // Never substitute a broader anchor's source set under the earlier lead.
   // Different scopes remain separately inspectable; the existing presentation
   // grouping may associate supported variants without unioning their claims.
   prior.rankAnchors.push({url:anchorUrl,rank,rankedAt,sourceSnapshotHash,provenance});continue;
  }
  details.set(idKey,{detail,rankAnchors:[{url:anchorUrl,rank,rankedAt,sourceSnapshotHash,provenance}],imageUrl:story.imageUrl||null});
 }
 await mkdir(output,{recursive:true});
 const previousPublication=priorPublication;
 const candidates=[];
 const agePolicy=validateAgePolicy(rankPolicy.ageDegradation);
 // Carry the source-dated age only from the exact verified previous pool,
 // and only across unchanged anchor/identity with overlapping source scope.
 const priorPoolFile=previousPublication?.candidatePool?.file;
 let priorAgeById=new Map();
 if(/^candidates-[a-f0-9]{64}\.json$/.test(priorPoolFile||'')){
  const pool=await optional(join(output,priorPoolFile)).catch(()=>null);
  if(pool?.referenceMs===previousPublication.referenceMs&&Array.isArray(pool.stories)&&'candidates-'+hash(pool)+'.json'===priorPoolFile)priorAgeById=new Map(pool.stories.map(s=>[s.id,s]));
 }
 const scoring={weights:rankPolicy.editorialWeights,candidateLimit:rankPolicy.candidateLimit,referenceMs:manifest.referenceMs,historyHours:policy.historyHours};
 for(const entry of details.values()){
  entry.detail.reportedMilestones=buildReportedMilestones(entry.detail.days,entry.detail.title);
  entry.detail.editorialScore=editorialScore(entry.detail,scoring);
  entry.detail.editorialAge=deriveEditorialAge(entry.detail,manifest.referenceMs,agePolicy,priorAgeById.get(entry.detail.id));
 }
 for(const {detail,rankAnchors,imageUrl} of [...details.values()].sort(compareEditorial)){
  const file='detail-'+hash(detail)+'.json';await atomicIfChanged(join(output,file),detail);
  candidates.push({id:detail.id,title:detail.title,rankAnchors,memberUrls:detail.memberUrls,angleLabels:detail.angleLabels,angleCount:detail.angleCount,reportCount:detail.reportCount,originCount:detail.reportingOrigins.length,originSummary:detail.originSummary,dayCount:detail.days.length,reportDayCount:detail.reportDayCount,reportedDifferenceCount:detail.knowledgeState.reportedDifferenceCount,perspectiveCount:detail.knowledgeState.distinctPerspectives.length,historicalRankEditionCount:detail.historicalRankEvidence.length,editorialEvidence:detail.editorialEvidence,editorialScore:detail.editorialScore,editorialAge:detail.editorialAge,rankHighlight:[...detail.historicalRankEvidence].sort((a,b)=>a.rank-b.rank||b.rankedAt-a.rankedAt)[0]||null,detail:file,anchorUrl:detail.anchorUrl,imageUrl,imageMedia:storyFirstArchiveMedia(mediaIndex,detail.anchorUrl)});
 }
 const legacyGrouped=orderAgeAdjustedIssues(groupIssueCandidates(candidates,audits,new Map([...details.values()].map(x=>[x.detail.id,x.detail]))),manifest.referenceMs,agePolicy);
 let grouped=legacyGrouped,incidentAuthority=null,editionIntegrity=null;
 if(shadowPath||freshnessPath||incidentEnabled||integrityEnabled){
  const articleWitnessLedger=witnessPath?await read(witnessPath):null;
  const build=async({activeLimit,previous,namespace,followedIds=[],readerRows=legacyGrouped,boundIntake=articleWitnessLedger,officialScopes=new Map(),witnessReferenceMs=manifest.referenceMs})=>{
   const {buildNewsIntelligenceShadow}=await import('./news-intelligence/shadow-publication.mjs');
   const commonPolicy=await read('config/news_intelligence.json');
   const currentRank=rankLedger.editions.find(e=>e.rankedAt===authority.rankedAt);
   if(!currentRank)throw Error('Current rank observation missing');
   const buzzRows=[...(snapshot.sections?.technology||[]),...(snapshot.sections?.entertainment||[])];
   return buildNewsIntelligenceShadow({server,records,referenceMs:manifest.referenceMs,semantic,policy:commonPolicy,sourcePolicy:policy,activeLimit,mainRows:currentRank.rows,insightRows:readerRows,buzzRows,followedIds,storyLimit:rankPolicy.storyLimit,canonicalUrl:url=>url?newsUrl({url}):null,previous,namespace,articleWitnessLedger:boundIntake,officialScopes,witnessReferenceMs});
  };
  if(integrityEnabled){
    const {prepareEditionIntake}=await import('./news-intelligence/edition-intake.mjs');
    const {projectEditionIntegrity}=await import('./insight-story-first/edition-integrity.mjs');
    const {deriveFreshnessEvidence}=await import('./news-intelligence/insight-freshness-evidence.mjs');
    const {reconcileAdmissionLedger,admissionIndex}=await import('./insight-story-first/admission-ledger.mjs');
    const {prepareMaterialUpdates}=await import('./insight-story-first/material-update-projection.mjs');
    const {projectLedgerAt}=await import('../src/services/newsIntelligence/ledgerAt.mjs');
    const common=await read('config/news_intelligence.json');
    const reports=projectLedgerAt([records],manifest.referenceMs,policy.historyHours);
    const rankedUrls=new Set(legacyGrouped.flatMap(r=>[r.anchorUrl,...(r.rankAnchors??[]).map(a=>a.url)]));
    const priorityAnchors=[...(previousPublication?.stories??[]).map(s=>s.anchorUrl),
     ...(rankLedger.editions.find(e=>e.rankedAt===authority.rankedAt)?.rows??[]).map(r=>r.url)].filter(u=>rankedUrls.has(u));
    const {bindFeedIncidentEvidence,reconcileSourceWitnesses}=await import('./news-intelligence/feed-incident-evidence.mjs');
    const {verifyNativeFeedBatch}=await import('./news-intelligence/feed-byte-custody.mjs');
    const feedConfig=await read('config/insight_sources.json');
    const {nativeAcquisitionBasis}=await import('./insight-story-first/source-acquisition-basis.mjs');
    const nativeBasis=nativeAcquisitionBasis(manifest,await optional(join(source,'insight_latest.json')),snapshot);
    const batch=nativeBasis.sourceReferenceMs?await verifyNativeFeedBatch(join(source,'insight_feed_evidence.json'),nativeBasis.sourceReferenceMs,feedConfig):
     {version:2,sourceReferenceMs:null,records:[],decisions:[],warning:nativeBasis.warning};
    const feedEvidence=bindFeedIncidentEvidence({batch,prior:(await recoverCache('edition-feed-evidence.json'))?.retained??[],reports,
      sourceReferenceMs:nativeBasis.sourceReferenceMs,decisionAt:Date.now(),feedConfig,sourcePolicy:rankPolicy.editionIntegrity,mentionPolicy:common.mentionPolicy});
    const {discoverOfficialSourceLinks}=await import('./news-intelligence/official-link-discovery.mjs');
    const officialLinks=discoverOfficialSourceLinks({batch,verifiedVersions:feedEvidence.verifiedVersions,policy:rankPolicy.editionIntegrity,rankedUrls});
    const capture=await prepareEditionIntake({reports,sourceReferenceMs:manifest.referenceMs,ranked:legacyGrouped,priorityAnchors,officialLinks,
     prior:await recoverCache('edition-article-witnesses.json'),policy:rankPolicy.editionIntegrity,mentionPolicy:common.mentionPolicy});
    const decisionAt=capture.diagnostics.sealedAt;
    const sourceWitnesses=reconcileSourceWitnesses(capture.ledger.records,feedEvidence.witnesses,common.mentionPolicy);
    const combinedIntake={...capture.ledger,records:sourceWitnesses.records};
    await atomicIfChanged(join(root,'edition-feed-evidence.json'),{...feedEvidence,byteDecisions:batch.decisions,conflicts:sourceWitnesses.conflicts,referenceMs:decisionAt});
    capture.diagnostics.feedEvidence={...feedEvidence.metrics,nativeAcquisitionBasis:nativeBasis,rankedVerified:new Set(feedEvidence.verifiedVersions.filter(r=>rankedUrls.has(r.url)).map(r=>r.url)).size,conflicts:sourceWitnesses.conflicts.length};
    const {eligibleOfficialReportScopes}=await import('../src/services/newsIntelligence/officialIncidentScopes.mjs');
    const officialScopes=eligibleOfficialReportScopes({reports,receipts:capture.official.receipts,referenceMs:decisionAt,policy:common.mentionPolicy,sourcePolicy:rankPolicy.editionIntegrity});
    await atomicIfChanged(join(root,'edition-official-evidence.json'),{...capture.official,discoveredLinks:officialLinks,referenceMs:decisionAt,scopes:[...officialScopes]});
    const admissionLedger=reconcileAdmissionLedger({prior:await recoverCache('edition-admission-ledger.json'),
     rankLedger:rankLedger.editions,decisionAt,candidateLimit:rankPolicy.candidateLimit});
    const detailRows=[...details.values()].map(x=>x.detail);
    const originOf=r=>{const o=sourceOriginEvidence(r);return {...o,key:o.agency?'agency:'+o.agency:r.sourceGroup?'publisher:'+r.sourceGroup:null};};
    const {buildMaterialProcessIndex}=await import('./news-intelligence/material-process-index.mjs');
    const processIndex=buildMaterialProcessIndex({reports,ranked:legacyGrouped,decisionAt,processPolicy:{...rankPolicy.editionIntegrity.materialProcessPolicy,mentionPolicy:common.mentionPolicy},
     originOf,nativeVersions:feedEvidence.verifiedVersions,priorStageClocks:(await recoverCache('edition-process-evidence.json'))?.stageClocks??[],updateHours:rankPolicy.editionIntegrity.materialUpdateHours});
    await atomicIfChanged(join(root,'edition-process-evidence.json'),{...processIndex,referenceMs:decisionAt});
    const material=prepareMaterialUpdates({details:detailRows,reports,ranked:legacyGrouped,decisionAt,rankPolicy,sourcePolicy:policy,agePolicy,processTransitions:processIndex.transitions});
    const updateRows=material.entries.map(x=>x.row);
    const priorMaterial=await recoverCache('edition-material-events.json');
    let registry=null,verifiedUpdates=[],warning=null,materialEvents=priorMaterial?.entries??[];
    try{
     const incident=await build({activeLimit:rankPolicy.editionIntegrity.activeReportLimit,previous:await recoverCache('edition-incident-cache.json'),
      namespace:'cnie-insight',readerRows:[...legacyGrouped,...updateRows,...material.witnessRows],boundIntake:combinedIntake,officialScopes,witnessReferenceMs:decisionAt});
     if(!incident.publication.consumers.metrics.mainOrderPreserved)throw Error('Main rank order changed');
     registry=incident.publication.registry;
     const evidence=deriveFreshnessEvidence({details:detailRows,reports,registry,policy:common.mentionPolicy,
      referenceMs:decisionAt,priorMaterialEvents:materialEvents,updateHours:rankPolicy.editionIntegrity.materialUpdateHours,
      processPolicy:{...rankPolicy.editionIntegrity.materialProcessPolicy,mentionPolicy:common.mentionPolicy},originOf,processTransitions:processIndex.transitions});
     verifiedUpdates=evidence.verifiedUpdates;materialEvents=evidence.materialEvents;
     await atomicIfChanged(join(root,'edition-incident-cache.json'),incident.cache);
    }catch(error){warning=error.message;console.warn('[Insight] Identity evidence unavailable; uncertain stories remain separate:',warning);}
    const result=projectEditionIntegrity({candidates:legacyGrouped,rankLedger:rankLedger.editions,registry,verifiedUpdates,
     decisionAt,rankPolicy,agePolicy,admissions:admissionIndex(admissionLedger),updateRows});
    grouped=result.ranked;
    for(const entry of material.entries)if(grouped.some(s=>s.id===entry.row.id)){
     await atomicIfChanged(join(output,entry.row.detail),entry.detail);candidates.push(entry.row);
    }
    await atomicIfChanged(join(root,'edition-admission-ledger.json'),admissionLedger);
    await atomicIfChanged(join(root,'edition-material-events.json'),{version:1,referenceMs:decisionAt,entries:materialEvents});
    incidentAuthority={version:1,mode:registry?'source-supported':'unresolved',...result.incident,...(warning?{warning}:{})};
    editionIntegrity={version:1,decisionAt,sourceReferenceMs:manifest.referenceMs,rankedAt:authority.rankedAt,
     sourceManifestSha256:hash(manifest),clock:result.clock,metrics:result.metrics,admissionCount:admissionLedger.entries.length,materialCandidates:material.entries.length,materialEventCount:materialEvents.length,processEvidence:processIndex.metrics,officialScopes:officialScopes.size,capture:capture.diagnostics,...(warning?{warning}:{})};
    await atomicIfChanged(join(root,'edition-article-witnesses.json'),capture.ledger);
    if(capture.receipt)await atomicIfChanged(join(root,'edition-intake-receipt.json'),capture.receipt);
    await atomicIfChanged(join(root,'edition-integrity-audit.json'),{...editionIntegrity,decisions:result.decisions,verifiedUpdates});
   }
   if(freshnessPath){
   const {deriveFreshnessEvidence}=await import('./news-intelligence/insight-freshness-evidence.mjs');
   const {projectInsightFreshness}=await import('../src/services/newsIntelligence/insightFreshness.mjs');
   const {projectLedgerAt}=await import('../src/services/newsIntelligence/ledgerAt.mjs');
   const common=await read('config/news_intelligence.json');
   const snapshot=await build({activeLimit:Number(arg('--cnie-active-limit')??300),previous:null,namespace:'cnie-insight-witness-shadow'});
   if(!snapshot.publication.consumers.metrics.mainOrderPreserved)throw Error('Main rank order changed during freshness replay');
   const projected=projectLedgerAt([records],manifest.referenceMs,policy.historyHours);
   const evidence=deriveFreshnessEvidence({details:[...details.values()].map(x=>x.detail),reports:projected,
    registry:snapshot.publication.registry,policy:common.mentionPolicy,referenceMs:manifest.referenceMs});
   const projection=projectInsightFreshness({ranked:legacyGrouped,rankLedger:rankLedger.editions,referenceMs:manifest.referenceMs,
    verifiedUpdates:evidence.verifiedUpdates,limit:rankPolicy.storyLimit});
   const summarize=rows=>rows.map(r=>({id:r.id,title:r.title,anchorUrl:r.anchorUrl,detail:r.detail,alternateBriefings:r.alternateBriefings??[]}));
   const receipt={version:1,mode:'shadow-only',referenceMs:manifest.referenceMs,sourceBriefings:legacyGrouped.length,
    mainOrderPreserved:true,metrics:evidence.metrics,baseline:summarize(selectDistinctIssues(legacyGrouped,rankPolicy.storyLimit)),
    shadow:summarize(projection.stories),clock:projection.clock,decisions:projection.decisions};
   await mkdir(dirname(resolvePath(freshnessPath)),{recursive:true});await atomic(resolvePath(freshnessPath),receipt);
   console.log('[Insight freshness shadow]',JSON.stringify({sourceBriefings:receipt.sourceBriefings,
    qualifiedUpdates:evidence.metrics.qualifiedUpdates,visible:receipt.shadow.length,published:false}));
  }
  if(incidentEnabled&&!integrityEnabled){
   try{
    const incident=await build({activeLimit:Number(arg('--cnie-active-limit')??300),previous:await recoverCache('insight-incident-cache.json'),namespace:'cnie-insight'});
    if(!incident.publication.consumers.metrics.mainOrderPreserved)throw Error('Main rank order unexpectedly changed');
    const projection=applyIncidentAuthority(legacyGrouped,incident.publication.registry);
    await atomicIfChanged(join(root,'insight-incident-cache.json'),incident.cache);
    incidentAuthority={version:1,mode:'source-supported',snapshotId:incident.publication.registry.snapshotId,verifiedBriefings:projection.verifiedBriefings,verifiedEpisodes:projection.verifiedEpisodes,presentation:projection.presentation};
    grouped=projection.stories;
    console.log('[Insight incident authority]',JSON.stringify(incidentAuthority));
   }catch(error){
    incidentAuthority={version:1,mode:'legacy-fallback',reason:'incident-resolution-unavailable'};
    console.warn('[Insight incident authority] Retaining existing grouping:',error.message);
   }
  }
  if(shadowPath)try{
   const resolvedShadow=resolvePath(shadowPath),liveDirectory=resolvePath(output);
   if(resolvedShadow===liveDirectory||resolvedShadow.startsWith(liveDirectory+'/')||resolvedShadow.startsWith(liveDirectory+'\\'))throw Error('Use a separate CNIE shadow output path');
   const shadowCachePath=arg('--cnie-shadow-cache');
   const followingPath=arg('--cnie-followed-ids');
   let pinned=null;
   if(pinnedReaderPath){
    const {readPinnedReaderEdition}=await import('./news-intelligence/pinned-reader-edition.mjs');
    pinned=await readPinnedReaderEdition(pinnedReaderPath,{referenceMs:manifest.referenceMs,rankedAt:authority.rankedAt,
     rankingPolicyVersion:authority.rankingPolicyVersion,preferenceFingerprint:authority.preferenceFingerprint,manifestSha256:pinnedManifestSha});
   }
   const readerRows=pinned?.pool.stories??legacyGrouped;
   const shadow=await build({boundIntake:intake?.ledger??articleWitnessLedger,activeLimit:Number(arg('--cnie-active-limit')??300),previous:pinned?null:shadowCachePath?await optional(shadowCachePath):null,
    followedIds:followingPath?await read(followingPath):[],readerRows,...((witnessPath||pinned)?{namespace:'cnie-insight-witness-shadow'}:{})});
   if(intake)shadow.publication.intakeArticleEvidence={sha256:intakeLedgerSha,admitted:intake.ledger.records.length,decisions:intake.decisions,published:false};
   if(witnessPath||pinned){
    if(!shadow.publication.consumers.metrics.mainOrderPreserved)throw Error('Main rank order unexpectedly changed');
    const projection=applyIncidentAuthority(readerRows,shadow.publication.registry);
    const custody=rows=>JSON.stringify(rows.map(r=>[r.id,r.rankAnchors,r.anchorUrl,r.memberUrls,r.detail]));
    if(custody(readerRows)!==custody(projection.stories))throw Error('Insight source or rank custody changed');
    const summarize=rows=>selectDistinctIssues(rows,rankPolicy.storyLimit).map(r=>({id:r.id,anchorUrl:r.anchorUrl,alternateIds:(r.alternateBriefings??[]).map(a=>a.id)}));
    shadow.publication.insightWitnessProjection={baseline:summarize(readerRows),shadow:summarize(projection.stories),briefings:readerRows.length,
     incidentAuthority:projection.presentation,...(pinned?{manifestSha256:pinned.manifestSha256,poolFile:pinned.manifest.candidatePool.file}:{}),published:false};
   }
   if(exactAttachmentAudit){
    const {auditExactOccurrenceAttachments}=await import('./news-intelligence/insight-exact-occurrence-shadow.mjs');
    const {projectLedgerAt}=await import('../src/services/newsIntelligence/ledgerAt.mjs');
    const common=await read('config/news_intelligence.json');
    const tracked=[...new Set(readerRows.flatMap(r=>[r.anchorUrl,...(r.rankAnchors??[]).map(a=>a.url)]).filter(Boolean))];
    shadow.publication.exactOccurrenceAttachmentAudit=auditExactOccurrenceAttachments({registry:shadow.publication.registry,
     reports:projectLedgerAt([records],manifest.referenceMs,policy.historyHours),trackedUrls:tracked,referenceMs:manifest.referenceMs,
     policy:common.mentionPolicy,originEvidence:sourceOriginEvidence});
   }
   if(officialIntakeCapture){
    const {realpath}=await import('node:fs/promises');
    const actualCapture=await realpath(officialIntakeCapture);
    if(['public','data',root,output,pinnedReaderPath,shadowPath].some(path=>within(actualCapture,path)))
     throw Error('Official intake capture resolved into an archive or output path');
    const {prepareProspectiveAzureIntake,readProspectiveReferenceCapture}=await import('./news-intelligence/replay-azure-official-reference.mjs');
    const {projectOfficialIntakePreview}=await import('./news-intelligence/project-official-intake-preview.mjs');
    const input=await readProspectiveReferenceCapture(actualCapture);
    const prepare=input.adapter==='pib-mine'
     ? (await import('./news-intelligence/replay-pib-mine-reference.mjs')).prepareProspectivePibMineIntake
     : prepareProspectiveAzureIntake;
    const prepared=prepare(input);
    // Date the intake by its actual new observation clock. Never try to
    // place these versions in the frozen edition / normal ranked pool.
    if(input.referenceMs<=manifest.referenceMs||
      [input.official,input.other,input.analyst,input.later,input.early].some(c=>c.observedAt<=manifest.referenceMs))
     throw Error('Prospective source records must be observed after the frozen reference');
    const {authority,claims,referenceMs}=prepared;
    if(prospectiveRankedHosts){
     const {captureProspectiveRankedEvidence}=await import('./news-intelligence/prospective-ranked-capture.mjs');
     const {projectLedgerAt}=await import('../src/services/newsIntelligence/ledgerAt.mjs');
     const common=await read('config/news_intelligence.json');
     shadow.publication.prospectiveRankedCapture=await captureProspectiveRankedEvidence({pinned,
      reports:projectLedgerAt([records],manifest.referenceMs,policy.historyHours),policy:common.mentionPolicy,
      authority,rankLedger:rankLedger.editions,allowedHosts:prospectiveRankedHosts,limit:rankPolicy.storyLimit});
    }
    const preview=projectOfficialIntakePreview({authority,claims,referenceMs});
    const empty=projectOfficialIntakePreview({authority:[],claims,referenceMs});
    const earlier=projectOfficialIntakePreview({authority,claims,referenceMs:manifest.referenceMs});
    const conflicting=projectOfficialIntakePreview({authority,claims:prepared.wrongClaim?[prepared.wrongClaim]:[],referenceMs});
    const oneOrigin=projectOfficialIntakePreview({authority:authority.map(a=>({...a,evidence:a.evidence.slice(0,1)})),claims,referenceMs});
    const sourceControls=input.adapter==='pib-mine'?{
     sameIssuerSecondDocument:prepare({...input,analyst:input.other}).authority.length,
     declaredSourceDerivative:prepare({...input,analyst:input.early}).authority.length,
    }:{};
    const decor=card=>({...card,headline:prepared.results.sourceEvidence.later.title,sourceUrl:input.later.url});
    shadow.publication.officialIntakePreview={mode:'prospective-private-publisher-preview',archiveReferenceMs:manifest.referenceMs,
     sourceAdapter:input.adapter,intakeReferenceMs:referenceMs,manifestSha256:pinned.manifestSha256,initialAuthorityCount:0,
     officialRecordsParsed:Number(Boolean(prepared.results.sourceEvidence.official)),
     independentlyScopedAuthorityCount:authority.length,sourceClaimsParsed:claims.length,
     cards:preview.cards.map(decor),decisions:preview.decisions,
     controls:{noSeed:empty.cards.length,beforeIntake:earlier.cards.length,wrongScope:conflicting.cards.length,oneOrigin:oneOrigin.cards.length,...sourceControls},
     mainOrderPreserved:true,normalRankedCards:shadow.publication.insightWitnessProjection.baseline.length,
     ...(input.adapter==='pib-mine'?{scopedSourceEvidence:prepared.results.sourceEvidence}:{}),
     sourceCaptureDigests:Object.fromEntries(['official','other','analyst','later','early'].map(k=>[k,input[k].pageSha256])),
     published:false};
   }
   if(reviewedProof){
    const {writeReviewedRankedPreview}=await import('./news-intelligence/reviewed-ranked-preview.mjs');
    shadow.publication.reviewedRankedPreview=await writeReviewedRankedPreview({proofPath:reviewedProof,
     proofDigest:reviewedDigest,destination:reviewedOutput,pinnedPath:pinnedReaderPath,pinned,rankLedger:rankLedger.editions,
     blocked:['public','data',root,source,output,pinnedReaderPath,shadowPath],limit:rankPolicy.storyLimit});
   }
   await mkdir(dirname(resolvedShadow),{recursive:true});await atomic(resolvedShadow,shadow.publication);
   if(shadowCachePath){await mkdir(dirname(shadowCachePath),{recursive:true});await atomic(shadowCachePath,shadow.cache);}
   console.log('[CNIE shadow]',JSON.stringify(shadow.publication.metrics));
  }catch(error){if(pinnedReaderPath)throw error;console.warn('[CNIE shadow] Non-blocking shadow computation:',error.message);}
 }
 const issueCount=new Set(grouped.map(s=>s.issueGroup)).size;
 const summaries=selectDistinctIssues(grouped,rankPolicy.storyLimit);
 const pool={version:1,referenceMs:manifest.referenceMs,preferenceFingerprint:authority.preferenceFingerprint,rankingPolicyVersion:authority.rankingPolicyVersion,agePolicy,...(editionIntegrity?{editionIntegrity}:{}),...(incidentAuthority?{incidentAuthority}:{}),stories:grouped};
 const poolFile='candidates-'+hash(pool)+'.json';await atomicIfChanged(join(output,poolFile),pool);
 const publication={version:1,candidatePool:{file:poolFile,count:grouped.length,issueCount},selectionMode:'rolling-evidence',rankedAt:authority.rankedAt,referenceMs:manifest.referenceMs,rankingPolicyVersion:authority.rankingPolicyVersion,preferenceFingerprint:authority.preferenceFingerprint,rankedCount:authority.rows.length,rankDiagnostics:authority.rankDiagnostics||null,semanticAvailable,rankCoverage,...(editionIntegrity?{editionIntegrity}:{}),...(incidentAuthority?{incidentAuthority}:{}),editorialPolicy:{version:1,weights:validateEditorialWeights(rankPolicy.editorialWeights),ageDegradation:agePolicy},stories:summaries};
 // Publish full reader edition as one Git transaction. The rank trace and
 // unresolved evidence remain in producer storage, never in browser payload.
 if(graph.cache!==priorClaims)await atomic(join(root,'editorial-claim-cache.json'),graph.cache);
 const projected=projectionCache.snapshot();if(projected!==priorProjection)await atomic(join(root,'story-projection-cache.json'),projected);
 await atomicIfChanged(join(root,'entity-index.json'),{version:entities.version,documents:entities.documents});
 const relationships=graph.relationshipCache(),retrievalCache=retrieve.snapshot(),scoreSnapshot=retrieve.scoreSnapshot();
 if(relationships!==priorRelationships)await atomic(join(root,'relationship-cache.json'),relationships);
 if(retrievalCache!==priorRetrieval)await atomic(join(root,'retrieval-cache.json'),retrievalCache);
 if(scoreSnapshot!==priorScores)await atomic(join(root,'semantic-score-cache.json'),scoreSnapshot);
 await atomicIfChanged(join(root,'rank-ledger.json'),rankLedger);
 await atomicIfChanged(join(root,'rank-snapshot-cache.json'),rankCache.snapshot());
 await atomicIfChanged(join(root,'issue-memory.json'),reconcileIssueMemory(await recoverCache('issue-memory.json'),audits,manifest.referenceMs,policy.historyHours));
 await atomicIfChanged(join(root,'story-identity-registry.json'),storyIdentityRegistry(audits,manifest.referenceMs));
 await atomic(join(root,'relationship-audit.json'),{version:policy.relationshipVersion,ledgerIndex:manifest.index,referenceMs:manifest.referenceMs,metrics:{...graph.metrics,rankSnapshots:rankCache.metrics,storyProjection:projectionCache.metrics,retrieval:retrieve.metrics,semanticScores:retrieve.scoreMetrics,projectionMs:Math.round(performance.now()-started)},rankDiagnostics:authority.rankDiagnostics||null,rankCoverage,anchors:audits});
 // No eligible new contribution is a real diagnostic, not permission to
 // replace a previously readable edition. Preserve its original clock.
 const publicationRecovery=(!editionIntegrity&&!summaries.length)||!previousPublication?.stories?.length||previousPublication.referenceMs>publication.referenceMs
  ?await recoverReaderEdition(output,publication,atomicIfChanged):null;
 if((!editionIntegrity&&!summaries.length)||publicationRecovery?.retained){
  console.warn('[Insight] Empty or older projection; retaining available complete edition, if any');
 }else{
 const rotation=await preparePreviousEdition(output,previousPublication,publication,atomicIfChanged);
 await atomicIfChanged(join(output,'manifest.json'),publication);
 if(!rotation.unchanged){
  const keep=new Set([...candidates.map(x=>x.detail),poolFile,...rotation.keep]);
  for(const name of await readdir(output))if(/^(?:detail|candidates)-[a-f0-9]{64}\.json$/.test(name)&&!keep.has(name))await unlink(join(output,name));
 }
 }
 console.log(JSON.stringify({ledger:manifest.metrics,entity:entities.metrics,graph:graph.metrics,rankSnapshots:rankCache.metrics,storyProjection:projectionCache.metrics,retrieval:retrieve.metrics,semanticScores:retrieve.scoreMetrics,projectionMs:Math.round(performance.now()-started),ranked:anchors.length,sourceEligibleAnchors:audits.filter(a=>a.status!=='missing-or-ambiguous-source').length,eligible:details.size,issueCount,selected:summaries.length,semanticAvailable,manifestGzip:gzipSync(JSON.stringify(publication)).length,poolGzip:gzipSync(JSON.stringify(pool)).length,detailGzipMax:Math.max(0,...[...details.values()].map(x=>gzipSync(JSON.stringify(x.detail)).length))}));
}finally{await server.close();}
