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
// Weak, report-local reuse: a changed title or excerpt invalidates extraction.
// Existing prepared snapshot evidence retains its revision/version contract.
const evidenceMemo=new WeakMap(),excerptMemo=new WeakMap();
export function editorialEvidenceFor(report){
 const saved=report?.editorialEvidence;
 if(saved?.version===EDITORIAL_ASSERTION_VERSION&&saved.sourceTitle===String(report?.title||'')&&saved.sourceExcerpt===String(report?.excerpt??report?.summary??'')&&Array.isArray(saved.titleClaims)&&Array.isArray(saved.excerptClaims))return saved;
 if(!report||typeof report!=='object')return readEditorialEvidence(report);
 const title=report.title,excerpt=report.excerpt??report.summary,cached=evidenceMemo.get(report);
 if(cached&&cached.title===title&&cached.excerpt===excerpt)return cached.evidence;
 const evidence=readEditorialEvidence(report);
 evidenceMemo.set(report,{title,excerpt,evidence});
 return evidence;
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
 const evidence=preparedEvidence?.version===EDITORIAL_ASSERTION_VERSION?preparedEvidence:editorialEvidenceFor(report);
 const excerpt=report.excerpt??report.summary,cached=excerptMemo.get(report);
 if(cached&&cached.evidence===evidence&&cached.title===report.title&&cached.excerpt===excerpt&&cached.url===report.url)return cached.result;
 const title=canonical(report.title),direct=new Set(),context=[];
 const headline={terms:terms(report.title),roundup:roundup(report.title),entities:null};
 const scopes=new Set(evidence.titleClaims.map(editorialScopeKey).filter(Boolean));
 for(const sentence of assertionSentences(report.excerpt??report.summary)){
   const key=canonical(sentence);if(!key||key===title||key.length<=title.length&&title.includes(key))continue;
   const matches=evidence.excerptClaims.filter(c=>c.span===sentence&&evidence.titleClaims.some(lead=>supportsEditorialClaim(lead,c)));
   // Only the matched clause is promoted. Its full source sentence may contain
   // additional assertions that have not been compared.
   if(matches.length){
     for(const c of matches)direct.add(c.scope);
     // A matched clause does not exhaust its source sentence. Preserve another
     // strict, distinct proposition as context, not corroboration of the lead.
     const unmatched=evidence.excerptClaims.filter(c=>c.span===sentence&&c.basis!=='role-action'&&!matches.some(m=>editorialClaimKey(m)===editorialClaimKey(c)));
     if(unmatched.length&&!direct.has(sentence))context.push({sentence,score:0,typed:true});
     continue;
   }
   const typed=evidence.excerptClaims.some(c=>c.span===sentence&&scopes.has(editorialScopeKey(c)));
   const score=contextualScore(report,sentence,evidence,headline);
   if(typed||score>0)context.push({sentence,score,typed});
 }
 const result={direct:[...direct],context:[...new Set(context.sort((a,b)=>Number(b.typed)-Number(a.typed)||b.score-a.score).map(c=>c.sentence))],source:report};
 excerptMemo.set(report,{title:report.title,excerpt,url:report.url,evidence,result});
 return result;
}
// The compact summary limit is a reader preference, not an evidence admission
// limit. Ranked curation can inspect all source-linked clauses without changing
// the compact Overview or promoting an unrelated excerpt into a headline fact.
export function sourceAnglePassages(report){
 const full=analyzeSourceExcerpt(report);
 return [...new Set([...full.direct,...full.context])];
}
export function sourceExcerpt(report,preparedEvidence){
 const full=analyzeSourceExcerpt(report,preparedEvidence);
 const sentences=full.direct.slice(0,policy.maxOverviewSentences);
 const context=full.context.slice(0,Math.max(0,policy.maxOverviewSentences-sentences.length));
 return {kind:!report?.url||!report.title?'unavailable':sentences.length?'source-excerpt':context.length?'source-context':'headline-only',sentences,context,source:full.source};
}
function eligibleSourceClaims(row,data){
 const full=analyzeSourceExcerpt(row,data);
 return data.excerptClaims.filter(claim=>{
  const contextual=full.context.includes(claim.span),direct=full.direct.includes(claim.scope);
  return claim.basis==='role-action'?contextual&&(claim.predicate==='attributed-position'||claim.predicate==='stakeholder-position'||claim.role==='grammatical subject')&&!/\b(?:according to|after|before|amid)\b/i.test(claim.scope):contextual||direct;
 });
}
export function buildEditorialBrief(event){
 const lead=event.lead,primary=sourceExcerpt(lead),anchor=lead?.occurrenceAnchorId;
 const visible=event.reports.filter(row=>!row.hidden&&row.url&&row.id!==lead?.id);
 const same=visible.filter(row=>anchor&&row.occurrenceAnchorId===anchor);
 const seen=new Set([canonical(lead?.title),...primary.sentences.map(canonical),...primary.context.map(canonical)]);
 const keys=(row,data)=>[...data.titleClaims,...eligibleSourceClaims(row,data)].map(editorialClaimKey);
 const covered=new Set(lead?keys(lead,editorialEvidenceFor(lead)):[]);
 const leadTitle=canonical(lead?.title);
 const candidates=same.map(row=>{
   const data=editorialEvidenceFor(row),brief=sourceExcerpt(row,data),key=canonical(row.title);
   // An exact repeated headline can carry a different publisher-supplied
   // excerpt. Keep it visible as unclassified context, not a matched claim.
   const unmatchedContext=key&&key===leadTitle&&!roundup(row.title)&&!brief.sentences.length&&!brief.context.length
     ?assertionSentences(row.excerpt??row.summary).filter(s=>canonical(s)&&canonical(s)!==key&&!key.includes(canonical(s))).slice(0,policy.maxOverviewSentences):[];
   return {row,key,claims:keys(row,data),brief:{...brief,unmatchedContext},terms:terms(row.title)};
 });
 const selectedTerms=[terms(lead?.title),...primary.sentences.map(terms),...primary.context.map(terms)];
 const usedOrigins=new Set(lead?.attributedOrigin?[lead.attributedOrigin]:[]);
 const supporting=[];
 while(candidates.length&&supporting.length<policy.maxSupportingSources){
   let best=-1,gain=-Infinity,bestFallback=true;
   for(let i=0;i<candidates.length;i++){
     const c=candidates[i];if(!c.key)continue;
     const novelty=new Set(c.claims.filter(key=>!covered.has(key))).size;
     const fresh=[...c.brief.sentences,...c.brief.context].filter(s=>!seen.has(canonical(s)));
     const unmatched=c.brief.unmatchedContext.filter(s=>!seen.has(canonical(s)));
     const extra=fresh.flatMap(s=>[...terms(s)]).filter(token=>!selectedTerms.some(t=>t.has(token)));
     // A repeated assertion/headline alone is not an additional contribution.
     // Exact source excerpts remain distinguishable even with identical titles.
     const fallback=!novelty&&!extra.length;
     if(fallback&&!unmatched.length)continue;
     if(seen.has(c.key)&&!fresh.length&&!unmatched.length)continue;
     const redundancy=Math.max(0,...selectedTerms.map(t=>intersection(c.terms,t).length/Math.max(1,c.terms.size)));
     const originRepeat=c.row.attributedOrigin&&usedOrigins.has(c.row.attributedOrigin);
     const score=novelty+(extra.length?1:0)+(originRepeat?0:1)-redundancy;
     if(best<0||(!fallback&&bestFallback)||(fallback===bestFallback&&score>gain)){best=i;gain=score;bestFallback=fallback;}
   }
   if(best<0)break;
   const [c]=candidates.splice(best,1);
   const selected={...c.brief,sentences:c.brief.sentences.filter(s=>!seen.has(canonical(s))),context:c.brief.context.filter(s=>!seen.has(canonical(s))),unmatchedContext:c.brief.unmatchedContext.filter(s=>!seen.has(canonical(s)))};
   seen.add(c.key);
   const texts=[...selected.sentences,...selected.context,...selected.unmatchedContext];
   texts.forEach(s=>seen.add(canonical(s)));
   c.claims.forEach(key=>covered.add(key));selectedTerms.push(c.terms,...texts.map(terms));
   if(c.row.attributedOrigin)usedOrigins.add(c.row.attributedOrigin);
   supporting.push(selected);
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
     // Identical wording across distinct occurrences is not shared evidence.
     // Unresolved identity remains scoped to the individual source report.
     const key=JSON.stringify([row.occurrenceAnchorId||'report:'+row.id,editorialClaimKey(claim)]);
     if(!selected.has(key))selected.set(key,{claim,row,reportIds:[],origins:new Set(),observations:[]});
     const item=selected.get(key);
     if(!item.reportIds.includes(row.id)){item.reportIds.push(row.id);item.observations.push({row,claim});}
     if(row.attributedOrigin)item.origins.add(row.attributedOrigin);
   }
 }
 return [...selected.values()].map(({claim,row,reportIds,origins,observations})=>({text:claim.scope,sourceSpan:claim.span,claim,row,reportIds,attributedOrigins:[...origins],unattributedReportCount:observations.filter(o=>!o.row.attributedOrigin).length,observations}));
}
export function storyThreadBrief(event){
 const visible=event.reports.filter(row=>!row.hidden&&row.url&&row.id!==event.lead?.id);
 const anchor=event.lead?.occurrenceAnchorId;
 const leadIds=new Set([event.lead?.id,...visible.filter(row=>anchor&&row.occurrenceAnchorId===anchor).map(row=>row.id)]);
 // Direct links can be incoming or outgoing from the chosen occurrence.
 const byId=new Map([event.lead,...visible].filter(Boolean).map(row=>[row.id,row]));
 const relatedIds=new Set();
 for(const row of byId.values()){
  const ref=row.threadReference;
  if(ref?.relation!=='thread'||!byId.has(ref.anchorReportId))continue;
  if(leadIds.has(row.id)&&!leadIds.has(ref.anchorReportId))relatedIds.add(ref.anchorReportId);
  if(leadIds.has(ref.anchorReportId)&&!leadIds.has(row.id))relatedIds.add(row.id);
 }
 // Summarize each directly linked occurrence once without traversing links.
 // Unanchored reports remain individually scoped.
 const linkedGroups=new Map();
 const groupKey=row=>row.occurrenceAnchorId||'report:'+row.id;
 for(const row of reportChronology(visible.filter(row=>relatedIds.has(row.id)))){
  if(!row.title||leadIds.has(row.id))continue;
  const key=groupKey(row);
  if(!linkedGroups.has(key))linkedGroups.set(key,row);
 }
 const members=new Map();
 for(const row of reportChronology(visible)){
  const key=groupKey(row);
  if(!linkedGroups.has(key)||leadIds.has(row.id))continue;
  if(!members.has(key))members.set(key,[]);
  members.get(key).push(row);
 }
 return [...linkedGroups].map(([key,lead])=>{
  const reports=members.get(key)||[lead];
  const primary=sourceExcerpt(lead);
  // Keep the original sourceExcerpt contract for a single report.
  if(reports.length===1)return primary;
  return {...primary,reports,contributions:buildAngleBriefing({lead,reports},undefined,primary)};
 });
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
   const reused=cached?.title===row.title&&(cached?.excerpt??cached?.summary)===(row.excerpt??row.summary)?cached.editorialEvidence:null;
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
  if(axes.length){
   // Keep the opposed witnesses together even when the preview is capped.
   // Relative terms alone ("today", "last week") are not a common event clock.
   let opposition=null;
   if(axes.includes('polarity'))for(const a of group){
    const b=group.find(b=>a.row.url!==b.row.url&&a.claim.polarity!==b.claim.polarity&&a.claim.state===b.claim.state&&a.claim.modality===b.claim.modality&&JSON.stringify(a.claim.quantities)===JSON.stringify(b.claim.quantities)&&
      a.claim.timeScope.some(t=>/^(?:20\d{2} |(?:january|february|march|april|may|june|july|august|september|october|november|december) |(?:fiscal|fy) )/i.test(t))&&JSON.stringify(a.claim.timeScope)===JSON.stringify(b.claim.timeScope));
    if(b){opposition=[a,b];break;}
   }
   const prioritized=opposition?[...opposition,...variants.filter(item=>!opposition.some(other=>editorialClaimKey(other.claim)===editorialClaimKey(item.claim)))]:variants;
   out.push({label:variants[0].claim.label,axes,possibleConflict:Boolean(opposition),variants:prioritized.slice(0,Math.max(policy.maxSupportingSources,opposition?2:0))});
  }
 }
 return out.sort((a,b)=>Number(b.possibleConflict)-Number(a.possibleConflict)).slice(0,policy.maxSupportingSources);
}

