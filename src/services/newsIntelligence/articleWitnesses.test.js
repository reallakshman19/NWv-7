// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {captureArticleWitnesses,extractArticleWitness,robotsAllows} from '../../../scripts/news-intelligence/article-witness-capture.mjs';
import {eligibleArticleWitnesses,versionEvidenceKey} from './articleWitnesses.mjs';
import {prepareEventMentionIndex} from './eventMentionIndex.mjs';

const policy=JSON.parse(readFileSync(new URL('../../../config/news_intelligence.json',import.meta.url),'utf8')).mentionPolicy;
const url='https://press.example.org/news/1',hosts=new Set(['press.example.org']);
const observedAt=Date.parse('2025-06-16T09:00:00Z'),publishedAt=observedAt-3600000;
const report={url,publishedAt,firstObservedAt:publishedAt,title:'Officials report an explosion at Glenpark colliery',summary:'A response is underway.'};
const dated='An explosion occurred at Glenpark No. 3 Colliery on 15 June 2025.';
const build=({canonical=url,headline=report.title,date=new Date(publishedAt).toISOString(),body=dated,free=true}={})=>`<!doctype html><link rel="canonical" href="${canonical}"><script type="application/ld+json">${JSON.stringify({'@type':'NewsArticle',url:canonical,headline,datePublished:date,isAccessibleForFree:free,articleBody:body})}</script><script>throw new Error('article script must not run')</script>`;
const parse=html=>extractArticleWitness({html,target:new URL(url),hosts,report,policy,observedAt,pageSha256:'1'.repeat(64)});
const response=(body,type='text/html',status=200)=>new Response(body,{status,headers:{'Content-Type':type}});
const ledger=row=>({version:1,records:[row]});

describe('article evidence is exact, source-local and as-of',()=>{
 it('captures only the explicit named facility, unit and occurrence date',()=>{
  const witness=parse(build());
  expect(witness).toMatchObject({url,reportKey:versionEvidenceKey(report),observedAt,articlePublishedAt:publishedAt});
  expect(witness.spans).toHaveLength(1);
  const m=prepareEventMentionIndex({reports:[report],policy,articleWitnesses:eligibleArticleWitnesses(ledger(witness),[report],observedAt)}).frames.get(url).parentIncidents;
  expect(m).toHaveLength(1);expect(m[0]).toMatchObject({site:'glenpark',unit:'3',field:'article',occurrenceDate:'2025-06-15'});
 });
 it('keeps an archive read later out of its earlier edition, and invalidates stale revisions',()=>{
  const w=parse(build());
  expect(eligibleArticleWitnesses(ledger(w),[report],observedAt-1).size).toBe(0);
  expect(eligibleArticleWitnesses(ledger(w),[{...report,summary:'The article was revised.'}],observedAt).size).toBe(0);
  expect(eligibleArticleWitnesses({version:1,records:[w,w]},[report],observedAt).size).toBe(0);
  expect(eligibleArticleWitnesses(ledger({...w,pageSha256:'missing'}),[report],observedAt).size).toBe(0);
 });
 it('uses edition cutoff, not publish time, and changes the cache key without mutating feed data',()=>{
  const old=prepareEventMentionIndex({reports:[report],policy});
  const w=parse(build()),admit=eligibleArticleWitnesses(ledger(w),[report],observedAt);
  const withBody=prepareEventMentionIndex({reports:[report],policy,previous:old.cache,articleWitnesses:admit});
  expect(withBody.metrics).toMatchObject({reused:0,computed:1});
  expect(withBody.frames.get(url).parentIncidents[0].occurrenceDate).toBe('2025-06-15');
  expect(report.summary).toBe('A response is underway.');
  expect(prepareEventMentionIndex({reports:[report],policy,previous:withBody.cache,articleWitnesses:admit}).metrics.reused).toBe(1);
 });
 it('never borrows the date of the article or its later investigation',()=>{
  for(const body of ['An explosion occurred at Glenpark No. 3 Colliery.','An explosion occurred at Glenpark No. 3 Colliery and an investigation began on 15 June 2025.']){
   const w=parse(build({body}));
   expect(w.precision).toBe('facility-only');
   const f=prepareEventMentionIndex({reports:[report],policy,articleWitnesses:eligibleArticleWitnesses(ledger(w),[report],observedAt)}).frames.get(url);
   expect(f.parentIncidents.some(m=>m.field==='article')).toBe(false);
  }
 });
 it('holds a mixed article, even where another named facility has no date',()=>{
  expect(parse(build({body:dated+' Another explosion occurred at Oakridge No. 2 Colliery.'}))).toBeNull();
  expect(parse(build({body:dated+' An explosion occurred at Glenpark No. 1 Colliery on 16 June 2025.'}))).toBeNull();
 });
 it('does not let a body witness override a different report unit or occurrence date',()=>{
  const revised={...report,summary:'An explosion occurred at Glenpark No. 1 Colliery on 15 June 2025.'};
  const w={...parse(build()),reportKey:versionEvidenceKey(revised)},eligible=eligibleArticleWitnesses(ledger(w),[revised],observedAt);
  const f=prepareEventMentionIndex({reports:[revised],policy,articleWitnesses:eligible}).frames.get(url);
  expect(f.parentIncidents.map(m=>m.unit)).toContain('1');expect(f.parentIncidents.some(m=>m.field==='article')).toBe(false);
 });
 it('does not confuse an adjacent article, paid access or a publication date mismatch for the original',()=>{
  expect(parse(build({canonical:'https://press.example.org/news/2'}))).toBeNull();
  expect(parse(build({headline:'Football club announces three summer signings'}))).toBeNull();
  expect(parse(build({free:false}))).toBeNull();
  expect(parse(build({date:'2025-06-13T00:00:00Z'}))).toBeNull();
 });
});

