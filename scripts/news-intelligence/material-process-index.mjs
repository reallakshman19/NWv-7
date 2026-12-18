// Exact scoped source transitions, independent of semantic retrieval. A
// related-story cluster is not required to find the same typed process, and
// cannot authorize an unrelated update. No rank or recency vote is inherited.
import {createHash} from 'node:crypto';
import {reportMaterialProcess,allowedProcessTransition} from '../../src/services/newsIntelligence/materialProcessScope.mjs';
import {versionEvidenceKey} from '../../src/services/newsIntelligence/articleWitnesses.mjs';
const hour=3600000;
const safe=(r,at)=>Number.isSafeInteger(r?.publishedAt)&&Number.isSafeInteger(r.firstObservedAt)&&
 r.publishedAt>0&&r.publishedAt<=r.firstObservedAt&&r.firstObservedAt<=at;
const cmp=(a,b)=>a.report.publishedAt-b.report.publishedAt||a.report.url.localeCompare(b.report.url);
export function buildMaterialProcessIndex({reports,ranked,decisionAt,processPolicy,originOf,nativeVersions=[],priorStageClocks=[],updateHours}){
 const byScope=new Map(),byUrl=new Map(),proofs=new Map(),ambiguous=new Set(),stageClocks=new Map();
 const remember=clock=>{
  if(typeof clock.scope!=='string'||typeof clock.stage!=='string'||typeof clock.url!=='string'||!Number.isSafeInteger(clock.publishedAt)||!Number.isSafeInteger(clock.firstObservedAt)||clock.publishedAt<=0||clock.publishedAt>clock.firstObservedAt||clock.firstObservedAt>decisionAt)return;
  const key=JSON.stringify([clock.scope,clock.stage]),old=stageClocks.get(key);
  if(!old||clock.publishedAt<old.publishedAt||clock.publishedAt===old.publishedAt&&clock.url<old.url)stageClocks.set(key,clock);
 };
 for(const clock of priorStageClocks)remember(clock);
 for(const p of nativeVersions){
  if(!p||!Number.isSafeInteger(p.observedAt)||p.observedAt>decisionAt||!p.entryDigest||!p.feedSha256||!p.reportKey)continue;
  const prior=proofs.get(p.url);
  if(prior&&prior.reportKey!==p.reportKey){ambiguous.add(p.url);continue;}
  if(!prior||p.observedAt<prior.observedAt)proofs.set(p.url,p);
 }
 for(const r of reports){
  if(!safe(r,decisionAt))continue;
  const origin=originOf(r);if(!origin?.key||origin.relay)continue;
  const process=reportMaterialProcess(r,processPolicy);if(!process)continue;
  const item={report:r,process,origin};byUrl.set(r.url,item);
  remember({scope:process.scope,stage:process.stage,url:r.url,publishedAt:r.publishedAt,firstObservedAt:r.firstObservedAt});
  if(!byScope.has(process.scope))byScope.set(process.scope,[]);
  byScope.get(process.scope).push(item);
 }
 for(const entries of byScope.values())entries.sort(cmp);
 const transitions=[],decisions=[];
 for(const card of ranked){
  const anchor=byUrl.get(card.anchorUrl);if(!anchor)continue;
  const old=anchor.report,scope=anchor.process.scope,entries=byScope.get(scope);
  // Earliest actually reported occurrence of each stage. A fresh repeat
  // cannot renew the event, even if its publisher has better evidence today.
  const earliest=new Map();
  for(const item of entries)if(!earliest.has(item.process.stage))earliest.set(item.process.stage,item);
  const advances=[...earliest.values()].filter(item=>allowedProcessTransition(anchor.process,item.process));
  const candidates=advances.filter(item=>item.report.publishedAt>old.publishedAt&&
    item.report.publishedAt-old.publishedAt<=processPolicy.maxTransitionHours*hour&&
    decisionAt-item.report.publishedAt<=updateHours*hour);
  // Multiple plausible new milestones are not one certified transition.
  if(candidates.length!==1){decisions.push({anchorUrl:old.url,scope,reason:candidates.length?'multiple-new-stages':'no-new-stage'});continue;}
  const next=candidates[0],r=next.report,p=proofs.get(r.url);
  const reject=reason=>decisions.push({anchorUrl:old.url,updateUrl:r.url,scope,reason});
  const first=stageClocks.get(JSON.stringify([scope,next.process.stage]));
  if(first?.publishedAt!==r.publishedAt||first?.url!==r.url){reject('previously-reported-stage');continue;}
  if(old.sourceGroup===r.sourceGroup||anchor.origin.key===next.origin.key){reject('same-origin');continue;}
  if(!p||ambiguous.has(r.url)||p.reportKey!==versionEvidenceKey(r)||p.sourceGroup!==r.sourceGroup||p.observedAt<r.firstObservedAt||p.processScope!==scope||p.processStage!==next.process.stage){reject('no-exact-native-update');continue;}
  const semanticKey=['process-transition',anchor.process.stage,next.process.stage];
  const key=JSON.stringify(['material-scope-v2',scope,...semanticKey]);
  transitions.push({key,anchorUrl:old.url,updateUrl:r.url,eventId:'process:'+createHash('sha256').update(scope).digest('hex'),
   firstReportedAt:r.publishedAt,observedAt:r.firstObservedAt,scopeKind:'process',scope,semanticKey,
   before:{url:old.url,text:anchor.process.span,stage:anchor.process.stage,reportedAt:old.publishedAt},
   after:{url:r.url,text:next.process.span,stage:next.process.stage,reportedAt:r.publishedAt},
   nativeProof:{entryDigest:p.entryDigest,feedSha256:p.feedSha256,observedAt:p.observedAt,reportKey:p.reportKey,sourceGroup:p.sourceGroup},
   origin:next.origin});
  reject('source-supported-transition');
 }
 return {transitions,decisions,stageClocks:[...stageClocks.values()].sort((a,b)=>a.scope.localeCompare(b.scope)||a.stage.localeCompare(b.stage)),metrics:{scopedReports:byUrl.size,scopes:byScope.size,rankedScoped:decisions.length,sourceSupported:transitions.length}};
}
