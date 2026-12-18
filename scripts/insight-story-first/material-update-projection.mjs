// A continuation is an independently renderable source report, not a clone of
// an expired briefing. Only the verified producer receipt can admit it later.
import {createHash} from 'node:crypto';
import {materialWitnesses} from '../news-intelligence/insight-freshness-evidence.mjs';
import {editorialEvidence} from './historical-anchors.mjs';
import {buildIssueKnowledge} from './knowledge-state.mjs';
import {buildIssueInformation} from './issue-information.mjs';
import {editorialScore} from './editorial-score.mjs';
import {deriveEditorialAge} from './editorial-age.mjs';
const hash=o=>createHash('sha256').update(JSON.stringify(o)).digest('hex');
export function prepareMaterialUpdates({details,reports,ranked,decisionAt,rankPolicy,sourcePolicy,agePolicy,processTransitions=null}){
 const sources=new Map(reports.map(r=>[r.url,r])),rankedUrls=new Set(ranked.map(x=>x.anchorUrl));
 const provisional=new Map(),witnesses=new Set(),ambiguous=new Set();
 for(const parent of details)for(const {before,after,processScope} of materialWitnesses(parent,rankPolicy.editionIntegrity.materialProcessPolicy)){
  if(processScope&&processTransitions!==null)continue;
  if(!before||!after||before.url===after.url||parent.anchorUrl===after.url||
     !parent.memberUrls.includes(before.url)||!parent.memberUrls.includes(after.url))continue;
  const source=sources.get(after.url);
  if(!source||!Number.isFinite(source.firstObservedAt)||source.publishedAt!==after.reportedAt||source.firstObservedAt<source.publishedAt||
   source.firstObservedAt>decisionAt||decisionAt-source.publishedAt>rankPolicy.editionIntegrity.materialUpdateHours*3600000)continue;
  witnesses.add(before.url);witnesses.add(after.url);
  if(rankedUrls.has(after.url))continue;
  const matched=parent.days.flatMap(day=>day.angles.flatMap(angle=>angle.contributions.flatMap(c=>{
   const statements=c.sourceStatements?.filter(s=>s.url===source.url&&s.publishedAt===source.publishedAt&&s.text===after.text)??[];
   const ownSources=c.sources.filter(s=>s.url===source.url&&s.publishedAt===source.publishedAt);
   if(!statements.length||!ownSources.length)return [];
   return [{label:angle.label,contribution:{key:c.key,label:c.label,text:after.text,
    modality:c.modality,polarity:c.polarity,sources:ownSources,sourceStatements:statements,
    typedStatements:(c.typedStatements??[]).filter(t=>t.url===source.url&&t.publishedAt===source.publishedAt&&t.text===after.text),
    developments:[],differingPosition:false}}];
  })));
  if(!matched.length)continue;
  const entry=renderContinuation({source,after,chosen:matched[0],decisionAt,rankPolicy,sourcePolicy,agePolicy});
  if(!entry)continue;
  const {row,detail}=entry,file=row.detail;
  const previous=provisional.get(source.url);
  if(previous&&previous.row.detail!==file)ambiguous.add(source.url);
  else provisional.set(source.url,{row,detail});
 }
 for(const t of processTransitions??[]){
  const source=sources.get(t.updateUrl);
  if(!source||rankedUrls.has(source.url))continue;
  witnesses.add(t.anchorUrl);witnesses.add(t.updateUrl);
  const after=t.after,origin=t.origin,label='Reported development';
  const own={url:source.url,title:source.title,source:source.source,sourceGroup:source.sourceGroup,publishedAt:source.publishedAt,
   reportingOrigin:origin.key,originEvidence:origin};
  const contribution={key:JSON.stringify(['material-stage',t.scope,after.stage]),label,text:after.text,modality:'asserted',polarity:'positive',
   sources:[own],sourceStatements:[{url:source.url,publishedAt:source.publishedAt,text:after.text}],typedStatements:[],developments:[],differingPosition:false};
  const entry=renderContinuation({source,after,chosen:{label,contribution},decisionAt,rankPolicy,sourcePolicy,agePolicy});
  if(!entry)continue;
  const old=provisional.get(source.url);
  if(old&&old.row.detail!==entry.row.detail)ambiguous.add(source.url);else provisional.set(source.url,entry);
 }
 for(const url of ambiguous)provisional.delete(url);
 return {entries:[...provisional.values()],witnessRows:[...witnesses].filter(u=>sources.has(u)&&!rankedUrls.has(u)&&!provisional.has(u)).map(u=>({id:'evidence:'+hash(u),anchorUrl:u,memberUrls:[u],rankAnchors:[]}))};
}

function renderContinuation({source,after,chosen,decisionAt,rankPolicy,sourcePolicy,agePolicy}){
 const own=chosen.contribution.sources[0],id='material:'+hash(source.url);
  const days=[{day:new Date(source.publishedAt).toISOString().slice(0,10),angles:[{label:chosen.label,contributions:[chosen.contribution]}],
   angleCount:1,claimCount:1,summary:after.text,summaryLabel:'Verified development',materialComparisons:[],sourceCorrections:[],sourceCount:1,creditedAgencyCount:own.originEvidence?.agency?1:0}];
  const detail={id,title:source.title,anchorUrl:source.url,memberUrls:[source.url],historyHours:sourcePolicy.historyHours,fullWindowProjected:false,
   evolution:null,reportDayCount:1,knowledgeState:buildIssueKnowledge(days),information:buildIssueInformation(days),
   historicalRankEvidence:[],editorialEvidence:editorialEvidence(days),days,angleLabels:[chosen.label],angleCount:1,
   reportingOrigins:own.reportingOrigin?[own.reportingOrigin]:[],originSummary:{creditedAgencies:own.originEvidence?.agency?[own.originEvidence.agency]:[],publisherEstimates:own.reportingOrigin?[own.reportingOrigin]:[],unverifiedReports:0,relayReports:0,reportCount:1},reportCount:1,reportedMilestones:[]};
  if(!detail.editorialEvidence.contributions)return null;
  detail.editorialScore=editorialScore(detail,{weights:rankPolicy.editorialWeights,candidateLimit:rankPolicy.candidateLimit,referenceMs:decisionAt,historyHours:sourcePolicy.historyHours});
  detail.editorialAge=deriveEditorialAge(detail,decisionAt,agePolicy,null);
  const file='detail-'+hash(detail)+'.json';
  const row={id,title:detail.title,anchorUrl:source.url,memberUrls:detail.memberUrls,rankAnchors:[],detail:file,angleLabels:detail.angleLabels,angleCount:1,reportCount:1,originCount:detail.reportingOrigins.length,originSummary:detail.originSummary,dayCount:1,reportDayCount:1,reportedDifferenceCount:0,perspectiveCount:0,historicalRankEditionCount:0,editorialEvidence:detail.editorialEvidence,editorialScore:detail.editorialScore,editorialAge:detail.editorialAge,sourcePublishedAt:source.publishedAt,firstObservedAt:source.firstObservedAt};
 return {row,detail};
}
