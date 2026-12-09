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
import {writeReceipt,SNAPSHOTS} from './pages_data_release.mjs';
const TYPES={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.ico':'image/x-icon','.webp':'image/webp'};
const SECTION='newsdata/sections_latest.json';
export async function startPublicationBrowserServers(dist=resolve('dist')){
 const tmp=await mkdtemp(join(tmpdir(),'shared-publication-browser-'));
 const input=createHash('sha256').update(await readFile(join(dist,SECTION))).digest('hex');
 await writeReceipt(dist,input);
 const sections=JSON.parse(await readFile(join(dist,SECTION),'utf8'));
 const receipt=JSON.parse(await readFile(join(dist,'pages-data-receipt.json'),'utf8'));
 const paths=new Set([...SNAPSHOTS,'pages-data-receipt.json']);
 const log=[];let phase='healthy';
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
   if(!mount||req.method!=='GET'||remote&&!paths.has(file))return finish(404,'Not found');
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
   return {origin:'http://127.0.0.1:'+local.address().port,shared:'https://127.0.0.1:'+upstream.address().port+'/public-feed/',mounts,sections,receipt,log,
     setPhase(value){phase=value;},
     async close(){for(const s of [local,upstream])s.closeAllConnections?.();await Promise.all([local,upstream].map(s=>new Promise(r=>s.close(r))));await rm(tmp,{recursive:true,force:true});}};
 }catch(error){local.close();upstream?.close();await rm(tmp,{recursive:true,force:true});throw error;}
}
