// Bounded, read-only public acquisition. No scripts/resources executed,
// credentials, unapproved redirects, paywall workarounds, or raw article bodies persisted.
import {createHash} from 'node:crypto';
import {JSDOM} from 'jsdom';
import {ARTICLE_WITNESS_SCHEMA,articleParentMentions,versionEvidenceKey} from '../../src/services/newsIntelligence/articleWitnesses.mjs';
import {parseSourcePublicationClock} from '../../src/utils/sourcePublicationClock.js';
import {inferPastIncidentWeekday} from '../../src/utils/dateExtractor.js';
import {classifySourceClocks} from './prospective-source-clocks.mjs';
import {parentIncidentMentions} from '../../src/services/newsIntelligence/parentIncident.mjs';
import {publicPublisherUrl as safeUrl,samePublisherResource as same,publisherRedirect,publisherFamily,reportPublisherTarget} from './publisher-route.mjs';

const ua='NWInsightEvidence';
const maxBytes=1500000, robotsBytes=64000, maxTargets=40;
const publicName=/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/u;
function robotsGroups(text){
 const groups=[];let current=null;
 for(const line of text.split(/\r?\n/u)){
  const m=line.replace(/#.*/u,'').trim().match(/^([^:]+):\s*(.*)$/u);
  if(!m)continue;
  const k=m[1].toLowerCase(),v=m[2].trim();
  if(k==='user-agent'){
   if(!current||current.rules.length){current={agents:[],rules:[]};groups.push(current);}
   current.agents.push(v.toLowerCase());
  }else if(current&&['disallow','allow'].includes(k)&&v.startsWith('/'))current.rules.push([k,v]);
 }
 return groups;
}
export function robotsAllows(text,target){
 const groups=robotsGroups(text),specific=groups.filter(g=>g.agents.includes(ua.toLowerCase()));
 const applicable=specific.length?specific:groups.filter(g=>g.agents.includes('*'));
 const path=target.pathname+target.search;
 let best=-1,allowed=true;
 for(const g of applicable)for(const [kind,value] of g.rules){
  const terminal=value.endsWith('$'),rule=terminal?value.slice(0,-1):value;
  const match=new RegExp('^'+rule.split('*').map(p=>p.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&')).join('.*')+(terminal?'$':''),'u');
  if(!match.test(path))continue;
  const n=rule.replaceAll('*','').length;
  if(n>best||n===best&&kind==='allow'){best=n;allowed=kind==='allow';}
 }
 return allowed;
}
async function publicRead(fetcher,url,limit,contentType,fetchSignal){
 const timeout=AbortSignal.timeout(8500),signal=fetchSignal?AbortSignal.any([fetchSignal,timeout]):timeout;
 const response=await fetcher(url.href,{redirect:'manual',credentials:'omit',headers:{'User-Agent':ua,Accept:contentType},signal});
 if([301,302,303,307,308].includes(response.status)){const location=response.headers.get('location');await response.body?.cancel();return {status:response.status,location};}
 if([404,410,429,503].includes(response.status)){await response.body?.cancel();return {status:response.status};}
 if(!response.ok||response.redirected||!response.body||!String(response.headers.get('content-type')).toLowerCase().startsWith(contentType)||
    Number(response.headers.get('content-length')||0)>limit){
  await response.body?.cancel();throw Error(response.ok&&!String(response.headers.get('content-type')).toLowerCase().startsWith(contentType)?'source-content-type-mismatch':'source-unavailable');
 }
 const stream=response.body.getReader(),chunks=[];let bytes=0;
 try{
  for(;;){signal.throwIfAborted();const {value,done}=await stream.read();if(done)break;
   bytes+=value.length;if(bytes>limit){await stream.cancel();throw Error('source-size');}chunks.push(value);}
 }finally{stream.releaseLock();}
 const raw=Buffer.concat(chunks);
 return {status:response.status,text:raw.toString('utf8'),sha256:createHash('sha256').update(raw).digest('hex')};
}
// Check robots at every article origin reached, without following redirects to
// a different story or publisher. The requested and received URLs are recorded.
export async function routedRead({fetcher,initial,hosts,limit,type,signal,authorize=async()=>true}){
 const route=[];let target=initial;
 for(let i=0;i<3;i++){
  route.push(target.href);
  if(!await authorize(target))return {status:'robots-disallowed',route};
  const result=await publicRead(fetcher,target,limit,type,signal);
  if(![301,302,303,307,308].includes(result.status))return {...result,target,route};
  const next=publisherRedirect(target,result.location,hosts,new Set(route));
  if(!next)return {status:'redirect-rejected',route};
  target=next;
 }
 return {status:'redirect-limit',route};
}
const iso=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:?\d{2})$/u.test(value)?Date.parse(value):NaN;
function headlineAgreement(feed,page){
 const terms=value=>new Set((String(value??'').normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)??[]).filter(s=>s.length>=3));
 const a=terms(feed),b=terms(page),matches=[...a].filter(x=>b.has(x)).length;
 return a.size>=4&&b.size>=4&&matches>=4&&matches/Math.min(a.size,b.size)>=0.75&&matches/Math.max(a.size,b.size)>=0.55;
}
function structuredArticles(doc){
 const articles=[];
 function visit(value,depth=0){
  if(!value||typeof value!=='object'||depth>5||articles.length>8)return;
  if(Array.isArray(value)){for(const v of value.slice(0,40))visit(v,depth+1);return;}
  const types=[value['@type']].flat();
  if(types.some(x=>typeof x==='string'&&/(?:NewsArticle|ReportageNewsArticle|Article|LiveBlogPosting)$/u.test(x)))articles.push(value);
  visit(value['@graph'],depth+1);
 }
 for(const node of [...doc.querySelectorAll('script[type="application/ld+json"]')].slice(0,16)){
  if(node.textContent.length>180000)continue;
  try{visit(JSON.parse(node.textContent));}catch{/* invalid metadata is not evidence */}
 }
 return articles;
}
// Article-scoped structured authors only. A publisher's masthead,
// comments, prose, generic byline, or a second outlet is not wire credit.
function extractAgencyClaim(article,aliases){
 const authors=[article?.author].flat().slice(0,8);
 const credited=new Set();
 for(const author of authors){
  const raw=typeof author==='string'?author:author?.name;
  if(typeof raw!=='string'||raw.length>100||/[<>@\r\n]/u.test(raw))continue;
  const label=raw.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase().replace(/^by /u,'');
  if(Object.hasOwn(aliases,label)&&typeof aliases[label]==='string')credited.add(aliases[label]);
 }
 return {agencyCredit:credited.size===1?[...credited][0]:null,
  status:credited.size>1?'conflicting-credits':credited.size===1?'agency-credit-only':'no-structured-agency-credit'};
}
// A comparison aid for two separately attributed copies, never a story ID.
// Exact sentence fingerprints avoid retaining article text in the receipt.
function bodySentenceDigests(body){
 const normalized=body.slice(0,24000).normalize('NFKC').toLowerCase();
 const seen=new Set();
 for(const span of normalized.split(/\n+|(?<!\bno)[.!?](?=\s)/gu)){
  const tokens=span.match(/[\p{L}\p{N}]+/gu)??[];
  if(tokens.length<16||tokens.length>80)continue;
  seen.add(createHash('sha256').update(tokens.join(' ')).digest('hex'));
  if(seen.size>=32)break;
 }
 return [...seen];
}
export function extractArticleWitness({html,target,hosts,report,policy,observedAt,pageSha256,onReject=()=>{},onAttribution=null,onInferredDate=null,onPublicationClock=null,agencyAliases={},prospectiveClocks=false,onVersionClock=null}){
 const dom=new JSDOM(html);const doc=dom.window.document;
 const reject=reason=>{onReject(reason);return null;};
 try{
  const canonical=safeUrl(doc.querySelector('link[rel~="canonical"]')?.getAttribute('href')??'',hosts);
  const articles=structuredArticles(doc);
  const identifies=a=>[a.url,a.mainEntityOfPage?.['@id'],a.mainEntityOfPage].some(x=>typeof x==='string'&&same(safeUrl(x,hosts),target));
  const matched=articles.filter(identifies);
  const bodies=prospectiveClocks&&matched.length>1?new Set(matched.map(a=>a.articleBody).filter(body=>typeof body==='string'&&body.trim())):null;
  const agreement=bodies?.size<=1&&matched.every(a=>
   a.datePublished===matched[0].datePublished&&a.dateModified===matched[0].dateModified&&a.headline===matched[0].headline);
  if(canonical&&!same(canonical,target)||matched.length>1&&!agreement||
   !matched.length&&(!canonical||articles.length>1))return reject('canonical-unverified');
  const article=(agreement&&matched.find(a=>typeof a.articleBody==='string'&&a.articleBody.trim()))||matched[0]||articles[0];
  if([article,...matched].some(a=>a?.isAccessibleForFree===false||a?.isAccessibleForFree==='false')||
     doc.querySelector('meta[property="article:access"]')?.content==='paid')return reject('restricted-article');
  if(!headlineAgreement(report.title,article?.headline??doc.querySelector('meta[property="og:title"]')?.content??doc.querySelector('h1')?.textContent))return reject('headline-mismatch');
  const articlePublishedAt=iso(article?.datePublished??doc.querySelector('meta[property="article:published_time"]')?.content);
  const prospectiveMetadata=prospectiveClocks&&matched.length>0&&canonical&&same(canonical,target);
  if(prospectiveClocks&&!prospectiveMetadata)return reject('no-canonical-structured-version-clocks');
  let versionClock=null;
  if(prospectiveMetadata){
   const result=classifySourceClocks({report,firstPublished:article.datePublished,lastModified:article.dateModified,capturedAt:observedAt});
   if(Number.isFinite(articlePublishedAt)){
    versionClock={url:report.url,reportKey:versionEvidenceKey(report),pageSha256,capturedAt:observedAt,
     firstPublished:article.datePublished,lastModified:article.dateModified,provenance:'canonical-structured-article-clocks'};
   }
   onVersionClock?.({url:report.url,...result});
   if(!result.bound)return reject(result.reason);
  }else if(!Number.isFinite(articlePublishedAt)||articlePublishedAt>observedAt||
    Math.abs(articlePublishedAt-report.publishedAt)>86400000)return reject('publication-date-unverified');
  const exactVersion=matched.length===1&&Number.isFinite(report.publishedAt)&&Math.abs(articlePublishedAt-report.publishedAt)<=60000&&
    Number.isFinite(report.firstObservedAt)&&observedAt>=report.firstObservedAt;
  const primaryClock=exactVersion?parseSourcePublicationClock(article?.datePublished):null;
  const alternate=doc.querySelector('meta[property="article:published_time"]')?.content;
  const alternateEpoch=iso(alternate),alternateClock=parseSourcePublicationClock(alternate);
  const conflictingClock=primaryClock&&Number.isFinite(alternateEpoch)&&
    (Math.abs(primaryClock.epochMs-alternateEpoch)>60000||Boolean(alternateClock&&alternateClock.localDate!==primaryClock.localDate));
  const clock=conflictingClock?null:primaryClock;
  if(prospectiveClocks&&[alternateClock,Number.isFinite(alternateEpoch)?{epochMs:alternateEpoch}:null]
   .filter(Boolean).some(m=>Math.abs(articlePublishedAt-m.epochMs)>1000))return reject('conflicting-publisher-clocks');
  if(clock&&onPublicationClock)onPublicationClock({
   url:report.url,reportKey:versionEvidenceKey(report),observedAt,articlePublishedAt,pageSha256,
   provenance:'exact-structured-datePublished',...clock
  });
  const element=doc.querySelector('article');
  if(element)for(const node of element.querySelectorAll('aside,nav,footer,script,style,[hidden],[aria-hidden="true"]'))node.remove();
  const visibleBody=[...element?.querySelectorAll('p')??[]].slice(0,50).map(e=>e.textContent).join('\n');
  const body=typeof article?.articleBody==='string'?article.articleBody:visibleBody;
  if(onAttribution&&matched.length===1&&Math.abs(articlePublishedAt-report.publishedAt)<=60000){
   const claim=extractAgencyClaim(article,agencyAliases);
   onAttribution({url:report.url,reportKey:versionEvidenceKey(report),observedAt,articlePublishedAt,pageSha256,
    ...claim,wireRevisionClaim:null,bodySentenceDigests:claim.agencyCredit?bodySentenceDigests(body):[],
    visibleBodySentenceDigests:claim.agencyCredit?bodySentenceDigests(visibleBody):[]});
  }
  if(!body.trim())return reject('article-body-unavailable');
  const lines=body.slice(0,32000).replace(/\r/gu,'').split(/\n+|(?<!\bNo)[.!](?=\s)|(?<=\?)(?=\s)/u);
  if(onInferredDate&&clock){
   const inferred=new Map();
   // Some structured bodies concatenate paragraphs without whitespace.
   const temporalLines=body.slice(0,32000).replace(/\r/gu,'').split(/\n+|(?<!\bNo|\bMr|\bMs|\bDr|\bProf)[.!]+(?=\s|\p{Lu})|(?<=\?)(?=\s|\p{Lu})/u);
   for(const line of temporalLines){
    const scope=line.trim().replace(/\s+/gu,' '),candidate=inferPastIncidentWeekday(scope,clock.sourceTimestamp);
    if(!candidate)continue;
    const proof={...candidate,scopeSha256:createHash('sha256').update(scope).digest('hex')};
    if(!inferred.has(proof.scopeSha256))inferred.set(proof.scopeSha256,proof);
   }
   if(inferred.size===1)onInferredDate({url:report.url,reportKey:versionEvidenceKey(report),observedAt,
    articlePublishedAt,pageSha256,sourceTimestamp:clock.sourceTimestamp,occurrenceBinding:'unverified',...inferred.values().next().value});
  }
  const matches=[],otherMentions=[];
  for(const line of lines){
   const span=line.trim().replace(/\s+/gu,' ');
   if(!span||span.length>280||/[<>]/u.test(span))continue;
   const parents=parentIncidentMentions({url:report.url,summary:span},policy,{articleSpan:true})
    .filter(m=>m.binding==='explicit-facility');
   otherMentions.push(...parents);
   const witness={url:report.url,observedAt,pageSha256,precision:'dated-unit',spans:[span]};
   for(const mention of articleParentMentions(report.url,witness,policy))matches.push({span,mention,key:JSON.stringify([mention.key,mention.unit,mention.occurrenceDate])});
  }
  if(!otherMentions.length)return reject('no-explicit-facility');
  if(otherMentions.some(x=>x.dateConflict)||new Set(otherMentions.map(x=>x.key)).size>1||
     new Set(otherMentions.map(x=>x.unit).filter(Boolean)).size>1||
     new Set(otherMentions.map(x=>x.occurrenceDate).filter(Boolean)).size>1||
     new Set(matches.map(x=>x.key)).size>1)return reject('competing-incidents');
  // An explicitly named facility can be kept as research even if the article
  // does not itself supply the complete dated unit. Never promote that receipt.
  const precision=matches.length?'dated-unit':'facility-only';
  const partial=[...otherMentions].sort((a,b)=>Number(Boolean(b.unit))-Number(Boolean(a.unit))||Number(Boolean(b.occurrenceDate))-Number(Boolean(a.occurrenceDate)));
  const spans=[...new Set((matches.length?matches:partial).map(x=>x.span))].slice(0,2);
  return {url:report.url,reportKey:versionEvidenceKey(report),observedAt,articlePublishedAt,pageSha256,precision,spans,...(versionClock?{versionClock}:{})};
 }finally{dom.window.close();}
}
export async function captureArticleWitnesses({reports,allowedHosts,policy,fetcher=fetch,now=Date.now,signal,agencyAliases=null,prospectiveClocks=false}){
 if(!Array.isArray(reports)||reports.length>maxTargets||!Array.isArray(allowedHosts)||allowedHosts.length>40||
    allowedHosts.some(x=>typeof x!=='string'||!publicName.test(x)))throw Error('Explicit bounded public source scope required');
 const hosts=new Set(allowedHosts),robots=new Map(),counts=new Map(),paused=new Set(),records=[],diagnostics=[],attributionRecords=[],relativeDateRecords=[],publicationClockRecords=[],versionClockDecisions=[];
 const budget=AbortSignal.timeout(65000),workSignal=signal?AbortSignal.any([budget,signal]):budget;
 for(const report of reports){
  signal?.throwIfAborted();
  if(budget.aborted){diagnostics.push({url:report.url,status:'budget-exhausted'});continue;}
  const target=reportPublisherTarget(report,hosts);
  if(!target||!Number.isFinite(report.firstObservedAt)||!Number.isFinite(report.publishedAt)){diagnostics.push({url:report.url,status:'ineligible-source'});continue;}
  const family=publisherFamily(target.hostname);
  if(paused.has(family)||(counts.get(family)??0)>=8){diagnostics.push({url:report.url,status:'host-budget'});continue;}
  counts.set(family,(counts.get(family)??0)+1);
  try{
   const authorize=async destination=>{
    if(!robots.has(destination.origin))robots.set(destination.origin,routedRead({fetcher,initial:new URL('/robots.txt',destination.origin),hosts,limit:robotsBytes,type:'text/plain',signal:workSignal}));
    const rule=await robots.get(destination.origin);
    if(rule.status===429||rule.status===503){paused.add(family);throw Error('throttled');}
    if(![200,404,410].includes(rule.status))return false;
    return rule.text===undefined||robotsAllows(rule.text,destination);
   };
   const page=await routedRead({fetcher,initial:target,hosts,limit:maxBytes,type:'text/html',signal:workSignal,authorize});
   if(page.status===429||page.status===503){paused.add(family);throw Error('throttled');}
   if(!page.text){diagnostics.push({url:report.url,status:typeof page.status==='string'?page.status:'source-unavailable',route:page.route});continue;}
   let rejection;
   const witness=extractArticleWitness({html:page.text,target:page.target,hosts,report,policy,observedAt:now(),pageSha256:page.sha256,onInferredDate:row=>relativeDateRecords.push(row),onPublicationClock:row=>publicationClockRecords.push(row),onReject:reason=>{rejection=reason;},
    prospectiveClocks,onVersionClock:r=>versionClockDecisions.push(r),
    ...(agencyAliases?{agencyAliases,onAttribution:r=>attributionRecords.push(r)}:{})});
   if(witness)records.push({...witness,sourceRoute:page.route});
   diagnostics.push({url:report.url,status:witness?(witness.precision==='dated-unit'?'captured':'captured-facility-only'):rejection??'no-confirmed-article-witness',route:page.route});
  }catch{diagnostics.push({url:report.url,status:'source-unavailable'});}
 }
 return {version:ARTICLE_WITNESS_SCHEMA,records,diagnostics,...(prospectiveClocks?{versionClockDecisions}:{}),...(agencyAliases?{attributionRecords}:{}),
  ...(relativeDateRecords.length?{relativeDateRecords}:{}),...(publicationClockRecords.length?{publicationClockRecords}:{})};
}
