import {test} from 'vitest';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {extractArticleWitness} from '../../scripts/news-intelligence/article-witness-capture.mjs';
import {articleParentMentions} from './newsIntelligence/articleWitnesses.mjs';

const url='https://paper.example/report',target=new URL(url),hosts=new Set([target.hostname]);
const published='2026-12-18T08:00:00Z',publishedAt=Date.parse(published);
const title='Regional mine incident under investigation';
const report={url,title,publishedAt,firstObservedAt:publishedAt+1000};
const policy=JSON.parse(readFileSync(new URL('../../config/news_intelligence.json',import.meta.url))).mentionPolicy;
const first='An explosion occurred at the Meridian No. 3 Mine on December 13, 2026';
const distinct='explosion occurred at the Meridian No. 2 Mine on December 18, 2026';
const capture=(articleBody)=>{
 const data={'@type':'NewsArticle',url,headline:title,articleBody,datePublished:published,dateModified:published,isAccessibleForFree:true};
 const html='<link rel="canonical" href="'+url+'"><script type="application/ld+json">'+JSON.stringify(data)+'</script>';
 let rejection;
 const witness=extractArticleWitness({html,target,hosts,report,policy,observedAt:publishedAt+2000,
  pageSha256:'a'.repeat(64),onReject:x=>{rejection=x;},prospectiveClocks:true});
 return {witness,rejection};
};

test('full article extraction rejects another unit after adjacent separators',()=>{
 for(const bridge of ['; another ','; meanwhile, an ','; after which an ','; an ','; Rescue continued; meanwhile, an ','. An ']){
  const body=first+bridge+distinct;
  assert.deepEqual(capture(body),{witness:null,rejection:'competing-incidents'},bridge);
  assert.deepEqual(articleParentMentions(url,{precision:'dated-unit',spans:[body]},policy),[],bridge);
 }
});

test('a conflicting undated unit or a different explicit date abstains',()=>{
 for(const body of [first+'; meanwhile, an '+distinct.replace(' on December 18, 2026',''),
  first+'; meanwhile, an '+distinct.replace('No. 2','No. 3')]){
  assert.deepEqual(capture(body),{witness:null,rejection:'competing-incidents'});
  assert.deepEqual(articleParentMentions(url,{precision:'dated-unit',spans:[body]},policy),[]);
 }
});

test('one dated incident plus a later rescue date still links only the blast',()=>{
 const {witness,rejection}=capture(first+'; meanwhile, rescue teams returned on December 18, 2026');
 assert.equal(rejection,undefined);
 assert.equal(witness.precision,'dated-unit');
 const [mention]=articleParentMentions(url,witness,policy);
 assert.equal(mention.unit,'3');
 assert.equal(mention.occurrenceDate,'2026-12-13');
});
