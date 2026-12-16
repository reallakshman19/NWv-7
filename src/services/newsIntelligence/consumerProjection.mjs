import {resolveFollowedEpisodes} from './episodeAliases.mjs';
// Explicit module policy; does not rank or mutate the supplied source rows.
export function projectNewsModule({registry,rankedRows,mode,limit,followedIds=[]}){
 if(!["annotate","distinct-episodes","following","coverage"].includes(mode)||!Number.isInteger(limit)||limit<0)throw Error("Explicit consumer projection policy required");
 const by=new Map(registry.active.flatMap(e=>e.anchorUrls.map(u=>[u,e]))),seen=new Set(),followed=mode==='following'?resolveFollowedEpisodes(registry,followedIds).resolved:new Map(),rows=[];
 for(const row of rankedRows){
  const u=row.anchorUrl||row.url,ep=by.get(u),id=ep?.id||null;
  if(mode==="following"&&!followed.has(id))continue;
  if((mode==="distinct-episodes"||mode==="following"||mode==="coverage")&&id&&seen.has(id))continue;
  if(id)seen.add(id);
  rows.push({...row,episodeId:id,episodeStatus:ep?"provisional":"unresolved",...(mode==="coverage"&&ep?{candidateSourceCount:ep.sourceUrls.length}:{}),...(mode==='following'?{followedFromIds:followed.get(id)}:{})});
  if(rows.length>=limit)break;
 }return limit===0?[]:rows;
}
