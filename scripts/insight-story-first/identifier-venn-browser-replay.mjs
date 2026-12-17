import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {buildInsightIdentifierProfile as profile,compareInsightIdentifierProfiles as compare} from '../../src/services/insightIdentifierVenn.mjs';

const [publication,evidenceDir]=process.argv.slice(2);
if(!publication||!evidenceDir)throw Error('Pass published edition and private evidence directory');
const load=name=>readFile(join(publication,name),'utf8').then(JSON.parse);
const manifest=await load('manifest.json');
const source=manifest.stories.find(s=>/at least 50 workers still trapped/i.test(s.title));
const target=manifest.stories.find(s=>/trade unions demand strict action/i.test(s.title));
assert.ok(source&&target,'Choose the pinned real Asansol edition');
const expected=compare(profile(source,await load(source.detail)),profile(target,await load(target.detail)));
assert.ok(expected.shared>=2,'The actual pair must have shared evidence, not empty-circle output');
await mkdir(evidenceDir,{recursive:true});
const sourceMount={name:'venn-source-replay',configureServer(server){
 server.middlewares.use(async(req,res,next)=>{
  const m=String(req.url).match(/\/newsdata\/insight_story_first\/(manifest\.json|(?:candidates|detail)-[a-f0-9]{64}\.json)(?:[?]|$)/u);
  if(!m)return next();
  try{const bytes=await readFile(join(publication,m[1]));res.writeHead(200,{'Content-Type':'application/json'});res.end(bytes);}
  catch{res.writeHead(404);res.end();}
 });
}};
const server=await createServer({plugins:[sourceMount],server:{host:'127.0.0.1',port:4195,strictPort:true}});
await server.listen();
let browser;
const receipts=[];
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 for(const width of [1440,390,320]){
  const context=await browser.newContext({viewport:{width,height:900}});
  try{
   const page=await context.newPage(),errors=[],fetches=[];
   page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>fetches.push(r.url()));
   await page.goto(server.resolvedUrls.local[0]+'#/insight',{waitUntil:'domcontentloaded'});
   const root=page.locator('[data-insight-source="story-first-publication"]');await root.waitFor({timeout:30000});
   const reference=root.getByRole('button',{name:'Read published reference'});
   if(await reference.isVisible())await reference.click();
   const cards=root.locator('.ib-list .ib-event');await cards.first().waitFor({timeout:30000});
   const original=await cards.locator('.ib-story-headline').allTextContents();
   assert.deepEqual(original,manifest.stories.map((s,i)=>(i+1)+'. '+(s.rankedTitle||s.title)));
   await cards.nth(manifest.stories.indexOf(source)).click();
   const venn=root.locator('.ib-venn'),summary=venn.locator(':scope > summary');await summary.waitFor({timeout:30000});
   assert.equal(await venn.evaluate(e=>e.open),false);
   assert.equal(fetches.filter(url=>url.includes(target.detail)).length,0,'comparison eagerly loaded');
   await summary.press('Enter');
   const chooser=venn.getByRole('combobox',{name:'Second briefing'});
   await chooser.selectOption(target.id);
   const rows=venn.locator('.ib-venn-row');
   await rows.first().waitFor({timeout:30000});
   assert.equal(await rows.count(),12);
   assert.equal(await venn.locator('[data-overlap="shared"]').count(),expected.shared);
   assert.equal(await venn.getByRole('img').getAttribute('aria-label'),expected.leftOnly+' only in A, '+expected.shared+' shared, '+expected.rightOnly+' only in B');
   assert.equal(await root.locator('.ib-story-heading h2').textContent(),source.title);
   assert.deepEqual(await cards.locator('.ib-story-headline').allTextContents(),original);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'page overflow');
   await venn.screenshot({path:join(evidenceDir,'venn-'+width+'.png')});
   await summary.press('Enter');
   assert.equal(await venn.evaluate(e=>e.open),false);
   assert.deepEqual(errors,[]);
   receipts.push({width,slots:12,shared:expected.shared,onlyA:expected.leftOnly,onlyB:expected.rightOnly,adjusted:expected.adjusted,rankingUntouched:true,keyboard:true,comparisonLoadedOnDemand:true});
  }finally{await context.close();}
 }
}finally{await browser?.close();await server.close();}
console.log(JSON.stringify({edition:new Date(manifest.referenceMs).toISOString(),receipts}));
