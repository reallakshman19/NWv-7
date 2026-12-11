// Live publisher media in a real local compiled application. The input is
// the actual collector artifact, not a synthetic article or image fixture.
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
if(process.platform==='win32')assert.equal(path.parse(process.cwd()).root.toLowerCase(),'d:\\','Browser workspace must be D:');
const publication=JSON.parse(await readFile('public/newsdata/sections_latest.json','utf8'));
const sourceRows=Object.entries(publication.sections).filter(([key])=>key!=='topStories').flatMap(([,rows])=>rows);
const publishedImages=new Set(sourceRows.flatMap(row=>[row.imageUrl,...(row.imageAlternatives||[])]).filter(Boolean));
const observations=Object.fromEntries(sourceRows.flatMap(row=>(row.imageObservations||[]).map(item=>[item.url,item])));
const base='http://127.0.0.1:4238';
const out='artifacts/home-media-browser';
await mkdir(out,{recursive:true});
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4238','--strictPort'],{stdio:'ignore'});
let browser;
const results=[];
try{
 for(let n=0;n<80;n++){try{if((await fetch(base)).ok)break;}catch{}await new Promise(r=>setTimeout(r,300));}
 browser=await chromium.launch({headless:true});
 for(const width of [1366,390])for(const mode of ['timeline','newspaper']){
  const context=await browser.newContext({viewport:{width,height:width===390?844:900},serviceWorkers:'block'});
  const errors=[],networkFailures=[];
  await context.route('**/*',route=>{
   const req=route.request();
   if(req.url().startsWith(base+'/')||(req.resourceType()==='image'&&publishedImages.has(req.url())))return route.continue();
   return route.abort();
  });
  const page=await context.newPage();
  const cdp=await context.newCDPSession(page);
  await cdp.send('Performance.enable');await cdp.send('Network.enable');
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:width===390?4:1});
  const imageRequests=new Set(),bytes={images:0,all:0};
  cdp.on('Network.requestWillBeSent',event=>{if(event.type==='Image')imageRequests.add(event.requestId);});
  cdp.on('Network.loadingFinished',event=>{bytes.all+=event.encodedDataLength||0;if(imageRequests.has(event.requestId))bytes.images+=event.encodedDataLength||0;});
  const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
  page.on('pageerror',error=>errors.push(error.message));
  page.on('requestfailed',req=>{if(req.resourceType()==='image'&&publishedImages.has(req.url()))networkFailures.push({url:req.url(),error:req.failure()?.errorText,collectorObservation:observations[req.url()]||null});});
  const imageResponses=[];
  page.on('response',res=>{if(res.request().resourceType()==='image'&&publishedImages.has(res.url()))imageResponses.push({url:res.url(),status:res.status(),mime:res.headers()['content-type']||''});});
  const result={mode,width,sourceRows:sourceRows.length,sourceImageUrls:publishedImages.size,ok:false,errors,networkFailures,imageResponses};
  try{
   await page.addInitScript(mode=>{if(!localStorage.getItem('dailyEventAI_settings'))localStorage.setItem('dailyEventAI_settings',JSON.stringify({uiMode:mode,timeline:{hours:48},newspaper:{hours:48}}));},mode);
   const started=performance.now(),before=await metrics();
   await page.goto(base+'/?preferSnapshots=true#/',{waitUntil:'domcontentloaded'});
   const root=page.locator(mode==='timeline'?'.home-timeline':'.home-newspaper');
   await root.waitFor({state:'visible',timeout:60000});
   const title=root.locator(mode==='timeline'?'.home-event-copy h3':'.headline-lead .image-card__headline').first();
   await title.waitFor({state:'visible',timeout:60000});
   result.firstHeadlineMs=performance.now()-started;
   const ready=await metrics();
   result.firstHeadlineMainTaskSeconds=ready.TaskDuration-before.TaskDuration;
   result.firstHeadlineHeapBytes=ready.JSHeapUsedSize;
   result.firstHeadlineTransferBytes=bytes.all;
   const excerpt=root.locator(mode==='timeline'?'.home-event-summary':'.home-paper-excerpt:not(.home-paper-excerpt--missing)').first();
   await excerpt.waitFor({state:'visible',timeout:30000});
   result.excerptLength=(await excerpt.innerText()).length;
   if(mode==='newspaper'){
    const intro=root.locator('.headline-lead .home-paper-intro'),photo=root.locator('.headline-lead [data-story-photo]');
    if(await intro.count()&&await photo.count())assert.equal(await intro.evaluate(el=>Boolean(el.compareDocumentPosition(el.parentElement.querySelector('[data-story-photo]'))&Node.DOCUMENT_POSITION_FOLLOWING)),true,'intro precedes the photo');
   }
   // Live publication refresh can replace the first headline between locator
   // resolution and style read. Empty computed style is not a real measurement.
   const titleLink=title.locator('a').first();
   await titleLink.waitFor({state:'visible',timeout:15000});
   const deadline=Date.now()+5000;
   do{
    result.headlineDecoration=await titleLink.evaluate(el=>el.isConnected?getComputedStyle(el).textDecorationLine:'').catch(()=> '');
    if(result.headlineDecoration)break;
    await page.waitForTimeout(100);
   }while(Date.now()<deadline);
   assert.equal(result.headlineDecoration,'none','connected headline must not have resting underline');
   assert.ok(result.excerptLength>0,'publisher excerpt is readable');
   // Scroll a bounded group of stories into view, allowing native lazy loading.
   const photos=root.locator('[data-story-photo]');
   for(let i=0;i<Math.min(8,await photos.count());i++){
    await photos.nth(i).scrollIntoViewIfNeeded({timeout:3000}).catch(()=>{});
    await page.waitForTimeout(250);
   }
   await page.waitForFunction(()=>Array.from(document.querySelectorAll('[data-story-photo] img')).some(img=>img.complete&&img.naturalWidth>1&&img.naturalHeight>1),null,{timeout:25000});
   result.decoded=await root.locator('[data-story-photo][data-photo-state="decoded"] img').evaluateAll(images=>images.filter(img=>img.complete&&img.naturalWidth>1).map(img=>({url:img.currentSrc||img.src,width:img.naturalWidth,height:img.naturalHeight,origin:img.closest('[data-story-photo]')?.dataset.photoOrigin,attribution:img.closest('[data-story-photo]')?.querySelector('figcaption')?.textContent||''})));
   assert.ok(result.decoded.length>0,'real publisher image decoded');
   const reading=await metrics();
   result.readingMetrics={elapsedMs:performance.now()-started,mainTaskSeconds:reading.TaskDuration-before.TaskDuration,heapBytes:reading.JSHeapUsedSize,imageTransferBytes:bytes.images,totalTransferBytes:bytes.all,observedImageRequests:imageRequests.size};
   assert.ok(result.decoded.every(image=>publishedImages.has(image.url)),'images belong to the acquired publication');
   assert.ok(result.decoded.filter(image=>image.origin==='related').every(image=>image.attribution.startsWith('Related coverage photo:')),'related photos are explicitly attributed');
   await page.evaluate(()=>window.scrollTo(0,0));
   await page.screenshot({path:out+'/'+mode+'-'+width+'.png'});
   await root.locator('[data-story-photo][data-photo-state="decoded"]').first().scrollIntoViewIfNeeded();
   await page.screenshot({path:out+'/'+mode+'-'+width+'-reading.png'});
   if(mode==='timeline'){
    const images=page.getByRole('button',{name:'Images',exact:true}),summaries=page.getByRole('button',{name:'Summaries',exact:true});
    await images.click();await summaries.click();assert.equal(await images.getAttribute('aria-pressed'),'false');
    assert.equal(await root.locator('[data-story-photo]').count(),0);
    await page.reload({waitUntil:'domcontentloaded'});await images.waitFor({state:'visible'});
    assert.equal(await images.getAttribute('aria-pressed'),'false');assert.equal(await summaries.getAttribute('aria-pressed'),'false');
    await images.click();await summaries.click();
   }else{
    await page.getByRole('button',{name:'Save edition',exact:true}).click();
    const select=page.getByRole('combobox',{name:'Select newspaper edition'});
    await page.waitForFunction(()=>document.querySelector('select[aria-label="Select newspaper edition"]')?.options.length>1);
    const saved=await select.locator('option').nth(1).getAttribute('value');
    await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>document.querySelector('select[aria-label="Select newspaper edition"]')?.options.length>1);
    await select.selectOption(saved);
    await root.locator('.headline-lead .image-card__headline').waitFor({state:'visible'});
    await root.locator('.home-paper-excerpt:not(.home-paper-excerpt--missing)').first().waitFor({state:'visible'});
    result.archiveRestored=true;
   }
   assert.equal(errors.length,0,errors.join('; '));
   result.ok=true;
  }catch(error){result.error=String(error);await page.screenshot({path:out+'/'+mode+'-'+width+'-failure.png'}).catch(()=>{});}
  finally{results.push(result);await context.close();}
 }
}finally{
 await writeFile(out+'/report.json',JSON.stringify({publicationFetchedAt:publication.fetchedAt,results},null,2));
 console.log(JSON.stringify({results},null,2));
 await browser?.close();server.kill();
 if(results.length!==4||results.some(r=>!r.ok))process.exitCode=1;
}
