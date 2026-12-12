import policy from '../../config/insight_editorial_angles.json';
import {ownSourceText} from './insightStoryContext.js';
import {cleanSourceText} from './insightEditorialBrief.js';
import {readerSourceSentences,incompleteReaderPassage} from './insightReaderPassages.js';
import {editorialFrame,angleIsGeneric} from './insightEditorialAngles.js';

const rules=policy.rankedContextRules.map(rule=>({headline:new RegExp(rule.headline,'iu'),passage:new RegExp(rule.passage,'iu')}));
const excluded=/\b(?:roundup|morning brief|evening brief|and more|top headlines|live updates|what to know|read more|appeared first on)\b/iu;
const normalize=text=>cleanSourceText(text).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const contains=(a,b)=>a&&b&&(' '+a+' ').includes(' '+b+' ');

// Supplemental same-publisher source context. A named topic alone is not
// sufficient. The source must contain an explicit typed headline-to-passage
// relationship and a specific editorial action, not generic article format.
export function rankedContextPassages(row){
 if(!row?.url||!row.title||excluded.test(row.title)||/[?]/u.test(row.title))return [];
 const out=[];
 for(const sentence of readerSourceSentences(row)){
  const scope=cleanSourceText(sentence);
  if(!scope||scope.split(/\s+/u).length<6||excluded.test(scope)||/[?]/u.test(scope)||/(?:\.{3}|…|:\s*)$/u.test(scope)||incompleteReaderPassage(scope)||!ownSourceText(row,scope))continue;
  if(!rules.some(rule=>rule.headline.test(row.title)&&rule.passage.test(scope)))continue;
  const frame=editorialFrame(row,scope,{ranked:true});
  if(frame&&!angleIsGeneric(frame.label))out.push(scope);
 }
 return [...new Set(out)];
}
export function rankedAngleFamily(evidence){return evidence.angleFamily||policy.rankedAngleFamilies[evidence.label]||evidence.label;}
export function nestedRankedScope(a,b){
 const x=normalize(a),y=normalize(b);
 return x!==y&&Math.min(x.split(' ').length,y.split(' ').length)>=4&&(contains(x,y)||contains(y,x));
}
