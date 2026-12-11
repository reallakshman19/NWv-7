// Use the production clustering engine inside the existing publisher.
// A failed optional history projection never replaces the acquired news.
import {readFile,writeFile,rename} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createServer} from 'vite';
const path='public/newsdata/insight_latest.json',maxBytes=3000000;
const arg=name=>{const pos=process.argv.indexOf(name);return pos<0?null:process.argv[pos+1];};
const check=process.argv.includes('--check');
const previousPath=arg('--previous'),currentPath=arg('--current'),outputPath=arg('--output');
if(!check&&(previousPath||currentPath||outputPath))throw Error('Replay input is read-only; use --check');
// Explicit exclusive-create output for independent consumer replay. Never
// overwrite an existing publication or archive in read-only replay mode.
if(process.argv.includes('--output')&&!outputPath)throw Error('--output requires a new file path');
const current=JSON.parse(await readFile(currentPath||path,'utf8'));
const prior=previousPath?JSON.parse(await readFile(previousPath,'utf8')):JSON.parse(execFileSync('git',['show','HEAD:'+path],{encoding:'utf8',maxBuffer:maxBytes*2}));
const server=await createServer({configFile:false,server:{middlewareMode:true,watch:null},appType:'custom',logLevel:'error'});
try{
 const {runInsightPipeline,DEFAULT_CONFIG}=await server.ssrLoadModule('/src/insight/src/index.ts');
 const {normalizeRawStories}=await server.ssrLoadModule('/src/adapters/insightNormalizeRows.js');
 const {createSnapshotRawFetcher}=await server.ssrLoadModule('/src/adapters/insightSnapshotFetcher.js');
 const {reconcileStoryRegistry}=await server.ssrLoadModule('/src/services/insightStoryRegistry.js');
 const run=async snapshot=>{
   const referenceMs=Number(snapshot.fetchedAt);
   if(!referenceMs||!snapshot.stories?.length)throw Error('No dated source edition');
   const raw=createSnapshotRawFetcher(snapshot);
   const result=await runInsightPipeline(async slot=>normalizeRawStories(await raw(slot,{referenceMs}),slot,DEFAULT_CONFIG,referenceMs),DEFAULT_CONFIG,undefined,undefined,undefined,{referenceMs});
   return {...result,sourceSnapshotTs:referenceMs};
 };
 const previous=prior.storyRegistry?.version===1?{storyRegistry:prior.storyRegistry}:await run(prior);
 const result=await run(current);
 if(!result.parents?.length)throw Error('No current reader events');
 const storyRegistry=reconcileStoryRegistry(result,previous,Number(current.fetchedAt));
 const priorIds=new Set(previous.storyRegistry?.records?.map(row=>row.id)||[]);
 const retained=storyRegistry.records.filter(row=>row.continuity==='retained').length;
 const active=new Set(storyRegistry.active.map(([,id])=>id));
 const trim=()=>{const i=storyRegistry.records.findLastIndex(row=>!active.has(row.id));if(i<0)return false;storyRegistry.records.splice(i,1);return true;};
 let output=JSON.stringify({...current,storyRegistry});
 while(Buffer.byteLength(output)>maxBytes&&trim())output=JSON.stringify({...current,storyRegistry});
 if(Buffer.byteLength(output)>maxBytes)throw Error('Continuity metadata exceeds existing snapshot budget; original publication retained');
 if(check&&outputPath)await writeFile(outputPath,output,{flag:'wx'});
 if(!check){
  await writeFile(path+'.registry.tmp',output);
  await rename(path+'.registry.tmp',path);
 }
 console.log(JSON.stringify({active:storyRegistry.active.length,records:storyRegistry.records.length,bytes:Buffer.byteLength(output),registryBytes:Buffer.byteLength(JSON.stringify(storyRegistry)),retained,scopedLinks:storyRegistry.records.reduce((n,row)=>n+(row.linkEvidence?.length||0),0),previousRegistryRecords:priorIds.size}));
}finally{await server.close();}
