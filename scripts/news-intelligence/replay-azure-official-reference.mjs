// Prospective source-capture fixture, not a live acquisition adapter.
// No historic article admission is reconstructed from a fresh page capture.
import {createHash} from 'node:crypto';
import {readFile,realpath,stat} from 'node:fs/promises';
import {resolve,dirname,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {JSDOM} from 'jsdom';
import {projectExactIncidentAttachments} from '../../src/services/newsIntelligence/exactIncidentAttachment.mjs';

const digest=value=>createHash('sha256').update(value).digest('hex');
const flat=s=>String(s??'').replace(/\s+/gu,' ').trim();
const idPattern=/^[A-Z0-9_]{4}-[A-Z0-9_]{3}$/u;
const months='January February March April May June July August September October November December'.split(' ');
const clock=/(\d{2}):(\d{2}) UTC on (\d{1,2}) (\p{L}+) (\d{4})/u;
const outletSet=new Set(['www.geekwire.com','www.pk-sharma.com']);
const invalid={reason:'unverified-source-reference'};

export function officialStatusReference(input) {
 let u;try{u=new URL(input);}catch{return null;}
 if(u.origin!=='https://azure.status.microsoft'||u.username||u.password||
  !/^\/[a-z]{2}-[a-z]{2}\/status\/history\/?$/u.test(u.pathname))return null;
 const values=u.searchParams.getAll('trackingId');
 if(values.length!==1||!idPattern.test(values[0])||
    [...u.searchParams.keys()].some(k=>k!=='trackingId'&&!/^utm_[a-z]+$/iu.test(k)))return null;
 return {id:values[0],key:'azure-status:'+values[0]};
}
function startClock(s) {
 const m=flat(s).match(clock);if(!m)return null;
 const index=months.indexOf(m[4]);if(index<0)return null;
 const [hour,minute,day]=m.slice(1,4).map(Number);
 const ms=Date.UTC(Number(m[5]),index,day,hour,minute),v=new Date(ms);
 return v.getUTCDate()===day&&v.getUTCHours()===hour&&v.getUTCMinutes()===minute?ms:null;
}
const safeDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/u.test(s)?Date.parse(s):NaN;

export function readAzureAuthority(capture){
 const identity=officialStatusReference(capture.url);if(!identity)return null;
 const dom=new JSDOM(capture.html,{url:capture.url});
 try{
  const rows=[...dom.window.document.querySelectorAll('main .incident-history-item')];
  const matches=rows.filter(r=>flat(r.querySelector('.incident-history-tracking-id')?.textContent)==='Tracking ID: '+identity.id);
  if(matches.length!==1)return null;
  const [row]=matches,title=flat(row.querySelector('.incident-history-title')?.textContent);
  const body=row.querySelector('.card-body');
  const impact=[...(body?.querySelectorAll('li')??[])].flatMap(n=>/customer impact began/i.test(n.textContent)?[startClock(n.textContent)]:[]).filter(Number.isFinite);
  const startedAt=impact.length===1?impact[0]:null;
  const service=title.match(/\bAzure (Storage|DNS)\b/iu)?.[1]?.toLowerCase();
  const region=/\bmultiple regions\b/iu.test(title)?'multi-region':/\bwest europe\b/iu.test(title)?'west-europe':null;
  if(!service||!region||!startedAt||startedAt>capture.observedAt)return null;
  return {...identity,title,service,region,startedAt,facilityId:'azure:'+service+':'+region,unitId:identity.id,
   occurrenceDate:new Date(startedAt).toISOString().slice(0,10),incidentType:'cloud-service-outage'};
 }finally{dom.window.close();}
}
function sourceHeader(doc,url,observedAt){
 if(!outletSet.has(new URL(url).hostname)||doc.querySelector('link[rel=canonical]')?.href!==url)return null;
 const title=flat(doc.querySelector('h1')?.textContent);
 const byline=flat(doc.querySelector('meta[name=author]')?.content??doc.querySelector('a[rel=author]')?.textContent);
 const published=safeDate(doc.querySelector('meta[property="article:published_time"]')?.content);
 const modified=safeDate(doc.querySelector('meta[property="article:modified_time"]')?.content);
 const earliest=Number.isFinite(modified)?Math.max(modified,published):published;
 if(!title||!byline||!Number.isFinite(published)||earliest>observedAt)return null;
 return {title,byline,published,earliest,originId:new URL(url).hostname.replace(/^www\./u,'')};
}
export function readSource(capture,mode){
 if(!['analysis','followup'].includes(mode))return invalid;
 const dom=new JSDOM(capture.html,{url:capture.url});
 try{
  const doc=dom.window.document,header=sourceHeader(doc,capture.url,capture.observedAt);
  if(!header)return {reason:'unverified-publisher-version'};
  const occurrences=[];
  for(const article of doc.querySelectorAll('article')){
   for(const region of article.querySelectorAll(mode==='followup'?'.entry-content p':'li')){
    const t=flat(region.textContent);
    if(mode==='followup'){
     if(!/\bAzure outage\b/iu.test(t)||!/\bpost-incident review\b/iu.test(t)||!/\bAzure storage outage\b/iu.test(header.title)||
      /\bAzure (?:DNS|Private DNS)\b/iu.test(t))continue;
     const refs=[...region.querySelectorAll('a[href]')].filter(a=>/\bpost-incident review\b/iu.test(a.textContent))
      .map(a=>officialStatusReference(a.href)).filter(Boolean);
     for(const ref of refs)occurrences.push({...ref,spanSha256:digest(t),service:'storage',region:'multi-region',mode});
    }else{
     // An earlier named analyst explicitly identifies the incident in the
     // same reference as the service and region; a generic URL is not enough.
     for(const a of region.querySelectorAll('a[href]')){
      const citation=flat(a.textContent),target=new URL(a.href);
      if(target.origin!=='https://azure.status.microsoft'||!/^\/[a-z]{2}-[a-z]{2}\/status\/history\/?$/u.test(target.pathname)||
         !/\bderived\b/u.test(article.textContent))continue;
      const m=citation.match(/\bAzure Storage experiencing issues across multiple regions, tracking ID ([A-Z0-9_]+-[A-Z0-9_]+)\b/u);
      if(m&&idPattern.test(m[1]))occurrences.push({id:m[1],key:'azure-status:'+m[1],spanSha256:digest(citation),service:'storage',region:'multi-region',mode});
     }
    }
   }
  }
  const distinct=new Map(occurrences.map(x=>[x.key,x]));
  if(distinct.size!==1)return {reason:distinct.size?'ambiguous-report-reference':'no-scoped-exact-reference'};
  return {reason:'source-bound-exact-reference',...header,...distinct.values().next().value};
 }finally{dom.window.close();}
}

export function prepareProspectiveAzureIntake({official,other,analyst,later,early,referenceMs}) {
 const authority=readAzureAuthority(official),different=readAzureAuthority(other),
  seed=readSource(analyst,'analysis'),newer=readSource(later,'followup'),generic=readSource(early,'followup');
 const results={mode:'prospective-external-holdout',historicalAdmission:false,livePublication:false,sourceEvidence:{
  official:authority,other:different,independentAnalysis:seed,later:newer,genericEarlier:generic},positive:null,negatives:{}};
 if(!authority||!different||seed.key!==authority.key||newer.key!==authority.key||
   seed.service!==authority.service||newer.service!==authority.service||seed.region!==authority.region||newer.region!==authority.region||
   seed.earliest>newer.published||seed.originId===newer.originId||seed.originId==='azure.status.microsoft'||
   newer.published-authority.startedAt<=48*3600000||authority.id===different.id)return {results,authority:[],claims:[],referenceMs};
 const scope=({facilityId,unitId,occurrenceDate,incidentType})=>({facilityId,unitId,occurrenceDate,incidentType});
 const seedRecord={...scope(authority),occurrenceKey:authority.key,incidentId:authority.key,officialOccurrenceId:authority.key,
  verified:true,verifiedAt:Math.max(official.observedAt,analyst.observedAt),
  evidence:[{kind:'official',originId:'microsoft-azure',copyId:official.pageSha256,observedAt:official.observedAt,sourceUrl:official.url,sourceVersion:official.pageSha256},
   {kind:'reporting',originId:seed.originId,copyId:seed.spanSha256,observedAt:analyst.observedAt,sourceUrl:analyst.url,sourceVersion:analyst.pageSha256}]};
 const claim={...scope(authority),occurrenceKey:newer.key,officialOccurrenceId:newer.key,asOfStatus:'verified',
  role:'response',reportId:later.url,sourceUrl:later.url,originId:newer.originId,sourceVersion:later.pageSha256,observedAt:later.observedAt,
  sourceEvidence:{kind:'scoped-official-link',spanSha256:newer.spanSha256}};
 results.publicationGapHours=(newer.published-authority.startedAt)/3600000;
 const wrongClaim={...claim,...scope(different),officialOccurrenceId:different.key};
 return {results,authority:[seedRecord],claims:[claim],wrongClaim,
  beforeCaptureMs:Math.min(official.observedAt,analyst.observedAt,later.observedAt)-1,referenceMs};
}

export function replayProspectiveAzureReference(captures) {
 const p=prepareProspectiveAzureIntake(captures), {results,authority,claims,referenceMs}=p;
 if(!claims.length)return results;
 const run=(rows,cutoff=referenceMs,seeds=authority)=>projectExactIncidentAttachments({authority:seeds,claims:rows,referenceMs:cutoff});
 results.positive=run(claims);
 results.negatives.sameIssuerOtherIncident=run([p.wrongClaim]);
 results.negatives.beforeCapture=run(claims,p.beforeCaptureMs);
 results.negatives.noIndependentSeed=run(claims,referenceMs,[{...authority[0],evidence:authority[0].evidence.slice(0,1)}]);
 return results;
}

export async function readProspectiveReferenceCapture(path){
 const full=await realpath(path),root=dirname(full);
 if((await stat(full)).size>16_384)throw Error('Reference capture manifest too large');
 const manifest=JSON.parse(await readFile(full,'utf8'));
 const keys=['official','other','analyst','later','early'];
 if(![undefined,'azure','pib-mine'].includes(manifest.adapter)||!Number.isSafeInteger(manifest.referenceMs)||manifest.referenceMs<=0||manifest.referenceMs>Date.now()||
  !manifest.captures||Object.keys(manifest.captures).length!==keys.length||keys.some(k=>!Object.hasOwn(manifest.captures,k)))
  throw Error('Expected five exact capture roles and a non-future observation cutoff');
 const captures={},seen=new Set();
 for(const name of keys){
  const row=manifest.captures[name];
  if(!row||typeof row.file!=='string'||typeof row.url!=='string'||seen.has(row.url)||
    !Number.isSafeInteger(row.observedAt)||row.observedAt<=0||row.observedAt>manifest.referenceMs||
    !/^[a-f0-9]{64}$/u.test(row.pageSha256??''))throw Error('Unverified source metadata: '+name);
  const file=await realpath(resolve(root,row.file)),info=await stat(file);
  if(!file.startsWith(root+sep)||!info.isFile()||info.size>1_500_000)throw Error('Source capture outside bounded local folder');
  const bytes=await readFile(file);
  if(bytes.length>1_500_000||digest(bytes)!==row.pageSha256)throw Error('Unverified source digest: '+name);
  seen.add(row.url);captures[name]={...row,html:bytes.toString('utf8')};
 }
 return {...captures,adapter:manifest.adapter??'azure',referenceMs:manifest.referenceMs};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 if(!process.argv[2])throw Error('Provide a private manifest of captured HTML bytes and their true observation clocks');
 const receipt=replayProspectiveAzureReference(await readProspectiveReferenceCapture(resolve(process.argv[2])));console.log(JSON.stringify(receipt,null,2));
}
