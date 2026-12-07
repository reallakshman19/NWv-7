// Benchmark-only Chromium CPU sampling; no production imports or runtime hooks.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {SourceMap} from 'node:module';
export async function collectCpuProfile(cdp,spec,phase,output){
 const {profile}=await cdp.send('Profiler.stop');
 const nodes=new Map(profile.nodes.map(n=>[n.id,n])),parents=new Map(),maps=new Map(),frames=new Map();
 for(const n of profile.nodes)for(const child of n.children||[])parents.set(child,n.id);
 async function frame(id){
  if(frames.has(id))return frames.get(id);
  const f=nodes.get(id)?.callFrame||{},name=f.functionName||'(anonymous)';
  let label=name,source=null;
  if(f.url?.startsWith(spec.url+'/')){
   const root=path.resolve(spec.cwd,spec.dist),file=path.resolve(root,'.'+new URL(f.url).pathname);
   if(file.startsWith(root+path.sep)){
    if(!maps.has(file))maps.set(file,readFile(file+'.map','utf8').then(x=>new SourceMap(JSON.parse(x))).catch(()=>null));
    const map=await maps.get(file),entry=map?.findEntry(f.lineNumber,f.columnNumber);
    source=entry?.originalSource||path.relative(root,file);
    label=(entry?.name||name)+' @ '+String(source).replace(/^.*?\/src\//,'src/')+':'+((entry?.originalLine??f.lineNumber)+1);
   }
  }
  frames.set(id,label);return label;
 }
 const self=new Map(),inclusive=new Map();let sampledUs=0;
 for(let i=0;i<(profile.samples||[]).length;i++){
  const id=profile.samples[i],us=profile.timeDeltas?.[i]||0;sampledUs+=us;
  const leaf=await frame(id);self.set(leaf,(self.get(leaf)||0)+us);
  const stack=new Set();let node=id;
  while(node!==undefined){stack.add(await frame(node));node=parents.get(node);}
  for(const key of stack)inclusive.set(key,(inclusive.get(key)||0)+us);
 }
 const top=table=>[...table].sort((a,b)=>b[1]-a[1]).slice(0,60).map(([frame,us])=>({frame,ms:Math.round(us/100)/10}));
 const summary={mode:spec.mode,phase,samples:profile.samples?.length||0,sampledMs:sampledUs/1000,self:top(self),inclusive:top(inclusive)};
 await mkdir(output,{recursive:true});
 await writeFile(path.join(output,spec.mode+'-'+phase+'.cpuprofile'),JSON.stringify(profile));
 await writeFile(path.join(output,spec.mode+'-'+phase+'-hotspots.json'),JSON.stringify(summary,null,2));
 console.log('CPU_PROFILE '+JSON.stringify({...summary,self:summary.self.slice(0,12),inclusive:summary.inclusive.slice(0,12)}));
 return summary;
}
