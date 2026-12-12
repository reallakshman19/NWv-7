// Use the production clustering engine inside the existing publisher.
// A failed optional history projection never replaces the acquired news.
import {readFile,writeFile,rename,readdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createServer} from 'vite';
const path='public/newsdata/insight_latest.json',maxBytes=3000000;
const arg=name=>{const pos=process.argv.indexOf(name);return pos<0?null:process.argv[pos+1];};
const check=process.argv.includes('--check');
const previousPath=arg('--previous'),currentPath=arg('--current'),outputPath=arg('--output');
if(!check&&(previousPath||currentPath||outputPath||arg('--sections')))throw Error('Replay input is read-only; use --check');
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
 const {INSIGHT_HISTORY_HOURS,INSIGHT_HISTORY_MS}=await server.ssrLoadModule('/src/services/insightHistoryPolicy.js');
 const run=async snapshot=>{
   const referenceMs=Number(snapshot.fetchedAt);
   if(!referenceMs||!snapshot.stories?.length)throw Error('No dated source edition');
   const raw=createSnapshotRawFetcher(snapshot);
   const result=await runInsightPipeline(async slot=>normalizeRawStories(await raw(slot,{referenceMs}),slot,DEFAULT_CONFIG,referenceMs),DEFAULT_CONFIG,undefined,undefined,undefined,{referenceMs});
   return {...result,sourceSnapshotTs:referenceMs};
 };
 let previous=prior.storyRegistry?.version===1&&prior.storyRegistry.historyHours===INSIGHT_HISTORY_HOURS?{storyRegistry:prior.storyRegistry}:null;
 // Bootstrap from original dated publications, never rewrite their clocks.
 // Check mode with explicit input stays isolated from unrelated archives.
 if(!previous){
  const snapshots=[prior];
  if(!check)for(const name of (await readdir('public/newsdata')).filter(n=>/^insight_20\d{2}-\d{2}-\d{2}\.json$/.test(n))){
   try{const item=JSON.parse(await readFile('public/newsdata/'+name,'utf8'));if(item.fetchedAt<current.fetchedAt&&current.fetchedAt-item.fetchedAt<INSIGHT_HISTORY_MS)snapshots.push(item);}catch(error){console.warn('[Insight archive]',name,error.message);}
  }
  for(const snapshot of [...new Map(snapshots.map(item=>[item.fetchedAt,item])).values()].sort((a,b)=>a.fetchedAt-b.fetchedAt)){
   if(!snapshot.fetchedAt||snapshot.fetchedAt>current.fetchedAt||current.fetchedAt-snapshot.fetchedAt>=INSIGHT_HISTORY_MS)continue;
   const old=await run(snapshot);previous={storyRegistry:reconcileStoryRegistry(old,previous,Number(snapshot.fetchedAt),{historyHours:INSIGHT_HISTORY_HOURS})};
  }
 }
 const result=await run(current);
 if(!result.parents?.length)throw Error('No current reader events');
 const storyRegistry=reconcileStoryRegistry(result,previous,Number(current.fetchedAt),{historyHours:INSIGHT_HISTORY_HOURS});
 const priorIds=new Set(previous?.storyRegistry?.records?.map(row=>row.id)||[]);
 const retained=storyRegistry.records.filter(row=>row.continuity==='retained').length;
 const active=new Set(storyRegistry.active.map(([,id])=>id));
 const trim=()=>{const i=storyRegistry.records.findLastIndex(row=>!active.has(row.id));if(i<0)return false;storyRegistry.records.splice(i,1);return true;};
 let publishedRankHistory=Array.isArray(prior.publishedRankHistory)?prior.publishedRankHistory:[];
 try{
  const {buildPublishedRankObservation}=await server.ssrLoadModule('/src/services/insightPublishedRankHistory.js');
  const {mergePublishedRankHistory}=await server.ssrLoadModule('/src/services/insightRankHistory.js');
  const {getDefaultSettings}=await server.ssrLoadModule('/src/utils/storage.js');
  const {sectionPreferenceKey}=await server.ssrLoadModule('/src/data/orchestrator/appSectionsRequest.js');
  const {fingerprintPreference}=await server.ssrLoadModule('/src/services/sectionRefreshState.js');
  const settings=getDefaultSettings();
  const sectionsPath=arg('--sections');
  const sections=(!check||sectionsPath)?JSON.parse(await readFile(sectionsPath||'public/newsdata/sections_latest.json','utf8')):null;
  const observation=sections&&Number(sections.fetchedAt)<=Number(current.fetchedAt)?buildPublishedRankObservation(sections,settings,fingerprintPreference(sectionPreferenceKey(settings))):null;
  publishedRankHistory=mergePublishedRankHistory(publishedRankHistory,observation,Number(current.fetchedAt));
 }catch(error){console.warn('[Insight snapshot reference]',error.message);}
 let output=JSON.stringify({...current,storyRegistry,publishedRankHistory});
 while(Buffer.byteLength(output)>maxBytes&&trim())output=JSON.stringify({...current,storyRegistry,publishedRankHistory});
 if(Buffer.byteLength(output)>maxBytes){
  // Preserve the acquired edition and rank references even when the optional
  // continuity payload cannot fit. The reader can rebuild from live sources.
  console.warn('[Insight archive] Registry exceeds publication budget; retaining native source edition and compatible rank references');
  output=JSON.stringify({...current,storyRegistry:undefined,publishedRankHistory});
  if(Buffer.byteLength(output)>maxBytes)output=JSON.stringify({...current,storyRegistry:undefined,publishedRankHistory:undefined});
  if(Buffer.byteLength(output)>maxBytes){throw Error('Native source edition exceeds existing payload budget; original publication retained');}
 }
 if(check&&outputPath)await writeFile(outputPath,output,{flag:'wx'});
 if(!check){
  await writeFile(path+'.registry.tmp',output);
  await rename(path+'.registry.tmp',path);
 }
 const emitted=JSON.parse(output);
 console.log(JSON.stringify({active:emitted.storyRegistry?.active.length||0,records:emitted.storyRegistry?.records.length||0,bytes:Buffer.byteLength(output),registryBytes:emitted.storyRegistry?Buffer.byteLength(JSON.stringify(emitted.storyRegistry)):0,rankEditions:emitted.publishedRankHistory?.length||0,nativeStories:emitted.stories?.length||0,registryOmitted:!emitted.storyRegistry,retained,scopedLinks:storyRegistry.records.reduce((n,row)=>n+(row.linkEvidence?.length||0),0),previousRegistryRecords:priorIds.size}));
}finally{await server.close();}
