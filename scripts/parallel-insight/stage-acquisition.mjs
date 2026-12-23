// Source custody only. No source intelligence ledger, ranking or projection is read.
import {execFileSync} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
export const originalPaths=Object.freeze({insight:'public/newsdata/insight_latest.json',sections:'public/newsdata/sections_latest.json'});
const dated=/^public\/newsdata\/insight_20\d{2}-\d{2}-\d{2}\.json$/;
export function isOriginalPath(path){return Object.values(originalPaths).includes(path)||dated.test(path);}
export function inWindow(clock,reference,hours){return Number.isFinite(clock)&&clock>0&&clock<=reference&&clock>=reference-hours*3600000;}
export function gitBlob(raw,sha){return createHash(sha.length===40?'sha1':'sha256').update('blob '+raw.length+'\0').update(raw).digest('hex');}
export async function stageAcquisition({repo,ref,target,source,ranks}){
 const git=(args,encoding)=>execFileSync('git',['-C',repo,...args],{encoding,maxBuffer:32*1024*1024,timeout:120000,stdio:['ignore','pipe','pipe']});
 const commit=git(['rev-parse',ref+'^{commit}'],'utf8').trim();
 const {historyHours}=JSON.parse(await readFile(join(target,'config/insight_story_first.json'),'utf8'));
 if(!Number.isFinite(historyHours)||historyHours<=0)throw Error('Target history policy required');
 const {projectInsightAcquisition,projectSectionsAcquisition}=await import(pathToFileURL(resolve(target,'scripts/insight-story-first/native-inputs.mjs')).href);
 const projections={insight:projectInsightAcquisition,sections:projectSectionsAcquisition};
 const rawRead=(revision,path)=>{
  if(!isOriginalPath(path))throw Error('Not an original acquisition path');
  const blob=git(['rev-parse',revision+':'+path],'utf8').trim(),raw=git(['show',revision+':'+path]);
  if(gitBlob(raw,blob)!==blob)throw Error('Source blob mismatch');
  const kind=path.includes('/insight_')?'insight':'sections';
  const snapshot=projections[kind](JSON.parse(raw));
  if(!snapshot)throw Error('Invalid original acquisition');
  return {kind,blob,snapshot,commit:revision,path};
 };
 const current=Object.entries(originalPaths).map(([,path])=>rawRead(commit,path));
 const referenceMs=Math.max(...current.map(row=>row.snapshot.fetchedAt));
 const cutoff=new Date(referenceMs-historyHours*3600000).toISOString();
 const receipt={sourceCommit:commit,referenceMs,cutoff,original:[],warnings:[],conflicts:[]};
 await Promise.all([mkdir(source,{recursive:true}),mkdir(ranks,{recursive:true})]);
 const latest=new Map(current.map(row=>[row.kind,row]));
 const rows=new Map(current.map(row=>[row.blob,row]));
 // The caller fetches bounded source history; only original blob revisions
 // and genuine daily acquisition files are inspected, never derived files.
 for(const path of Object.values(originalPaths)){
  const revisions=git(['log','--full-history','--format=%H','--since='+cutoff,commit,'--',path],'utf8').trim().split(/\s+/).filter(Boolean);
  for(const revision of revisions){
   try{const row=rawRead(revision,path);if(inWindow(row.snapshot.fetchedAt,referenceMs,historyHours))rows.set(row.blob,row);}
   catch(error){receipt.warnings.push({revision,path,message:error.message.split('\n')[0]});}
  }
 }
 for(const path of git(['ls-tree','-r','--name-only',commit,'public/newsdata'],'utf8').split('\n').filter(p=>dated.test(p))){
  try{const row=rawRead(commit,path);if(inWindow(row.snapshot.fetchedAt,referenceMs,historyHours))rows.set(row.blob,row);}
  catch(error){receipt.warnings.push({path,message:error.message.split('\n')[0]});}
 }
 for(const row of current)await writeFile(join(source,row.kind+'_latest.json'),JSON.stringify(row.snapshot));
 const byClock=new Map();
 for(const row of rows.values()){
  if(!inWindow(row.snapshot.fetchedAt,referenceMs,historyHours))continue;
  const key=row.kind+':'+row.snapshot.fetchedAt,group=byClock.get(key)||[];
  group.push(row);byClock.set(key,group);
 }
 for(const group of byClock.values()){
  const row=group[0],clock=row.snapshot.fetchedAt,day=new Date(clock).toISOString().slice(0,10);
  // Old destination ledgers accept one Insight snapshot per source clock.
  // Conflicting original versions are recorded, never silently overwritten.
  if(row.kind==='insight'&&new Set(group.map(x=>JSON.stringify(x.snapshot))).size>1){
   receipt.conflicts.push({kind:row.kind,clock,blobs:group.map(x=>x.blob)});continue;
  }
  for(const item of row.kind==='insight'?[row]:group){
   if(item.kind==='insight'&&item.blob===latest.get('insight').blob)continue;
   const file=item.kind+'_'+day+'-'+clock+(item.kind==='sections'?'-'+item.blob:'')+'.json';
   await writeFile(join(item.kind==='sections'?ranks:source,file),JSON.stringify(item.snapshot));
   receipt.original.push({kind:item.kind,path:item.path,commit:item.commit,blob:item.blob,clock,file});
  }
 }
 receipt.latest=current.map(({kind,blob,snapshot})=>({kind,blob,clock:snapshot.fetchedAt}));
 await writeFile(join(source,'parallel-source-receipt.json'),JSON.stringify(receipt,null,2));
 return receipt;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const [repo,ref,target,source,ranks]=process.argv.slice(2);
 if(!repo||!ref||!target||!source||!ranks)throw Error('Explicit source repo/ref, target checkout and scratch paths required');
 const receipt=await stageAcquisition({repo,ref,target,source,ranks});
 console.log(JSON.stringify({sourceCommit:receipt.sourceCommit,referenceMs:receipt.referenceMs,insight:receipt.original.filter(r=>r.kind==='insight').length,sections:receipt.original.filter(r=>r.kind==='sections').length,warnings:receipt.warnings.length,conflicts:receipt.conflicts.length}));
}
