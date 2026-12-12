// Use the production clustering engine inside the existing publisher.
// A failed optional history projection never replaces the acquired news.
import {readFile,writeFile,rename,readdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createServer} from 'vite';
const path='public/newsdata/insight_latest.json';
const maxBytes=JSON.parse(await readFile('config/insight_history.json','utf8')).maxPublicationBytes;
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
 const {decodeInsightRegistry}=await server.ssrLoadModule('/src/services/insightRegistryWire.js');
 const {fitInsightRegistryPublication}=await server.ssrLoadModule('/src/services/insightRegistryPublication.js');
 prior.storyRegistry=decodeInsightRegistry(prior.storyRegistry);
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
 const packed=fitInsightRegistryPublication(current,storyRegistry,publishedRankHistory,maxBytes);
 const output=packed.output;
 if(packed.bytes>maxBytes)throw Error('Native source edition exceeds existing payload budget; original publication retained');
 if(!packed.registry)console.warn('[Insight archive] Optional registry omitted; native edition retained');
 if(check&&outputPath)await writeFile(outputPath,output,{flag:'wx'});
 if(!check){
  await writeFile(path+'.registry.tmp',output);
  await rename(path+'.registry.tmp',path);
 }
 const emitted=JSON.parse(output),decoded=decodeInsightRegistry(emitted.storyRegistry);
 console.log(JSON.stringify({active:decoded?.active.length||0,records:decoded?.records.length||0,bytes:packed.bytes,registryBytes:emitted.storyRegistry?Buffer.byteLength(JSON.stringify(emitted.storyRegistry)):0,uncompressedRegistryBytes:Buffer.byteLength(JSON.stringify(storyRegistry)),trimmedRecords:packed.trimmed,activeRetained:packed.activeRetained,activeTotal:packed.activeTotal,rankedRetained:packed.rankedRetained,rankedTotal:packed.rankedTotal,indexedTotal:packed.indexedTotal,indexedRetained:packed.indexedRetained,rankEditions:emitted.publishedRankHistory?.length||0,nativeStories:emitted.stories?.length||0,registryOmitted:!decoded,retained,scopedLinks:storyRegistry.records.reduce((n,row)=>n+(row.linkEvidence?.length||0),0),previousRegistryRecords:priorIds.size}));
}finally{await server.close();}
