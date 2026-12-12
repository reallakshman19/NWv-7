import {withinInsightHistoryWindow,isInsightHistoricalReport} from './insightRetention.js';
// Same-URL text versions are observations of a publisher, not independent
// reports or automatic proof of a changed real-world state.
export function sourceRevisionChronology(event,now,historyHours){
 const out=[];
 for(const row of event?.reports||[]){
  if(row.hidden||!row.url||!isInsightHistoricalReport(row,now,historyHours))continue;
  const earlier=(row.revisionHistory||[]).filter(version=>
    isInsightHistoricalReport(version,now,historyHours)&&withinInsightHistoryWindow(version.observedAt,now,historyHours)&&
    withinInsightHistoryWindow(version.replacedAt,now,historyHours)&&Number(version.observedAt)<=Number(version.replacedAt)&&
    (version.title||version.summary)).slice().sort((a,b)=>a.observedAt-b.observedAt||a.replacedAt-b.replacedAt);
  if(!earlier.length)continue;
  const currentObserved=withinInsightHistoryWindow(row.revisionObservedAt,now,historyHours)?Number(row.revisionObservedAt):null;
  out.push({row,versions:[...earlier.map(version=>({...version,current:false})),
    {revisionId:row.revisionId||null,title:row.title,summary:row.excerpt,publishedAt:row.publishedAt,
     observedAt:currentObserved,replacedAt:null,current:true}]});
 }
 return out;
}

// Share retained version authority across reader views; an expired version must
// not reappear through an unpruned event prop or a different view projection.
export function projectSourceVersions(event,now,historyHours){
 const chronology=sourceRevisionChronology(event,now,historyHours);
 const byReportId=new Map(chronology.map(item=>[item.row.id,item.versions.filter(version=>!version.current)]));
 const count=[...byReportId.values()].reduce((total,items)=>total+items.length,0);
 return {chronology,byReportId,count};
}
