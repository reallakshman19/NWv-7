// Actual generated publication, real Chromium, no request mocks.
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {cp,mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {performance} from 'node:perf_hooks';
const [publication,evidenceDir]=process.argv.slice(2);
if(!publication||!evidenceDir)throw Error('Explicit publication and evidence directory required');
const manifest=JSON.parse(await readFile(join(publication,'manifest.json'),'utf8'));
await mkdir(evidenceDir,{recursive:true});
await cp(publication,'public/newsdata/insight_story_first',{recursive:true});
const server=await createServer({server:{host:'127.0.0.1',port:4173,strictPort:true}});
await server.listen();
let browser;const results=[];
try{
 browser=await chromium.launch({headless:true});
 const base=server.resolvedUrls.local[0];
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  const context=await browser.newContext({viewport}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const start=performance.now();
  await page.goto(base+'#/insight',{waitUntil:'domcontentloaded'});
  const root=page.locator('[data-insight-source="story-first-publication"]');
  await root.waitFor({timeout:30000});
  const cards=root.locator('.ib-story-card'),count=await cards.count(),elapsed=Math.round(performance.now()-start);
  let expanded=false,expandMs=null,days=0;
  if(count){
   await cards.first().locator('button').click();
   const timeline=root.locator('[aria-label="Story timeline"]');
   await timeline.waitFor({timeout:30000});
   const disclosure=timeline.locator('details.ib-day-disclosure');
   days=await disclosure.count();
   if(days){const at=performance.now();await disclosure.first().locator('summary').click();expanded=await disclosure.first().evaluate(el=>el.open);expandMs=Math.round(performance.now()-at);}
  }
  await page.screenshot({path:join(evidenceDir,'insight-'+viewport.width+'.png'),fullPage:true});
  results.push({viewport,count,days,expanded,expandMs,readerMs:elapsed,errors,manifestStories:manifest.stories.length});
  await context.close();
 }
}finally{
 await writeFile(join(evidenceDir,'browser-replay.json'),JSON.stringify(results,null,2));
 await browser?.close();await server.close();
}
console.log(JSON.stringify(results));