// Overview contributions use only the lead or established same-occurrence
// reports. Unresolved neighbors remain in the complete Perspectives/Sources.
function occurrenceAngleGroups(event){
 const lead=event.lead,anchor=lead?.occurrenceAnchorId;
 const rows=event.reports.filter(row=>!row.hidden&&row.url&&(row.id===lead?.id||(anchor&&row.occurrenceAnchorId===anchor)));
 return groupReportPerspectives(rows).map(group=>({kind:group.kind,items:perspectiveHighlights(group).sort((a,b)=>Number(a.claim.basis==='role-action')-Number(b.claim.basis==='role-action')||b.reportIds.length-a.reportIds.length)})).filter(group=>group.items.length);
}
export function buildAngleBriefing(event,groups=occurrenceAngleGroups(event),primary=sourceExcerpt(event.lead)){
 const lead=event.lead,data=lead?editorialEvidenceFor(lead):null;
 // The central assertion and already displayed lead context are covered.
 // Select new source-backed contributions, not a second rendering of them.
 const known=new Set(data?[...data.titleClaims,...data.excerptClaims.filter(c=>primary.sentences.includes(c.scope)||primary.context.includes(c.span))].map(editorialClaimKey):[]);
 const displayed=new Set([canonical(lead?.title),...primary.sentences.map(canonical),...primary.context.map(canonical)]);
 const candidates=groups.flatMap(group=>group.items.map(item=>({kind:group.kind,contribution:item,count:group.items.length,key:editorialClaimKey(item.claim),novel:!known.has(editorialClaimKey(item.claim))})))
  .filter(item=>item.novel&&!displayed.has(canonical(item.contribution.text)));
 // Prefer strict distinct assertions; reporting-origin count is not confirmation.
 candidates.sort((a,b)=>Number(a.contribution.claim.basis==='role-action')-Number(b.contribution.claim.basis==='role-action')||Number(b.contribution.claim.field==='excerpt')-Number(a.contribution.claim.field==='excerpt')||b.contribution.attributedOrigins.length-a.contribution.attributedOrigins.length);
 const usedKinds=new Set(),usedKeys=new Set(),selected=[];
 for(const diverse of [true,false])for(const item of candidates){
   if(selected.length>=policy.maxSupportingSources)break;
   if(usedKeys.has(item.key)||(diverse&&usedKinds.has(item.kind)))continue;
   usedKinds.add(item.kind);usedKeys.add(item.key);selected.push(item);
 }
 return selected;
}

