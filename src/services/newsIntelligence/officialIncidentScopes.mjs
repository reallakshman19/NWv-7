// A dated official source can corroborate a report's own month/day, unit and
// locality. It cannot supply a missing facility/unit/date or add a rank vote.
import {parentIncidentMentions} from './parentIncident.mjs';
import {versionEvidenceKey} from './articleWitnesses.mjs';
const instant=t=>Number.isSafeInteger(t)&&t>0;
const hash=/^[a-f0-9]{64}$/u;
const scopeKey=s=>JSON.stringify([s.key,s.unit,s.occurrenceDate]);
const localityPattern=/\b(?:near|in|within|at)\s+([\p{Lu}][\p{L}'’-]*(?:[ -][\p{Lu}][\p{L}'’-]*){0,2})(?=\s*,|\s+(?:on|following|after|near|in|within|at)\b|[.!?]|$)/gu;
export function sourceScopeLocalities(span,scope){
 return [...new Set([...String(span??'').matchAll(localityPattern)].map(m=>m[1].normalize('NFKC').toLowerCase()).filter(s=>s!==scope.site&&!s.includes(scope.site+' ')))].sort();
}
export function eligibleOfficialReportScopes({reports,receipts,referenceMs,policy,sourcePolicy}){
 const authority=[];
 if(!instant(referenceMs)||!Number.isFinite(sourcePolicy?.retainedRankedCaptureHours)||!Array.isArray(sourcePolicy.officialReleaseHosts))return new Map();
 const seen=new Map();
 for(const r of receipts??[])seen.set(r?.documentId,(seen.get(r?.documentId)??0)+1);
 for(const r of receipts??[]){
  let u;try{u=new URL(r.url);}catch{continue;}
  if(u.protocol!=='https:'||u.username||u.password||u.port||!sourcePolicy.officialReleaseHosts.includes(u.hostname)||
   seen.get(r.documentId)!==1||r.documentId!=='pib:'+u.searchParams.get('PRID')||!sourcePolicy.officialReleaseIssuers?.includes(r.issuer)||
   !hash.test(r.pageSha256??'')||!instant(r.publishedAt)||!instant(r.observedAt)||r.publishedAt>r.observedAt||r.observedAt>referenceMs||
   !Array.isArray(r.spans)||r.spans.length!==1||typeof r.spans[0]!=='string'||r.spans[0].length>280)continue;
  const f=parentIncidentMentions({url:r.url,summary:r.spans[0]},policy,{articleSpan:true});
  if(f.length!==1||f[0].binding!=='explicit-facility'||!f[0].unit||!f[0].occurrenceDate||f[0].dateConflict)continue;
  const [scope]=f; const day=Date.parse(scope.occurrenceDate+'T00:00:00Z');
  if(!instant(day)||day>r.publishedAt)continue;
  authority.push({scope,receipt:r,day,localities:sourceScopeLocalities(scope.span,scope)});
 }
 const out=new Map();
 for(const report of reports){
  if(!instant(report.publishedAt)||!instant(report.firstObservedAt)||report.publishedAt>report.firstObservedAt||report.firstObservedAt>referenceMs)continue;
  if(String(report.summary??'').length>4000)continue;
  const all=parentIncidentMentions(report,policy,{allClauses:true}), explicit=all.filter(s=>s.binding==='explicit-facility');
  if(explicit.length!==1||all.some(s=>s.dateConflict))continue;
  const [s]=explicit;
  if(!s.unit||(!s.occurrenceDate&&!s.reportedMonthDay)||s.field!=='lead'||s.occurrenceDate)continue;
  // A title naming the broader region is not a competing facility; a second
  // explicit facility or mechanism/date/unit conflict is.
  if(all.some(x=>x.field!=='title'&&x.key!==s.key||x.siteType!==s.siteType||x.phenomenon!==s.phenomenon||x.unit&&x.unit!==s.unit||
   x.occurrenceDate&&x.occurrenceDate.slice(5)!==s.reportedMonthDay||x.reportedMonthDay&&x.reportedMonthDay!==s.reportedMonthDay))continue;
  const locality=sourceScopeLocalities(s.span,s);
  const matches=authority.filter(a=>s.key===a.scope.key&&s.unit===a.scope.unit&&s.reportedMonthDay===a.scope.occurrenceDate.slice(5)&&
   report.publishedAt>=a.day&&report.publishedAt-a.day<=sourcePolicy.retainedRankedCaptureHours*3600000&&locality.some(x=>a.localities.includes(x)));
  if(new Set(matches.map(m=>scopeKey(m.scope))).size!==1)continue;
  const chosen=matches.sort((a,b)=>a.receipt.observedAt-b.receipt.observedAt||a.receipt.documentId.localeCompare(b.receipt.documentId))[0];
  out.set(report.url,{...s,occurrenceDate:chosen.scope.occurrenceDate,occurrenceDateWitness:{field:'official-corroborated-native-month-day',url:report.url,reportKey:versionEvidenceKey(report),span:s.span,
    officialUrl:chosen.receipt.url,officialDocumentId:chosen.receipt.documentId,officialSha256:chosen.receipt.pageSha256,observedAt:chosen.receipt.observedAt}});
 }
 return out;
}
