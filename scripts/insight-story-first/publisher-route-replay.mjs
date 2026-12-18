// Actual publisher's redirect receipt, with negative URL-scope mutations.
import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {publisherRedirect,publicPublisherUrl,validPublisherRoute} from '../news-intelligence/publisher-route.mjs';
const [sourceAudit,output]=process.argv.slice(2);
if(!sourceAudit||!output)throw Error('Supply real source audit and output');
const audit=JSON.parse(await readFile(sourceAudit,'utf8'));
const hosts=new Set(JSON.parse(await readFile('config/insight_ranked_briefing.json','utf8')).editionIntegrity.articleEvidenceHosts);
const source=audit.anchors.find(a=>new URL(a.url).hostname==='ndtv.com');
const origin=publicPublisherUrl(new URL('/robots.txt',source.url).href,hosts);
const r=await fetch(origin.href,{redirect:'manual',credentials:'omit',signal:AbortSignal.timeout(10000)});
const location=r.headers.get('location');await r.body?.cancel();
assert.ok([301,302,303,307,308].includes(r.status));const next=publisherRedirect(origin,location,hosts,new Set([origin.href]));assert.ok(next);
const route=[origin.href,next.href];assert.ok(validPublisherRoute(route,origin.href,hosts));
const u=new URL(next),checks=[];
for(const [name,change] of [
 ['wrong protocol',x=>{x.protocol='http:'}],['unapproved hostname',x=>{x.hostname='example.invalid'}],
 ['different article/resource path',x=>{x.pathname+='/other'}],['query mutation',x=>{x.search='?changed=1'}],
 ['credential-bearing URL',x=>{x.username='user'}],['custom port',x=>{x.port='8443'}],
 ['already visited route',x=>{x.href=origin.href}]
]){const x=new URL(u);change(x);assert.equal(publisherRedirect(origin,x.href,hosts,new Set([origin.href])),null);checks.push({name,rejected:true});}
await writeFile(output,JSON.stringify({observedAt:Date.now(),status:r.status,initial:origin.href,location,route,checks},null,2));console.log(JSON.stringify({status:r.status,checks:checks.length}));
