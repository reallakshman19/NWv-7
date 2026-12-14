// Real compiled application routes, genuine historical Git bytes, no provider response mocks.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {startPublicationBrowserServers} from './shared_publication_browser_server.mjs';
import {gitPublicationBytes,INSIGHT_INCIDENT_OLD,INSIGHT_INCIDENT_NEW,WEATHER_INCIDENT_OLD,WEATHER_INCIDENT_NEW} from './publication_git_editions.mjs';
const out='artifacts/actual-publication-screens',manifestPath='newsdata/insight_story_first/manifest.json',weatherPath='data/weather_snapshot.json';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,...(process.env.NW_BROWSER?{executablePath:process.env.NW_BROWSER}:{})});
const pairs={insight:[INSIGHT_INCIDENT_OLD,INSIGHT_INCIDENT_NEW],weather:[WEATHER_INCIDENT_OLD,WEATHER_INCIDENT_NEW],newspaper:['108eb087003d3a82203333ae59dc07f830a10da1','93d622eb216ca6e436b29cf630b9cd81d1023428'],economy:['16d4e864207750ea32f51a52ed47d80f2b777b4e','8754e35fbc56b24bec21ca180bd2d51c0c7e73e8']};
const paperPath='data/epaper_data.json',economyPath='data/market_economy_news.json';
const retailPath='data/retail_offers.json',civicPaths=['data/civic/chennai.json','data/civic/muscat.json'];
pairs.retail=['599924538990d397265b2489a067cc1b50eb22cd','ccbc9731f9037b41cf2c74aa64e0c641aa9953e0'];
pairs.civic=['b95fc4a68ba3901ff714a52c5a3724f9efb44eca','189a3e76b35b42d4f0d8171886a96a8d10847c76'];
const upAheadPath='data/up_ahead.json';
pairs.upAhead=['88dfcfa93dc5831c21e0c217dda10961fb808690','0b7811aef500728daefbc3ba41139ccc46747ccd'];
const travelCities=['chennai','trichy','muscat','colombo'];
const travelPath=city=>'data/travel-local-'+city+'.json';
for(const city of travelCities)pairs['travel-'+city]=['1ab08d7650c4bd9cfa3d685010b3e9757002e56d','a6a2a88d57fcdcd2718fabdbeeef801824feac47'];
const input=(screen,path)=>pairs[screen].map(revision=>JSON.parse(gitPublicationBytes(revision,path)));
const [beforeInsight,afterInsight]=input('insight',manifestPath),[beforeWeather,afterWeather]=input('weather',weatherPath);
const oldTitles=new Set(beforeInsight.stories.map(s=>s.title)),newTitles=afterInsight.stories.map(s=>s.title).filter(title=>!oldTitles.has(title));
const cities=['chennai','trichy','muscat','colombo'];
const [retailOld,retailNew]=input('retail',retailPath),civicPackets=civicPaths.map(path=>input('civic',path));
const upAheadPackets=input('upAhead',upAheadPath);
const colomboSource=input('travel-colombo',travelPath('colombo'))[1];
const surnameRows=colomboSource.stories.filter(row=>/Andrea Colombo/.test(row.title));
assert.equal(surnameRows.length,2,'actual surname ambiguity regression source');
const oldRetailRow=retailOld.items.find(row=>row.channel==='online'&&row.cities.includes('Muscat')&&retailNew.items.some(next=>next.id===row.id&&next.checkedAt>row.checkedAt));
assert.ok(oldRetailRow,'actual common retailer observation');
const newRetailRow=retailNew.items.find(row=>row.id===oldRetailRow.id);
const [paperOld,paperNew]=input('newspaper',paperPath),[economyOld,economyNew]=input('economy',economyPath);
const paperTitles=value=>(value.sources.THE_HINDU||[]).flatMap(section=>section.articles.map(row=>row.title));
const paperOldTitles=new Set(paperTitles(paperOld)),paperNovel=paperTitles(paperNew).filter(title=>!paperOldTitles.has(title));
assert.ok(paperNovel.length>0);assert.ok(Date.parse(economyNew.checkedAt)>Date.parse(economyOld.checkedAt));
assert.ok(newTitles.length>0);
for(const key of cities)assert.notEqual(Math.round(beforeWeather[key].current.temp),Math.round(afterWeather[key].current.temp),key);
const results=[];
const eventually=async(fn,message,ms=40000)=>{const until=Date.now()+ms;do{const value=await fn();if(value)return value;await new Promise(r=>setTimeout(r,150));}while(Date.now()<until);throw Error(message);};
try{
 for(const screen of ['insight','weather','newspaper','economy','retail','civic','upAhead',...travelCities.map(city=>'travel-'+city)]){
  const servers=await startPublicationBrowserServers(undefined,{revisions:pairs[screen]});
  try{
  const [old,next]=servers.editions;
  const travelCity=screen.startsWith('travel-')?screen.slice(7):null;
  const travelPackets=travelCity?input(screen,travelPath(travelCity)):null;
  for(const width of [1366,390]){
  const ctx=await browser.newContext({viewport:{width,height:900},isMobile:width===390,hasTouch:width===390,ignoreHTTPSErrors:true,serviceWorkers:'block'});
  const page=await ctx.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const allowed=new Set([servers.origin,new URL(servers.shared).origin]);
  await ctx.route('**/*',r=>allowed.has(new URL(r.request().url()).origin)?r.continue():r.abort());
  await ctx.addInitScript(({cities,weather,travelCity})=>{localStorage.setItem('preferSnapshots','true');localStorage.setItem('nw_fetch_mode','hybrid');localStorage.setItem('dailyEventAI_settings',JSON.stringify({uiMode:'classic',...(weather?{weather:{cities,activeCity:'chennai',locationConfigVersion:'weather-locations-v8-colombo-removed'}}:{}),upAhead:{locations:['Chennai','Muscat'],categories:{shopping:true,civic:true,alerts:true,weather_alerts:true,movies:true,events:true,festivals:true,sports:true,airlines:true}},...(travelCity?{travelLocation:{city:travelCity,enabled:true,prioritizeStories:true,profileVersion:'travel-location-profile-v1-colombo'},weather:{cities,activeCity:travelCity,locationConfigVersion:'weather-locations-v8-colombo-removed'}}:{})}));},{cities,weather:screen==='weather',travelCity});
  // Replay weather at each actual publication epoch, never treat a 13h old
  // forecast as current. Insight can retain the same incident-wide clock.
  const advanceClock=Boolean(travelCity)||['weather','retail','civic','upAhead'].includes(screen);
  const oldNow=advanceClock?old.committedAt+15*60000:next.committedAt+15*60000;
  const newNow=next.committedAt+15*60000;
  await page.clock.setFixedTime(new Date(oldNow));
  const base=servers.origin+servers.mounts[0],route=async name=>page.evaluate(name=>{location.hash='/'+name;},name);
  const result={width,screen,pass:false,errors};
  const start=servers.log.length;
  try{
   if(screen==='weather'){
    const ages=cities.map(key=>({city:key,old:oldNow-beforeWeather[key].fetchedAt,next:newNow-afterWeather[key].fetchedAt}));
    result.producerAges=ages;result.revisions=pairs.weather;
    for(const row of ages){assert.ok(row.old>=0&&row.old<=4*3600000,row.city+' old producer freshness');assert.ok(row.next>=0&&row.next<=4*3600000,row.city+' new producer freshness');}
   }
   servers.setPhase('edition-old');
   await page.goto(base+'#/settings',{waitUntil:'domcontentloaded'});
   await page.getByRole('button',{name:'Advanced',exact:true}).click({timeout:30000});
   await page.getByRole('textbox',{name:'Public HTTPS publication root'}).fill(servers.shared);
   await page.getByLabel('Independent publication check interval (minutes; blank disables)').fill('1');
   await page.getByRole('button',{name:'Save publication settings',exact:true}).click();
   const requested=travelCity?[travelPath(travelCity)]:{insight:[manifestPath],weather:[weatherPath],newspaper:[paperPath],economy:[economyPath],retail:[retailPath],civic:civicPaths,upAhead:[upAheadPath]}[screen];
   const received=(revision,from=start)=>requested.every(path=>servers.log.slice(from).some(x=>x.remote&&x.file==='edition/'+revision+'/'+path&&x.status===200));
   // Ensure the actual metadata owner has pinned the old edition before entering the route.
   await eventually(()=>servers.log.slice(start).some(x=>x.remote&&x.file==='publication-manifest.json'&&x.status===200),'old metadata missing');
   await route(travelCity?'':screen==='economy'?'markets?view=ipo-events':['retail','civic','upAhead'].includes(screen)?'up-ahead':screen);
   if(['retail','civic','upAhead'].includes(screen))await page.locator('button[title="'+(screen==='retail'?'Offers':screen==='civic'?'Civics':'Releases')+'"]').click({timeout:40000});
   const actualTitles=async()=>page.locator('.ib-story-headline').allTextContents();
   const readReference=async()=>{const button=page.getByRole('button',{name:'Read published reference',exact:true});if(await button.isVisible().catch(()=>false))await button.click();};
   const checkWeather=async packet=>{
    const readings={};
    for(const key of cities){
     const name=key[0].toUpperCase()+key.slice(1),chip=page.locator('[data-weather-city-strip] button').filter({hasText:name});
     if(await chip.count()!==1)return null;
     const temp=(await chip.locator('.wcs-chip__reading strong').textContent())?.trim();
     if(temp!==Math.round(packet[key].current.temp)+'°')return null;
     readings[key]=temp;
    }
    return readings;
   };
   const paperText=async()=> (await page.locator('.newspaper-content').allTextContents()).join(' ');
   const economyVisible=async value=>{
    const panel=page.locator('.md3-economy');
    if(await panel.count()!==1)return null;
    const clock=panel.locator('time[datetime="'+value.checkedAt+'"]');
    if(await clock.count()!==1||!await clock.isVisible())return null;
    const titles=await panel.locator('.md3-economy-list li a').allTextContents();
    const expected=value.items.slice(0,3).map(row=>row.headline);
    return expected.every(title=>titles.includes(title))?{checkedAt:value.checkedAt,headlines:titles}:null;
   };
   const checkRetail=async row=>{
    const card=page.locator('.ua-retail-card').filter({has:page.getByRole('heading',{name:row.title,exact:true})});
    if(await card.count()!==1)return null;
    const clock=card.locator('time[datetime="'+new Date(row.checkedAt).toISOString()+'"]');
    if(await clock.count()!==1||!await clock.isVisible())return null;
    const price=await card.locator('.ua-retail-prices strong').textContent();
    const expected=await page.evaluate(({price,currency})=>new Intl.NumberFormat(currency==='INR'?'en-IN':'en-OM',{style:'currency',currency,minimumFractionDigits:currency==='OMR'?3:0,maximumFractionDigits:currency==='OMR'?3:2}).format(price),row);
    return price===expected?{title:row.title,price,checkedAt:row.checkedAt}:null;
   };
   const checkCivic=async index=>{
    const receipt={};
    for(const [i,city] of ['Chennai','Muscat'].entries()){
     const details=page.locator('.civic-v2-coverage details').filter({has:page.locator('summary').filter({hasText:city+':'})});
     if(await details.count()!==1)return null;
     if(!await details.evaluate(el=>el.open))await details.locator('summary').click();
     const clock=details.locator('time[datetime="'+new Date(civicPackets[i][index].fetchedAt).toISOString()+'"]');
     if(await clock.count()!==1||!await clock.isVisible())return null;
     receipt[city]=civicPackets[i][index].fetchedAt;
    }
    return receipt;
   };
   const checkTravel=async packet=>{
    const panel=page.locator('.travel-local-stories').filter({has:page.locator('summary strong').filter({hasText:new RegExp('^'+travelCity,'i')})}).first();
    if(!await panel.count())return null;
    const details=panel.locator('details');if(!await details.evaluate(el=>el.open))await details.locator('summary').click();
    const clock=panel.locator('time[datetime="'+new Date(packet.generatedAt).toISOString()+'"]');
    if(await clock.count()!==1||!await clock.isVisible())return null;
    const titles=await panel.locator('.travel-local-stories__item strong').allTextContents();
    if(travelCity==='colombo')assert.ok(!titles.some(title=>surnameRows.some(row=>row.title===title)),'tennis player surname falsely admitted as city');
    const fromPacket=titles.filter(title=>packet.stories.some(row=>row.title===title));
    return fromPacket.length?{city:travelCity,generatedAt:packet.generatedAt,visibleTitles:titles,fromPacket}:null;
   };
   const checkUpAhead=async packet=>{
    const clock=page.locator('.ua-publication-clock[datetime="'+new Date(packet.fetchedAt).toISOString()+'"]');
    if(await clock.count()!==1||!await clock.isVisible())return null;
    const titles=await page.locator('.masonry-grid .image-card__headline').allTextContents();
    const fromPacket=titles.filter(title=>packet.items.some(row=>row.category==='movies'&&row.title===title));
    return fromPacket.length?{fetchedAt:packet.fetchedAt,visibleTitles:titles,fromPacket}:null;
   };
   if(screen==='insight'){
    await eventually(async()=>{await readReference();return (await actualTitles()).some(title=>[...oldTitles].some(oldTitle=>title.includes(oldTitle)));},'old real headline not rendered');
    assert.ok(!(await actualTitles()).some(title=>newTitles.some(newTitle=>title.includes(newTitle))),'new headline present before edition change');
   }else if(screen==='weather')result.before=await eventually(()=>checkWeather(beforeWeather),'four old actual city temperatures not visible');
   else if(screen==='newspaper'){
    result.before=await eventually(async()=>{const visible=await paperText();return [...paperOldTitles].find(title=>visible.includes(title));},'old publisher headline not visible');
    assert.ok(!paperNovel.some(title=>(result.before||'').includes(title)));
    const visible=await paperText();assert.ok(!paperNovel.some(title=>visible.includes(title)),'new-only newspaper headline already rendered');
   }else if(screen==='economy')result.before=await eventually(()=>economyVisible(economyOld),'old official release clock and headlines not visible');
   else if(screen==='retail')result.before=await eventually(()=>checkRetail(oldRetailRow),'old actual retailer price/clock not visible');
   else if(screen==='civic')result.before=await eventually(()=>checkCivic(0),'old actual civic city clocks not visible');
   else if(screen==='upAhead')result.before=await eventually(()=>checkUpAhead(upAheadPackets[0]),'old Up Ahead producer clock and release not visible');
   else result.before=await eventually(()=>checkTravel(travelPackets[0]),'old actual travel clock/title not visible');
   await eventually(()=>received(old.revision),'old pinned consumer request missing');
   const documentBefore=await page.evaluate(()=>performance.timeOrigin);
   const switchStart=servers.log.length;
   if(screen==='weather'){
    result.oldPinnedReads=servers.log.slice(start,switchStart).filter(x=>x.remote&&x.file==='edition/'+old.revision+'/'+weatherPath&&x.status===200).length;
   }
   if(advanceClock)await page.clock.setFixedTime(new Date(newNow));
   servers.setPhase('edition-new');
   await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
   await eventually(()=>received(next.revision,switchStart),'new pinned consumer request missing');
   if(screen==='insight'){
    result.witness=await eventually(async()=>{await readReference();return (await actualTitles()).find(title=>newTitles.some(newTitle=>title.includes(newTitle)));},'new-only actual Insight headline not rendered');
   }else if(screen==='weather'){
    result.after=await eventually(()=>checkWeather(afterWeather),'four new actual city temperatures not visible');
    result.newPinnedReads=servers.log.slice(switchStart).filter(x=>x.remote&&x.file==='edition/'+next.revision+'/'+weatherPath&&x.status===200).length;
    // Publication-refresh owner delivers one shared envelope to four cities.
    assert.equal(result.newPinnedReads,1,'four cities must share one new pinned request');
   }else if(screen==='newspaper')result.witness=await eventually(async()=>{const visible=await paperText();return paperNovel.find(title=>visible.includes(title));},'new-only publisher headline not rendered');
   else if(screen==='economy')result.after=await eventually(()=>economyVisible(economyNew),'new official release clock and headlines not visible');
   else if(screen==='retail')result.after=await eventually(()=>checkRetail(newRetailRow),'new actual retailer price/clock not visible');
   else if(screen==='civic')result.after=await eventually(()=>checkCivic(1),'new actual civic city clocks not visible');
   else if(screen==='upAhead')result.after=await eventually(()=>checkUpAhead(upAheadPackets[1]),'new Up Ahead producer clock and release not visible');
   else result.after=await eventually(()=>checkTravel(travelPackets[1]),'new actual travel clock/title not visible');
   assert.equal(await page.evaluate(()=>performance.timeOrigin),documentBefore);
   assert.deepEqual(errors,[]);
   result.documentUnchanged=true;result.pass=true;
  }catch(error){result.error=error.message;result.visible=await page.locator('[data-weather-city-strip],.ib-list,.newspaper-content,.md3-economy,.ua-retail-panel,.civic-v2-panel,.travel-local-stories,.ua-publication-clock,.masonry-grid .image-card__headline').allTextContents().catch(()=>[]);result.transport=servers.log.slice(start).filter(x=>[manifestPath,weatherPath,paperPath,economyPath,retailPath,upAheadPath,...civicPaths,...travelCities.map(travelPath)].some(path=>x.file.endsWith(path))||x.file==='publication-manifest.json');}
  finally{await page.screenshot({path:out+'/'+screen+'-'+width+'.png'}).catch(()=>{});results.push(result);console.log('ACTUAL_PUBLICATION_SCREEN '+JSON.stringify(result));await ctx.close();}
 }
 }finally{await servers.close();}
 }
}finally{await browser.close();await writeFile(out+'/results.json',JSON.stringify({scope:'compiled actual app routes, historical immutable Git bytes over sockets, not deployed',results},null,2));}
assert.equal(results.filter(r=>r.pass).length,22);
