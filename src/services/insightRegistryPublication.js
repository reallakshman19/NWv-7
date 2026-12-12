import policy from '../../config/insight_history.json';
import {encodeInsightRegistry} from './insightRegistryWire.js';
const bytes=value=>new TextEncoder().encode(value).length;
// Preserve the native source edition even if optional continuity cannot fit.
export function fitInsightRegistryPublication(snapshot,registry,rankHistory,maxBytes=policy.maxPublicationBytes){
 const activeIds=new Set(registry.active.map(([,id])=>id)),active=registry.records.filter(r=>activeIds.has(r.id)),retired=registry.records.filter(r=>!activeIds.has(r.id));
 const serialize=(records,history=rankHistory)=>{
  const wire=records?encodeInsightRegistry({...registry,records}):undefined;
  const output=JSON.stringify({...snapshot,storyRegistry:wire,publishedRankHistory:history});
  return {output,bytes:bytes(output),registry:wire,recordCount:records?.length||0,rankEditions:history?.length||0};
 };
 let best=serialize(registry.records);
 if(best.bytes<=maxBytes)return {...best,trimmed:0};
 let low=0,high=retired.length-1;best=serialize(active);
 if(best.bytes<=maxBytes){
  while(low<=high){const mid=Math.floor((low+high)/2),candidate=serialize([...active,...retired.slice(0,mid)]);
   if(candidate.bytes<=maxBytes){best=candidate;low=mid+1;}else high=mid-1;}
  return {...best,trimmed:registry.records.length-best.recordCount};
 }
 best=serialize(null);
 if(best.bytes>maxBytes)best=serialize(null,null);
 return {...best,trimmed:registry.records.length};
}
