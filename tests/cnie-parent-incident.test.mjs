import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../config/news_intelligence.json' with {type:'json'};
import {extractEventMentions} from '../src/services/newsIntelligence/eventMentions.mjs';
import {prepareEventMentionIndex} from '../src/services/newsIntelligence/eventMentionIndex.mjs';
import {sourceLocalParentIncidentLinks,verifiedEpisodeAnchors} from '../src/services/newsIntelligence/parentIncident.mjs';
const policy=config.mentionPolicy;
const article=(url,sourceGroup,title,summary='',publishedAt=0)=>({url,sourceGroup,title,summary,publishedAt});
const a=article('a','p1','Emergency crews continue rescue after Mapleton mine blast');
const b=article('b','p2','Unions demand inquiry into Mapleton mine blast');
const c=article('c','p3','Investigation opens after blast at the Mapleton coal mine');
const d=article('d','p4','Emergency crews continue rescue after Riverdale mine blast');
const e=article('e','p5','News roundup in the region','Emergency crews respond to Mapleton mine blast');
const f=article('f','p6','Anniversary recalls Mapleton mine blast');
const g=article('g','p7','Mine blast draws union response','');
const h=article('h','p8','Unions demand inquiry into Mapleton mine blast','',7*24*3600000);
test('binds rescue and accountability to one named parent, without flattening roles',()=>{
 const [x]=extractEventMentions(a,policy).parentIncidents;
 const [y]=extractEventMentions(b,policy).parentIncidents;
 assert.equal(x.key,y.key);assert.equal(x.role,'response');assert.equal(y.role,'accountability');
 assert.equal(extractEventMentions(c,policy).parentIncidents[0].key,y.key);
});
test('corroboration authorizes parent identity, but no weak transitive or context-only bridge',()=>{
 const reports=[a,b,c,d,e,f,g,h];
 const frames=new Map(reports.map(r=>[r.url,extractEventMentions(r,policy)]));
 const candidates=reports.filter(r=>r!==c).map(r=>({id:r.url,anchorUrl:r.url,memberUrls:[r.url,'c']}));
 const links=sourceLocalParentIncidentLinks({reports,candidates,frames});
 assert.deepEqual(links.map(({leftId,rightId})=>[leftId,rightId]),[['a','b']]);
 assert.deepEqual(verifiedEpisodeAnchors({candidateIds:['a','b','d'],anchorUrls:['a','b','d']},links),[['a','b']]);
});
test('a shared name alone is not enough without an independent corroborator or reciprocal graph',()=>{
 const reports=[a,b,{...c,sourceGroup:undefined}];
 const frames=new Map(reports.map(r=>[r.url,extractEventMentions(r,policy)]));
 const candidates=[a,b].map(r=>({id:r.url,anchorUrl:r.url,memberUrls:[r.url,'c']}));
 assert.equal(sourceLocalParentIncidentLinks({reports,candidates,frames}).length,0);
 assert.equal(sourceLocalParentIncidentLinks({reports,candidates,frames,baseLinks:[{leftId:'a',rightId:'b'}]}).length,1);
});
test('prior mention frames cannot silently suppress the new parent binding',()=>{
 const previous={policyKey:JSON.stringify(policy),entries:[['a',{key:JSON.stringify([a.title,a.summary,null,null,null]),frame:{url:'a',mentions:[],scopes:[]}}]]};
 const fresh=prepareEventMentionIndex({reports:[a],policy,previous});
 assert.equal(fresh.metrics.computed,1);
 assert.equal(fresh.frames.get('a').parentIncidents.length,1);
 assert.equal(prepareEventMentionIndex({reports:[a],policy,previous:fresh.cache}).metrics.reused,1);
});


test('cross-publisher named facility witnesses bind only the matched locality and episode',()=>{
 const p=article('city','p1','Unions demand inquiry into Mapleton mine blast');
 const q=article('facility','p2','Broadland coal mine blast prompts rescue','A blast at the Firgrove coal mine trapped workers');
 const h1=article('h1','p3','Rescue updates','Rescue followed the explosion at the Firgrove coal mine in Mapleton.');
 const h2=article('h2','p4','Mapleton mine blast prompts rescue','Rescuers entered Firgrove No. 3 Colliery in Mapleton’s Northgate area following a mine blast.');
 const r=[p,q,h1,h2],frames=new Map(r.map(x=>[x.url,extractEventMentions(x,policy)]));
 const rows=[p,q].map(x=>({id:x.url,anchorUrl:x.url,memberUrls:[x.url,'h1','h2']}));
 const links=sourceLocalParentIncidentLinks({reports:r,candidates:rows,frames,mentionPolicy:policy});
 assert.equal(links.length,1);
 assert.equal(links[0].evidence.aliases.length,2);
 const onePublisher=r.map(x=>x===h2?{...x,sourceGroup:h1.sourceGroup}:x);
 assert.equal(sourceLocalParentIncidentLinks({reports:onePublisher,candidates:rows,frames,mentionPolicy:policy}).length,0);
 const old=[p,{...q,publishedAt:7*24*3600000},h1,h2];
 assert.equal(sourceLocalParentIncidentLinks({reports:old,candidates:rows,frames,mentionPolicy:policy}).length,0);
});

