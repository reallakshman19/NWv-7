import {captureNewsEvidenceRows} from './newsClusterEvidence.js';
import {newsUrl} from './newsStoryIdentity.js';
import {isInsightReportCurrent} from './insightRetention.js';

// Preserve the current Sections edition's original report population. These
// reports are supporting evidence only: none can introduce a ranked parent.
// Reuse original source rows, deduplication and existing Insight retention.
export function collectInsightSupportPool(rows,referenceMs){
 const found=new Map();
 for(const row of captureNewsEvidenceRows(rows)){
  const url=newsUrl(row),publishedAt=typeof row.publishedAt==='number'?row.publishedAt:Date.parse(row.publishedAt);
  if(!url||!row.title||!isInsightReportCurrent({...row,publishedAt},referenceMs)||/^(withdrawn|removed|expired|retracted)$/i.test(String(row.status||'')))continue;
  if([row.expiresAt,row.expiryAt].some(value=>value&&(typeof value==='number'?value:Date.parse(value))<=referenceMs))continue;
  const existing=found.get(url);
  const candidate={...row,publishedAt};
  if(!existing||candidate.publishedAt>existing.publishedAt||
   (candidate.publishedAt===existing.publishedAt&&String(candidate.summary||candidate.description||'').length>String(existing.summary||existing.description||'').length))found.set(url,candidate);
 }
 return [...found.values()];
}
