import policy from '../../../../config/insight_scoped_reference_policy.json';
// Scoped, attributable reference keys. A named object is not a factual claim.
// Thread-only keys never merge occurrences or promote source evidence.
const normalize=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[’']s\b/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const wire=new RegExp(policy.wireSuffix,'i'),excluded=new RegExp(policy.exactHeadlineExclude,'i');
const ignored=new Set(policy.excludedScopeWords);
const rules=policy.scopeRules.map(rule=>({...rule,compiled:new RegExp(rule.pattern,'giu'),required:rule.required?new RegExp(rule.required,'iu'):null}));
export function readScopedReferences(story){
 const original=String(story?.title||'').replace(wire,'').replace(/^EXCLUSIVE:\s*/i,'').trim();
 const title=normalize(original),text=original+' '+String(story?.summary||'');
 const direct=new Set(),thread=new Set();
 if(title.split(' ').length>=policy.minExactHeadlineTokens&&!excluded.test(title))direct.add('exact-headline:'+title);
 for(const rule of rules){
  const input=rule.scope==='headline'?original:text;
  if(rule.required&&!rule.required.test(input))continue;
  for(const match of input.matchAll(rule.compiled)){
   const parts=rule.groups.map(index=>normalize(match[index]));
   if(parts.some(value=>!value||ignored.has(value)))continue;
   // State and named identity are both part of direct identity. Thread keys
   // describe only a shared scoped subject/proceeding, not same occurrence.
   const key=rule.family+':'+parts.join('|');
   if(rule.mode==='direct')direct.add(key+':'+rule.state);
   else thread.add(key);
  }
 }
 return {direct:[...direct],thread:[...thread]};
}
export function scopedReferenceKeys(reference){
 return [...reference.direct.map(key=>'scoped:direct:'+key),...reference.thread.map(key=>'scoped:thread:'+key)];
}
export function compareScopedReferences(a,b){
 const direct=a.direct.filter(key=>b.direct.includes(key));
 const thread=a.thread.filter(key=>b.thread.includes(key));
 return {direct,thread};
}
