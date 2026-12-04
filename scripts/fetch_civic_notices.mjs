import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {occurrences,merge,time} from './civic/core.mjs';
import {reader,collect,discoverySources,mapLimit} from './civic/acquisition.mjs';
import {browserReader} from './civic/adapters.mjs';
const browser=browserReader();
const root=fileURLToPath(new URL('../',import.meta.url));
const now=Date.now(), offline=process.argv.includes('--offline');
const readJson=async file=>{try{return JSON.parse(await fs.readFile(file,'utf8'));}catch{return null;}};
const read=reader(), config=await readJson(path.join(root,'src/config/civic/cities.json'));
const data=path.join(root,'public/data'),output=path.join(data,'civic');
const up=await readJson(path.join(data,'up_ahead.json'));
const upRows=[...(up?.items||[]),...(up?.pendingItems||[])];
const events=upRows.filter(r=>r.category==='events'||r.category==='sports');
const counts={};
await fs.mkdir(output,{recursive:true});
try{for(const city of config.cities){
 const old=await readJson(path.join(output,city.id+'.json')),local=await readJson(path.join(data,'travel-local-'+city.id+'.json'));
 const internal=(local?.stories||[]).map(x=>({...x,sourceId:'local-news',firstSeenAt:x.firstSeenAt||local.generatedAt}));
 const legacy=upRows.filter(r=>r.city===city.name&&['alerts','civic','weather_alerts'].includes(r.category)).map(x=>({...x,scope:'city',sourceId:'up-ahead',firstSeenAt:x.observedAt||x.publishedAt||up.fetchedAt}));
 const sources=offline?[]:[...city.sources,...discoverySources(city)];
 const results=await mapLimit(sources,4,s=>collect(s,read,now,browser));
 const health={};
 const docs=[...internal,...legacy];
 for(let i=0;i<sources.length;i++){
  const result=results[i],s=sources[i];
  if(result.status==='fulfilled'){const rows=result.value;docs.push(...rows);health[s.id]={state:rows.length?'available':'empty',documents:rows.length,checkedAt:now};}
  else health[s.id]={state:'unavailable',documents:0,checkedAt:now,message:String(result.reason?.message||result.reason).slice(0,160)};
 }
 const horizon=now-7*86400000;
 const observed=new Map(Object.entries(old?.observations||{}).filter(([,v])=>v.lastSeenAt>=horizon));
 const retired=new Map(Object.entries(old?.retired||{}).filter(([,v])=>v>=horizon));
 for(const d of docs)if(d.retireOccurrenceId)retired.set(d.retireOccurrenceId,now);
 const incoming=docs.filter(d=>!d.retireOccurrenceId&&!d.suppressionReason).flatMap(doc=>{
  const key=doc.occurrenceId||String(doc.url||doc.link)+'|'+String(doc.title||'');
  if(!time(doc.publishedAt)){const prior=observed.get(key);doc={...doc,firstSeenAt:prior?.firstSeenAt||doc.firstSeenAt||now};observed.set(key,{firstSeenAt:doc.firstSeenAt,lastSeenAt:now});}
  return occurrences(doc,city,now,events);
 });
 const items=merge((old?.items||[]).filter(r=>!retired.has(r.sourceOccurrenceId)),incoming.filter(r=>!retired.has(r.sourceOccurrenceId)),now);
 const snapshot={schemaVersion:1,cityId:city.id,city:city.name,fetchedAt:now,items,observations:Object.fromEntries([...observed].sort((a,b)=>b[1].lastSeenAt-a[1].lastSeenAt).slice(0,1000)),retired:Object.fromEntries(retired),sourceStatus:health};
 const file=path.join(output,city.id+'.json');await fs.writeFile(file+'.tmp',JSON.stringify(snapshot,null,2)+'\n');await fs.rename(file+'.tmp',file);
 counts[city.id]={documents:docs.length,items:items.length,sourceCount:sources.length};console.log(city.id,counts[city.id]);
}
}finally{await browser.close();}
const manifest={schemaVersion:1,fetchedAt:now,cities:config.cities.map(c=>({id:c.id,name:c.name,path:c.id+'.json'}))};
await fs.writeFile(path.join(output,'manifest.json.tmp'),JSON.stringify(manifest,null,2)+'\n');await fs.rename(path.join(output,'manifest.json.tmp'),path.join(output,'manifest.json'));
