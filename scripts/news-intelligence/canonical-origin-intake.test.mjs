import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {captureArticleWitnesses} from './article-witness-capture.mjs';

const source='https://paper.example',canonical='https://www.paper.example';
const path='/local/incident?edition=1',url=source+path,title='Regional mine incident under investigation';
const first='2026-12-18T01:00:00+00:00',publishedAt=Date.parse(first);
const report={url,originalUrl:canonical+path,title,publishedAt,firstObservedAt:publishedAt+1000,summary:'Independent archive excerpt.'};
const policy=JSON.parse(readFileSync(new URL('../../config/news_intelligence.json',import.meta.url))).mentionPolicy;
const plain=(text,status=200,headers={})=>new Response(text,{status,headers:{'content-type':'text/plain',...headers}});
function html({isAccessibleForFree=true,dateModified=first}={}){
 const article={'@type':'NewsArticle',url:canonical+path,headline:title,datePublished:first,dateModified,isAccessibleForFree,
  articleBody:'Local reports have described an investigation with no identified facility.'};
 return new Response('<link rel="canonical" href="'+canonical+path+'"><script type="application/ld+json">'+JSON.stringify(article)+'</script>',{headers:{'content-type':'text/html'}});
}
async function callsWith(overrides={}){
 const req=[],args={reports:[report],allowedHosts:['paper.example','www.paper.example'],policy,
  prospectiveClocks:true,now:()=>publishedAt+3000,
  fetcher:async(u,o)=>{req.push(u);assert.equal(o.redirect,'manual');assert.equal(o.credentials,'omit');
   if(u===source+'/robots.txt')return plain('',301,{location:canonical+'/robots.txt'});
   if(u===canonical+'/robots.txt')return overrides.canon?.()??plain('User-agent: *\nDisallow:');
   if(u===canonical+path)return overrides.article?.()??html();
   throw Error('Unexpected request');
  },...overrides.args};
 const capture=await captureArticleWitnesses(args);return {req,capture};
}
test('exact recorded publisher URL is fetched directly when explicitly allowed',async()=>{
 const {req,capture}=await callsWith();
 assert.deepEqual(req,[canonical+'/robots.txt',canonical+path]);
 assert.equal(capture.versionClockDecisions[0].bound,true);
 assert.equal(capture.diagnostics[0].status,'no-explicit-facility');
});
test('unlisted host, alternate path, or different query does not acquire that target',async()=>{
 const bareFallback=[source+'/robots.txt',canonical+'/robots.txt',source+path];
 for(const [args,expected] of [
  [{allowedHosts:['paper.example']},[source+'/robots.txt']],
  [{reports:[{...report,originalUrl:canonical+'/wrong'}]},bareFallback],
  [{reports:[{...report,originalUrl:canonical+'/local/incident?edition=2'}]},bareFallback]
 ]){
  const {req,capture}=await callsWith({args});
  // An approved bare canonical URL remains a valid fallback; the alternate
  // report URL or query is never fetched. Robots redirection itself is scoped.
  assert.deepEqual(req,expected);assert.equal(capture.records.length,0);
 }
});
test('recorded publisher URL still honours robots deny and throttle',async()=>{
 for(const canon of [()=>plain('User-agent: *\nDisallow: /local/'),()=>plain('Busy',429)]){
  const {req,capture}=await callsWith({canon});
  assert.deepEqual(req,[canonical+'/robots.txt']);assert.equal(capture.records.length,0);
 }
});
test('article redirects, paywalls, and late revisions still produce no witness',async()=>{
 for(const [article,status] of [
  [()=>plain('',301,{location:canonical+'/other-article'}),'redirect-rejected'],
  [()=>html({isAccessibleForFree:false}),'restricted-article'],
  [()=>html({dateModified:'2026-12-18T01:00:02+00:00'}),'publisher-revision-after-first-archived-observation']
 ]){
  const {req,capture}=await callsWith({article});
  assert.deepEqual(req,[canonical+'/robots.txt',canonical+path]);
  assert.equal(capture.diagnostics[0].status,status);assert.equal(capture.records.length,0);
 }
});
