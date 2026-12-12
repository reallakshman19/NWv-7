// An explicitly reported sequence is a direct source reference, not
// transitive clustering. Reuse the shared editorial clause parser.
import {reportedSequence} from '../../src/services/insightStoryContext.js';
import {readEditorialEvidence,editorialClaimKey} from '../../src/insight/src/cluster/sourceAssertion.js';
const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[’']s\b/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const contains=(s,t)=>(' '+s+' ').includes(' '+t+' ');
const eligible=c=>c.basis!=='role-action'&&c.actor?.length&&c.object?.length&&c.modality==='publisher assertion'&&c.polarity==='affirmative';
const key=c=>{const v=JSON.parse(editorialClaimKey(c));v[2]=null;return JSON.stringify(v);};
export function prepareSourceSequences(row,editorial,historical,policy){
 if(!policy)return {prior:[],asserted:[]};
 const names=[...new Set(historical.names||[])];
 const named=(scope,c)=>names.filter(n=>contains(norm(scope),n)&&n.split(' ').every(t=>c.actor.includes(t)||c.object.includes(t)));
 const typed=(claims,scope)=>claims.filter(eligible).flatMap(c=>{
  const subjects=named(scope,c);
  return subjects.length&&c.object.length>=2?[{key:key(c),scope:c.scope,names:subjects,timeScope:c.timeScope||[]}]:[];
 });
 const asserted=typed(editorial.titleClaims,row.title);
 const prior=[];
 const clauses=[row.title,...String(row.summary||'').slice(0,policy.maxLeadCharacters).split(/(?<=[.!?;])\s+/u).slice(0,policy.maxLeadSentences)];
 for(const clause of clauses){
  const witness=reportedSequence(row,clause);
  if(!witness)continue;
  const data=readEditorialEvidence({title:witness.prior});
  for(const c of typed(data.titleClaims,witness.prior))prior.push({...c,sequence:witness.scope,marker:witness.marker});
 }
 return {prior,asserted};
}
export function buildSourceSequenceIndex(prepared,policy){
 const prior=new Map(),asserted=new Map();
 const add=(map,k,id)=>{if(!map.has(k))map.set(k,new Set());map.get(k).add(id);};
 for(const [id,v] of prepared){
  for(const c of v.sequence.prior)add(prior,c.key,id);
  for(const c of v.sequence.asserted)add(asserted,c.key,id);
 }
 return {prior,asserted,size:prepared.size,historyMs:policy.historyHours*3600000,fraction:policy.identity.maxObjectDocumentFraction};
}
const rare=(index,k)=>index.size>0&&index.asserted.has(k)&&index.asserted.get(k).size/index.size<=index.fraction;
export function sequenceDependencies(value,index){
 return [...new Set([...value.sequence.prior,...value.sequence.asserted].map(c=>c.key))].sort().map(k=>[k,rare(index,k)]);
}
export function sequenceCandidates(value,index){
 const ids=new Set();
 for(const c of value.sequence.prior)if(rare(index,c.key))for(const id of index.asserted.get(c.key)||[])ids.add(id);
 for(const c of value.sequence.asserted)if(rare(index,c.key))for(const id of index.prior.get(c.key)||[])ids.add(id);
 return ids;
}
export function compareSourceSequences(left,right,index,interval,conflict){
 if(!index||conflict)return null;
 const age=Math.abs(left.row.publishedAt-right.row.publishedAt);
 if(!Number.isFinite(age)||age===0||age>index.historyMs)return null;
 const [earlier,later]=left.row.publishedAt<right.row.publishedAt?[left,right]:[right,left];
 for(const a of earlier.sequence.asserted)for(const b of later.sequence.prior){
  if(a.key!==b.key||!rare(index,a.key))continue;
  const named=a.names.filter(n=>b.names.includes(n));if(!named.length)continue;
  // A repeated undated assertion cannot distinguish recurring episodes
  // across days. Require explicit shared absolute date beyond hot interval.
  if(age>interval&&!a.timeScope.some(t=>/\b20\d{2}\b/u.test(t)&&!/\b(?:today|yesterday|last|next|this)\b/iu.test(t)))continue;
  return {basis:'explicit source-reported sequence with matching earlier headline proposition',evidence:[{earlier:a.scope,later:b.sequence,prior:b.scope,named,marker:b.marker,limitation:'Publisher-reported progression, not independent confirmation or identical occurrence.'}]};
 }
 return null;
}
