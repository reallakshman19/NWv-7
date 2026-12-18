// Exact actual production status and manifest bytes, with actual observed clock.
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {classifyEditionFreshness,sourceFreshnessMinutes} from '../../src/services/newsIntelligence/editionFreshness.mjs';
const [statusPath,manifestPath,observed,out]=process.argv.slice(2);
const status=JSON.parse(await readFile(statusPath)),bytes=await readFile(manifestPath),manifest=JSON.parse(bytes);
const readerDigest=createHash('sha256').update(bytes).digest('hex');
assert.equal(readerDigest,status.manifestSha256);
const policy=JSON.parse(await readFile('config/dataset_recovery.json')),reader=JSON.parse(await readFile('config/insight_policy.json'));
const base={status,manifest,readerDigest,observedAt:Number(observed),maxAgeHours:reader.freshMaxAgeHours};
const before=classifyEditionFreshness(base),after=classifyEditionFreshness({...base,sourceMaxAgeMinutes:sourceFreshnessMinutes(policy)});
assert.equal(before.mainAcquisition,'current');assert.equal(after.mainAcquisition,'stale');assert.equal(after.nativeAcquisition,'current');assert.equal(after.publication,'current');assert.equal(after.reader,'current');
await writeFile(out,JSON.stringify({scope:'Exact actual published status and manifest; no story changes',before,after,sourceMaxAgeMinutes:sourceFreshnessMinutes(policy),nativeAgeMinutes:(base.observedAt-status.nativeAcquiredAt)/60000,mainAgeMinutes:(base.observedAt-status.mainAcquiredAt)/60000,readerDigest},null,2));
