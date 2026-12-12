// Continuing story != same occurrence. Reuse existing source-local scopes
// and explicitly asserted transitions. No topic-only or transitive membership.
const unique=values=>[...new Set(values)];
const normalize=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const transitionKey=c=>JSON.stringify([c.subject,c.predicate,c.object]);
export function prepareThreadWitness(row,refs,scopes,claims){
 const text=[row.title,row.summary].filter(Boolean).join(' ');
 // A numbered progression must be asserted in the source, not estimated
 // from retrieval similarity. Normalize explicit ordinal forms only.
 const days=[...text.matchAll(/\b(?:day\s+(\d{1,2})|(\d{1,2})(?:st|nd|rd|th)\s+day|(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\s+day)\b/gi)].map(m=>Number(m[1]||m[2])||['first','second','third','fourth','fifth','sixth','seventh','eighth','ninth','tenth'].indexOf(m[3]?.toLowerCase())+1).filter(Boolean);
 const day=unique(days).length===1?days[0]:null;
 const stamp=Number(row.publishedAt),origin=day&&Number.isFinite(stamp)?Math.floor(stamp/86400000)-day+1:null;
 const transitions=claims.map(({source,...claim})=>claim);
 return {scopes:refs.thread||[],qualified:scopes,day,origin,transitions};
}
export function buildThreadIndex(prepared,policy){
 const postings=new Map(),add=(k,id)=>{if(!postings.has(k))postings.set(k,new Set());postings.get(k).add(id);};
 for(const [id,value] of prepared){for(const key of value.thread.scopes)add('scope:'+key,id);for(const c of value.thread.transitions)add('state:'+transitionKey(c),id);}
 return {postings,size:prepared.size,fraction:policy?.maxObjectDocumentFraction};
}
const keys=v=>unique([...v.thread.scopes.map(k=>'scope:'+k),...v.thread.transitions.map(c=>'state:'+transitionKey(c))]);
const rare=(k,index)=>index?.size>0&&Number.isFinite(index.fraction)&&(index.postings.get(k)?.size||0)/index.size<=index.fraction;
export function threadDependencies(value,index){return keys(value).sort().map(k=>[k,rare(k,index)]);}
export function threadCandidates(value,index){const result=new Set();for(const k of keys(value))if(rare(k,index))for(const id of index.postings.get(k)||[])result.add(id);return result;}
export function threadEvidence(left,right,index,interval,conflict){
 const a=left.thread,b=right.thread;if(!a||!b)return null;
 const age=Math.abs(left.row.publishedAt-right.row.publishedAt);
 // Explicit progression is a shared episode discriminator even when an
 // existing occurrence ID differs. Do not promote an unnumbered search.
 const common=a.scopes.filter(k=>b.scopes.includes(k)&&rare('scope:'+k,index));
 if(common.length===1&&a.origin!==null&&a.origin===b.origin)
  return {basis:'shared source scope and explicit progression clock',evidence:[{scope:common[0],leftDay:a.day,rightDay:b.day,derivedOrigin:a.origin}]};
 if(conflict||age>interval)return null;
 // Known typed prospective/completed transitions need the exact named
 // subject and object, chronological publication and compatible states.
 for(const x of a.transitions)for(const y of b.transitions){
  if(transitionKey(x)!==transitionKey(y)||!rare('state:'+transitionKey(x),index))continue;
  const [before,after]=left.row.publishedAt<right.row.publishedAt?[x,y]:[y,x];
  if(left.row.publishedAt===right.row.publishedAt)continue;
  const changed=before.state==='awaited'&&after.state==='filed'||['unannounced','planned'].includes(before.state)&&after.state.startsWith('declared-');
  if(changed)return {basis:'source-attributed chronological state transition',evidence:[{before,after,subject:before.subject,object:before.object,limitation:'Reported state change; independent confirmation not established.'}]};
 }
 return null;
}
