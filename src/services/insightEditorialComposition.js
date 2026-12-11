// Reuse the existing compositional clause parser. Editorial-only role
// bindings deliberately cannot create an assertion or occurrence identity.
import policy from '../../config/insight_editorial_composition.json';
import {readCompositionalClause} from '../insight/src/cluster/editorialClauseGrammar.js';
const compile=(x)=>new RegExp(x,'iu');
const constructions=(policy.constructions||[]).map(r=>({...r,pattern:compile(r.pattern),exclude:r.exclude?compile(r.exclude):null,prospective:r.prospective?compile(r.prospective):null,subjectExclude:r.subjectExclude?compile(r.subjectExclude):null}));
const rules=policy.roles.map(r=>({...r,action:compile(r.action),subject:compile(r.subject),object:compile(r.object)}));
const formats=policy.formatPatterns.map(r=>({...r,pattern:compile(r.pattern)}));
const modal=compile(policy.modalAction);
const quotePrefix=/^[“‘"'].*?[”’"']\s*:\s*/u;
const leadPrefix=/^(?:[^:;!?]{1,90}:\s+)(?=[\p{L}\p{N}])/u;
const split=/;\s+|,\s+(?=(?:[\p{Lu}][\p{L}.'’-]*\s+){1,5}[\p{L}])|\s+(?=—\s+)/u;
const assertionLike=/\b(?:according to|allegedly|reportedly|claims?|said|says)\b/iu;
const question=/\?/u;
const unsafeSubject=/\b(?:after|before|while|amid|because|following|according to|if|whether|when|where|which|who|whose|as|says|said|that|and|or|but)\b|[,;:!?]/iu;
const dangling=/\b(?:a|an|the|of|to|for|in|on|from|by|with|and|or|as|at)\s*$/iu;
const auxiliary=/\b(?:may|might|could|would|will|should|must|can|cannot|is|are|was|were|has|have|had|not|never|to)\s*$/iu;
const adverse=/\b(?:not|never|denies|denied|false|ruled out)\b/iu;
// Supplement the strict grammar only when a configured editorial action
// can bind both semantic arguments on the same clause. No arbitrary topic
// fallback and no interpretation of an unresolved name as an actor.
function boundedRole(text,rule){
 const m=rule.action.exec(text);
 if(!m||m.index===0)return null;
 let subject=text.slice(0,m.index).trim(),action=m[0],object=text.slice(m.index+m[0].length).trim();
 for(let match=auxiliary.exec(subject);match;match=auxiliary.exec(subject)){
  action=match[0].trim()+' '+action;subject=subject.slice(0,match.index).trim();
 }
 if(!subject||!object||unsafeSubject.test(subject)||dangling.test(subject)||/\b(?:under|over|during|after|before|amid)\s+(?:[\p{L}]+\s*)?$/iu.test(subject)||/^[,;:!?]/u.test(object))return null;
 if(!rule.subject.test(subject)||!rule.object.test(object))return null;
 return {subject,action,complement:object,subjectRole:'unresolved grammatical subject',prospective:modal.test(action),negative:adverse.test(action)};
}
export function compositionFrame(scope,format){
 // A question cannot become a completed action by dropping its introduction.
 if(question.test(scope))return null;
 const options=[scope,scope.replace(quotePrefix,''),scope.replace(leadPrefix,'')];
 for(const raw of new Set(options.flatMap(t=>[...t.split(split),t]))){
  const text=raw.trim();
  if(!text||question.test(text))continue;
  const strict=readCompositionalClause(text);
  const matches=rules.flatMap(rule=>{
   const parsed=strict&&!unsafeSubject.test(strict.subject)&&rule.action.test(strict.action)&&rule.subject.test(strict.subject)&&rule.object.test(strict.complement)?strict:boundedRole(text,rule);
   return parsed?[{rule,parsed}]:[];
  });
  if(matches.length!==1)continue; // don't choose an arbitrary domain on ambiguity
  const {rule,parsed}=matches[0],prospective=parsed.prospective||modal.test(parsed.action);
  return {label:rule.label,basis:'editorial-composition',scope:text.trim(),domain:rule.domain,stage:prospective?'prospective':rule.stage,format,modality:parsed.negative||adverse.test(parsed.action)?'negative or qualified':assertionLike.test(parsed.action)?'attributed or alleged':prospective?'prospective':'reported',polarity:parsed.negative||adverse.test(parsed.action)?'negative or qualified':'affirmative',scopeQualification:assertionLike.test(text)||adverse.test(text)?'source wording contains attributed or qualified material':null,frameId:rule.id,policyVersion:policy.version,roles:{subject:parsed.subject,action:parsed.action,object:parsed.complement,subjectRole:parsed.subjectRole}};
 }
 return null;
}
export function editorialFormat(scope){
 return formats.find(r=>r.pattern.test(scope))?.label||null;
}

/** Source-local omitted-copula, nominal and interrogative roles. */
export function constructionFrame(scope,format){
 const matches=[];
 for(const rule of constructions){
  if(rule.exclude?.test(scope))continue;
  const match=rule.pattern.exec(scope);
  if(!match?.groups)continue;
  const {subject,action,object}=match.groups;
  if(subject&&(rule.subjectExclude?.test(subject)||dangling.test(subject.trim())))continue;
  const asked=/\?/u.test(scope);
  if(asked&&!rule.format)continue;
  const actionScope=[action,object].filter(Boolean).join(' ');
  const future=rule.stage==='prospective'||Boolean(rule.prospective?.test(actionScope))||modal.test(action||'');
  const qualified=adverse.test(actionScope),attributed=assertionLike.test(scope);
  const stage=asked?'background':future?'prospective':rule.stage;
  const modality=asked?'question':qualified?'negative or qualified':attributed?'attributed or alleged':future?'prospective':'reported';
  matches.push({label:rule.label,basis:'editorial-construction',scope:match[0].trim(),domain:rule.domain,stage,format:rule.format||format,modality,polarity:asked?'unresolved':qualified?'negative or qualified':'affirmative',frameId:rule.id,policyVersion:policy.version,roles:{subject:subject||null,action:action||null,object:object||null,subjectRole:'editorial source wording'}});
 }
 return matches.length===1?matches[0]:null;
}
