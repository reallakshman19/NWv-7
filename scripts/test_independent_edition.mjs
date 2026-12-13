import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gitEdition,gitPublicationBytes,INCIDENT_OLD,INCIDENT_NEW} from './publication_git_editions.mjs';
import {publicationChanges,acceptPublicationEdition,pinnedPublicationUrl,clearPublicationEdition} from '../src/utils/publicationEdition.js';
import {SHARED_PUBLICATION_PATHS} from '../src/utils/sharedPublication.js';
const old=gitEdition(INCIDENT_OLD),next=gitEdition(INCIDENT_NEW),path='newsdata/sections_latest.json';
const blob=bytes=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
test('all 15 real production paths resolve to exact immutable Git bytes',()=>{
 for(const p of SHARED_PUBLICATION_PATHS){const bytes=gitPublicationBytes(next.revision,p);assert.equal(blob(bytes),next.files[p].blob,p);assert.equal(bytes.length,next.files[p].size,p);}
});
test('historical Sections incident changed actual data bytes across >7h',()=>{
 const a=JSON.parse(gitPublicationBytes(old.revision,path)),b=JSON.parse(gitPublicationBytes(next.revision,path));
 assert.ok(b.fetchedAt-a.fetchedAt>=7*3600000);assert.notEqual(old.files[path].blob,next.files[path].blob);
 assert.ok(publicationChanges(old,next).includes(path));assert.deepEqual(publicationChanges(next,next),[]);
});
test('pinned revision cannot be regressed by delayed older manifest',()=>{
 const base='https://publication.example/',expires=Date.now()+60000;
 clearPublicationEdition();assert.ok(acceptPublicationEdition(base,old,expires));
 assert.ok(acceptPublicationEdition(base,next,expires));assert.equal(acceptPublicationEdition(base,old,expires),null);
 assert.equal(pinnedPublicationUrl(path,base),base+'edition/'+next.revision+'/'+path);
 assert.equal(pinnedPublicationUrl(path,'https://other.example/'),null);
 assert.equal(pinnedPublicationUrl(path,base,expires+1),null);clearPublicationEdition();
});
test('metadata records only changed datasets; identical bytes do not reload',()=>{
 for(const p of SHARED_PUBLICATION_PATHS)assert.equal(publicationChanges(old,next).includes(p),old.files[p]?.blob!==next.files[p]?.blob,p);
});

test('real Git bytes produce the same browser blob identity as the manifest',async()=>{
 const {gitBlobIdentity}=await import('../src/data/observability/sectionsPublicationEvidence.js');
 const bytes=gitPublicationBytes(next.revision,path);
 const view=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
 assert.equal(await gitBlobIdentity(view),next.files[path].blob);
 assert.notEqual(await gitBlobIdentity(view),old.files[path].blob);
});
test('real source, acquisition, Git edition and delivery timestamps remain distinct',async()=>{
 const {sectionFreshnessClocks}=await import('../src/services/sectionFreshnessClocks.js');
 const packet=JSON.parse(gitPublicationBytes(next.revision,path));
 const deliveredAt=next.committedAt+1000;
 const actual=sectionFreshnessClocks({...packet,deliveryEvidence:{editionCommittedAt:next.committedAt,deliveredAt}},'world',deliveredAt);
 assert.ok(actual.sourcePublishedAt>0);
 assert.ok(actual.sourcePublishedAt<=deliveredAt);
 assert.equal(actual.acquiredAt,packet.sectionPublication.world.fetchedAt);
 assert.equal(actual.editionCommittedAt,next.committedAt);
 assert.equal(actual.deliveredAt,deliveredAt);
 assert.equal(actual.uiAppliedAt,null);
});

