// Reuse the existing compositional clause parser. Editorial-only role
// bindings deliberately cannot create an assertion or occurrence identity.
import policy from '../../config/insight_editorial_composition.json';
import {readCompositionalClause} from '../insight/src/cluster/editorialClauseGrammar.js';
const compile=(x)=>new RegExp(x,'iu');
const rules=policy.roles.map(r=>({...r,action:compile(r.action),subject:compile(r.subject),object:compile(r.object)}));
const formats=policy.formatPatterns.map(r=>({...r,pattern:compile(r.pattern)}));
const modal=compile(policy.modalAction);
const quotePrefix=/^[“‘"'].*?[”’"']\s*:\s*/u;
const leadPrefix=/^(?:[^:;!?]{1,90}:\s+)(?=[\p{L}\p{N}])/u;
const split=/;\s+|\s+(?=—\s+)/u;
const assertionLike=/\b(?:according to|allegedly|reportedly|claims?|said|says)\b/iu;
const question=/\?\s*$/u;
const adverse=/\b(?:not|never|denies|denied|false|ruled out)\b/iu;
export function compositionFrame(scope,format){
 const options=[scope,scope.replace(quotePrefix,''),scope.replace(leadPrefix,'')];
 for(const text of new Set(options.flatMap(t=>t.split(split)))){
  const parsed=readCompositionalClause(text.trim());
  if(!parsed)continue;
  const matches=rules.filter(r=>r.action.test(parsed.action)&&r.subject.test(parsed.subject)&&r.object.test(parsed.complement));
  if(matches.length!==1)continue; // don't choose an arbitrary domain on ambiguity
  const rule=matches[0],prospective=parsed.prospective||modal.test(parsed.action)||format==='Outlook'||question.test(text);
  return {label:rule.label,basis:'editorial-composition',scope:text.trim(),domain:rule.domain,stage:prospective?'prospective':rule.stage,format,modality:parsed.negative||adverse.test(text)?'negative or qualified':assertionLike.test(text)?'attributed or alleged':prospective?'prospective':'reported',polarity:parsed.negative||adverse.test(text)?'negative or qualified':'affirmative',frameId:rule.id,policyVersion:policy.version,roles:{subject:parsed.subject,action:parsed.action,object:parsed.complement,subjectRole:parsed.subjectRole}};
 }
 return null;
}
export function editorialFormat(scope){
 return formats.find(r=>r.pattern.test(scope))?.label||null;
}
