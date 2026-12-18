// Replay a real producer intake receipt; interventions are negative controls only.
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {bindIntakeArticleEvidence} from '../news-intelligence/ingest-article-evidence.mjs';
import {projectLedgerAt} from '../../src/services/newsIntelligence/ledgerAt.mjs';
const [store,output]=process.argv.slice(2);
if(!store||!output)throw Error('Supply actual producer store and output file');
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const manifest=await read(join(store,'manifest.json'));
const {batch}=await read(join(store,'edition-intake-receipt.json'));
const config=await read('config/insight_ranked_briefing.json');
const shards=await Promise.all(manifest.shards.map(s=>read(join(store,s))));
const reports=projectLedgerAt(shards,manifest.referenceMs,config.historyHours??120);
const target=batch.retainedRankedUrls[0];
assert.ok(target);
const options={batch,reports,cutoff:batch.sealedAt,priorityUrls:batch.retainedRankedUrls,
 retainedPolicy:{hours:config.editionIntegrity.retainedRankedCaptureHours,limit:config.editionIntegrity.retainedRankedCaptureLimit}};
const control=bindIntakeArticleEvidence(options);
const checks=[];
function reject(name,alter){const obj=structuredClone(options);alter(obj);assert.throws(()=>bindIntakeArticleEvidence(obj));checks.push({name,rejected:true});}
reject('post-seal receipt',o=>o.cutoff=batch.sealedAt-1);
reject('unranked retained target',o=>o.priorityUrls=o.priorityUrls.filter(u=>u!==target));
reject('duplicate retained identity',o=>o.batch.retainedRankedUrls.push(target));
reject('out-of-window old clock',o=>o.reports.find(r=>r.url===target).publishedAt=1);
reject('retained target absent from captured roster',o=>o.batch.targets=o.batch.targets.filter(r=>r.url!==target));
reject('malformed policy',o=>o.retainedPolicy.hours=null);
reject('duplicate intake target',o=>o.batch.targets[1]=o.batch.targets[0]);
await writeFile(output,JSON.stringify({sourceReferenceMs:manifest.referenceMs,targets:batch.targets.length,retained:batch.retainedRankedUrls.length,actualAdmitted:control.ledger.records.length,checks},null,2));
console.log(JSON.stringify({checks:checks.length,actualAdmitted:control.ledger.records.length}));
