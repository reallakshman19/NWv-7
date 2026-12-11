import {cleanSourceText,sourceExcerpt,editorialEvidenceFor} from './insightEditorialBrief.js';
import {readerAngleEvidence,reportAngleEvidence} from './insightOverviewIntelligence.js';
import {supportsEditorialClaim} from '../insight/src/cluster/sourceAssertion.js';
import {readerSourceSentences,completeReaderPassage,repeatsReaderPassage} from './insightReaderPassages.js';
import {readerDetailEvidence} from './insightReaderDetails.js';
import {reportedStageProgressions} from './insightStoryProgression.js';
import {reportedContextRole,reportedSequence} from './insightStoryContext.js';
import {publisherHeadlineBody} from '../insight/src/cluster/publisherHeadline.js';

const key=value=>cleanSourceText(value).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const visible=row=>Boolean(row?.id&&row.url&&row.title&&!row.hidden);
const generic=new Set(['Other reporting','Related reporting','Reported action','Attributed statement']);
const identity=row=>row.occurrenceAnchorId||'report:'+row.id;
const grounded=(row,text)=>Boolean(key(text)&&[row.title,row.excerpt??row.summary].some(s=>(' '+key(s)+' ').includes(' '+key(text)+' ')));
const qualified=/\b(?:may|might|could|would|if|unless|expected|plans? to|aims? to|alleged|reportedly|according to|claims? that)\b/iu;

