// Development oracle diagnostics: distinguish discovery, classifier and resolver.
 // Labels are external to production and must never feed merge decisions.
export function diagnoseRelationships({labels,provider,candidate,frames,limit,negativeLimit,acceptedTypes}){
 const anchorGroup=new Map(candidate.episodes.flatMap((e,i)=>e.anchorUrls.map(u=>[u,i])));
 const labelsByUrl=labels.flatMap((group,i)=>group.map(url=>({url,i})));
 const queryCache=new Map(),valid=new Set(acceptedTypes),pos=[],neg=[];
 const query=url=>{
  if(!queryCache.has(url)){
   const id=provider.lookup(url);
   queryCache.set(url,id==null?null:provider.query(id,{limit}));
  }
  return queryCache.get(url);
 };
 const canonical=url=>{const id=provider.lookup(url);return id==null?null:provider.prepared.get(id)?.row?.url||null};
 const evidence=(from,to)=>{
  const q=query(from),target=canonical(to);
  if(!q||!target)return {retrieval:null,classification:null};
  const r=q.discovery?.find(x=>x.url===target||x.url===to)||null;
  const e=q.edges?.find(x=>x.rightUrl===target)||null;
  return {retrieval:r?{channels:r.channels,focusChannels:r.focusChannels||[]}:null,classification:e?{type:e.type,basis:e.basis}:null};
 };
 for(let i=0;i<labelsByUrl.length;i++)for(let j=i+1;j<labelsByUrl.length;j++){
  const a=labelsByUrl[i],b=labelsByUrl[j],left=a.url,right=b.url;
  if(!anchorGroup.has(left)||!anchorGroup.has(right))continue;
  const forward=evidence(left,right),reverse=evidence(right,left);
  const row={left,right,expected:a.i===b.i,actual:anchorGroup.get(left)===anchorGroup.get(right),forward,reverse};
  if(row.expected)pos.push(row);else if(row.actual||forward.retrieval||reverse.retrieval||forward.classification&&valid.has(forward.classification.type)||reverse.classification&&valid.has(reverse.classification.type))neg.push(row);
 }
 // Keep every observed false merge before other difficult negatives.
 neg.sort((a,b)=>Number(b.actual)-Number(a.actual)||a.left.localeCompare(b.left)||a.right.localeCompare(b.right));
 const chosen=[...pos,...neg.slice(0,negativeLimit)];
 for(const row of chosen){
  const f=provider.compare(row.left,row.right),b=provider.compare(row.right,row.left);
  const nonBridging=Boolean(frames.get(row.left)?.multiEvent||frames.get(row.right)?.multiEvent);
  const direct=Boolean(f&&b&&valid.has(f.type)&&valid.has(b.type)&&f.evidence?.length&&b.evidence?.length);
  const discovered=Boolean(row.forward.retrieval||row.reverse.retrieval||row.forward.classification||row.reverse.classification);
  row.direct={forward:f?{type:f.type,basis:f.basis,evidence:f.evidence}:null,reverse:b?{type:b.type,basis:b.basis,evidence:b.evidence}:null,reciprocal:direct};
  row.nonBridging=nonBridging;
  row.stage=row.expected===row.actual?'correct':!row.expected?'false-merge':nonBridging?'non-bridging':!discovered?'discovery-miss':!direct?'classifier-rejection':'resolver-fragmentation';
 }
 const stages={};for(const row of chosen)stages[row.stage]=(stages[row.stage]||0)+1;
 return {scope:'existing development labels, not independent; negative subset selected by retrieval or false merge',positives:pos.length,difficultNegativesAvailable:neg.length,difficultNegativesTested:Math.min(neg.length,negativeLimit),stages,rows:chosen};
}
