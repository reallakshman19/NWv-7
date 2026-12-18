// Real source ledger plus controlled negative custody/route interventions.
// Never turns an analyst label or altered link into a real authority receipt.
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {nativeAcquisitionBasis} from './source-acquisition-basis.mjs';
import {projectLedgerAt} from '../../src/services/newsIntelligence/ledgerAt.mjs';
import {reportMaterialProcess,allowedProcessTransition} from '../../src/services/newsIntelligence/materialProcessScope.mjs';
import {bindFeedIncidentEvidence} from '../news-intelligence/feed-incident-evidence.mjs';
import {verifyNativeFeedBatch,nativeLinkDigest} from '../news-intelligence/feed-byte-custody.mjs';
import {discoverOfficialSourceLinks} from '../news-intelligence/official-link-discovery.mjs';
const [store,source,out]=process.argv.slice(2);
if(!store||!source||!out)throw Error('Actual store, source and receipt required');
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const m=await read(join(store,'manifest.json')),audit=await read(join(store,'edition-integrity-audit.json'));
const reports=projectLedgerAt(await Promise.all(m.shards.map(s=>read(join(store,s)))),m.referenceMs,120);
const basis=nativeAcquisitionBasis(m,await read(join(source,'insight_latest.json')),await read(join(source,'sections_latest.json')));
assert.ok(basis.sourceReferenceMs,'Bound native acquisition required');
const feedConfig=await read('config/insight_sources.json'),sourcePolicy=(await read('config/insight_ranked_briefing.json')).editionIntegrity,
 mentionPolicy=(await read('config/news_intelligence.json')).mentionPolicy,processPolicy={...sourcePolicy.materialProcessPolicy,mentionPolicy};
const rankedUrls=audit.decisions.map(d=>d.anchorUrl),batch=await verifyNativeFeedBatch(join(source,'insight_feed_evidence.json'),basis.sourceReferenceMs,feedConfig);
const actual=bindFeedIncidentEvidence({batch,reports,sourceReferenceMs:basis.sourceReferenceMs,decisionAt:audit.decisionAt,feedConfig,sourcePolicy,mentionPolicy});
const args={batch,verifiedVersions:actual.verifiedVersions,policy:sourcePolicy,rankedUrls};
const discovered=discoverOfficialSourceLinks(args),checks=[];
const link=batch.linkedSources?.find(r=>batch.records.some(x=>x.url===r.url&&x.feedPosition===r.feedPosition&&x.feedSha256===r.feedSha256&&actual.verifiedVersions.some(v=>v.entryDigest===x.entryDigest)));
assert.ok(link,'Need actual bound linked entry for negative custody controls');
const check=(name,success)=>{assert.ok(success,name);checks.push({name,passed:true});};
const configured=new URL(sourcePolicy.officialReleaseUrls[0]);
for(const [name,alter] of [
 ['unapproved protocol',u=>u.protocol='http:'],['unapproved hostname',u=>u.hostname='invalid.example'],
 ['unapproved port',u=>u.port='8443'],['substituted path',u=>u.pathname='/random'],
 ['non-numeric ID',u=>u.searchParams.set('PRID','unknown')],['credentials',u=>u.username='unauthorized']
]){
 const u=new URL(configured);alter(u);
 const row={...link,links:[u.href]};row.linkDigest=nativeLinkDigest(row);
 check(name,discoverOfficialSourceLinks({...args,batch:{...batch,linkedSources:[row]}}).length===0);
}
check('link altered after byte verification',discoverOfficialSourceLinks({...args,batch:{...batch,linkedSources:[{...link,links:[configured.href]}]}}).length===0);
const unbound={...link,links:[configured.href]};unbound.linkDigest=nativeLinkDigest(unbound);
check('no report-version binding',discoverOfficialSourceLinks({...args,verifiedVersions:[],batch:{...batch,linkedSources:[unbound]}}).length===0);
const scope=title=>{const row=reports.find(r=>title.test(r.title));assert.ok(row, String(title));return {url:row.url,title:row.title,sourceGroup:row.sourceGroup,process:reportMaterialProcess(row,processPolicy)};};
const a=scope(/India, US reach substantial conclusion in interim trade pact talks/i);
const b=scope(/India, U\.S\. announce.*substantial conclusion.*interim trade deal/i);
const c=scope(/India, Qatar conclude bilateral investment agreement negotiations/i);
const future=scope(/India, EU to sign Free Trade Agreement/i);
const commentary=scope(/Agri and All Trade Chamber welcomes substantial conclusion/i);
const market=scope(/Rupee strengthens on India-US interim trade deal/i);
const other=scope(/India signs landmark free trade agreement with European Union/i);
assert.ok(a.process&&b.process&&c.process&&other.process);
check('actual same-stage publisher repeat not a transition',!allowedProcessTransition(a.process,b.process)&&a.process.scope===b.process.scope);
check('actual different agreement and parties remain separate',a.process.scope!==c.process.scope&&!allowedProcessTransition(a.process,c.process));
check('actual prospective headline does not establish signed stage',!future.process);
check('actual commentary does not renew stage',!commentary.process);
check('market context is not primary negotiation milestone',!market.process);
check('other instrument and parties cannot transfer authority',!allowedProcessTransition(a.process,other.process));
check('no return by replaying same typed report',!allowedProcessTransition(a.process,a.process));
const typed=reports.flatMap(r=>{const s=reportMaterialProcess(r,processPolicy);return s?[{url:r.url,ranked:rankedUrls.includes(r.url),...s}]:[];});
await writeFile(out,JSON.stringify({scope:'Actual ledger/native bytes. Link substitutions are controlled negative tests, not source discovery positives. Source statements are not independently adjudicated transitions.',checked:[a,b,c,future,commentary,market,other],typed,actual:{byteCustody:batch.metrics,linkedEntries:batch.linkedSources?.length??0,versionBound:actual.metrics.versionBound,officialLinks:discovered},checks},null,2));
console.log(JSON.stringify({byteCustody:batch.metrics,versionBound:actual.metrics.versionBound,linkedEntries:batch.linkedSources?.length??0,officialLinks:discovered.length,typed:typed.length,rankedTyped:typed.filter(x=>x.ranked).length,checks:checks.length}));
