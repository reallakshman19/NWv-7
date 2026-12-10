import policy from '../../config/insight_editorial_policy.json';
import {cleanAssertionText,assertionSentences,readEditorialEvidence,supportsEditorialClaim,editorialClaimKey,editorialScopeKey,EDITORIAL_ASSERTION_VERSION} from '../insight/src/cluster/sourceAssertion.js';
import {extractLocalEntities} from '../adapters/nlpAdapter.js';
// Extractive presentation: source wording, retrieval and direct assertion
// matching are different evidence levels, never generated factual prose.
export const cleanSourceText=cleanAssertionText;
const stop=new Set(policy.stopWords);
const canonical=value=>cleanSourceText(value).normalize('NFKC').toLowerCase().replace(/[’']s\b/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const terms=value=>new Set(canonical(value).split(' ').filter(word=>word.length>=policy.minTermLength&&!stop.has(word)&&!/^[0-9]+$/.test(word)));
const intersection=(a,b)=>[...a].filter(x=>b.has(x));
const entityTerms=value=>new Set(Object.values(extractLocalEntities(value)).flat().flatMap(name=>[...terms(name)]));
const roundup=title=>/\b(?:morning brief|evening brief|news roundup|top headlines|and more)\b/i.test(title);
export function editorialEvidenceFor(report){
 const saved=report?.editorialEvidence;
 return saved?.version===EDITORIAL_ASSERTION_VERSION&&Array.isArray(saved.titleClaims)&&Array.isArray(saved.excerptClaims)?saved:readEditorialEvidence(report);
}
function contextualScore(report,sentence,evidence,headline){
 if(headline.roundup)return 0;
 const shared=intersection(headline.terms,terms(sentence));
 if(shared.length<policy.minSharedHeadlineTerms)return 0;
 const named=new Set([...(headline.entities??=entityTerms(report.title)),...entityTerms(sentence)]);
 const claims=evidence.excerptClaims.filter(c=>c.span===sentence);
 for(const c of [...evidence.titleClaims,...claims])if(c.basis!=='role-action')for(const token of c.actor)named.add(token);
 const substantive=shared.filter(token=>!named.has(token));
 // Same names without any shared object/content cannot select a sentence.
 // Keep the original excerpt accessible in Sources even when not selected.
 if(!substantive.length)return 0;
 return substantive.length;
}
// Full evidence selection is separate from the compact Overview presentation.
function analyzeSourceExcerpt(report,preparedEvidence){
 if(!report?.url||!report.title)return {direct:[],context:[],source:report||null};
 const title=canonical(report.title),evidence=preparedEvidence?.version===EDITORIAL_ASSERTION_VERSION?preparedEvidence:editorialEvidenceFor(report),direct=new Set(),context=[];
 const headline={terms:terms(report.title),roundup:roundup(report.title),entities:null};
 const scopes=new Set(evidence.titleClaims.map(editorialScopeKey).filter(Boolean));
 for(const sentence of assertionSentences(report.excerpt??report.summary)){
   const key=canonical(sentence);if(!key||key===title||key.length<=title.length&&title.includes(key))continue;
   const matches=evidence.excerptClaims.filter(c=>c.span===sentence&&evidence.titleClaims.some(lead=>supportsEditorialClaim(lead,c)));
   // Only the matched clause is promoted. Its full source sentence may contain
   // additional assertions that have not been compared.
   if(matches.length){for(const c of matches)direct.add(c.scope);continue;}
   const typed=evidence.excerptClaims.some(c=>c.span===sentence&&scopes.has(editorialScopeKey(c)));
   const score=contextualScore(report,sentence,evidence,headline);
   if(typed||score>0)context.push({sentence,score,typed});
 }
 return {direct:[...direct],context:[...new Set(context.sort((a,b)=>Number(b.typed)-Number(a.typed)||b.score-a.score).map(c=>c.sentence))],source:report};
}
export function sourceExcerpt(report,preparedEvidence){
 const full=analyzeSourceExcerpt(report,preparedEvidence);
 const sentences=full.direct.slice(0,policy.maxOverviewSentences);
 const context=full.context.slice(0,Math.max(0,policy.maxOverviewSentences-sentences.length));
 return {kind:!report?.url||!report.title?'unavailable':sentences.length?'source-excerpt':context.length?'source-context':'headline-only',sentences,context,source:full.source};
}
function eligibleSourceClaims(row,data){
 const full=analyzeSourceExcerpt(row,data);
 return data.excerptClaims.filter(claim=>claim.basis!=='role-action'&&(full.context.includes(claim.span)||full.direct.includes(claim.scope)));
}
export function buildEditorialBrief(event){
 const lead=event.lead,primary=sourceExcerpt(lead),anchor=lead?.occurrenceAnchorId;
 const visible=event.reports.filter(row=>!row.hidden&&row.url&&row.id!==lead?.id);
 const same=visible.filter(row=>anchor&&row.occurrenceAnchorId===anchor);
 const seen=new Set([canonical(lead?.title),...primary.sentences.map(canonical),...primary.context.map(canonical)]);
 const keys=row=>editorialEvidenceFor(row).titleClaims.map(editorialClaimKey);
 const covered=new Set(lead?keys(lead):[]);
 const candidates=same.map(row=>({row,key:canonical(row.title),claims:keys(row),brief:sourceExcerpt(row),terms:terms(row.title)}));
 const selectedTerms=[terms(lead?.title)];
 const usedOrigins=new Set(lead?.attributedOrigin?[lead.attributedOrigin]:[]);
 const supporting=[];
 while(candidates.length&&supporting.length<policy.maxSupportingSources){
   let best=-1,gain=-1;
   for(let i=0;i<candidates.length;i++){
     const c=candidates[i];if(!c.key||seen.has(c.key))continue;
     const novelty=c.claims.filter(key=>!covered.has(key)).length;
     if(c.claims.length&&!novelty)continue;
     // Different outlets/headline wording do not establish new evidence.
     if(!novelty&&!c.brief.context.length&&!c.brief.sentences.length)continue;
     const extra=c.brief.context.flatMap(s=>[...terms(s)]).filter(token=>!selectedTerms.some(t=>t.has(token)));
     const redundancy=Math.max(0,...selectedTerms.map(t=>intersection(c.terms,t).length/Math.max(1,c.terms.size)));
     const originRepeat=c.row.attributedOrigin&&usedOrigins.has(c.row.attributedOrigin);
     const score=novelty+(extra.length?1:0)+(originRepeat?0:1)-redundancy;
     if(!novelty&&!extra.length)continue;
     if(score>gain){best=i;gain=score;}
   }
   if(best<0)break;
   const [c]=candidates.splice(best,1);seen.add(c.key);
   c.claims.forEach(key=>covered.add(key));selectedTerms.push(c.terms,...c.brief.context.map(terms));if(c.row.attributedOrigin)usedOrigins.add(c.row.attributedOrigin);supporting.push(c.brief);
 }
 return {primary,supporting,relatedCount:visible.length-same.length};
}
export function groupReportPerspectives(reports){
 const groups=new Map();
 for(const row of reports.filter(row=>!row.hidden)){
   const data=editorialEvidenceFor(row),byLabel=new Map();
   // Headline contribution and publisher reporting format are distinct.
   const eligibleExcerpt=eligibleSourceClaims(row,data);
   const contributions=[...data.titleClaims,...eligibleExcerpt];
   for(const claim of contributions){
     if(!byLabel.has(claim.label))byLabel.set(claim.label,[]);
     byLabel.get(claim.label).push(claim);
   }
   if(!byLabel.size)byLabel.set(row.kind==='reported perspective'?'Other reporting':row.kind||'unclassified',[]);
   for(const [kind,claims] of byLabel){
     if(!groups.has(kind))groups.set(kind,{kind,rows:[],evidenceById:{}});
     const group=groups.get(kind);group.rows.push(row);group.evidenceById[row.id]=claims;
   }
 }
 return [...groups.values()];
}
export function reportChronology(reports){
 return reports.filter(row=>!row.hidden).slice().sort((a,b)=>{
  if(!a.publishedAt&&!b.publishedAt)return a.id.localeCompare(b.id);
  if(!a.publishedAt)return 1;if(!b.publishedAt)return -1;
  return a.publishedAt-b.publishedAt||a.id.localeCompare(b.id);
 });
}


/** Compact source-attributed perspective projection; rows remain available in
 * Sources and a reader can inspect every original report. No inferred stance. */
export function perspectiveHighlights(group){
 const selected=new Map();
 for(const row of group.rows){
   const claims=group.evidenceById[row.id]||[];
   for(const claim of claims){
     const key=editorialClaimKey(claim);
     if(!selected.has(key))selected.set(key,{claim,row,reportIds:[],origins:new Set(),observations:[]});
     const item=selected.get(key);
     if(!item.reportIds.includes(row.id)){item.reportIds.push(row.id);item.observations.push({row,claim});}
     if(row.attributedOrigin)item.origins.add(row.attributedOrigin);
   }
 }
 return [...selected.values()].map(({claim,row,reportIds,origins,observations})=>({text:claim.scope,sourceSpan:claim.span,claim,row,reportIds,attributedOrigins:[...origins],observations}));
}
export function storyThreadBrief(event){
 const visible=event.reports.filter(row=>!row.hidden&&row.url&&row.id!==event.lead?.id);
 const anchor=event.lead?.occurrenceAnchorId;
 const leadIds=new Set([event.lead?.id,...visible.filter(row=>anchor&&row.occurrenceAnchorId===anchor).map(row=>row.id)]);
 const rows=visible.filter(row=>row.threadReference?.relation==='thread'&&leadIds.has(row.threadReference.anchorReportId));
 const seen=new Set([canonical(event.lead?.title)]);
 return reportChronology(rows).filter(row=>{const key=canonical(row.title);if(!key||seen.has(key))return false;seen.add(key);return true;}).map(row=>sourceExcerpt(row));
}
/** Existing snapshot worker prepares only currently featured reading rows.
 * Other catalog entries remain lazy; the revision-qualified reuse ledger
 * avoids repeating this work on unchanged records. */
export function prepareFeaturedEditorialEvidence(result,prior){
 const rows=result?.storiesById instanceof Map?result.storiesById:null;
 if(!rows)return result;
 const evidence={};
 const ids=new Set((result.parents||[]).flatMap(parent=>[...(parent.childStoryIds||[]),...(parent.clusterStoryIds||[])]));
 for(const id of ids){
   const row=rows.get(id);if(!row)continue;
   const cached=prior?.get(id);
   const reused=cached?.title===row.title&&cached?.summary===row.summary?cached.editorialEvidence:null;
   evidence[id]=editorialEvidenceFor({...row,editorialEvidence:reused||row.editorialEvidence});
 }
 result.editorialEvidenceById=evidence;
 return result;
}


// Compare publisher assertions only within an established occurrence anchor.
// Same actor/object and predicate are necessary; different time/number/state
// are exposed as reported variation, never an inferred contradiction.
export function compareReportedContributions(event){
 const groups=new Map();
 for(const row of event.reports.filter(row=>!row.hidden&&row.url&&row.occurrenceAnchorId)){
  const data=editorialEvidenceFor(row);
  const eligible=eligibleSourceClaims(row,data);
  for(const claim of [...data.titleClaims,...eligible]){
   const scope=editorialScopeKey(claim);if(!scope)continue;
   const key=JSON.stringify([row.occurrenceAnchorId,scope]);
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push({row,claim});
  }
 }
 const out=[];
 for(const group of groups.values()){
  const distinct=new Map();
  for(const item of group){
   const key=editorialClaimKey(item.claim);
   if(!distinct.has(key))distinct.set(key,item);
  }
  const variants=[...distinct.values()].sort((a,b)=>(a.row.publishedAt||0)-(b.row.publishedAt||0));
  if(variants.length<2||new Set(variants.map(item=>item.row.id)).size<2)continue;
  const axes=['state','modality','polarity','quantities','timeScope'].filter(key=>new Set(variants.map(item=>JSON.stringify(item.claim[key]))).size>1);
  if(axes.length)out.push({label:variants[0].claim.label,axes,variants:variants.slice(0,policy.maxSupportingSources)});
 }
 return out.slice(0,policy.maxSupportingSources);
}

// Overview contributions use only the lead or established same-occurrence
// reports. Unresolved neighbors remain in the complete Perspectives/Sources.
function occurrenceAngleGroups(event){
 const lead=event.lead,anchor=lead?.occurrenceAnchorId;
 const rows=event.reports.filter(row=>!row.hidden&&row.url&&(row.id===lead?.id||(anchor&&row.occurrenceAnchorId===anchor)));
 return groupReportPerspectives(rows).map(group=>({kind:group.kind,items:perspectiveHighlights(group).sort((a,b)=>Number(a.claim.basis==='role-action')-Number(b.claim.basis==='role-action')||b.reportIds.length-a.reportIds.length)})).filter(group=>group.items.length);
}
export function buildAngleBriefing(event){
 return occurrenceAngleGroups(event).map(group=>({kind:group.kind,contribution:group.items[0],count:group.items.length}))
  .sort((a,b)=>Number(a.contribution.claim.basis==='role-action')-Number(b.contribution.claim.basis==='role-action')||b.count-a.count).slice(0,policy.maxSupportingSources);
}

// Read an explicitly bounded thread, retaining occurrence and observation clocks.
// Historical source headlines are reported wording, not reconstructed facts.
export function storyAngleHistory(event,continuity,eventsById){
 const groups=new Map(),seen=new Set(),currentAngles=new Map();
 const add=(kind,item,row,observedAt,historical)=>{
  const key=JSON.stringify([kind,row.id,item.row.url,item.claim?editorialClaimKey(item.claim):item.text]);if(seen.has(key))return;seen.add(key);
  if(!groups.has(kind))groups.set(kind,[]);
  groups.get(kind).push({...item,occurrenceId:row.id,parentId:row.parentId,observedAt,historical,relatedOnly:row.relatedOnly||false});
 };
 const archived=(source,row,observedAt)=>{
  if(!source?.url||!source.title)return;
  const report={...source,id:source.reportId||source.url,hidden:false,excerpt:'',kind:'historical report'};
  const groups=groupReportPerspectives([report]);
  let count=0;for(const group of groups)for(const item of perspectiveHighlights(group)){add(group.kind,item,row,observedAt,true);count++;}
  if(!count)add('Other reported coverage',{text:source.title,sourceSpan:source.title,row:report,claim:null},row,observedAt,true);
 };
 const members=new Map((continuity?.thread?.occurrences||[]).map(row=>[row.id,{...row,relatedOnly:row.id!==continuity?.id&&continuity.thread.basis!=='qualified scope'}]));
 if(!members.has(continuity?.id)&&continuity?.id)members.set(continuity.id,{id:continuity.id,parentId:event.id,observedAt:continuity.firstObservedAt,observations:continuity.observations||[]});
 // Related links may be unqualified: compare their reported coverage without
 // silently joining them to the durable thread.
 for(const link of continuity?.linked||[])if(!members.has(link.id))members.set(link.id,{...link,relatedOnly:true});
 for(const row of members.values()){
  for(const observation of row.observations||[])archived(observation.source,row,observation.observedAt);
  const current=row.parentId===event.id?event:row.parentId?eventsById?.get(row.parentId):null;
  if(current){
   // The Overview is intentionally compact; it must never truncate the historical evidence matrix.
   if(!currentAngles.has(current.id))currentAngles.set(current.id,occurrenceAngleGroups(current));
   const angles=currentAngles.get(current.id);
   for(const group of angles)for(const item of group.items)add(group.kind,item,row,row.observedAt,false);
   if(!angles.length&&current.lead?.url)add('Other reported coverage',{text:current.lead.title,sourceSpan:current.lead.title,row:current.lead,claim:null},row,row.observedAt,false);
  }
  else archived(row.source,row,row.observedAt);
 }
 return [...groups].map(([kind,items])=>({kind,items:items.sort((a,b)=>(a.row.publishedAt||a.observedAt||0)-(b.row.publishedAt||b.observedAt||0))}));
}

// A material change requires a comparable strict proposition, a retained
// identity and independent source wording. Related-only coverage may inform
// context but never supplies a claim-state transition.
export function compareStoryAngleHistory(groups){
 const byScope=new Map();
 for(const group of groups)for(const item of group.items){
  if(item.relatedOnly)continue;
  // Repeated contributions remain one perspective but retain their actual clocks.
  for(const observation of item.observations?.length?item.observations:[item]){
   const c=observation.claim,scope=editorialScopeKey(c);
   if(!scope||!observation.row?.url||!observation.row.publishedAt)continue;
   const list=byScope.get(scope)||[];
   list.push({...item,...observation,text:c.scope,sourceSpan:c.span});byScope.set(scope,list);
  }
 }
 const out=[];
 for(const items of byScope.values()){
  items.sort((a,b)=>a.row.publishedAt-b.row.publishedAt);
  let previous=null;
  for(const item of items){
   const key=editorialClaimKey(item.claim);
   // Collapse adjacent repeats, not every earlier state: A→B→A may be a reversal.
   if(previous&&editorialClaimKey(previous.claim)===key)continue;
   if(previous&&previous.row.url!==item.row.url&&previous.row.publishedAt<item.row.publishedAt){
    const axes=['state','modality','polarity','quantities'].filter(axis=>JSON.stringify(previous.claim[axis])!==JSON.stringify(item.claim[axis]));
    // Different reporting periods alone do not prove a changed state.
    if(JSON.stringify(previous.claim.timeScope)!==JSON.stringify(item.claim.timeScope)){previous=item;continue;}
    if(axes.length)out.push({before:previous,after:item,axes});
   }
   previous=item;
  }
 }
 return out.sort((a,b)=>b.after.row.publishedAt-a.after.row.publishedAt);
}
