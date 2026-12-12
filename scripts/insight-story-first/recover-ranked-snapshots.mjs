// Recover original Sections snapshots from bounded main history. Never alter
// source clocks. A failed fetch leaves current rank/previous ledger usable.
import {execFileSync} from 'node:child_process';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const [destination,ref='main']=process.argv.slice(2);
if(!destination)throw Error('Explicit archive destination required');
const path='public/newsdata/sections_latest.json';
const snapshot=JSON.parse(await readFile(path,'utf8'));
const policy=JSON.parse(await readFile('config/insight_story_first.json','utf8'));
if(!Number.isFinite(snapshot.fetchedAt)||!Number.isFinite(policy.historyHours)||policy.historyHours<=0)throw Error('Source clock and history policy required');
const cutoff=snapshot.fetchedAt-policy.historyHours*3600000;
const git=(args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:32*1024*1024});
await mkdir(destination,{recursive:true});
const commits=git(['log','--full-history','--format=%H','--since='+new Date(cutoff).toISOString(),ref,'--',path]).trim().split(/\s+/).filter(Boolean);
const blobs=new Set(),saved=[],warnings=[];
for(const commit of commits){
 try{
  const blob=git(['rev-parse',commit+':'+path]).trim();
  if(blobs.has(blob))continue;
  blobs.add(blob);
  const raw=execFileSync('git',['show',commit+':'+path],{maxBuffer:32*1024*1024});
  const verified=createHash('sha1').update('blob '+raw.length+'\0').update(raw).digest('hex');
  if(blob!==verified)throw Error('Git blob mismatch');
  const data=JSON.parse(raw);
  if(!Number.isFinite(data.fetchedAt)||data.fetchedAt<cutoff||data.fetchedAt>snapshot.fetchedAt||!data.contentHash||!data.sections)continue;
  const file='sections_'+new Date(data.fetchedAt).toISOString().slice(0,10)+'-'+data.fetchedAt+'-'+blob+'.json';
  // File names include blob identity; conflicting clocks are handled downstream.
  await writeFile(join(destination,file),raw);
  saved.push({file,commit,blob,rankedAt:data.fetchedAt});
 }catch(error){warnings.push({commit,message:error.message});}
}
await writeFile(join(destination,'rank-recovery.json'),JSON.stringify({cutoff,referenceMs:snapshot.fetchedAt,saved,warnings},null,2));
console.log(JSON.stringify({recovered:saved.length,examined:commits.length,warnings}));
