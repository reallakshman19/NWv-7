// Producer-only, source-dated rank authority. No browser observation or invented edition.
import {readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
const finite=n=>Number.isFinite(n)&&n>0;
export function reconcileRankLedger({current,previous,observations,referenceMs,historyHours,candidateLimit}){
 if(!finite(referenceMs)||!finite(historyHours)||!Number.isInteger(candidateLimit)||candidateLimit<1)throw Error('Explicit rank ledger policy required');
 const cutoff=referenceMs-historyHours*3600000;
 const sameProfile=Boolean(previous&&current&&previous.preferenceFingerprint===current.preferenceFingerprint&&previous.rankingPolicyVersion===current.rankingPolicyVersion);
 const editions=new Map(),conflicts=new Set(sameProfile?(previous.conflictingClocks||[]).filter(t=>finite(t)&&t>=cutoff&&t<=referenceMs):[]);
 const valid=e=>e?.provenance==='snapshot-reference'&&finite(e.rankedAt)&&e.rankedAt>=cutoff&&e.rankedAt<=referenceMs&&e.sourceSnapshotAt===e.rankedAt&&typeof e.sourceSnapshotHash==='string'&&e.sourceSnapshotHash.length>0&&typeof e.preferenceFingerprint==='string'&&e.preferenceFingerprint===current?.preferenceFingerprint&&e.rankingPolicyVersion===current?.rankingPolicyVersion&&Array.isArray(e.rows)&&e.rows.length>0&&e.rows.length<=candidateLimit&&e.rows.every((r,i)=>r.rank===i+1&&typeof r.url==='string'&&/^https?:\/\//i.test(r.url))&&new Set(e.rows.map(r=>r.url)).size===e.rows.length;
 for(const e of [...(previous?.editions||[]),...(observations||[]),current]){
  if(!valid(e)||conflicts.has(e.rankedAt))continue;
  const prior=editions.get(e.rankedAt);
  // Two different snapshots at the same observation clock cannot establish one rank.
  if(prior&&(prior.sourceSnapshotHash!==e.sourceSnapshotHash||JSON.stringify(prior.rows)!==JSON.stringify(e.rows))){editions.delete(e.rankedAt);conflicts.add(e.rankedAt);continue;}
  editions.set(e.rankedAt,e);
 }
 return {version:1,referenceMs,historyHours,preferenceFingerprint:current?.preferenceFingerprint??null,rankingPolicyVersion:current?.rankingPolicyVersion??null,editions:[...editions.values()].sort((a,b)=>a.rankedAt-b.rankedAt),conflictingClocks:[...conflicts].sort((a,b)=>a-b)};
}
export function rankCandidateIndex(ledger){
 const candidates=new Map();
 for(const e of ledger.editions)for(const row of e.rows){
  const observations=candidates.get(row.url)||[];
  observations.push({rank:row.rank,rankedAt:e.rankedAt,sourceSnapshotHash:e.sourceSnapshotHash,provenance:e.provenance});
  candidates.set(row.url,observations);
 }
 return candidates;
}
export function storyRankEvidence(memberUrls,index){
 const byEdition=new Map();
 for(const url of new Set(memberUrls))for(const entry of index.get(url)||[]){
  const prior=byEdition.get(entry.rankedAt);
  if(!prior||entry.rank<prior.rank||(entry.rank===prior.rank&&url<prior.url))byEdition.set(entry.rankedAt,{...entry,url});
 }
 return [...byEdition.values()].sort((a,b)=>a.rankedAt-b.rankedAt);
}
export async function readArchivedRankObservations(source,buildObservation){
 const observations=[],warnings=[];
 for(const name of (await readdir(source)).sort()){
  if(!/^(?:insight_(?:latest|20\d{2}-\d{2}-\d{2})|sections_20\d{2}-\d{2}-\d{2}(?:[-T][\da-f-]+)?)\.json$/.test(name))continue;
  try{
   const snapshot=JSON.parse(await readFile(join(source,name),'utf8'));
   if(name.startsWith('sections_')){const observation=buildObservation(snapshot);if(observation)observations.push(observation);}
   else if(Array.isArray(snapshot.publishedRankHistory))observations.push(...snapshot.publishedRankHistory);
  }catch(error){warnings.push({file:name,message:error.message});}
 }
 return {observations,warnings};
}
