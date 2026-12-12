import policy from '../../config/insight_history.json';
import {historicalSourceKeys,semanticStoryWitness} from './insightSemanticStory.js';
import {isInsightHistoricalReport,withinInsightHistoryWindow} from './insightRetention.js';
import {newsUrl} from './newsStoryIdentity.js';
const bytes=value=>new TextEncoder().encode(JSON.stringify(value)).length;
const scoped=row=>historicalSourceKeys(row);
const valid=(item,now,hours)=>Boolean(newsUrl(item?.source)&&item.source.title&&isInsightHistoricalReport(item.source,now,hours)&&withinInsightHistoryWindow(item.observedAt,now,hours)&&Number(item.source.publishedAt)<=Number(item.observedAt));
// Independent source custody: no parent ID, no inferred occurrence relation.
// Source versions are not independent reports; latest observed wording wins.
export function reconcileHistoricalSources(previous,current,now,hours,invalidUrls=new Set()){
 const map=new Map();
 const latest=new Map(current.filter(item=>newsUrl(item?.source)).map(item=>[newsUrl(item.source),item]));
 for(const item of [...(previous||[]),...current]){
  const fresh=latest.get(newsUrl(item?.source));
  if(fresh&&fresh!==item&&(!valid(fresh,now,hours)||!scoped(fresh.source).length))continue;
  if(!valid(item,now,hours)||invalidUrls.has(newsUrl(item.source))||!scoped(item.source).length)continue;
  const key=newsUrl(item.source),prior=map.get(key);
  if(prior&&prior.observedAt>item.observedAt)continue;
  const same=prior&&prior.source.title===item.source.title&&String(prior.source.excerpt||'')===String(item.source.excerpt||'')&&prior.source.publishedAt===item.source.publishedAt;
  map.set(key,{source:item.source,observedAt:same?prior.observedAt:item.observedAt});
 }
 return [...map.values()].sort((a,b)=>b.source.publishedAt-a.source.publishedAt||newsUrl(a.source).localeCompare(newsUrl(b.source)));
}
// Prefer directly scoped rank anchors over generic history in the byte budget.
export function fitHistoricalSources(items,rankHistory,now,maxBytes=policy.maxIndexedSourceBytes){
 const rankSources=(rankHistory||[]).flatMap(e=>(e.rows||[]).map(r=>r.source).filter(Boolean));
 const byKey=new Map();for(const source of rankSources)for(const key of scoped(source)){if(!byKey.has(key))byKey.set(key,[]);byKey.get(key).push(source);}
 const relevant=item=>scoped(item.source).some(key=>(byKey.get(key)||[]).some(anchor=>semanticStoryWitness(anchor,item.source,now,policy.historyHours)));
 const ranked=items.map(item=>({item,relevant:relevant(item)})).sort((a,b)=>Number(b.relevant)-Number(a.relevant)||b.item.source.publishedAt-a.item.source.publishedAt);
 let remaining=maxBytes-2;const kept=[];for(const {item} of ranked){const cost=bytes(item)+1;if(cost<=remaining){kept.push(item);remaining-=cost;}}
 return kept;
}
export function buildHistoricalSourceIndex(registry,now,hours){
 const index=new Map(),all=new Map();
 const add=item=>{
  if(!valid(item,now,hours)||item.observedAt>=registry.observedAt)return;
  const url=newsUrl(item.source),prior=all.get(url);
  if(!prior||prior.observedAt<item.observedAt)all.set(url,item);
 };
 if(registry?.historyHours){
  for(const item of registry.indexedSources||[])add(item);
  // Legacy migration only. A present independent archive is authoritative;
  // older parent records must not resurrect removed or superseded sources.
  if(!Array.isArray(registry.indexedSources))for(const row of registry.records||[]){if(row.retiredAmbiguous)continue;
   add({source:row.source,observedAt:row.observedAt});for(const item of [...(row.sourceObservations||[]),...(row.observations||[])])add(item);
  }
 }
 for(const item of all.values())for(const key of scoped(item.source)){if(!index.has(key))index.set(key,[]);index.get(key).push(item);}
 return {size:all.size,scopedSize:new Set([...index.values()].flat().map(item=>newsUrl(item.source))).size,query(anchor,currentRows=[]){
  const seen=new Set([newsUrl(anchor),...currentRows.map(newsUrl)]),candidates=new Map();
  for(const key of scoped(anchor))for(const item of index.get(key)||[])if(!seen.has(newsUrl(item.source)))candidates.set(newsUrl(item.source),item);
  const matches=[...candidates.values()].filter(item=>item.source.publishedAt<=anchor.publishedAt&&semanticStoryWitness(anchor,item.source,now,hours));
  // Disjoint interpretations of one short-name anchor are not a chain.
  const safe=matches.filter(item=>matches.every(other=>other===item||semanticStoryWitness(item.source,other.source,now,hours)));
  return {retrieved:candidates.size,matches:safe.sort((a,b)=>b.source.publishedAt-a.source.publishedAt)};
 }};
}
