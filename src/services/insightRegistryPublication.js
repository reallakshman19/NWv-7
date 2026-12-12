import {fitHistoricalSources} from './insightHistoricalSourceIndex.js';
import policy from '../../config/insight_history.json';
import {encodeInsightRegistry} from './insightRegistryWire.js';
import {newsUrl} from './newsStoryIdentity.js';
const bytes=value=>new TextEncoder().encode(value).length;
const urlsFor=row=>[row.source,...(row.memberSources||[]),...(row.sourceObservations||[]).map(item=>item.source),...(row.observations||[]).map(item=>item.source)].map(newsUrl).filter(Boolean);
// Prefer current and historical ranked evidence, plus directly witnessed
// neighbours. No topic-only propagation; discarded rows never leave ghost links.
export function prioritizeRegistryRecords(registry,rankHistory){
 const ranks=new Map();
 for(const [i,edition] of (rankHistory||[]).entries())for(const row of edition.rows||[]){
  if(!ranks.has(row.url))ranks.set(row.url,{edition:i,rank:row.rank});
 }
 const active=new Set(registry.active.map(([,id])=>id));
 const direct=new Map();
 for(const row of registry.records){
  const matches=urlsFor(row).map(url=>ranks.get(url)).filter(Boolean).sort((a,b)=>a.edition-b.edition||a.rank-b.rank);
  if(matches.length)direct.set(row.id,matches[0]);
 }
 const linked=new Set();
 for(const row of registry.records)if(direct.has(row.id))for(const edge of row.linkEvidence||[])linked.add(edge.id);
 const tier=row=>direct.has(row.id)?0:linked.has(row.id)?1:active.has(row.id)?2:3;
 return registry.records.slice().sort((a,b)=>tier(a)-tier(b)||(direct.get(a.id)?.edition??0)-(direct.get(b.id)?.edition??0)||(direct.get(a.id)?.rank??0)-(direct.get(b.id)?.rank??0)||b.observedAt-a.observedAt||a.id.localeCompare(b.id));
}
export function projectRegistryRecords(registry,records){
 const ids=new Set(records.map(row=>row.id));
 const active=registry.active.filter(([,id])=>ids.has(id));
 return {...registry,records:records.map(row=>({...row,
  linked:(row.linked||[]).filter(id=>ids.has(id)),
  linkEvidence:(row.linkEvidence||[]).filter(edge=>ids.has(edge.id)),
  predecessors:(row.predecessors||[]).filter(id=>ids.has(id)),
  ...(row.threadId?.startsWith('thread:anchor:')&&!ids.has(decodeURIComponent(row.threadId.slice('thread:anchor:'.length)))?{threadId:null,threadBasis:null}: {})})),
  active};
}
export function fitInsightRegistryPublication(snapshot,registry,rankHistory,maxBytes=policy.maxPublicationBytes){
 const indexedTotal=registry.indexedSources?.length||0;
 const indexedSources=fitHistoricalSources(registry.indexedSources||[],rankHistory,registry.observedAt);
 registry={...registry,...(registry.indexedSources?{indexedSources}: {})};
 const ordered=prioritizeRegistryRecords(registry,rankHistory);
 const activeIds=new Set(registry.active.map(([,id])=>id));
 const rankUrls=new Set((rankHistory||[]).flatMap(e=>(e.rows||[]).map(r=>r.url)));
 const relevant=registry.records.filter(row=>urlsFor(row).some(url=>rankUrls.has(url)));
 const serialize=(records,history=rankHistory)=>{
  const projected=records?.length?projectRegistryRecords(registry,records):null;
  const decodedBytes=projected?bytes(JSON.stringify(projected)):0;
  const wire=projected?encodeInsightRegistry(projected):undefined;
  const output=JSON.stringify({...snapshot,storyRegistry:wire,publishedRankHistory:history});
  const ids=new Set((records||[]).map(row=>row.id));
  return {output,bytes:bytes(output),decodedBytes,registry:wire,recordCount:records?.length||0,rankEditions:history?.length||0,
   activeRetained:(records||[]).filter(row=>activeIds.has(row.id)).length,activeTotal:activeIds.size,indexedTotal,indexedRetained:wire?indexedSources.length:0,
   rankedRetained:relevant.filter(row=>ids.has(row.id)).length,rankedTotal:relevant.length};
 };
 let best=serialize(registry.records);
 const fits=value=>value.bytes<=maxBytes&&value.decodedBytes<=policy.maxRegistryDecodedBytes;
 if(fits(best))return {...best,trimmed:0};
 // Binary prefix budget fit, not all-or-nothing active admission. Keep a
 // usable native edition even when only a portion of optional history fits.
 let low=1,high=ordered.length-1;best=serialize(null);
 while(low<=high){const mid=Math.floor((low+high)/2),candidate=serialize(ordered.slice(0,mid));
  if(fits(candidate)){best=candidate;low=mid+1;}else high=mid-1;
 }
 if(best.bytes>maxBytes)best=serialize(null,null);
 return {...best,trimmed:registry.records.length-best.recordCount};
}
