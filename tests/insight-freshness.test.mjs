import test from 'node:test';
import assert from 'node:assert/strict';
import {projectInsightFreshness as select} from '../src/services/newsIntelligence/insightFreshness.mjs';
const H=3600000, now=1800000000000;
const article=id=>({id,title:`Headline ${id}`,anchorUrl:`https://example.com/${id}`,detail:`${id}.json`});
const old=article('old'),fresh=article('fresh'),update=article('new'),foreign=article('foreign');
const edition=(age,...rs)=>({rankedAt:now-age*H,rows:rs.map(x=>({url:x.anchorUrl}))});
const receipt={anchorUrl:old.anchorUrl,updateUrl:update.anchorUrl,eventId:'event/verified',firstReportedAt:now-24*H,observedAt:now-23*H};
const ctx={ranked:[old,fresh],rankLedger:[edition(49,old),edition(2,old,fresh)],referenceMs:now};
const output=extra=>select({...ctx,...extra});
test('48h boundary is inclusive; archived reentry does not reset first rank',()=>{
 const q=output({rankLedger:[edition(2,old,fresh),edition(48,old),edition(-1,foreign)]});
 assert.deepEqual(q.stories,[old,fresh]);assert.equal(q.decisions[0].firstRankedAt,now-48*H);
 assert.deepEqual(output().stories,[fresh]);assert.equal(q.clock.persistentAcrossArchiveRetention,false);
});
test('24h verified update is inclusive; old headline survives only as context',()=>{
 const result=output({verifiedUpdates:[receipt],updateRows:[update]});
 assert.deepEqual(result.stories.map(x=>x.id),['fresh','new']);assert.deepEqual(result.stories[1].alternateBriefings,[old]);
 assert.equal(result.decisions[0].reason,'verified-material-update');
 assert.deepEqual(output({verifiedUpdates:[{...receipt,firstReportedAt:receipt.firstReportedAt-1}],updateRows:[update]}).stories,[fresh]);
});
test('reprint observation, future receipts and reused article URLs cannot refresh an old issue',()=>{
 for(const r of [{...receipt,firstReportedAt:now-47*H,observedAt:now},{...receipt,observedAt:now+1},{...receipt,updateUrl:old.anchorUrl}])
  assert.deepEqual(output({verifiedUpdates:[r],updateRows:[update]}).stories,[fresh]);
});
test('missing or conflicting certificates and renderable rows abstain',()=>{
 for(const [verifiedUpdates,updateRows] of [
  [[],[update]],[[receipt],[]],[[receipt],[{...update,detail:null}]],[[receipt,receipt],[update]],
  [[receipt],[{...update,eventId:'foreign-event'}]],[[receipt,{...receipt,anchorUrl:foreign.anchorUrl}],[update]],
  [[receipt],[update,{...update,title:'conflict'}]],
 ])
  assert.deepEqual(output({verifiedUpdates,updateRows}).stories,[fresh]);
});
test('cap never fills vacant slots from expired or unproven candidates; inputs are preserved',()=>{
 const freeze=x=>{if(x&&typeof x==='object'){Object.values(x).forEach(freeze);Object.freeze(x);}return x;};
 const inputs=freeze({ranked:[old,fresh,foreign],rankLedger:[edition(49,old),edition(1,fresh)],referenceMs:now,limit:3});
 assert.deepEqual(select(inputs).stories,[fresh]);
 assert.deepEqual(select({...inputs,limit:0}).stories,[]);
 assert.deepEqual(inputs.ranked,[old,fresh,foreign]);
});


test('a continuation never borrows an expired rank; a ranked update keeps its own slot',()=>{
 const lead={...update,rank:7};
 const rankedOld={...old,rank:1};
 const result=output({ranked:[rankedOld,fresh,lead],rankLedger:[edition(49,old),edition(2,fresh,lead)],verifiedUpdates:[receipt]});
 assert.deepEqual(result.stories.map(x=>x.id),['fresh','new']);
 assert.equal(result.stories[1].rank,7);
 assert.equal(result.stories[1].alternateBriefings[0].id,'old');
 assert.equal(result.stories[1].alternateBriefings[0].rank,undefined);
 assert.equal(result.decisions.filter(x=>x.selectedUrl===lead.anchorUrl).length,2);
});

test('an unranked update can make a full list only on its independent comparable priority',()=>{
 const ranked=[{...old,ageRanking:{adjustedRank:1}},{...fresh,ageRanking:{adjustedRank:4}}];
 const input={ranked,verifiedUpdates:[receipt],limit:1};
 assert.deepEqual(output({...input,updateRows:[update]}).stories.map(x=>x.id),['fresh']);
 assert.deepEqual(output({...input,updateRows:[{...update,ageRanking:{adjustedRank:8}}]}).stories.map(x=>x.id),['fresh']);
 assert.deepEqual(output({...input,updateRows:[{...update,ageRanking:{adjustedRank:3}}]}).stories.map(x=>x.id),['new']);
});

test('fresh representatives of the same existing issue consume only one slot',()=>{
 const clock=Date.UTC(2026,11,17);
 const a={id:'group',anchorUrl:'https://a.example/x',title:'Fresh lead',detail:'a'};
 const b={id:'b',anchorUrl:'https://b.example/x',title:'Another take',detail:'b'};
 const c={id:'c',anchorUrl:'https://c.example/x',title:'Another issue',detail:'c'};
 const rows=[{...a,issueGroup:'group'},{...b,issueGroup:'group'},{...c,issueGroup:'c'}];
 const result=select({ranked:rows,rankLedger:[{rankedAt:clock-1000,rows:rows.map(row=>({url:row.anchorUrl}))}],
  referenceMs:clock,limit:2});
 assert.deepEqual(result.stories.map(row=>row.id),['group','c']);
 assert.deepEqual(result.stories[0].alternateBriefings.map(row=>row.id),['b']);
 assert.equal(rows[0].alternateBriefings,undefined);
});
