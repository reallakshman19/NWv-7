import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {projectLedgerAt} from '../../src/services/newsIntelligence/ledgerAt.mjs';
import {bindFeedIncidentEvidence} from '../news-intelligence/feed-incident-evidence.mjs';
const [store,source,out]=process.argv.slice(2);
if(!store||!source||!out)throw Error('Actual ledger, source snapshot directory and receipt required');
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const m=await read(join(store,'manifest.json')),batch=await read(join(source,'insight_feed_evidence.json')),audit=await read(join(store,'edition-integrity-audit.json'));
const reports=projectLedgerAt(await Promise.all(m.shards.map(s=>read(join(store,s)))),m.referenceMs,120);
const args={batch,reports,sourceReferenceMs:m.referenceMs,decisionAt:audit.decisionAt,
 feedConfig:await read('config/insight_sources.json'),sourcePolicy:(await read('config/insight_ranked_briefing.json')).editionIntegrity,mentionPolicy:(await read('config/news_intelligence.json')).mentionPolicy};
const actual=bindFeedIncidentEvidence(args);
const first=batch.records.find(r=>actual.decisions.some(d=>d.feedUrl===r.feedUrl&&['no-explicit-facility','facility-only','admitted'].includes(d.reason)));
assert.ok(first,'Need actual bound feed entry before control interventions');
const baseline=bindFeedIncidentEvidence({...args,batch:{...batch,records:[first]}});
assert.ok(baseline.decisions.some(x=>['no-explicit-facility','facility-only','admitted'].includes(x.reason)));
const checks=[];
function falsify(name,edit,reason){
 const entry=structuredClone(first);edit(entry);
 const result=bindFeedIncidentEvidence({...args,batch:{...batch,records:[entry]}});
 assert.equal(result.witnesses.length,0);assert.equal(result.decisions[0].reason,reason);
 checks.push({name,passed:true,reason});
}
falsify('changed route host',r=>r.resolvedUrl='https://invalid.example/feed','source-route-unverified');
falsify('unconfigured feed',r=>r.feedUrl='https://invalid.example/feed','source-route-unverified');
falsify('changed source group',r=>r.sourceGroup='google_news','source-route-unverified');
falsify('changed report title',r=>r.title+=' revised','source-version-or-clock');
falsify('changed publication clock',r=>r.publishedAt+=1000,'source-version-or-clock');
falsify('post-seal observation',r=>r.observedAt=args.decisionAt+1,'source-version-or-clock');
falsify('invalid source digest',r=>r.feedSha256='invalid','source-version-or-clock');
falsify('unbounded entry content',r=>r.text='x'.repeat(6001),'unbounded-feed-content');
const mismatched=bindFeedIncidentEvidence({...args,batch:{...batch,sourceReferenceMs:batch.sourceReferenceMs+1}});
assert.equal(mismatched.metrics.received,0);checks.push({name:'different acquisition reference',passed:true});
await writeFile(out,JSON.stringify({scope:'Actual publisher-native records with controlled source/clock falsifiers. Not positive proof if no admitted scope.',actual,baseline,checks},null,2));
console.log(JSON.stringify({metrics:actual.metrics,checks:checks.length,baseline:baseline.decisions[0]?.reason}));
