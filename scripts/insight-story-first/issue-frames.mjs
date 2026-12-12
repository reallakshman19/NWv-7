// Source-local issue nucleus and action-role hints. A process label or
// shared name alone is never sufficient. These are report relationships,
// not parsed factual assertions, causal inferences or occurrence identity.
const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[’']s\b/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const tokens=s=>norm(s).split(' ').filter(Boolean);
const has=(s,t)=>(' '+s+' ').includes(' '+t+' ');
const uniq=values=>[...new Set(values)].sort();
const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('en',{granularity:'sentence'}):null;
const sentences=s=>segmenter?[...segmenter.segment(s)].map(x=>x.segment.trim()):s.split(/(?<=[.!?])\s+/u);
const key=(name,process,term)=>JSON.stringify([name,process,term]);
const policyCache=new WeakMap();
function compiled(policy){
 let v=policyCache.get(policy);if(v)return v;
 const q=policy.issueFrame,skip=new Set([...policy.stopWords,...policy.referenceIdentity.ignoredNames,...q.ignoredContext,...q.roles.flatMap(r=>r.terms)]);
 v={skip,processes:q.processes.map(p=>({...p,terms:new Set(p.terms)})),roles:q.roles.map(r=>({...r,terms:new Set(r.terms)}))};policyCache.set(policy,v);return v;
}
export function prepareIssueFrames(row,historical,policy){
 if(!policy?.issueFrame||!Number.isFinite(row.publishedAt))return [];
 const ref=policy.referenceIdentity,p=compiled(policy),title=String(row.title||''),lead=String(row.summary||row.excerpt||'').slice(0,ref.maxLeadCharacters);
 const clauses=[...title.split(/[|;](?!\d)/u).map(s=>s.trim()).filter(Boolean).map(clause=>({clause,field:'title'})),...sentences(lead).slice(0,ref.maxLeadSentences).map(clause=>({clause,field:'lead'}))];
 const titleText=norm(title),titleTokens=new Set(tokens(title));
 const valid=t=>t.length>=policy.minTokenLength&&!p.skip.has(t)&&/^\p{L}+$/u.test(t);
 const literal=[...title.matchAll(/[\p{Lu}][\p{L}\p{M}-]+/gu)].filter(m=>m.index>0||clauses.some(c=>c.field==='lead'&&c.clause.includes(m[0]))).map(m=>norm(m[0]));
 const names=uniq([...(historical.names||[]),...(historical.places||[]),...literal].filter(n=>has(titleText,n)&&tokens(n).some(valid)));
 const frames=[];
 for(const {clause,field} of clauses){
  if(!clause||/\?/u.test(clause))continue;
  const text=norm(clause),terms=new Set(tokens(clause));
  const process=p.processes.filter(r=>[...r.terms].some(t=>terms.has(t)));
  const roles=p.roles.filter(r=>[...r.terms].some(t=>terms.has(t)));
  if(!process.length||!roles.length)continue;
  for(const name of names){
   if(!has(text,name))continue;
   const nameTerms=new Set(tokens(name));
   const context=[...terms].filter(t=>valid(t)&&!nameTerms.has(t)).sort();
   const titleContext=context.filter(t=>titleTokens.has(t));
   if(!titleContext.length||context.length<policy.issueFrame.minSharedTerms)continue;
   for(const family of process)frames.push({name,process:family.id,context,titleContext,roles:roles.map(r=>r.id),actions:[...terms].filter(t=>roles.some(r=>r.terms.has(t))).sort(),clause,field});
  }
 }
 return frames;
}
export function buildIssueFrameIndex(prepared,policy){
 const postings=new Map(),frequency=new Map();
 const add=(map,k,id)=>{if(!map.has(k))map.set(k,new Set());map.get(k).add(id);};
 for(const [id,value] of prepared){
  for(const t of new Set((value.issueFrames||[]).flatMap(f=>f.context)))add(frequency,t,id);
  for(const f of value.issueFrames||[])for(const term of f.context)add(postings,key(f.name,f.process,term),id);
 }
 return {postings,frequency,size:prepared.size,policy,eligibleCache:new WeakMap()};
}
const rare=(map,k,index)=>index.size>0&&map.has(k)&&map.get(k).size/index.size<=index.policy.identity.maxObjectDocumentFraction;
function eligible(f,index){if(!index.eligibleCache.has(f))index.eligibleCache.set(f,f.context.filter(t=>rare(index.frequency,t,index)&&rare(index.postings,key(f.name,f.process,t),index)));return index.eligibleCache.get(f);}
export function issueFrameDependencies(value,index){return (value.issueFrames||[]).map(f=>[f.name,f.process,eligible(f,index)]);}
export function issueFrameCandidates(value,index){
 const result=new Set();if(!index.policy?.issueFrame)return result;
 for(const f of value.issueFrames||[]){
  const counts=new Map();
  for(const t of eligible(f,index))for(const id of index.postings.get(key(f.name,f.process,t))||[])counts.set(id,(counts.get(id)||0)+1);
  for(const [id,n] of counts)if(n>=index.policy.issueFrame.minSharedTerms)result.add(id);
 }
 return result;
}
export function compareIssueFrames(left,right,index,interval,conflict){
 if(!index?.size||!index.policy?.issueFrame||conflict)return null;
 const age=Math.abs(left.row.publishedAt-right.row.publishedAt),q=index.policy.issueFrame;
 if(!Number.isFinite(age)||age>index.policy.historyHours*3600000)return null;
 const matches=[];
 for(const a of left.issueFrames||[])for(const b of right.issueFrames||[]){
  if(a.name!==b.name||a.process!==b.process||a.field!=='title'&&b.field!=='title')continue;
  const terms=eligible(a,index).filter(t=>b.context.includes(t));
  const titleTerms=terms.filter(t=>a.titleContext.includes(t)&&b.titleContext.includes(t));
  if(!titleTerms.length||terms.length<(age>interval?q.crossDayMinSharedTerms:q.minSharedTerms))continue;
  if(a.actions.every(t=>b.actions.includes(t))&&b.actions.every(t=>a.actions.includes(t)))continue;
  matches.push({name:a.name,process:a.process,terms,titleTerms,left:a,right:b});
 }
 const maximal=matches.filter(a=>!matches.some(b=>a!==b&&a.process===b.process&&(has(a.name,b.name)||has(b.name,a.name))&&a.terms.every(t=>b.terms.includes(t))&&(b.terms.length>a.terms.length||b.terms.length===a.terms.length&&b.name.length>a.name.length)));
 const unique=new Map(maximal.map(m=>[JSON.stringify([m.name,m.process,m.terms]),m]));
 if(unique.size!==1)return null;
 const m=[...unique.values()][0];
 return {basis:'named issue nucleus with source-local process and distinct reported action',evidence:[{...m,limitation:'Source-reported continuing issue, not identical occurrence or independent confirmation.'}]};
}
