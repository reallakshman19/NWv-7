import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {classifySourceClocks,readProspectiveClockReceipt} from './prospective-source-clocks.mjs';
import {extractArticleWitness} from './article-witness-capture.mjs';

const policy=JSON.parse(readFileSync(new URL('../../config/news_intelligence.json',import.meta.url))).mentionPolicy;
const stamp='2026-12-17T05:29:10+05:30', revision='2026-12-17T05:34:10+05:30';
const url='https://example.test/article/example', title='Mine explosion prompts rescue at Lamford';
const span='An explosion occurred at Lamford No. 3 Colliery near Binfield on 16 December 2026.';
const urlObj=new URL(url), observedAt=Date.parse('2026-12-18T00:00:00Z'),cutoff=observedAt-1000;
const report={url,title,summary:title,publishedAt:Date.parse(revision),firstObservedAt:Date.parse('2026-12-17T05:36:10+05:30')};
const d={'@type':'NewsArticle',url,headline:title,datePublished:stamp,dateModified:revision,articleBody:span};
function extract(rows,{legacy=false}={}){
 const decisions=[];
 const witness=extractArticleWitness({html:`<link rel="canonical" href="${url}"><script type="application/ld+json">${JSON.stringify(rows)}</script><article><p>${span}</p></article>`,
  target:urlObj,hosts:new Set([urlObj.hostname]),report,policy,observedAt,pageSha256:'f'.repeat(64),
  prospectiveClocks:!legacy,onVersionClock:x=>decisions.push(x),onReject:x=>decisions.push(x)});
 return {witness,decisions};
}
test('canonical original carries distinct clocks and retained capture time',()=>{
 const r=extract(d);
 const bound=readProspectiveClockReceipt(r.witness,report,cutoff,observedAt);
 assert.equal(bound.reason,'archive-clock-matches-publisher-revision');
 assert.equal(bound.firstPublishedAt,Date.parse(stamp));
 assert.equal(bound.lastModifiedAt,report.publishedAt);
 assert.equal(bound.capturedAt,observedAt);
 assert.equal(extract(d,{legacy:true}).witness.versionClock,undefined);
});
test('same-entity graph duplicates may agree; conflicting clocks or bodies do not',()=>{
 const alt={...d,'@type':'LiveBlogPosting'};delete alt.articleBody;
 assert.equal(extract([d,alt]).witness.precision,'dated-unit');
 assert.equal(extract([d,{...alt,dateModified:'2026-12-17T05:35:10+05:30'}]).witness,null);
 assert.equal(extract([d,{...alt,articleBody:'Unrelated liveblog.'}]).witness,null);
 assert.equal(extract([d,{...alt,isAccessibleForFree:false}]).decisions.at(-1),'restricted-article');
});
test('missing, inverted, future and timezone-free clocks abstain',()=>{
 for(const values of [[stamp,null],[stamp,'2026-12-16T00:00:00Z'],[stamp,'2026-12-18T01:00:00Z'],
  ['2026-12-17T01:00:00',revision],['2026-02-30T01:00:00Z',revision]]){
  assert.equal(classifySourceClocks({report,firstPublished:values[0],lastModified:values[1],capturedAt:observedAt}).bound,false);
 }
});
test('a timestamp is not a passport for a different canonical report or capture',()=>{
 const r=extract(d).witness;
 assert.equal(readProspectiveClockReceipt(r,{...report,title:'A different revision'},cutoff,observedAt),null);
 assert.equal(readProspectiveClockReceipt({...r,observedAt:r.observedAt+1},report,cutoff,observedAt+1),null);
 assert.equal(readProspectiveClockReceipt(r,report,r.observedAt,observedAt),null);
 assert.equal(extract({...d,url:'https://example.test/different'}).witness,null);
});
