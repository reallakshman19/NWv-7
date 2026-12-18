// Private prospective audit. Treat current page bytes as newly observed,
// never as evidence available to the archived edition.
import {articleParentMentions} from '../../src/services/newsIntelligence/articleWitnesses.mjs';
import {readProspectiveClockReceipt} from './prospective-source-clocks.mjs';
import {inferPastIncidentWeekday} from '../../src/utils/dateExtractor.js';
import {incidentSiteAliases,parentIncidentMentions} from '../../src/services/newsIntelligence/parentIncident.mjs';
import {projectExactIncidentAttachments} from '../../src/services/newsIntelligence/exactIncidentAttachment.mjs';
import {projectInsightFreshness} from '../../src/services/newsIntelligence/insightFreshness.mjs';

const anchorUrls=row=>[row.anchorUrl,...(row.rankAnchors??[]).map(a=>a.url)].filter(u=>typeof u==='string'&&u);
const resolved=(row,poolById)=>poolById.get(row.id)??row;
export function visibleRankAnchorUrls(stories,pool=[]){
 const byId=new Map(pool.map(r=>[r.id,r]));
 const rows=[...stories,...stories.flatMap(r=>r.alternateBriefings??[])];
 return [...new Set([...stories.map(r=>resolved(r,byId).anchorUrl).filter(Boolean),
  ...rows.flatMap(r=>anchorUrls(resolved(r,byId)))])];
}

export function promoteScopedWeekdayWitness(witness,clocks,policy){
 let admitted=witness;
 if(witness.precision==='facility-only'){
  const scopedSpans=[];
  for(const span of witness.spans){
   const first=inferPastIncidentWeekday(span,clocks.firstPublished);
   const revised=inferPastIncidentWeekday(span,clocks.lastModified);
   if(!first||first.dateKey!==revised?.dateKey||first.matchedText!==revised.matchedText)continue;
   const phrase=first.matchedText.split(/\s+/u).join('\\s+');
   const pattern=new RegExp('\\b'+phrase+'\\b','giu');
   if([...span.matchAll(pattern)].length===1)scopedSpans.push(span.replace(pattern,'on '+first.dateKey));
  }
  if(scopedSpans.length){
   const derived={...witness,precision:'dated-unit',spans:scopedSpans,originalSpans:witness.spans,dateBasis:'source-local-weekday-corroborated'};
   if(articleParentMentions(witness.url,derived,policy).length===1)admitted=derived;
  }
 }
 return admitted;
}

function exactClaim({report,witness,clocks,policy,authority}){
 const admitted=promoteScopedWeekdayWitness(witness,clocks,policy),dateBasis=admitted.dateBasis??'explicit-calendar-date';
 const [scope]=articleParentMentions(report.url,admitted,policy);
 if(!scope)return {reason:'no-exact-captured-unit-date'};
 const base=parentIncidentMentions(report,policy);
 if(base.some(x=>x.dateConflict||x.unit&&x.unit!==scope.unit||
  x.occurrenceDate&&x.occurrenceDate!==scope.occurrenceDate||
  x.reportedMonthDay&&x.reportedMonthDay!==scope.occurrenceDate.slice(5)||
  x.binding==='explicit-facility'&&x.key!==scope.key))return {reason:'archived-scope-conflict'};
 // A city guessed from a headline/URL is not a site alias. Authority from
 // the existing domain adapter and the article must agree on the full scope.
 const localities=new Set(admitted.spans.flatMap(summary=>incidentSiteAliases({url:report.url,summary},policy))
  .filter(a=>a.facilityKey===scope.key&&a.unit===scope.unit&&a.occurrenceDate===scope.occurrenceDate).map(a=>a.locality));
 if(localities.size!==1)return {reason:'no-unique-captured-locality'};
 const [locality]=localities;
 const namespace=scope.siteType==='mine'?'coal-mine':scope.siteType;
 const facilityId=`${namespace}:${locality}:${scope.site}`;
 const matches=authority.filter(a=>a.facilityId===facilityId&&a.unitId===`no-${scope.unit}`&&
  a.occurrenceDate===scope.occurrenceDate&&a.incidentType===scope.phenomenon);
 if(matches.length!==1)return {reason:matches.length?'competing-authority':'no-matching-authority'};
 const {occurrenceKey,unitId,occurrenceDate,incidentType}=matches[0];
 return {claim:{reportId:report.url,occurrenceKey,facilityId,unitId,occurrenceDate,incidentType,
  sourceVersion:witness.pageSha256,observedAt:witness.observedAt,role:scope.role,asOfStatus:'verified'},dateBasis};
}

