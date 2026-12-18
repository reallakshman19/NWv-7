// Source-labelled cross-incident pairs. Counts are pair checks, not independent events.
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {projectLedgerAt} from '../../src/services/newsIntelligence/ledgerAt.mjs';
import {sourceLocalParentIncidentLinks} from '../../src/services/newsIntelligence/parentIncident.mjs';
const [store,auditFile,poolFile,out]=process.argv.slice(2);
if(!store||!auditFile||!poolFile||!out)throw Error('Supply real store, source audit, immutable pool and output');
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const manifest=await read(join(store,'manifest.json')),audit=await read(auditFile);
const {mentions,registry}=await read(join(store,'edition-incident-cache.json'));
const {mentionPolicy}=await read('config/news_intelligence.json');
const reports=projectLedgerAt(await Promise.all(manifest.shards.map(s=>read(join(store,s)))),manifest.referenceMs,120);
const by=new Map(reports.map(r=>[r.url,r])),frames=new Map(mentions.entries.map(([u,v])=>[u,v.frame]));
const pool=await read(poolFile),candidates=new Map(pool.stories.map(c=>[c.anchorUrl,c]));
const controlUrls=[
 'https://aljazeera.com/news/2026/12/13/prva-iskra-explosives-factory-blast-what-drives-serbias-arms-trade?traffic_source=rss',
 'https://bbc.co.uk/news/articles/cm4gn5dd5w29o',
 'https://thehindu.com/news/international/serbia-explosives-factory-blast-death-toll-rises/article71810491.ece',
 'https://timesofoman.com//article/180292-serbian-prosecutors-probe-deadly-blast-at-explosives-factory'
];
const membership=u=>registry.active.filter(g=>g.verifiedAnchorUrls.includes(u)).map(g=>g.id);
const candidate=u=>candidates.get(u)??{id:u,anchorUrl:u,memberUrls:[u]};
const checks=[];
for(const a of audit.anchors)for(const b of controlUrls){
 assert.ok(by.has(a.url)&&by.has(b)&&frames.has(a.url)&&frames.has(b));
 const pair=[candidate(a.url),candidate(b)];
 const urls=new Set(pair.flatMap(c=>c.memberUrls));
 const links=sourceLocalParentIncidentLinks({reports:reports.filter(r=>urls.has(r.url)),candidates:pair,frames,mentionPolicy});
 const shared=membership(a.url).filter(id=>membership(b).includes(id));
 assert.equal(links.length,0);assert.equal(shared.length,0);
 checks.push({left:a.url,right:b,leftAuditTier:a.evidenceTier,leftFrameCount:frames.get(a.url).parentIncidents.length,rightFrameCount:frames.get(b).parentIncidents.length,
  bothRanked:candidates.has(a.url)&&candidates.has(b),samePublisher:by.get(a.url).sourceGroup===by.get(b).sourceGroup,
  within48h:Math.abs(by.get(a.url).publishedAt-by.get(b).publishedAt)<=48*3600000,sourceLocalLink:false,sharedVerifiedId:false});
}
await writeFile(out,JSON.stringify({scope:'25 previously source-adjudicated Asansol anchors x four actual publisher reports of a different industrial accident. No independent new incident adjudication; report-only projection when no ranked briefing exists.',checks},null,2));
console.log(JSON.stringify({pairs:checks.length,bothRanked:checks.filter(x=>x.bothRanked).length,within48h:checks.filter(x=>x.within48h).length}));
