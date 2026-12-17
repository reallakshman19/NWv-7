import test from 'node:test';
import assert from 'node:assert/strict';
import {parseSourcePublicationClock} from '../src/utils/sourcePublicationClock.js';
import {extractArticleWitness} from '../scripts/news-intelligence/article-witness-capture.mjs';
import {eligiblePublicationClocks,eligibleArticleWitnesses,eligiblePastWeekdayCandidates} from '../src/services/newsIntelligence/articleWitnesses.mjs';

const source='2026-12-14T00:20:00.123+05:30';
const stamp=Date.parse(source);
const url='https://paper.example/news/clock';
const report={url,title:'Coal mine rescue report issued',summary:'Statement from the rescue team.',publishedAt:stamp,firstObservedAt:stamp+10};
const observedAt=stamp+1200;
const pageSha256='a'.repeat(64);
function capture({clock=source,meta,body='',target=url,archive=report,after=observedAt,attrs={}}={}){
 const doc={'@type':'NewsArticle',url,headline:report.title,datePublished:clock,articleBody:body,...attrs};
 const article='<link rel="canonical" href="'+url+'">'+(meta?'<meta property="article:published_time" content="'+meta+'">':'')+
 '<script type="application/ld+json">'+JSON.stringify(doc)+'</script>';
 const rows=[],dates=[];
 extractArticleWitness({html:article,target:new URL(target),hosts:new Set(['paper.example']),report:archive,policy:{nonPlaceWords:[]},observedAt:after,pageSha256,
  onPublicationClock:r=>rows.push(r),onInferredDate:r=>dates.push(r)});
 return {rows,dates};
}
test('retains the exact numeric offset and local date, not the UTC calendar day',()=>{
 assert.deepEqual(parseSourcePublicationClock(source),{sourceTimestamp:source,localDate:'2026-12-14',offset:'+05:30',epochMs:stamp});
 assert.equal(parseSourcePublicationClock('2026-12-14T00:20-05:00')?.offset,'-05:00');
 assert.equal(parseSourcePublicationClock('2026-12-14T00:20+00:00')?.offset,'+00:00');
 assert.equal(parseSourcePublicationClock('2026-12-14T00:20+0530')?.sourceTimestamp,'2026-12-14T00:20+0530');
 assert.equal(parseSourcePublicationClock('2026-12-14T00:20+0530')?.offset,'+05:30');
 assert.equal(parseSourcePublicationClock('2026-12-14T00:20-0000'),null);
 for(const x of ['2026-12-14T00:20Z','2026-12-14T00:20','2026-12-14T00:20-00:00','2026-12-14T00:20+14:01','2026-12-14T00:20+23:00','2026-02-30T00:20+05:30','2026-12-14T24:20+05:30'])assert.equal(parseSourcePublicationClock(x),null,x);
});
test('audits the clock independently of article text or an incident assertion',()=>{
 const a=capture({meta:new Date(stamp).toISOString()});
 assert.equal(a.rows[0]?.sourceTimestamp,source);
 assert.equal(a.rows[0]?.pageSha256,pageSha256);
 assert.equal(a.dates.length,0);
 const b=capture({body:'The explosion took place on Sunday.'});
 assert.equal(b.dates[0]?.dateKey,'2026-12-13');
 assert.equal(b.dates[0]?.sourceTimestamp,source);
 assert.equal(b.dates[0]?.occurrenceBinding,'unverified');
});
test('rejects unverified clocks, other versions, contradictory clocks, and late observations',()=>{
 const vals=[{clock:new Date(stamp).toISOString()},{clock:'',attrs:{dateModified:source}},
 {target:'https://paper.example/news/copy'}, {archive:{...report,publishedAt:stamp+60001}},
 {meta:'2026-12-14T00:20:00+06:00'}, {meta:'2026-12-13T18:50:00.123+00:00'},
 {after:stamp+1},{attrs:{isAccessibleForFree:false}}];
 for(const x of vals)assert.equal(capture({...x,body:'The explosion took place on Sunday.'}).rows.length,0,JSON.stringify(x));
});
test('receipt eligibility enforces source version, as-of time and integrity',()=>{
 const [r]=capture().rows;
 const run=(records=[],sources=[report],asOf=observedAt)=>eligiblePublicationClocks({version:1,records:[],publicationClockRecords:records},sources,asOf);
 assert.equal(run([r]).get(url),r);
 assert.equal(run([r],[report],observedAt-1).size,0);
 assert.equal(run([r],[{...report,summary:'Different version.'}]).size,0);
 for(const bad of [{offset:'+00:00'},{localDate:'2026-12-13'},{pageSha256:'bad'},{articlePublishedAt:stamp+1},{observedAt:stamp}])assert.equal(run([{...r,...bad}]).size,0);
 assert.equal(run([r,{...r,offset:'+00:00'}]).size,0);
 assert.equal(eligiblePublicationClocks({version:1,records:[]},[report],observedAt).size,0);
 assert.equal(eligibleArticleWitnesses({version:1,records:[],publicationClockRecords:[r]},[report],observedAt).size,0);
});

test('rejects missing, changed or mismatched clock evidence before reusing a weekday',()=>{
 const {rows:[clock],dates:[date]}=capture({body:'The explosion took place on Sunday.'});
 const eligible=(dateRows,clocks= [clock])=>eligiblePastWeekdayCandidates({version:1,relativeDateRecords:dateRows,publicationClockRecords:clocks},[report],observedAt);
 assert.equal(eligible([date]).get(url)?.dateKey,'2026-12-13');
 assert.equal(eligible([date],[]).size,0);
 for(const bad of [
   {dateKey:'2026-12-12'},
   {matchedText:'on saturday'},
   {sourceTimestamp:null},
   {pageSha256:'b'.repeat(64)},
   {observedAt:observedAt-1},
 ])assert.equal(eligible([{...date,...bad}]).size,0,JSON.stringify(bad));
 assert.equal(eligible([date],[clock,clock]).size,0);
});
