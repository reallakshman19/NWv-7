// Mount a reviewed counterfactual read-only for actual Insight browser checks.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {applyIncidentAuthority} from '../../src/services/insightIncidentAuthority.mjs';
import {selectDistinctIssues} from '../../src/services/insightIssuePresentation.mjs';

const [dir,reviewPath,expectPath]=process.argv.slice(2);
assert.ok(dir&&reviewPath&&expectPath);
const sha=b=>createHash('sha256').update(b).digest('hex');
const original=await readFile(join(dir,'manifest.json')),originalManifest=JSON.parse(original);
const expected=JSON.parse(await readFile(expectPath));
assert.equal(sha(original),expected.manifestSha256);
assert.match(originalManifest.candidatePool.file,/^candidates-[0-9a-f]{64}\.json$/);
const poolBytes=await readFile(join(dir,originalManifest.candidatePool.file));
assert.equal('candidates-'+sha(poolBytes)+'.json',originalManifest.candidatePool.file);
const pool=JSON.parse(poolBytes);
assert.equal(pool.referenceMs,originalManifest.referenceMs);
const input=JSON.parse(await readFile(reviewPath));
assert.equal(input.fixtureOnly,true);
const urls=input.anchors.filter(x=>['named','corroborated','reprint'].includes(x.evidenceTier)).map(x=>x.url);
const projection=applyIncidentAuthority(pool.stories,{active:[{id:'offline-reviewed',anchorUrls:urls,verifiedAnchorUrls:urls}]},{retainUnverifiedCompanions:true});
const candidate=JSON.stringify({...pool,stories:projection.stories});
const file='candidates-'+sha(candidate)+'.json';
const manifest={...originalManifest,stories:selectDistinctIssues(projection.stories,originalManifest.stories.length),
 candidatePool:{...originalManifest.candidatePool,file,issueCount:new Set(projection.stories.map(s=>s.issueGroup)).size}};
const issue=manifest.stories.find(s=>s.episodeId==='offline-reviewed');
const companion=issue?.alternateBriefings?.find(s=>s.coverageRelationship==='unverified-previous-alternate');
assert.ok(companion);
const server=await createServer({plugins:[{name:'reviewed-counterfactual-only',configureServer(s){s.middlewares.use((req,res,next)=>{
 const path=String(req.url).split('?')[0];
 if(path.endsWith('/newsdata/insight_story_first/manifest.json')){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(manifest));}
 if(path.endsWith('/newsdata/insight_story_first/'+file)){res.setHeader('Content-Type','application/json');return res.end(candidate);}
 next();
});}}],server:{host:'127.0.0.1',port:4198,strictPort:true}});
await server.listen();
let browser;
try{
 const {rankEditorialPool,validEditorialPool,editorialCriteria}=await server.ssrLoadModule('/src/services/insightEditorialPool.js');
 const personal=JSON.parse(candidate);
 assert.equal(validEditorialPool(personal,manifest),true,'personal-pool validator accepts canonical briefing ID');
 const recency=Object.fromEntries(editorialCriteria.map(k=>[k,k==='recency'?100:0]));
 const replay=rankEditorialPool(personal,recency);
 assert.ok(replay.every(s=>s.id!==companion.id));
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined});
 const results=[];
 for(const width of [1440,390]){
  const ctx=await browser.newContext({viewport:{width,height:900}});
  try{
   const page=await ctx.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto(server.resolvedUrls.local[0]+'#/insight',{waitUntil:'domcontentloaded'});
   const root=page.locator('[data-insight-source="story-first-publication"]');
   await root.waitFor({timeout:45000});
   const reference=root.getByRole('button',{name:'Read published reference'});
   if(await reference.isVisible())await reference.click();
   const ranked=root.locator('.ib-list .ib-event'),heading=root.locator('.ib-story-heading h2');
   assert.equal(await ranked.count(),10);
   assert.equal(await ranked.filter({hasText:companion.title}).count(),0);
   await ranked.nth(manifest.stories.indexOf(issue)).click();
   await page.waitForFunction(s=>document.querySelector('.ib-story-heading h2')?.textContent===s,issue.title);
   const unverified=root.locator('details').filter({has:page.getByText('Previously linked coverage · not verified (1)',{exact:true})});
   await unverified.locator('summary').click();
   assert.equal(await unverified.getByRole('button',{name:companion.title,exact:true}).count(),1);
   const read=page.waitForResponse(r=>r.url().includes(companion.detail)&&r.ok());
   await unverified.getByRole('button',{name:companion.title,exact:true}).click();
   await read;
   await page.waitForFunction(s=>document.querySelector('.ib-story-heading h2')?.textContent===s,companion.title);
   assert.ok(await root.getByText('This briefing has not been verified as part of this incident.',{exact:true}).isVisible());
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   assert.deepEqual(errors,[]);
   results.push({width,rankedCards:10,unverifiedBriefingReadable:true,errors:0});
  }finally{await ctx.close();}
 }
 console.log(JSON.stringify({realEditionSha256:sha(original),personalPoolAccepted:true,recencyDoesNotRankCompanion:true,results},null,2));
}finally{await browser?.close();await server.close();}
