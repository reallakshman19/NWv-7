import {captureIntakeArticleEvidence,bindIntakeArticleEvidence,evidenceDigest} from './ingest-article-evidence.mjs';
import {reportPublisherTarget,validPublisherRoute} from './publisher-route.mjs';
import {captureOfficialReleases} from './official-release-evidence.mjs';
import {readBoundArticleClock} from './prospective-source-clocks.mjs';
import {ARTICLE_WITNESS_SCHEMA,versionEvidenceKey} from '../../src/services/newsIntelligence/articleWitnesses.mjs';

// Acquisition and decision clocks are intentionally distinct. An append-only
// version proof can be bound to a later edition, never backfilled into one.
export async function prepareEditionIntake({reports,sourceReferenceMs,ranked,priorityAnchors=[],prior,policy,mentionPolicy,officialLinks=[],now=Date.now}){
 if(!Number.isSafeInteger(sourceReferenceMs)||sourceReferenceMs<=0||sourceReferenceMs>now()||
   !Array.isArray(policy?.articleEvidenceHosts)||!policy.articleEvidenceHosts.length)throw Error('Explicit acquisition basis and roster required');
 const start=now();
 const current=new Map(reports.map(r=>[r.url,r]));
 const priorityUrls=[...new Set([...priorityAnchors,...ranked.flatMap(r=>[r.anchorUrl,...(r.rankAnchors??[]).map(a=>a.url)])].filter(Boolean))];
 const retainedPolicy={hours:policy.retainedRankedCaptureHours,limit:policy.retainedRankedCaptureLimit};
 const retained=new Map(),routeHosts=new Set(policy.articleEvidenceHosts);
 for(const row of prior?.records??[]){
  const report=current.get(row.url);
  if(report&&row.reportKey===versionEvidenceKey(report)&&row.precision==='dated-unit'&&readBoundArticleClock(row,report,start)?.bound&&
   (!row.sourceRoute||validPublisherRoute(row.sourceRoute,reportPublisherTarget(report,routeHosts)?.href,routeHosts)))
   retained.set(row.url,row);
 }
 const officialPromise=captureOfficialReleases({reports,policy,mentionPolicy,discovered:officialLinks,now}).catch(error=>({receipts:[],diagnostics:[{status:'unavailable',reason:error.message}]}));
 let bound=[],capture=null,warning=null,decisions=[];
 try{
  capture=await captureIntakeArticleEvidence({reports,allowedHosts:policy.articleEvidenceHosts,policy:mentionPolicy,now,priorityUrls,retainedPolicy,skipUrls:[...retained.keys()]});
  const result=bindIntakeArticleEvidence({batch:capture.batch,reports,cutoff:capture.batch.sealedAt,
   retainedPolicy,priorityUrls,mentionPolicy,allowedHosts:policy.articleEvidenceHosts});
  bound=result.ledger.records;decisions=result.decisions;
 }catch(error){warning=error.message;}
 const official=await officialPromise;
 const sealedAt=now();
 // Most recent bound proof may replace an exact prior receipt, never a
 // different source version. Unknown/unavailable evidence stays unresolved.
 for(const row of bound)retained.set(row.url,row);
 const ledger={version:ARTICLE_WITNESS_SCHEMA,records:[...retained.values()].sort((a,b)=>a.url.localeCompare(b.url))};
 const diagnostics={version:1,sourceReferenceMs,startedAt:start,sealedAt,targets:capture?.batch.targets.length??0,
  captured:capture?.batch.witnesses.length??0,admitted:bound.length,retained:ledger.records.length,
  retainedRankedTargets:capture?.batch.retainedRankedUrls?.length??0,
  officialCaptured:official.receipts.length,officialOutcomes:official.diagnostics,officialDiscovered:officialLinks.length,
  captureDigest:capture?evidenceDigest(Buffer.from(JSON.stringify(capture.batch))):null,
  outcome:warning?'unavailable':'completed',warning,
  outcomes:(capture?.diagnostics??[]).reduce((a,r)=>({...a,[r.status]:(a[r.status]??0)+1}),{})};
 return {ledger,diagnostics,official,receipt:capture?{batch:capture.batch,diagnostics:capture.diagnostics,versionClockDecisions:capture.versionClockDecisions,decisions}:null};
}
