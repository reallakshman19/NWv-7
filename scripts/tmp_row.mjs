import { spawn } from 'node:child_process'; import { chromium } from 'playwright'; import { readFileSync, mkdirSync } from 'node:fs';
mkdirSync('shots',{recursive:true}); const BASE='http://127.0.0.1:43093/';
const pub=JSON.parse(readFileSync('public/data/weather_snapshot.json','utf8')); const st=Date.now()-162*60000; pub.fetchedAt=st; for(const r of Object.values(pub)) if(r?.current) r.fetchedAt=st;
const s=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','43093','--strictPort','--base','/'],{stdio:'ignore'});
for(let i=0;i<80;i++){try{if((await fetch(BASE)).ok)break}catch{} await new Promise(d=>setTimeout(d,250))}
const b=await chromium.launch();
await Promise.all([[360,'en'],[390,'en'],[360,'ta'],[1366,'en']].map(async([w,l])=>{
 const c=await b.newContext({viewport:{width:w,height:844},isMobile:w<600,hasTouch:w<600,serviceWorkers:'block'});
 await c.route('**/*',async r=>{const u=r.request().url(); if(u.includes('open-meteo.com')){await new Promise(d=>setTimeout(d,20000));return r.abort().catch(()=>{})} if(u.includes('/data/weather_snapshot.json'))return r.fulfill({json:pub}); return u.startsWith(BASE)?r.continue():r.abort()});
 await c.addInitScript(([l,w])=>{localStorage.setItem('dailyEventAI_settings',JSON.stringify({fontSize:w<600?26:18,language:l,theme:'dark',weather:{cities:['chennai','trichy','muscat'],activeCity:'chennai'}}));localStorage.setItem('newsapp.diagnostics.visible','off')},[l,w]);
 const p=await c.newPage(); await p.goto(BASE+'#/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(6000);
 console.log('@@OUT',w,l,JSON.stringify(await p.evaluate(()=>[...document.querySelectorAll('.qw-city-line,.qw-city-line *')].map(e=>{const c=getComputedStyle(e),r=e.getBoundingClientRect();return[e.className||e.tagName,e.textContent,Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height),'m',c.margin,'p',c.padding,'fs',c.fontSize,'lh',c.lineHeight,c.alignItems]}))));
 await p.locator('[data-quick-weather]').first().evaluate(e=>e.scrollIntoView({block:'center'})); await p.waitForTimeout(300);
 await p.screenshot({path:`shots/row-${w}-${l}.jpg`,type:'jpeg',quality:70,scale:'css'});
})); await b.close(); s.kill();