test('inactive dataset cache fingerprint changes only for modified actual Git blobs',async()=>{
 const {publicationFingerprint}=await import('../src/utils/publicationEdition.js');
 const {publicationDependencies}=await import('../src/data/orchestrator/publicationDependencies.js');
 const base='https://publication.example/',expires=Date.now()+60000;
 clearPublicationEdition();acceptPublicationEdition(base,old,expires);
 const versions=Object.fromEntries(Object.entries(publicationDependencies).map(([key,paths])=>[key,publicationFingerprint(paths)]));
 acceptPublicationEdition(base,next,expires);
 for(const [key,paths] of Object.entries(publicationDependencies)){
  const changed=paths.some(p=>old.files[p]?.blob!==next.files[p]?.blob);
  assert.equal(publicationFingerprint(paths)!==versions[key],changed,key);
 }
 const version=publicationFingerprint([path]);acceptPublicationEdition(base,next,expires);assert.equal(publicationFingerprint([path]),version);
 clearPublicationEdition();assert.notEqual(publicationFingerprint([path]),version);
});
test('all fifteen real registered publications expose their exact producer timestamp field',async()=>{
 const {publicationClockFields,extractPublicationClocks,recordPublicationClocks,readPublicationClocks,clearPublicationClocks}=await import('../src/utils/publicationClocks.js');
 const now=next.committedAt+1000;
 for(const p of SHARED_PUBLICATION_PATHS){
  const value=JSON.parse(gitPublicationBytes(next.revision,p));
  const raw=value[publicationClockFields[p]],expected=typeof raw==='number'?raw:Date.parse(raw);
  const clocks=extractPublicationClocks(p,value,{editionCommittedAt:next.committedAt,deliveredAt:now,now});
  assert.equal(clocks.acquiredAt,expected,p);
  assert.equal(clocks.editionCommittedAt,next.committedAt,p);assert.equal(clocks.deliveredAt,now,p);
  assert.equal(clocks.uiAppliedAt,null,p);
  recordPublicationClocks(p,clocks);assert.equal(readPublicationClocks(p).acquiredAt,expected);
  recordPublicationClocks(p,{...clocks,acquiredAt:expected-1});assert.equal(readPublicationClocks(p).acquiredAt,expected);
 }
 clearPublicationClocks();
});

test('real registry targets one overdue section instead of 41 feeds',async()=>{
 const {publicLivePlan}=await import('../cloudflare/freshness-relay/src/liveSections.mjs');
 const env={LIVE_MAX_FEEDS:'41',LIVE_FEEDS_PER_SECTION:'5',LIVE_CONCURRENCY:'3',LIVE_TIMEOUT_MS:'5000',LIVE_MAX_SUBREQUESTS:'50',LIVE_MAX_REDIRECTS:'1',LIVE_MAX_FEED_BYTES:'250000'};
 const all=publicLivePlan(env),one=publicLivePlan(env,'world');
 assert.equal(all.lanes.length,41);assert.equal(one.lanes.length,5);assert.deepEqual(one.requestedSections,['world']);
 assert.ok(one.lanes.every(lane=>lane.sectionKey==='world'&&all.lanes.some(full=>full.laneId===lane.laneId)));
 assert.throws(()=>publicLivePlan(env,'https://example.com/'));
});

