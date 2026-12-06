import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {occurrences,merge,time} from './civic/core.mjs';
import {civicUpdateRecords} from '../src/features/civic/civicPlannerLinks.js';
import {retirement,notRetired} from './civic/lifecycle.mjs';
import {reader,collect,discoverySources,mapLimit} from './civic/acquisition.mjs';
import {publishCities} from './civic/publish.mjs';
import {browserReader} from './civic/adapters.mjs';
import {createCivicDecisionAudit,publicDocumentDigest} from './civic/decisionAudit.mjs';
import {eventSources,joinDocuments,enrichDocuments,sourceDue,sourceResult,sourceIntervalMinutes} from './civic/discovery.mjs';
const browser=browserReader();
const root=fileURLToPath(new URL('../',import.meta.url));
const now=Date.now(), offline=process.argv.includes('--offline');
const readJson=async file=>{try{return JSON.parse(await fs.readFile(file,'utf8'));}catch{return null;}};
const read=reader(), config=await readJson(path.join(root,'src/config/civic/cities.json'));
const data=path.join(root,'public/data'),output=process.env.CIVIC_OUTPUT_DIR||path.join(data,'civic');
const up=await readJson(path.join(data,'up_ahead.json'));
const upRows=[...(up?.items||[]),...(up?.pendingItems||[])];
const events=upRows.filter(r=>r.category==='events'||r.category==='sports');
try{
 await publishCities({cities:config.cities,output,now,collectCity:async(city,old)=>{
 const local=await readJson(path.join(data,'travel-local-'+city.id+'.json'));
 const internal=(local?.stories||[]).map(x=>({...x,sourceId:'local-news',firstSeenAt:x.firstSeenAt||local.generatedAt}));
 const legacy=upRows.filter(r=>r.city===city.name&&['alerts','civic','weather_alerts'].includes(r.category)).map(x=>({...x,scope:x.sourceAuthority==='official'?'city':undefined,sourceId:'up-ahead',firstSeenAt:x.observedAt||x.publishedAt||up.fetchedAt}));
 const allSources=[...city.sources,...discoverySources(city),...eventSources(city,events,now)];
 const health=Object.fromEntries(allSources.map(s=>{
  const prior=old?.sourceStatus?.[s.id];
  return [s.id,{state:'unchecked',...prior,name:s.name||s.id,refreshMinutes:s.refreshMinutes}];
 }));
 const sources=offline?[]:allSources.filter(s=>sourceDue(s,health[s.id],now));
 const acquisitionStarted=Date.now();
 const results=await mapLimit(sources,4,s=>collect({...s,timezone:city.timezone},read,now,browser));
 const acquisitionMs=Date.now()-acquisitionStarted;
 let docs=[...internal,...legacy];
 for(let i=0;i<sources.length;i++){
  const result=results[i],s=sources[i];
  health[s.id]={...health[s.id],...sourceResult(health[s.id],result,now)};
  if(result.status==='fulfilled')docs.push(...result.value);
 }
 const audit=createCivicDecisionAudit();
 const rawDocuments=docs.length;
 const processingStarted=Date.now();
 for(const source of allSources){const status=health[source.id];if(status?.checkedAt)status.nextExpectedAt=status.checkedAt+sourceIntervalMinutes(source,status)*60000;}
 docs=joinDocuments(docs,city,(doc,reason,target)=>audit.add('join',doc,reason==='missing_title_or_url'?'REJECTED':reason==='same_publisher_join'?'MERGED':'RECOGNIZED',reason,target?[publicDocumentDigest(target)]:[]));
 const joinedDocuments=docs.length;
 if(!offline)docs=await enrichDocuments(docs,city,read,now,(doc,next)=>audit.add('enrichment',doc,'RECOGNIZED','publisher_enrichment',[publicDocumentDigest(next)]));
 const suppressedDocuments=docs.filter(d=>d.retireOccurrenceId||d.suppressionReason).length;
 let documentsWithoutOccurrences=0;
 const horizon=now-7*86400000;
 const observed=new Map(Object.entries(old?.observations||{}).filter(([,v])=>v.lastSeenAt>=horizon));
 const retired=retirement(old?.items||[],old?.retired,now);
 for(const d of docs){
  if(d.retireOccurrenceId){retired.set(d.retireOccurrenceId,now);audit.add('recognition',d,'RETIRED','retirement_directive');}
  else if(d.suppressionReason)audit.add('recognition',d,'SUPPRESSED','producer_suppression');
 }
 const incoming=docs.filter(d=>!d.retireOccurrenceId&&!d.suppressionReason).flatMap(doc=>{
  const key=doc.occurrenceId||String(doc.url||doc.link)+'|'+String(doc.title||'');
  if(!time(doc.publishedAt)){const prior=observed.get(key);doc={...doc,firstSeenAt:prior?.firstSeenAt||doc.firstSeenAt||now};observed.set(key,{firstSeenAt:doc.firstSeenAt,lastSeenAt:now});}
  const rows=occurrences(doc,city,now,events,(reason,outputs)=>audit.add('recognition',doc,outputs.length?'RECOGNIZED':'REJECTED',reason,outputs,{outputCount:outputs.length}));
  if(!rows.length)documentsWithoutOccurrences++;
  return rows;
 });
 // Reconcile first so an amendment published on another URL retires the
 // matched occurrence and its known aliases, not just the amendment URL.
 const eligible=incoming.filter(r=>{const keep=notRetired(r,retired);if(!keep)audit.add('merge',r.id,'RETIRED','retired_occurrence');return keep;});
 const mergeDecisions=[];
 const items=merge((old?.items||[]).filter(r=>!retired.has(r.sourceOccurrenceId)),eligible,now,(id,reason,target)=>{if(mergeDecisions.length<120)mergeDecisions.push({id,reason,target});else audit.omit('merge');});
 const publishedIds=new Set(items.map(r=>r.id));
 for(const {id,reason,target} of mergeDecisions)audit.add('merge',id,publishedIds.has(target)?reason==='merged_into_notice'?'MERGED':'RECOGNIZED':'NOT_PUBLISHED',publishedIds.has(target)?reason:'merged_output_expired',[target],{visibleCount:publishedIds.has(target)?1:0});
 const runReceipt={schemaVersion:1,runId:'civic-'+city.id+'-'+now,observedAt:now,offline,decisionAudit:audit.snapshot(),expectedCount:allSources.length,checkedCount:sources.length,successfulCount:results.filter(r=>r.status==='fulfilled').length,failedCount:results.filter(r=>r.status==='rejected').length,skippedCount:allSources.length-sources.length,inputCount:rawDocuments,normalizedCount:joinedDocuments,suppressedCount:suppressedDocuments,rejectedCount:documentsWithoutOccurrences,outputCount:incoming.length,visibleCount:items.length,acquisitionMs,processingMs:Date.now()-processingStarted};
 const snapshot={schemaVersion:1,cityId:city.id,city:city.name,fetchedAt:now,runReceipt,items,plannerUpdates:civicUpdateRecords(old?.plannerUpdates,[...(old?.items||[]),...items],city,now),observations:Object.fromEntries([...observed].sort((a,b)=>b[1].lastSeenAt-a[1].lastSeenAt).slice(0,1000)),retired:Object.fromEntries(retirement(items,Object.fromEntries(retired),now)),sourceStatus:health};
 console.log(city.id,{documents:docs.length,items:items.length,sourceCount:sources.length});
 if(process.env.CIVIC_PRINT_NOTICES==='1')for(const item of items)console.log('NOTICE',city.id,item.kind,item.title,JSON.stringify(item.impactWindows.map(w=>({startAt:w.startAt,endAt:w.endAt,precision:w.precision,areas:w.areas}))));
 if(process.env.CIVIC_PRINT_SNAPSHOT==='1')console.log('CIVIC_SNAPSHOT '+JSON.stringify(snapshot));
 return snapshot;
 },onError:(city,error)=>console.error('Civic publication unchanged:',city,error.message)});
}finally{await browser.close();}
