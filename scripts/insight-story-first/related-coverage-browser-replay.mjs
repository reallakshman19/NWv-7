// Browser acceptance on a supplied, immutable published edition.
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {relatedCoverageForEdition} from '../../src/services/insightRelatedCoverage.mjs';

const [publication,evidenceDir]=process.argv.slice(2);
if(!publication||!evidenceDir)throw Error('Pass the actual publication and an evidence directory');
const manifest=JSON.parse(await readFile(join(publication,'manifest.json'),'utf8'));
const links=relatedCoverageForEdition(manifest.stories);
const origin=manifest.stories.find(s=>links.get(s.id)?.length>=2),unrelated=manifest.stories.find(s=>!links.get(s.id)?.length);
assert.ok(origin&&unrelated,'Choose a real edition with both related and unrelated examples');
const target=manifest.stories.find(s=>s.id===links.get(origin.id)[0].storyId);
assert.ok(target);
await mkdir(evidenceDir,{recursive:true});
const sourceMount={
 name:'read-only-related-coverage-fixture',
 configureServer(server){
  server.middlewares.use(async(req,res,next)=>{
   const match=String(req.url).match(/\/newsdata\/insight_story_first\/(manifest\.json|(?:candidates|detail)-[a-f0-9]{64}\.json)(?:[?]|$)/u);
   if(!match)return next();
   try{
    const bytes=await readFile(join(publication,match[1]));
    res.writeHead(200,{'Content-Type':'application/json'});res.end(bytes);
   }catch{res.writeHead(404);res.end();}
  });
 },
};
const server=await createServer({plugins:[sourceMount],server:{host:'127.0.0.1',port:4195,strictPort:true}});
await server.listen();
const base=server.resolvedUrls.local[0],results=[];
let browser;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined});
 for(const width of [1440,390,320]){
  const ctx=await browser.newContext({viewport:{width,height:900}});
  try{
   const page=await ctx.newPage(),errors=[],requests=[];
   page.on('pageerror',error=>errors.push(error.message));
   page.on('request',request=>requests.push(request.url()));
   await page.goto(base+'#/',{waitUntil:'domcontentloaded'});
   await page.locator('main.main-content').waitFor({timeout:30000});
   assert.equal(await page.locator('.ib-related-coverage').count(),0);
   assert.equal(requests.filter(url=>url.includes('/newsdata/insight_story_first/')).length,0);
   await page.goto(base+'#/insight',{waitUntil:'domcontentloaded'});
   const root=page.locator('[data-insight-source="story-first-publication"]'),
    ranked=root.locator('.ib-list .ib-event'),withinTitle=root.locator('.ib-story-heading h2'),
    related=root.locator('.ib-related-coverage');
   await root.waitFor({timeout:30000});
   const reference=root.getByRole('button',{name:'Read published reference'});
   if(await reference.isVisible())await reference.click();
   assert.equal(await ranked.count(),manifest.stories.length);
   const saved=await ranked.locator('.ib-story-headline').allTextContents();
   assert.deepEqual(saved,manifest.stories.map((s,i)=>(i+1)+'. '+(s.rankedTitle||s.title)));
   if(width<=720)assert.equal(await related.count(),0);
   await ranked.nth(manifest.stories.indexOf(origin)).click();
   await withinTitle.waitFor();
   await page.waitForFunction(title=>document.querySelector('.ib-story-heading h2')?.textContent===title,origin.title);
   await root.locator('[aria-label="Story timeline"]').waitFor({timeout:30000});
   assert.equal(await related.evaluate(el=>el.open),false);
   const before=requests.filter(url=>url.includes('/newsdata/insight_story_first/')).length;
   await related.locator(':scope > summary').press('Enter');
   assert.equal(await related.evaluate(el=>el.open),true);
   assert.match(await related.locator('p').textContent(),/may cover different incidents/u);
   assert.equal(await related.locator('button').count(),links.get(origin.id).length);
   assert.equal(requests.filter(url=>url.includes('/newsdata/insight_story_first/')).length,before);
   assert.deepEqual(await ranked.locator('.ib-story-headline').allTextContents(),saved);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   await related.getByRole('button',{name:new RegExp('^#'+links.get(origin.id)[0].position+' · ')}).press('Enter');
   await page.waitForFunction(title=>document.querySelector('.ib-story-heading h2')?.textContent===title&&
    document.activeElement===document.querySelector('.ib-story-heading h2'),target.title);
   await root.locator('[aria-label="Story timeline"]').waitFor({timeout:30000});
   assert.deepEqual(await ranked.locator('.ib-story-headline').allTextContents(),saved);
   if(width<=720)await root.getByRole('button',{name:'← All stories'}).click();
   await ranked.nth(manifest.stories.indexOf(unrelated)).click();
   await page.waitForFunction(title=>document.querySelector('.ib-story-heading h2')?.textContent===title,unrelated.title);
   assert.equal(await related.count(),0);
   assert.deepEqual(errors,[]);
   results.push({width,rankedCards:saved.length,relatedLinks:links.get(origin.id).length,openedPosition:links.get(origin.id)[0].position,
    keyboardFocus:true,unrelatedHasNoPanel:true,unchangedOrder:true,disclosureExtraRequests:0});
  }finally{await ctx.close();}
 }
}finally{await browser?.close();await server.close();}
const receipt={edition:new Date(manifest.referenceMs).toISOString(),engine:chromium.name(),results};
await writeFile(join(evidenceDir,'related-coverage-browser.json'),JSON.stringify(receipt,null,2)+'\n');
console.log(JSON.stringify(receipt,null,2));
