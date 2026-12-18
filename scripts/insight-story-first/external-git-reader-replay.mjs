// Read-only external Git byte custody. Reader configuration is no longer an
// end-user control. For desktop/mobile transport and recovery use the managed
// edition-delivery-replay.mjs with the actual status-bearing producer outputs.
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const [archive,out,repo]=process.argv.slice(2);
if(!archive||!out||!repo||!/^[-\w.]+\/[-\w.]+$/u.test(repo))throw Error('Supply pinned archive, output, repository');
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const entries=(await read(join(archive,'index.json'))).sort((a,b)=>a.referenceMs-b.referenceMs);
const generations=[entries[1],entries[Math.floor(entries.length/2)],entries.at(-1)].filter(Boolean);
const hash=b=>createHash('sha256').update(b).digest('hex');
const rows=[];
await mkdir(out,{recursive:true});
for(const e of generations){
 assert.match(e.pin,/^[a-f0-9]{40}$/u);
 const base='https://raw.githubusercontent.com/'+repo+'/'+e.pin+'/public/newsdata/insight_story_first/';
 const row={pin:e.pin,referenceMs:e.referenceMs,checks:[]};rows.push(row);
 const check=async(name,fn)=>{try{row.checks.push({name,passed:true,...await fn()});}catch(error){row.checks.push({name,passed:false,error:String(error)});}};
 const get=async name=>{const res=await fetch(base+name,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(25000)});if(!res.ok)throw Error('Remote HTTP '+res.status);return Buffer.from(await res.arrayBuffer());};
 const local=await readFile(join(archive,e.pin,'manifest.json')),manifest=JSON.parse(local);
 await check('manifest-exact-archive-bytes',async()=>{const bytes=await get('manifest.json');assert.equal(hash(bytes),hash(local));return {digest:hash(bytes)};});
 for(const story of manifest.stories.slice(0,2)){
  const name=story.detail;assert.match(name,/^detail-[a-f0-9]{64}\.json$/u);
  await check('immutable-detail-'+story.id,async()=>{const bytes=await get(name);assert.equal(hash(bytes),name.slice(7,-5));assert.equal(JSON.parse(bytes).id,story.id);return {digest:hash(bytes)};});
 }
 // Older archived pins may not have status; do not invent receipts.
 try{const status=JSON.parse(await get('status.json'));row.status={available:true,digestMatch:status.manifestSha256===hash(local)};}
 catch(error){row.status={available:false,reason:String(error)};}
}
const checks=rows.flatMap(r=>r.checks);
await writeFile(join(out,'external-byte-replay.json'),JSON.stringify({scope:'Actual external Git pinned bytes; no app build or browser user configuration; browser replay is separate',rows},null,2));
console.log(JSON.stringify({passed:checks.filter(x=>x.passed).length,total:checks.length}));
if(checks.some(x=>!x.passed))process.exitCode=1;
