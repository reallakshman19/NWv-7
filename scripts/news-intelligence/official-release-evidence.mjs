import {JSDOM} from 'jsdom';
import {parentIncidentMentions} from '../../src/services/newsIntelligence/parentIncident.mjs';
import {routedRead,robotsAllows} from './article-witness-capture.mjs';
import {publicPublisherUrl} from './publisher-route.mjs';
const tidy=s=>String(s??'').replace(/\s+/gu,' ').trim();
const months='JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
function pibClock(doc,offset){
 const m=tidy(doc.body.textContent).match(/\bPosted On:\s*(\d{1,2})\s+([A-Z]{3})\s+(\d{4})\s+(\d{1,2}):(\d{2})\s*(AM|PM)\s+by\s+PIB Delhi\b/u);
 if(!m||!/^\+\d{2}:\d{2}$/u.test(offset??'')||!months.includes(m[2])||+m[4]<1||+m[4]>12)return null;
 const day=m[1].padStart(2,'0'),mo=String(months.indexOf(m[2])+1).padStart(2,'0'),date=m[3]+'-'+mo+'-'+day,calendar=new Date(date+'T00:00:00Z');
 if(!Number.isFinite(+calendar)||calendar.toISOString().slice(0,10)!==date||+m[5]>59)return null;
 const h=String(+m[4]%12+(m[6]==='PM'?12:0)).padStart(2,'0');
 return Date.parse(date+'T'+h+':'+m[5]+':00'+offset);
}
export function extractOfficialRelease({url,html,pageSha256,observedAt,policy,mentionPolicy}){
 const target=publicPublisherUrl(url,new Set(policy.officialReleaseHosts)),id=target?.searchParams.get('PRID');
 if(!target||!/^\d+$/u.test(id??'')||!/^\/PressRelease(?:Iframe)?Page\.aspx$/iu.test(target.pathname)||!Number.isSafeInteger(observedAt)||observedAt<=0||!/^[a-f0-9]{64}$/u.test(pageSha256))return null;
 const dom=new JSDOM(html);try{
  const doc=dom.window.document,issuer=tidy(doc.querySelector('#MinistryName')?.textContent);
  const releaseId=tidy(doc.body.textContent).match(/\(Release ID:\s*(\d+)\)/u)?.[1];
  const publishedAt=pibClock(doc,policy.officialReleaseClockOffset);
  if(releaseId!==id||!policy.officialReleaseIssuers.includes(issuer)||!Number.isFinite(publishedAt)||publishedAt>observedAt)return null;
  const paragraphs=[...doc.querySelectorAll('#pibReleaseBody p')].slice(0,40).map(p=>tidy(p.textContent)).filter(Boolean);
  const clauses=paragraphs.flatMap(p=>p.split(/(?<!\bNo|\bMr|\bDr|\bDec)\.(?=\s)|[;!]/u).map(tidy).filter(Boolean));
  if(clauses.some(s=>s.length>280&&/\b(?:mine|colliery|factory|refinery|warehouse|tunnel|bridge)\b/iu.test(s)&&/\b(?:explosion|blast|collapse|fire|flood|accident)\b/iu.test(s)))return null;
  const explicit=clauses.flatMap(span=>parentIncidentMentions({url,summary:span},mentionPolicy,{articleSpan:true})).filter(s=>s.binding==='explicit-facility');
  const full=explicit.filter(s=>s.unit&&s.occurrenceDate&&!s.dateConflict);
  if(!full.length||new Set(full.map(s=>JSON.stringify([s.key,s.unit,s.occurrenceDate]))).size!==1)return null;
  const [s]=full;
  if(explicit.some(x=>x.key!==s.key||x.unit&&x.unit!==s.unit||x.occurrenceDate&&x.occurrenceDate!==s.occurrenceDate||x.dateConflict)||Date.parse(s.occurrenceDate+'T00:00:00Z')>publishedAt)return null;
  return {documentId:'pib:'+id,url:target.href,issuer,publishedAt,observedAt,pageSha256,spans:[s.span]};
 }finally{dom.window.close();}
}
export async function captureOfficialReleases({reports,policy,mentionPolicy,discovered=[],now=Date.now,fetcher=fetch}){
 const hosts=new Set(policy.officialReleaseHosts??[]),configured=policy.officialReleaseUrls??[];
 const links=[...new Set([...discovered.map(r=>r.url),...configured,...reports.map(r=>r.originalUrl??r.url)])].map(u=>publicPublisherUrl(u,hosts)).filter(u=>u&&/^\/PressRelease(?:Iframe)?Page\.aspx$/iu.test(u.pathname)&&/^\d+$/u.test(u.searchParams.get('PRID')??''));
 const byId=new Map();for(const link of links)if(!byId.has(link.searchParams.get('PRID')))byId.set(link.searchParams.get('PRID'),link);
 const receipts=[],diagnostics=[],signal=AbortSignal.timeout(25000),robots=new Map();
 for(const u of [...byId.values()].slice(0,policy.officialReleaseCaptureLimit)){
  try{
   const authorize=async dest=>{
    if(!robots.has(dest.origin))robots.set(dest.origin,routedRead({fetcher,initial:new URL('/robots.txt',dest.origin),hosts,limit:64000,type:'text/plain',signal}));
    const r=await robots.get(dest.origin);return [404,410].includes(r.status)||r.status===200&&robotsAllows(r.text,dest);
   };
   const page=await routedRead({fetcher,initial:u,hosts,limit:1500000,type:'text/html',signal,authorize});
   const receipt=page.text?extractOfficialRelease({url:page.target.href,html:page.text,pageSha256:page.sha256,observedAt:now(),policy,mentionPolicy}):null;
   if(receipt)receipts.push(receipt);
   diagnostics.push({url:u.href,status:receipt?'captured':page.text?'official-scope-unverified':page.status,route:page.route});
  }catch(error){diagnostics.push({url:u.href,status:'unavailable',reason:error.message});}
 }
 return {receipts,diagnostics};
}
