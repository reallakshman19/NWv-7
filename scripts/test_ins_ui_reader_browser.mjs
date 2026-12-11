import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
import {auditReaderTypography} from './insight_reader_typography.mjs';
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
  const row={width,checks:[],imageStats:[],roles:[],errors,falsifiers:{sourceCredit:false,chronology:false,readability:false,navigation:false,symbolOnly:false}};results.push(row);
  try{
   await page.goto(base+'#/insight',{waitUntil:'domcontentloaded',timeout:90000});
   const list=page.getByRole('region',{name:'Ranked events'});
   const first=list.locator('.ib-event').first();await first.waitFor({timeout:120000});await first.click();
   const detail=page.getByRole('article',{name:'Event briefing'});await detail.waitFor();
   async function observeRoles(scope,name){
    const decoded=await scope.locator('figure[data-photo-state="decoded"]:visible').evaluateAll(nodes=>nodes.map(n=>({src:n.querySelector('img')?.getAttribute('src'),role:n.className.match(/home-story-photo--insight-([a-z]+)/)?.[1],shape:n.dataset.photoShape,credit:n.querySelector('figcaption [aria-label]')?.getAttribute('aria-label')||'',creditText:n.querySelector('figcaption')?.textContent||'',creditHref:n.querySelector('figcaption a')?.href||'',origin:n.dataset.photoOrigin})));
    for(const image of decoded){assert.ok(/^(?:Image source:|Related coverage photo:)\s+\S/.test(image.credit),'missing credit '+name);assert.equal(image.creditText.trim(),'ⓘ','visible image credit must be symbol only');assert.ok(/^https?:\/\//.test(image.creditHref),'image source link missing');if(!row.roles.some(x=>x.role===image.role&&x.src===image.src))row.roles.push({...image,view:name});}
   }
   async function capture(name){
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'page overflow '+name);
    assert.ok(await detail.locator('h2').isVisible());
    const images=await detail.locator('figure[data-story-photo]').evaluateAll(nodes=>nodes.map(n=>({state:n.dataset.photoState,src:n.querySelector('img')?.getAttribute('src'),credit:n.querySelector('figcaption [aria-label]')?.getAttribute('aria-label')||'',creditText:n.querySelector('figcaption')?.textContent||'',creditHref:n.querySelector('figcaption a')?.href||''})));
    assert.equal(new Set(images.filter(i=>i.src).map(i=>i.src)).size,images.filter(i=>i.src).length,'duplicate photo within reader');
    for(const i of images.filter(i=>i.state==='decoded')){assert.ok(/^(?:Image source:|Related coverage photo:)\s+\S/.test(i.credit),'missing photo credit');assert.equal(i.creditText.trim(),'ⓘ','caption prose must not be visible');assert.ok(/^https?:\/\//.test(i.creditHref),'missing photo source link');}
    await observeRoles(detail,name);
    row.imageStats.push({name,images});row.checks.push(name);
    await page.screenshot({path:dir+'/'+width+'-'+name+'.png',fullPage:true});
   }
   for(const view of ['Overview','Timeline','Perspectives','Sources']){
    if(view!=='Overview')await detail.getByRole('button',{name:view,exact:true}).click();
    assert.ok(await detail.getByRole('region',{name:'Overview',exact:true}).isVisible(),'overview disappeared');
    await detail.getByRole('region',{name:view,exact:true}).waitFor();
    if(view==='Overview'){
      assert.ok((await detail.locator('.ib-finding').count())<=2,'brief exceeds two findings');
      const digest=detail.locator('.ib-story-digest');
      const digestItems=await digest.locator('[data-story-role]').evaluateAll(nodes=>nodes.map(n=>({role:n.dataset.storyRole,text:n.innerText,links:[...n.querySelectorAll('a[href]')].map(a=>a.href)})));
      assert.ok(digestItems.every(item=>item.links.some(url=>/^https?:/.test(url))),'story digest item lacks original source');
      const roles=await digest.locator('section[aria-label]').evaluateAll(nodes=>nodes.map(n=>({role:n.getAttribute('aria-label'),items:n.querySelectorAll('[data-story-role]').length})));
      assert.ok(roles.every(item=>item.items<=2),'digest exceeds configured per-section reading limit');
      row.storyDigest={items:digestItems,roles};
      const sizes=await detail.locator('.ib-crisp h3,.ib-compact-timeline h3,.ib-compact-timeline time,.ib-compact-timeline li p,.ib-story-digest h3,.ib-story-digest p').evaluateAll(nodes=>nodes.map(n=>({tag:n.tagName,size:parseFloat(getComputedStyle(n).fontSize)})));
      row.compactSizes=sizes;
      assert.ok(sizes.every(n=>n.size<=18),'oversized compact reader typography '+JSON.stringify(sizes));
      assert.ok((await detail.locator('.ib-compact-timeline li').count())<=3,'compact timeline exceeds configured size');
      assert.equal(await detail.locator('.ib-reader-actions button').count(),3);
      assert.equal(await detail.locator('.ib-headline-angles .ib-angle-label').count(),1);
      assert.equal(await detail.locator('.ib-compact-timeline li .ib-angle-label').count(),await detail.locator('.ib-compact-timeline li').count());
      row.typography=await detail.locator('h2,.ib-finding p,.ib-angle-label,.ib-compact-timeline li p').evaluateAll(nodes=>nodes.map(n=>{const st=getComputedStyle(n);return {tag:n.tagName,cls:n.className,size:parseFloat(st.fontSize),line:st.lineHeight,color:st.color,background:st.backgroundColor};}));
      assert.ok(row.typography.every(n=>n.size>=12&&n.size<=32),'unexpected editorial text size');
      row.themeTypography=await auditReaderTypography(page,detail,width,dir);
      row.falsifiers.readability=row.themeTypography.length===2;
      const chronology=await detail.locator('.ib-compact-timeline li time').evaluateAll(nodes=>nodes.map(n=>Date.parse(n.dateTime)));
      assert.ok(chronology.every(Number.isFinite),'invalid publication date');
      assert.ok(chronology.every((stamp,i)=>i===0||chronology[i-1]>=stamp),'timeline out of order');row.falsifiers.chronology=true;
      console.log('INS_UI_TYPOGRAPHY',JSON.stringify({width,themes:row.themeTypography}));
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
   const textSize=page.getByLabel('Text size',{exact:true});
   const normalSize=await first.locator('.ib-story-headline').evaluate(n=>parseFloat(getComputedStyle(n).fontSize));
   await textSize.selectOption('large');
   assert.equal(await page.locator('.ib-root[data-reading-size]').getAttribute('data-reading-size'),'large');
   const largeSize=await first.locator('.ib-story-headline').evaluate(n=>parseFloat(getComputedStyle(n).fontSize));
   assert.ok(largeSize>normalSize,'large reading option must change rendered size');
   await textSize.selectOption('compact');
   assert.equal(await page.locator('.ib-root[data-reading-size]').getAttribute('data-reading-size'),'compact');
   const compactSize=await first.locator('.ib-story-headline').evaluate(n=>parseFloat(getComputedStyle(n).fontSize));
   assert.ok(compactSize<normalSize,'compact reading option must change rendered size');
   row.readingSizes={normalSize,largeSize,compactSize};
   await textSize.selectOption('standard');
   await page.getByLabel('Images',{exact:true}).selectOption('off');
   if(width<720)await first.click();
   await detail.getByRole('region',{name:'Overview',exact:true}).waitFor();
   assert.equal(await detail.locator('figure[data-story-photo]').count(),0);
   await capture('text-only');
   assert.deepEqual(errors,[]);
   // Find a real image-bearing story, not a mock or a forced image injection.
   if(width<720){await page.getByRole('button',{name:'All stories'}).click();await first.waitFor();}
   if(!(await options.getAttribute('open')!==null))await options.locator('summary').click();
   await page.getByRole('combobox',{name:'Images',exact:true}).selectOption('on');
   const search=page.getByRole('searchbox',{name:'Search stories'});
   row.mediaProbe={candidates:imageStories.length,recoveredCandidates:recoveredStories.length,attempted:0,decoded:0,recoveredDecoded:0,found:0,roles:[]};
   // On the wide reader, use a bounded dimension survey of real published
   // image URLs to prioritize a genuine portrait candidate, not a fabricated one.
   let probeStories=imageStories.slice(0,12);
   if(width===1440){
    const candidates=imageStories.map(story=>({id:story.id,url:story.imageUrl||images.get(direct(story.url))})).filter(row=>row.url);
    const measured=await page.evaluate(async rows=>{
     const output=[];let cursor=0;
     const worker=async()=>{while(cursor<rows.length){const row=rows[cursor++];const result=await new Promise(resolve=>{const photo=new Image();const timer=setTimeout(()=>{photo.onload=null;photo.onerror=null;photo.src='';resolve(null);},2500);const finish=value=>{clearTimeout(timer);resolve(value)};photo.onload=()=>finish({id:row.id,width:photo.naturalWidth,height:photo.naturalHeight});photo.onerror=()=>finish(null);photo.src=row.url;});if(result)output.push(result);}};
     await Promise.all(Array.from({length:6},worker));return output;
    },candidates);
    const portraitIds=new Set(measured.filter(item=>item.height>item.width&&item.width>1).map(item=>item.id));
    row.dimensionSurvey={attempted:candidates.length,decoded:measured.length,portraits:portraitIds.size};
    probeStories=[...imageStories.filter(story=>portraitIds.has(story.id)),...probeStories.filter(story=>!portraitIds.has(story.id))].slice(0,16);
    console.log('INS_UI_PORTRAIT_SURVEY',JSON.stringify(row.dimensionSurvey));
   }
   for(const story of probeStories){
    row.mediaProbe.attempted++;
    await search.fill(story.title);
    const cards=list.locator('.ib-story-card');
    const card=cards.filter({hasText:story.title}).first();
    if(!await card.count())continue;
    const photo=card.locator('figure[data-story-photo]');
    try{await photo.waitFor({state:'attached',timeout:4000});row.mediaProbe.found++;}catch{continue;}
    if(await photo.isVisible()){await photo.scrollIntoViewIfNeeded();try{await card.locator('figure[data-photo-state="decoded"]').first().waitFor({timeout:2000});}catch{}await observeRoles(card,'List');}
    await card.locator('button.ib-event').click();
    const readerPhoto=detail.locator('figure[data-story-photo]').first();
    let decoded=false;
    try{await readerPhoto.waitFor({timeout:3000});await readerPhoto.scrollIntoViewIfNeeded();await detail.locator('figure[data-photo-state="decoded"]').first().waitFor({timeout:6000});decoded=true;}catch{}
    if(decoded){row.mediaProbe.decoded++;
      const actual=await detail.locator('figure[data-photo-state="decoded"]').first().evaluate(node=>({src:node.querySelector('img')?.getAttribute('src'),role:node.className,shape:node.dataset.photoShape,credit:node.querySelector('figcaption [aria-label]')?.getAttribute('aria-label'),creditText:node.querySelector('figcaption')?.textContent||'',creditHref:node.querySelector('figcaption a')?.href||''}));
      row.mediaProbe.roles.push(actual);
      if(story.imageSource==='publisher_metadata'&&[story.imageUrl,...(story.imageAlternatives||[])].includes(actual.src))row.mediaProbe.recoveredDecoded++;
      assert.ok(/^(?:Image source:|Related coverage photo:)\s+\S/.test(actual.credit||''),'missing publisher credit');assert.equal(actual.creditText.trim(),'ⓘ','image credit prose must not be displayed');assert.ok(/^https?:\/\//.test(actual.creditHref),'publisher source link missing');
      await observeRoles(detail,'Image overview');
      for(const view of ['Timeline','Perspectives']){
       await detail.getByRole('button',{name:view,exact:true}).click();
       const region=detail.getByRole('region',{name:view,exact:true});
       const figures=region.locator('figure[data-story-photo]:visible');
       for(const figure of (await figures.all()).slice(0,3)){await figure.scrollIntoViewIfNeeded();try{await figure.locator('img').waitFor({timeout:1500});await figure.waitFor({state:'visible',timeout:1500});}catch{}}
       await observeRoles(region,view);
       await detail.getByRole('button',{name:view,exact:true}).click();
      }
    }
    await page.screenshot({path:dir+'/'+width+'-publisher-image.png',fullPage:true});
    if(width<720)await page.getByRole('button',{name:'All stories'}).click();
    if(new Set(row.roles.map(x=>x.role)).size>=6&&row.mediaProbe.recoveredDecoded)break;
    if(row.mediaProbe.attempted>=6&&row.mediaProbe.recoveredDecoded&&width!==1440)break;
   }
   // Browse the normal ranked briefing without search: capture real featured media.
   await search.fill('');
   const featured=list.locator('.ib-story-card-lead figure[data-story-photo]:visible').first();
   if(await featured.count()){await featured.scrollIntoViewIfNeeded();try{await list.locator('.ib-story-card-lead figure[data-photo-state="decoded"]:visible').first().waitFor({timeout:4000});}catch{}await observeRoles(list,'Featured list');}
   console.log('INS_UI_MEDIA',JSON.stringify({width,...row.mediaProbe,observedRoles:[...new Set(row.roles.map(x=>x.role))]}));
   assert.deepEqual(errors,[]);
   if(width===390||width===1440){
    row.adjacent=[];
    for(const [route,selector] of [['/','.main-content'],['/weather','.weather-page'],['/up-ahead','.up-ahead-page'],['/markets','#market-workspace'],['/following','.following-page__content']]){
     const before=errors.length;const result={route};row.adjacent.push(result);
     try{await page.goto(base+'#'+route,{waitUntil:'domcontentloaded'});await page.locator(selector).first().waitFor({state:'visible',timeout:45000});assert.equal(await page.locator('.error-boundary').count(),0);assert.equal(errors.length,before);result.status='PASS';}catch(error){result.status='FAIL';result.error=String(error);}
    }
    console.log('INS_UI_ADJACENT',JSON.stringify({width,results:row.adjacent}));
    assert.ok(row.adjacent.every(item=>item.status==='PASS'),'adjacent route failure');
   }
   row.falsifiers.sourceCredit=row.roles.length>0&&row.roles.every(image=>/^(?:Image source:|Related coverage photo:)\s+\S/.test(image.credit)&&image.creditText.trim()==='ⓘ'&&/^https?:\/\//.test(image.creditHref));
   row.falsifiers.symbolOnly=row.checks.includes('Perspectives')&&row.checks.includes('Sources');
   row.falsifiers.navigation=row.checks.length===6&&(!row.adjacent||row.adjacent.every(item=>item.status==='PASS'));
   row.status='PASS';
  }catch(e){row.status='FAIL';row.error=String(e);await page.screenshot({path:dir+'/'+width+'-failure.png',fullPage:true}).catch(()=>{});}
  finally{await context.close();}
 }
}finally{await browser?.close();preview.kill();await fs.writeFile(dir+'/browser.json',JSON.stringify({snapshotFetchedAt:snapshot.fetchedAt,results},null,2));}
console.log('INS_UI_BROWSER',JSON.stringify(results.map(r=>({width:r.width,checks:r.checks.length,status:r.status,error:r.error}))));
const observed=[...new Set(results.flatMap(r=>r.roles.map(x=>x.role)))];
console.log('INS_UI_FALSIFIERS',JSON.stringify(results.map(row=>({width:row.width,...row.falsifiers}))));
console.log('INS_UI_LAYOUT_ROLES',JSON.stringify({observed,unobserved:['lead','thumb','feature','portrait','timeline','perspective'].filter(role=>!observed.includes(role))}));
assert.equal(results.filter(r=>r.status==='PASS').length,4);
