// Developer labels are pinned before executing the resolver, not produced by it.
// Actual report corpus, 20 distinct negative control events; source-only rows
// are not counted as ranked judgments or independently human-reviewed incidents.
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {projectLedgerAt} from '../../src/services/newsIntelligence/ledgerAt.mjs';
import {sourceLocalParentIncidentLinks} from '../../src/services/newsIntelligence/parentIncident.mjs';
const [store,sourceAudit,labelFile,poolFile,out]=process.argv.slice(2);
if(!store||!sourceAudit||!labelFile||!poolFile||!out)throw Error('Supply actual source store, independent labels, pool and receipt path');
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const manifest=await read(join(store,'manifest.json')), labels=await read(labelFile), audit=await read(sourceAudit);
const {mentions,registry}=await read(join(store,'edition-incident-cache.json'));
const {mentionPolicy}=await read('config/news_intelligence.json');
const reports=projectLedgerAt(await Promise.all(manifest.shards.map(s=>read(join(store,s)))),manifest.referenceMs,120);
const by=new Map(reports.map(r=>[r.url,r])),frames=new Map(mentions.entries.map(([u,v])=>[u,v.frame]));
const pool=await read(poolFile), cs=new Map(pool.stories.map(c=>[c.anchorUrl,c]));
assert.equal(labels.sourceReferenceMs,manifest.referenceMs);
assert.equal(new Set(labels.controls.map(c=>c.label)).size,20);
for(const l of labels.controls){const r=by.get(l.url);assert.ok(r&&r.title===l.title&&r.publishedAt===l.publishedAt&&r.sourceGroup===l.sourceGroup&&String(r.summary??'').startsWith(l.summaryPrefix));}
const candidate=u=>cs.get(u)??{id:u,anchorUrl:u,memberUrls:[u]};
const membership=u=>registry.active.filter(g=>g.verifiedAnchorUrls.includes(u)).map(g=>g.id);
const checks=[];
function compare(a,b,expected){
 assert.ok(by.has(a)&&by.has(b)&&frames.has(a)&&frames.has(b));
 const pair=[candidate(a),candidate(b)], urls=new Set(pair.flatMap(c=>c.memberUrls));
 const link=sourceLocalParentIncidentLinks({reports:reports.filter(r=>urls.has(r.url)),candidates:pair,frames,mentionPolicy}).length>0;
 const shared=membership(a).some(id=>membership(b).includes(id));
 const result={left:a,right:b,expected,link,sharedVerifiedId:shared,bothRanked:cs.has(a)&&cs.has(b),
  within48h:Math.abs(by.get(a).publishedAt-by.get(b).publishedAt)<=48*3600000,
  distinctSource:by.get(a).sourceGroup!==by.get(b).sourceGroup};
 checks.push(result);
 if(expected==='different')assert.ok(!link&&!shared,'False association in real labelled pair');
}
const incident=audit.anchors.filter(a=>by.has(a.url)).slice(0,10);
assert.equal(incident.length,10);
for(const a of incident)for(const b of labels.controls)compare(a.url,b.url,'different');
// Positive probes are not required to merge if exact evidence is unavailable.
for(let i=0;i<10;i++)compare(incident[i].url,incident[(i+1)%10].url,'same-parent');
const summary={negative:checks.filter(x=>x.expected==='different').length,distinctControlIncidents:labels.controls.length,
 within48h:checks.filter(x=>x.expected==='different'&&x.within48h).length,
 bothRanked:checks.filter(x=>x.expected==='different'&&x.bothRanked).length,
 falseLinks:checks.filter(x=>x.expected==='different'&&(x.link||x.sharedVerifiedId)).length,positiveProbes:10,
 positiveLinks:checks.filter(x=>x.expected==='same-parent'&&(x.link||x.sharedVerifiedId)).length};
await writeFile(out,JSON.stringify({summary,scope:'Sources are real; 200 pair decisions repeat ten Asansol anchors, not 200 independent human occurrence labels. Ten same-parent probes expose unresolved evidence.',checks},null,2));console.log(JSON.stringify(summary));
