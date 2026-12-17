import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {officialStatusReference,replayProspectiveAzureReference,readAzureAuthority,readSource,readProspectiveReferenceCapture} from './replay-azure-official-reference.mjs';

const base='https://azure.status.microsoft/en-us/status/history/',x=base+'?trackingId=ABCD-123',y=base+'?trackingId=EFGH-456';
const when=Date.UTC(2026,11,17,19), hours=h=>h*3600000, analystUrl='https://www.pk-sharma.com/briefing/check',
laterUrl='https://www.geekwire.com/2026/story/',earlyUrl='https://www.geekwire.com/2026/early/';
const status=(id,title,day)=>'<main><div class="incident-history-item"><span class="incident-history-title">'+title+
 '</span><div class="incident-history-tracking-id">Tracking ID: '+id+'</div><div class="card-body"><ul><li>17:20 UTC on '+
 day+' December 2026 – Customer impact began.</li></ul></div></div></main>';
const source=(url,title,clock,body)=>'<link rel="canonical" href="'+url+'"><meta name="author" content="Reporter">'+
 '<meta property="article:published_time" content="'+clock+'"><h1>'+title+'</h1><article>'+body+'</article>';
const obj=(url,html)=>({url,html,observedAt:when,pageSha256:'a'.repeat(64)});
const references={
 official:obj(x,status('ABCD-123','Azure Storage experiencing issues across multiple regions',13)),
 other:obj(y,status('EFGH-456','Azure DNS issue in West Europe',14)),
 analyst:obj(analystUrl,source(analystUrl,'Azure outage recovery',new Date(when-hours(80)).toISOString(),
 '<p>My derived independent check.</p><ul><li><a href="'+base+'">Azure Storage experiencing issues across multiple regions, tracking ID ABCD-123</a></li></ul>')),
 later:obj(laterUrl,source(laterUrl,'Azure storage outage inquiry',new Date(when-hours(5)).toISOString(),
 '<div class="entry-content"><p>Microsoft described the Azure outage in the <a href="'+x+'">post-incident review</a>.</p></div>')),
 early:obj(earlyUrl,source(earlyUrl,'Azure storage outage',new Date(when-hours(78)).toISOString(),
 '<div class="entry-content"><p>The Azure outage was addressed in a <a href="'+base+'">post-incident review</a>.</p></div>')),
 referenceMs:when+100
};
test('status history URL has identity only when its official unique substantive ID survives',()=>{
 assert.equal(officialStatusReference(x+'&utm_source=test')?.key,'azure-status:ABCD-123');
 for(const u of [base,x+'&trackingId=EFGH-456',x+'&instance=other',x.replace('azure.status.microsoft','example.org')])
  assert.equal(officialStatusReference(u),null);
});
test('official response body must agree with the requested incident ID',()=>{
 assert.equal(readAzureAuthority({...references.official,url:y}),null);
 assert.equal(readAzureAuthority(references.other).service,'dns');
});
test('bound report link attaches prospectively without reuse, authority vote or cross-incident merge',()=>{
 const r=replayProspectiveAzureReference(references),a=r.positive.attachments[0];
 assert.ok(r.publicationGapHours>48);
 assert.equal(a.incidentId,'azure-status:ABCD-123');
 assert.equal(a.authorityVote,false);assert.equal(a.mayBridge,false);
 assert.equal(r.historicalAdmission,false);assert.equal(r.livePublication,false);
 for(const n of Object.values(r.negatives))assert.equal(n.attachments.length,0);
 assert.equal(r.sourceEvidence.genericEarlier.reason,'no-scoped-exact-reference');
});
test('reference outside the scoped article body, or two scoped references, does not create an attachment',()=>{
 const url=references.later.url,clock='2026-12-17T14:00:00Z',article=ref=>'<p>Azure outage details in <a href="'+ref+'">post-incident review</a>.</p>';
 const nav=obj(url,source(url,'Azure storage outage inquiry',clock,'<nav>'+article(x)+'</nav>'));
 assert.equal(readSource(nav,'followup').reason,'no-scoped-exact-reference');
 const split=obj(url,source(url,'Azure storage outage inquiry',clock,'<div class="entry-content">'+article(x)+article(y)+'</div>'));
 assert.equal(readSource(split,'followup').reason,'ambiguous-report-reference');
});


test('private intake refuses digest drift, path escape, future observations and reused source URL',async()=>{
 const root=await mkdtemp(join(tmpdir(),'official-intake-')),dir=join(root,'captures');
 try{
  await mkdir(dir);
  const now=Date.now(),html='<html></html>',hash=createHash('sha256').update(html).digest('hex');
  await writeFile(join(dir,'one.html'),html);await writeFile(join(root,'outside.html'),html);
  const capture=Object.fromEntries(['official','other','analyst','later','early'].map(k=>[k,{url:'https://example.com/'+k,
   observedAt:now-100,file:'one.html',pageSha256:hash}]));
  const path=join(dir,'manifest.json');
  const run=async newLater=>{
   await writeFile(path,JSON.stringify({referenceMs:now,captures:{...capture,later:{...capture.later,...newLater}}}));
   return readProspectiveReferenceCapture(path);
  };
  assert.equal((await run({})).later.html,html);
  await assert.rejects(()=>run({pageSha256:'a'.repeat(64)}),/digest/);
  await assert.rejects(()=>run({file:'../outside.html'}),/outside/);
  await assert.rejects(()=>run({observedAt:now+1}),/metadata/);
  await assert.rejects(()=>run({url:capture.analyst.url}),/metadata/);
 }finally{await rm(root,{recursive:true,force:true});}
});
