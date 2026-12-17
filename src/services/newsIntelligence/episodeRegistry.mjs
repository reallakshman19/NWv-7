// Stable, versioned provisional episode registry. Identity survives observed anchor overlap; no title-derived IDs.
export function reconcileEpisodeRegistry({prior,snapshot,episodes,namespace,retentionHours}){
 if(!namespace||!Number.isFinite(retentionHours)||retentionHours<=0||!Number.isFinite(snapshot?.referenceMs)||!snapshot?.id)throw Error("Explicit registry context required");
 if(prior&&(prior.namespace!==namespace||prior.referenceMs>snapshot.referenceMs))throw Error("Incompatible registry snapshot");
 const cutoff=snapshot.referenceMs-retentionHours*3600000;
 const historical=(prior?.entries||[]).filter(e=>e.lastSeenAt>=cutoff);
 const old=historical.filter(e=>e.status!=="merged"),rows=episodes.map(e=>({...e,anchorUrls:[...new Set(e.anchorUrls)].sort()})).sort((a,b)=>a.anchorUrls.join("\u0000").localeCompare(b.anchorUrls.join("\u0000")));
 const overlaps=rows.map(e=>old.map(o=>({id:o.id,count:e.anchorUrls.filter(u=>o.anchorUrls.includes(u)).length})).filter(x=>x.count>0).sort((a,b)=>b.count-a.count||a.id.localeCompare(b.id)));
 const choices=new Map();for(let i=0;i<rows.length;i++)for(const o of overlaps[i]){if(!choices.has(o.id))choices.set(o.id,[]);choices.get(o.id).push({i,count:o.count});}
 for(const list of choices.values())list.sort((a,b)=>b.count-a.count||a.i-b.i);
 const lineage=[],assigned=[],used=new Set();let serial=prior?.nextSerial??1;
 for(let i=0;i<rows.length;i++){
  const eligible=overlaps[i].filter(o=>{const q=choices.get(o.id);return q[0].i===i&&(!q[1]||q[0].count>q[1].count);});
  const best=eligible[0],unique=best&&(!eligible[1]||best.count>eligible[1].count);
  // A merge with tied prior support has no unambiguous survivor; allocate a new identity.
  const id=unique?best.id:`${namespace}:episode:${serial++}`;
  if(used.has(id))throw Error("Registry identity allocated twice");used.add(id);
  const before=old.find(o=>o.id===id),row=rows[i];
  assigned.push({id,status:"active",firstSeenAt:before?.firstSeenAt??snapshot.referenceMs,lastSeenAt:snapshot.referenceMs,anchorUrls:row.anchorUrls,previousAnchorUrls:[...new Set([...(before?.previousAnchorUrls||[]),...(before?.anchorUrls||[])])].sort(),candidateIds:[...row.candidateIds].sort(),sourceUrls:[...new Set(row.sourceUrls)].sort(),...(Array.isArray(row.verifiedAnchorUrls)?{verifiedAnchorUrls:row.anchorUrls.filter(u=>row.verifiedAnchorUrls.includes(u))}:{})});
  if(!before)lineage.push({type:"create",id,predecessors:overlaps[i].map(o=>o.id),snapshot:snapshot.id});
  if(overlaps[i].length>1)lineage.push({type:"reconcile-multiple",id,predecessors:overlaps[i].map(o=>o.id),snapshot:snapshot.id});
 }
 const rest=[];
 for(const e of historical){if(used.has(e.id))continue;
  const successors=(choices.get(e.id)||[]).map(x=>assigned[x.i].id);
  if(successors.length===1&&assigned.find(a=>a.id===successors[0]).anchorUrls.filter(u=>e.anchorUrls.includes(u)).length===e.anchorUrls.length){rest.push({...e,status:"merged",successorId:successors[0]});lineage.push({type:"merge-alias",from:e.id,to:successors[0],snapshot:snapshot.id});}
  else rest.push({...e,status:e.status==="merged"?"merged":"inactive"});
 }
 for(const [id,targets] of choices)if(targets.length>1)lineage.push({type:"split",from:id,to:targets.map(t=>assigned[t.i].id),snapshot:snapshot.id});
 return {namespace,referenceMs:snapshot.referenceMs,snapshotId:snapshot.id,nextSerial:serial,entries:[...assigned,...rest].sort((a,b)=>a.id.localeCompare(b.id)),lineage:[...(prior?.lineage||[]),...lineage],active:assigned};
}