describe('public capture boundaries',()=>{
 it('honors the longest applicable allow/disallow rule',()=>{
  const rule='User-agent: *\nDisallow: /\n\nUser-agent: NWInsightEvidence\nDisallow: /news/*\nAllow: /news/1$';
  expect(robotsAllows(rule,new URL(url))).toBe(true);
  expect(robotsAllows(rule,new URL(url+'0'))).toBe(false);
  expect(robotsAllows(rule,new URL('https://press.example.org/other'))).toBe(true);
 });
 it('does not fetch excluded hosts, a denied article, or redirect destinations',async()=>{
  const fetcher=vi.fn(async href=>href.endsWith('/robots.txt')?response('User-agent: *\nDisallow: /news/denied','text/plain'):
    new Response(null,{status:302,headers:{Location:'https://unapproved.example.com/other'}}));
  const result=await captureArticleWitnesses({reports:[report,{...report,url:'https://unapproved.example.com/other'},{...report,url:'https://press.example.org/news/denied'}],allowedHosts:[...hosts],policy,fetcher,now:()=>observedAt});
  expect(fetcher.mock.calls.map(([href])=>href)).toEqual(['https://press.example.org/robots.txt',url]);
  expect(result.records).toEqual([]);
  expect(result.diagnostics.map(x=>x.status)).toEqual(['source-unavailable','ineligible-source','robots-disallowed']);
 });
 it('refuses oversized pages and never publishes a partial witness',async()=>{
  const fetcher=vi.fn(async href=>href.endsWith('/robots.txt')?response('User-agent: *\nAllow: /','text/plain'):
    new Response(null,{status:200,headers:{'Content-Type':'text/html','Content-Length':2000000}}));
  const result=await captureArticleWitnesses({reports:[report],allowedHosts:[...hosts],policy,fetcher,now:()=>observedAt});
  expect(result.records).toEqual([]);expect(result.diagnostics[0].status).toBe('source-unavailable');
 });
 it('captures a permitted response without retaining its body and stops retrying a throttled publisher',async()=>{
  const fetcher=vi.fn(async href=>href.endsWith('/robots.txt')?response('User-agent: *\nAllow: /','text/plain'):
    href===url?response(build()):response('slow down','text/plain',429));
  const result=await captureArticleWitnesses({reports:['1','2','3'].map(i=>({...report,url:url.slice(0,-1)+i})),allowedHosts:[...hosts],policy,fetcher,now:()=>observedAt});
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(result.records).toHaveLength(1);
  expect(result.records[0].body).toBeUndefined();expect(result.records[0].pageSha256).toMatch(/^[a-f0-9]{64}$/u);
  expect(result.diagnostics.map(x=>x.status)).toEqual(['captured','source-unavailable','host-budget']);
 });
});

