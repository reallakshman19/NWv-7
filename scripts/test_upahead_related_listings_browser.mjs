import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
import {createServer} from 'vite';

const [, , file]=process.argv;
assert.ok(file,'Provide the immutable UpAhead snapshot path');
const bytes=await readFile(file),snapshot=JSON.parse(bytes), observed=snapshot.fetchedAt;
assert.ok(observed&&Array.isArray(snapshot.items));
const slot=observed+1800000,day=new Date(slot+19800000).toISOString().slice(0,10);
const calendarBase='https://chennai2go.in/event/browser-control-';
const control=(id,title,extra={})=>({
 id:'related-browser-control-'+id,title,url:calendarBase+id,source:'chennai2go',
 sourceGroup:'chennai-calendar',sourceAuthority:'event_listing',category:'events',city:'Chennai',region:'Chennai',
 venue:'Control Library',eventDateKey:day,eventStartAt:slot,datePrecision:'time',dateConfidence:'explicit',
 dateSource:'structured',observedAt:observed,publishedAt:observed-60000,expiryAt:slot+7200000,
 plannerEligible:true,displayEligible:true,summary:'Synthetic test control, not a real event.',...extra,
});
const matched=['a','b'].map(id=>control(id,'Validation Library Tour',{organizerName:'Control Library Organizer'}));
const alternate=control('late','Validation Library Tour',{organizerName:'Control Library Organizer',eventStartAt:slot+3600000});
const review=[control('review-a','Validation Art Workshop'),control('review-b','Validation Art 2-Day Workshop')];
const expanded={...snapshot,items:[...matched,alternate,...review],pendingItems:[]};
const server=await createServer({server:{host:'127.0.0.1',port:4201,strictPort:true}});
await server.listen();
let browser;
try{
 browser=await chromium.launch({executablePath:process.env.UPAHEAD_CHROME_PATH||undefined});
 for(const width of [1440,390])for(const withControls of [false,true]){
  const ctx=await browser.newContext({viewport:{width,height:900},timezoneId:'Asia/Muscat',serviceWorkers:'block'});
  try{
   let requests=0;
   await ctx.route(/\/data\/up_ahead\.json(?:\?|$)/,route=>{
    requests++;return route.fulfill({body:withControls?JSON.stringify(expanded):bytes,
     contentType:'application/json',headers:{'access-control-allow-origin':'*'}});
   });
   await ctx.route(/\/data\/civic\//,route=>route.fulfill({status:503,headers:{'access-control-allow-origin':'*'}}));
   const page=await ctx.newPage();
   const planner=JSON.stringify({'2026-12-03':[{id:'local-test-entry',title:'Local test reminder',eventDateKey:'2026-12-03'}]});
   await page.addInitScript(value=>localStorage.setItem('upAhead_planner',value),planner);
   await page.clock.setFixedTime(new Date(observed));
   await page.goto(new URL('/#/up-ahead',server.resolvedUrls.local[0]).href,{waitUntil:'domcontentloaded'});
   await page.getByTitle('Events',{exact:true}).click({timeout:30000});
   const root=page.locator('.ua-tab-view'),cards=root.locator('.modern-card').filter({has:page.locator('h3.modern-card__title')});
   await cards.first().waitFor({timeout:30000});
   assert.ok(requests>0);
   const panel=root.locator('details[data-upahead-related-listings]');
   let preservedLinks=0;
   if(withControls){
    const matchingA=cards.filter({has:page.locator(`a.ua-source-link[href="${calendarBase}a"]`)});
    const late=cards.filter({has:page.locator(`a.ua-source-link[href="${calendarBase}late"]`)});
    await matchingA.waitFor({timeout:30000});
    const a=matchingA.locator('details[data-upahead-related-listings]');
    const reviewPanel=root.locator('details[data-source-review-group="unconfirmed-workshop"]')
     .filter({has:page.getByText('Validation Art 2-Day Workshop ↗',{exact:true})});
    const before=await cards.locator('h3.modern-card__title').allTextContents(), fetches=requests;
    assert.equal(await a.evaluate(el=>el.open),false);
    assert.equal(await late.locator('details[data-upahead-related-listings]').count(),0);
    await a.locator('summary').press('Enter');
    assert.equal(await a.locator('a').getAttribute('href'),calendarBase+'b');
    assert.equal(await a.getByRole('button',{name:/Plan/}).count(),0);
    await reviewPanel.locator('summary').press('Enter');
    assert.equal(await reviewPanel.getByRole('link').count(),2);
    assert.equal(await reviewPanel.getByRole('button',{name:'+ Plan this listing'}).count(),2);
    preservedLinks=3;
    assert.deepEqual(await cards.locator('h3.modern-card__title').allTextContents(),before);
    assert.equal(requests,fetches);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   }else{
    assert.equal(await panel.count(),0);
   }
   const eventsCards=await cards.count();
   const eventsPanels=await panel.count();
   await page.getByTitle('Suggested',{exact:true}).click({timeout:30000});
   await cards.first().waitFor({timeout:30000});
   if(withControls){
    const matchingA=cards.filter({has:page.locator(`a.ua-source-link[href="${calendarBase}a"]`)});
    await matchingA.waitFor({timeout:20000});
    const suggested=matchingA.locator('details[data-upahead-related-listings]');
    await suggested.locator('summary').press('Enter');
    assert.equal(await suggested.locator('a').getAttribute('href'),calendarBase+'b');
   }else assert.equal(await panel.count(),0);
   assert.equal(await page.evaluate(()=>localStorage.getItem('upAhead_planner')),planner);
   console.log(JSON.stringify({snapshotSha256:createHash('sha256').update(bytes).digest('hex'),width,withControls,
    eventsCards,eventsPanels,suggestedCards:await cards.count(),suggestedPanels:await panel.count(),preservedLinks,plannerBytesUnchanged:true}));
  }finally{await ctx.close();}
 }
}finally{await browser?.close();await server.close();}
