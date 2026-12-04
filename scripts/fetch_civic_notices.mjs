import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {occurrences,merge,time} from './civic/core.mjs';
import {reader,collect,discoverySources,mapLimit} from './civic/acquisition.mjs';
import {browserReader} from './civic/adapters.mjs';
import {eventSources,joinDocuments,enrichDocuments,sourceDue,sourceResult} from './civic/discovery.mjs';
const browser=browserReader();
const root=fileURLToPath(new URL('../',import.meta.url));
const now=Date.now(), offline=process.argv.includes('--offline');
const readJson=async file=>{try{return JSON.parse(await fs.readFile(file,'utf8'));}catch{return null;}};
const read=reader(), config=await readJson(path.join(root,'src/config/civic/cities.json'));
const data=path.join(root,'public/data'),output=process.env.CIVIC_OUTPUT_DIR||path.join(data,'civic');
const up=await readJson(path.join(data,'up_ahead.json'));
const upRows=[...(up?.items||[]),...(up?.pendingItems||[])];
const events=upRows.filter(r=>r.category==='events'||r.category==='sports');
const counts={};
await fs.mkdir(output,{recursive:true});
try{for(const city of config.cities){
 const old=await readJson(path.join(output,city.id+'.json')),local=await readJson(path.join(data,'travel-local-'+city.id+'.json'));
 const internal=(local?.stories||[]).map(x=>({...x,sourceId:'local-news',firstSeenAt:x.firstSeenAt||local.generatedAt}));
 const legacy=upRows.filter(r=>r.city===city.name&&['alerts','civic','weather_alerts'].includes(r.category)).map(x=>({...x,scope:x.sourceAuthority==='official'?'city':undefined,sourceId:'up-ahead',firstSeenAt:x.observedAt||x.publishedAt||up.fetchedAt}));
 const allSources=[...city.sources,...discoverySources(city),...eventSources(city,events,now)];
 const health=Object.fromEntries(Object.entries(old?.sourceStatus||{}).filter(([id])=>allSources.some(s=>s.id===id)));
 const sources=offline?[]:allSources.filter(s=>sourceDue(s,health[s.id],now));
 const results=await mapLimit(sources,4,s=>collect({...s,timezone:city.timezone},read,now,browser));
 let docs=[...internal,...legacy];
 for(let i=0;i<sources.length;i++){
  const result=results[i],s=sources[i];
  health[s.id]=sourceResult(health[s.id],result,now);
  if(result.status==='fulfilled')docs.push(...result.value);
 }
 docs=joinDocuments(docs,city);
 if(!offline)docs=await enrichDocuments(docs,city,read,now);
 const horizon=now-7*86400000;
 const observed=new Map(Object.entries(old?.observations||{}).filter(([,v])=>v.lastSeenAt>=horizon));
 const retired=new Map(Object.entries(old?.retired||{}).filter(([,v])=>v>=horizon));
 for(const d of docs)if(d.retireOccurrenceId)retired.set(d.retireOccurrenceId,now);
 // Preserve resolved identities through the original occurrence's lifetime.
 for(const oldRow of old?.items||[])if(oldRow.status==='resolved')retired.set('resolved:'+oldRow.id,oldRow.publishedAt||oldRow.firstSeenAt);
 const incoming=docs.filter(d=>!d.retireOccurrenceId&&!d.suppressionReason).flatMap(doc=>{
  const key=doc.occurrenceId||String(doc.url||doc.link)+'|'+String(doc.title||'');
  if(!time(doc.publishedAt)){const prior=observed.get(key);doc={...doc,firstSeenAt:prior?.firstSeenAt||doc.firstSeenAt||now};observed.set(key,{firstSeenAt:doc.firstSeenAt,lastSeenAt:now});}
  return occurrences(doc,city,now,events);
 });
 for(const resolved of incoming.filter(r=>r.status==='resolved')){
  const key='resolved:'+resolved.id;
  // Use the announcement's own time. Replaying the same cancellation must
  // not move the cutoff beyond a later real update from that source.
  retired.set(key,Math.max(retired.get(key)||0,resolved.publishedAt||resolved.firstSeenAt));
 }
 const usable=incoming.filter(r=>!retired.has(r.sourceOccurrenceId)&&(r.status==='resolved'||!retired.has('resolved:'+r.id)||r.publishedAt>retired.get('resolved:'+r.id)));
 const items=merge((old?.items||[]).filter(r=>!retired.has(r.sourceOccurrenceId)),usable,now);
 const snapshot={schemaVersion:1,cityId:city.id,city:city.name,fetchedAt:now,items,observations:Object.fromEntries([...observed].sort((a,b)=>b[1].lastSeenAt-a[1].lastSeenAt).slice(0,1000)),retired:Object.fromEntries(retired),sourceStatus:health};
 const file=path.join(output,city.id+'.json');await fs.writeFile(file+'.tmp',JSON.stringify(snapshot,null,2)+'\n');await fs.rename(file+'.tmp',file);
 counts[city.id]={documents:docs.length,items:items.length,sourceCount:sources.length};console.log(city.id,counts[city.id]);
 if(process.env.CIVIC_PRINT_NOTICES==='1')for(const item of items)console.log('NOTICE',city.id,item.kind,item.title,JSON.stringify(item.impactWindows.map(w=>({startAt:w.startAt,endAt:w.endAt,precision:w.precision,areas:w.areas}))));
 if(process.env.CIVIC_PRINT_SNAPSHOT==='1')console.log('CIVIC_SNAPSHOT '+JSON.stringify(snapshot));
}
}finally{await browser.close();}
const manifest={schemaVersion:1,fetchedAt:now,cities:config.cities.map(c=>({id:c.id,name:c.name,path:c.id+'.json'}))};
await fs.writeFile(path.join(output,'manifest.json.tmp'),JSON.stringify(manifest,null,2)+'\n');await fs.rename(path.join(output,'manifest.json.tmp'),path.join(output,'manifest.json'));
