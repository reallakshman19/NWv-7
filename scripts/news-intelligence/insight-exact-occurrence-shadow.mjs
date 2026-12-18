// Preview only: derive exact, as-of records for a separate attachment lane.
// Neither an existing issue group nor a normalized headline is an incident ID.
import {createHash} from 'node:crypto';
import {incidentSiteAliases,parentIncidentMentions} from '../../src/services/newsIntelligence/parentIncident.mjs';
import {versionEvidenceKey} from '../../src/services/newsIntelligence/articleWitnesses.mjs';
import {projectExactIncidentAttachments} from '../../src/services/newsIntelligence/exactIncidentAttachment.mjs';

const digest=s=>createHash('sha256').update(s).digest('hex');
const normalized=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').trim();
const supportedOrigin=e=>e&&!e.relay&&['explicit-credit','agency-publisher'].includes(e.kind)&&/^[a-z][a-z0-9_-]+$/u.test(e.agency??'')?'wire:'+e.agency:null;

function scoped(report,policy,referenceMs){
 if(!report||typeof report.url!=='string'||!Number.isFinite(report.publishedAt)||!Number.isFinite(report.firstObservedAt)||
  report.publishedAt<=0||report.publishedAt>report.firstObservedAt||report.firstObservedAt>referenceMs)return {reason:'no-as-of-version'};
 const occurrences=parentIncidentMentions(report,policy);
 if(occurrences.some(o=>o.dateConflict))return {reason:'conflicting-source-scopes'};
 const bodies=occurrences.filter(o=>o.field!=='title'&&o.binding==='explicit-facility');
 if(!bodies.length)return {reason:'no-explicit-facility'};
 const dated=bodies.filter(o=>o.unit&&o.occurrenceDate&&o.occurrenceDateWitness?.field==='lead'&&o.occurrenceDateWitness.url===report.url);
 const distinct=new Map(dated.map(o=>[JSON.stringify([o.key,o.unit,o.occurrenceDate]),o]));
 if(distinct.size!==1)return {reason:distinct.size?'conflicting-source-scopes':'no-exact-unit-date'};
 const [scope]=distinct.values();
 if(bodies.some(o=>o.key!==scope.key||o.unit&&o.unit!==scope.unit||
   o.reportedMonthDay&&o.reportedMonthDay!==scope.occurrenceDate.slice(5)))return {reason:'conflicting-source-scopes'};
 // Require a dated source-local site-in-locality assertion, not a title city,
 // geolocation guessed from a URL, or a fact copied across a syndicated item.
 const aliases=incidentSiteAliases(report,policy).filter(a=>a.facilityKey===scope.key&&a.unit===scope.unit&&a.occurrenceDate===scope.occurrenceDate);
 const localities=new Set(aliases.map(a=>a.locality));
 if(localities.size!==1)return {reason:'no-unique-source-locality'};
 const [locality]=localities,facilityId=JSON.stringify([scope.siteType,scope.site,locality]);
 const occurrenceKey=digest(JSON.stringify([facilityId,scope.unit,scope.occurrenceDate,scope.phenomenon]));
 return {claim:{reportId:report.url,occurrenceKey,facilityId,unitId:scope.unit,occurrenceDate:scope.occurrenceDate,
  incidentType:scope.phenomenon,observedAt:report.firstObservedAt,sourceVersion:digest(versionEvidenceKey(report)),
  asOfStatus:'verified',role:scope.role},copyId:digest(normalized(scope.span))};
}

export function auditExactOccurrenceAttachments({registry,reports,trackedUrls,referenceMs,policy,originEvidence=()=>null}){
 const indexed=new Map(),wanted=new Set(trackedUrls),authority=[],claimRows=[],scopeDecisions=[];
 for(const r of reports){
  if(indexed.has(r.url))throw Error('Exact occurrence audit requires unique as-of report versions');
  indexed.set(r.url,r);
 }
 const memo=new Map();
 const check=url=>{if(!memo.has(url))memo.set(url,scoped(indexed.get(url),policy,referenceMs));return memo.get(url);};
 const seedUrls=new Set();
 for(const incident of registry?.active??[]){
  const active=new Set(incident.anchorUrls??[]);
  const byKey=new Map();
  for(const url of new Set(incident.verifiedAnchorUrls??[])){
   if(!active.has(url))continue;
   const result=check(url);
   if(!result.claim)continue;
   if(!byKey.has(result.claim.occurrenceKey))byKey.set(result.claim.occurrenceKey,[]);
   byKey.get(result.claim.occurrenceKey).push(result);
  }
  // If supported anchors have two explicit occurrence keys, this seed
  // cannot become an authority for either key in the separate lane.
  if(byKey.size!==1)continue;
  const [rows]=byKey.values(),evidence=[];
  for(const item of rows){
   const originId=supportedOrigin(originEvidence(indexed.get(item.claim.reportId)));
   if(!originId)continue;
   evidence.push({kind:'reporting',originId,copyId:item.copyId,observedAt:item.claim.observedAt});
  }
  if(!evidence.some((e,i)=>evidence.slice(i+1).some(x=>x.originId!==e.originId&&x.copyId!==e.copyId)))continue;
  const {occurrenceKey,facilityId,unitId,occurrenceDate,incidentType}=rows[0].claim;
  authority.push({occurrenceKey,facilityId,unitId,occurrenceDate,incidentType,incidentId:incident.id,verified:true,
   verifiedAt:Math.max(...evidence.map(x=>x.observedAt)),evidence});
  for(const r of rows)seedUrls.add(r.claim.reportId);
 }
 for(const url of [...wanted].sort()){
  const r=check(url);
  scopeDecisions.push({reportId:url,reason:seedUrls.has(url)?'already-authority':r.claim?'exact-source-scope':r.reason});
  if(r.claim&&!seedUrls.has(url))claimRows.push(r.claim);
 }
 const projected=projectExactIncidentAttachments({authority,claims:claimRows,referenceMs});
 const reasonCounts=Object.fromEntries([...new Set(scopeDecisions.map(x=>x.reason))].sort().map(r=>[r,scopeDecisions.filter(x=>x.reason===r).length]));
 return {mode:'exact-attachment-shadow',trackedReports:wanted.size,qualifiedAuthorities:authority.length,exactNonSeedClaims:claimRows.length,
  reasonCounts,scopeDecisions,...projected};
}
