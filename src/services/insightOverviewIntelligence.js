import {editorialEvidenceFor,cleanSourceText,reportChronology,sourceExcerpt} from './insightEditorialBrief.js';
import {editorialClaimKey,supportsEditorialClaim} from '../insight/src/cluster/sourceAssertion.js';
import {editorialFrame,preferEditorialFrame} from './insightEditorialAngles.js';
import {publisherHeadlineBody} from '../insight/src/cluster/publisherHeadline.js';
const normalized=value=>cleanSourceText(value).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const genericLabels=new Set(['Other reporting','Related reporting','Reported action']);
// Use existing typed and compositional claims only as source-local labels.
 // A compositional label does not establish equality, corroboration or a new event.
export function readerAngleEvidence(row,text,claim){
 const sourceText=text||row?.title;
 const target=normalized(sourceText);
 if(!row||!target)return {label:'Other reporting',basis:'unknown'};
 const sourceTexts=[row.title,publisherHeadlineBody(row),row.excerpt??row.summary].map(normalized);
 if(!sourceTexts.some(value=>(' '+value+' ').includes(' '+target+' ')))return {label:'Other reporting',basis:'unknown'};
 const data=editorialEvidenceFor(row);
 const contained=c=>[c.scope,c.span].some(value=>normalized(value)&&(' '+target+' ').includes(' '+normalized(value)+' '));
 const ownClaims=[...data.titleClaims,...data.excerptClaims];
 const supplied=claim&&ownClaims.find(c=>editorialClaimKey(c)===editorialClaimKey(claim)&&c.scope===claim.scope&&c.span===claim.span);
 const candidates=[supplied,...ownClaims].filter(c=>c?.label&&contained(c));
 const specific=candidates.filter(c=>!genericLabels.has(c.label));
 // Prefer a specific supported angle over generic action wording. A typed
 // claim remains higher priority within equally informative candidates.
 const selected=specific.find(c=>c.basis!=='role-action')||specific.find(c=>c.basis==='role-action');
 const frame=editorialFrame(row,sourceText);
 if(preferEditorialFrame(frame,selected))return frame;
 if(selected)return {label:selected.label,basis:selected.basis,scope:selected.scope,modality:selected.modality,polarity:selected.polarity};
 // Reporting kind is already source-evidenced in the existing facets engine.
 const kinds={correction:'Correction',opinion:'Opinion',analysis:'Analysis',context:'Context','forecast / possibility':'Outlook','live coverage':'Live coverage'};
 if([normalized(row.title),normalized(publisherHeadlineBody(row))].includes(target)&&kinds[row.kind])return {label:kinds[row.kind],basis:'report-kind'};
 const fallback=candidates[0];
 return fallback?{label:fallback.label,basis:fallback.basis,scope:fallback.scope,modality:fallback.modality,polarity:fallback.polarity}:{label:'Other reporting',basis:'unknown'};
}
export function readerAngle(row,text,claim){return readerAngleEvidence(row,text,claim).label;}
export function reportAngleEvidence(row,text){
 const headline=readerAngleEvidence(row,text);
 if(!row||![normalized(row.title),normalized(publisherHeadlineBody(row))].includes(normalized(text)))return headline;
 if(!genericLabels.has(headline.label)||!row?.url)return headline;
 // Only an excerpt already selected by the shared source-grounded summary
 // can supply a context angle. Do not infer a headline assertion from it.
 const brief=sourceExcerpt(row);
 for(const sentence of [...brief.sentences,...brief.context]){
  const angle=readerAngleEvidence(row,sentence);
  if(!genericLabels.has(angle.label)&&angle.scope)return {...angle,basis:'excerpt-'+angle.basis,sourceContext:true};
 }
 return headline;
}
export function principalStoryAngleEvidence(event){
 if(!event.leadMatchesHeadline)return {label:'Related reporting',basis:'related'};
 return reportAngleEvidence(event.lead,event.headline);
}
export function principalStoryAngle(event){return principalStoryAngleEvidence(event).label;}
// Story coverage describes distinct source-reported angles, never corroboration.
// Only materialize on reader demand; do not classify the entire feed at startup.
export function editorialStoryAngles(event){
 const groups=new Map(),seen=new Set();
 for(const row of event?.reports||[]){
  if(!row?.id||!row.url||!row.title||row.hidden||seen.has(row.id))continue;
  seen.add(row.id);
  const evidence=reportAngleEvidence(row,publisherHeadlineBody(row));
  if(genericLabels.has(evidence.label))continue;
  const relation=event.lead?.occurrenceAnchorId&&row.occurrenceAnchorId===event.lead.occurrenceAnchorId?'same-occurrence':'related-coverage';
  // Group within actual occurrence identity only; unresolved reports remain separate.
  const occurrence=row.occurrenceAnchorId||'report:'+row.id;
  const key=JSON.stringify([occurrence,evidence.label,relation,evidence.stage||null,evidence.modality||null,evidence.polarity||null,Boolean(evidence.sourceContext)]);
  if(!groups.has(key))groups.set(key,{key,evidence,relation,occurrence,rows:[]});
  groups.get(key).rows.push({row,evidence});
 }
 return [...groups.values()];
}
// Compact timeline is a projection of the existing explicit changes and
// published reports. Repeated reports of one occurrence are not new events.
export function compactStoryTimeline(event,limit){
 const visible=reportChronology(event.reports).filter(row=>row.url&&row.publishedAt&&row.title);
 const byId=new Map(visible.map(row=>[row.id,row])),entries=[],seen=new Set(),seenText=new Set();
 const push=(source,text,kind,claimKey)=>{
  const row=byId.get(source?.id);
  if(!row||!text)return;
  const key=claimKey||normalized(text);
  const textKey=JSON.stringify([row.occurrenceAnchorId||row.id,normalized(text)]);
  if(!key||seen.has(key)||seenText.has(textKey))return;
  seen.add(key);seenText.add(textKey);entries.push({row,text,kind});
 };
 const correction=event.correction,change=event.development;
 if(correction)push(correction,correction.title,'Source correction');
 if(change)for(const item of [change.after,change.before])push(item.source,item.excerpt,'Reported change');
 for(const item of event.reportedChanges||[])push(item.source,item.excerpt,'Reported change');
 const occurrenceFirst=new Map(),claimed=new Map();
 for(const row of visible){
  const identity=row.occurrenceAnchorId||row.id;
  const first=!occurrenceFirst.has(identity);
  if(first)occurrenceFirst.set(identity,row);
  const claims=editorialEvidenceFor(row).titleClaims.filter(c=>c.basis!=='role-action');
  // Full typed proposition equality is safe; lexical similarity is not proof.
  const prior=claimed.get(identity)||[];
  if(!first&&(!claims.length||claims.every(a=>prior.some(b=>supportsEditorialClaim(a,b)))))continue;
  if(claims.length)claimed.set(identity,[...prior,...claims]);
  push(row,row.title,row.id===visible[0]?.id?'First available report':row.rankedHistorical?'Retained historical report':'Other reported coverage',JSON.stringify([identity,claims.length?claims.map(editorialClaimKey).sort():normalized(row.title)]));
 }
 // Preserve the earliest available report when the compact limit permits.
 const ordered=entries.sort((a,b)=>b.row.publishedAt-a.row.publishedAt||a.row.id.localeCompare(b.row.id));
 if(ordered.length<=limit)return ordered;
 // A correction or explicit reported change is more useful than a repeated
 // headline. Preserve chronology after selecting the most useful entries.
 const selected=new Set();
 for(const item of ordered.filter(x=>x.kind==='Source correction'))if(selected.size<limit)selected.add(item);
 for(const item of ordered.filter(x=>x.kind==='Reported change'))if(selected.size<limit)selected.add(item);
 if(limit>1&&selected.size<limit)selected.add(ordered.at(-1));
 for(const item of ordered)if(selected.size<limit)selected.add(item);
 return ordered.filter(item=>selected.has(item));
}
