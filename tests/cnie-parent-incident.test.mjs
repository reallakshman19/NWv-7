import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../config/news_intelligence.json' with {type:'json'};
import {extractEventMentions} from '../src/services/newsIntelligence/eventMentions.mjs';
import {prepareEventMentionIndex} from '../src/services/newsIntelligence/eventMentionIndex.mjs';
import {sourceLocalParentIncidentLinks,verifiedEpisodeAnchors,attachUnboundIncidentReports,coalesceIncidentCores} from '../src/services/newsIntelligence/parentIncident.mjs';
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


test('different evidence neighborhoods may bind through independently witnessed specific facilities only',()=>{
 const left=article('city2','pa','Inquiry opens into Mapleton mine blast');
 const right=article('facility2','pb','Mining rescue operation update','Crews responded to a blast at the Firgrove coal mine.');
 const cityA=article('cityA','p1','News update','The explosion occurred at the Firgrove coal mine in Mapleton.');
 const cityB=article('cityB','p2','News update','The explosion occurred at the Firgrove No. 3 Colliery in Mapleton.');
 const mineA=article('mineA','p3','News update','The explosion occurred at the Firgrove No. 3 underground mine.');
 const mineB=article('mineB','p4','News update','The explosion occurred at Northgate’s Firgrove coal mine.');
 const r=[left,right,cityA,cityB,mineA,mineB], prepare=(rs)=>new Map(rs.map(x=>[x.url,extractEventMentions(x,policy)]));
 const rows=[{id:left.url,anchorUrl:left.url,memberUrls:[left.url,cityA.url,cityB.url]},{id:right.url,anchorUrl:right.url,memberUrls:[right.url,mineA.url,mineB.url]}];
 const chosen=sourceLocalParentIncidentLinks({reports:r,candidates:rows,frames:prepare(r),mentionPolicy:policy});
 assert.equal(chosen.length,1);
 assert.equal(chosen[0].evidence.facilityProof.length,2);
 const conflict=r.map(x=>x===mineB?{...x,summary:'The explosion occurred at the Firgrove No. 2 underground mine.'}:x);
 assert.equal(sourceLocalParentIncidentLinks({reports:conflict,candidates:rows,frames:prepare(conflict),mentionPolicy:policy}).length,0);
 const weak=r.map(x=>x===mineB?{...x,sourceGroup:mineA.sourceGroup}:x);
 assert.equal(sourceLocalParentIncidentLinks({reports:weak,candidates:rows,frames:prepare(weak),mentionPolicy:policy}).length,0);
});

test('unbound title requires a reciprocal direct edge, shared independent site witnesses and one frozen parent',()=>{
 const incident=article('precise','np','Rescue update','Crews responded to a blast at the Firgrove coal mine.');
 const core=article('core','cp','Developments following the Mapleton mine blast');
 const title=article('title','tp','Regional Coal Mine Explosion Live Updates');
 const downstream=article('downstream','tp2','Local Coal Mine Explosion Updates');
 const witness1=article('w1','wp1','Report','The explosion occurred at the Firgrove No. 3 underground mine.');
 const witness2=article('w2','wp2','Report','The explosion occurred at Northgate’s Firgrove coal mine.');
 const reports=[incident,core,title,downstream,witness1,witness2];
 const frames=new Map(reports.map(r=>[r.url,extractEventMentions(r,policy)]));
 for(const x of [title,downstream])frames.set(x.url,{...frames.get(x.url),parentIncidents:[]});
 const candidates=[incident,core,title,downstream].map(r=>({id:r.url,anchorUrl:r.url,memberUrls:[r.url,'w1','w2']}));
 const edge=(leftId,rightId)=>({leftId,rightId,evidence:{forward:{type:'same-story',evidence:['literal']},reverse:{type:'same-story',evidence:['literal']}}});
 const episode={anchorUrls:candidates.map(x=>x.anchorUrl)},groups=[['core','precise']];
 const args={episode,groups,reports,candidates,frames,specialistLinks:[edge('title','precise'),edge('downstream','title')]};
 const yes=attachUnboundIncidentReports(args);
 assert.deepEqual(yes.groups,[['core','precise','title']]);assert.equal(yes.attachments[0].witnesses.length,2);
 assert.deepEqual(attachUnboundIncidentReports({...args,specialistLinks:[{...edge('title','precise'),evidence:{forward:{type:'same-story',evidence:['literal']}}}]}).groups,groups);
 assert.deepEqual(attachUnboundIncidentReports({...args,cannotLinks:[{leftId:'core',rightId:'title'}]}).groups,groups);
 const sharedOwner=reports.map(x=>x===witness2?{...x,sourceGroup:witness1.sourceGroup}:x);
 assert.deepEqual(attachUnboundIncidentReports({...args,reports:sharedOwner}).groups,groups);
 const bad={...witness2,summary:'The explosion occurred at another mine; the explosion occurred at the Creekdale mine.'};
 const badFrame=extractEventMentions({...bad,summary:'The explosion occurred at the Creekdale mine.'},policy);
 assert.deepEqual(attachUnboundIncidentReports({...args,frames:new Map([...frames,['w2',badFrame]])}).groups,groups);
});

test('reconciles a small locality core only with a single fully witnessed frozen facility core',()=>{
 const groups=[['a','b','c'],['d','e']];
 const all=groups.flat(),episode={anchorUrls:all,candidateIds:all};
 const link=(leftId,rightId,key='site',unit='3')=>({leftId,rightId,evidence:{kind:'source-local-parent-incident',aliases:[{facilityKey:key,unit}]}});
 const links=[link('d','a'),link('d','b'),link('e','a'),link('e','c')];
 const result=coalesceIncidentCores({episode,groups,links});
 assert.deepEqual(result.groups,[['a','b','c','d','e']]);assert.equal(result.reconciliations[0].proof.length,4);
 assert.deepEqual(coalesceIncidentCores({episode,groups,links:links.slice(0,3)}).groups,groups);
 assert.deepEqual(coalesceIncidentCores({episode,groups,links,cannotLinks:[{leftId:'e',rightId:'b'}]}).groups,groups);
 assert.deepEqual(coalesceIncidentCores({episode,groups,links:[...links.slice(0,3),link('e','c','site','2')]}).groups,groups);
 assert.deepEqual(coalesceIncidentCores({episode,groups,links:[...links.slice(0,2),link('e','a','other-site'),link('e','c','other-site')]}).groups,groups);
 const competing=[...groups,['f','g','h']],expanded=competing.flat(),expandedLinks=[...links,link('d','f','other-site'),link('d','g','other-site'),link('e','f','other-site'),link('e','h','other-site')];
 assert.deepEqual(coalesceIncidentCores({episode:{anchorUrls:expanded,candidateIds:expanded},groups:competing,links:expandedLinks}).groups,competing);
});

