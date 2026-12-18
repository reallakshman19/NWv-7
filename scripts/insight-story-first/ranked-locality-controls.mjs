// Developer-labelled distinct actual proceedings and civic topics, adjacent
// in report time (not an independently adjudicated industrial incident set).
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {projectLedgerAt} from '../../src/services/newsIntelligence/ledgerAt.mjs';
import {sourceLocalParentIncidentLinks} from '../../src/services/newsIntelligence/parentIncident.mjs';
const [store,reader,labels,out]=process.argv.slice(2);
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const [m,a,r,p,cfg,groups]=await Promise.all([read(join(store,'manifest.json')),read(join(store,'edition-integrity-audit.json')),read(join(store,'rank-ledger.json')),read(join(reader,'manifest.json')),read('config/news_intelligence.json'),read(labels)]);
const {mentions,registry}=await read(join(store,'edition-incident-cache.json'));
const pool=await read(join(reader,p.candidatePool.file));
const reports=projectLedgerAt(await Promise.all(m.shards.map(s=>read(join(store,s)))),m.referenceMs,120);
const by=new Map(reports.map(r=>[r.url,r])),frames=new Map(mentions.entries.map(([u,v])=>[u,v.frame])),candidates=new Map(pool.stories.map(c=>[c.anchorUrl,c]));
const membership=u=>registry.active.filter(g=>g.verifiedAnchorUrls.includes(u)).map(g=>g.id);
const ranked=u=>r.editions.some(e=>e.rows.some(x=>x.url===u&&x.rank<=50));
const candidate=u=>candidates.get(u)??{id:u,anchorUrl:u,memberUrls:[u]};
const pairs=[],seen=new Set();
for(const group of groups)for(const [i,left] of group.urls.entries())for(const right of group.urls.slice(i+1)){
 const key=JSON.stringify([left,right].sort());if(seen.has(key))continue;
 const x=by.get(left),y=by.get(right);assert.ok(x&&y&&frames.has(left)&&frames.has(right));
 if(Math.abs(x.publishedAt-y.publishedAt)>48*3600000)continue;
 assert.ok(ranked(left)&&ranked(right));seen.add(key);
 const pair=[candidate(left),candidate(right)],urls=new Set(pair.flatMap(c=>c.memberUrls));
 const links=sourceLocalParentIncidentLinks({reports:reports.filter(r=>urls.has(r.url)),candidates:pair,frames,mentionPolicy:cfg.mentionPolicy});
 const shared=membership(left).filter(id=>membership(right).includes(id));
 assert.equal(links.length,0);assert.equal(shared.length,0);
 pairs.push({group:group.label,left,right,leftTitle:x.title,rightTitle:y.title,deltaHours:Math.abs(x.publishedAt-y.publishedAt)/3600000,bothMainTop50:true,bothEligible:candidates.has(left)&&candidates.has(right),sameRankEdition:r.editions.some(e=>e.rows.some(x=>x.url===left&&x.rank<=50)&&e.rows.some(x=>x.url===right&&x.rank<=50)),linkCount:links.length,sharedVerifiedId:shared.length});
}
assert.ok(pairs.length>=30);
const metrics={pairs:pairs.length,bothEligible:pairs.filter(x=>x.bothEligible).length,sameRankEdition:pairs.filter(x=>x.sameRankEdition).length,falseMerges:0};
await writeFile(out,JSON.stringify({scope:'Actual source-labelled different proceedings and civic subjects in shared jurisdiction within 48 hours. Past Main Top50 witness for both; report-only projection for expired anchors; not co-site industrial incident collisions or independent adjudication.',referenceMs:m.referenceMs,decisionAt:a.decisionAt,metrics,pairs},null,2));
console.log(JSON.stringify(metrics));
