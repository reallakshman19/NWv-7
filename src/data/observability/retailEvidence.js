// Evidence describes configured acquisition channels, never the entire retailer catalogue.
const stamp=(v,now)=>Number.isFinite(v)&&v>0&&v<=now+300000?v:null;
const count=v=>Number.isSafeInteger(v)&&v>=0?v:null;
export function retailEvidence(snapshot,policy,now=Date.now()){
 const groups=new Map();
 for(const row of [...(snapshot.items||[]),...(snapshot.flyers||[]),...(snapshot.storeOffers||[])]){
   const key=row.retailerId+':'+row.channel;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row);
 }
 const channels=[];
 // A list of a shop that is also a price source belongs to that shop's offline channel.
 const lists=(policy.storeLists||[]).filter(list=>!policy.sources.some(source=>source.id===list.id)).map(list=>({id:list.id,channels:['offline']}));
 for(const source of [...policy.sources,...lists])for(const channel of source.channels){
   const scopeId=source.id+':'+channel,root=snapshot.retailers?.[source.id],report=root?.channels?.[channel]||(channel==='online'?root:null);
   const observed=stamp(report?.checkedAt,now),lastGood=stamp(report?.lastSuccessAt,now),rows=groups.get(scopeId)||[];
   const reported=count(report?.offers),limited=channel==='offline'&&(source.flyerListing?.limitedListing===true||report?.limitedListing===true);
   const current=observed!==null&&now-observed<policy.freshHours*3600000;
   const verified=observed!==null&&reported!==null;
   const actual=observed===null?0:rows.filter(r=>r.checkedAt>=observed).length;
   const full=verified&&current&&!limited&&((report.status==='ok'&&reported>0&&actual===reported)||(report.status==='empty'&&reported===0&&rows.length===0));
   const failed=report?.status==='unavailable';
   const outcome=full?(reported?'success':'empty'):failed?(rows.length?'partial':'failed'):rows.length?'partial':'unknown';
   const usable=rows.length>0?true:full?true:failed?false:null;
   const producerTimestamp=failed?lastGood:full||report?.status==='ok'||report?.status==='empty'?observed:null;
   const reasonCodes=full?(reported?[]:['DATA-14']):failed?['FEED-02']:!current&&observed?['FRESH-07']:['DATA-13'];
   const httpStatus=typeof report?.error==='string'&&/^HTTP_[45][0-9]{2}$/.test(report.error)?Number(report.error.slice(5)):undefined;
   channels.push({moduleId:'offers',operation:'retailer-channel',stage:'acquisition',scopeId,providerId:source.id,outcome,usable,coverage:full?'full':failed?'none':rows.length?'partial':'unknown',delivery:failed&&rows.length?'retained':full?'primary':rows.length?'retained':'unknown',producerTimestamp,sourceObservedAt:observed,reasonCodes,metrics:{outputCount:rows.length,checkedCount:actual,expectedCount:reported??undefined,httpStatus}});
 }
 const covered=channels.filter(r=>r.coverage==='full').length,failed=channels.filter(r=>r.outcome==='failed'||r.reasonCodes.includes('FEED-02')).length,visible=(snapshot.items||[]).length+(snapshot.flyers||[]).length+(snapshot.storeOffers||[]).length;
 const full=channels.length>0&&covered===channels.length;
 return {channels,aggregate:{moduleId:'offers',operation:'retailer-coverage',stage:'acquisition',scopeId:'default',outcome:full?(visible?'success':'empty'):visible?'partial':failed===channels.length&&failed?'failed':'unknown',usable:visible>0||full?true:failed===channels.length&&failed>0?false:null,coverage:full?'full':visible||covered?'partial':'unknown',delivery:full?'primary':visible?'retained':'unknown',producerTimestamp:stamp(snapshot.fetchedAt,now),sourceObservedAt:stamp(snapshot.fetchedAt,now),reasonCodes:full?(visible?[]:['DATA-14']):['DATA-06'],metrics:{expectedCount:channels.length,successfulCount:covered,failedCount:failed,outputCount:visible}}};
}
