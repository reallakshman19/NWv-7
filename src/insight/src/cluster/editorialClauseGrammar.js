// Candidate extraction is compositional: a reporting clause has a subject,
// action and complement. This is not proof of event identity or factual support.
import {isLocalNewsVerb} from '../../../adapters/nlpAdapter.js';
import policy from '../../../../config/insight_assertion_policy.json';
const norm=value=>String(value||'').normalize('NFKC').toLowerCase();
const families=policy.clauseGrammarFamilies;
const actionLabels=new Map(families.flatMap(f=>f.forms.map(form=>[form,f.label])));
const sourceVerbs=new Set([...actionLabels.keys()]);
const transitions=new Map(policy.clauseTransitionActions.flatMap(group=>group.forms.map(form=>[form,{label:group.label,objectPattern:group.objectPattern?new RegExp(group.objectPattern,'iu'):null}])));
const intention=new Set(policy.clauseIntentionForms);
const modal=/^(?:may|might|could|would|will|should|must|can|cannot|to)$/i;
const be=/^(?:is|are|was|were|be|been|being)$/i;
const have=/^(?:has|have|had)$/i;
const negative=/^(?:not|never)$/i;
const weakSubject=/\b(?:after|before|while|amid|because|following|according to|if|whether|when|where|which|who|whose|as|says|said|that|and|or|but)\b/i;
const intro=/^(?:how|why|what|when|where|who|can|could|will|would|should|is|are|does|do|did|has|have|watch|explained|analysis|opinion|live|latest|breaking|top|quote of the day)\b/i;
const incomplete=/\b(?:a|an|the|of|to|for|in|on|from|by|with|and|or|as|at)\s*$/i;
// A capitalized base-form word within an institution name is not a verb.
export function isEmbeddedNameAction(actor,action,object){
 const verb=String(action||'');
 if(!/^[A-Z][a-z]+$/.test(verb)||/(?:s|ed|ing)$/.test(verb))return false;
 const previous=String(actor||'').trim().split(/\s+/).at(-1)||'';
 const next=String(object||'').trim().split(/\s+/)[0]||'';
 return /^[A-Z][a-z]+$/.test(previous)&&/^[A-Z][a-z]+$/.test(next)&&
   /^(?:[A-Z][\p{L}.'-]*\s+){1,5}(?:Committee|Commission|Council|Authority|Department|Ministry|Board|Court|Institute|Bank|Agency)\b/u.test(String(object||'').trim());
}
const infinitiveAction=(words,start,i)=>words.slice(start,i).some(token=>token.value==='to');
const tokens=text=>[...text.matchAll(/[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/gu)].map(m=>({value:norm(m[0]),start:m.index,end:m.index+m[0].length}));
export function readCompositionalClause(text){
 if(!text||intro.test(text)||/[\u0600-\u06ff]/u.test(text))return null;
 const words=tokens(text);
 // Existing local verb inventory, supplemented by grammatical action families.
 for(let i=1;i<words.length;i++){
  const word=words[i];
  const phrase=word.value+' '+(words[i+1]?.value||'');
  const transitionForm=transitions.has(phrase)?phrase:transitions.has(word.value)?word.value:null;
  if(!transitionForm&&!sourceVerbs.has(word.value)&&!isLocalNewsVerb(word.value))continue;
  const end=transitionForm===phrase?words[i+1].end:word.end;
  let start=i;
  // Preserve modal/auxiliary/negation wording in the original clause.
  while(start>0&&(modal.test(words[start-1].value)||be.test(words[start-1].value)||have.test(words[start-1].value)||negative.test(words[start-1].value)))start--;
  if(!start)continue;
  const subject=text.slice(0,words[start].start).trim();
  const action=text.slice(words[start].start,end);
  const complement=text.slice(end).trim();
  // These word forms have noun/idiomatic readings; a noun object alone is
  // insufficient for a change in the reporting subject's actual state.
  if(/^(?:momentum|ground|behind|short|apart|into|out of)\b/i.test(complement)&&/^(?:gain|gains|gained|fell|falls|fall|drop|drops|dropped)$/i.test(word.value))continue;
  if(/^(?:over|about|on)\b/i.test(complement)&&word.value==='questions')continue;
  // Do not turn a noun phrase, embedded clause, or headline prefix into an actor.
  if(!subject||(infinitiveAction(words,start,i)&&/\b(?:urging|asking|calling|seeking|encouraging|requesting|appealing)\b/i.test(subject))||weakSubject.test(subject)||incomplete.test(subject)||/[:;!?]/.test(subject)||!complement||/^[,;:|!?]/.test(complement))continue;
  if(tokens(subject).every(t=>/^\d+$/.test(t.value))||isEmbeddedNameAction(subject,action,complement))continue;
  if(tokens(complement).length===0)continue;
  const auxiliary=words.slice(start,i).map(t=>t.value);
  const passive=auxiliary.some(x=>be.test(x))&&/(?:ed|en|d)$/.test(word.value);
  // A bare past participle may be an omitted-copula headline, never assert its
  // subject is the acting party. Store the original wording and subject role.
  // An active past decision followed by its infinitive is not a passive
  // participle headline. The original clause still governs the modality.
  const activeInfinitive=/^\s*(?:unanimously\s+)?to\b/i.test(complement)&&/^(?:voted|agreed|decided|resolved|pledged|promised|opted)$/i.test(word.value);
  const subjectRole=passive||(!auxiliary.length&&/(?:ed|en)$/.test(word.value)&&!activeInfinitive)?'unresolved grammatical subject':'grammatical subject';
  const transitionRule=transitions.get(transitionForm);
  // An intransitive physical action or unqualified object does not establish
  // a reported policy/state reversal. Preserve it as ordinary coverage.
  const transition=transitionRule&&(!transitionRule.objectPattern||transitionRule.objectPattern.test(complement))&&!/^(?:on|in|at|near|over|under|into|from|during|after|before)\b/i.test(complement)?transitionRule.label:null;
  return {subject,complement,action,label:transition||actionLabels.get(word.value)||'Reported action',transition,subjectRole,prospective:auxiliary.some(x=>modal.test(x))||intention.has(word.value),negative:auxiliary.some(x=>negative.test(x))};
 }
 return null;
}