export function analyzeProspectiveRankedCapture({pinned,reports,witnesses,policy,authority,rankLedger,observedAt,limit=10}){
 const cutoff=pinned.manifest.referenceMs;
 if(!Number.isSafeInteger(observedAt)||observedAt<=cutoff)throw Error('Prospective capture clock must follow pinned edition');
 const versions=new Map();
 for(const report of reports){
  if(versions.has(report.url))throw Error('Expected unique as-of report versions');
  versions.set(report.url,report);
 }
 const selected=visibleRankAnchorUrls(pinned.manifest.stories,pinned.pool.stories);
 const perUrl=new Map(),claims=[],decisions=[];
 for(const witness of witnesses.records??[]){
  if(perUrl.has(witness.url))perUrl.set(witness.url,null);
  else perUrl.set(witness.url,witness);
 }
 const prospectiveAuthority=authority.filter(a=>a.verifiedAt>cutoff&&a.verifiedAt<=observedAt&&
  a.evidence?.every(e=>e.observedAt>cutoff&&e.observedAt<=a.verifiedAt));
 for(const url of selected){
  const report=versions.get(url),witness=perUrl.get(url);
  const status=witnesses.diagnostics?.find(x=>x.url===url)?.status;
  if(!witness){decisions.push({url,reason:perUrl.has(url)?'ambiguous-captured-version':
   status??(report?'not-captured':'no-archived-version')});continue;}
  const clocks=readProspectiveClockReceipt(witness,report,cutoff,observedAt);
  if(!clocks?.bound){decisions.push({url,reason:clocks?.reason??'no-exact-source-version-clock'});continue;}
  const {claim,reason,dateBasis}=exactClaim({report,witness,clocks,policy,authority:prospectiveAuthority});
  if(claim)claims.push(claim);
  decisions.push({url,reason:claim?'automatically-scoped':reason,clockBasis:clocks.reason,...(dateBasis?{dateBasis}:{})});
 }
 const checked=projectExactIncidentAttachments({authority:prospectiveAuthority,claims,referenceMs:observedAt});
 const events=new Map(checked.attachments.map(a=>[a.reportId,a.incidentId]));
 const originalKeys=new Set(pinned.pool.stories.map(r=>r.issueGroup||r.id)),eligibleEvents=new Map();
 const poolById=new Map(pinned.pool.stories.map(r=>[r.id,r]));
 for(const row of pinned.manifest.stories){
  const anchors=anchorUrls(resolved(row,poolById)),event=events.get(anchors[0]);
  if(event&&!originalKeys.has(event)&&anchors.every(u=>events.get(u)===event))
   eligibleEvents.set(event,(eligibleEvents.get(event)??0)+1);
 }
 const visibleSet=new Set(pinned.manifest.stories.flatMap(row=>anchorUrls(resolved(row,poolById))));
 const stateByUrl=new Map(decisions.map(r=>[r.url,r.reason]));
 const visibleLeadCoverage=pinned.manifest.stories.map((row,i)=>{
  const urls=[...new Set(anchorUrls(resolved(row,poolById)))];
  const ids=new Set(urls.map(u=>events.get(u)));
  return {slot:i+1,leadId:row.id,required:urls.length,verified:urls.filter(u=>events.has(u)).length,
   fullyWitnessed:urls.length>0&&ids.size===1&&!ids.has(undefined),
   results:urls.map(url=>({url,reason:stateByUrl.get(url)??'not-checked'}))};
 });
 const covered=new Map();
 const ranked=pinned.pool.stories.map(row=>{
  const anchors=anchorUrls(resolved(row,poolById)),event=events.get(anchors[0]);
  if((eligibleEvents.get(event)??0)<2||!anchors.every(u=>events.get(u)===event))return row;
  if(!covered.has(event))covered.set(event,[]);
  covered.get(event).push(row.id);
  return {...row,issueGroup:event,eventId:event,episodeId:event,episodeStatus:'source-supported'};
 });
 // No automatic freshness renewal. Capture time, daily coverage and a
 // fresh copy are not evidence of a changed event. Run the normal selector
 // only if two visible leads have exact support for the same occurrence.
 const project=list=>projectInsightFreshness({ranked:list,rankLedger,referenceMs:observedAt,verifiedUpdates:[],limit});
 const rankedProjection=covered.size?project(ranked):null;
 const sameClockBaseline=covered.size?project(pinned.pool.stories):null;
 return {mode:'automatic-prospective-ranked-audit',published:false,pinnedManifestSha256:pinned.manifestSha256,observedAt,
  archivedBriefings:pinned.pool.stories.length,requestedAnchors:selected.length,qualifiedAuthorities:prospectiveAuthority.length,
  capturedWitnesses:[...perUrl.values()].filter(Boolean).length,claims:claims.length,attachments:checked.attachments,decisions,attachmentDecisions:checked.decisions,
  fullyWitnessedVisibleByOccurrence:[...eligibleEvents],foldedBriefingIds:[...covered],visibleLeadCoverage,
  verifiedAlternateAnchors:checked.attachments.filter(a=>!visibleSet.has(a.reportId)).length,
  captureClockDecisions:witnesses.versionClockDecisions??[],
  baselineCardIds:pinned.manifest.stories.map(r=>r.id),
  sameClockControlIds:sameClockBaseline?.stories.map(r=>r.id)??null,
  projectedCardIds:rankedProjection?.stories.map(r=>r.id)??pinned.manifest.stories.map(r=>r.id),
  rankingReplayed:Boolean(rankedProjection)};
}
// Split by publisher family, not by report count alone: one origin must
// remain in one worker so its request cap and throttle state do not reset.
export function partitionProspectiveCaptureReports(reports,maxWorkers=3){
 const families=new Map();
 for(const report of reports){
  const host=new URL(report.url).hostname.replace(/^www\./u,'');
  if(!families.has(host))families.set(host,[]);
  families.get(host).push(report);
 }
 const batches=Array.from({length:maxWorkers},()=>[]);
 for(const group of families.values()){
  const batch=batches.reduce((a,b)=>b.length<a.length?b:a,batches[0]);
  batch.push(...group);
 }
 return batches.filter(b=>b.length);
}