describe('optional publisher attribution receipts',()=>{
 const read=(html)=>{
  const claims=[];
  const incident=extractArticleWitness({html,target:new URL(url),hosts,report,policy,observedAt,
   pageSha256:'1'.repeat(64),agencyAliases:{pti:'pti',reuters:'reuters'},onAttribution:r=>claims.push(r)});
  return {incident,claims};
 };
 const by=(author,options)=>build(options).replace('"@type":"NewsArticle"',`"author":${JSON.stringify(author)},"@type":"NewsArticle"`);
 it('keeps explicit credit separately even when the body cannot name the event',()=>{
  const {incident,claims}=read(by({'@type':'Organization',name:'PTI'},{body:'A generic update.'}));
  expect(incident).toBeNull();
  expect(claims).toEqual([{url,reportKey:versionEvidenceKey(report),observedAt,
   articlePublishedAt:publishedAt,pageSha256:'1'.repeat(64),agencyCredit:'pti',
   status:'agency-credit-only',wireRevisionClaim:null,bodySentenceDigests:[],visibleBodySentenceDigests:[]}]);
 });
 it('holds conflicting agencies and does not store unrecognized people or contacts',()=>{
  expect(read(by([{name:'PTI'},{name:'Reuters'}])).claims[0]).toMatchObject({agencyCredit:null,status:'conflicting-credits'});
  expect(read(by([{name:'Editor Person'},{name:'PTI@example.com'}])).claims[0]).toMatchObject({agencyCredit:null,status:'no-structured-agency-credit'});
 });
 it('keeps only unique bounded sentence digests, never article prose',()=>{
  const sentence='This lengthy sample sentence describes a physical observation and its relationship to several other facts without naming any source.';
  const a=read(by('PTI',{body:sentence+' '+sentence})).claims[0];
  const b=read(by('PTI',{body:sentence.toUpperCase()})).claims[0];
  expect(a.bodySentenceDigests).toHaveLength(1);
  expect(a.bodySentenceDigests).toEqual(b.bodySentenceDigests);
  expect(a.bodySentenceDigests[0]).toMatch(/^[a-f0-9]{64}$/u);
  expect(JSON.stringify(a)).not.toContain(sentence);
 });
 it('does not emit credit for an unrelated or restricted article',()=>{
  const alias='https://press.example.org/news/2';
  expect(read(by('PTI',{canonical:alias})).claims).toEqual([]);
  expect(read(by('PTI').replace(JSON.stringify({url}).slice(1,-1),JSON.stringify({url:alias}).slice(1,-1))).claims).toEqual([]);
  expect(read(by('PTI',{free:false})).claims).toEqual([]);
  expect(read(by('PTI',{date:new Date(publishedAt+61000).toISOString()})).claims).toEqual([]);
 });
 it('default capture output cannot accidentally supply provenance to production',async()=>{
  const fetcher=vi.fn(async href=>href.endsWith('/robots.txt')?response('User-agent: *\nAllow: /','text/plain'):response(by('PTI')));
  const run={reports:[report],allowedHosts:[...hosts],policy,fetcher,now:()=>observedAt};
  const base=await captureArticleWitnesses(run), privateReceipt=await captureArticleWitnesses({...run,agencyAliases:{pti:'pti'}});
  expect(base.attributionRecords).toBeUndefined();
  expect(privateReceipt.records).toEqual(base.records);
  expect(privateReceipt.attributionRecords[0].agencyCredit).toBe('pti');
 });
});
