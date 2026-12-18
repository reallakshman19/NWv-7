// Read actual immutable source ledger and ranked edition. Labels identify
// reported relationships for review, not authority injected into a producer.
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {projectLedgerAt} from '../../src/services/newsIntelligence/ledgerAt.mjs';
const [store,labelsFile,out]=process.argv.slice(2);
if(!store||!labelsFile||!out)throw Error('Supply actual ledger, reviewed report pairs and receipt output');
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const manifest=await read(join(store,'manifest.json'));
const rows=projectLedgerAt(await Promise.all(manifest.shards.map(s=>read(join(store,s)))),manifest.referenceMs,120);
const {series,repeats}=await read(labelsFile);
const audit=await read(join(store,'edition-integrity-audit.json'));
const ledger=await read(join(store,'rank-ledger.json'));
const material=await read(join(store,'edition-material-events.json'));
const rank=new Map(),byUrl=new Map(rows.map(r=>[r.url,r])),decisions=new Map(audit.decisions.map(r=>[r.anchorUrl,r]));
const policy=await read('config/insight_ranked_briefing.json');
for(const e of ledger.editions)for(const r of e.rows)if(r.rank<=policy.candidateLimit){
 if(!rank.has(r.url))rank.set(r.url,[]);rank.get(r.url).push({rank:r.rank,rankedAt:e.rankedAt});
}
function examine(pair){
 const members=pair.urls.map(url=>{
  const row=byUrl.get(url);assert.ok(row,'Actual report missing from ledger: '+url);
  return {url,title:row.title,publishedAt:row.publishedAt,sourceGroup:row.sourceGroup,rankWitnesses:rank.get(url)??[],eligibility:decisions.get(url)??null};
 }).sort((a,b)=>a.publishedAt-b.publishedAt);
 assert.equal(new Set(members.map(m=>m.url)).size,2);
 return {...pair,members,hasMainAnchor:members.some(m=>m.rankWitnesses.length),materialEvidence:material.entries.filter(e=>pair.urls.includes(e.updateUrl))};
}
const development=series.map(examine),repeat=repeats.map(examine);
const repeatRenewals=repeat.filter(x=>x.materialEvidence.length);
assert.equal(repeatRenewals.length,0,'Repeat report created new material authority');
await writeFile(out,JSON.stringify({referenceMs:manifest.referenceMs,decisionAt:audit.decisionAt,scope:'Developer-labelled actual reports; no independent adjudication or positive verified material-return claim',development,repeat,metrics:{series:development.length,repeatPairs:repeat.length,repeatRenewals:repeatRenewals.length,seriesWithMainAnchor:development.filter(x=>x.hasMainAnchor).length,materialCertificates:material.entries.length}},null,2));
console.log(JSON.stringify({series:series.length,repeats:repeat.length,renewals:repeatRenewals.length,materialCertificates:material.entries.length}));
