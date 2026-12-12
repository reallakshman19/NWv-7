import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
const base='http://127.0.0.1:4197/';
const edition=process.env.INSIGHT_RANKED_EDITION_ROOT;
const directory=process.env.INSIGHT_RANKED_BROWSER_OUTPUT||'artifacts/insight-ranked-browser';
const source=name=>(edition?edition+'/':'')+'public/newsdata/'+name+'_latest.json';
const sections=JSON.parse(await fs.readFile(source('sections'),'utf8'));
const published=process.env.INSIGHT_RANKED_BROWSER_PUBLICATION;
const insight=JSON.parse(await fs.readFile(published||source('insight'),'utf8'));
// The real immutable source files replace ONLY compiled test assets, not
// production sources, network responses or application code.
if(edition){await fs.mkdir('dist/newsdata',{recursive:true});for(const name of ['sections','insight'])await fs.copyFile(name==='insight'&&published?published:source(name),'dist/newsdata/'+name+'_latest.json');}
const observedAt=Math.max(Number(sections.fetchedAt),Number(insight.fetchedAt))+120000;
await fs.mkdir(directory,{recursive:true});
const preview=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4197','--strictPort','--base','/'],{stdio:'inherit'});
const results=[];let browser;
try{
 for(let i=0;i<60;i++){
  try{if((await fetch(base)).ok)break;}catch{}
  if(i===59)throw Error('Preview unavailable');
  await new Promise(resolve=>setTimeout(resolve,500));
 }
 browser=await chromium.launch({headless:true});
 for(const width of (process.env.INSIGHT_RANKED_BROWSER_WIDTHS||'390,1024,1440').split(',').map(Number)){
  const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(String(error)));
  await page.clock.setFixedTime(new Date(observedAt));
  const row={width,journeys:[],errors};results.push(row);
  const capture=async(name,fn)=>{
   try{await fn();await page.screenshot({path:directory+'/'+width+'-'+name+'.png',fullPage:true});row.journeys.push({name,passed:true});}
   catch(error){row.journeys.push({name,passed:false,error:String(error)});}
  };
  const list=page.getByRole('region',{name:'Ranked events'});
  const detail=page.getByRole('article',{name:'Event briefing'});
  await capture('ranked-list',async()=>{
   await page.goto(base+'#/insight',{waitUntil:'domcontentloaded'});
   await list.waitFor({timeout:120000});
   await page.waitForFunction(()=>document.querySelector('[data-top-story-rank]')||document.body.innerText.includes('No multi-angle stories identified'),null,{timeout:120000});
   const ranks=await list.locator('[data-top-story-rank]').evaluateAll(nodes=>nodes.map(n=>({rank:+n.dataset.topStoryRank,angles:+n.dataset.insightAngleCount})));
   row.ranks=ranks;
   row.earlierSourceLabels=await list.getByText(/\d+ earlier sources?/).count();
   assert.equal(await page.locator('.ib-lanes,.ib-toolbar,.ib-reading-options').count(),0);
   assert.ok(ranks.length<=10);
   assert.ok(ranks.every(x=>x.rank>=1&&x.rank<=50&&x.angles>=2));
   assert.equal(new Set(ranks.map(x=>x.rank)).size,ranks.length);
   assert.deepEqual(ranks.map(x=>x.rank),ranks.map(x=>x.rank).sort((a,b)=>a-b));
  });
  if(row.ranks?.length===0){
   for(const name of ['overview','angles','timeline','sources'])row.journeys.push({name,passed:false,notExercised:true,reason:'No qualifying story in this real edition'});
   await context.close();continue;
  }
  await capture('overview',async()=>{
   await list.locator('.ib-event').first().click({timeout:15000});
   await detail.waitFor();
   assert.ok(await detail.locator('.ib-headline-angles .ib-angle-label').count()>=2);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  });
  for(const [name,button,region] of [['angles','Perspectives','Perspectives'],['timeline','Timeline','Timeline'],['sources','Sources','Sources']]){
   await capture(name,async()=>{
    await detail.getByRole('button',{name:button,exact:true}).click({timeout:10000});
    await detail.getByRole('region',{name:region,exact:true}).waitFor({timeout:10000});
    assert.ok(await detail.getByRole('region',{name:'Overview',exact:true}).isVisible());
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
    if(name==='angles')assert.ok(await detail.getByRole('region',{name:'Reporting angles'}).locator('.ib-perspective').count()>=2);
    if(name==='sources')assert.ok(await detail.getByRole('region',{name:region,exact:true}).locator('a[href^="http"]').count()>0);
   });
  }
  await capture('settings-roundtrip',async()=>{
   await page.goto(base+'#/settings',{waitUntil:'domcontentloaded'});
   const history=page.getByRole('combobox',{name:'Insight history window'});
   await history.waitFor({timeout:20000});
   await history.selectOption('72');
   await page.getByRole('combobox',{name:'Insight text size'}).selectOption('large');
   await page.reload({waitUntil:'domcontentloaded'});
   await history.waitFor({timeout:20000});
   assert.equal(await history.inputValue(),'72');
   assert.equal(await page.getByRole('combobox',{name:'Insight text size'}).inputValue(),'large');
   await page.goto(base+'#/insight',{waitUntil:'domcontentloaded'});
   await page.locator('[data-insight-briefing][data-reading-size="large"]').waitFor({timeout:120000});
   if(width<=720&&await list.locator('.ib-event').count()){const first=list.locator('.ib-event').first();await first.click();await page.getByRole('button',{name:/All stories/}).click();await page.waitForFunction(()=>document.activeElement===document.querySelector('.ib-list .ib-event'));}
  });
  await context.close();
 }
}finally{
 await fs.writeFile(directory+'/results.json',JSON.stringify({observedAt,results},null,2));
 console.log('[Ranked Insight browser]',JSON.stringify(results));
 await browser?.close();preview.kill();
}
if(results.some(row=>row.errors.length||row.journeys.some(j=>!j.passed)))process.exitCode=1;
