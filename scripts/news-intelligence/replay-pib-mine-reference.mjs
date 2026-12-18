import {createHash} from 'node:crypto';
import {JSDOM} from 'jsdom';
import {parseSourcePublicationClock,recomputePastWeekdayDate} from '../../src/utils/sourcePublicationClock.js';

const digest=s=>createHash('sha256').update(s).digest('hex');
const tidy=s=>String(s??'').replace(/\s+/gu,' ').trim();
const weekday='(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)';
const unit='([\\p{Lu}][\\p{L}-]+) No\\.\\s*(\\d{1,3})';
const normalized=s=>s.normalize('NFKC').toLowerCase();
const rx=s=>new RegExp(s,'u');
const meta=(doc,property)=>doc.querySelector(`meta[property="${property}"]`)?.content;
const paragraphs=root=>Array.from(root?.querySelectorAll('p')??[],n=>tidy(n.textContent)).filter(Boolean);
function one(rows,re){
 const hits=rows.map(s=>[s,s.match(re)]).filter(([,m])=>m);
 return hits.length===1?hits[0]:[];
}
function pibRelease(capture){
 const url=new URL(capture.url), id=url.searchParams.get('PRID');
 if(!['www.pib.gov.in','pib.gov.in'].includes(url.hostname)||url.protocol!=='https:'||
   !/^\d+$/u.test(id??'')||!/^\/PressRelease(?:Iframe)?Page\.aspx$/iu.test(url.pathname))return null;
 const doc=new JSDOM(capture.html).window.document, issuer=tidy(doc.querySelector('#MinistryName')?.textContent);
 const releaseId=tidy(doc.body.textContent).match(/\(Release ID:\s*(\d+)\)/u)?.[1];
 if(issuer!=='Ministry of Coal'||releaseId!==id)return null;
 return {documentId:`pib:${id}`,paragraphs:paragraphs(doc.querySelector('#pibReleaseBody'))};
}
function seedFromReportedResidents(capture){
 const url=new URL(capture.url);
 if(url.protocol!=='https:'||url.hostname!=='indianexpress.com')return null;
 const doc=new JSDOM(capture.html).window.document;
 if(doc.querySelector('link[rel="canonical"]')?.href!==capture.url)return null;
 const published=meta(doc,'article:published_time'),modified=meta(doc,'article:modified_time');
 if(!parseSourcePublicationClock(published)||!Number.isFinite(Date.parse(modified))||Date.parse(modified)>capture.observedAt)return null;
 const ps=paragraphs(doc.querySelector('.story_details [id^=translation-content-body-]'));
 const lead=rx("^.{0,140}following an explosion at a coal mine in (?:[\\p{L}]+(?: [\\p{L}]+){0,2}’s )?([\\p{Lu}][\\p{L}-]+) on "+weekday+" evening\\b");
 const resident=rx('^According to local residents, a suspected gas explosion occurred[^.!?;]{1,110} at the '+unit+' Colliery\\.$');
 const hits=ps.map((s,i)=>[s,s.match(lead),ps[i+1],ps[i+1]?.match(resident)]).filter(([,m,,n])=>m&&n);
 if(hits.length!==1)return null;
 const [text,m,next,n]=hits[0];
 const clock=parseSourcePublicationClock(published),revision=parseSourcePublicationClock(modified);
 const phrase='on '+m[2].toLowerCase();
 const sameNamedDay=new Date(clock.localDate+'T00:00:00Z').getUTCDay()===
  ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'].indexOf(m[2].toLowerCase());
 const occurrenceDate=recomputePastWeekdayDate(clock,phrase)??(sameNamedDay&&revision&&
   revision.epochMs>=clock.epochMs&&revision.epochMs-clock.epochMs<=12*3600000&&
   recomputePastWeekdayDate(revision,phrase)===clock.localDate?clock.localDate:null);
 return occurrenceDate?{city:normalized(m[1]),site:normalized(n[1]),unit:n[2],occurrenceDate,published,modified,
  observedAt:capture.observedAt,spanSha256:digest(text+'\n'+next),kind:'local-resident-reporting'}:null;
}
function followupFromAP(capture,knownCity){
 const url=new URL(capture.url), id=url.pathname.match(/([a-f0-9]{32})$/u)?.[1];
 if(url.protocol!=='https:'||url.hostname!=='apnews.com'||!id)return null;
 const doc=new JSDOM(capture.html).window.document;
 const canonical=new URL(doc.querySelector('link[rel="canonical"]')?.href??'https://invalid.invalid');
 if(canonical.hostname!==url.hostname||!canonical.pathname.endsWith(id))return null;
 const json=[...doc.querySelectorAll('script[type="application/ld+json"]')].flatMap(n=>{try{return [JSON.parse(n.textContent)];}catch{return [];}});
 const article=json.flatMap(x=>Array.isArray(x)?x:x['@graph']??[x]).find(x=>x['@type']==='NewsArticle');
 const published=article?.datePublished,modified=article?.dateModified,title=tidy(article?.headline);
 // Reporting is explicitly datelined in the incident country. Convert its
 // zoned publication epoch to the known local clock, never to host time.
 const epoch=Date.parse(published);
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/u.test(published??'')||!Number.isFinite(epoch)||
    !Number.isFinite(Date.parse(modified))||Date.parse(modified)>capture.observedAt||!title)return null;
 const localPublished=new Date(epoch+330*60000).toISOString().replace(/Z$/u,'+05:30');
 const ps=paragraphs(doc.querySelector('.RichTextStoryBody'));
 if(!/^\p{Lu}+, India \(AP\) /u.test(ps[0]??''))return null;
 const [text,m]=one(ps,rx('^[^.!?;]{1,200} since '+weekday+'[’\']s explosion at the coal mine, known as '+unit+'\\.'));
 const [,city]=one(ps,rx('^The explosion trapped[^.!?;]{1,130} the mine near ([\\p{Lu}][\\p{L}-]+),'));
 if(!text||!city||normalized(city[1])!==knownCity)return null;
 const occurrenceDate=recomputePastWeekdayDate(parseSourcePublicationClock(localPublished),'on '+m[1].toLowerCase());
 return occurrenceDate?{site:normalized(m[2]),unit:m[3],occurrenceDate,title,published,modified,spanSha256:digest(text),kind:'scoped-explosion-followup'}:null;
}
function dateKey(s){
 const stamp=Date.parse(s+' 00:00:00 GMT');
 return Number.isFinite(stamp)?new Date(stamp).toISOString().slice(0,10):null;
}

