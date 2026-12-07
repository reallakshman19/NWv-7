import {recordObservation} from '../diagnosticsStore.js';
import {resultTrace} from './resultTrace.js';
import {newId,timestamp} from './contracts.js';
const publishers=Object.freeze(['THE_HINDU','INDIAN_EXPRESS','DINAMANI','DAILY_THANTHI']);
// Actual accepted edition status only. The service has already validated
// publisher identity and article recency. Missing publication/acquisition
// clock is not substituted with the render time.
export function publisherDeliveryReceipt(status){
 const count=Number.isSafeInteger(status?.count)&&status.count>0?status.count:0;
 const usable=count>0,retained=status?.route==='retained',fallback=['sections','alternate-publisher'].includes(status?.route);
 const published=timestamp(status?.latestPublishedAt),acquired=timestamp(status?.acquiredAt);
 const producerTimestamp=published!==null&&acquired!==null?Math.min(published,acquired):null;
 return {outcome:usable?retained||fallback?'partial':'success':'failed',usable,coverage:usable?'full':'none',producerTimestamp,delivery:retained?'retained':fallback?'fallback':usable?'primary':'unknown',reasonCodes:usable?retained?['REC-06']:fallback?['REC-07']:[]:['DATA-01'],metrics:{outputCount:count}};
}
export function publishNewspaperDelivery(edition,{partial=false,startedAt=null}={}){
 // Only this advisory boundary may fail; callers publish data first.
 try{
  const parent=resultTrace(edition);
  for(const id of publishers){
   const status=edition?.sourceStatus?.[id];
   if(partial&&!status?.count)continue;
   const spanId=newId('publisher-delivery');
   recordObservation({moduleId:'newspaper',operation:'publisher-delivery',stage:'render',scopeId:id,spanId,traceId:spanId,runId:spanId,...parent,startedAt,...publisherDeliveryReceipt(status)});
  }
 }catch{/* advisory */}
}
