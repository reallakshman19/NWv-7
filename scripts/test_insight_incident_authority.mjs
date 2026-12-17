import test from 'node:test';
import assert from 'node:assert/strict';
import {applyIncidentAuthority,publicationEpisodeCores} from '../src/services/insightIncidentAuthority.mjs';
import {selectDistinctIssues} from '../src/services/insightIssuePresentation.mjs';
const row=(id,rank,rankAnchors=[{url:id,rank}])=>({id,detail:'detail-'+id,title:id,anchorUrl:id,rankAnchors,memberUrls:[id,'source-'+id],issueGroup:'legacy-'+id});
const registry=(...active)=>({active});
const ep=(id,anchorUrls,verifiedAnchorUrls=anchorUrls)=>({id,anchorUrls,verifiedAnchorUrls});
test('one confirmed parent card keeps its original ranked lead, complete alternate details and source scopes',()=>{
 const input=[row('a',3),row('b',7),row('c',9),row('d',11)];const bytes=JSON.stringify(input);
 const p=applyIncidentAuthority(input,registry(ep('episode:1',['a','b','d'])));
 const out=selectDistinctIssues(p.stories,10);
 assert.deepEqual(out.map(x=>x.id),['a','c']);
 assert.deepEqual(out[0].alternateBriefings.map(b=>[b.id,b.detail]),[['b','detail-b'],['d','detail-d']]);
 assert.deepEqual(p.stories.map(x=>x.memberUrls),input.map(x=>x.memberUrls));
 assert.equal(out[0].episodeId,'episode:1');assert.equal(p.verifiedBriefings,3);
 assert.equal(JSON.stringify(input),bytes);
});
test('provisional lexical, conflicted, unknown and mixed-scope anchors cannot authorize suppression',()=>{
 const input=[row('a',1,[{url:'a',rank:1},{url:'z',rank:2}]),row('b',3),row('c',4),row('d',5),row('e',6)];
 const p=applyIncidentAuthority(input,registry(ep('ep:1',['a','b','c'],['a','b','invented']),ep('ep:2',['c','d'],['c','d']),ep('ep:3',['q','d'],['q','d']),{id:'provisional',anchorUrls:['z','e']}));
 assert.deepEqual(p.stories.map(r=>r.episodeId),[null,'ep:1','ep:2',null,null]);
 assert.equal(selectDistinctIssues(p.stories,10).length,5);
});
test('a previous published group remains available when no new authority is warranted',()=>{
 const a=row('a',1),b={...row('b',2),issueGroup:a.issueGroup};
 const p=applyIncidentAuthority([a,b],registry(ep('episode:1',['a','b'],[])));
 const out=selectDistinctIssues(p.stories,10);
 assert.equal(out.length,1);assert.equal(out[0].episodeStatus,'unresolved');
 assert.equal(out[0].alternateBriefings[0].id,'b');
});

test('verified cores never flatten a common provisional episode and omit ambiguous votes',()=>{
 const candidates=['a','b','c','d','e','f'].map(x=>row(x,1));
 const input=[{anchorUrls:['a','b','c','d','e','f'],verifiedAnchorGroups:[['a','b'],['c','d'],['e','f'],['e','b']]}];
 assert.deepEqual(publicationEpisodeCores(input,candidates).map(e=>e.anchorUrls),[['c','d']]);
 const disjoint=[{...input[0],verifiedAnchorGroups:[['a','b'],['c','d']]}];
 assert.deepEqual(publicationEpisodeCores(disjoint,candidates).map(e=>e.anchorUrls),[['a','b'],['c','d']]);
});

test('partial authority cannot fracture a legacy group or hide an unresolved briefing',()=>{
 const a=row('a',1), b={...row('b',2),issueGroup:a.issueGroup},c=row('c',3);
 const p=applyIncidentAuthority([a,b,c],registry(ep('episode:1',['a','c'])));
 assert.deepEqual(p.stories.map(r=>r.issueGroup),[a.issueGroup,a.issueGroup,c.issueGroup]);
 assert.deepEqual(p.stories.map(r=>r.episodeId),['episode:1',null,'episode:1']);
 assert.deepEqual(p.presentation,{heldLegacyGroups:1,mergedLegacyGroups:0,mergedEpisodes:0});
 assert.deepEqual(selectDistinctIssues(p.stories,10)[0].alternateBriefings.map(r=>r.id),['b']);
});

test('a legacy group with competing verified IDs cannot bridge distinct incidents',()=>{
 const a=row('a',1), b={...row('b',2),issueGroup:a.issueGroup},c=row('c',3),d=row('d',4);
 const p=applyIncidentAuthority([a,b,c,d],registry(ep('episode:1',['a','c']),ep('episode:2',['b','d'])));
 assert.equal(new Set(p.stories.map(r=>r.issueGroup)).size,3);
 assert.deepEqual(p.stories.map(r=>r.episodeId),['episode:1','episode:2','episode:1','episode:2']);
 assert.equal(p.presentation.mergedLegacyGroups,0);
});

test('whole groups may converge without changing rank, source custody or their members',()=>{
 const a=row('a',1), b={...row('b',4),issueGroup:a.issueGroup}, c=row('c',2),d=row('d',3);
 const order=[a,c,d,b],p=applyIncidentAuthority(order,registry(ep('episode:1',['a','b','c'])));
 assert.deepEqual(p.stories.map(r=>[r.id,r.detail,r.rankAnchors,r.memberUrls]),order.map(r=>[r.id,r.detail,r.rankAnchors,r.memberUrls]));
 assert.deepEqual(p.stories.map(r=>r.issueGroup),['episode:1','episode:1',d.issueGroup,'episode:1']);
 assert.deepEqual(p.presentation,{heldLegacyGroups:0,mergedLegacyGroups:2,mergedEpisodes:1});
});
