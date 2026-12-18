// Exact-report, as-of article evidence. Not a new title/summary or rank input.
import {isCalendarDateKey} from '../../utils/dateKey.js';
import {parseSourcePublicationClock,recomputePastWeekdayDate} from '../../utils/sourcePublicationClock.js';
import {parentIncidentMentions} from './parentIncident.mjs';

export const ARTICLE_WITNESS_SCHEMA=1;
const digest=/^[a-f0-9]{64}$/u;
const validSpan=s=>typeof s==='string'&&s.length>0&&s.length<=280&&!/[<>\r\n]/u.test(s);
export function versionEvidenceKey(report){
 return JSON.stringify([report.url,report.publishedAt,report.firstObservedAt,report.contentHash??null,report.metadataKey??null,report.title,report.summary]);
}
export function eligibleArticleWitnesses(ledger,reports,referenceMs){
 const out=new Map();
 if(!ledger||ledger.version!==ARTICLE_WITNESS_SCHEMA||!Array.isArray(ledger.records)||!Number.isFinite(referenceMs))return out;
 const by=new Map(reports.map(r=>[r.url,r])),seen=new Set(),duplicates=new Set();
 for(const row of ledger.records){
  if(!row||typeof row.url!=='string')continue;
  if(seen.has(row.url))duplicates.add(row.url);
  seen.add(row.url);
  const source=by.get(row.url);
  if(!source||row.reportKey!==versionEvidenceKey(source)||!Number.isFinite(row.observedAt)||
     !Number.isFinite(source.firstObservedAt)||row.observedAt<source.firstObservedAt||row.observedAt>referenceMs||
     !Number.isFinite(row.articlePublishedAt)||row.articlePublishedAt>row.observedAt||
     Math.abs(row.articlePublishedAt-source.publishedAt)>86400000||!digest.test(row.pageSha256??'')||
     !Array.isArray(row.spans)||row.spans.length<1||row.spans.length>4||!row.spans.every(validSpan))continue;
  out.set(row.url,row);
 }
 for(const url of duplicates)out.delete(url);
 return out;
}
export function articleParentMentions(url,witness,policy){
 if(!witness||witness.precision!=='dated-unit')return [];
 const matches=new Map(),facilities=new Set(),units=new Set(),dates=new Set();
 for(const span of witness.spans??[]){
  if(!validSpan(span))continue;
  for(const m of parentIncidentMentions({url,summary:span},policy,{articleSpan:true})){
   if(m.binding!=='explicit-facility')continue;
   facilities.add(m.key);
   if(m.unit)units.add(m.unit);
   if(m.occurrenceDate)dates.add(m.occurrenceDate);
   if(m.dateConflict||facilities.size>1||units.size>1||dates.size>1)return [];
  }
  for(const m of parentIncidentMentions({url,summary:span},policy)){
   if(m.binding!=='explicit-facility'||!m.unit||!m.occurrenceDate)continue;
   const key=JSON.stringify([m.key,m.unit,m.occurrenceDate]);
   if(!matches.has(key))matches.set(key,{...m,field:'article',articleWitness:{url,observedAt:witness.observedAt,pageSha256:witness.pageSha256},occurrenceDateWitness:{...m.occurrenceDateWitness,field:'article'}});
  }
 }
 // A mixed article is not an identity authority for either occurrence.
 return matches.size===1?[...matches.values()]:[];
}
export function bindArticleParentMentions(base,article){
 if(article.length!==1)return base;
 const [scope]=article;
 // Never suppress an explicit conflicting body incident, even when the title
 // would look compatible. A broader locality title is not a facility witness.
 if(base.some(x=>x.siteType!==scope.siteType||x.phenomenon!==scope.phenomenon||
   x.occurrenceDate&&x.occurrenceDate!==scope.occurrenceDate||
   x.unit&&x.unit!==scope.unit||x.binding==='explicit-facility'&&x.key!==scope.key))return base;
 return [scope];
}

