// Reuse common instrument identity, but require a specific instrument subtype
// and an asserted milestone. A general bilateral-topic relation is not authority.
import {instrumentScopes} from './eventMentions.mjs';
const objectPatterns=[
 ['interim-trade',/\binterim\s+(?:(?:bilateral|trade)\s+){0,2}(?:deal|pact|agreement|negotiations|talks)\b/iu,'trade-agreement'],
 ['free-trade',/\b(?:free trade agreement|FTA)\b/iu,'trade-agreement'],
 ['bilateral-investment',/\b(?:bilateral investment (?:agreement|treaty|pact)|investment (?:agreement|treaty|pact) negotiations)\b/iu,'investment-agreement']
];
const stages=[
 ['negotiations-concluded',/\b(?:conclud(?:e|es|ed)\s+(?:the\s+)?[^.;:]{0,80}\bnegotiations|(?:reach(?:es|ed)?|announce(?:s|d)?)\s+(?:the\s+)?[‘'“"]?substantial conclusion\b|negotiations\s+(?:have\s+been\s+|were\s+)?concluded)\b/iu],
 ['signed',/\b(?:signs?|signed|ink(?:s|ed)?)\s+(?:the\s+)?[^.;:]{0,75}\b(?:agreement|treaty|pact|deal)\b|\b(?:agreement|treaty|pact|deal)\s+(?:(?:is|was|has been)\s+)?signed\b/iu],
 ['in-force',/\b(?:agreement|treaty|pact|deal)\s+(?:has\s+)?(?:entered|enters|came|comes)\s+into\s+force\b/iu]
];
export function bilateralProcessScope(span,mentionPolicy){
 if(!mentionPolicy?.instrumentFamilies||!mentionPolicy?.jurisdictions||!mentionPolicy?.jurisdictionAliases)return null;
 // Reactions, plans and reported talks alone do not establish a milestone.
 if(/\b(?:welcomes?|welcomed|cheers?|cheered|hails?|hailed|hopes?|expects?|discusses?|urges?|proposals?|planned|considering|to\s+(?:sign|ink|conclude|enter\s+into\s+force)|not\s+(?:signed|concluded))\b/iu.test(span))return null;
 const [identity,...others]=instrumentScopes({url:'',title:span,summary:''},mentionPolicy);
 if(!identity||others.length)return null;
 const objects=objectPatterns.filter(([,pattern,family])=>family===identity.family&&pattern.test(span));
 const milestones=stages.filter(([,pattern])=>pattern.test(span));
 if(objects.length!==1||milestones.length!==1)return null;
 const [subtype]=objects[0],stage=milestones[0][0];
 return {family:'bilateral-instrument',scope:JSON.stringify(['bilateral-instrument',subtype,...identity.parties]),stage,span};
}
export function bilateralProcessTransition(before,after){
 return before?.family==='bilateral-instrument'&&after?.family===before.family&&before.scope===after.scope&&
 ['negotiations-concluded>signed','signed>in-force','negotiations-concluded>in-force'].includes(before.stage+'>'+after.stage);
}
