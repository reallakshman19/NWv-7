import {extractLocalEntities} from '../adapters/nlpAdapter.js';
import {readEditorialEvidence,editorialClaimKey,supportsEditorialClaim} from '../insight/src/cluster/sourceAssertion.js';
import {sourceHeadlineText} from '../insight/src/cluster/scopedReferences.js';
import policy from '../../config/insight_history.json';
const normalize=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[’']s\b/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const stop=new Set(policy.retrievalStopWords);
const unique=values=>[...new Set(values.filter(Boolean))];
const meaningful=s=>normalize(s).split(' ').filter(t=>t.length>=policy.retrievalMinTokenLength&&!stop.has(t)&&!/^\d+$/.test(t));
export function historicalRetrievalFeatures(row,editorial){
 const title=sourceHeadlineText(row?.title||row?.headline||'');
 const excerpt=String(row?.excerpt??row?.summary??'').slice(0,policy.maxSourceExcerptChars);
 const entities=extractLocalEntities(title+' '+excerpt);
 // Names and title words are candidate retrieval, never occurrence identity.
 // Exclude bare geographical names from entity-only retrieval.
 const names=unique([...entities.people,...entities.orgs,...entities.products,...entities.symbols].map(normalize).filter(n=>meaningful(n).length));
 const words=unique(meaningful(title)).slice(0,policy.retrievalMaxTitleTokens);
 const data=editorial||readEditorialEvidence({title,excerpt});
 const claims=[...data.titleClaims,...data.excerptClaims].filter(c=>c.basis!=='role-action'&&c.actor?.length&&c.object?.length&&c.action&&c.modality==='publisher assertion'&&c.polarity==='affirmative');
 const keys=[...names.map(n=>'entity:'+n),...words.map(t=>'word:'+t),...claims.map(c=>'claim:'+editorialClaimKey(c))];
 return {keys:unique(keys),names,places:unique(entities.places.map(normalize)),words,claims};
}
// An exact source-local claim is not a generic theme. Require an explicit
// named subject in both original texts plus meaningful actor/object scope.
// Across the hot interval require actual absolute time qualification.
export function exactHistoricalClaim(left,right,ageMs){
 const shared=left.names.filter(n=>right.names.includes(n));
 if(!shared.length)return false;
 return left.claims.some(a=>right.claims.some(b=>{
  if(!supportsEditorialClaim(a,b)||a.action!==b.action||a.object.length<2)return false;
  if(!shared.some(n=>n.split(' ').every(t=>a.actor.includes(t))))return false;
  if(ageMs<=policy.intervalHours*3600000)return true;
  return a.timeScope.some(t=>/20\d{2}/.test(t)&&!/\b(?:today|yesterday|last|this|next)\b/.test(t));
 }));
}
export function retrievalStrength(a,b){
 const names=a.names.filter(n=>b.names.includes(n)).length;
 const words=a.words.filter(t=>b.words.includes(t)).length;
 const claims=a.keys.filter(k=>k.startsWith('claim:')&&b.keys.includes(k)).length;
 return {names,words,claims,eligible:Boolean(claims||names||words>=policy.retrievalMinSharedWords)};
}
