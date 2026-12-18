// Shadow evidence adapter: no recency inferred from a matching title, a
// report/refresh clock alone, a legacy issue ID, or a related coverage link.
import {createHash} from 'node:crypto';
import {extractMaterialProcess,allowedProcessTransition,reportMaterialProcess} from '../../src/services/newsIntelligence/materialProcessScope.mjs';
import { isAssertedIncidentScope } from '../../src/utils/incidentDateScope.js';
import { parentIncidentMentions } from '../../src/services/newsIntelligence/parentIncident.mjs';

const hour = 3600000;
const frameKey = scope => JSON.stringify([scope.key, scope.unit, scope.occurrenceDate]);
const orderedStages = new Map([
 ['leadership', new Set(['approved>inaugurated'])],
 ['judicial-relief', new Set(['assurance>permission'])],
 ['legislation', new Set(['ratified>assent'])],
]);
const sourceText = value => String(value || '').normalize('NFKC').replace(/<[^>]+>/gu, ' ').replace(/\s+/gu, ' ').trim();

const operational = /\b(?:restored|reopened|resumed|evacuated|arrested|delivered)\b/iu;
 export function materialWitnesses(detail,processPolicy=null) {
  const procedural=(detail.reportedMilestones ?? []).filter(c =>
   c.kind==='reported-procedural-progression' && orderedStages.get(c.family)?.has(c.from+'>'+c.to) &&
   Array.isArray(c.scope) && c.scope.length).map(c=>({...c,semanticKey:[c.family,c.from,c.to,[...c.scope].sort()]}));
  // No generic price/quantity movements, reported opinions, or a quote that
  // merely restates the original. This stage reads the current typed change.
  const operationalChanges=(detail.knowledgeState?.differences ?? []).flatMap(c=>{
   if(c.kind!=='reported-knowledge-difference' || !c.fields?.includes('state') ||
      !isAssertedIncidentScope(c.after?.text) || !operational.test(c.after.text) ||
      operational.test(c.before?.text??'') || typeof c.before?.key!=='string' ||
      typeof c.after?.key!=='string' || c.before.key===c.after.key || typeof c.scope!=='string') return [];
   const type=operational.exec(c.after.text)[0].toLowerCase();
   return [{...c,semanticKey:['operational-change',c.scope,type]}];
  });
  const process=[];
  if(processPolicy&&Number.isFinite(processPolicy.maxTransitionHours)&&processPolicy.maxTransitionHours>0){
   const observations=[];
   for(const day of detail.days??[])for(const angle of day.angles??[])for(const c of angle.contributions??[])for(const st of c.sourceStatements??[]){
    const scope=extractMaterialProcess(st.text,processPolicy);
    if(scope&&Number.isFinite(st.publishedAt)&&c.sources?.some(s=>s.url===st.url&&s.publishedAt===st.publishedAt))
     observations.push({...scope,url:st.url,reportedAt:st.publishedAt,text:st.text,key:c.key});
   }
   observations.sort((a,b)=>a.reportedAt-b.reportedAt||a.url.localeCompare(b.url));
   for(const after of observations)for(const before of observations){
    if(before.reportedAt>=after.reportedAt)break;
    if(before.url!==after.url&&after.reportedAt-before.reportedAt<=processPolicy.maxTransitionHours*hour&&allowedProcessTransition(before,after))
     process.push({before,after,processScope:after.scope,semanticKey:['process-transition',before.stage,after.stage]});
   }
  }
  return [...procedural,...operationalChanges,...process];
 }
