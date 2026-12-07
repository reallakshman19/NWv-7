import {timestamp} from './contracts.js';
import {fnv1aHex} from '../dataEnvelope.js';
// Producer evidence never uses client fallback content as producer success.
export function breakingProducerEvidence(result,now=Date.now()){
 const scan=result.scan||{},attempt=timestamp(scan.attemptedAt),sourceObservedAt=attempt!==null&&attempt<=now?attempt:null;
 const count=result.items.length,expected=Number.isSafeInteger(scan.expectedFeeds)&&scan.expectedFeeds>0?scan.expectedFeeds:null,successful=Number.isSafeInteger(scan.successfulFeeds)&&scan.successfulFeeds>=0?scan.successfulFeeds:null;
 const full=result.scanStatus==='success'&&expected!==null&&successful===expected;
 const failed=result.scanStatus==='failed',partial=result.scanStatus==='partial'||result.scanStatus==='success'&&!full;
 const current=result.producerAgeState==='current';
 const reasonCodes=[];
 if(result.producerAgeState==='expired')reasonCodes.push('FRESH-02','FRESH-07');
 else if(result.producerAgeState==='overdue')reasonCodes.push('FRESH-04');
 if(failed)reasonCodes.push('FEED-02');else if(partial)reasonCodes.push('DATA-06');else if(!full)reasonCodes.push('FEED-14');
 if(full&&current&&!count)reasonCodes.push('DATA-14');
 return {outcome:failed?'failed':partial?'partial':full?(count?'success':'empty'):'unknown',usable:count>0||full&&current?true:failed?false:null,coverage:full?'full':failed?'none':partial?'partial':'unknown',delivery:failed||partial?count?'retained':'unknown':full?'primary':'unknown',producerTimestamp:result.producerTimestamp,sourceObservedAt,nextExpectedAt:sourceObservedAt!==null?sourceObservedAt+15*60000:null,payloadHash:result.contentHash,reasonCodes,metrics:{outputCount:count,successfulCount:successful??undefined,expectedCount:expected??undefined}};
}
// Only compact hashed identity leaves the UI; never persist headline/URL text.
export function breakingBannerEvidence(items=[]){
 const rows=Array.isArray(items)?items:[],snapshotCount=rows.filter(r=>r?._fromBreakingSnapshot===true).length;
 const identity=fnv1aHex(JSON.stringify(rows.map(r=>[r?.id||r?.link||r?.url||r?.title||'',r?.publishedAt||null,r?._fromBreakingSnapshot===true])));
 return {identity,receipt:{outcome:rows.length?'success':'empty',usable:rows.length?true:null,coverage:'unknown',delivery:rows.length?(snapshotCount===rows.length?'primary':snapshotCount?'unknown':'fallback'):'unknown',payloadHash:identity,metrics:{visibleCount:rows.length,successfulCount:snapshotCount}}};
}
