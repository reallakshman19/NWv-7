// Catch-up only: existing producer owns all content validation.
import {readFileSync,appendFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const read=path=>{try{return JSON.parse(readFileSync(path,'utf8'));}catch{return null;}};
export function insightRefreshDue({native,reader,sections,policy,event,now=Date.now()}){
 if(event!=='workflow_run')return {collect:true,reason:'direct_attempt'};
 const spec=policy.producers.find(p=>p.workflow==='insight_refresh.yml');
 const valid=t=>Number.isFinite(t)&&t>0&&t<=now+policy.clockSkewMinutes*60000;
 if(!valid(native?.fetchedAt)||!Array.isArray(native.stories)||!native.stories.length)return {collect:true,reason:'native_missing'};
 if(!valid(reader?.referenceMs)||!valid(reader?.rankedAt)||!reader.stories?.length)return {collect:true,reason:'reader_missing'};
 if(valid(sections?.fetchedAt)&&sections.fetchedAt>reader.rankedAt)return {collect:true,reason:'new_sections_rank'};
 if(now-Math.min(native.fetchedAt,reader.referenceMs)>=spec.intervalMinutes*60000)return {collect:true,reason:'overdue'};
 return {collect:false,reason:'recent_publication'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const result=insightRefreshDue({native:read('public/newsdata/insight_latest.json'),reader:read('public/newsdata/insight_story_first/manifest.json'),sections:read('public/newsdata/sections_latest.json'),policy:read('config/dataset_recovery.json'),event:process.env.GITHUB_EVENT_NAME});
 console.log(JSON.stringify(result));
 if(process.env.GITHUB_OUTPUT)appendFileSync(process.env.GITHUB_OUTPUT,'collect='+result.collect+'\n');
}