test('incomplete historical edition cannot displace last complete revision',()=>{
 const base='https://publication.example/',expires=Date.now()+60000;
 clearPublicationEdition();acceptPublicationEdition(base,old,expires);
 for(const p of SHARED_PUBLICATION_PATHS){
  const files={...next.files};delete files[p];
  assert.equal(acceptPublicationEdition(base,{...next,files},expires),null,p);
  assert.equal(pinnedPublicationUrl(path,base),base+'edition/'+old.revision+'/'+path);
 }
 assert.equal(acceptPublicationEdition(base,{...next,files:{}},expires),null);
 assert.ok(acceptPublicationEdition(base,next,expires));clearPublicationEdition();
});
test('equal-clock conflicting historical revision cannot regress accepted edition',()=>{
 const base='https://publication.example/',expires=Date.now()+60000;
 clearPublicationEdition();acceptPublicationEdition(base,next,expires);
 assert.equal(acceptPublicationEdition(base,{...old,committedAt:next.committedAt},expires),null);
 assert.equal(pinnedPublicationUrl(path,base),base+'edition/'+next.revision+'/'+path);
 clearPublicationEdition();
});
test('scoped real registry consumes available configured budget before global allocation',async()=>{
 const {publicLivePlan}=await import('../cloudflare/freshness-relay/src/liveSections.mjs');
 const env={LIVE_MAX_FEEDS:'10',LIVE_FEEDS_PER_SECTION:'5',LIVE_CONCURRENCY:'3',LIVE_TIMEOUT_MS:'5000',LIVE_MAX_SUBREQUESTS:'50',LIVE_MAX_REDIRECTS:'1',LIVE_MAX_FEED_BYTES:'250000'};
 const one=publicLivePlan(env,'world'),two=publicLivePlan(env,'world,india'),all=publicLivePlan(env);
 assert.equal(one.lanes.length,5);assert.equal(all.lanes.length,10);
 assert.ok(two.lanes.length>5&&two.lanes.length<=10);
 assert.ok(two.lanes.every(row=>['world','india'].includes(row.sectionKey)));
 assert.throws(()=>publicLivePlan(env,'world,unknown'));
});


test('weather city selection uses real historical producer stamps, not envelope arrival',async()=>{
 const {selectPublishedWeather}=await import('../src/services/weatherPublicationDelivery.js');
 const key='data/weather_snapshot.json',a=JSON.parse(gitPublicationBytes(old.revision,key)),b=JSON.parse(gitPublicationBytes(next.revision,key));
 const usable=row=>Number.isFinite(Number(row?.current?.temp))&&Number(row?.fetchedAt)>0;
 const cities=Object.keys(b).filter(city=>usable(b[city])&&usable(a[city]));assert.ok(cities.length>0);
 for(const city of cities){const prior=a[city],latest=b[city];const selected=selectPublishedWeather(b,city,prior,usable);assert.ok(selected);assert.equal(Number(selected.fetchedAt),Math.max(Number(prior.fetchedAt),Number(latest.fetchedAt)));if(Number(prior.fetchedAt)>=Number(latest.fetchedAt))assert.equal(selected,prior);else assert.equal(selected.sourceMode,'snapshot');}
 assert.equal(selectPublishedWeather(b,'not-a-configured-city',null,usable),null);
});


test('actual reader closure binds producer-validated assets to exact Git identities',async()=>{
 const {buildInsightRecoveryReceipt}=await import('./insight-story-first/recovery-closure.mjs');
 const {verifyInsightRecoveryReceipt,INSIGHT_READER_DIRECTORY}=await import('../src/services/insightRecoveryReceipt.js');
 const {readFile}=await import('node:fs/promises');
 const dir='public/'+INSIGHT_READER_DIRECTORY;
 const receipt=await buildInsightRecoveryReceipt(dir);
 const manifest=JSON.parse(await readFile(dir+'manifest.json','utf8'));
 const pool=manifest.candidatePool?JSON.parse(await readFile(dir+manifest.candidatePool.file,'utf8')):null;
 const edition=gitEdition('HEAD');
 const tree={truncated:false,tree:Object.entries(edition.files).map(([path,row])=>({path,type:'blob',sha:row.blob,size:row.size}))};
 assert.ok(verifyInsightRecoveryReceipt(receipt,manifest,tree,pool));assert.ok(Object.keys(receipt.files).length>1);
 const detail=Object.keys(receipt.files).find(name=>name.startsWith('detail-'));
 const row=tree.tree.find(r=>r.path===INSIGHT_READER_DIRECTORY+detail);assert.ok(row);
 assert.equal(verifyInsightRecoveryReceipt(receipt,manifest,{...tree,tree:tree.tree.filter(r=>r!==row)},pool),false,'missing real detail');
 assert.equal(verifyInsightRecoveryReceipt(receipt,manifest,{...tree,tree:tree.tree.map(r=>r===row?{...r,size:r.size+1}:r)},pool),false,'different detail bytes');
 assert.equal(verifyInsightRecoveryReceipt({...receipt,referenceMs:receipt.referenceMs+1},manifest,tree,pool),false,'false receipt clock');
 assert.equal(verifyInsightRecoveryReceipt(receipt,manifest,{...tree,truncated:true},pool),false,'truncated tree');
 const changedManifest=structuredClone(receipt);delete changedManifest.files[manifest.stories[0].detail];
 assert.equal(verifyInsightRecoveryReceipt(changedManifest,manifest,tree,pool),false,'omitted manifest member');
 assert.equal(verifyInsightRecoveryReceipt(null,manifest,tree,pool),false,'legacy missing receipt');
 assert.ok(pool,'actual reader candidate pool');
 const visible=new Set(manifest.stories.flatMap(story=>[story,...(story.alternateBriefings||[])]).map(row=>row.detail));
 const poolOnly=pool.stories.flatMap(story=>[story,...(story.alternateBriefings||[])]).find(row=>!visible.has(row.detail));
 assert.ok(poolOnly,'actual pool-only story');
 const omitted=structuredClone(receipt);delete omitted.files[poolOnly.detail];
 assert.equal(verifyInsightRecoveryReceipt(omitted,manifest,tree,pool),false,'omitted pool-only story');
 assert.equal(verifyInsightRecoveryReceipt(receipt,manifest,tree,null),false,'missing pool');
 assert.equal(verifyInsightRecoveryReceipt(receipt,manifest,tree,{...pool,referenceMs:pool.referenceMs+1}),false,'different candidate edition');
 console.log('INSIGHT_RECOVERY_REAL_CLOSURE '+JSON.stringify({revision:edition.revision,referenceMs:receipt.referenceMs,files:Object.keys(receipt.files).length,negativeCases:9,poolOnly:poolOnly.detail}));
});