function sourceContribution(row,text,role,relation,evidence=readerAngleEvidence(row,text)){
 return {row,text,role,relation,evidence,qualified:qualified.test(text)};
}
function equivalent(a,b){
 if(identity(a.row)!==identity(b.row))return false;
 if(key(a.text)===key(b.text))return true;
 const complete=item=>[...editorialEvidenceFor(item.row).titleClaims,...editorialEvidenceFor(item.row).excerptClaims].filter(c=>c.basis!=='role-action'&&key(c.scope)===key(item.text));
 const left=complete(a),right=complete(b);
 return left.length>0&&right.length>0&&left.every(c=>right.some(d=>supportsEditorialClaim(c,d)))&&right.every(c=>left.some(d=>supportsEditorialClaim(c,d)));
}
function distinct(items,item){return !items.some(x=>equivalent(x,item));}
function reportCandidates(row,relation){
 const selected=sourceExcerpt(row);
 // A source-selected excerpt may give a meaningful angle without a strict
 // comparable proposition. Do not infer that it corroborates the headline.
 const body=[...new Set([...selected.sentences,...selected.context].map(text=>completeReaderPassage(row,text)))];
 const angle=reportAngleEvidence(row,publisherHeadlineBody(row));
 const headline=angle.sourceContext&&grounded(row,angle.scope)?sourceContribution(row,completeReaderPassage(row,angle.scope),'context',relation,angle):sourceContribution(row,row.title,'report',relation,angle);
 return [headline,
  ...body.filter(text=>grounded(row,text)).map(text=>sourceContribution(row,text,'context',relation))];
}
function exactChange(row,text,role,byId){
 const source=byId.get(row?.id);
 return source&&source.url===row?.url&&grounded(source,text)?sourceContribution(source,text,role,'source-reported'):null;
}
export function buildStoryBriefing(event,{limit,continuity,eventsById,shown=[],shownSources=[],historyChanges=[]}={}){
 const rows=(event?.reports||[]).filter(visible);
 const byId=new Map(rows.map(r=>[r.id,r]));
 const lead=byId.get(event?.lead?.id);
 const empty={angles:[],significance:[],developments:[],progressions:[],sequences:[],history:[],unresolved:false};
 if(!lead||!event.leadMatchesHeadline||!Number.isInteger(limit)||limit<1)return empty;
 const anchor=identity(lead),seenText=new Set([key(event.headline),...shown.map(key)].filter(Boolean)),displayedPassages=[event.headline,...shown];
 const candidates=rows.flatMap(row=>reportCandidates(row,identity(row)===anchor?'same-occurrence':'related-coverage'));
 // The lead publisher's own summary can supply reported reasons even when
 // strict claim matching abstains. Never use another occurrence's summary.
 const localContext=rows.filter(row=>identity(row)===anchor).flatMap(row=>readerSourceSentences(row).filter(text=>grounded(row,text)).map(text=>sourceContribution(row,text,'context','same-occurrence')));
 const priorContributions=[{row:lead,text:event.headline},...shownSources.filter(item=>visible(item.row)&&grounded(item.row,item.text))];
 const used=[],angles=[],significance=[],developments=[],progressions=[],sequences=[],history=[];
 const add=(list,item,explicit=false)=>{
  if(!item||!grounded(item.row,item.text)||used.some(x=>key(x.text)===key(item.text))||(!explicit&&(seenText.has(key(item.text))||displayedPassages.some(prior=>repeatsReaderPassage(item.text,prior))))||!distinct(used,item)||(!explicit&&!distinct(priorContributions,item)))return false;
  seenText.add(key(item.text));displayedPassages.push(item.text);used.push(item);list.push(item);return true;
 };
 const retainEarlier=item=>{if(!item)return;seenText.add(key(item.text));displayedPassages.push(item.text);priorContributions.push(item);};
 const correction=event.correction;
 if(correction)add(developments,exactChange(correction,correction.title,'correction',byId),true);
 const development=event.development;
 if(development&&developments.length<limit){
  const before=exactChange(development.before?.source,development.before?.excerpt,'earlier-report',byId);
  const after=exactChange(development.after?.source,development.after?.excerpt,'reported-development',byId);
  if(before&&after&&before.row.url!==after.row.url&&before.row.publishedAt>0&&before.row.publishedAt<after.row.publishedAt){
   // Preserve the earlier witness even if it already appeared in the headline.
   if(add(developments,after,true)){developments.at(-1).before=before;retainEarlier(before);}
  }
 }
 for(const change of event.reportedChanges||[]){
  if(developments.length>=limit)break;
  add(developments,exactChange(change.source,change.excerpt,'reported-development',byId),true);
 }
 // Reuse the strict comparable-claim history projection already used in Timeline.
 // Cross-parent changes require qualified continuity, exact source custody and
 // distinct publication clocks. A related-reference link is never enough.
 const qualifiedMembers=new Map((continuity?.thread?.basis==='qualified scope'?continuity.thread.occurrences||[]:[]).map(item=>[item.id,item]));
 const historyWitness=item=>{
  if(!item||item.relatedOnly||!visible(item.row)||!grounded(item.row,item.text)||!item.row.publishedAt)return null;
  const local=byId.get(item.row.id);
  if(local?.url===item.row.url&&grounded(local,item.text))return local;
  const member=qualifiedMembers.get(item.occurrenceId);
  if(!member)return null;
  const current=member.parentId&&eventsById?.get(member.parentId);
  const original=current?.reports.find(row=>visible(row)&&row.id===item.row.id&&row.url===item.row.url);
  if(original&&grounded(original,item.text))return original;
  const archived=[member.source,...(member.observations||[]).map(observation=>observation.source)].find(source=>source?.url===item.row.url&&(source.reportId||source.id)===item.row.id);
  return archived&&grounded(archived,item.text)?{...archived,id:archived.reportId||archived.id}:null;
 };
 for(const change of historyChanges){
  if(developments.length>=limit)break;
  if(!change.axes?.length)continue;
  const before=historyWitness(change.before),after=historyWitness(change.after);
  if(!before||!after||before.url===after.url||!before.publishedAt||before.publishedAt>=after.publishedAt)continue;
  const sameAnchor=before.occurrenceAnchorId&&before.occurrenceAnchorId===after.occurrenceAnchorId;
  const qualifiedPair=change.before.occurrenceId!==change.after.occurrenceId&&qualifiedMembers.has(change.before.occurrenceId)&&qualifiedMembers.has(change.after.occurrenceId);
  if(!sameAnchor&&!qualifiedPair)continue;
  const earlier=sourceContribution(before,change.before.text,'earlier-report','source-reported');
  const later=sourceContribution(after,change.after.text,'reported-comparison','source-reported');
  if(add(developments,later,true)){Object.assign(developments.at(-1),{before:earlier,axes:change.axes});retainEarlier(earlier);}
 }
 // A directly linked prospective report followed by an explicit decision
 // is a reported stage progression, not an independently verified change.
 for(const item of reportedStageProgressions(event)){
  if(developments.length+progressions.length>=limit)break;
  const before=sourceContribution(item.before.row,item.before.text,'earlier-report','source-reported');
  const after=sourceContribution(item.after.row,item.after.text,'reported-stage-progression','source-reported');
  if(add(progressions,after,true)){Object.assign(progressions.at(-1),{before,stage:item.stage,family:item.family});retainEarlier(before);}
 }
 // Explicit source-described sequences are useful context, not a comparable state transition.
 for(const item of [...candidates,...localContext]){
  if(developments.length+progressions.length+sequences.length>=limit)break;
  if(item.relation!=='same-occurrence')continue;
  const sequence=reportedSequence(item.row,item.text);
  if(sequence)add(sequences,{...item,role:'reported-sequence',sequence});
 }
 // Significance is source-reported purpose, consequence, response, milestone or scope.
 const contextRoles=new Set();
 for(const item of [...candidates,...localContext]){
  if(significance.length>=limit)break;
  if(item.relation!=='same-occurrence')continue;
  const context=reportedContextRole(item.row,item.text);
  if(!context||contextRoles.has(context.id))continue;
  if(add(significance,{...item,role:'significance',context,qualified:item.qualified||context.qualified}))contextRoles.add(context.id);
 }
 // Recover concrete source details before redundant angle-only headlines.
 // Both share the existing reader limit; no extra tab or unbounded content.
 const detailCandidates=rows.flatMap(row=>readerSourceSentences(row).map(text=>({row,text,detail:readerDetailEvidence(row,text,displayedPassages)}))).filter(item=>item.detail).sort((a,b)=>b.detail.score-a.detail.score||Number(identity(b.row)===anchor)-Number(identity(a.row)===anchor));
 for(const item of detailCandidates){
  if(angles.length>=limit)break;
  const detail=readerDetailEvidence(item.row,item.text,displayedPassages);
  if(!detail)continue;
  const candidate=sourceContribution(item.row,item.text,'reported-detail',identity(item.row)===anchor?'same-occurrence':'related-coverage');
  add(angles,{...candidate,detail,qualified:candidate.qualified||detail.qualified});
 }
 // Prefer distinct meaning, not another label or another publisher alone.
 const domains=new Set(angles.filter(item=>!generic.has(item.evidence.label)).map(item=>JSON.stringify([identity(item.row),item.evidence.label,item.evidence.stage||null,item.evidence.modality||null,item.evidence.polarity||null])));
 const ordered=candidates.slice().sort((a,b)=>Number(b.relation==='same-occurrence')-Number(a.relation==='same-occurrence')||Number(generic.has(a.evidence.label))-Number(generic.has(b.evidence.label))||Number(b.role==='context')-Number(a.role==='context'));
 for(const item of ordered){
  if(angles.length>=limit)break;
  if(item.row.id===lead.id&&item.role==='report')continue;
  const scope=item.evidence.scope;
  if(generic.has(item.evidence.label)||!scope||!grounded(item.row,scope))continue;
  const dimension=JSON.stringify([identity(item.row),item.evidence.label,item.evidence.stage||null,item.evidence.modality||null,item.evidence.polarity||null]);
  if(domains.has(dimension))continue;
  if(add(angles,item))domains.add(dimension);
 }
 // Only the existing explicit thread/registry witnesses authorize history.
 // A cross-occurrence report never becomes a factual state transition.
 const qualifiedThread=continuity?.thread?.basis==='qualified scope';
 const members=new Map((continuity?.thread?.occurrences||[]).filter(x=>x.id!==continuity.id).map(x=>[x.id,{...x,qualifiedThread}]));
 for(const link of continuity?.linked||[])if(!members.has(link.id))members.set(link.id,link);
 const historySeen=new Set(rows.map(row=>row.url));
 for(const member of members.values()){
  const related=member.parentId&&eventsById?.get(member.parentId);
  const witness=member.source;
  const current=related&&related.id!==event.id&&witness?.url?related.reports.find(r=>visible(r)&&r.url===witness.url&&(r.id===witness.reportId||r.id===witness.id)):null;
  const source=current||witness;
  if(!source?.url||!source.title||source.hidden)continue;
  const row={...source,id:source.id||source.reportId};
  if(!visible(row)||byId.has(row.id)||historySeen.has(row.url)||seenText.has(key(row.title))||displayedPassages.some(prior=>repeatsReaderPassage(row.title,prior))||!Number.isFinite(Number(row.publishedAt))||Number(row.publishedAt)<=0)continue;
  historySeen.add(row.url);
  history.push({...sourceContribution(row,row.title,'related-history','related-coverage'),parentId:current?related.id:null,observedAt:member.observedAt,historyRelation:member.qualifiedThread?'qualified-thread':'related-reference'});
 }
 history.sort((a,b)=>Number(b.historyRelation==='qualified-thread')-Number(a.historyRelation==='qualified-thread')||b.row.publishedAt-a.row.publishedAt);
 return {angles,significance,developments,progressions,sequences,history:history.slice(0,limit).sort((a,b)=>b.row.publishedAt-a.row.publishedAt||String(a.row.id).localeCompare(String(b.row.id))),unresolved:!developments.length&&!progressions.length&&history.length>0};
}