export function deriveFreshnessEvidence({details, reports, registry, policy, referenceMs, priorMaterialEvents=[], updateHours=24,processPolicy=null,originOf=null,processTransitions=null}) {
 const source = new Map(reports.map(row => [row.url,row]));
 const indexed = new Map();
 const out = new Map();
 const disclosures = {corpusAnchors:details.length, scopedMilestones:0, qualifiedUpdates:0};
 for(const incident of registry?.active ?? []) {
  if(typeof incident.id !== 'string' || !incident.id) continue;
  const bound = new Set(incident.anchorUrls);
  for(const url of new Set(incident.verifiedAnchorUrls ?? [])) {
   if(!bound.has(url)) continue;
   if(!indexed.has(url)) indexed.set(url,new Set());
   indexed.get(url).add(incident.id);
  }
 }
 const safeTime = row => row && Number.isFinite(row.publishedAt) && Number.isFinite(row.firstObservedAt) &&
  row.publishedAt > 0 && row.publishedAt <= row.firstObservedAt && row.firstObservedAt <= referenceMs;
 const incidentScopes = (w, row) => {
  const supported = sourceText(row.title).includes(sourceText(w.text)) || sourceText(row.summary).includes(sourceText(w.text));
  if(!supported || !sourceText(w.text) || !safeTime(row) || row.publishedAt !== w.reportedAt) return null;
  const full = parentIncidentMentions(row,policy);
  if(new Set(full.filter(s => s.unit && s.occurrenceDate).map(frameKey)).size > 1) return null;
  const proof = parentIncidentMentions({url:row.url,summary:w.text},policy)
   .filter(s => s.binding === 'explicit-facility' && s.unit && s.occurrenceDate);
  const scopes = new Set(proof.map(frameKey));
  return scopes.size === 1 ? [...scopes][0] : null;
 };
 const firstOccurrence = new Map(), candidates = [];
 let processIndex=null;
 const earliestProcess=(scope,stage)=>{
  if(!processIndex){
   processIndex=new Map();
   for(const row of reports){
    if(!safeTime(row)||!originOf?.(row)||originOf(row).relay)continue;
    const p=reportMaterialProcess(row,processPolicy);if(!p)continue;
    const k=JSON.stringify([p.scope,p.stage]),old=processIndex.get(k);
    if(!old||row.publishedAt<old.publishedAt||row.publishedAt===old.publishedAt&&row.url<old.url)processIndex.set(k,row);
   }
  }
  return processIndex.get(JSON.stringify([scope,stage]));
 };
 for(const e of priorMaterialEvents)if(typeof e.key==='string'&&Number.isFinite(e.firstReportedAt)&&
    e.firstReportedAt>0&&e.firstReportedAt<=referenceMs&&Number.isFinite(e.observedAt)&&e.observedAt>=e.firstReportedAt&&e.observedAt<=referenceMs)
  firstOccurrence.set(e.key,e);
 for(const detail of details) for(const {before,after,semanticKey,processScope} of materialWitnesses(detail,processPolicy)) {
  const {anchorUrl}=detail;
  if(!before || !after || before.url === after.url || anchorUrl === after.url ||
    !(before.reportedAt < after.reportedAt) || !detail.memberUrls?.includes(after.url) ||
    !detail.memberUrls?.includes(before.url)) continue;
  const old = source.get(anchorUrl), next = source.get(after.url), previous = source.get(before.url);
  if(!safeTime(old) || !safeTime(next) || !safeTime(previous) || !old.sourceGroup || !next.sourceGroup ||
    !previous.sourceGroup || previous.sourceGroup === next.sourceGroup || old.sourceGroup === next.sourceGroup) continue;
  let eventId,qualifier;
  if(processScope){
   // In production use the exact corpus transition index with native byte
   // proof, rather than letting a semantic detail confer update authority.
   if(processTransitions!==null)continue;
   // A separate typed source scope is authority for re-entry, not physical
   // incident membership. Match all source statements and the anchor itself.
   const checked=[old,previous,next].map(row=>reportMaterialProcess(row,processPolicy));
   if(checked.some(r=>r?.scope!==processScope)||checked[1].stage!==before.stage||checked[2].stage!==after.stage||
      checked[0].stage!==before.stage||!allowedProcessTransition(checked[1],checked[2])||
      !sourceText(previous.title).includes(sourceText(before.text))&&!sourceText(previous.summary).includes(sourceText(before.text))||
      !sourceText(next.title).includes(sourceText(after.text))&&!sourceText(next.summary).includes(sourceText(after.text)))continue;
   const origins=[old,previous,next].map(r=>originOf?.(r));
   if(origins.some(x=>!x||x.relay||!x.key)||origins[0].key===origins[2].key||origins[1].key===origins[2].key)continue;
   if([old,previous,next].some(r=>indexed.has(r.url)))continue;
   qualifier=processScope;eventId='process:'+createHash('sha256').update(qualifier).digest('hex');
  }else{
   const sameId = indexed.get(anchorUrl);
   if(sameId?.size !== 1 || indexed.get(after.url)?.size !== 1 || indexed.get(before.url)?.size !== 1) continue;
   [eventId] = sameId;
   if(!indexed.get(after.url).has(eventId) || !indexed.get(before.url).has(eventId)) continue;
   qualifier = incidentScopes(after,next);
   if(!qualifier || incidentScopes(before,previous) !== qualifier) continue;
  }
  // The exact physical occurrence and typed transition, not a transient
  // registry serial or editorial contribution key, own the first report clock.
  const key = JSON.stringify(['material-scope-v2',qualifier,...semanticKey]);
  const legacyKey=JSON.stringify([eventId,...semanticKey]);
  const oldOperationalKey=semanticKey[0]==='operational-change'?JSON.stringify([eventId,...semanticKey,after.key]):null;
  const legacy=firstOccurrence.get(legacyKey)??firstOccurrence.get(oldOperationalKey);
  if(legacy&&!firstOccurrence.has(key)){firstOccurrence.set(key,{...legacy,key,scopeKey:qualifier,semanticKey});firstOccurrence.delete(legacy.key);}
  const earliest=processScope?earliestProcess(processScope,after.stage):null;
  if(earliest&&(earliest.publishedAt<after.reportedAt||earliest.publishedAt===after.reportedAt&&earliest.url<after.url)){
   const old=firstOccurrence.get(key);
   if(!old||earliest.publishedAt<old.firstReportedAt||earliest.publishedAt===old.firstReportedAt&&earliest.url<old.updateUrl)
    firstOccurrence.set(key,{key,scopeKey:qualifier,semanticKey,firstReportedAt:earliest.publishedAt,observedAt:earliest.firstObservedAt,updateUrl:earliest.url});
   continue;
  }
  const prior = firstOccurrence.get(key);
  if(prior === undefined || after.reportedAt < prior.firstReportedAt ||
    (after.reportedAt===prior.firstReportedAt&&after.url<prior.updateUrl))firstOccurrence.set(key,
   {key,scopeKey:qualifier,semanticKey,firstReportedAt:after.reportedAt,observedAt:next.firstObservedAt,updateUrl:after.url});
  candidates.push({key,anchorUrl,updateUrl:after.url,eventId,firstReportedAt:after.reportedAt,observedAt:next.firstObservedAt,...(processScope?{scopeKind:'process'}:{})});
 }
 // Producer's existing durable earliest-event clock also governs exact
 // cross-cluster process transitions. Physical and procedural authority
 // cannot both assign competing IDs to a report.
 for(const t of processTransitions??[]){
  if(indexed.has(t.anchorUrl)||indexed.has(t.updateUrl))continue;
  const p=firstOccurrence.get(t.key);
  if(!p||t.firstReportedAt<p.firstReportedAt||t.firstReportedAt===p.firstReportedAt&&t.updateUrl<p.updateUrl)
   firstOccurrence.set(t.key,{key:t.key,scopeKey:t.scope,semanticKey:t.semanticKey,firstReportedAt:t.firstReportedAt,observedAt:t.observedAt,updateUrl:t.updateUrl,nativeProof:t.nativeProof});
  candidates.push({key:t.key,anchorUrl:t.anchorUrl,updateUrl:t.updateUrl,eventId:t.eventId,firstReportedAt:t.firstReportedAt,observedAt:t.observedAt,scopeKind:'process',nativeProof:t.nativeProof});
 }
 disclosures.scopedMilestones = firstOccurrence.size;
 for(const row of candidates) {
  if(row.firstReportedAt !== firstOccurrence.get(row.key)?.firstReportedAt || row.updateUrl!==firstOccurrence.get(row.key)?.updateUrl || referenceMs - row.firstReportedAt > updateHours*hour) continue;
  const {key,...receipt} = row;
  out.set(JSON.stringify(receipt),receipt);
 }
 disclosures.qualifiedUpdates = out.size;
 return {verifiedUpdates:[...out.values()],materialEvents:[...firstOccurrence.values()].sort((a,b)=>a.key.localeCompare(b.key)),metrics:disclosures};
}