// Read an explicitly bounded thread, retaining occurrence and observation clocks.
// Historical source headlines are reported wording, not reconstructed facts.
export function storyAngleHistory(event,continuity,eventsById,projection){
 const groups=new Map(),seen=new Set(),currentAngles=new Map();
 const add=(kind,item,row,observedAt,historical)=>{
  const key=JSON.stringify([kind,row.id,item.row.url,item.claim?editorialClaimKey(item.claim):item.text]);if(seen.has(key))return;seen.add(key);
  if(!groups.has(kind))groups.set(kind,[]);
  groups.get(kind).push({...item,occurrenceId:row.id,parentId:row.parentId,observedAt,historical,relatedOnly:row.relatedOnly||false});
 };
 const archived=(source,row,observedAt)=>{
  if(!source?.url||!source.title)return;
  const report={...source,id:source.reportId||source.url,hidden:false,excerpt:source.excerpt||'',kind:'historical report'};
  const groups=groupReportPerspectives([report]);
  let count=0;for(const group of groups)for(const item of perspectiveHighlights(group)){add(group.kind,item,row,observedAt,true);count++;}
  if(!count)add('Other reported coverage',{text:source.title,sourceSpan:source.title,row:report,claim:null},row,observedAt,true);
 };
 const members=new Map((continuity?.thread?.occurrences||[]).map(row=>[row.id,{...row,relatedOnly:row.id!==continuity?.id&&continuity.thread.basis!=='qualified scope'}]));
 if(!members.has(continuity?.id)&&continuity?.id)members.set(continuity.id,{id:continuity.id,parentId:event.id,observedAt:continuity.firstObservedAt,observations:continuity.observations||[],sourceObservations:continuity.sourceObservations||[]});
 // Related links may be unqualified: compare their reported coverage without
 // silently joining them to the durable thread.
 for(const link of continuity?.linked||[])if(!members.has(link.id))members.set(link.id,{...link,relatedOnly:true});
 for(const row of members.values()){
  for(const observation of [...(row.observations||[]),...(row.sourceObservations||[])])archived(observation.source,row,observation.observedAt);
  const current=row.parentId===event.id?event:row.parentId?eventsById?.get(row.parentId):null;
  if(current){
   // The Overview is intentionally compact; it must never truncate the historical evidence matrix.
   if(!currentAngles.has(current.id))currentAngles.set(current.id,current===event&&projection?projection.occurrenceAngles:occurrenceAngleGroups(current));
   const angles=currentAngles.get(current.id);
   for(const group of angles)for(const item of group.items)add(group.kind,item,row,row.observedAt,false);
   if(!angles.length&&current.lead?.url)add('Other reported coverage',{text:current.lead.title,sourceSpan:current.lead.title,row:current.lead,claim:null},row,row.observedAt,false);
  }
  else archived(row.source,row,row.observedAt);
 }
 // A parent can contain several distinct occurrences. Its registry entry
 // describes the lead, so include directly linked sibling occurrences using
 // the same existing Overview projection. They remain related-only and may
 // not create a factual state transition.
 for(const linked of (projection?projection.thread:storyThreadBrief(event))){
  const lead=linked.source;if(!lead?.url)continue;
  const reports=linked.reports||[lead];
  const occurrenceId=lead.occurrenceAnchorId||lead.id;
  const row={id:occurrenceId,parentId:event.id,relatedOnly:true};
  const angles=occurrenceAngleGroups({lead,reports});
  for(const group of angles)for(const item of group.items)add(group.kind,item,row,undefined,false);
  if(!angles.length)add('Other reported coverage',{text:lead.title,sourceSpan:lead.title,row:lead,claim:null},row,undefined,false);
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
   // Interleaved reports for different explicit periods cannot overwrite
   // one another's prior state. Relative periods retain occurrence scope.
   const times=c.timeScope||[],relative=times.some(t=>/\b(?:today|yesterday|tomorrow|this|last|next)\b/i.test(t));
   const period=JSON.stringify([scope,times,relative?(item.occurrenceId||observation.row.occurrenceAnchorId||observation.row.id):null]);
   const list=byScope.get(period)||[];
   list.push({...item,...observation,text:c.scope,sourceSpan:c.span});byScope.set(period,list);
  }
 }
 const out=[];
 for(const items of byScope.values()){
  items.sort((a,b)=>a.row.publishedAt-b.row.publishedAt||String(a.row.id).localeCompare(String(b.row.id)));
  let previous=[];
  for(let start=0;start<items.length;){
   let end=start+1;while(end<items.length&&items[end].row.publishedAt===items[start].row.publishedAt)end++;
   const current=items.slice(start,end);start=end;
   const keys=new Set(current.map(item=>editorialClaimKey(item.claim)));
   // Same-publication-time disagreement has no chronology. It belongs in
   // reporting differences, not a manufactured A→B sequence.
   if(keys.size!==1){previous=[];continue;}
   const key=keys.values().next().value;
   if(previous.length&&editorialClaimKey(previous[0].claim)!==key){
    const pair=current.flatMap(after=>previous.filter(before=>before.row.url!==after.row.url).map(before=>({before,after}))).sort((a,b)=>b.before.row.publishedAt-a.before.row.publishedAt)[0];
    if(pair){
     const axes=['state','modality','polarity','quantities'].filter(axis=>JSON.stringify(pair.before.claim[axis])!==JSON.stringify(pair.after.claim[axis]));
     if(axes.length)out.push({...pair,axes});
    }
    previous=current;
   }else if(previous.length){
    // Retain the most recent witness per URL so a revision of one article
    // cannot hide a distinct prior source with the same reported state.
    const byUrl=new Map(previous.map(item=>[item.row.url,item]));
    for(const item of current)byUrl.set(item.row.url,item);
    previous=[...byUrl.values()];
   }else previous=current;
  }
 }
 return out.sort((a,b)=>b.after.row.publishedAt-a.after.row.publishedAt);
}

