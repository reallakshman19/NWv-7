import {INSIGHT_HISTORY_HOURS} from './insightHistoryPolicy.js';
import policy from '../../config/insight_policy.json';
export const INSIGHT_RETENTION_HOURS=policy.retentionHours;
export const INSIGHT_HOUR_MS=3600000;
export const INSIGHT_RETENTION_MS=INSIGHT_RETENTION_HOURS*INSIGHT_HOUR_MS;
export const INSIGHT_SNAPSHOT_HOURS=policy.snapshotRetentionHours;
export const INSIGHT_SNAPSHOT_MS=INSIGHT_SNAPSHOT_HOURS*INSIGHT_HOUR_MS;
// Never use fetch time, observation time, or revision time as publication evidence.
const unknownConfidence=/^(?:low|unknown|fallback|inferred|estimated)$/i;
const unknownSource=/^(?:missing|invalid|unknown|fetch_time_fallback|fetch_fallback|fetchedat|updated_parsed)$/i;
function withinBoundedWindow(stamp,now,hours,cap){
 const n=Number(stamp),clock=Number(now),window=Math.min(Number(hours),cap)*INSIGHT_HOUR_MS;
 return Number.isFinite(n)&&n>0&&Number.isFinite(clock)&&Number.isFinite(window)&&window>=0&&n<=clock&&clock-n<=window;
}
export function withinInsightWindow(stamp,now,hours=INSIGHT_RETENTION_HOURS){
 return withinBoundedWindow(stamp,now,hours,INSIGHT_RETENTION_HOURS);
}
export function withinInsightSnapshotWindow(stamp,now,hours=INSIGHT_SNAPSHOT_HOURS){
 return withinBoundedWindow(stamp,now,hours,INSIGHT_SNAPSHOT_HOURS);
}
export function hasInsightPublicationTime(row){
 return !unknownConfidence.test(String(row?.timestampConfidence||row?.publishedAtConfidence||''))&&!unknownSource.test(String(row?.publishedAtSource||row?.timestampSource||''))&&Number.isFinite(Number(row?.publishedAt))&&Number(row?.publishedAt)>0;
}
export function isInsightReportCurrent(row,now,hours=INSIGHT_RETENTION_HOURS){
 return hasInsightPublicationTime(row)&&withinInsightWindow(row.publishedAt,now,hours);
}
export function isInsightSnapshotReportCurrent(row,now,hours=INSIGHT_SNAPSHOT_HOURS){
 return hasInsightPublicationTime(row)&&withinInsightSnapshotWindow(row.publishedAt,now,hours);
}
export function withinInsightHistoryWindow(stamp,now,hours=INSIGHT_HISTORY_HOURS){
 return withinBoundedWindow(stamp,now,hours,INSIGHT_HISTORY_HOURS);
}
export function isInsightHistoricalReport(row,now,hours=INSIGHT_HISTORY_HOURS){
 return hasInsightPublicationTime(row)&&withinInsightHistoryWindow(row.publishedAt,now,hours)&&!/^(withdrawn|removed|expired|retracted)$/i.test(String(row?.status||''))&&![row?.expiresAt,row?.expiryAt].some(value=>value&&(typeof value==='number'?value:Date.parse(value))<=now);
}
export function pruneInsightRevisions(row,now,snapshot=false){
 if(!Array.isArray(row?.revisionHistory))return row;
 const current=snapshot?isInsightSnapshotReportCurrent:isInsightReportCurrent;
 const within=snapshot?withinInsightSnapshotWindow:withinInsightWindow;
 const history=row.revisionHistory.filter(item=>current(item,now)&&within(item.observedAt,now)&&within(item.replacedAt,now)&&Number(item.observedAt)<=Number(item.replacedAt));
 return history.length===row.revisionHistory.length?row:{...row,revisionHistory:history};
}
export function pruneInsightRegistry(registry,now){
 if(!registry||!Array.isArray(registry.records)||!Array.isArray(registry.active))return registry;
 const hours=registry.historyHours===INSIGHT_HISTORY_HOURS?INSIGHT_HISTORY_HOURS:INSIGHT_RETENTION_HOURS;
 const within=(stamp,reference)=>withinInsightHistoryWindow(stamp,reference,hours);
 const current=source=>isInsightHistoricalReport(source,now,hours);
 const records=registry.records.flatMap(record=>{
   if(!within(record.observedAt,now))return [];
   const memberSources=(record.memberSources||[]).filter(source=>current(source)&&record.source?.occurrenceAnchorId&&source.occurrenceAnchorId===record.source.occurrenceAnchorId);
   const source=current(record.source)?record.source:memberSources.slice().sort((a,b)=>b.publishedAt-a.publishedAt||String(a.reportId).localeCompare(String(b.reportId)))[0];
   if(!source)return [];
   const row=source===record.source?record:{...record,source,headline:source.title};

   const sourceObservations=(row.sourceObservations||[]).filter(item=>within(item.observedAt,now)&&current(item.source));
   const observations=(row.observations||[]).filter(item=>within(item.observedAt,now)&&current(item.source));
   const keyObservations=(row.keyObservations||[]).filter(item=>within(item.publishedAt,now)&&within(item.observedAt,now));
   const scopeReferences=(row.scopeReferences||[]).filter(current);
   // Both original witnesses must remain eligible, independently of the lead.
   // Legacy undated references cannot establish fresh durable story identity.
   const threadWitnesses=(row.threadWitnesses||[]).filter(edge=>current(edge.current)&&current(edge.other)&&within(edge.observedAt,now));
   const refs=[...new Set(threadWitnesses.map(edge=>edge.key))];
   // A legacy undated key or headline cannot be used to revive expired history.
   const keys=(row.keyObservations||[]).length?row.keys.filter(key=>keyObservations.some(item=>item.key===key)):row.keys.filter(key=>key==='id:'+row.source.reportId||key==='url:'+row.source.url);
   const historicalKeys=keyObservations.filter(item=>!keys.includes(item.key)).map(item=>item.key);
   const history=(row.history||[]).filter(item=>within(item.observedAt,now)&&current(item.source));
   const firstObservedAt=within(row.firstObservedAt,now)?row.firstObservedAt:Math.min(Number(row.observedAt),...observations.map(x=>Number(x.observedAt)));
   // Rebuild membership from retained evidence rather than keeping a ghost anchor.
   const threadId=row.threadId?.startsWith('thread:scope:')&&scopeReferences.some(ref=>'thread:scope:'+encodeURIComponent(ref.identityKey)===row.threadId)?row.threadId:null;
   return [{...row,memberSources,...(row.sourceObservations?{sourceObservations}:{}),keys,keyObservations,historicalKeys,scopeReferences,threadWitnesses,refs,history,observations,firstObservedAt,threadId,threadBasis:threadId?row.threadBasis:null,threadAmbiguous:false,linkEvidence:(row.linkEvidence||[]).filter(e=>current(e.current)&&current(e.other))}];
 });
 const byId=new Map(records.map(row=>[row.id,row]));
 const active=registry.active.filter(([,id])=>byId.has(id));
 for(const row of records){
  row.linked=(row.linked||[]).filter(id=>byId.has(id)&&!byId.get(id).retiredAmbiguous&&(row.linkEvidence.some(e=>e.id===id)||(row.refs||[]).some(key=>[...byId.get(id).keys,...byId.get(id).historicalKeys].includes(key))));
  row.predecessors=(row.predecessors||[]).filter(id=>byId.has(id));
 }
 const indexedSources=(registry.indexedSources||[]).filter(item=>current(item.source)&&within(item.observedAt,now)&&Number(item.source.publishedAt)<=Number(item.observedAt));
 return {...registry,records,active,...(registry.indexedSources?{indexedSources}: {})};
}
