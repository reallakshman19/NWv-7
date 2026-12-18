// Private prospective audit. Treat current page bytes as newly observed,
// never as evidence available to the archived edition.
import {createHash} from 'node:crypto';
import {articleParentMentions,eligibleArticleWitnesses,eligiblePastWeekdayCandidates,eligiblePublicationClocks,versionEvidenceKey} from '../../src/services/newsIntelligence/articleWitnesses.mjs';
import {inferPastIncidentWeekday} from '../../src/utils/dateExtractor.js';
import {incidentSiteAliases,parentIncidentMentions} from '../../src/services/newsIntelligence/parentIncident.mjs';
import {projectExactIncidentAttachments} from '../../src/services/newsIntelligence/exactIncidentAttachment.mjs';
import {projectInsightFreshness} from '../../src/services/newsIntelligence/insightFreshness.mjs';

const anchorUrls=row=>[row.anchorUrl,...(row.rankAnchors??[]).map(a=>a.url)].filter(u=>typeof u==='string'&&u);
const digest=text=>createHash('sha256').update(text).digest('hex');
const resolved=(row,poolById)=>poolById.get(row.id)??row;
export function visibleRankAnchorUrls(stories,pool=[]){
 const byId=new Map(pool.map(r=>[r.id,r]));
 const rows=[...stories,...stories.flatMap(r=>r.alternateBriefings??[])];
 return [...new Set([...stories.map(r=>resolved(r,byId).anchorUrl).filter(Boolean),
  ...rows.flatMap(r=>anchorUrls(resolved(r,byId)))])];
}

function exactClaim({report,witness,relative,policy,authority}){
 let admitted=witness,dateBasis='explicit-calendar-date';
 if(witness.precision==='facility-only'&&relative&&relative.pageSha256===witness.pageSha256&&relative.observedAt===witness.observedAt){
  const original=witness.spans.filter(s=>digest(s)===relative.scopeSha256);
  const phrase=relative.matchedText.split(/\s+/u).join('\\s+');
  const pattern=new RegExp('\\b'+phrase+'\\b','giu');
  const inferred=original.length===1?inferPastIncidentWeekday(original[0],relative.sourceTimestamp):null;
  if(inferred?.dateKey===relative.dateKey&&inferred.matchedText===relative.matchedText&&[...original[0].matchAll(pattern)].length===1){
   admitted={...witness,precision:'dated-unit',spans:[original[0].replace(pattern,'on '+relative.dateKey)]};
   dateBasis='source-local-weekday-corroborated';
  }
 }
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
 const clocks=eligiblePublicationClocks(witnesses,reports,observedAt);
 const byUrl=eligibleArticleWitnesses(witnesses,reports,observedAt),
  relative=eligiblePastWeekdayCandidates(witnesses,reports,observedAt),claims=[],decisions=[];
 const prospectiveAuthority=authority.filter(a=>a.verifiedAt>cutoff&&a.verifiedAt<=observedAt&&
  a.evidence?.every(e=>e.observedAt>cutoff&&e.observedAt<=a.verifiedAt));
 for(const url of selected){
  const report=versions.get(url),witness=byUrl.get(url),clock=clocks.get(url);
  const status=witnesses.diagnostics?.find(x=>x.url===url)?.status;
  const linked=report&&report.firstObservedAt<=cutoff&&witness&&witness.observedAt>cutoff&&clock&&
   clock.observedAt===witness.observedAt&&clock.articlePublishedAt===witness.articlePublishedAt&&
   clock.pageSha256===witness.pageSha256&&clock.reportKey===versionEvidenceKey(report)&&
   clock.provenance==='exact-structured-datePublished'&&Math.abs(clock.articlePublishedAt-report.publishedAt)<=60_000;
  if(!linked){decisions.push({url,reason:witness?'no-exact-source-version-clock':status??(report?'not-captured':'no-archived-version')});continue;}
  const {claim,reason,dateBasis}=exactClaim({report,witness,relative:relative.get(url),policy,authority:prospectiveAuthority});
  if(claim)claims.push(claim);
  decisions.push({url,reason:claim?'automatically-scoped':reason,...(dateBasis?{dateBasis}:{})});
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
  capturedWitnesses:byUrl.size,claims:claims.length,attachments:checked.attachments,decisions,attachmentDecisions:checked.decisions,
  fullyWitnessedVisibleByOccurrence:[...eligibleEvents],foldedBriefingIds:[...covered],
  baselineCardIds:pinned.manifest.stories.map(r=>r.id),
  sameClockControlIds:sameClockBaseline?.stories.map(r=>r.id)??null,
  projectedCardIds:rankedProjection?.stories.map(r=>r.id)??pinned.manifest.stories.map(r=>r.id),
  rankingReplayed:Boolean(rankedProjection)};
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
 const witnesses=await fetchWitnesses({reports:candidates,allowedHosts,policy,now});
 const auditWitnesses={...witnesses,diagnostics:[...(witnesses.diagnostics??[]),...excluded,...overBudget]};
 return {...analyzeProspectiveRankedCapture({pinned,reports,witnesses:auditWitnesses,policy,authority,rankLedger,observedAt:now(),limit}),
  captureCandidates:candidates.length,maxCaptureCandidates:40};
}
