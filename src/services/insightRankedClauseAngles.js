import {cleanSourceText} from './insightEditorialBrief.js';
import {readerAngleEvidence} from './insightOverviewIntelligence.js';
import {editorialFrame,angleIsGeneric} from './insightEditorialAngles.js';
import {ownSourceText} from './insightStoryContext.js';
import {readCompositionalClause} from '../insight/src/cluster/editorialClauseGrammar.js';
import {repeatsReaderPassage} from './insightReaderPassages.js';

const separator=/;\s+|\s+(?:whereas|while|but|as)\s+(?=(?:[\p{Lu}][\p{L}.'’'-]*\s+){1,5}[\p{L}])/u;
const attribution=/\b(?:claims?|claimed|alleges?|alleged|says|said|according to|reportedly|denies|denied)\b/iu;
const uncertainty=/\b(?:may|might|could|would|likely|expected|proposed|will|plans? to|not|never)\b/iu;
const specific=e=>e?.scope&&!angleIsGeneric(e.label)&&!['report-kind','unknown'].includes(e.basis);
const legislative=/\b(?:assembly|parliament|senate|legislature|congress|council)\b.*\b(?:passes?|passed|ratif(?:ies|ied)|adopts?|adopted|approves?|approved)\b.*\b(?:bill|resolution|amendment|legislation|law)\b/iu;
const response=/^(?:[\p{Lu}][\p{L}.'’'-]*\s+){1,4}(?:calls?\s+it|called\s+it|criticis\w*|opposes?|opposed|walks?\s+out|walked\s+out)\b\s+\S/u;
function explicitLegislativeResponse(row,part,previous){
 if(!legislative.test(previous)||!response.test(part)||!ownSourceText(row,part))return null;
 return {label:'Political response to legislation',basis:'source-clause-response',scope:part,modality:'attributed or alleged',polarity:'unresolved',sourceContext:true,antecedent:previous};
}
// Analyse independently expressed clauses before the enclosing sentence.
// A full-sentence label may otherwise consume the only slot for two distinct
// source propositions. Keep inherited attribution/modality intact.
export function rankedClauseAngles(row,text){
 const source=cleanSourceText(text);
 if(!source||!ownSourceText(row,source))return [];
 const ordinary=readerAngleEvidence(row,source),ranked=editorialFrame(row,source,{ranked:true}),out=[];
 const base=ranked?.rankedOnly?ranked:ordinary;
 if(/[?]/u.test(source))return specific(base)?[base]:[];
 const parts=source.split(separator).map(part=>part.trim()).filter(Boolean);
 if(parts.length<2)return specific(base)?[base]:[];
 for(let i=0;i<parts.length;i++){
  const part=parts[i];
  if(i&&((attribution.test(parts[0])&&!attribution.test(part))||(uncertainty.test(parts[0])&&!uncertainty.test(part)&&!attribution.test(part))))continue;
  if(!ownSourceText(row,part)||part.split(/\s+/u).length<5)continue;
  const parsed=readCompositionalClause(part),frame=editorialFrame(row,part,{ranked:true});
  const response=i?explicitLegislativeResponse(row,part,parts[i-1]):null;
  // An explicit chamber + adoption verb + bill is a reported legislative
  // decision even when the general clause grammar cannot parse the subject.
  // It is not evidence that the proposed law is in force.
  const decision=legislative.test(part)&&!attribution.test(part)&&!uncertainty.test(part)?
   {label:'Legislative decision',basis:'source-clause-decision',scope:part,modality:'reported',polarity:'affirmative'}:null;
  if(!parsed&&!frame?.roles?.subject&&!frame?.rankedOnly&&!response&&!decision)continue;
  const evidence=response||decision||frame||readerAngleEvidence(row,part);
  if(!specific(evidence)||!ownSourceText(row,evidence.scope))continue;
  if(out.some(prior=>prior.label===evidence.label||repeatsReaderPassage(evidence.scope,prior.scope)&&repeatsReaderPassage(prior.scope,evidence.scope)))continue;
  out.push(evidence);
 }
 return out.length?out:specific(base)?[base]:[];
}
