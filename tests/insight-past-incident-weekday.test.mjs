import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {extractDate,inferPastIncidentWeekday} from '../src/utils/dateExtractor.js';
import {eligibleArticleWitnesses,eligiblePastWeekdayCandidates,versionEvidenceKey} from '../src/services/newsIntelligence/articleWitnesses.mjs';
import {extractArticleWitness} from '../scripts/news-intelligence/article-witness-capture.mjs';

const publication='2026-12-14T16:44:15+05:30';
const clause='The explosion took place on Sunday.';
test('the existing upcoming and exact date behavior is unchanged',()=>{
 const ref='2026-12-14';
 assert.equal(extractDate('The workshop starts this Sunday.',ref)?.startKey,'2026-12-20');
 assert.equal(extractDate(clause,ref),null);
 assert.equal(extractDate('The explosion occurred on 13 December 2026.',ref)?.startKey,'2026-12-13');
 const cases=JSON.parse(readFileSync(new URL('../src/intelligence/relativeDates.fixture.json',import.meta.url)));
 const zones={Chennai:'Asia/Kolkata',Muscat:'Asia/Muscat'};
 for(const c of cases){
  const ref=zones[c.location]?new Intl.DateTimeFormat('en-CA',{timeZone:zones[c.location],year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(c.publishedAt)):c.publishedAt.slice(0,10);
  assert.equal(extractDate(c.text,ref)?.startKey??null,c.day,c.text);
 }
});
test('past Sunday follows the publication calendar, and is inferred only',()=>{
 const actual=inferPastIncidentWeekday(clause,publication);
 assert.deepEqual(actual,{dateKey:'2026-12-13',confidence:'inferred',basis:'past-weekday',referenceDay:'2026-12-14',matchedText:'on sunday'});
 // Local Monday, still Sunday in UTC. Must resolve against the local day.
 assert.equal(inferPastIncidentWeekday(clause,'2026-12-14T00:20:00+05:30')?.dateKey,'2026-12-13');
 assert.equal(inferPastIncidentWeekday('The explosion happened on Wednesday.','2027-01-01T00:20:00+05:30')?.dateKey,'2026-12-30');
});
test('unbound, competing, future and ambiguous weekday readings abstain',()=>{
 for(const bad of [
  'The minister visited the explosion site on Sunday.',
  'The explosion took place. Rescue resumed on Sunday.',
  'The explosion occurred at the site; rescue starts this Sunday.',
  'The explosion occurred; another explosion happened on Sunday.',
  'The explosion occurred on Sunday, not Saturday.',
  'The explosion occurred on Sunday, 13 December 2026.',
  'The explosion will occur on Sunday.',
  'The historical explosion happened on Sunday.',
  'The explosion happened. The minister said the rescue would resume on Sunday.',
 ])assert.equal(inferPastIncidentWeekday(bad,publication),null,bad);
 for(const clock of [null,'2026-12-14','2026-12-14T16:44:15','2026-12-14T00:01:00Z','2026-12-14T00:01:00-00:00','2026-12-14T24:00:00+05:30','2026-02-30T16:44:15+05:30','2026-12-13T16:44:15+05:30'])
  assert.equal(inferPastIncidentWeekday(clause,clock),null,clock);
});
test('only exact source-version capture receives a candidate, never the syndicated counterpart',()=>{
 const url='https://paper.example/news/item-a',other='https://paper.example/news/item-b',stamp=Date.parse(publication);
 const report={url,title:'Underground coal mine rescue update',summary:'A mining rescue is underway.',publishedAt:stamp,firstObservedAt:stamp+1000};
 const policy=JSON.parse(readFileSync(new URL('../config/news_intelligence.json',import.meta.url))).mentionPolicy;
 const observedAt=stamp+600000,rows=[],clocks=[];
 const check=(u,body,meta=publication)=>{
  const doc={ '@type':'NewsArticle',url:u,headline:report.title,datePublished:meta,articleBody:body };
  const html='<link rel="canonical" href="'+u+'"><script type="application/ld+json">'+JSON.stringify(doc)+'</script>';
  extractArticleWitness({html,target:new URL(u),hosts:new Set(['paper.example']),report:{...report,url:u},policy,observedAt,
   pageSha256:'a'.repeat(64),onInferredDate:r=>rows.push(r),onPublicationClock:r=>clocks.push(r)});
 };
 check(url,'The story reported a rescue.'+clause+'Relatives awaited further updates.');check(other,'The mine explosion was reported in the briefing.');
 check(url,clause,'2026-12-13T16:44:15+05:30');
 check(url,clause+'\nThe explosion happened on Saturday.');
 check(url,'The explosion happened on Sunday? Relatives awaited further updates.');
 check(url,'No explosion happened on Sunday.');
 check(url,'The explosion happened before crews arrived on Sunday.');
 assert.equal(rows.length,1);
 const [row]=rows,ledger={version:1,records:[],relativeDateRecords:rows,publicationClockRecords:clocks.filter(c=>c.pageSha256===row.pageSha256&&c.url===url).slice(0,1)};
 assert.equal(row.dateKey,'2026-12-13');assert.equal(row.occurrenceBinding,'unverified');
 assert.equal(row.reportKey,versionEvidenceKey(report));
 assert.equal(eligiblePastWeekdayCandidates(ledger,[report],observedAt-1).size,0);
 assert.equal(eligiblePastWeekdayCandidates(ledger,[report,{...report,url:other}],observedAt).size,1);
 assert.equal(eligiblePastWeekdayCandidates(ledger,[{...report,summary:'Changed article'}],observedAt).size,0);
 assert.equal(eligiblePastWeekdayCandidates({...ledger,relativeDateRecords:[row,row]},[report],observedAt).size,0);
 assert.equal(eligibleArticleWitnesses(ledger,[report],observedAt).size,0);
});

test('article sentence splitting does not turn an absolute-date question into evidence',()=>{
 const url='https://paper.example/news/exact-date-question',stamp=Date.parse(publication);
 const report={url,title:'Underground coal mine rescue update',summary:'Officials issued a statement.',publishedAt:stamp,firstObservedAt:stamp};
 const policy=JSON.parse(readFileSync(new URL('../config/news_intelligence.json',import.meta.url))).mentionPolicy;
 const run=articleBody=>extractArticleWitness({
  html:'<link rel="canonical" href="'+url+'"><script type="application/ld+json">'+JSON.stringify({'@type':'NewsArticle',url,headline:report.title,datePublished:publication,articleBody})+'</script>',
  target:new URL(url),hosts:new Set(['paper.example']),report,policy,observedAt:stamp+1000,pageSha256:'a'.repeat(64),
 });
 const sentence='An explosion occurred at Silvergate No. 3 Colliery on 13 December 2026';
 assert.equal(run(sentence+'. Local reports followed.')?.precision,'dated-unit');
 assert.notEqual(run(sentence+'? Local reports followed.')?.precision,'dated-unit');
});
