import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { collapseUpAheadSourceCopies, verifiedSourceCopyLinks } from '../src/services/upAheadSourceCopies.js';
import { upAheadOccurrenceKey } from '../src/services/upAheadLifecycle.js';
const fixtures = ['dec13','dec17'].map(name => JSON.parse(readFileSync(new URL(
  `../benchmarks/upahead/source-copies/${name}.json`, import.meta.url,
), 'utf8')));
for (const f of fixtures) {
  test(`same published source record collapses with original URLs retained (${f.commit.slice(0,7)})`, () => {
    const rows=f.cases.sameArticle, before=JSON.stringify(rows);
    const got=collapseUpAheadSourceCopies(rows);
    assert.equal(got.length,1);
    assert.equal(got[0].id,rows[0].id);
    assert.deepEqual(verifiedSourceCopyLinks(got[0]).sort(),rows.map(x=>x.url).sort());
    assert.deepEqual(collapseUpAheadSourceCopies(rows.slice().reverse()),got);
    assert.deepEqual(collapseUpAheadSourceCopies(got),got);
    assert.equal(JSON.stringify(rows),before);
  });
  test(`same-title distinct tokens and different workshops in one slot stay separate (${f.commit.slice(0,7)})`, () => {
    for(const key of ['sameTitleDifferentTokens','differentWorkshopsSameSlot','crossCategoryUnverified']){
      const rows=f.cases[key];
      if(rows)assert.deepEqual(collapseUpAheadSourceCopies(rows),rows);
    }
  });
}
const [a,b]=fixtures[1].cases.sameArticle;
test('changed source, date, category, session, venue, or validity cannot collapse an article copy',()=>{
  for(const change of [{source:'Other publisher'},{eventDateKey:'2026-12-18'},
    {category:'alerts'},{sessionId:'another-slot'},{venue:'Another venue'},{expiryAt:42},
    {occurrenceKey:'explicit-stored-id'},{summary:'New published terms'},{sourceObservationId:'different'}]){
    assert.equal(collapseUpAheadSourceCopies([a,{...b,...change}]).length,2,JSON.stringify(change));
  }
});
test('distinct or unrecognized URL fields and unsafe link receipts fail closed',()=>{
  for(const url of [b.url+'&session=2',b.url+'#second-slot', b.url.replace('news.google.com','news.google.com.evil.test'),
    b.url.replace(/\?.*$/,'x?oc=5'), b.url.replace('https:','http:')]){
    assert.equal(collapseUpAheadSourceCopies([a,{...b,url}]).length,2,url);
  }
  assert.deepEqual(verifiedSourceCopyLinks({...a,sourceCopyRecords:[{url:'javascript:alert(1)'},
    {url:fixtures[1].cases.sameTitleDifferentTokens[0].url}]}),[]);
});
test('ordinary projection-generated occurrence keys are not treated as organizer identity',()=>{
  const rows=[a,b].map(x=>{const item={...x,link:x.url,publicationOnlyId:true};return {...item,occurrenceKey:upAheadOccurrenceKey(item)};});
  assert.equal(collapseUpAheadSourceCopies(rows).length,1);
});
