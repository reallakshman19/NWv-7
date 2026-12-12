// A memory record is lineage metadata, never permission to admit a report.
// Only a current qualified source scope can preserve an issue across anchors.
export function reconcileIssueMemory(previous,audits,referenceMs,historyHours){
 const cutoff=referenceMs-historyHours*3600000,entries=new Map();
 const prior=new Map((previous?.version===1&&Array.isArray(previous.entries)?previous.entries:[]).map(x=>[x.id,x]));
 for(const a of audits){
  const identity=a.storyIdentity;
  if(identity?.status!=='source-scoped'||!identity.scope||!identity.witnessUrls?.length)continue;
  const old=prior.get(identity.id);
  const compatible=old?.scope===identity.scope&&old.lastSeenAt>=cutoff&&old.lastSeenAt<=referenceMs;
  const entry=entries.get(identity.id)||{id:identity.id,scope:identity.scope,firstSeenAt:compatible&&Number.isFinite(old.firstSeenAt)&&old.firstSeenAt<=referenceMs?old.firstSeenAt:referenceMs,lastSeenAt:referenceMs,anchors:[],witnessUrls:[]};
  entry.anchors.push(a.anchorUrl);
  entry.witnessUrls.push(...identity.witnessUrls.filter(url=>a.memberUrls.includes(url)));
  entries.set(entry.id,{...entry,active:true});
 }
 for(const old of prior.values())if(!entries.has(old.id)&&old.scope&&Number.isFinite(old.lastSeenAt)&&old.lastSeenAt>=cutoff&&old.lastSeenAt<=referenceMs)entries.set(old.id,{...old,active:false});
 return {version:1,referenceMs,entries:[...entries.values()].map(e=>({...e,anchors:[...new Set(e.anchors)].sort(),witnessUrls:[...new Set(e.witnessUrls)].sort()})).sort((a,b)=>a.id.localeCompare(b.id))};
}
