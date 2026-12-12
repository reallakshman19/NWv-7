// Actual same-URL source text revisions are audit history, not new reports,
// new event dates, corrections or independent angle dimensions.
export function observedSourceRevisions(records,referenceMs,historyHours){
 const cutoff=referenceMs-historyHours*3600000,result=[];
 for(const record of records){
  const versions=record.versions||[];
  const latest=versions.at(-1);
  if(!latest||latest.publishedAt<cutoff||latest.publishedAt>referenceMs)continue;
  for(let i=1;i<versions.length;i++){
   const before=versions[i-1],after=versions[i];
   if(before.content===after.content||before.publishedAt!==after.publishedAt)continue;
   // Overlapping observation histories cannot prove ordered replacement.
   if(!Number.isFinite(before.lastObservedAt)||!Number.isFinite(after.firstObservedAt)||before.lastObservedAt>=after.firstObservedAt||after.firstObservedAt>referenceMs||before.lastObservedAt<cutoff)continue;
   if([before,after].some(v=>/^(withdrawn|removed|expired|retracted)$/i.test(String(v.status||''))))continue;
   result.push({url:record.url,publisher:after.source||null,publishedAt:after.publishedAt,beforeObservedAt:before.lastObservedAt,afterObservedAt:after.firstObservedAt,before:{title:before.title,summary:before.summary},after:{title:after.title,summary:after.summary}});
  }
 }
 return result.sort((a,b)=>b.afterObservedAt-a.afterObservedAt||a.url.localeCompare(b.url));
}
