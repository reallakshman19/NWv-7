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
