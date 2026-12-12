// Stage only verified original Sections blobs from the existing real-data replay.
import {readFile,copyFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const [root,dest]=process.argv.slice(2);
if(!root||!dest)throw Error('Explicit pinned root and rank destination required');
await mkdir(dest,{recursive:true});
const rows=JSON.parse(await readFile(join(root,'verified.json'),'utf8'));
const seen=new Set();
for(const row of rows.filter(r=>r.source==='public/newsdata/sections_latest.json')){
 if(seen.has(row.blob))continue;
 const source=join(root,row.edition,row.source),bytes=await readFile(source);
 if(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')!==row.blob)throw Error('Pinned rank blob mismatch');
 const clock=JSON.parse(bytes).fetchedAt;
 if(!Number.isFinite(clock)||clock!==row.clock)throw Error('Pinned rank clock mismatch');
 await copyFile(source,join(dest,'sections_'+new Date(clock).toISOString().slice(0,10)+'-'+clock+'-'+row.blob+'.json'));
 seen.add(row.blob);
}
console.log(JSON.stringify({verifiedRankBlobs:seen.size}));
