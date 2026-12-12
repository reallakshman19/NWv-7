// Editorial meaning is deliberately separate from proposition equality,
// occurrence matching and reported-change extraction.
import policy from '../../config/insight_editorial_angles.json';
import {cleanAssertionText} from '../insight/src/cluster/sourceAssertion.js';
import {compositionFrame,constructionFrame,editorialFormat} from './insightEditorialComposition.js';
import {publisherHeadlineBody} from '../insight/src/cluster/publisherHeadline.js';
const normal=value=>cleanAssertionText(value).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const has=(text,part)=>Boolean(part)&&(' '+text+' ').includes(' '+part+' ');
const rules=policy.frames.map(rule=>({...rule,action:new RegExp(rule.action,'iu'),context:new RegExp(rule.context,'iu'),exclude:rule.exclude?new RegExp(rule.exclude,'iu'):null}));
const ambiguous=new Set(policy.ambiguousLabels);
const modal=/\b(?:may|might|could|would|likely|expected|on course|poised|set to|plans? to|ahead of|inches closer)\b/iu;
const negative=/\b(?:not|never|denies|denied|false|no evidence|ruled out)\b/iu;
const reported=/\b(?:alleged|allegedly|claims?|reportedly|according to|says|said)\b/iu;
// Only label wording actually present in this exact publisher record.
// A different headline from the same cluster is not authorized text.
export function editorialFrame(row,text,{ranked=false}={}){
 if(!row?.url||!text)return null;
 const scope=cleanAssertionText(text),key=normal(scope);
 if(!key)return null;
 const title=normal(publisherHeadlineBody(row)),original=normal(row.title);
 const excerpt=normal(row.excerpt??row.summary);
 if(!has(title,key)&&!has(original,key)&&!has(excerpt,key))return null;
 const format=policy.formatLabels[row.kind]||editorialFormat(scope)||null;
 const construction=constructionFrame(scope,format);
 if(construction)return construction;
 const composed=compositionFrame(scope,format);
 for(const rule of rules){
  if(rule.rankedOnly&&!ranked)continue;
  const action=rule.action.exec(scope),context=rule.context.exec(scope);
  if(!action||!context||rule.exclude?.test(scope))continue;
  // The matched action and its domain must occur within the same clause
  // neighborhood; distant context words are not a semantic relationship.
  if(Math.abs(action.index-context.index)>125)continue;
  const prospective=modal.test(scope)||rule.stage==='outlook'||format==='Outlook';
  const modality=negative.test(scope)?'negative or qualified':reported.test(scope)?'attributed or alleged':prospective?'prospective':'reported';
  const stage=prospective&&['completed','decision','reported'].includes(rule.stage)?'prospective':rule.stage;
  return {label:rule.label,basis:'editorial-frame',scope,domain:rule.domain,stage,format,modality,polarity:negative.test(scope)?'negative or qualified':'affirmative',frameId:rule.id,angleFamily:rule.angleFamily,rankedOnly:Boolean(rule.rankedOnly),policyVersion:policy.version};
 }
 return composed;
}
export function preferEditorialFrame(frame,existing){
 if(!frame)return false;
 if(!existing||ambiguous.has(existing.label))return true;
 return policy.domainConflicts.some(conflict=>conflict.label===existing.label&&conflict.domains.includes(frame.domain));
}
export function angleIsGeneric(label){return ambiguous.has(label);}
