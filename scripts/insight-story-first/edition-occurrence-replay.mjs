// Developer-labelled actual source reports: local occurrence controls.
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {projectLedgerAt} from '../../src/services/newsIntelligence/ledgerAt.mjs';
import {parentIncidentMentions,sourceLocalParentIncidentLinks} from '../../src/services/newsIntelligence/parentIncident.mjs';
const [store,labelsFile,out]=process.argv.slice(2);
if(!store||!labelsFile||!out)throw Error('Actual ledger and source labels required');
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const m=await read(join(store,'manifest.json')),labels=await read(labelsFile);
const rows=projectLedgerAt(await Promise.all(m.shards.map(s=>read(join(store,s)))),m.referenceMs,120);
const by=new Map(rows.map(r=>[r.url,r])),{mentions,registry}=await read(join(store,'edition-incident-cache.json'));
const frames=new Map(mentions.entries.map(([url,v])=>[url,v.frame]));
const {mentionPolicy}=await read('config/news_intelligence.json');
const active=new Map([...registry.active.flatMap(g=>g.verifiedAnchorUrls.map(u=>[u,g.id]))]);
const checks=[];
for(const a of labels.mine)for(const b of labels.fire){
 const pair=[a,b],reports=pair.map(u=>by.get(u));assert.ok(reports.every(Boolean));
 const candidates=pair.map(u=>({id:u,anchorUrl:u,memberUrls:[u]}));
 const links=sourceLocalParentIncidentLinks({reports,candidates,frames,mentionPolicy});
 assert.equal(links.length,0);assert.ok(!active.has(a)||active.get(a)!==active.get(b));
 checks.push({urls:pair,titles:reports.map(r=>r.title),hoursApart:Math.abs(reports[0].publishedAt-reports[1].publishedAt)/3600000,sourceLocalLink:false,sharedVerifiedId:false});
}
const facility=labels.facility.map(u=>{
 const r=by.get(u);assert.ok(r);
 return {url:u,title:r.title,mentions:parentIncidentMentions(r,mentionPolicy,{allClauses:true})};
});
await writeFile(out,JSON.stringify({scope:'Actual near-time same-state industrial/site fire negatives, not same physical site; developer labelled. Facility parsing observations not source-verified date/unit admission.',checks,facility,metrics:{pairs:checks.length,within48h:checks.filter(c=>c.hoursApart<=48).length,exactAdmissions:registry.active.length}},null,2));
console.log(JSON.stringify({pairs:checks.length,within48h:checks.filter(c=>c.hoursApart<=48).length,facilityReports:facility.length}));
