import {historicalRetrievalFeatures,retrievalStrength} from './insightHistoricalRetrievalFeatures.js';
import policy from '../../config/insight_history.json';
import {historicalSourceKeys,semanticStoryWitness} from './insightSemanticStory.js';
import {isInsightHistoricalReport,withinInsightHistoryWindow} from './insightRetention.js';
import {newsUrl} from './newsStoryIdentity.js';
const bytes=value=>new TextEncoder().encode(JSON.stringify(value)).length;
const scoped=row=>historicalSourceKeys(row);
const featureCache=()=>{const cache=new WeakMap();return row=>{if(!row||typeof row!=='object')return {keys:[],names:[],words:[],claims:[],scope:[]};if(!cache.has(row))cache.set(row,{...historicalRetrievalFeatures(row),scope:scoped(row)});return cache.get(row);};};
const hasScope=f=>Boolean(f.scope.length||f.keys.length);
const allKeys=f=>[...f.scope.map(k=>'scope:'+k),...f.keys];
const retrieval=(a,b)=>{const strength=retrievalStrength(a,b);return {...strength,scoped:a.scope.some(k=>b.scope.includes(k)),eligible:strength.eligible||a.scope.some(k=>b.scope.includes(k))};};
const valid=(item,now,hours)=>Boolean(newsUrl(item?.source)&&item.source.title&&isInsightHistoricalReport(item.source,now,hours)&&withinInsightHistoryWindow(item.observedAt,now,hours)&&Number(item.source.publishedAt)<=Number(item.observedAt));
// Independent source custody: no parent ID, no inferred occurrence relation.
// Source versions are not independent reports; latest observed wording wins.
export function reconcileHistoricalSources(previous,current,now,hours,invalidUrls=new Set()){
 const map=new Map(),features=featureCache();
 const latest=new Map(current.filter(item=>newsUrl(item?.source)).map(item=>[newsUrl(item.source),item]));
 for(const item of [...(previous||[]),...current]){
  const fresh=latest.get(newsUrl(item?.source));
  if(fresh&&fresh!==item&&(!valid(fresh,now,hours)||!hasScope(features(fresh.source))))continue;
  if(!valid(item,now,hours)||invalidUrls.has(newsUrl(item.source))||!hasScope(features(item.source)))continue;
  const key=newsUrl(item.source),prior=map.get(key);
  if(prior&&prior.observedAt>item.observedAt)continue;
  const same=prior&&prior.source.title===item.source.title&&String(prior.source.excerpt||'')===String(item.source.excerpt||'')&&prior.source.publishedAt===item.source.publishedAt;
  map.set(key,{source:item.source,observedAt:same?prior.observedAt:item.observedAt});
 }
 return [...map.values()].sort((a,b)=>b.source.publishedAt-a.source.publishedAt||newsUrl(a.source).localeCompare(newsUrl(b.source)));
}
// Prefer directly scoped rank anchors over generic history in the byte budget.
export function fitHistoricalSources(items,rankHistory,now,maxBytes=policy.maxIndexedSourceBytes){
 const features=featureCache();
 const rankSources=(rankHistory||[]).flatMap(e=>(e.rows||[]).map(r=>r.source).filter(Boolean));
 const byKey=new Map();for(const source of rankSources)for(const key of allKeys(features(source))){if(!byKey.has(key))byKey.set(key,[]);byKey.get(key).push(source);}
 const score=item=>{
  const f=features(item.source),peers=new Set(allKeys(f).flatMap(key=>byKey.get(key)||[]));
  let best=0;for(const anchor of peers){const r=retrieval(f,features(anchor));if(!r.eligible)continue;
   // A candidate can be useful even when no exact claim exists. Preserve
   // strongest current/historical ranked witnesses first, then retrieval pool.
   const priority=r.scoped||r.claims?3:r.names&&r.words>=policy.retrievalMinSharedWords?2:r.names||r.words>=policy.retrievalMinSharedWords?1:0;
   best=Math.max(best,priority);
  }return best;
 };
 const ranked=items.map(item=>({item,priority:score(item)})).sort((a,b)=>b.priority-a.priority||b.item.source.publishedAt-a.item.source.publishedAt||newsUrl(a.item.source).localeCompare(newsUrl(b.item.source)));
 // Equal-priority candidates are interleaved by publication day so a busy
 // latest edition does not evict the previous four days entirely.
 const groups=new Map();for(const entry of ranked){const key=entry.priority;const day=Math.floor((now-entry.item.source.publishedAt)/(policy.intervalHours*3600000));if(!groups.has(key))groups.set(key,new Map());const g=groups.get(key);if(!g.has(day))g.set(day,[]);g.get(day).push(entry.item);}
 const ordered=[];for(const g of groups.values()){const buckets=[...g.values()];for(let i=0;i<Math.max(...buckets.map(b=>b.length));i++)for(const b of buckets)if(b[i])ordered.push(b[i]);}
 let remaining=maxBytes-2;const kept=[];for(const item of ordered){const cost=bytes(item)+1;if(cost<=remaining){kept.push(item);remaining-=cost;}}
 return kept;
}

export function buildHistoricalSourceIndex(registry,now,hours){
 const index=new Map(),all=new Map(),features=featureCache();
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
 for(const item of all.values())for(const key of allKeys(features(item.source))){if(!index.has(key))index.set(key,[]);index.get(key).push(item);}
 return {size:all.size,scopedSize:new Set([...index.values()].flat().map(item=>newsUrl(item.source))).size,query(anchor,currentRows=[]){
  const seen=new Set([newsUrl(anchor),...currentRows.map(newsUrl)]),candidates=new Map(),af=features(anchor);
  for(const key of allKeys(af))for(const item of index.get(key)||[])if(!seen.has(newsUrl(item.source))&&retrieval(af,features(item.source)).eligible)candidates.set(newsUrl(item.source),item);
  const matches=[...candidates.values()].filter(item=>item.source.publishedAt<=anchor.publishedAt&&semanticStoryWitness(anchor,item.source,now,hours));
  // Disjoint interpretations of one short-name anchor are not a chain.
  const safe=matches.filter(item=>matches.every(other=>other===item||semanticStoryWitness(item.source,other.source,now,hours)));
  return {retrieved:candidates.size,eligibleEarlier:[...candidates.values()].filter(item=>item.source.publishedAt<=anchor.publishedAt).length,rawMatches:matches.length,matches:safe.sort((a,b)=>b.source.publishedAt-a.source.publishedAt)};
 }};
}
