import {chromium} from 'playwright';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const base=process.env.STORY_FRAME_BASE || 'http://127.0.0.1:42978/';
const snapshot=JSON.parse(await readFile('public/newsdata/sections_latest.json','utf8'));
const stamp=new Date(snapshot.fetchedAt+60*60000);
const imageFixture='<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><rect width="320" height="200" fill="teal"/></svg>';
const browser=await chromium.launch({executablePath:process.env.NW_BROWSER,headless:true});
// Exercise the compiled application with the published article text, while
// controlling only image delivery so transport does not affect layout assertions.
const imagesOn=async page=>page.getByRole('button',{name:'Images',exact:true}).click();
let matrix=0; const captured=[];
try{
 for(const mode of ['classic','timeline','newspaper']){
  for(const width of [320,390,1366]){
   const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
   try{
    let rejectImages=false, brokenImages=0;
    await context.route('**/*',r=>{
     if(r.request().url().startsWith(base))return r.continue();
     if(r.request().resourceType()==='image'){if(rejectImages)brokenImages++;return r.fulfill(rejectImages?{status:404}:{contentType:'image/svg+xml',body:imageFixture});}
     return r.abort();
    });
    const page=await context.newPage();
    await page.clock.setFixedTime(stamp);
    await page.addInitScript(mode=>localStorage.setItem('dailyEventAI_settings',JSON.stringify({uiMode:mode,fontSize:16,homeExecutionPolicy:'on-demand',timeline:{hours:48,showImages:true,showSummaries:true},newspaper:{hours:48,enableImages:true}})),mode);
    await page.goto(base+'?preferSnapshots=true#/',{waitUntil:'domcontentloaded'});
    const candidates=page.locator('[data-story-frame=compact]').filter({has:page.locator('.story-frame__media img')});
    await candidates.first().waitFor({timeout:35000});
    const mint=candidates.filter({has:page.getByRole('heading',{name:/Gold, silver prices today, 8 December/})});
    const selected=(await mint.count()?mint:candidates).first();
    const selectedTitle=await selected.locator('h3').innerText();
    const frame=page.locator('[data-story-frame=compact]').filter({has:page.getByRole('heading',{name:selectedTitle,exact:true})}).first();
    await frame.locator('.story-frame__media img').first().scrollIntoViewIfNeeded();
    await frame.locator('.story-frame__media img').first().evaluate(img=>img.decode());
    const initial=await frame.locator('h3').innerText();
    assert.ok(initial.length>0);
    captured.push({mode,width,mint:/Gold, silver prices today/i.test(initial)});
    let originalFont=0;
    for(const px of [16,24,32]){
     const root=await page.evaluate(px=>{document.documentElement.style.setProperty('--text-size',px+'px');return parseFloat(getComputedStyle(document.documentElement).fontSize)},px);
     const geometry=await frame.evaluate(el=>{
      const flow=el.querySelector('.story-frame__flow'), title=el.querySelector('h3'), media=el.querySelector('.story-frame__media');
      const text=title.querySelector('a')||title, rows=document.createRange();rows.selectNodeContents(text);
      const fr=flow.getBoundingClientRect(), mr=media.getBoundingClientRect(), br=title.getBoundingClientRect();
      return {width:fr.width,display:getComputedStyle(flow).display,font:parseFloat(getComputedStyle(title).fontSize),
       titleBottom:br.bottom,mediaTop:mr.top,clamp:getComputedStyle(title).webkitLineClamp,
       overflow:el.scrollWidth-el.clientWidth, lines:[...rows.getClientRects()].filter(x=>x.width).map(x=>({left:x.left,right:x.right,top:x.top,bottom:x.bottom})),
       frameLeft:fr.left,frameRight:fr.right,imageLeft:mr.left,imageRight:mr.right,imageBottom:mr.bottom};
     });
     if(px===16)originalFont=geometry.font;else assert.ok(geometry.font>=originalFont*(8+.4*px)/(8+.4*16)-.15,mode+' headline must grow with the text size setting');
     assert.equal(await frame.locator('h3').innerText(),initial);
     assert.ok(['none','unset'].includes(geometry.clamp),mode+' may not clamp a headline');
     assert.ok(geometry.lines.length>0 && geometry.lines.every(x=>x.left>=geometry.frameLeft-1 && x.right<=geometry.frameRight+1),'headline stays in frame');
     if(geometry.overflow>=2){const why=await frame.evaluate(el=>({sw:el.scrollWidth,cw:el.clientWidth,parent:el.parentElement.className+' '+el.parentElement.clientWidth,row:el.parentElement.querySelector('.mnc-evidence-row')?.getBoundingClientRect().width,wide:[...el.querySelectorAll('*')].map(x=>[x.tagName,x.className,Math.round(x.getBoundingClientRect().left),Math.round(x.getBoundingClientRect().right),x.textContent.slice(0,40)]).filter(x=>x[3]>el.getBoundingClientRect().right+1)}));console.log('OVER',mode,width,px,JSON.stringify(why));}
     if(geometry.width<19*root-1){assert.equal(geometry.display,'flex');assert.ok(geometry.mediaTop>=geometry.titleBottom-.5,mode+' puts photo after the full headline');}
     if(geometry.width>19*root+1){assert.equal(geometry.display,'flow-root');const beside=geometry.lines.filter(x=>x.top<geometry.imageBottom-1&&x.bottom>geometry.mediaTop+1);assert.ok(beside.every(x=>x.right<=geometry.imageLeft+1),'headline does not overlap floated photo');}
     matrix++;
    }
    if(mode==='newspaper')await page.locator('.headline-lead [data-story-frame=lead]').waitFor();
    if(width===390){
     if(mode==='classic'){
      const evidence=page.locator('#top-stories .story-evidence-controls').first();
      const source=evidence.getByRole('button',{name:/^Sources \(/});
      assert.match(await source.innerText(), /^\d+(\s+sources?)?$/);
      await source.click();
      await page.getByRole('region',{name:'Sources',exact:true}).waitFor();
      await page.getByRole('button',{name:'Close dialog'}).click();
      const views=evidence.getByRole('button',{name:/^Other views/});
      if(await views.isEnabled()){
       await views.click();
       await page.getByRole('region',{name:'Other views',exact:true}).waitFor();
       await page.getByRole('button',{name:'Close dialog'}).click();
      }else{assert.match(await views.getAttribute('aria-label'), /no distinct viewpoints/);}
     }else{
      const evidence=page.locator(mode==='newspaper'?'#paper-headlines .story-evidence-controls':'.home-event-card .story-evidence-controls').first();
      if(mode==='timeline' && !await page.getByRole('combobox',{name:'Timeline category'}).locator('option[value="topStories"]').count()
          && !await evidence.count()){
       // Some real snapshots have no qualifying timeline event in the visible window.
       // The all-layout Breaking journey covers live controls; the inline disclosure has a focused positive fixture.
       assert.ok(await page.locator('.home-event-card').count());
      }else{
       if(mode==='timeline' && !await evidence.count())await page.getByRole('combobox',{name:'Timeline category'}).selectOption('topStories');
       for(const [label, name] of [['Sources',/^Sources \(/],['Other views',/^Other views/]]){
        const control=evidence.getByRole('button',{name});
        if(await control.isDisabled()){
         assert.equal(label,'Other views');
         assert.match(await control.getAttribute('aria-label'), /no distinct viewpoints/);
         continue;
        }
        await control.click();
        await page.getByRole('region',{name:label,exact:true}).waitFor();
        assert.equal(await control.getAttribute('aria-expanded'),'true');
        await control.click();
        assert.equal(await control.getAttribute('aria-expanded'),'false');
       }
       if(mode==='timeline')await page.getByRole('combobox',{name:'Timeline category'}).selectOption('all');
      }
     }
    }
    if(width===390){
     rejectImages=true;
     // Force an image failure on the exact card already checked above; any
     // alternate publisher-image requests also fail on this isolated test.
     const image=frame.locator('.story-frame__media img').first();
     await image.evaluate(img=>{img.src='https://image-failure.invalid/story-frame.png';});
     await frame.locator('.story-frame__media').waitFor({state:'hidden',timeout:15000});
     assert.ok(brokenImages>0,'the failed-media condition was exercised');
     assert.equal(await frame.locator('h3').innerText(),initial);
     if(mode==='timeline'){
      await imagesOn(page);
      assert.equal(await page.locator('.story-frame__media:visible').count(),0);
     }
    }
   }finally{await context.close()}
  }
 }
 console.log(JSON.stringify({matrix,captured}));
}finally{await browser.close()}
