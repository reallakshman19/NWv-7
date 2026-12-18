// Direct publisher RSS/Atom is a distinct evidence lane. It can carry
// content omitted from the compact reader snapshot, never an age/rank vote.
import {reportMaterialProcess} from '../../src/services/newsIntelligence/materialProcessScope.mjs';
import {nativeEntryDigest} from './feed-byte-custody.mjs';
import {canonicalReportUrl} from '../insight-story-first/ledger.mjs';
import {articleParentMentions,versionEvidenceKey} from '../../src/services/newsIntelligence/articleWitnesses.mjs';
import {parentIncidentMentions} from '../../src/services/newsIntelligence/parentIncident.mjs';
import {publicPublisherUrl,samePublisherResource,reportPublisherTarget,publisherFamily} from './publisher-route.mjs';
const instant=x=>Number.isSafeInteger(x)&&x>0;
const sha=/^[a-f0-9]{64}$/u;
const key=s=>JSON.stringify([s.key,s.unit,s.occurrenceDate]);
function configuredFeeds(config){
 const map=new Map();
 for(const f of Object.values(config?.slots??{}).flat()){
  if(typeof f.url!=='string'||!f.sourceGroup||f.sourceGroup==='google_news')continue;
  if(map.has(f.url)&&map.get(f.url)!==f.sourceGroup){map.set(f.url,null);continue;}
  map.set(f.url,f.sourceGroup);
 }
 return map;
}
function route(r,feeds,hosts,report){
 if(feeds.get(r.feedUrl)!==r.sourceGroup||r.sourceGroup!==report.sourceGroup||!report.acquisitionFeedUrls?.includes(r.feedUrl))return false;
 try{
  const a=new URL(r.feedUrl),b=new URL(r.resolvedUrl),roster=new Set([a.hostname,b.hostname]);
  const f=publicPublisherUrl(a.href,roster),g=publicPublisherUrl(b.href,roster);
  if(!samePublisherResource(f,g)||a.hostname==='news.google.com')return false;
  const articleHosts=new Set(hosts);
  const itemHost=new URL(r.url).hostname,reportHost=new URL(report.originalUrl??report.url).hostname;
  // The approved direct feed is its own publisher authority. Off-domain
  // article links require the already configured article roster.
  if(publisherFamily(itemHost)===publisherFamily(a.hostname)&&publisherFamily(reportHost)===publisherFamily(a.hostname)){
   articleHosts.add(itemHost);articleHosts.add(reportHost);
   articleHosts.add(new URL(report.url).hostname);
  }
  const u=publicPublisherUrl(r.url,articleHosts),target=reportPublisherTarget(report,articleHosts);
  return samePublisherResource(u,target);
 }catch{return false;}
}
export function bindFeedIncidentEvidence({batch,prior=[],reports,sourceReferenceMs,decisionAt,feedConfig,sourcePolicy,mentionPolicy}){
 const by=new Map(reports.map(r=>[r.url,r])),hosts=new Set(sourcePolicy.articleEvidenceHosts),feeds=configuredFeeds(feedConfig),decisions=[],out=new Map(),rawByUrl=new Map();
 const rows=batch?.version===2&&batch.sourceReferenceMs===sourceReferenceMs&&Array.isArray(batch.records)?batch.records:[];
 let versionBound=0;const verifiedVersions=[];
 // Retained receipt must refer to its actual acquisition, not be re-dated.
 for(const r of [...prior,...rows]){
  const url=canonicalReportUrl(r.url),report=by.get(url);
  const reject=reason=>decisions.push({url,feedUrl:r.feedUrl,reason});
  if(r.custodyVersion!==2||r.entryDigest!==nativeEntryDigest(r)){reject('native-byte-custody-unverified');continue;}
  if(!report||!route(r,feeds,hosts,report)) {reject('source-route-unverified');continue;}
  if(!instant(r.publishedAt)||!instant(r.observedAt)||r.publishedAt!==report.publishedAt||r.publishedAt>r.observedAt||
   r.observedAt<report.firstObservedAt||r.observedAt>decisionAt||!sha.test(r.feedSha256??'')||
   r.title!==report.title||r.summary!==report.summary||r.reportKey&&r.reportKey!==versionEvidenceKey(report)){
   reject('source-version-or-clock');continue;
  }
  const process=reportMaterialProcess({title:r.title,summary:r.text},{...sourcePolicy.materialProcessPolicy,mentionPolicy});
  versionBound++;verifiedVersions.push({url,sourceGroup:r.sourceGroup,feedUrl:r.feedUrl,observedAt:r.observedAt,entryDigest:r.entryDigest,feedSha256:r.feedSha256,reportKey:versionEvidenceKey(report),...(process?{processScope:process.scope,processStage:process.stage}:{})});
  if(!r.incidentCandidate){reject('verified-non-incident');continue;}
  // Preserve the complete bounded source text. Never take a short prefix of
  // a mixed article and promote it.
  if(!['content','summary'].includes(r.field)||typeof r.text!=='string'||r.text.length>6000||!r.text.trim()){
   reject('unbounded-feed-content');continue;
  }
  const all=parentIncidentMentions({url,title:r.title,summary:r.text},mentionPolicy,{allClauses:true});
  const explicit=all.filter(s=>s.binding==='explicit-facility');
  if(!explicit.length){reject('no-explicit-facility');continue;}
  if(explicit.some(s=>s.dateConflict)||new Set(explicit.map(s=>s.key)).size>1||
   new Set(explicit.map(s=>s.unit).filter(Boolean)).size>1||new Set(explicit.flatMap(s=>[s.occurrenceDate?.slice(5),s.reportedMonthDay]).filter(Boolean)).size>1||
   new Set(explicit.map(s=>s.occurrenceDate).filter(Boolean)).size>1){reject('competing-incidents');continue;}
  const exact=explicit.filter(s=>s.unit&&s.occurrenceDate&&s.span.length<=280&&s.field==='lead'&&Date.parse(s.occurrenceDate+'T00:00:00Z')<=r.publishedAt);
  if(!exact.length||new Set(exact.map(key)).size!==1){reject('facility-only');continue;}
  const witness={url,reportKey:versionEvidenceKey(report),observedAt:r.observedAt,articlePublishedAt:r.publishedAt,
   pageSha256:r.feedSha256,entryDigest:r.entryDigest,precision:'dated-unit',sourceKind:'publisher-feed',feedUrl:r.feedUrl,spans:[exact[0].span]};
  if(articleParentMentions(url,witness,mentionPolicy).length!==1){reject('scope-unverified');continue;}
  if(!rawByUrl.has(url))rawByUrl.set(url,[]);
  rawByUrl.get(url).push({...r,reportKey:witness.reportKey});
  if(!out.has(url))out.set(url,[]);
  out.get(url).push(witness);
  reject('admitted');
 }
 const witnesses=[],retained=[];
 for(const [url,items] of out){
  const scopes=new Set(items.flatMap(w=>articleParentMentions(url,w,mentionPolicy).map(key)));
  if(scopes.size!==1){decisions.push({url,reason:'competing-feed-versions'});continue;}
  const chosen=items.sort((a,b)=>a.observedAt-b.observedAt||a.feedUrl.localeCompare(b.feedUrl))[0];
  witnesses.push(chosen);
  retained.push(rawByUrl.get(url).find(r=>r.feedUrl===chosen.feedUrl&&r.observedAt===chosen.observedAt));
 }
 return {witnesses,retained,decisions,verifiedVersions,metrics:{received:rows.length,prior:prior.length,versionBound,admitted:witnesses.length,...(batch?.metrics?{byteCustody:batch.metrics}:{}),...(batch?.warning?{warning:batch.warning}:{})}};
}
export function reconcileSourceWitnesses(article,feed,mentionPolicy){
 const records=new Map(article.map(r=>[r.url,r])),conflicts=[];
 for(const r of feed){
  const own=records.get(r.url);
  if(!own){records.set(r.url,r);continue;}
  const a=articleParentMentions(r.url,own,mentionPolicy),b=articleParentMentions(r.url,r,mentionPolicy);
  if(a.length!==1||b.length!==1||key(a[0])!==key(b[0])){records.delete(r.url);conflicts.push(r.url);}
 }
 return {records:[...records.values()].sort((a,b)=>a.url.localeCompare(b.url)),conflicts};
}
