import assert from 'node:assert/strict';
import {cp,readFile,mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {chromium} from 'playwright';
import {createServer} from 'vite';
const [dir,evidence]=process.argv.slice(2);
if(!dir||!evidence||process.env.CI!=='true')throw Error('Use isolated CI checkout and explicit publication/evidence paths');
const archived=JSON.parse(execFileSync('git',['show','2487422a3203b2b500a74a7252b83fec2be0807c:public/newsdata/insight_story_first/manifest.json'],{encoding:'utf8'}));
const required=new Set(archived.stories.slice(1,6).map(s=>s.id));
const manifest=JSON.parse(await readFile(join(dir,'manifest.json'),'utf8'));
await mkdir(evidence,{recursive:true}); await cp(dir,'public/newsdata/insight_story_first',{recursive:true});
const server=await createServer({server:{host:'127.0.0.1',port:4177,strictPort:true}});
const result={incidentAuthority:manifest.incidentAuthority,viewports:[]};let browser;
try{
 await server.listen();browser=await chromium.launch(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{});
 for(const width of [1440,390]){
  const context=await browser.newContext({viewport:{width,height:900}});const page=await context.newPage();const requests=[];
  page.on('request',r=>requests.push(r.url()));const base=server.resolvedUrls.local[0];
  await page.goto(base+'#/');await page.locator('main.main-content').waitFor({timeout:30000});
  assert.equal(requests.filter(u=>u.includes('/insight_story_first/')).length,0,'Main startup made Insight requests');
  await page.goto(base+'#/insight');const root=page.locator('[data-insight-source="story-first-publication"]');
  await root.waitFor({timeout:30000});
  const cards=root.locator('.ib-story-card');await cards.first().waitFor();
  const actual=(await root.locator('.ib-story-headline').allTextContents()).map(t=>t.replace(/^\d+\.\s*/,''));
  assert.deepEqual(actual,manifest.stories.map(s=>s.title));
  const associated=[],accessibleIds=new Set();
  for(let i=0;i<manifest.stories.length;i++){
   const story=manifest.stories[i],alternates=story.alternateBriefings??[];
   if(![story,...alternates].some(s=>required.has(s.id)))continue;
   associated.push(story.id); if(required.has(story.id))accessibleIds.add(story.id);
   await cards.nth(i).locator('button').click();
   await root.locator('[aria-label="Story timeline"]').waitFor({timeout:30000});
   if(alternates.some(s=>required.has(s.id))){
    const section=root.locator('details').filter({has:page.getByText(/Other angles on this issue/)}).first();
    await section.locator(':scope > summary').click();
    for(const alt of alternates.filter(s=>required.has(s.id))){
     await section.getByRole('button',{name:alt.title,exact:true}).click();
     await page.waitForFunction(title=>document.querySelector('.ib-detail h2')?.textContent===title,alt.title);
     accessibleIds.add(alt.id);
    }
   }
   if(width===390)await root.getByRole('button',{name:/All stories/}).click();
  }
  await page.screenshot({path:join(evidence,'incident-'+width+'.png')});
  result.viewports.push({width,rendered:actual.length,incidentCards:associated.length,originalBriefingsAccessible:accessibleIds.size,fiveToOne:associated.length===1&&accessibleIds.size===required.size});
  await context.close();
 }
}finally{await writeFile(join(evidence,'incident-browser.json'),JSON.stringify(result,null,2));await browser?.close();await server.close();}
console.log(JSON.stringify(result,null,2));
