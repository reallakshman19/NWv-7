import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {insightDatasetBase,insightDatasetUrl} from '../src/utils/publicationUrls.js';
import {allowedPublication} from '../cloudflare/freshness-relay/src/publicationPaths.mjs';
import {isInsightPublicationPath,isRegisteredPublicationPath} from '../src/utils/publicationPathRegistry.js';
import {classifyEditionFreshness,sourceFreshnessMinutes} from '../src/services/newsIntelligence/editionFreshness.mjs';
import {effectiveSharedRoot,isIndependentlyDeliveredFile} from '../scripts/pages_release_inputs.mjs';
const policy=JSON.parse(await readFile(new URL('../config/dataset_recovery.json',import.meta.url)));
const path='newsdata/insight_story_first/status.json';
test('C1 managed Insight root is normalized and has precedence over the existing shared root',()=>{
 assert.equal(insightDatasetBase('https://publication.example/insight','https://shared.example/'),'https://publication.example/insight/');
 assert.equal(insightDatasetUrl(path,'https://publication.example/insight'),'https://publication.example/insight/'+path);
});
test('C2 invalid or missing root falls back to shared and does not infer an owner',()=>{
 assert.equal(insightDatasetBase('http://bad.example/','https://shared.example/'),'https://shared.example/');
 assert.equal(insightDatasetBase('',''),'');
 for(const root of ['https://user:pass@example.org/','https://example.org/?token=redacted','https://example.org/#fragment'])assert.equal(insightDatasetBase(root,''),'');
});
test('C3 status route is exactly the same allowlist in browser and relay',()=>{
 for(const file of ['status.json','manifest.json','manifest.previous.json','detail-'+'a'.repeat(64)+'.json','candidates-'+'b'.repeat(64)+'.json']){
  const p='newsdata/insight_story_first/'+file;
  assert.ok(isInsightPublicationPath(p)&&isRegisteredPublicationPath(p)&&allowedPublication(p));
 }
});
test('C4 private or traversal paths and unversioned detail stay outside the relay',()=>{
 for(const file of ['../status.json','detail.json','secret.json','%2e%2e/status.json','manifest.json?token=x']){
  const p='newsdata/insight_story_first/'+file;
  assert.equal(allowedPublication(p),false);assert.equal(insightDatasetUrl(p,'https://shared.example/'),null);
 }
});
test('C5 data-only release excludes status only when appropriate transport is configured',()=>{
 assert.equal(isIndependentlyDeliveredFile('public/'+path,{shared:false,insight:true}),true);
 assert.equal(isIndependentlyDeliveredFile('public/'+path,{shared:false,insight:false}),false);
 assert.equal(isIndependentlyDeliveredFile('public/newsdata/sections_latest.json',{shared:false,insight:true}),false);
});
test('C6 existing producer configured deadlines used independently of reader age',()=>{
 // Recorded production status at 17:50 Muscat, 18 Dec, observed live.
 const status={version:1,checkedAt:1797601693430,attemptedAt:1797601546912,acquisitionOutcome:'success',projectionOutcome:'success',nativeAcquiredAt:1797601547108,mainAcquiredAt:1797586333150,ledgerReferenceMs:1797601547108,manifestReferenceMs:1797601547108,decisionAt:1797601679457,manifestSha256:'b96a596a6bdf483f56a8102504de13ce904b15a09efc4dab358f7c4dbacd936f'};
 const result=classifyEditionFreshness({status,manifest:{referenceMs:status.manifestReferenceMs,editionIntegrity:{decisionAt:status.decisionAt}},readerDigest:status.manifestSha256,observedAt:1797601806000,maxAgeHours:8,sourceMaxAgeMinutes:sourceFreshnessMinutes(policy)});
 assert.equal(result.mainAcquisition,'stale');assert.equal(result.nativeAcquisition,'current');assert.equal(result.acquisition,'stale');assert.equal(result.publication,'current');assert.equal(result.reader,'current');
});
test('C7 public build sanitization rejects identity, credentials and non-HTTPS roots',()=>{
 const marker=['real','lakshman','19'].join('');
 for(const root of ['http://shared.example/','https://user:pass@shared.example/','https://'+marker+'.github.io/','https://shared.example/?key=secret'])assert.equal(effectiveSharedRoot(root),'');
 assert.equal(effectiveSharedRoot('https://public-relay.example/feeds'),'https://public-relay.example/feeds/');
});
test('G1 user-facing reader does not offer endpoint entry or reveal origin/revision',async()=>{
 const code=await readFile(new URL('../src/components/insight/InsightStoryFirstReader.jsx',import.meta.url),'utf8');
 assert.doesNotMatch(code,/Independent Insight data endpoint|Save and refresh|Data origin:|Status origin:|reportedRevision/);
 const urls=await readFile(new URL('../src/utils/publicationUrls.js',import.meta.url),'utf8');
 assert.doesNotMatch(urls,/nw_insight_data_base|saveInsightDatasetBase/);
});
test('G2 existing other public data remains available and source thresholds are policy-owned',()=>{
 assert.equal(allowedPublication('newsdata/sections_latest.json'),true);
 assert.equal(isInsightPublicationPath('newsdata/sections_latest.json'),false);
 assert.deepEqual(sourceFreshnessMinutes(policy),{native:policy.producers.find(x=>x.workflow==='insight_refresh.yml').staleMinutes,main:policy.producers.find(x=>x.workflow==='sections_snapshot_recovery.yml').staleMinutes});
});
