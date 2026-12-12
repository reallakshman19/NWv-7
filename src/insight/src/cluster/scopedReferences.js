import {readDocumentOrderScope} from './documentOrderScope.js';
import {readOngoingEpisodeScope} from './ongoingEpisodeScope.js';
import policy from '../../../../config/insight_scoped_reference_policy.json';
import {extractLocalEntities} from '../../../adapters/nlpAdapter.js';
// Scoped, attributable reference keys. A named object is not a factual claim.
// Thread-only keys never merge occurrences or promote source evidence.
const normalize=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[’']s\b/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const wire=new RegExp(policy.wireSuffix,'i'),excluded=new RegExp(policy.exactHeadlineExclude,'i');
const relaySection=new RegExp(policy.relaySectionSuffix,'i');
const reportedRelayAttribution=new RegExp(policy.reportedRelayAttributionSuffix,'iu');
const ignored=new Set(policy.excludedScopeWords);
const rules=policy.scopeRules.map(rule=>({...rule,compiled:new RegExp(rule.pattern,'giu'),required:rule.required?new RegExp(rule.required,'iu'):null}));
// The same recognized publisher navigation normalization is used by the
// association and hard-dedup paths. Substantive suffixes remain untouched.
export function sourceHeadlineText(value){
 const raw=String(value||'').trim();
 const stripped=raw.replace(wire,'').trim();
 return (stripped!==raw?stripped.replace(relaySection,'').trim():stripped).replace(/^EXCLUSIVE:\s*/i,'').trim();
}
export function readScopedReferences(story){
 const raw=String(story?.title||'');
 const original=raw.replace(wire,'').replace(/^EXCLUSIVE:\s*/i,'').trim();
 const relayHeadline=sourceHeadlineText(raw);
 const title=normalize(relayHeadline),text=original+' '+String(story?.summary||'');
 const ongoing=readOngoingEpisodeScope(story);
 const direct=new Set(ongoing.direct),thread=new Set(ongoing.thread);
 const disclosure=readDocumentOrderScope(story);
 // A named beneficiary and disclosure action establish a continuing legal
 // subject, not the identity of a specific court order.
 if(disclosure)thread.add(disclosure);
 if(title.split(' ').length>=policy.minExactHeadlineTokens&&!excluded.test(title))direct.add('exact-headline:'+title);
 // Only an identified wire relay with a neutral trailing attribution may
 // match the same reported episode. Keep original text, attribution and
 // hard-dedup normalization untouched; this is an association key only.
 if(wire.test(raw)){
  const stripped=normalize(relayHeadline.replace(reportedRelayAttribution,''));
  if(stripped!==title&&stripped.split(' ').length>=policy.minExactHeadlineTokens&&!excluded.test(stripped))direct.add('exact-headline:'+stripped);
 }
 for(const rule of rules){
  const inputs=rule.scope==='headline'?[original]:rule.scope==='source-clause'?[original,...String(story?.summary||'').split(/(?:;|[.!?]\s+|<[^>]+>)/u)]:[text];
  for(const input of inputs){
   if(rule.required&&!rule.required.test(input))continue;
   for(const match of input.matchAll(rule.compiled)){
   const parts=rule.groups.map(index=>normalize(match[index])).map(value=>rule.aliases?.[value]||value);
   if(rule.namedPlaces){const places=new Set(extractLocalEntities(input).places.map(normalize));if(new Set(parts).size!==parts.length||!parts.every(part=>places.has(part)))continue;}
   if(rule.unorderedGroups)parts.sort();
   if(parts.some(value=>!value||ignored.has(value)))continue;
   // State and named identity are both part of direct identity. Thread keys
   // describe only a shared scoped subject/proceeding, not same occurrence.
   const key=rule.family+':'+parts.join('|');
   if(rule.mode==='direct')direct.add(key+':'+rule.state);
   else thread.add(key);
   }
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
