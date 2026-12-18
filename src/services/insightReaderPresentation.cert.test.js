import fs from 'node:fs';
import {publisherHeadlineBody} from '../insight/src/cluster/publisherHeadline.js';
import {describe,it,expect} from 'vitest';
import {sourceExcerpt,cleanSourceText,editorialEvidenceFor} from './insightEditorialBrief.js';
import {readerAngleEvidence,principalStoryAngleEvidence} from './insightOverviewIntelligence.js';
import {conciseInsightBrief,assignInsightMedia,insightMediaVariant} from './insightReaderPresentation.js';
import {directArticleMediaKey,indexPublishedInsightMedia,withPublishedInsightMedia} from './insightPublishedMedia.js';
import {articleImageCandidates} from '../features/home/articlePresentation.js';
const read=path=>JSON.parse(fs.readFileSync(path,'utf8'));
const edition=read('public/newsdata/insight_latest.json');
const real=edition.stories.filter(row=>row.id&&row.url&&row.title&&row.summary).slice(0,20).map(row=>({...row,excerpt:row.summary,publisher:row.source,hidden:false,kind:'report'}));
const sections=read('public/newsdata/sections_latest.json');
const mediaRows=Object.values(sections.sections||{}).flat().filter(row=>row?.id&&(row.url||row.link)&&row.source).map(row=>({...row,url:row.url||row.link,publisher:row.source}));
describe('INS-UI-R01 actual publisher corpus',()=>{
 it('critical: twenty source summaries preserve intact source wording',()=>{
  expect(real).toHaveLength(20);
  for(const row of real){
   const primary=sourceExcerpt(row);
   const out=conciseInsightBrief({headline:row.title,leadMatchesHeadline:true},{synthesis:{primary,angles:[]}},2);
   expect(out.lead.length+out.highlights.length).toBeLessThanOrEqual(2);
   for(const item of out.lead){expect(item.source.id).toBe(row.id);expect(item.source.url).toBe(row.url);expect(cleanSourceText(row.excerpt)).toContain(item.text);}
  }
 });
 it('critical: nonmatching lead is explicitly related, not confirmation',()=>{
  const [row,other]=real;
  const out=conciseInsightBrief({headline:other.title,leadMatchesHeadline:false},{synthesis:{primary:sourceExcerpt(row),angles:[]}},2);
  expect(out.contextOnly).toBe(true);
  expect(out.lead.every(item=>item.contextOnly&&item.source.id===row.id)).toBe(true);
 });
 it('critical: media never travels across reports or duplicates within a view',()=>{
  const clock=Date.now(),map=assignInsightMedia(mediaRows,clock),seen=new Set();
  expect(mediaRows.length).toBeGreaterThan(0);
  expect(map.size).toBeGreaterThan(0);
  for(const [id,row] of map){
   const source=mediaRows.find(item=>item.id===id);
   expect(row.link).toBe(source.url);expect(row.source).toBe(source.publisher);
   for(const url of [row.imageUrl,...row.imageAlternatives]){expect(articleImageCandidates(source,clock)).toContain(url);expect(seen.has(url)).toBe(false);seen.add(url);}
  }
 });
 it('general: layout roles resolve without requiring an image',()=>{
  const row=mediaRows.find(item=>articleImageCandidates(item).length);
  expect(row).toBeTruthy();
  expect(['lead','thumb','timeline','perspective','text']).toEqual([insightMediaVariant(row,'list',true),insightMediaVariant(row,'list'),insightMediaVariant(row,'timeline'),insightMediaVariant(row,'perspective'),insightMediaVariant(null,'detail')]);
  expect(['feature','portrait']).toContain(insightMediaVariant(row,'detail'));
 });
 it('general: presentation does not mutate source rows',()=>{
  const before=JSON.stringify(mediaRows);assignInsightMedia(mediaRows);expect(JSON.stringify(mediaRows)).toBe(before);
 });
});

it('reuses exact direct publisher URLs from the two actual publications without replacing editorial evidence',()=>{
 const index=indexPublishedInsightMedia(sections),matched=[];
 for(const row of edition.stories){
  const input={...row,publisher:row.source,originalReportUrl:row.url},out=withPublishedInsightMedia(input,index);
  if(out===input)continue;
  matched.push(out);
  expect(out.imageArticleUrl).toBe(directArticleMediaKey(row.url));
  expect(out.title).toBe(row.title);expect(out.summary).toBe(row.summary);expect(out.source).toBe(row.source);
  expect(out.imagePublisher).toBeTruthy();
  expect(index.get(out.imageArticleUrl).imageUrl).toBe(out.imageUrl);
 }
 console.log('INS_UI_EXACT_MEDIA_MATCHES',matched.length);
 expect(index.size).toBeGreaterThan(0);
 // A rolling publication may contain no overlaps; absence is a valid text-only result.
});

it('twenty actual source excerpts remain attributable, and no headline-only variation consumes a reporting angle',()=>{
 for(const row of real){
  const primary=sourceExcerpt(row);
  const out=conciseInsightBrief({headline:row.title,leadMatchesHeadline:true},{synthesis:{primary,angles:[],context:[]}},2);
  for(const item of [...out.lead,...out.highlights]){
   expect(item.source.url).toBe(row.url);
   expect(cleanSourceText(row.excerpt)).toContain(item.text);
  }
  expect(out.lead.length+out.highlights.length).toBeLessThanOrEqual(2);
 }
});

