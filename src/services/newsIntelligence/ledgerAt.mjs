// As-of source projection: do not consume revisions first seen after the snapshot.
export function projectLedgerAt(shards,referenceMs,historyHours){
 const cutoff=referenceMs-historyHours*3600000,records=[];
 for(const r of shards.flat()){
  const v=r.versions.filter(v=>Number.isFinite(v.firstObservedAt)&&v.firstObservedAt<=referenceMs&&v.publishedAt<=referenceMs&&v.publishedAt>=cutoff).sort((a,b)=>a.firstObservedAt-b.firstObservedAt).at(-1);
  if(v)records.push({url:r.url,...v});
 }return records;
}
