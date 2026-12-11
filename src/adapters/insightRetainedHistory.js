import {newsUrl} from '../services/newsStoryIdentity.js';
import {isInsightReportCurrent} from '../services/insightRetention.js';
import {getSnapshotStorySlot} from './insightSnapshotIntake.js';

// Merge two real source editions on their original publication clocks.
// Never promote a stale article by changing its publishedAt or source.
export function mergeRetainedHistory(primary,history,slot,referenceMs){
 const rows=new Map();
 for(const row of [...primary,...history]){
  const url=newsUrl(row);
  if(!url||!isInsightReportCurrent(row,referenceMs)||getSnapshotStorySlot(row,referenceMs)!==slot)continue;
  const existing=rows.get(url);
  if(!existing||Number(row.publishedAt)>Number(existing.publishedAt))rows.set(url,row);
 }
 return [...rows.values()];
}
export function combineRetainedRawFetchers(primary,history){
 return async(slot,options={})=>{
  const referenceMs=options.referenceMs??Date.now();
  const [a,b]=await Promise.allSettled([primary(slot,{...options,referenceMs}),history(slot,{...options,referenceMs})]);
  if(a.status==='rejected'&&b.status==='rejected')throw a.reason;
  if(a.status==='rejected'||b.status==='rejected')console.warn('[Insight] one retained source edition unavailable',slot);
  return mergeRetainedHistory(a.status==='fulfilled'?a.value:[],b.status==='fulfilled'?b.value:[],slot,referenceMs);
 };
}
