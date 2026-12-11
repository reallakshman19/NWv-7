import {cleanSourceText} from './insightEditorialBrief.js';
import {readerAngleEvidence} from './insightOverviewIntelligence.js';
import {editorialFrame,angleIsGeneric} from './insightEditorialAngles.js';
import {ownSourceText} from './insightStoryContext.js';
import {readCompositionalClause} from '../insight/src/cluster/editorialClauseGrammar.js';
import {repeatsReaderPassage} from './insightReaderPassages.js';

// Independently expressed source clauses can describe different editorial
// dimensions of one report. Never infer a missing subject after a comma;
// never strip attribution from the parent sentence.
const separator=/;\s+|\s+(?:whereas|while|but|as)\s+(?=(?:[\p{Lu}][\p{L}.'’'-]*\s+){1,5}[\p{L}])/u;
const attribution=/\b(?:claims?|claimed|alleges?|alleged|says|said|according to|reportedly|denies|denied)\b/iu;
const uncertainty=/\b(?:may|might|could|would|likely|expected|proposed|will|plans? to|not|never)\b/iu;
const specific=e=>e?.scope&&!angleIsGeneric(e.label)&&e.basis!=='report-kind'&&e.basis!=='unknown';
export function rankedClauseAngles(row,text){
 const source=cleanSourceText(text);
 if(!source||!ownSourceText(row,source))return [];
 const base=readerAngleEvidence(row,source),out=[];
 if(specific(base))out.push(base);
 if(/[?]/u.test(source))return out;
 const parts=source.split(separator).map(part=>part.trim()).filter(Boolean);
 if(parts.length<2)return out;
 // An attribution preceding the split can govern all later clauses.
 // Keep later clauses only if independently attributed or if there was
 // no such attribution/modality in the original first clause.
 for(let i=0;i<parts.length;i++){
  const part=parts[i];
  if(i&&((attribution.test(parts[0])&&!attribution.test(part))||(uncertainty.test(parts[0])&&!uncertainty.test(part)&&!attribution.test(part))))continue;
  if(!ownSourceText(row,part)||part.split(/\s+/u).length<5)continue;
  const parsed=readCompositionalClause(part),frame=editorialFrame(row,part);
  if(!parsed&&!frame?.roles?.subject)continue;
  const evidence=frame||readerAngleEvidence(row,part);
  if(!specific(evidence)||!ownSourceText(row,evidence.scope))continue;
  // Same proposition or contained wording is not another angle.
  if(out.some(prior=>prior.label===evidence.label||repeatsReaderPassage(evidence.scope,prior.scope)&&repeatsReaderPassage(prior.scope,evidence.scope)))continue;
  out.push(evidence);
 }
 return out;
}
