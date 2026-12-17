// Consumer-independent adapter. Retrieval is discovery, never merge authorization.
// Existing source classifiers supply direct relationships; all claims retain source custody.
export function projectSourceMentions(prepared, sourceUrl, frame) {
  const editorial=prepared?.row?.editorialEvidence;
  const claims=[...(editorial?.titleClaims||[]),...(editorial?.excerptClaims||[])];
  return claims.filter(c=>typeof c.span==='string'&&c.span&&c.actor?.length&&c.object?.length)
    .map(c=>({sourceUrl,field:c.field,span:c.span,scope:c.scope,predicate:c.predicate,
      actor:c.actor,action:c.action,object:c.object,role:c.role,timeScope:c.timeScope,
      modality:c.modality,polarity:c.polarity,quantities:c.quantities,
      association:frame.multiEvent?'context-only':c.field==='title'?'headline-claim':'lead-claim'}));
}
const key=(a,b)=>JSON.stringify([a,b].sort());
export function collectSpecialistRelationships({candidates,frames,query,compare,lookup,prepared,policy}){
  if(!policy||!Array.isArray(policy.acceptedTypes)||!Number.isFinite(policy.linkWeight)||policy.linkWeight<=0||
     !Number.isInteger(policy.retrievalLimit)||policy.retrievalLimit<1)throw Error('Explicit specialist policy required');
  const active=new Map(),mentions=[],links=[],receipts=[],seen=new Set();
  const rows=[...candidates].sort((a,b)=>a.id.localeCompare(b.id));
  // Resolve only unambiguous canonical source identities. Never attach by headline.
  for(const c of rows){
    const id=lookup(c.anchorUrl);
    if(id===null||id===undefined)continue;
    if(!active.has(id))active.set(id,[]);
    active.get(id).push(c);
    mentions.push(...projectSourceMentions(prepared.get(id),c.anchorUrl,frames.get(c.anchorUrl)));
  }
  const byGraphUrl=new Map();
  for(const [id,cs] of active){
    const url=prepared.get(id)?.row?.url;
    if(url&&cs.length===1)byGraphUrl.set(url,cs[0]);
  }
  let queried=0,semanticQueries=0,retrieved=0,compared=0;
  for(const a of rows){
    const id=lookup(a.anchorUrl);
    if(id==null||active.get(id)?.length!==1||frames.get(a.anchorUrl)?.multiEvent)continue;
    const result=query(id,{limit:policy.retrievalLimit});queried++;semanticQueries+=Number(result.semanticAvailable===true);
    retrieved+=result.retrieved;
    for(const edge of result.edges){
      const b=byGraphUrl.get(edge.rightUrl);
      if(!b||a.id===b.id||frames.get(b.anchorUrl)?.multiEvent)continue;
      const pair=key(a.id,b.id);
      // Unknown forward evidence must not suppress a later qualified reverse query.
      if(seen.has(pair)||!policy.acceptedTypes.includes(edge.type)||!edge.evidence?.length)continue;
      seen.add(pair);compared++;
      const reverse=compare(edge.rightUrl,edge.leftUrl);
      const accepted=Boolean(reverse&&policy.acceptedTypes.includes(reverse.type)&&reverse.evidence?.length);
      const evidence={kind:'existing-source-specialist',forward:edge,reverse:reverse||null,
        limitation:'Direct source relationship; not verified fact or same physical occurrence.'};
      receipts.push({leftId:a.id,rightId:b.id,accepted,evidence});
      if(accepted)links.push({leftId:a.id,rightId:b.id,weight:policy.linkWeight,evidence});
    }
  }
  return {links,mentions,receipts,metrics:{queried,semanticQueries,retrieved,compared,accepted:links.length,mentions:mentions.length}};
}
