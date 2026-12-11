import policy from '../../config/insight_story_context.json';
import {incompleteReaderPassage} from './insightReaderPassages.js';
import {cleanSourceText} from './insightEditorialBrief.js';
import {readCompositionalClause} from '../insight/src/cluster/editorialClauseGrammar.js';
const compile=value=>new RegExp(value,'iu');
const roles=policy.roles.map(rule=>({...rule,pattern:compile(rule.pattern)}));
const connectors=compile(policy.progression.connectors),material=compile(policy.progression.materialAction),earlier=compile(policy.progression.earlierAction),negative=compile(policy.negative),future=compile(policy.prospective),memoir=compile(policy.retrospective);
const tokens=text=>String(text||'').match(/[\p{L}\p{N}]+/gu)||[];
const sufficientlyComplete=text=>tokens(text).length>=6&&!/^[\s,;:!?]*$/.test(text);
const normalize=text=>cleanSourceText(text).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function ownSourceText(row,text){
 const scope=normalize(text);
 return Boolean(scope&&[row?.title,row?.excerpt??row?.summary].some(value=>(' '+normalize(value)+' ').includes(' '+scope+' ')));
}
// This is editorial context attribution, not independently established
// causality. Retain the complete source wording including attribution.
export function reportedContextRole(row,text){
 if(!ownSourceText(row,text))return null;
 const scope=cleanSourceText(text);
 if(!sufficientlyComplete(scope)||memoir.test(scope)||/\?/u.test(scope)||incompleteReaderPassage(scope))return null;
 // Publisher boilerplate, definitions and a topic-only 'impact' headline are
 // not evidence of significance. Quoted interrogatives retain their format.
 if(/\bthe post\b.{0,250}\bappeared first on\b/iu.test(scope)||/^\s*[“‘"']?\s*(?:is it|was it|why is|how can|what is)\b/iu.test(scope)||/\b(?:means that|refers to)\b/iu.test(scope)&&/^[“‘"']/u.test(scope))return null;
 if(/\bimpact on\b/iu.test(scope)&&/(?:check latest|check live|what to know|what it means)\b/iu.test(scope))return null;
 if(/^[^:]{1,100}\bimpact on\b[^:]*:\s*/iu.test(scope)&&!/(?:resulting in|led to|due to|because|demand|affect|fell|rose|declined|increased|decreased)/iu.test(scope.split(':').slice(1).join(':')))return null;
 for(const role of roles){
  const match=role.pattern.exec(scope);
  if(!match)continue;
  const left=scope.slice(0,match.index),right=scope.slice(match.index+match[0].length);
  // Both sides must carry a substantive source phrase. A headline label or
  // trailing causal marker alone is insufficient.
  if(tokens(left).length<2||tokens(right).length<(role.id==='milestone'?1:2))continue;
  const clause=readCompositionalClause(scope);
  return {id:role.id,label:role.label,scope,qualified:negative.test(scope)||future.test(scope)||/\b(?:said|says|tells?|according to|alleges?|alleged|claims?)\b/iu.test(scope),roles:clause?{subject:clause.subject,action:clause.action,object:clause.complement}:null,policyVersion:policy.version};
 }
 return null;
}
// A source may explicitly report a sequence of consequential actions without
// supplying a comparable state transition. Keep this a distinct evidence
// role; never construct a pair by sorting unrelated publisher timestamps.
export function reportedSequence(row,text){
 if(!ownSourceText(row,text))return null;
 const scope=cleanSourceText(text);
 if(!sufficientlyComplete(scope)||memoir.test(scope)||incompleteReaderPassage(scope)||/\?/u.test(scope)||/^[“‘"']/u.test(scope))return null;
 const marker=connectors.exec(scope);
 if(!marker)return null;
 const current=scope.slice(0,marker.index).trim(),prior=scope.slice(marker.index+marker[0].length).trim();
 const earlierClause=prior.split(/[;|]/u)[0].trim();
 if(tokens(current).length<3||tokens(earlierClause).length<2||!material.test(current)||!earlier.test(earlierClause)||/[:;|]/u.test(current))return null;
 const clause=readCompositionalClause(current);
 const match=material.exec(current);
 const subject=match?current.slice(0,match.index).trim():'';
 const object=match?current.slice(match.index+match[0].length).trim():'';
 const finite=Boolean(match&&/(?:s|ed|en)$|^(?:took oath|won|cut)$/iu.test(match[0])&&tokens(subject).length&&tokens(object).length&&!/\b(?:after|before|while|amid|because|according to|if|whether|when|where|which|who|as|said|says)\b/iu.test(subject)&&!/\b(?:a|an|the|of|to|for|in|on|from|by|with|and|or|as|at)\s*$/iu.test(subject));
 // A topic noun such as 'rate hike impact' is not a material predicate.
 // Nominal case-registration headlines are a bounded editorial construction.
 const nominalCase=/^FIR\s+against\s+\S+/iu.test(current);
 if(!nominalCase&&!finite&&(!clause||!material.test(clause.action)))return null;
 if(negative.test(current)||future.test(current)||clause?.negative||clause?.prospective)return null;
 // Preserve full source sentence, not synthetic before/after assertions.
 return {scope,current,prior,marker:marker[0],role:'reported-sequence',policyVersion:policy.version};
}
