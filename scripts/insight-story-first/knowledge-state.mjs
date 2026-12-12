// Producer-only source-backed issue knowledge. This is a reported-knowledge
// projection, not proof of actual event transitions or independent verification.
// Reuse the existing typed proposition schema; no new story-specific patterns.
import {interpretedClaim} from './issue-claim-identity.mjs';
const encode=JSON.stringify;
const fields=['state','modality','polarity','quantity','stated time'];
const parse=value=>{try{return JSON.parse(value);}catch{return null;}};
const compare=(a,b)=>a.reportedAt-b.reportedAt||a.key.localeCompare(b.key);
const distinct=(a,b)=>encode(a)!==encode(b);
const stated=v=>Array.isArray(v)?v.length>0:v!==null&&v!==undefined&&v!=='';
const sourceWitness=c=>({key:c.key,text:c.text,url:c.url,reportedAt:c.reportedAt});
export function buildIssueKnowledge(days){
 const observations=new Map(),context=new Set(),perspectives=new Map();
 for(const day of days||[])for(const angle of day.angles||[])for(const item of angle.contributions||[]){
  const key=parse(item.key);
  const witnesses=[];
  // The explicit source-local typed evidence takes precedence over the
  // editorial grouping key. It survives procedure and context deduplication.
  for(const t of item.typedStatements||[]){
   if(!item.sources?.some(s=>s.url===t.url&&s.publishedAt===t.publishedAt)||!item.sourceStatements?.some(s=>s.url===t.url&&s.publishedAt===t.publishedAt&&s.text===t.text))continue;
   witnesses.push({raw:t.key,key:item.key,text:t.text,url:t.url,reportedAt:t.publishedAt});
  }
  if(!witnesses.length&&key?.[0]==='typed'){
   const source=(item.sources||[]).find(s=>Number.isFinite(s.publishedAt)&&s.url&&item.sourceStatements?.some(t=>t.url===s.url&&t.publishedAt===s.publishedAt&&t.text===item.text));
   if(source)for(const raw of key[1]||[])witnesses.push({raw,key:item.key,text:item.text,url:source.url,reportedAt:source.publishedAt});
  }
  if(!witnesses.length){context.add(item.key);continue;}
  for(const {raw,...witness} of witnesses){
   const f=interpretedClaim(raw,witness.text);
   if(!Array.isArray(f)||!f[0]||!f[6]?.length||!f[7]?.length||f[2]==='role-action'||!Number.isFinite(witness.reportedAt))continue;
   // The extractor's grammar basis is not an issue dimension. Keep the
   // actual actor/object/predicate/action discriminator instead.
   const track=encode([f[0],f[3],f[6],f[7]]);
   const signature=[f[1],f[4],f[5],f[8],f[9]];
   const list=observations.get(track)||[];
   if(!list.some(x=>x.url===witness.url&&x.reportedAt===witness.reportedAt&&encode(x.signature)===encode(signature)))list.push({...witness,signature});
   observations.set(track,list);
   // Actor-specific reported positions remain separate. Compare only explicit
   // common stated time and identical predicate/object/action, not topic labels.
   if(f[9]?.length){const scope=encode([f[0],f[3],f[7],f[9]]),group=perspectives.get(scope)||new Map();
    const actor=encode(f[6]),positions=group.get(actor)||new Map(),key=encode(signature);
    const prior=positions.get(key);if(!prior||compare(witness,prior)<0)positions.set(key,{...witness,signature,actor:f[6]});
    group.set(actor,positions);perspectives.set(scope,group);
   }
  }
 }
 const tracks=[],differences=[],newDetails=[];
 for(const [scope,list] of observations){
  const ordered=list.sort(compare),seen=new Set(),states=[];
  // Group simultaneous observations; never invent their order or label them
  // contradictory merely because two values differ.
  for(const item of ordered){
   let state=states.at(-1);
   if(!state||state.reportedAt!==item.reportedAt){state={reportedAt:item.reportedAt,claims:[]};states.push(state);}
   if(!state.claims.some(c=>encode(c.signature)===encode(item.signature)))state.claims.push(item);
  }
  let prior=null;
  for(const state of states){
   const novel=state.claims.some(c=>!seen.has(encode(c.signature)));
   for(const claim of state.claims){
    const signature=encode(claim.signature);
    if(prior&&prior.claims.length===1&&state.claims.length===1&&!seen.has(signature)){
     const before=prior.claims[0];
     const changed=fields.filter((_,i)=>stated(before.signature[i])&&stated(claim.signature[i])&&distinct(before.signature[i],claim.signature[i]));
     const added=fields.filter((_,i)=>!stated(before.signature[i])&&stated(claim.signature[i]));
     if(changed.length)differences.push({kind:'reported-knowledge-difference',scope,fields:changed,before:sourceWitness(before),after:sourceWitness(claim)});
     if(added.length)newDetails.push({kind:'newly-stated-information',scope,fields:added,before:sourceWitness(before),after:sourceWitness(claim)});
    }
   }
   for(const claim of state.claims)seen.add(encode(claim.signature));
   // Repeated assertions corroborate known information, not a new state.
   // Keep the first observation of the latest genuinely novel signature.
   if(!prior||novel)prior=state;
  }
  tracks.push({scope,distinctSignatures:seen.size,observations:ordered.length,latestReportedAt:states.at(-1).reportedAt,latestAlternatives:states.at(-1).claims.map(c=>({key:c.key,url:c.url,reportedAt:c.reportedAt,signature:c.signature}))});
 }
 differences.sort((a,b)=>b.after.reportedAt-a.after.reportedAt||a.scope.localeCompare(b.scope)||a.after.key.localeCompare(b.after.key));
 const distinctPerspectives=[];
 for(const [scope,actors] of perspectives){if(actors.size<2)continue;const groups=[...actors.values()];const positions=groups.flatMap(p=>[...p.values()]).sort(compare);if(!groups.some((a,i)=>groups.slice(i+1).some(b=>[...a.keys()].some(x=>[...b.keys()].some(y=>x!==y)))))continue;distinctPerspectives.push({scope,positions:positions.map(({signature,...p})=>p)});}
 newDetails.sort((a,b)=>b.after.reportedAt-a.after.reportedAt||a.scope.localeCompare(b.scope)||a.after.key.localeCompare(b.after.key));
 return {version:1,newDetails,distinctPerspectives,typedTrackCount:tracks.length,untypedContributionCount:context.size,reportedDifferenceCount:differences.length,differences,tracks};
}
