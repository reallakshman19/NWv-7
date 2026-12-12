import policy from '../../config/insight_history.json';
import rankedPolicy from '../../config/insight_ranked_briefing.json';
import {rankedStorySource,semanticStoryWitness} from './insightSemanticStory.js';
import {newsUrl} from './newsStoryIdentity.js';
import {INSIGHT_HISTORY_MS,INSIGHT_RANK_INTERVAL_MS} from './insightHistoryPolicy.js';
const key='nw.insight.ranked-observations.v1';
let memory=[];
const clock=x=>Number(x?.rankedAt);
export function compactRankObservation(value){
 if(value?.version!==1||!value.preferenceFingerprint||!value.rankingPolicyVersion||!Number.isFinite(value.rankedAt)||value.rankedAt<=0||!Array.isArray(value.rows))return null;
 const rows=value.rows.map(({rank,story})=>{const source=Number(story?.publishedAt)<=value.rankedAt?rankedStorySource(story):null;return {rank,url:newsUrl(story),...(source?{source}: {})};});
 if(!rows.length||rows.length>rankedPolicy.candidateLimit||rows.some((r,i)=>r.rank!==i+1||!r.url)||new Set(rows.map(r=>r.url)).size!==rows.length)return null;
 return {rankedAt:value.rankedAt,preferenceFingerprint:value.preferenceFingerprint,rankingPolicyVersion:value.rankingPolicyVersion,sourceSnapshotAt:value.sourceSnapshotAt??null,sourceSnapshotHash:value.sourceSnapshotHash??null,provenance:value.provenance==='snapshot-reference'?'snapshot-reference':'observed',rows};
}
const valid=x=>x&&Number.isFinite(x.rankedAt)&&x.rankedAt>0&&typeof x.preferenceFingerprint==='string'&&typeof x.rankingPolicyVersion==='string'&&Array.isArray(x.rows)&&x.rows.length>0&&x.rows.length<=rankedPolicy.candidateLimit&&x.rows.every((r,i)=>r.rank===i+1&&typeof r.url==='string'&&newsUrl({url:r.url})===r.url)&&new Set(x.rows.map(r=>r.url)).size===x.rows.length;
const compatible=(a,b)=>a.preferenceFingerprint===b.preferenceFingerprint&&a.rankingPolicyVersion===b.rankingPolicyVersion;
export function rankHistoryBuckets(current,observations,hours=policy.historyHours){
 const now=clock(current),count=Math.min(policy.historyHours,hours)/policy.intervalHours;
 if(!valid(current)||!Number.isInteger(count)||count<1)return [];
 const candidates=[current,...observations.filter(valid)].filter(x=>compatible(x,current)&&clock(x)<=now&&now-clock(x)<INSIGHT_HISTORY_MS);
 const buckets=Array.from({length:count},(_,i)=>({dayOffset:i,edition:null}));
 buckets[0].edition=current;
 for(const e of candidates.sort((a,b)=>Number(a.provenance==='snapshot-reference')-Number(b.provenance==='snapshot-reference')||clock(b)-clock(a))){
  const i=Math.floor((now-clock(e))/INSIGHT_RANK_INTERVAL_MS);
  if(buckets[i]&&!buckets[i].edition)buckets[i].edition=e;
 }
 return buckets;
}
export function storyRankHistory(current,observations,verifiedUrls,hours=policy.historyHours,{anchor}={}){
 const urls=new Set(verifiedUrls.filter(Boolean));
 const days=rankHistoryBuckets(current,observations,hours).map(({dayOffset,edition})=>{
  const exact=edition?.rows.filter(r=>urls.has(r.url))||[];
  const semantic=edition?.rows.filter(r=>!urls.has(r.url)&&anchor&&r.source&&newsUrl(r.source)===r.url&&Number(r.source.publishedAt)<=edition.rankedAt&&semanticStoryWitness(anchor,r.source,current.rankedAt,hours))||[];
  const witnesses=[...exact.filter(r=>r.source),...semantic];
  const unambiguous=!witnesses.some((a,i)=>witnesses.slice(i+1).some(b=>!semanticStoryWitness(a.source,b.source,current.rankedAt,hours)));
  const matches=[...exact,...(unambiguous?semantic:[])];
  const ranks=matches.map(r=>r.rank);
  return {dayOffset,rankedAt:edition?.rankedAt??null,rank:ranks.length?Math.min(...ranks):null,matchedUrls:matches.map(r=>r.url),semanticMatch:matches.some(r=>!urls.has(r.url)),historicalSemanticMatch:dayOffset>0&&matches.some(r=>!urls.has(r.url)),provenance:edition?(edition.provenance||'observed'):null,state:!edition?'unknown':ranks.length?'ranked':'not-ranked'};
 });
 return {days,daysRanked:days.filter(d=>d.state==='ranked').length,availableDays:days.filter(d=>d.state!=='unknown').length,referenceDays:days.filter(d=>d.provenance==='snapshot-reference').length};
}
// Existing browser presentation storage is an observation cache, not a new
// server database or reconstructed ranking. Missing history stays unknown.
export function observeInsightRank(authority,{storage=globalThis.localStorage,now=Date.now()}={}){
 const current=compactRankObservation(authority);
 if(!current||current.rankedAt>now)return [];
 let persisted=[];
 try{const raw=storage?.getItem(key);if(raw&&raw.length<=policy.maxRankCacheBytes){const parsed=JSON.parse(raw);if(Array.isArray(parsed))persisted=parsed;}}catch{/* cache optional */}
 const map=new Map();
 for(const e of [current,...memory,...persisted].filter(valid).filter(x=>x.rankedAt<=now&&now-x.rankedAt<INSIGHT_HISTORY_MS).sort((a,b)=>clock(b)-clock(a))){
  const k=JSON.stringify([e.preferenceFingerprint,e.rankingPolicyVersion,e.rankedAt]);
  if(!map.has(k))map.set(k,e);
 }
 // Preserve daily representatives per compatible profile before retaining
 // extra intraday observations; busy refreshes must not evict older days.
 const retained=[],days=new Set();
 for(const e of map.values()){const k=JSON.stringify([e.preferenceFingerprint,e.rankingPolicyVersion,Math.floor((now-e.rankedAt)/INSIGHT_RANK_INTERVAL_MS)]);if(!days.has(k)){days.add(k);retained.push(e);}}
 for(const e of map.values())if(!retained.includes(e))retained.push(e);
 memory=retained.slice(0,policy.maxRankEditions);
 try{const raw=JSON.stringify(memory);if(raw.length<=policy.maxRankCacheBytes)storage?.setItem(key,raw);}catch{/* current edition still usable */}
 return memory.filter(x=>compatible(x,current)&&x.rankedAt<=current.rankedAt);
}

export function mergePublishedRankHistory(previous,current,now){
 const byEdition=new Map();
 for(const edition of [...(Array.isArray(previous)?previous:[]),current].filter(valid).filter(e=>e.provenance==='snapshot-reference'&&clock(e)<=now&&now-clock(e)<INSIGHT_HISTORY_MS).sort((a,b)=>clock(b)-clock(a))){
  const key=JSON.stringify([edition.preferenceFingerprint,edition.rankingPolicyVersion,clock(edition)]);
  if(!byEdition.has(key))byEdition.set(key,edition);
 }
 const editions=[...byEdition.values()],representatives=new Map();
 for(const e of editions){const k=JSON.stringify([e.preferenceFingerprint,e.rankingPolicyVersion,Math.floor((now-clock(e))/INSIGHT_RANK_INTERVAL_MS)]);if(!representatives.has(k))representatives.set(k,e);}
 return [...new Set([...representatives.values(),...editions])].slice(0,policy.maxRankEditions);
}