// Usable as a source-local candidate at this clock. Does not establish which
// occurrence a report describes; keep it out of the verified anchor registry.
export function eligiblePastWeekdayCandidates(ledger,reports,referenceMs){
 const out=new Map(),repeated=new Set();
 if(ledger?.version!==ARTICLE_WITNESS_SCHEMA||!Array.isArray(ledger.relativeDateRecords)||!Number.isFinite(referenceMs))return out;
 const by=new Map(reports.map(report=>[report.url,report]));
 const clocks=eligiblePublicationClocks(ledger,reports,referenceMs);
 const seen=new Set();
 for(const row of ledger.relativeDateRecords){
  if(!row||typeof row.url!=='string')continue;
  if(seen.has(row.url))repeated.add(row.url);
  seen.add(row.url);
  const report=by.get(row.url);
  const clock=clocks.get(row.url);
  if(!report||!clock||row.sourceTimestamp!==clock.sourceTimestamp||row.pageSha256!==clock.pageSha256||
     row.reportKey!==clock.reportKey||row.observedAt!==clock.observedAt||row.articlePublishedAt!==clock.epochMs||
     row.referenceDay!==clock.localDate||row.dateKey!==recomputePastWeekdayDate(clock,row.matchedText)||
     row.reportKey!==versionEvidenceKey(report)||row.occurrenceBinding!=='unverified'||
     row.confidence!=='inferred'||row.basis!=='past-weekday'||!digest.test(row.pageSha256??'')||
     !digest.test(row.scopeSha256??'')||!Number.isFinite(row.observedAt)||row.observedAt>referenceMs||
     !Number.isFinite(report.firstObservedAt)||row.observedAt<report.firstObservedAt||
     !Number.isFinite(row.articlePublishedAt)||row.articlePublishedAt>row.observedAt||
     Math.abs(row.articlePublishedAt-report.publishedAt)>60000||
     !isCalendarDateKey(row.dateKey)||!isCalendarDateKey(row.referenceDay)||row.dateKey>=row.referenceDay||
     Date.parse(row.referenceDay)-Date.parse(row.dateKey)>7*86400000)continue;
  out.set(row.url,row);
 }
 for(const key of repeated)out.delete(key);
 return out;
}

// A report's clock can be reused only for that exact version and as-of time.
// This is provenance, not permission to attach the clock to an occurrence.
export function eligiblePublicationClocks(ledger,reports,referenceMs){
 const out=new Map(),seen=new Set(),duplicates=new Set();
 if(ledger?.version!==ARTICLE_WITNESS_SCHEMA||!Array.isArray(ledger.publicationClockRecords)||!Number.isFinite(referenceMs))return out;
 const by=new Map(reports.map(r=>[r.url,r]));
 for(const row of ledger.publicationClockRecords){
  if(!row||typeof row.url!=='string')continue;
  if(seen.has(row.url))duplicates.add(row.url);
  seen.add(row.url);
  const report=by.get(row.url),clock=parseSourcePublicationClock(row.sourceTimestamp);
  if(!report||!clock||row.reportKey!==versionEvidenceKey(report)||row.provenance!=='exact-structured-datePublished'||
     !digest.test(row.pageSha256??'')||row.localDate!==clock.localDate||row.offset!==clock.offset||
     row.epochMs!==clock.epochMs||row.articlePublishedAt!==clock.epochMs||
     !Number.isFinite(row.observedAt)||row.observedAt>referenceMs||clock.epochMs>row.observedAt||
     !Number.isFinite(report.firstObservedAt)||row.observedAt<report.firstObservedAt||
     !Number.isFinite(report.publishedAt)||Math.abs(clock.epochMs-report.publishedAt)>60000)continue;
  out.set(row.url,row);
 }
 for(const url of duplicates)out.delete(url);
 return out;
}
