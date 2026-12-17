import {test} from 'node:test';
import assert from 'node:assert/strict';
import {relatedCoverageForEdition} from '../src/services/insightRelatedCoverage.mjs';
const u=id=>`https://news${id%3}.example/${id}`;
const row=(id,own,related,extra={})=>({id,issueGroup:id,anchorUrl:u(own),rankAnchors:[{url:u(own)}],
 memberUrls:[u(own),...related.map(u)],...extra});
const a=row('a',1,[2,5,6,7]), b=row('b',2,[1,5,6,7]);
test('reciprocal direct evidence returns only browse links and leaves ranks and data intact',()=>{
 const rows=[a,b]; const before=structuredClone(rows);
 assert.deepEqual(relatedCoverageForEdition(rows).get('a'),[{storyId:'b',position:2,sharedReportCount:3}]);
 assert.deepEqual(rows,before);
});
test('substantial bilateral exact overlap can support related coverage without shared anchors',()=>{
 const rows=[row('a',1,[5,6,7,9]),row('b',2,[5,6,7,10])];
 assert.equal(relatedCoverageForEdition(rows).get('a').length,1);
});
test('small overlap with broad unrelated story is not enough',()=>{
 const rows=[a,row('big',3,[5,6,7,...Array.from({length:50},(_,i)=>20+i)])];
 assert.deepEqual(relatedCoverageForEdition(rows).get('a'),[]);
});
test('mere knowledge of each anchor without three other reports is not enough',()=>{
 assert.deepEqual(relatedCoverageForEdition([row('a',1,[2,5,6]),row('b',2,[1,5,6])]).get('a'),[]);
});
test('same publisher alone is insufficient; duplicate URLs do not inflate evidence',()=>{
 assert.deepEqual(relatedCoverageForEdition([row('a',1,[2,6,9,12]),row('b',2,[1,6,9,12])]).get('a'),[]);
 assert.deepEqual(relatedCoverageForEdition([row('a',1,[2,5,5,6]),row('b',2,[1,5,6,6])]).get('a'),[]);
});
test('does not link through an intervening story',()=>{
 const aa=row('a',1,[5,6,7]), bb=row('b',2,[5,6,7,8,9,10]), cc=row('c',3,[8,9,10]);
 const r=relatedCoverageForEdition([aa,bb,cc]);assert.deepEqual(r.get('a').map(x=>x.storyId),['b']);
 assert.deepEqual(r.get('c').map(x=>x.storyId),['b']);
});
test('already-grouped alternate briefings and verified different incidents are omitted',()=>{
 assert.deepEqual(relatedCoverageForEdition([a,{...b,issueGroup:'a'}]).get('a'),[]);
 assert.deepEqual(relatedCoverageForEdition([{...a,alternateBriefings:[b]},b]).get('a'),[]);
 assert.deepEqual(relatedCoverageForEdition([{...a,episodeId:'a',episodeStatus:'source-supported'},
  {...b,episodeId:'b',episodeStatus:'source-supported'}]).get('a'),[]);
});
test('keeps the original displayed order, not overlap score order',()=>{
 const c=row('c',3,[1,2,5,6,7,8,9]);
 const r=relatedCoverageForEdition([a,c,b]);
 assert.deepEqual(r.get('a').map(r=>r.position),[2,3]);
});
test('rejects invalid editions and nonreport URL schemes',()=>{
 assert.equal(relatedCoverageForEdition([a,a]).size,0);
 assert.equal(relatedCoverageForEdition([null]).size,0);
 assert.equal(relatedCoverageForEdition(Array.from({length:25},(_,i)=>row(String(i),i,[]))).size,0);
 const bad=['javascript:alert(1)','https://user@example.test/1','file:///1'];
 assert.deepEqual(relatedCoverageForEdition([row('a',1,[],{memberUrls:[u(1),...bad]}),
  row('b',2,[],{memberUrls:[u(2),...bad]})]).get('a'),[]);
});
