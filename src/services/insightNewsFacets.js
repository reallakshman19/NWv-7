import policy from '../../config/insight_topics.json';
import {isExplicitCorrection} from './insightClaimTransitions.js';

const rules=Object.entries(policy.topics).map(([label,patterns])=>({label,patterns:patterns.map(pattern=>new RegExp(pattern,'iu'))}));
const clean=value=>typeof value==='string'?value.trim():'';
/** Evidence is headline-local. A publisher's section is separate metadata,
 * not a substitute for the article's subject. Multi-label and unknown remain. */
export function classifyNewsTopics(story){
  const headline=clean(story?.title);
  const matches=rules.flatMap(({label,patterns})=>{
    const evidence=patterns.flatMap(pattern=>pattern.exec(headline)?.[0]||[]);
    return evidence.length?[{label,evidence}]:[];
  });
  return matches.length?matches:[{label:'Unclassified',evidence:[]}];
}
export function classifyReportingKind(story){
  const title=clean(story?.title),excerpt=clean(story?.summary);
  const category=clean(story?.category).toLowerCase();
  if(isExplicitCorrection({title,excerpt}))return 'correction';
  if(/^(?:opinion|editorial|commentary|viewpoint|op-ed)\b/i.test(title)||/^(?:opinion|editorial)$/.test(category)||story?.angle==='opinion_editorial')return 'opinion';
  if(/\b(?:live updates?|liveblog|live:)\b/i.test(title)||/\bLIVE\b/.test(title))return 'live coverage';
  if(/^(?:analysis|explained|explainer)\b/i.test(title)||/\b(?:explained|explainer|why it matters|what to know)\b/i.test(title)||story?.angle==='background_context')return 'context';
  if(/\b(?:forecast|prediction|outlook|may|could|likely|expected|projected)\b/i.test(title))return 'forecast / possibility';
  if(story?.angle==='expert_analysis'||story?.temporalTier==='analysis')return 'analysis';
  if(story?.angle==='base_report'||story?.evolutionRole==='first_report'||story?.evolutionRole==='corroboration')return 'report';
  if(story?.angle&&story.angle!=='unknown')return 'reported perspective';
  return 'unclassified';
}
export const CONTEXT_KINDS=['analysis','opinion','context','forecast / possibility'];
