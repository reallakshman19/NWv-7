// ROI-D: actual compiled app, historical Git publications, real socket faults.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer as httpServer} from 'node:http';
import {createServer as httpsServer} from 'node:https';
import {execFileSync,spawnSync} from 'node:child_process';
import {readFile,mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {canonicalNewsUrl} from '../src/services/newsStoryIdentity.js';
import {sanitizeHtmlText} from '../src/utils/htmlText.js';

const path='newsdata/sections_latest.json';
const variant=process.env.ROI_VARIANT||'candidate';
const output=resolve('artifacts/sections-roi-browser',variant);
const managed=process.env.ROI_MANAGED==='true';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.ico':'image/x-icon'};
const hash=b=>createHash('sha256').update(b).digest('hex');
const canonical=canonicalNewsUrl;
const headline=value=>sanitizeHtmlText(value).normalize('NFKC').replace(/\s+/g,' ').trim();
const evidence=rows=>({urls:[...new Set(rows.map(r=>canonical(r.url||r.link||r.guid)).filter(Boolean))],titles:[...new Set(rows.map(r=>headline(r.title||r.headline)).filter(Boolean))]});
const links=(p,lane)=>new Set((p.sections[lane]||[]).map(r=>canonical(r.url||r.link||r.guid)).filter(Boolean));
const readGit=ref=>Buffer.from(execFileSync('git',['show',ref+':public/'+path],{maxBuffer:20e6}));
function historicalPair(){
 const latest=readGit('HEAD'),current=JSON.parse(latest);
 const revisions=execFileSync('git',['log','-n','40','--format=%H','HEAD','--','public/'+path],{encoding:'utf8'}).trim().split(/\s+/);
 for(const revision of revisions){
   const older=readGit(revision),old=JSON.parse(older);
   const age=current.fetchedAt-old.fetchedAt;
   if(age<=0||age>10*3600000)continue;
   if(!['topStories','world'].every(lane=>[...links(current,lane)].some(u=>!links(old,lane).has(u))))continue;
   return {latest,current,older,old,revision};
 }
 throw Error('No distinct real historical pair within the authority window; no synthetic substitution');
}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const cases=['primary-only','alternate-only','slow-peer','same-document-recovery','late-older'];
async function main(){
 await mkdir(output,{recursive:true});
 let pair;
 try{pair=historicalPair();}catch(error){await writeFile(join(output,'results.json'),JSON.stringify({variant,managed,attempted:0,passed:0,error:String(error)},null,2));throw error;}
 const now=Number(pair.current.fetchedAt)+15*60000;
 const meta={managed,variant,buildRevision:process.env.ROI_BUILD_REVISION||execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),replayClock:new Date(now).toISOString(),newer:{sha256:hash(pair.latest),at:pair.current.fetchedAt},older:{sha256:hash(pair.older),at:pair.old.fetchedAt,revision:pair.revision}};
 // Classic Top Stories is a ranker across all ten lanes, not a direct
 // projection of the dedicated feed. Match real unique headlines or URLs
 // from the full publication, rather than require its exact RSS order.
 const rowsFor=(packet,lane)=>lane==='topStories'?Object.values(packet.sections).flat():packet.sections.world||[];
 const allOld=Object.fromEntries(['topStories','world'].map(l=>[l,evidence(rowsFor(pair.old,l))]));
 const freshLinks=Object.fromEntries(['topStories','world'].map(l=>{
   const current=evidence(rowsFor(pair.current,l)),old=allOld[l];
   return [l,{urls:current.urls.filter(u=>!old.urls.includes(u)),titles:current.titles.filter(t=>!old.titles.includes(t))}];
 }));
 const dist=resolve(process.env.ROI_DIST_DIR||'dist'),log=[],results=[];
 let phase={primary:'new',alternate:'off',bundle:'off'}, serial=0;
 const relay=managed?await import(pathToFileURL(resolve(process.env.ROI_RELAY_MODULE||'netlify/functions/publication.mjs')).href):null;
 const stamp=()=>performance.now();
 const record=(route,state,status,ms,caseId)=>log.push({route,state,status,ms,caseId});
 const send=(res,status,body,type)=>{if(!res.destroyed){res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','Access-Control-Allow-Origin':'*'});res.end(body);}};
 async function publication(route,res){
   const state=phase[route],start=stamp(),caseId=serial;
   if(state==='slow-new'||state==='slow-old')await wait(5500);
   if(state==='off'){record(route,state,503,stamp()-start,caseId);return send(res,503,'Unavailable','text/plain');}
   const bytes=state==='old'||state==='slow-old'?pair.older:pair.latest;
   record(route,state,200,stamp()-start,caseId);return send(res,200,bytes,'application/json');
 }
 const upstream=httpsServer({key:await readFile(join(process.env.ROI_CERT_DIR,'key.pem')),cert:await readFile(join(process.env.ROI_CERT_DIR,'cert.pem'))},async(req,res)=>{
   const u=new URL(req.url,'https://127.0.0.1');
   if(u.pathname.endsWith('/'+path))return publication(u.pathname.startsWith('/commit/')?'primary':'alternate',res);
   const rel=u.pathname.replace(/^\/(commit|pages)\//,'');
   return asset(rel,res);
 });
 async function asset(relative,res){
   const full=resolve(dist,relative||'index.html');
   if(!full.startsWith(dist+sep))return send(res,404,'Not found','text/plain');
   try{return send(res,200,await readFile(full),types[extname(full)]||'application/octet-stream');}
   catch{return send(res,404,'Not found','text/plain');}
 }
 let origin,remote;
 const appHandler=async(req,res)=>{
   const u=new URL(req.url,origin);
   try{
     if(managed&&u.pathname.startsWith('/api/public/publication/')){
       const request=new Request(u,{method:req.method});
       const root=remote+'/pages/',commitRoot=remote+'/commit/';
       const r=u.pathname.includes('/current/')&&relay.serveCurrentSections?await relay.serveCurrentSections(request,{root,commitRoot,now}):await relay.servePublication(request,{root});
       return send(res,r.status,Buffer.from(await r.arrayBuffer()),'application/json');
     }
     if(u.pathname==='/'+path)return publication('bundle',res);
     return asset(u.pathname.slice(1),res);
   }catch(error){return send(res,500,String(error),'text/plain');}
 };
 const app=managed?httpsServer({key:await readFile(join(process.env.ROI_CERT_DIR,'key.pem')),cert:await readFile(join(process.env.ROI_CERT_DIR,'cert.pem'))},appHandler):httpServer(appHandler);
 upstream.listen(0,'127.0.0.1');app.listen(0,'127.0.0.1');
 await Promise.all([once(upstream,'listening'),once(app,'listening')]);
 origin=(managed?'https':'http')+'://127.0.0.1:'+app.address().port;remote='https://127.0.0.1:'+upstream.address().port;
 const browser=await chromium.launch({headless:true,...(process.env.NW_BROWSER?{executablePath:process.env.NW_BROWSER}:{})});
 const visible=async(page,mode,lane,expected)=>{
   const scope=mode==='classic'?(lane==='topStories'?'#top-stories':'#world-news')+', [aria-label="'+(lane==='topStories'?'Top Stories':'World')+' reading fallback"]':'.home-'+mode+' .home-reading-primary';
   const selectors=scope.split(',').flatMap(x=>[x.trim()+' a[href]',x.trim()+' article .mnc-headline']).join(',');
   const until=Date.now()+18000;
   let last=[];
   do{
     last=await page.locator(selectors).evaluateAll(nodes=>nodes.filter(n=>{const r=n.getBoundingClientRect();return r.width>0&&r.height>0;}).map(n=>({url:n.getAttribute('href'),title:n.textContent.trim()})));
     const matches=last.filter(x=>expected.urls.includes(canonical(x.url))||expected.titles.includes(headline(x.title)));
     if(matches.length)return {lane,matches:matches.length,visible: last.length,via:matches.some(x=>expected.urls.includes(canonical(x.url)))?'link':'headline'};
     await wait(150);
   }while(Date.now()<until);
   throw Error('No expected publication article in '+mode+'/'+lane+'; visible '+last.length+'; titles '+JSON.stringify(last.slice(0,5).map(x=>x.title)));
 };
 const display=async(page,mode,expected)=>{
   const receipts=[];
   if(mode==='classic')receipts.push(await visible(page,mode,'topStories',expected.topStories));
   receipts.push(await visible(page,mode,'world',expected.world));
   return receipts;
 };
 const refresh=async(page,mode)=>{
   if(mode!=='classic'){
     await page.getByRole('button',{name:'Refresh '+(mode==='timeline'?'Timeline':'Newspaper'),exact:true}).click();
   }else{
     await page.evaluate(()=>location.hash='/refresh');
     await page.getByRole('button',{name:'Clear All',exact:true}).click();
     await page.locator('.refresh-page .settings-item').filter({hasText:/World News|Top Stories/}).locator('input[type=checkbox]').evaluateAll(nodes=>nodes.forEach(n=>{if(!n.checked)n.click();}));
     await page.getByRole('button',{name:'Refresh Now',exact:true}).click();
     await page.getByRole('list',{name:'Refresh results'}).waitFor({timeout:30000});
     await page.evaluate(()=>location.hash='/');
   }
 };
 try{
   for(const mode of ['classic','timeline','newspaper'])for(const width of [1366,390])for(const scenario of cases){
     serial++;
     const id=serial,errors=[],start=stamp();
     const ctx=await browser.newContext({viewport:{width,height:900},isMobile:width===390,hasTouch:width===390,ignoreHTTPSErrors:true,serviceWorkers:'allow'});
     const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
     try{
       await ctx.route('**/*',r=>[origin,remote].includes(new URL(r.request().url()).origin)?r.continue():r.abort());
       await page.addInitScript(({mode,remote,managed})=>{
         localStorage.setItem('preferSnapshots','true');
         localStorage.setItem('dailyEventAI_settings',JSON.stringify({uiMode:mode,homeExecution:'on-demand',timeline:{sections:['world'],providerMode:'published',groupEvents:false},newspaper:{sections:['world'],providerMode:'published',editorialRanking:'chronological'}}));
         if(!managed)localStorage.setItem('nw_shared_publication_base:/',remote+'/commit/');
       },{mode,remote,managed});
       await page.clock.setFixedTime(new Date(now));
       const oldStart=scenario==='same-document-recovery';
       if(scenario==='primary-only')phase={primary:'new',alternate:'off',bundle:'off'};
       if(scenario==='alternate-only')phase={primary:'off',alternate:'new',bundle:managed?'off':'new'};
       if(scenario==='slow-peer')phase={primary:'new',alternate:'slow-old',bundle:'slow-old'};
       if(oldStart)phase={primary:'off',alternate:'old',bundle:'old'};
       if(scenario==='late-older')phase={primary:'slow-old',alternate:'new',bundle:managed?'off':'new'};
       await page.goto(origin+'/#/',{waitUntil:'domcontentloaded'});
       const doc=await page.evaluate(()=>performance.timeOrigin);
       if(oldStart){
         await display(page,mode,allOld);
         phase={primary:'new',alternate:'off',bundle:'off'};
         await refresh(page,mode);
       }
       const firstReceipt=await display(page,mode,freshLinks);
       const firstMs=stamp()-start;
       let finalReceipt=firstReceipt;
       const readingFallback=await page.locator('.home-section-recovery').count()>0;
       if(scenario==='slow-peer'||scenario==='late-older'){
         assert.ok(!log.some(x=>x.caseId===id&&x.state==='slow-old'&&x.status===200),'Visible new links waited for slow peer');
       }
       if(scenario==='late-older'){
         await wait(5700);
         finalReceipt=await display(page,mode,freshLinks);
         // A later explicit refresh can also return only an older revision.
         // Verify the accepted newer publication survives this second request.
         phase={primary:'old',alternate:'old',bundle:'old'};
         await refresh(page,mode);
         await wait(8000);
         finalReceipt=await display(page,mode,freshLinks);
       }
       assert.equal(await page.evaluate(()=>performance.timeOrigin),doc,'Unexpected document reload');
       assert.deepEqual(errors,[]);
       const traffic=log.filter(x=>x.caseId===id);
       const expectedRoute=scenario==='alternate-only'?(managed?'alternate':'bundle'):scenario==='late-older'?(managed?'alternate':'bundle'):'primary';
       assert.ok(traffic.some(x=>x.route===expectedRoute&&x.status===200),'Expected healthy transport not observed');
       results.push({id,mode,width,scenario,pass:true,firstMs:Math.round(firstMs),readingFallback,firstReceipt,finalReceipt,traffic});
     }catch(error){
       results.push({id,mode,width,scenario,pass:false,error:String(error),traffic:log.filter(x=>x.caseId===id),errors});
       await page.screenshot({path:join(output,'failure-'+id+'.png')}).catch(()=>{});
     }finally{
       console.log(JSON.stringify(results.at(-1)));await ctx.close();
     }
   }
 }finally{
   await browser.close();
   for(const server of [app,upstream]){server.closeAllConnections?.();await new Promise(r=>server.close(r));}
   await writeFile(join(output,'results.json'),JSON.stringify({meta,results,passed:results.filter(r=>r.pass).length,attempted:results.length},null,2));
 }
 console.log('ROI-D '+variant+': '+results.filter(r=>r.pass).length+'/'+results.length+' browser cases');
 if(results.length!==30||results.some(r=>!r.pass))process.exitCode=1;
}
// Node's extra CA must be installed before module startup. Keep TLS verification
// enabled for the actual private relay, never NODE_TLS_REJECT_UNAUTHORIZED=0.
if(!process.env.ROI_CERT_DIR){
 const certDir=await mkdtemp(join(tmpdir(),'sections-roi-tls-'));
 try{
   execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1','-keyout',join(certDir,'key.pem'),'-out',join(certDir,'cert.pem')],{stdio:'ignore'});
   const child=spawnSync(process.execPath,[process.argv[1]],{stdio:'inherit',env:{...process.env,ROI_CERT_DIR:certDir,NODE_EXTRA_CA_CERTS:join(certDir,'cert.pem')}});
   process.exitCode=child.status??1;
 }finally{await rm(certDir,{recursive:true,force:true});}
}else await main();
