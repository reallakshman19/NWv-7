// R05: real candidate build and immutable committed JSON served over sockets.
// HTTPS upstream uses a temporary test certificate; no intercepted success payloads.
import {createServer as httpServer} from 'node:http';
import {createServer as httpsServer} from 'node:https';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {Readable,Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {gitEdition,gitPublicationBytes,INCIDENT_OLD,INCIDENT_NEW} from './publication_git_editions.mjs';
import {writeReceipt,SNAPSHOTS} from './pages_data_release.mjs';
const TYPES={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.ico':'image/x-icon','.webp':'image/webp'};
const SECTION='newsdata/sections_latest.json';
export async function startPublicationBrowserServers(dist=resolve('dist'),{liveEnv,revisions=[INCIDENT_OLD,INCIDENT_NEW]}={}){
 const tmp=await mkdtemp(join(tmpdir(),'shared-publication-browser-'));
 const input=createHash('sha256').update(await readFile(join(dist,SECTION))).digest('hex');
 await writeReceipt(dist,input);
 const sections=JSON.parse(await readFile(join(dist,SECTION),'utf8'));
 const receipt=JSON.parse(await readFile(join(dist,'pages-data-receipt.json'),'utf8'));
 const paths=new Set([...SNAPSHOTS,'pages-data-receipt.json']);
 const log=[];let phase='healthy',nextPinnedDelay=0,nextPinnedPath=SECTION;
 const live=liveEnv?await import('../cloudflare/freshness-relay/src/index.mjs'):null;
 const feedTools=live?await import('../scripts/sections-live/sectionsLiveAuthority.mjs'):null;
 const livePlan=live?await import('../cloudflare/freshness-relay/src/liveSections.mjs'):null;
 const laneById=new Map(livePlan?.publicLivePlan(liveEnv).lanes.map(row=>[row.laneId,row])||[]);
 const editions=revisions.map(gitEdition);
 const historical=editions.map(e=>JSON.parse(gitPublicationBytes(e.revision,SECTION)));
 const mounts=['/app-a/','/app-b/'];
 const serve=remote=>async(req,res)=>{
   const url=new URL(req.url,'http://127.0.0.1');
   const mount=remote?'/public-feed/':mounts.find(m=>url.pathname.startsWith(m));
   const relative=mount&&url.pathname.slice(mount.length);
   const file=relative||'index.html';
   const entry={remote,mount,file,phase,token:url.searchParams.get('nw_refresh'),status:404,kind:req.headers['sec-fetch-dest']||null};
   const finish=(status,bytes,type='text/plain')=>{
     entry.status=status;log.push(entry);
     res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','Access-Control-Allow-Origin':'*'});res.end(bytes);
   };
   if(remote&&live&&url.pathname.startsWith('/live/')){
     // The test forwards the actual handler and real publisher bytes, not mocked responses.
     const origin=String(req.headers.origin||'');
     const response=await live.relay(new Request('https://127.0.0.1'+req.url,{headers:origin?{Origin:origin}:{}}),{...liveEnv,ALLOWED_ORIGINS:origin,LIVE_ACQUISITION_ENABLED:'true'});
     const parts=[];const lane=laneById.get(decodeURIComponent(url.pathname.slice('/live/feed/'.length)));
     res.writeHead(response.status,Object.fromEntries(response.headers));
     try{
       if(response.body)await pipeline(Readable.fromWeb(response.body),new Transform({transform(chunk,enc,done){if(lane)parts.push(Buffer.from(chunk));done(null,chunk);}}),res);
       else res.end();
       const rows=lane&&response.ok?feedTools.parseLiveFeedText(Buffer.concat(parts).toString('utf8'),lane,Date.now()).items:[];
       log.push({...entry,file:url.pathname,status:response.status,lane:lane?.sectionKey,titles:rows.map(row=>row.title),bytes:parts.reduce((n,x)=>n+x.length,0)});
     }catch(error){log.push({...entry,file:url.pathname,status:response.status,error:error.message});}
     return;
   }
   if(!mount||req.method!=='GET')return finish(404,'Not found');
   if(remote&&phase.startsWith('edition-')){
     const edition=editions[phase==='edition-old'?0:1];
     if(file==='publication-manifest.json')return finish(200,JSON.stringify(edition),'application/json');
     const pinned=file.match(/^edition\/([a-f0-9]{40})\/(.+)$/);
     if(pinned){const selected=editions.find(e=>e.revision===pinned[1]);if(!selected?.files[pinned[2]])return finish(404,'Not found');try{
       if(nextPinnedDelay&&pinned[2]===nextPinnedPath){const delay=nextPinnedDelay;nextPinnedDelay=0;log.push({...entry,status:0,started:true});await new Promise(resolve=>{const timer=setTimeout(resolve,delay);res.once('close',()=>{clearTimeout(timer);resolve();});});if(res.destroyed){log.push({...entry,status:0,aborted:true});return;}}
       return finish(200,gitPublicationBytes(selected.revision,pinned[2]),'application/json');}catch{return finish(404,'Not found');}}
     if(edition.files[file])return finish(200,gitPublicationBytes(edition.revision,file),'application/json');
   }
   // Deployment is frozen at the old real data edition throughout the switch.
   if(!remote&&phase.startsWith('edition-')&&editions[0].files[file])return finish(200,gitPublicationBytes(editions[0].revision,file),'application/json');
   if(remote&&!paths.has(file))return finish(404,'Not found');
   if(remote&&phase==='outage'||!remote&&phase==='shared-only'&&file===SECTION)return finish(503,'Transport unavailable for incident replay');
   const full=resolve(dist,file);
   if(!full.startsWith(resolve(dist)+sep))return finish(404,'Not found');
   try{return finish(200,await readFile(full),TYPES[extname(full)]||'application/octet-stream');}
   catch{return finish(404,'Not found');}
 };
 const local=httpServer(serve(false));let upstream;
 try{
   execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1','-keyout',join(tmp,'key.pem'),'-out',join(tmp,'cert.pem')],{stdio:'ignore'});
   upstream=httpsServer({key:await readFile(join(tmp,'key.pem')),cert:await readFile(join(tmp,'cert.pem'))},serve(true));
   local.listen(0,'127.0.0.1');upstream.listen(0,'127.0.0.1');
   await Promise.all([once(local,'listening'),once(upstream,'listening')]);
   return {origin:'http://127.0.0.1:'+local.address().port,shared:'https://127.0.0.1:'+upstream.address().port+'/public-feed/',mounts,sections,receipt,log,editions,historical,liveEndpoint:'https://127.0.0.1:'+upstream.address().port+'/live/sections',
     setPhase(value){phase=value;},delayNextPinned(ms,path=SECTION){nextPinnedDelay=ms;nextPinnedPath=path;},
     async close(){for(const s of [local,upstream])s.closeAllConnections?.();await Promise.all([local,upstream].map(s=>new Promise(r=>s.close(r))));await rm(tmp,{recursive:true,force:true});}};
 }catch(error){local.close();upstream?.close();await rm(tmp,{recursive:true,force:true});throw error;}
}
