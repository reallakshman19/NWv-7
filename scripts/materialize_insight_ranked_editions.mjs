import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const manifest=JSON.parse(fs.readFileSync('benchmarks/insight/r25-pinned-editions.json','utf8'));
const target=path.resolve(process.argv[2]||'artifacts/insight-ranked-browser/pinned-inputs');
fs.mkdirSync(target,{recursive:true});
// Isolate shallow metadata per pinned commit. Git must not rewrite the
// shallow boundary shared by a previous immutable source fetch.
const repositories=new Map();
function fetchCommit(commit){
 if(repositories.has(commit))return repositories.get(commit);
 const repo=path.join(target,'source.git',commit);
 fs.mkdirSync(path.dirname(repo),{recursive:true});
 if(!fs.existsSync(repo))execFileSync('git',['init','--bare',repo],{stdio:'inherit'});
 const git=(args,opts={})=>execFileSync('git',['--git-dir',repo,...args],{maxBuffer:32*1024*1024,...opts});
 try{git(['cat-file','-e',commit+'^{commit}'],{stdio:'pipe'});}
 catch{
  let error;
  for(let attempt=0;attempt<3;attempt++){
   try{git(['fetch','--depth=1','--no-tags',manifest.sourceRepository,commit],{stdio:'inherit'});error=null;break;}
   catch(cause){error=cause;console.warn('Pinned commit fetch retry',commit,attempt+1);}
  }
  if(error)throw error;
 }
 git(['cat-file','-e',commit+'^{commit}']);
 repositories.set(commit,git);return git;
}
function copy(commit,source,blob,destination){
 const git=fetchCommit(commit);
 const bytes=git(['show',commit+':'+source]);
 const actual=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
 if(actual!==blob)throw Error('Pinned source integrity mismatch: '+source+' '+actual+' != '+blob);
 fs.mkdirSync(path.dirname(destination),{recursive:true});fs.writeFileSync(destination,bytes);
 return {source,commit,blob,bytes:bytes.length,clock:JSON.parse(bytes).fetchedAt};
}
const verified=[];
for(const item of manifest.editions){
 for(const name of ['sections','insight']){
  const source='public/newsdata/'+name+'_latest.json';
  verified.push({edition:item.id,...copy(item.commit,source,item[name],path.join(target,item.id,source))});
 }
}
for(const item of manifest.rankOnlyEditions||[]){const source='public/newsdata/sections_latest.json';verified.push({edition:item.id,...copy(item.commit,source,item.sections,path.join(target,item.id,source))});}
for(const item of manifest.labelled)verified.push({edition:'labelled',...copy(manifest.labelledCommit,item.path,item.blob,path.join(target,'labelled',item.path))});
fs.writeFileSync(path.join(target,'verified.json'),JSON.stringify(verified,null,2));
console.info('[Ranked Insight pinned source]',JSON.stringify(verified));