it('uses source-local action evidence for actual leadership and auction headlines from the owner screenshot',()=>{
 const archived=read('benchmarks/insight/fixtures/legacy-reader-edition-2026-12-11.json').stories;
 const cases=[['1cef4d712047e8ec','Leadership change'],['37b909eea33d8bb2','Auction and sale'],['e3b827c20262e8f1','Auction and sale']];
 for(const [id,label] of cases){
  const raw=archived.find(row=>row.id===id);expect(raw).toBeTruthy();
  const row={...raw,excerpt:raw.summary,publisher:raw.source};
  const angle=readerAngleEvidence(row,row.title);
  expect(angle.label).toBe(label);
  expect(angle.basis).toBe('role-action');
  expect(editorialEvidenceFor(row).titleClaims.some(claim=>claim.label===label&&claim.basis==='role-action')).toBe(true);
  expect(readerAngleEvidence(row,'Unrelated weather report').label).toBe('Other reporting');
 }
 const row=archived.find(row=>row.id===cases[0][0]);
 expect(principalStoryAngleEvidence({leadMatchesHeadline:false,lead:row,headline:cases[1][0]})).toEqual({label:'Related reporting',basis:'related'});
});

it('retains the selected claim evidence with the displayed finding in the actual corpus',()=>{
 for(const row of real){
  const primary=sourceExcerpt(row);
  const brief=conciseInsightBrief({headline:row.title,leadMatchesHeadline:true},{synthesis:{primary,angles:[]}},2);
  for(const item of [...brief.lead,...brief.highlights]){
   expect(item.angleEvidence.label).toBe(item.angle);
   expect(item.source.url).toBe(row.url);
   if(item.angleEvidence.scope){
    const norm=value=>cleanSourceText(value).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
    expect(norm(item.text)).toContain(norm(item.angleEvidence.scope));
   }
  }
 }
});

it('projects source-local angles for the observed unresolved archived headlines without asserting equivalence',()=>{
 // Source row IDs, not parent cluster IDs: the rally is a Mint article,
 // whereas cluster_1436510c10f8a2cc names an Economic Times bond report.
 const archived=read('benchmarks/insight/fixtures/legacy-reader-edition-2026-12-11.json').stories;
 const cases=[
 ['77a2483b468c4110','Market reaction'],
 ['77957745439295d6','Leadership appointment'],
 ['cad65e7f2e0b515f','Immigration policy'],
 ['6186b072c0c8a874','Corporate listing plans'],
 ['bec236749c16a0f3','Diplomatic response'],
 ['c31fe61f91c97180','Investment strategy'],
 ['346c95fa75af2829','Diplomatic response'],
 ['31df694cd22af8a8','Regulatory scrutiny'],
 ['2516ee7d98846bc0','Investment strategy'],
 ['e913ec4d226d4d83','Bilateral partnership'],
 ['c099b21f99af0aae','Bilateral partnership'],
 ['bfc8c76811203887','Bilateral partnership']
 ];
 for(const [id,label] of cases){
  const raw=archived.find(row=>row.id===id);expect(raw, id).toBeTruthy();
  const row={...raw,excerpt:raw.summary,publisher:raw.source};
  const angle=readerAngleEvidence(row,row.title);
  expect(angle.label,id).toBe(label);
  expect(angle.basis).toBe('role-action');
  expect(editorialEvidenceFor(row).titleClaims.some(c=>c.label===label&&c.basis==='role-action')).toBe(true);
  expect(readerAngleEvidence(row,'Unrelated sporting result').label).toBe('Other reporting');
  expect(principalStoryAngleEvidence({leadMatchesHeadline:false,lead:row,headline:row.title}).basis).toBe('related');
 }
});

it('does not transfer a market rally label to the actual bond article used as a parent identifier',()=>{
 const archived=read('benchmarks/insight/fixtures/legacy-reader-edition-2026-12-11.json').stories;
 const bond=archived.find(row=>row.id==='1436510c10f8a2cc'),rally=archived.find(row=>row.id==='77a2483b468c4110');
 expect(bond.title).toMatch(/Eurozone bond yields/i);expect(rally.title).toMatch(/Asia markets stage relief rally/i);
 expect(bond.url).not.toBe(rally.url);
 expect(readerAngleEvidence({...bond,excerpt:bond.summary},rally.title).label).toBe('Other reporting');
 expect(principalStoryAngleEvidence({leadMatchesHeadline:false,lead:bond,headline:rally.title}).basis).toBe('related');
});

it('recognizes only the configured publisher masthead on the real market report',()=>{
 const raw=read('benchmarks/insight/fixtures/legacy-reader-edition-2026-12-11.json').stories.find(row=>row.id==='b39467ee8857aba0');
 expect(raw.title).toBe('Global Market Today: Asian stocks slide as AI jitters sink tech firms');
 const row={...raw,excerpt:raw.summary,publisher:raw.source};
 const body=publisherHeadlineBody(row);
 expect(body).toBe('Asian stocks slide as AI jitters sink tech firms');
 expect(readerAngleEvidence(row,body).label).toBe('Market movement');
 expect(publisherHeadlineBody({...row,url:'https://example.com/report'})).toBe(row.title);
 expect(publisherHeadlineBody({...row,title:'Asian stocks slide: Global Market Today: AI jitters'})).toBe('Asian stocks slide: Global Market Today: AI jitters');
 expect(readerAngleEvidence(row,body.replace('slide','rise')).label).not.toBe('Market movement');
 expect(row.title).toBe(raw.title);
});
