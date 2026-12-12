// Producer-side transparent editorial prioritization; not factual confidence.
const criteria=['importance','materialDifferences','perspectives','continuity','sourceCustody','recency'];
const clamp=x=>Math.max(0,Math.min(1,x));
export function validateEditorialWeights(weights){
 if(!weights||criteria.some(k=>!Number.isFinite(weights[k])||weights[k]<0)||Object.keys(weights).some(k=>!criteria.includes(k)))throw Error('Explicit six editorial weights required');
 const sum=criteria.reduce((n,k)=>n+weights[k],0);
 if(!(sum>0))throw Error('Positive editorial weight total required');
 return Object.fromEntries(criteria.map(k=>[k,weights[k]/sum]));
}
export function editorialScore(detail,{weights,candidateLimit,referenceMs,historyHours}){
 const w=validateEditorialWeights(weights),k=detail.knowledgeState,e=detail.editorialEvidence;
 const best=Math.min(...detail.historicalRankEvidence.map(r=>r.rank));
 const recent=detail.information?.chronology?.at(-1)?.lead?.reportedAt;
 const span=historyHours*3600000;
 // Saturation reduces incentive to inflate the number of reports. Evidence
 // coverage measures typed contribution custody, not publisher credibility.
 const scale=n=>n/(1+n);
 const values={
  importance:Number.isFinite(best)?clamp((candidateLimit+1-best)/candidateLimit):0,
  materialDifferences:scale(k.reportedDifferenceCount+new Set((detail.reportedMilestones||[]).map(m=>JSON.stringify([m.family,m.scope]))).size),
  perspectives:scale(k.distinctPerspectives?.length||0),
  continuity:clamp((detail.information?.contributionDays||0)/Math.ceil(historyHours/24)),
  sourceCustody:e.contributions?clamp(e.typed/e.contributions):0,
  recency:Number.isFinite(recent)?clamp(1-(referenceMs-recent)/span):0
 };
 return {version:1,values,score:criteria.reduce((n,c)=>n+values[c]*w[c],0)};
}
