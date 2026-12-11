import policy from '../../config/insight_reader_details.json';
import {readerSourceSentences,incompleteReaderPassage,repeatsReaderPassage} from './insightReaderPassages.js';
import {ownSourceText} from './insightStoryContext.js';
import {cleanSourceText} from './insightEditorialBrief.js';
const compile=value=>new RegExp(value,'iu');
const roles=policy.roles.map(role=>({...role,pattern:compile(role.pattern)}));
const captionMarker=compile(policy.captionMarker);
const excluded=compile(policy.excluded),attributed=compile(policy.attributed),prospective=compile(policy.prospective);
const words=text=>cleanSourceText(text).normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)||[];
const norm=text=>words(text).join(' ');
const quantities=text=>[...cleanSourceText(text).matchAll(new RegExp(policy.quantity,'giu'))].map(m=>norm(m[0]));
// A reader detail is an original source passage, not a new angle, a
// corroborating proposition or an inferred causal relationship.
export function readerDetailEvidence(row,text,shown=[]){
 if(!row?.url||row.hidden||!ownSourceText(row,text)||!readerSourceSentences(row).includes(text))return null;
 if(incompleteReaderPassage(text)||excluded.test(text)||words(text).length<policy.minimumWords)return null;
 if(shown.some(prior=>repeatsReaderPassage(text,prior)))return null;
 const combined=new Set(shown.flatMap(words)),newWords=words(text).filter(word=>!combined.has(word));
 const seenQuantities=new Set(shown.flatMap(quantities)),newQuantities=quantities(text).filter(value=>!seenQuantities.has(value));
 const matches=roles.filter(role=>role.pattern.test(text));
 // Photo-caption background must not consume a substantive detail slot. A
 // marked passage with an actual decision, schedule or quantity remains eligible.
 if(captionMarker.test(text)&&!matches.some(role=>role.label!=='Reported background')&&!newQuantities.length)return null;
 if(!matches.length&&!newQuantities.length)return null;
 if(new Set(newWords).size<policy.minimumNovelWords&&!newQuantities.length)return null;
 // Prioritize new specific source information, not lexical similarity as
 // proof of equality. Modal and attribution cues remain in the original text.
 return {label:matches[0]?.label||policy.quantityLabel,score:matches.reduce((sum,role)=>sum+role.weight,0)+newQuantities.length*policy.quantityWeight,newQuantities,qualified:attributed.test(text)||prospective.test(text),policyVersion:policy.version};
}
