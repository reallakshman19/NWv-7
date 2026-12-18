import assert from 'node:assert/strict';
import {readFile,writeFile,realpath} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {createServer} from 'vite';

const [preview,out]=process.argv.slice(2);
if(!preview||!out)throw Error('Explicit private preview and receipt paths required');
const path=await realpath(preview);
const manifest=JSON.parse(await readFile(join(path,'manifest.json'),'utf8'));
assert.equal(manifest.reviewedRankedPreview?.published,false);
const card=manifest.stories.find(x=>x.reviewedCoverage?.briefings>1);
assert.ok(card);
const allowlist=new Set(['manifest.json',...manifest.stories.flatMap(x=>[x,...(x.alternateBriefings??[])].map(b=>b.detail))]);
const server=await createServer({server:{host:'127.0.0.1',port:4187,strictPort:true},plugins:[{
 name:'read-only-reviewed-insight',
 configureServer(s){s.middlewares.use(async(req,res,next)=>{
  const m=req.url?.match(/^\/newsdata\/insight_story_first\/([^?]+)(?:\?.*)?$/u);
  if(!m)return next();
  if(!allowlist.has(m[1])){res.statusCode=404;return res.end();}
  try{const bytes=await readFile(join(path,m[1]));res.setHeader('Content-Type','application/json');res.end(bytes);}
  catch{res.statusCode=500;res.end();}
 });},
}]});
await server.listen();
const base=server.resolvedUrls.local[0];
const origin=new URL(base).origin, results=[];
let browser;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.INSIGHT_CHROMIUM||undefined});
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  const browserContext=await browser.newContext({viewport});
  const localRequests=[], errors=[];
  try{
   const page=await browserContext.newPage();
   page.on('pageerror',e=>errors.push(e.message));
   page.on('response',r=>{if(/\/insight_story_first\//u.test(r.url()))localRequests.push([new URL(r.url()).pathname,r.status()]);});
   await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
   await page.goto(base+'#/insight',{waitUntil:'domcontentloaded'});
   const root=page.locator('[data-insight-source="story-first-publication"]');
   await root.locator('[data-insight-private-review]').waitFor({timeout:35000});
   const incompatible=root.getByRole('button',{name:'Read published reference'});
   if(await incompatible.count())await incompatible.click();
   const cards=root.locator('.ib-story-card');
   await cards.nth(manifest.stories.length-1).waitFor();
   assert.equal(await cards.count(),manifest.stories.length);
   assert.equal(await root.getByText('Editorial ranking settings',{exact:true}).count(),0);
   const coldDetails=localRequests.filter(([f])=>/\/detail-/u.test(f)).length;
   if(viewport.width<=720)assert.equal(coldDetails,0);
   await cards.nth(manifest.stories.indexOf(card)).locator('button.ib-event').click();
   const region=root.locator('[data-insight-reviewed-coverage]');
   await region.locator('summary').click();
   const ordered=[card,...card.alternateBriefings];
   assert.equal(await region.locator('[data-insight-open-briefing]').count(),ordered.length);
   const opened=[];
   for(const row of ordered){
    await region.locator('[data-insight-open-briefing]').filter({hasText:row.title}).and(region.locator(`[data-insight-open-briefing="${row.id}"]`)).click();
    await page.waitForFunction(id=>document.querySelector('.ib-detail')?.getAttribute('data-insight-loaded-detail-id')===id,row.id,{timeout:10000});
    assert.equal(await root.locator('.ib-story-heading h2').textContent(),row.title);
    await root.getByRole('region',{name:'Story timeline'}).or(root.locator('[aria-label="Story timeline"]')).first().waitFor();
    opened.push(row.id);
   }
   let witnessVerified=false;
   const witnessUrl=process.env.INSIGHT_WITNESS_URL;
   if(witnessUrl){
    let bound;
    for(const row of ordered){
     const d=JSON.parse(await readFile(join(path,row.detail),'utf8'));
     for(const day of d.days)for(const angle of day.angles)for(const claim of angle.contributions)
      if(!bound&&claim.sources.some(source=>source.url===witnessUrl))bound={row,day:day.day,text:claim.text};
    }
    assert.ok(bound,'Requested source has no visible briefing contribution');
    await region.locator(`[data-insight-open-briefing="${bound.row.id}"]`).click();
    await page.waitForFunction(id=>document.querySelector('.ib-detail')?.getAttribute('data-insight-loaded-detail-id')===id,bound.row.id);
    const day=root.locator(`.ib-day-disclosure[data-day="${bound.day}"]`);
    await day.locator(':scope > summary').click();
    const claim=day.locator('.ib-day-claim').filter({has:page.getByText(bound.text,{exact:true})}).first();
    await claim.locator('details > summary').click();
    await claim.getByRole('link').filter({visible:true}).first().waitFor();
    assert.ok((await claim.getByRole('link').evaluateAll(els=>els.map(el=>el.href))).includes(witnessUrl));
    witnessVerified=true;
   }
   const field=region.getByRole('searchbox',{name:'Filter briefings'});
   await field.fill('not-a-matching-briefing-92');
   await region.getByRole('status').getByText('0 matching briefings').waitFor();
   await field.clear();
   assert.equal(await region.locator('[data-insight-open-briefing]').count(),ordered.length);
   const alternate=ordered.find(row=>row.id!==card.id);
   assert.ok(alternate);
   await region.locator(`[data-insight-open-briefing="${alternate.id}"]`).click();
   await page.waitForFunction(id=>document.querySelector('.ib-detail')?.getAttribute('data-insight-loaded-detail-id')===id,alternate.id);
   await region.getByRole('button',{name:'Back to lead briefing'}).click();
   await page.waitForFunction(id=>document.querySelector('.ib-detail')?.getAttribute('data-insight-loaded-detail-id')===id,card.id);
   if(viewport.width<=720){
    await root.getByRole('button',{name:/All stories/}).click();
    await cards.first().locator('button.ib-event').waitFor();
    assert.equal(await root.locator('.ib-detail').count(),0);
   }
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);
   assert.deepEqual(errors,[]);
   const detailSuccess=new Set(localRequests.filter(([f,s])=>f.includes('/detail-')&&s===200).map(([f])=>f.split('/').at(-1)));
   assert.ok(ordered.every(x=>detailSuccess.has(x.detail)));
   results.push({viewport,visibleCards:await cards.count(),opened,coldDetails,detailSuccess:[...detailSuccess],filterAndReturn:true,witnessVerified,errors});
  }finally{await browserContext.close();}
 }
 await writeFile(out,JSON.stringify({mode:'loopback-actual-insight-reader',servedManifest:manifest.referenceMs,projection:manifest.reviewedRankedPreview.projection??'reviewed',prototype:true,published:false,results},null,2)+'\n');
}finally{
 await browser?.close();
 await server.close();
}