export async function captureProspectiveRankedEvidence({pinned,reports,policy,authority,rankLedger,allowedHosts,limit,now=Date.now,capture}){
 if(!Array.isArray(allowedHosts)||!allowedHosts.length)throw Error('An explicit public publisher allowlist is required');
 const tracked=visibleRankAnchorUrls(pinned.manifest.stories,pinned.pool.stories),byUrl=new Map(reports.map(r=>[r.url,r]));
 const hosts=new Set(allowedHosts);
 const allowed=url=>{try{return hosts.has(new URL(url).hostname);}catch{return false;}};
 const eligible=tracked.filter(allowed).map(u=>byUrl.get(u)).filter(Boolean);
 const candidates=eligible.slice(0,40);
 const excluded=tracked.filter(u=>byUrl.has(u)&&!allowed(u)).map(url=>({url,status:'publisher-not-allowed'}));
 const overBudget=eligible.slice(40).map(r=>({url:r.url,status:'capture-budget-excluded'}));
 const fetchWitnesses=capture??(await import('./article-witness-capture.mjs')).captureArticleWitnesses;
 const batches=partitionProspectiveCaptureReports(candidates);
 const captured=await Promise.all(batches.map(batch=>fetchWitnesses({
  reports:batch,allowedHosts,policy,now,prospectiveClocks:true
 })));
 const witnesses=Object.fromEntries(['records','diagnostics','versionClockDecisions']
  .map(k=>[k,captured.flatMap(result=>result[k]??[])]));
 const auditWitnesses={...witnesses,diagnostics:[...(witnesses.diagnostics??[]),...excluded,...overBudget]};
 return {...analyzeProspectiveRankedCapture({pinned,reports,witnesses:auditWitnesses,policy,authority,rankLedger,observedAt:now(),limit}),
  captureCandidates:candidates.length,maxCaptureCandidates:40,captureWorkers:batches.length};
}
