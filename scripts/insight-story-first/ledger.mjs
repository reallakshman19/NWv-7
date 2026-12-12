import {canonicalNewsUrl} from '../../src/services/newsStoryIdentity.js';
export function canonicalReportUrl(value) { return canonicalNewsUrl(value)||null; }

export function reportContent(row) {
  return JSON.stringify([String(row.title||"").normalize("NFKC").trim(),String(row.summary??row.excerpt??"").normalize("NFKC").trim()]);
}

export function reconcileLedger(snapshots,previous,referenceMs,historyHours) {
  if(!Number.isFinite(referenceMs)||referenceMs<=0||!Number.isFinite(historyHours)||historyHours<=0)throw Error("Explicit reference and history required");
  const cutoff=referenceMs-historyHours*3600000,records=new Map();
  let invalid=0,unchanged=0,changed=0,added=0;
  function admit(row,observedAt) {
    const url=canonicalReportUrl(row.url),publishedAt=Number(row.publishedAt);
    if(!url||!row.title||!Number.isFinite(publishedAt)||!Number.isFinite(observedAt)||publishedAt<cutoff||publishedAt>observedAt||observedAt>referenceMs){invalid++;return;}
    const content=reportContent(row);
    const metadata={status:row.status??null,expiresAt:row.expiresAt??null,expiryAt:row.expiryAt??null,eventDate:row.eventDate??null,eventOccurrenceId:row.eventOccurrenceId??null,incidentId:row.incidentId??null,sourceDistributionType:row.sourceDistributionType??null,sourceOrigin:row.sourceOrigin??null,wireService:row.wireService??null,author:row.author??null,byline:row.byline??null,wireOrigin:row.wireOrigin??null,originalPublisher:row.originalPublisher??null};
    const acquisitionFeedUrls=[...new Set((Array.isArray(row.acquisitionFeedUrls)?row.acquisitionFeedUrls:[]).filter(v=>typeof v==='string'&&/^https?:\/\//i.test(v)))].sort();
    const metadataKey=JSON.stringify(metadata);
    let record=records.get(url);
    if(!record){record={url,versions:[]};records.set(url,record);}
    const existing=record.versions.find(v=>v.content===content&&v.publishedAt===publishedAt&&v.metadataKey===metadataKey);
    if(existing){
      if(acquisitionFeedUrls.length)existing.acquisitionFeedUrls=[...new Set([...(existing.acquisitionFeedUrls||[]),...acquisitionFeedUrls])].sort();
      if(!existing.observedAt.includes(observedAt))existing.observedAt.push(observedAt);
      existing.firstObservedAt=Math.min(existing.firstObservedAt,observedAt);
      existing.lastObservedAt=Math.max(existing.lastObservedAt,observedAt);
      unchanged++;return;
    }
    if(record.versions.length)changed++;else added++;
    record.versions.push({content,metadataKey,...metadata,title:row.title,summary:row.summary??row.excerpt??"",source:row.source??row.publisher??null,sourceGroup:row.sourceGroup??null,publishedAt,publishedAtSource:row.publishedAtSource??null,timestampConfidence:row.timestampConfidence??null,firstObservedAt:observedAt,lastObservedAt:observedAt,observedAt:[observedAt],originalUrl:row.url,...(acquisitionFeedUrls.length?{acquisitionFeedUrls}:{})});
  }
  for(const record of previous||[])for(const v of record.versions||[]){
    if(v.lastObservedAt<cutoff||v.lastObservedAt>referenceMs||v.publishedAt<cutoff)continue;
    for(const at of v.observedAt||[v.firstObservedAt,v.lastObservedAt])admit({...v,url:v.originalUrl||record.url},at);
  }
  for(const snapshot of [...snapshots].sort((a,b)=>a.fetchedAt-b.fetchedAt)){
    if(!Number.isFinite(snapshot.fetchedAt)||snapshot.fetchedAt>referenceMs||snapshot.fetchedAt<cutoff)continue;
    for(const row of snapshot.stories||[])admit(row,snapshot.fetchedAt);
  }
  const result=[...records.values()].sort((a,b)=>a.url.localeCompare(b.url));
  for(const record of result){
    record.versions.sort((a,b)=>a.lastObservedAt-b.lastObservedAt||a.publishedAt-b.publishedAt||a.content.localeCompare(b.content)||a.metadataKey.localeCompare(b.metadataKey));
    for(const v of record.versions)v.observedAt.sort((a,b)=>a-b);
  }
  return {records:result,metrics:{invalid,unchanged,changed,added,urls:result.length,versions:result.reduce((n,r)=>n+r.versions.length,0)}};
}
