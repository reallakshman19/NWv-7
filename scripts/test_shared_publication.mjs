import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {normalizeSharedPublicationBase,sharedPublicationUrl,SHARED_PUBLICATION_PATHS,newestPublication} from '../src/utils/sharedPublication.js';
import {SNAPSHOTS} from './pages_data_release.mjs';

const now=Date.parse('2026-12-09T14:00:00Z');
const current={fetchedAt:now-60000,items:[{id:'current'}]},old={fetchedAt:now-7200000,items:[{id:'retained'}]};
async function transport(t,handler){
 const server=createServer(handler);server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 return 'http://127.0.0.1:'+server.address().port;
}
const reply=(res,value)=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(value));};
const read=async url=>{const r=await fetch(url,{signal:AbortSignal.timeout(1500),cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);return r.json();};
test('C1: slow newer publication wins over fast old bundle on real HTTP transport',async t=>{
 const base=await transport(t,(req,res)=>req.url==='/upstream'?setTimeout(()=>reply(res,current),40):reply(res,old));
 const winner=await newestPublication([base+'/upstream',base+'/local'],read,x=>x.fetchedAt,{now});
 assert.deepEqual(winner.value,current);
});
test('C2: shared HTTP failure does not prevent valid bundled fallback',async t=>{
 const base=await transport(t,(req,res)=>{if(req.url==='/upstream'){res.statusCode=503;res.end();}else reply(res,old);});
 const winner=await newestPublication([base+'/upstream',base+'/local'],read,x=>x.fetchedAt,{now});
 assert.deepEqual(winner.value,old);
});
test('C3: future timestamps and invalid JSON cannot replace last valid candidate',async t=>{
 const base=await transport(t,(req,res)=>req.url==='/future'?reply(res,{fetchedAt:now+3600000}):req.url==='/invalid'?res.end('<html>') :reply(res,current));
 const winner=await newestPublication([base+'/future',base+'/invalid',base+'/local'],read,x=>x.fetchedAt,{now});
 assert.deepEqual(winner.value,current);
 assert.equal(await newestPublication([base+'/future',base+'/invalid'],read,x=>x.fetchedAt,{now}),null);
});
test('G1: allowlisted paths retain project prefix; no credentials, private paths, fragments or query',()=>{
 const base='https://public.example/project/';
 assert.equal(normalizeSharedPublicationBase('https://public.example/project'),base);
 assert.equal(sharedPublicationUrl('/newsdata/sections_latest.json',base),base+'newsdata/sections_latest.json');
 for(const value of ['http://public.example/','https://u:p@public.example/','https://public.example/?x=1','https://public.example/#x'])assert.equal(normalizeSharedPublicationBase(value),'');
 for(const path of ['../.git/config','https://other.example/a','data/market_snapshot.json','data/travel-local-other.json'])assert.equal(sharedPublicationUrl(path,base),null);
});
test('G2: cancelled caller cannot accept publication; duplicate URL fetched only once',async t=>{
 let calls=0;
 const base=await transport(t,(_req,res)=>{calls++;reply(res,current);});
 const controller=new AbortController();controller.abort();
 await assert.rejects(newestPublication([base],read,x=>x.fetchedAt,{signal:controller.signal,now}));
 await newestPublication([base,base],read,x=>x.fetchedAt,{now});
 assert.equal(calls,1);
});
test('all 15 real committed public assets and receipt coverage use exactly the same allowlist',async t=>{
 assert.equal(SHARED_PUBLICATION_PATHS.length,15);
 assert.deepEqual(SNAPSHOTS,SHARED_PUBLICATION_PATHS);
 const files=new Map(await Promise.all(SHARED_PUBLICATION_PATHS.map(async path=>[path,await readFile(new URL('../public/'+path,import.meta.url))])));
 const base=await transport(t,(req,res)=>{const bytes=files.get(req.url.slice(1));if(!bytes){res.statusCode=404;res.end();return;}res.setHeader('Content-Type','application/json');res.end(bytes);});
 for(const [path,bytes] of files){
   const r=await fetch(base+'/'+path);
   assert.equal(r.status,200,path);
   assert.deepEqual(Buffer.from(await r.arrayBuffer()),bytes,path);
   assert.ok(JSON.parse(bytes.toString('utf8')),path);
 }
});

test('ROI: first eligible actual corpus reaches subscriber before slow peer; late older response never regresses it',async t=>{
 const bytes=await readFile(new URL('../public/newsdata/sections_latest.json',import.meta.url));
 const packet=JSON.parse(bytes);
 const older={...packet,fetchedAt:Number(packet.fetchedAt)-60000};
 const candidates=[];
 let release;
 const hold=new Promise(resolve=>{release=resolve;});
 let earlyResolve;
 const early=new Promise(resolve=>{earlyResolve=resolve;});
 const base=await transport(t,async(req,res)=>{
   if(req.url==='/slow'){await hold;reply(res,older);}else{res.setHeader('Content-Type','application/json');res.end(bytes);}
 });
 const pending=newestPublication([base+'/slow',base+'/fast'],read,x=>x.fetchedAt,{now:Number(packet.fetchedAt),onCandidate:c=>{candidates.push(c.at);earlyResolve(c);}});
 try{
   const first=await Promise.race([early,new Promise((_,reject)=>setTimeout(()=>reject(Error('eligible response was held behind peer')),1000))]);
   assert.equal(first.at,Number(packet.fetchedAt));
   assert.deepEqual(candidates,[first.at]);
 }finally{release();}
 const result=await pending;
 assert.equal(result.at,Number(packet.fetchedAt));assert.deepEqual(candidates,[result.at]);
});