export function prepareProspectivePibMineIntake({official,other,analyst,later,early,referenceMs}){
 const p=pibRelease(official), p2=pibRelease(other);
 const [text,m]=one(p?.paragraphs??[],rx('^An explosion occurred at '+unit+' Colliery,[^.!?;]{1,210} near ([\\p{Lu}][\\p{L}-]+),[^.!?;]{1,65}, (\\d{1,2} [A-Za-z]+ \\d{4})\\.$'));
 const city=m&&normalized(m[3]), date=m&&dateKey(m[4]), site=m&&normalized(m[1]), n=m?.[2];
 const seed=seedFromReportedResidents(analyst),followup=followupFromAP(later,city), derivative=new JSDOM(early.html).window.document;
 const sourceEvidence={official:m&&{documentId:p.documentId,city,site,unit:n,occurrenceDate:date,spanSha256:digest(text)},later:followup,independentReporting:seed,
  sameIssuerDocument:p2?.documentId??null,derivativeDeclared:Boolean(p&&[...derivative.querySelectorAll('script[type="application/ld+json"]')].some(x=>x.textContent.includes('"isBasedOn"')&&x.textContent.includes(p.documentId.slice(4))))};
 const results={sourceEvidence},empty={results,authority:[],claims:[],referenceMs};
 if(!m||!date||!seed||seed.city!==city||seed.site!==site||seed.unit!==n||seed.occurrenceDate!==date||!followup||
   followup.site!==site||followup.unit!==n||followup.occurrenceDate!==date)return empty;
 const scope={facilityId:`coal-mine:${city}:${site}`,unitId:`no-${n}`,occurrenceDate:date,incidentType:'explosion'};
 const occurrenceKey=`${scope.facilityId}|${scope.unitId}|${date}|explosion`;
 const proof=(capture,kind,originId,copyId)=>({kind,originId,copyId,observedAt:capture.observedAt,sourceVersion:capture.pageSha256,sourceUrl:capture.url});
 const authority=[{...scope,occurrenceKey,incidentId:occurrenceKey,authorityBasis:'scoped-official-document',verified:true,verifiedAt:Math.max(official.observedAt,analyst.observedAt),
  evidence:[{...proof(official,'official','india-ministry-of-coal',sourceEvidence.official.spanSha256),documentId:p.documentId},
   proof(analyst,'reporting','indian-express',seed.spanSha256)]}];
 const claim={...scope,occurrenceKey,reportId:later.url,sourceUrl:later.url,sourceVersion:later.pageSha256,originId:'associated-press',
  observedAt:later.observedAt,asOfStatus:'verified',role:'response',sourceEvidence:{kind:followup.kind,spanSha256:followup.spanSha256}};
 return {results,authority,claims:[claim],wrongClaim:{...claim,unitId:'no-999'},referenceMs};
}
