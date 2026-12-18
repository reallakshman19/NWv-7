import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {reportedTransportCommit} from '../../src/services/newsIntelligence/editionFreshness.mjs';
const [manifestFile,commitFile,out]=process.argv.slice(2);
if(!manifestFile||!commitFile||!out)throw Error('Supply actual manifest and Git commit receipt');
const manifest=JSON.parse(await readFile(manifestFile,'utf8'));
const receipt=JSON.parse(await readFile(commitFile,'utf8')).third;
const observedAt=Math.max(manifest.editionIntegrity.decisionAt,Date.parse(receipt.committedAt))+1000;
const headers=(revision=receipt.revision,at=receipt.committedAt)=>new Headers({'X-NW-Publication-Commit':revision,'X-NW-Publication-Committed-At':at});
const base=reportedTransportCommit(headers(),manifest,observedAt);
assert.equal(base.revision,receipt.revision);
const candidates=[
 ['missing revision',headers('',receipt.committedAt),manifest],
 ['short revision',headers(receipt.revision.slice(0,12)),manifest],
 ['nonhex revision',headers('z'.repeat(40)),manifest],
 ['invalid time',headers(receipt.revision,'invalid'),manifest],
 ['before seal',headers(receipt.revision,new Date(manifest.editionIntegrity.decisionAt-5000).toISOString()),manifest],
 ['future commit',headers(receipt.revision,new Date(observedAt+5000).toISOString()),manifest],
 ['missing decision',headers(),{...manifest,editionIntegrity:{}}]
];
const checks=candidates.map(([name,h,m])=>{assert.equal(reportedTransportCommit(h,m,observedAt),null);return {name,rejected:true};});
await writeFile(out,JSON.stringify({base,observedAt,checks},null,2));
console.log(JSON.stringify({checks:checks.length,validCommit:base.revision}));