// A single reader projection owns the Overview evidence budget. Typed
// contributions take priority; additional source context fills remaining gaps.
// Every quoted clause keeps its original witness and no source is removed
// from the full Perspectives or Sources projections.
export function buildOverviewSynthesis(event,brief=buildEditorialBrief(event),angles=buildAngleBriefing(event)){
 const {primary,supporting,relatedCount}=brief;
 const coveredText=new Set([canonical(event.lead?.title),...primary.sentences.map(canonical),...primary.context.map(canonical)].filter(Boolean));
 const coveredClaims=new Set(angles.map(item=>item.key));
 // Only complete, displayed source propositions may suppress a later paraphrase.
 // The lead may contain several claims; its complete headline is already visible.
 const leadData=event.lead?editorialEvidenceFor(event.lead):null;
 if(leadData){
  for(const claim of leadData.titleClaims)if(claim.basis!=='role-action')coveredClaims.add(editorialClaimKey(claim));
  const displayedLead=new Set([...primary.sentences,...primary.context].map(canonical));
  for(const claim of leadData.excerptClaims)if(claim.basis!=='role-action'&&(displayedLead.has(canonical(claim.scope))||displayedLead.has(canonical(claim.span))))coveredClaims.add(editorialClaimKey(claim));
 }
 for(const angle of angles)coveredText.add(canonical(angle.contribution.text));
 const context=[];
 for(const item of supporting){
  const row=item.source,data=editorialEvidenceFor(row);
  const keep=sentence=>{
   const key=canonical(sentence);if(!key||coveredText.has(key))return false;
   // A source sentence containing an already displayed clause may still
   // contain a different claim or additional context. Drop only exact
   // duplicates or a whole sentence that is itself a covered typed clause.
   const exact=data.excerptClaims.filter(c=>canonical(c.scope)===key&&c.basis!=='role-action');
   if(exact.length&&exact.every(c=>coveredClaims.has(editorialClaimKey(c))))return false;
   coveredText.add(key);
   for(const claim of exact)coveredClaims.add(editorialClaimKey(claim));
   return true;
  };
  const titleKey=canonical(row.title);
  // A partial parse is not evidence that the whole headline was covered.
  const titleClaims=data.titleClaims.filter(c=>canonical(c.scope)===titleKey&&c.basis!=='role-action');
  const repeatedTitle=coveredText.has(titleKey)||(titleClaims.length>0&&titleClaims.every(c=>coveredClaims.has(editorialClaimKey(c))));
  const sentences=item.sentences.filter(keep),contextLines=item.context.filter(keep),unmatchedContext=(item.unmatchedContext||[]).filter(keep);
  if(!repeatedTitle&&titleKey){coveredText.add(titleKey);for(const claim of titleClaims)coveredClaims.add(editorialClaimKey(claim));}
  if(!repeatedTitle||sentences.length||contextLines.length||unmatchedContext.length)context.push({...item,showHeadline:!repeatedTitle,sentences,context:contextLines,unmatchedContext});
 }
 // Retain matching source witnesses without treating repeated reporting as
 // independent confirmation. Only the selected occurrence and full strict
 // headline propositions qualify; incomplete clauses are not agreement.
 const lead=event.lead,matching=[];
 if(lead?.occurrenceAnchorId&&leadData){
  const complete=(row,data)=>data.titleClaims.filter(c=>c.basis!=='role-action'&&canonical(c.scope)===canonical(row.title));
  const claims=complete(lead,leadData);
  if(claims.length)for(const row of event.reports){
   if(row.hidden||!row.url||row.id===lead.id||row.occurrenceAnchorId!==lead.occurrenceAnchorId)continue;
   const other=complete(row,editorialEvidenceFor(row));
   if(other.length&&claims.every(a=>other.some(b=>supportsEditorialClaim(a,b)))&&other.every(b=>claims.some(a=>supportsEditorialClaim(a,b))))matching.push(row);
  }
 }
 return {primary,angles,context,relatedCount,matching};
}

// Selected detail owns the lazy view projection, not a global cache.
export function createEditorialViewProjection(event){
 let brief,thread,angles,perspectives,differences,occurrenceAngles,synthesis;
 return {get brief(){return brief??=buildEditorialBrief(event);},
   get thread(){return thread??=storyThreadBrief(event);},
   get occurrenceAngles(){return occurrenceAngles??=occurrenceAngleGroups(event);},
   get angles(){return angles??=buildAngleBriefing(event,this.occurrenceAngles,this.brief.primary);},
   get synthesis(){return synthesis??=buildOverviewSynthesis(event,this.brief,this.angles);},
   get perspectives(){return perspectives??=groupReportPerspectives(event.reports).map(group=>({...group,highlights:perspectiveHighlights(group)}));},
   get differences(){return differences??=compareReportedContributions(event);}};
}
