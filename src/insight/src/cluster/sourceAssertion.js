import policy from '../../../../config/insight_assertion_policy.json';
import {publisherHeadlineBody} from './publisherHeadline.js';
import {readCompositionalClause,isEmbeddedNameAction} from './editorialClauseGrammar.js';
import {extractLocalEntities} from '../../../adapters/nlpAdapter.js';
// Headline-local evidence, never a generated fact. No source-specific names.
const decisionStageRules=policy.actions.filter(rule=>rule.id==='legal-decision').map(rule=>({state:rule.state,pattern:new RegExp(rule.pattern,'iu'),object:new RegExp(rule.objectPattern,'iu')}));
/** A legal-stage veto protects distinct wording from vector-only suppression.
 * It is not an event identity assertion; compare actions in their own clauses. */
export function reportedLegalDecisionStages(story){
 const title=String(story?.title||'').normalize('NFKC');
 const authority=/\b(?:court|tribunal|judge|judicial bench|bench)\b/i;
 const stages=new Set();
 let inherited=false;
 for(const part of title.split(/;|\s*,?\s+but\s+/iu)){
  const match=authority.exec(part)||/\bSC\b/.exec(part);
  let scope=match?part.slice(match.index+match[0].length).trim():part.trim();
  if(!match&&!inherited)continue;
  scope=scope.replace(/^(?:has|have|had)\s+/iu,'');
  let found=false;
  for(const rule of decisionStageRules){
   const action=rule.pattern.exec(scope);
   if(action?.index!==0)continue;
   found=true;
   if(rule.object.test(scope.slice(action[0].length)))stages.add(rule.state);
  }
  inherited=found;
 }
 return [...stages].sort();
}
export function hasDistinctDecisionStage(a,b){
 const x=reportedLegalDecisionStages(a),y=reportedLegalDecisionStages(b);
 return x.length>0&&y.length>0&&(x.length!==y.length||x.some(state=>!y.includes(state)));
}
const compiledAliasSets=new WeakMap();
function applyAliases(s,aliases){
 let compiled=compiledAliasSets.get(aliases);
 if(!compiled){compiled=Object.entries(aliases).map(([from,to])=>[new RegExp("\\b"+from+"\\b","gu"),to]);compiledAliasSets.set(aliases,compiled);}
 for(const [pattern,to] of compiled)s=s.replace(pattern,to);
 return s;
}
const compiledAssertionRules=policy.actions.map(rule=>({...rule,compiledPattern:new RegExp(rule.pattern,"u"),compiledObject:rule.objectPattern?new RegExp(rule.objectPattern,"u"):null}));
const noObjectAliases={};
// A geographic possessive can qualify a named actor, not replace it. Never
// collapse different institutions or infer a single-surname identity.
function geographicActorAlias(title,actor,p){
 const prefix=/^([\p{L}\p{N}. -]+?)[’']s\s+/u.exec(title)?.[1];
 if(!prefix)return {};
 const canon=value=>applyAliases(String(value).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim(),p.aliases);
 const qualifier=canon(prefix);
 if(!extractLocalEntities(prefix).places.some(place=>canon(place)===qualifier))return {};
 const tokens=qualifier.split(/\s+/).filter(x=>x.length>1&&!p.ignoreActor.includes(x));
 if(!tokens.length||actor.length-tokens.length<2||!tokens.every((token,index)=>actor[index]===token))return {};
 return {actorCore:actor.slice(tokens.length),actorQualifier:qualifier};
}
function readAssertion(story,p){const original=String(story?.title||"");const title=clauseScope(original.replace(/^EXCLUSIVE:\s*/i,"").replace(/^[“‘"\u0027].*?[”’"\u0027]\s*:\s*/u,"").replace(/\s[-–—]\s(?:Reuters|Associated Press|AP News|AFP|PTI|ANI)$/i,""));const normalized=applyAliases(title.normalize("NFKC").toLowerCase().replace(/[’']s\b/g,"").replace(/[^\p{L}\p{N}]+/gu," ").trim(),p.aliases);if(/\b(?:may|might|could|likely|expected to|forecast|rumour|rumor|denies that|not confirmed)\b/.test(normalized))return null;for(const rule of compiledAssertionRules){const match=rule.compiledPattern.exec(normalized);if(!match||match.index===0)continue;const actorText=normalized.slice(0,match.index).trim();if(/\b(?:not|never|if|whether|after|before)\b/.test(actorText))continue;if(rule.id==='attendance-decision'&&/\b(?:grants?|granted|seeks?|sought|moves?|moved|requests?|requested|allows?|allowed|permits?|permitted|orders?|ordered|urges?|urged|asks?|asked)\b/.test(actorText))continue;if(rule.id==='formal-decision'&&(/\b(?:asks?|asked|urges?|urged|demands?|demanded|seeks?|sought|wants?|wanted|hopes?|hoped|plans?|planned|says?|said|claims?|claimed|request|appeal)\b/.test(actorText)||/\b(?:to|was|were|is|are|be|been)\s*$/.test(actorText)))continue;const after=normalized.slice(match.index+match[0].length).trim();if(rule.id==='formal-decision'&&/^(?:block|blocks)$/.test(match[0])&&/^(?:roads?|streets?|highways?|traffic|entrances?|gates?|paths?)\b/.test(after))continue;if(rule.id!=='attendance-decision'&&/\b(?:will|would|should|can|cannot|plans?|intends?|aims?)\s*$/.test(actorText))continue;const date=after.match(/\b(?:on|dated)\s+((?:\d{4} \d{1,2} \d{1,2})|(?:(?:january|february|march|april|may|june|july|august|september|october|november|december) \d{1,2}(?: \d{4})?))/)?.[1]||"";const objectText=applyAliases(after.split(/\b(?:amid|despite|after|ahead of|as|while|on(?=\s+(?:\d|january|february|march|april|may|june|july|august|september|october|november|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b)|because|meet him|meet her|meet them)\b/u)[0].trim(),p.objectAliases[rule.id]||noObjectAliases);if(rule.compiledObject&&!rule.compiledObject.test(objectText))continue;const actor=[...new Set(actorText.split(/\s+/).filter(x=>x.length>1&&!p.ignoreActor.includes(x)))];const object=[...new Set(objectText.split(/\s+/).filter(x=>x.length>1&&!p.ignoreObject.includes(x)&&!/^\d+$/.test(x)))];if(actor.length&&object.length>=p.minObjectTokens)return {action:rule.id,state:rule.state,actor,object,date,source:original,...geographicActorAlias(original,actor,p)};}return null;}
// Edition-local abbreviation evidence: no global surname alias. A qualified
// full actor, exact event object and unambiguous surname are all necessary.
export function createAssertionActorIndex(assertions){
 const names=new Map();
 for(const a of assertions){
  if(a?.action!=='attendance-decision')continue;
  const core=a.actorCore||a.actor;
  if(core.length<2)continue;
  const surname=core.at(-1),key=core.join(' ');
  if(!names.has(surname))names.set(surname,new Map());
  const group=names.get(surname),prior=group.get(key)||new Set();
  if(a.actorQualifier)prior.add(a.actorQualifier);
  group.set(key,prior);
 }
 return names;
}
function resolveAttendanceActor(a,index){
 const core=a.actorCore||a.actor;
 if(a.action!=='attendance-decision'||core.length!==1||!index)return core;
 const group=index.get(core[0]);
 if(group?.size!==1)return core;
 const [name,qualifiers]=group.entries().next().value;
 return qualifiers.size===1?name.split(' '):core;
}
function compareAssertions(a,b,p,index){
 if(!a||!b||a.action!==b.action)return {relation:"unknown",evidence:[]};
 if(a.actorQualifier&&b.actorQualifier&&a.actorQualifier!==b.actorQualifier)return {relation:"unknown",evidence:[]};
 const left=resolveAttendanceActor(a,index),right=resolveAttendanceActor(b,index);
 const actor=left.filter(x=>right.includes(x)),object=a.object.filter(x=>b.object.includes(x));
 if(!actor.length||actor.length!==Math.min(left.length,right.length)||object.length<p.minObjectTokens||object.length!==Math.min(a.object.length,b.object.length))return {relation:"unknown",evidence:[]};
 const evidence=[...actor,a.action,...object];
 const exact=actor.length===left.length&&actor.length===right.length&&object.length===a.object.length&&object.length===b.object.length;
 // An abbreviated actor or missing object qualifier is a retrieval/reference
 // signal, not proof of the same occurrence.
 if(!exact)return {relation:"related",evidence};
 return {relation:a.state!==b.state||(a.date&&b.date&&a.date!==b.date)?"thread":"same",evidence};
}
function assertionKeys(a){return a?[...a.actor.map(x=>"assert:"+a.action+":actor:"+x),...a.object.map(x=>"assert:"+a.action+":object:"+x)]:[];}
export const readSourceAssertion=story=>readAssertion(story,policy);
export const compareAssertionEvidence=(a,b,index)=>compareAssertions(a,b,policy,index);
export {assertionKeys};


// Editorial evidence uses the existing source-assertion policy. These are
// publisher-local statements, not additional occurrence-admission rules.
export const EDITORIAL_ASSERTION_VERSION=policy.editorialVersion;
const editorialRules=policy.editorialActions.map(rule=>({...rule,re:new RegExp(rule.pattern,'iu')}));
const normalized=value=>applyAliases(String(value||'').normalize('NFKC').toLowerCase().replace(/[’']s\b/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim(),policy.aliases);
const words=value=>[...new Set(normalized(value).split(/\s+/).filter(word=>word.length>1&&!policy.ignoreObject.includes(word)&&!policy.ignoreActor.includes(word)&&!/^\d+$/.test(word)))].sort();
export function cleanAssertionText(value){
 return String(value||'').replace(/<[^>]*>/g,' ').replace(/&(?:nbsp|#160);/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/\s+/g,' ').trim();
}
const editorialSegmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'sentence'}):null;
export function assertionSentences(value){
 const source=cleanAssertionText(value);
 if(!source)return [];
 return editorialSegmenter?Array.from(editorialSegmenter.segment(source),part=>part.segment.trim()).filter(Boolean):[source];
}
function quantityKeys(text){
 return [...new Set([...text.matchAll(/(?:[$₹€£]\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:million|billion|crore|lakh|thousand))?|\b\d[\d,]*(?:\.\d+)?\s*(?:per\s+cent|percent|basis points|million|billion|crore|lakh|thousand)\b|\b\d[\d,]*(?:\.\d+)?%|\b\d[\d,]*(?:\.\d+)?\b)/giu)].map(m=>m[0].toLowerCase().replace(/,/g,'').replace(/per\s+cent|percent/g,'%').replace(/\s+/g,'')))].sort();
}
function modality(text){
 if(/\b(?:alleged|alleges?|allegedly|unconfirmed|rumou?r)\b/i.test(text))return 'allegation';
 if(/\b(?:may|might|could|likely|forecast|predict(?:s|ed)?|expects?|expected|will|plans? to|proposed|potential|anticipated|scheduled|intends? to|aims? to|set (?:to|for)|due to (?:meet|visit|attend)|to (?:skip|attend|visit|meet|launch|open|announce))\b/i.test(text))return 'prospective';
 return 'publisher assertion';
}
const polarity=text=>/\b(?:denies|denied|not|never|no longer|without)\b/i.test(text)?'negative or qualified':'affirmative';
const dateScope=text=>[...new Set([...text.matchAll(/\b(?:\d{4}-\d{2}-\d{2}|(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2}(?:,?\s+\d{4})?|\b(?:fiscal|FY)\s*\d{2,4}\b|\b(?:intraday|today|yesterday|this week|last week|this month|last month|in\s+\d+\s+(?:days?|weeks?|months?|years?)))\b/giu)].map(m=>normalized(m[0])))].sort();
const same=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
// Compare the actual assertion scope, not the amounts and modality of a
// subsequent cause, reaction, or second clause.
const clauseScope=text=>text.split(/(?:,(?!\d)|[;|!?]|\s+\b(?:after|amid|because|following|despite|whereas|while|coinciding with|and warns?|and says?)\b)/iu)[0].trim();
function claim(span,scope,field,rule,actor,object){
 return {predicate:rule.predicate,state:rule.state,label:rule.label,actor,object,basis:rule.basis||'typed',role:rule.role||'unspecified',action:rule.action||rule.state,
   modality:rule.state==='proposed'||rule.predicate==='attendance-decision'?'prospective':modality(scope),polarity:polarity(scope),
   quantities:quantityKeys(scope),timeScope:dateScope(scope),span,scope,field};
}
function readEditorialSpan(span,field){
 const out=[];
 // A quoted introduction followed by a colon is not the grammatical actor.
 // Keep the full span, compare only the source's own post-quote statement.
 const quotedPrefix=/^[“‘"'].*?[”’"']\s*:\s*/u.exec(span);
 const scope=clauseScope(quotedPrefix?span.slice(quotedPrefix[0].length):span);
 for(const rule of editorialRules){
   // Only explicitly configured source-local role-action rules may inspect
   // a coordinated subject across commas. Ordinary typed claims still use
   // the original conservative clause boundary.
   const coordinated=rule.coordinatedSubject===true&&rule.basis==='role-action';
   const m=rule.re.exec(coordinated?span:scope);
   if(!m?.groups||isEmbeddedNameAction(m.groups.actor,m.groups.action,m.groups.object))continue;
   const actor=words(m.groups.actor),object=rule.objectKey?[rule.objectKey]:words(m.groups.object);
   if(!actor.length||!object.length||/\b(?:after|before|while|amid|because|following|said|says|according to|not|never|may|might|could|will|if|whether)\b/i.test(m.groups.actor))continue;
   if((rule.predicate==='public-event'||rule.predicate==='attributed-position')&&out.length)continue;
   if(rule.predicate==='attributed-position'&&/\b(?:as|when|which|who|whose|that|but|and|or|to|for|with|from)\b/iu.test(m.groups.actor))continue;
   if(rule.basis==='role-action'&&/\b(?:a|an|the|of|to|for|in|on|from|by|unusually|very|particularly)\s*$/iu.test(m.groups.actor))continue;
   out.push(claim(span,coordinated?m[0]:scope,field,{...rule,action:normalized(m.groups.action)},actor,object));
 }
 const old=readSourceAssertion({title:scope});
 if(old&&policy.editorialAssertionLabels[old.action]&&!/\b(?:decision to|urging|urge[sd]?|called for|appeal .* to|request .* to)\b/i.test(scope))
   out.push(claim(span,scope,field,{predicate:old.action,state:old.state,label:policy.editorialAssertionLabels[old.action]},[...old.actor].sort(),[...old.object].sort()));
 if(!out.length){
   const parsed=readCompositionalClause(scope);
   if(parsed){
     const actor=words(parsed.subject),object=words(parsed.complement);
     if(actor.length&&object.length){
       const item=claim(span,scope,field,{predicate:'compositional-action',state:'reported',label:parsed.label,basis:'role-action',role:parsed.subjectRole,action:normalized(parsed.action)},actor,object);
       if(parsed.prospective&&item.modality!=='allegation')item.modality='prospective';
       if(parsed.negative)item.polarity='negative or qualified';
       out.push(item);
     }
   }
 }
 // Coordinated speech with an omitted subject retains the complete source
 // wording. This is a candidate attributed statement, not a new fact.
 if(out.length&&span.startsWith(scope)){
   const continuation=/^,\s*(?<action>says|said|adds|added)\s+(?<object>.+)$/iu.exec(span.slice(scope.length));
   if(continuation?.groups&&words(continuation.groups.object).length){
     const item=claim(span,span,field,{predicate:'attributed-position',state:'reported',label:'Attributed statement',basis:'role-action',role:'coordinated source statement',action:normalized(continuation.groups.action)},out[0].actor,words(continuation.groups.object));
     item.modality=modality(continuation.groups.object);item.polarity=polarity(continuation.groups.object);out.push(item);
   }
 }
 return out;
}
// A headline can join two whole statements with a comma: "Man discovers judgment
// after moving, appeals court overturns ruling". Each has its own actor. Only a
// first statement that is complete by itself opens the next one, so the commas
// of a list, an aside or a leading "After protests," do not.
function commaClauses(part){
 const [first,...rest]=part.split(/,(?!\d)\s*/u);
 return rest.length&&readCompositionalClause(clauseScope(first))?[part,...rest]:[part];
}
export function readExplicitChangeContributions(report){
 const headline=cleanAssertionText(report?.title).replace(/\s[-–—]\s(?:Reuters|Associated Press|AP News|AFP|PTI|ANI)$/i,'');
 return assertionSentences(headline).flatMap(span=>span.split(/;\s*/u).flatMap(part=>{
  // A condition, denial or forecast anywhere in the part still holds back all of it.
  if(modality(part)!=='publisher assertion'||polarity(part)!=='affirmative'||/\b(?:if|unless|whether|allegedly|unconfirmed)\b/i.test(part))return [];
  return commaClauses(part.trim()).flatMap(clause=>{
   const scope=clauseScope(clause),parsed=readCompositionalClause(scope);
   if(!parsed?.transition||parsed.prospective||parsed.negative||parsed.subjectRole!=='grammatical subject'||/\bto\b/i.test(parsed.subject))return [];
   const actor=words(parsed.subject),object=words(parsed.complement);
   if(!actor.length||!object.length)return [];
   return [{kind:parsed.transition,actor,object,action:normalized(parsed.action),scope,span:part.trim()}];
  });
 }));
}
export function readEditorialEvidence(report){
 const sourceTitle=String(report?.title||''),sourceExcerpt=String(report?.excerpt??report?.summary??'');
 const title=cleanAssertionText(publisherHeadlineBody(report)),excerpt=cleanAssertionText(sourceExcerpt);
 // Independent semicolon clauses; never invent the missing subject.
 const read=(source,field)=>(field==='title'?(source?[source]:[]):assertionSentences(source)).flatMap(span=>span.split(/;\s*/u).flatMap(part=>readEditorialSpan(part.trim(),field).map(item=>({...item,span}))));
 return {version:EDITORIAL_ASSERTION_VERSION,sourceTitle,sourceExcerpt,titleClaims:read(title,'title'),excerptClaims:read(excerpt,'excerpt')};
}
// Coarse typed families must distinguish the action, not merely their label.
// Canonical forms are explicit in the existing assertion policy.
function actionDiscriminator(c){
 const forms=policy.editorialActionDiscriminators[c.predicate];
 return forms?(forms[c.action]||c.action):null;
}
export function supportsEditorialClaim(a,b){
 return Boolean(a&&b&&a.basis!=='role-action'&&b.basis!=='role-action'&&a.predicate===b.predicate&&a.state===b.state&&a.modality===b.modality&&a.polarity===b.polarity&&
   a.actor.length&&a.object.length&&same(a.actor,b.actor)&&same(a.object,b.object)&&actionDiscriminator(a)===actionDiscriminator(b)&&
   same(a.quantities,b.quantities)&&same(a.timeScope,b.timeScope));
}
export function editorialClaimKey(c){
 return JSON.stringify([c.predicate,c.state,c.basis,c.basis==='role-action'?c.action:actionDiscriminator(c),c.modality,c.polarity,c.actor,c.object,c.quantities,c.timeScope]);
}

// Shared proposition scope, not equality of state, polarity, amount or time.
export function editorialScopeKey(c){
 return c&&c.basis!=='role-action'&&c.actor?.length&&c.object?.length?JSON.stringify([c.predicate,actionDiscriminator(c),c.actor,c.object]):null;
}
