import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
const base='http://127.0.0.1:4197/',dir='artifacts/ins-ui';
const snapshot=JSON.parse(await fs.readFile(process.env.INSIGHT_PREVIEW_PUBLICATION||'public/newsdata/insight_latest.json','utf8'));
const sections=JSON.parse(await fs.readFile('public/newsdata/sections_latest.json','utf8'));
const direct=value=>{try{const u=new URL(value);u.hash='';return u.href;}catch{return '';}};
const images=new Map(Object.values(sections.sections||{}).flat().filter(row=>row.imageUrl&&row.url).map(row=>[direct(row.url),row.imageUrl]));
const recoveredStories=snapshot.stories.filter(row=>row.imageSource==='publisher_metadata'&&row.imageUrl);
const imageStories=[...recoveredStories,...snapshot.stories.filter(row=>row.imageSource!=='publisher_metadata'&&(row.imageUrl||images.has(direct(row.url))))];
await fs.mkdir(dir,{recursive:true});
const preview=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4197','--strictPort','--base','/'],{stdio:'inherit'});
const results=[];let browser;
try{
 for(let i=0;i<60;i++){try{if((await fetch(base)).ok)break;}catch{}if(i===59)throw Error('Preview unavailable');await new Promise(r=>setTimeout(r,500));}
 browser=await chromium.launch({headless:true});
 for(const width of [360,390,1280,1440]){
  const context=await browser.newContext({viewport:{width,height:width<720?844:900},serviceWorkers:'block'});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await page.clock.setFixedTime(new Date(Number(snapshot.fetchedAt)+120000));
  const row={width,checks:[],imageStats:[],errors};results.push(row);
  try{
   await page.goto(base+'#/insight',{waitUntil:'domcontentloaded',timeout:90000});
   const list=page.getByRole('region',{name:'Ranked events'});
   const first=list.locator('.ib-event').first();await first.waitFor({timeout:120000});await first.click();
   const detail=page.getByRole('article',{name:'Event briefing'});await detail.waitFor();
   async function capture(name){
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'page overflow '+name);
    assert.ok(await detail.locator('h2').isVisible());
    const images=await detail.locator('figure[data-story-photo]').evaluateAll(nodes=>nodes.map(n=>({state:n.dataset.photoState,src:n.querySelector('img')?.getAttribute('src'),credit:n.querySelector('figcaption')?.textContent||''})));
    assert.equal(new Set(images.filter(i=>i.src).map(i=>i.src)).size,images.filter(i=>i.src).length,'duplicate photo within reader');
    for(const i of images.filter(i=>i.state==='decoded'))assert.ok(i.credit.includes('Image supplied by'),'missing photo credit');
    row.imageStats.push({name,images});row.checks.push(name);
    await page.screenshot({path:dir+'/'+width+'-'+name+'.png',fullPage:true});
   }
   for(const view of ['Overview','Timeline','Perspectives','Sources']){
    if(view!=='Overview')await detail.getByRole('button',{name:view,exact:true}).click();
    assert.ok(await detail.getByRole('region',{name:'Overview',exact:true}).isVisible(),'overview disappeared');
    await detail.getByRole('region',{name:view,exact:true}).waitFor();
    if(view==='Overview'){
      assert.ok((await detail.locator('.ib-finding').count())<=2,'brief exceeds two findings');
      const sizes=await detail.locator('.ib-crisp h3,.ib-compact-timeline h3,.ib-compact-timeline time,.ib-compact-timeline li p').evaluateAll(nodes=>nodes.map(n=>({tag:n.tagName,size:parseFloat(getComputedStyle(n).fontSize)})));
      assert.ok(sizes.every(n=>n.size<=18),'oversized compact reader typography');
      assert.ok((await detail.locator('.ib-compact-timeline li').count())<=3,'compact timeline exceeds configured size');
      assert.equal(await detail.locator('.ib-reader-actions button').count(),3);
    }
    assert.ok(await detail.getByRole('region',{name:'Story timeline',exact:true}).isVisible());
    const visibleQualifications=await detail.locator('.ib-qualification-detail:visible').count();
    const renderedMeta=await detail.locator('.ib-meta:visible').allInnerTexts();
    assert.ok(!renderedMeta.some(t=>/matching extracted records|not proof of independent corroboration|publisher assertion|without agency attribution/i.test(t)),'technical prose still visible in metadata');
    assert.equal(visibleQualifications,0,'technical qualification prose expanded by default');
    const qualifier=detail.locator('button.ib-qualification-mark:visible').first();
    if(await qualifier.count()){await qualifier.click();assert.equal(await qualifier.getAttribute('aria-expanded'),'true');await qualifier.press('Escape');assert.equal(await qualifier.getAttribute('aria-expanded'),'false');}
    await capture(view);
    if(view!=='Overview'){await detail.getByRole('button',{name:view,exact:true}).click();assert.equal(await detail.getByRole('button',{name:view,exact:true}).getAttribute('aria-expanded'),'false');}
   }
   await detail.getByText('Full reporting and evidence',{exact:true}).click();
   await detail.getByRole('region',{name:'Evidence and limitations'}).waitFor();await capture('evidence');
   if(width<720){await page.getByRole('button',{name:'All stories'}).click();await first.waitFor();}
   const options=page.locator('.ib-reading-options');
   if(!(await options.getAttribute('open')!==null))await options.locator('summary').click();
   await page.getByLabel('Images',{exact:true}).selectOption('off');
   if(width<720)await first.click();
   await detail.getByRole('region',{name:'Overview',exact:true}).waitFor();
   assert.equal(await detail.locator('figure[data-story-photo]').count(),0);
   await capture('text-only');
   assert.deepEqual(errors,[]);row.status='PASS';
   // Find a real image-bearing story, not a mock or a forced image injection.
   if(width<720){await page.getByRole('button',{name:'All stories'}).click();await first.waitFor();}
   if(!(await options.getAttribute('open')!==null))await options.locator('summary').click();
   await page.getByRole('combobox',{name:'Images',exact:true}).selectOption('on');
   const search=page.getByRole('searchbox',{name:'Search stories'});
   row.mediaProbe={candidates:imageStories.length,recoveredCandidates:recoveredStories.length,attempted:0,decoded:0,recoveredDecoded:0,found:0,roles:[]};
   for(const story of imageStories.slice(0,8)){
    row.mediaProbe.attempted++;
    await search.fill(story.title);
    const cards=list.locator('.ib-story-card');
    const card=cards.filter({hasText:story.title}).first();
    if(!await card.count())continue;
    const photo=card.locator('figure[data-story-photo]');
    try{await photo.waitFor({state:'attached',timeout:4000});row.mediaProbe.found++;}catch{continue;}
    await card.locator('button.ib-event').click();
    const readerPhoto=detail.locator('figure[data-story-photo]').first();
    try{await readerPhoto.waitFor({timeout:3000});await readerPhoto.scrollIntoViewIfNeeded();await detail.locator('figure[data-photo-state="decoded"]').first().waitFor({timeout:8000});row.mediaProbe.decoded++;
      const actual=await detail.locator('figure[data-photo-state="decoded"]').first().evaluate(node=>({src:node.querySelector('img')?.getAttribute('src'),role:node.className,shape:node.dataset.photoShape,credit:node.querySelector('figcaption')?.textContent}));
      row.mediaProbe.roles.push(actual);
      if(story.imageSource==='publisher_metadata'&&[story.imageUrl,...(story.imageAlternatives||[])].includes(actual.src))row.mediaProbe.recoveredDecoded++;
      assert.ok(actual.credit?.includes('Image supplied by'),'missing publisher credit');}catch{}
    await page.screenshot({path:dir+'/'+width+'-publisher-image.png',fullPage:true});
    if(width<720)await page.getByRole('button',{name:'All stories'}).click();
    if(row.mediaProbe.recoveredDecoded||(!recoveredStories.length&&row.mediaProbe.decoded))break;
   }
   console.log('INS_UI_MEDIA',JSON.stringify({width,...row.mediaProbe}));
   assert.deepEqual(errors,[]);
  }catch(e){row.status='FAIL';row.error=String(e);await page.screenshot({path:dir+'/'+width+'-failure.png',fullPage:true}).catch(()=>{});}
  finally{await context.close();}
 }
}finally{await browser?.close();preview.kill();await fs.writeFile(dir+'/browser.json',JSON.stringify({snapshotFetchedAt:snapshot.fetchedAt,results},null,2));}
console.log('INS_UI_BROWSER',JSON.stringify(results.map(r=>({width:r.width,checks:r.checks.length,status:r.status,error:r.error}))));
assert.equal(results.filter(r=>r.status==='PASS').length,4);
