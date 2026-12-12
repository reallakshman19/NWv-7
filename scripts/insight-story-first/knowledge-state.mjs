// Producer-only source-backed issue knowledge. This is a reported-knowledge
// projection, not proof of actual event transitions or independent verification.
// Reuse the existing typed proposition schema; no new story-specific patterns.
const encode=JSON.stringify;
const fields=['state','modality','polarity','quantity','stated time'];
const parse=value=>{try{return JSON.parse(value);}catch{return null;}};
const compare=(a,b)=>a.reportedAt-b.reportedAt||a.key.localeCompare(b.key);
const distinct=(a,b)=>encode(a)!==encode(b);
export function buildIssueKnowledge(days){
 const observations=new Map(),context=new Set();
 for(const day of days||[])for(const angle of day.angles||[])for(const item of angle.contributions||[]){
  const key=parse(item.key);
  const source=(item.sources||[]).find(s=>Number.isFinite(s.publishedAt)&&s.url&&item.sourceStatements?.some(t=>t.url===s.url&&t.publishedAt===s.publishedAt&&t.text===item.text));
  if(!source)continue;
  const witness={key:item.key,text:item.text,url:source.url,reportedAt:source.publishedAt};
  if(key?.[0]!=='typed'){context.add(item.key);continue;}
  for(const raw of key[1]||[]){
   const f=parse(raw);
   // Preserve exact actor, object, predicate, scope and basis. A change of
   // time, state or quantity is a reported difference, not a causal conclusion.
   if(!Array.isArray(f)||!f[0]||!f[6]?.length||!f[7]?.length||f[2]==='role-action')continue;
   const track=encode([f[0],f[2],f[3],f[6],f[7]]);
   const signature=[f[1],f[4],f[5],f[8],f[9]];
   const list=observations.get(track)||[];
   list.push({...witness,signature});
   observations.set(track,list);
  }
 }
 const tracks=[],differences=[];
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
   for(const claim of state.claims){
    const signature=encode(claim.signature);
    if(prior&&prior.claims.length===1&&state.claims.length===1&&!seen.has(signature)){
     const before=prior.claims[0],changed=fields.filter((_,i)=>distinct(before.signature[i],claim.signature[i]));
     if(changed.length)differences.push({kind:'reported-knowledge-difference',scope,fields:changed,before:{key:before.key,text:before.text,url:before.url,reportedAt:before.reportedAt},after:{key:claim.key,text:claim.text,url:claim.url,reportedAt:claim.reportedAt}});
    }
   }
   for(const claim of state.claims)seen.add(encode(claim.signature));
   prior=state;
  }
  tracks.push({scope,distinctSignatures:seen.size,observations:ordered.length,latestReportedAt:states.at(-1).reportedAt,latestAlternatives:states.at(-1).claims.map(c=>({key:c.key,url:c.url,reportedAt:c.reportedAt,signature:c.signature}))});
 }
 differences.sort((a,b)=>b.after.reportedAt-a.after.reportedAt||a.scope.localeCompare(b.scope)||a.after.key.localeCompare(b.after.key));
 return {version:1,typedTrackCount:tracks.length,untypedContributionCount:context.size,reportedDifferenceCount:differences.length,differences,tracks};
}
