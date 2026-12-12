import {semanticStoryWitness} from './insightSemanticStory.js';
import {newsUrl} from './newsStoryIdentity.js';
import {isInsightReportCurrent,isInsightHistoricalReport,withinInsightHistoryWindow,INSIGHT_RETENTION_HOURS} from './insightRetention.js';
import {sourceOriginEvidence} from './insightSourceOrigin.js';
import {canonicalPublisherFamily,isVerifiedPublisherFamily} from '../insight/src/pipeline/publisherIdentity.ts';
import {classifyReportingKind} from './insightNewsFacets.js';

export const visibleRankedReport=row=>Boolean(row?.id&&row.url&&row.title&&!row.hidden&&row.publishedAt>0);
export const rankedOccurrence=row=>row?.occurrenceAnchorId||'report:'+row?.id;
export const anchoredContinuity=(event,anchor)=>rankedOccurrence(event.lead)===rankedOccurrence(anchor)?event.continuity:null;
export function occurrenceRows(event,anchor){
 return (event.reports||[]).filter(row=>visibleRankedReport(row)&&rankedOccurrence(row)===rankedOccurrence(anchor));
}
export function directRankedWitness(left,right,links=[]){
 return Boolean(left?.id&&right?.id&&left.id!==right.id&&(
  (left.threadReference?.relation==='thread'&&left.threadReference.anchorReportId===right.id)||
  (right.threadReference?.relation==='thread'&&right.threadReference.anchorReportId===left.id)||
  links.some(w=>(w.localId===left.id&&w.peerId===right.id)||(w.localId===right.id&&w.peerId===left.id))));
}
// Internal parent membership alone is insufficient: only an actual direct
// thread witness can bring another occurrence into the ranked story.
export function internalRankedWitnesses(event,anchor){
 const own=occurrenceRows(event,anchor),members=(event.reports||[]).filter(visibleRankedReport);
 const keys=new Set(members.filter(row=>own.some(left=>directRankedWitness(left,row,event.internalThreadWitnesses||[]))).map(rankedOccurrence));
 return members.filter(row=>keys.has(rankedOccurrence(row))&&rankedOccurrence(row)!==rankedOccurrence(anchor));
}
// Registry entries are source observations, not fresh events. Only retained
// qualified-thread sources or the same record's prior source observations
// can supplement current ranked evidence. Never traverse generic related links.
export function historicalRankedWitnesses(event,anchor,now,currentRows,hours){
 const continuity=anchoredContinuity(event,anchor);
 if(!continuity||continuity.threadAmbiguous)return [];
 const horizon=Math.min(continuity.historyHours||INSIGHT_RETENTION_HOURS,hours??continuity.historyHours??INSIGHT_RETENTION_HOURS);
 const found=new Set(currentRows.map(newsUrl)),out=[];
 function add(source,recordId,observedAt){
  const url=newsUrl(source);
  if(!url||found.has(url)||!source.title||!(continuity.historyHours?isInsightHistoricalReport(source,now,horizon):isInsightReportCurrent(source,now,horizon))||!withinInsightHistoryWindow(observedAt,now,horizon))return;
  found.add(url);out.push(projectHistoricalReport(source,recordId,observedAt));
 }
 for(const observation of continuity.historyHours?[]:continuity.observations||[])add(observation.source,continuity.id,observation.observedAt);
 for(const observation of continuity.sourceObservations||[])add(observation.source,continuity.id,observation.observedAt);
 if(continuity.thread?.basis==='qualified scope')for(const member of continuity.thread.occurrences||[]){
  if(member.id===continuity.id)continue;
  add(member.source,member.id,member.observedAt);
  for(const observation of [...(member.observations||[]),...(member.sourceObservations||[])])add(observation.source,member.id,observation.observedAt);
 }
 // A registry relation is retrieval only. Require the original current
 // anchor and the earlier source to independently establish scope before
 // any archived report can supplement a ranked story.
 for(const member of continuity.linked||[]){
  for(const observation of [{source:member.source,observedAt:member.observedAt},...(member.sourceObservations||[]),...(member.observations||[])]){
   if(semanticStoryWitness(anchor,observation.source,now,horizon))add(observation.source,member.id,observation.observedAt);
  }
 }
 return out;
}

export function projectHistoricalReport(source,recordId,observedAt){
 const url=newsUrl(source);
  const publisher=source.publisher||source.source;
  const row={...source,id:'history:'+recordId+':'+(source.reportId||url),url,title:source.title,excerpt:source.excerpt??source.summary??'',publisher,source:publisher,
   // Historical occurrence IDs are record-scoped, never assumed equal to
   // current engine anchor IDs; source chronology remains explicit.
   occurrenceAnchorId:'history:'+recordId,hidden:false,rankedHistorical:true,observedAt:Number(observedAt)};
  const origin=sourceOriginEvidence(row);
  return {...row,publisherFamily:isVerifiedPublisherFamily(row)?canonicalPublisherFamily(row):null,attributedOrigin:origin.agency,originKind:origin.kind,relay:origin.relay,kind:classifyReportingKind(row)};
}