test('first UI application clock survives repeated application of real publication object',async()=>{
 const p='data/weather_snapshot.json',value=JSON.parse(gitPublicationBytes(next.revision,p));
 const {extractPublicationClocks,associatePublicationValue,markPublicationValueApplied,readPublicationClocks,clearPublicationClocks}=await import('../src/utils/publicationClocks.js');
 const delivered=next.committedAt+1000;
 clearPublicationClocks();
 const clocks=extractPublicationClocks(p,value,{editionCommittedAt:next.committedAt,deliveredAt:delivered,now:delivered});
 associatePublicationValue(p,value,clocks);
 assert.equal(markPublicationValueApplied(value,delivered-1),false);
 assert.equal(markPublicationValueApplied(value,delivered+1),true);
 assert.equal(markPublicationValueApplied(value,delivered+1000),true);
 assert.equal(readPublicationClocks(p).uiAppliedAt,delivered+1);
 clearPublicationClocks();
});


test('actual historical pin provenance stays distinct across edition switches',async()=>{
 const {publicationCommitForUrl,recordPublicationDelivery}=await import('../src/utils/sharedPublication.js');
 const {readPublicationClocks,markPublicationValueApplied,clearPublicationClocks}=await import('../src/utils/publicationClocks.js');
 const base='https://publication.example/',p='data/weather_snapshot.json';
 const url=base+'edition/'+old.revision+'/'+p;
 const committed=publicationCommitForUrl(url,base,old);
 assert.equal(committed,old.committedAt);
 assert.equal(publicationCommitForUrl(url,base,next),null);
 assert.equal(publicationCommitForUrl(base+p,base,old),null);
 const data=JSON.parse(gitPublicationBytes(old.revision,p)),delivered=next.committedAt+1000;
 clearPublicationClocks();
 recordPublicationDelivery(p,data,url,delivered,committed);
 assert.equal(readPublicationClocks(p).editionCommittedAt,old.committedAt);
 assert.ok(markPublicationValueApplied(data,delivered+1));
 recordPublicationDelivery(p,data,url,delivered+2000,committed);
 assert.equal(readPublicationClocks(p).uiAppliedAt,delivered+1);
 assert.equal(readPublicationClocks(p).deliveredAt,delivered);
 clearPublicationClocks();
});
