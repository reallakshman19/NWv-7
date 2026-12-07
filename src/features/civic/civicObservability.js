import {recordObservation,beginOperation} from '../../data/diagnosticsStore.js';
import {safeId} from '../../data/observability/contracts.js';
import {normalizeDetail,DETAIL_CHUNK} from '../../data/observability/detailContract.js';
import {publishAuditRows,detailLimit} from '../../data/observability/rankingAudit.js';
// Only configured/public civic identifiers and bounded counters. Never retain
// notice bodies, raw source queries, URLs or browser storage contents.
const receiptFields=['expectedCount','checkedCount','successfulCount','failedCount','skippedCount','inputCount','normalizedCount','suppressedCount','rejectedCount','outputCount','visibleCount','acquisitionMs','processingMs'];
export function normalizeRunReceipt(raw,city,publicationAt){
 if(raw?.schemaVersion!==1||raw.observedAt!==publicationAt||raw.runId!=='civic-'+city.id+'-'+publicationAt)return null;
 const out={schemaVersion:1,runId:raw.runId,observedAt:publicationAt,offline:raw.offline===true};
 for(const k of receiptFields)if(Number.isFinite(raw[k])&&raw[k]>=0)out[k]=raw[k];
 const audit=raw.decisionAudit;
 if(audit?.schemaVersion===1&&Number.isSafeInteger(audit.total)&&audit.total>=0&&Array.isArray(audit.rows)){
  const rows=[];for(let i=0;i<Math.min(480,audit.rows.length);i+=DETAIL_CHUNK)rows.push(...normalizeDetail({kind:'civic-document',rows:audit.rows.slice(i,i+DETAIL_CHUNK)}).rows);
  const phaseCounts={},phaseCaptured={};for(const phase of ['join','enrichment','recognition','merge']){
   if(Number.isSafeInteger(audit.phaseCounts?.[phase])&&audit.phaseCounts[phase]>=0)phaseCounts[phase]=audit.phaseCounts[phase];
   if(Number.isSafeInteger(audit.phaseCaptured?.[phase])&&audit.phaseCaptured[phase]>=0)phaseCaptured[phase]=audit.phaseCaptured[phase];
  }
  out.decisionAudit={schemaVersion:1,total:audit.total,captured:rows.length,phaseCounts,phaseCaptured,rows};
 }
 return out;
}
export function civicSourceReceipts(snapshot,now=Date.now()){
 const rows=[];
 for(const [id,source] of Object.entries(snapshot?.sourceStatus||{})){
  const providerId=safeId(id,null);
  if(!providerId||!Number.isFinite(source.checkedAt)||source.checkedAt>now+300000||source.state==='unchecked')continue;
  const success=source.state==='available'||source.state==='empty';
  const spanId='check-'+snapshot.cityId+'-'+providerId+'-'+source.checkedAt;
  rows.push({moduleId:'civic',operation:'civic-source-check',stage:'acquisition',scopeId:snapshot.cityId,providerId,
    traceId:'civic-'+snapshot.cityId+'-'+source.checkedAt,runId:'civic-'+snapshot.cityId+'-'+source.checkedAt,spanId:safeId(spanId,'source-check'),
    sourceObservedAt:source.checkedAt,nextExpectedAt:source.nextExpectedAt??null,reportedFailures:source.failures,
    outcome:success?(source.state==='empty'?'empty':'success'):'failed',usable:success,
    reasonCodes:success?(source.state==='empty'?['DATA-14']:[]):['FEED-12'],metrics:{outputCount:source.documents}});
 }
 return rows;
}
export function civicCoverageReceipt(snapshot,now=Date.now(),retained=false){
 const sources=Object.values(snapshot?.sourceStatus||{});
 const current=sources.filter(s=>Number.isFinite(s.checkedAt)&&s.checkedAt<=now+300000&&now-s.checkedAt<=Math.max(90,(s.refreshMinutes||60)*2)*60000);
 const good=current.filter(s=>['available','empty'].includes(s.state)).length;
 const failed=current.filter(s=>s.state==='unavailable').length;
 const coverage=!sources.length?'unknown':good===sources.length?'full':good?'partial':failed===sources.length?'none':'unknown';
 const usable=coverage==='full'||coverage==='partial'?true:coverage==='none'?false:null;
 const outcome=usable===false?'failed':usable===null?'unknown':retained||coverage==='partial'?'partial':'success';
 const runId=snapshot.runReceipt?.runId||'civic-'+snapshot.cityId+'-'+snapshot.fetchedAt;
 return {moduleId:'civic',operation:'civic-discovery-coverage',stage:'acquisition',scopeId:snapshot.cityId,runId,traceId:runId,spanId:runId+'-coverage',
  sourceObservedAt:snapshot.fetchedAt,producerTimestamp:snapshot.fetchedAt,usable,coverage,outcome,delivery:retained?'retained':'primary',
  reasonCodes:coverage==='none'?['FEED-02']:coverage==='partial'?['DATA-06']:coverage==='unknown'?['DATA-13']:[],metrics:{expectedCount:sources.length,checkedCount:current.length,successfulCount:good,failedCount:failed,visibleCount:snapshot.items?.length}};
}
const latest=new Map(),latestSource=new Map();
export function publishCivicObservation(snapshot,now,retained=false){
 try{
  if(!snapshot||!safeId(snapshot.cityId,null))return;
  const key=snapshot.cityId;
  if(latest.get(key)>=snapshot.fetchedAt)return;
  if(latest.size>=32&&!latest.has(key))return;
  latest.set(key,snapshot.fetchedAt);
  const aggregate=civicCoverageReceipt(snapshot,now,retained);
  recordObservation(aggregate);
  for(const row of civicSourceReceipts(snapshot,now)){
   const sourceKey=key+'|'+row.providerId;
   if(latestSource.get(sourceKey)>=row.sourceObservedAt)continue;
   if(latestSource.size>=512&&!latestSource.has(sourceKey))continue;
   latestSource.set(sourceKey,row.sourceObservedAt);recordObservation(row);
  }
  const receipt=snapshot.runReceipt;
  if(receipt&&!receipt.offline){
   const metrics={};for(const k of receiptFields)if(k in receipt&&k!=='acquisitionMs'&&k!=='processingMs')metrics[k]=receipt[k];
   recordObservation({moduleId:'civic',operation:'civic-producer-processing',stage:'normalization',scopeId:key,runId:receipt.runId,traceId:receipt.runId,spanId:receipt.runId+'-processing',sourceObservedAt:receipt.observedAt,durationMs:receipt.processingMs,outcome:'success',metrics,reasonCodes:[]});
   const audit=receipt.decisionAudit;
   if(audit&&detailLimit('civic')){
    // Stratified capture across phases; do not let join rows crowd out rejection/merge.
    const groups=['recognition','merge','enrichment','join'].map(phase=>audit.rows.filter(row=>row.phase===phase));
    const rows=[];for(let i=0;i<Math.max(0,...groups.map(g=>g.length));i++)for(const group of groups)if(group[i])rows.push(group[i]);
    publishAuditRows({traceId:receipt.runId,runId:receipt.runId,spanId:receipt.runId+'-processing'},'civic','civic-document',audit.total,i=>rows[i],{stage:'filter',limit:Math.min(rows.length,detailLimit('civic')),scopeId:key});
   }
  }
 }catch{/* Diagnostics must not affect delivery. */}
}
export function beginCivicDelivery(city){return beginOperation({moduleId:'civic',operation:'civic-publication-delivery',scopeId:city.id,stage:'acquisition'});}
