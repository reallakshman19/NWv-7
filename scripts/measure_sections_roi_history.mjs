// ROI-E: retrospective committed-data availability, not served uptime.
// No fabricated observations: each sample selects the Git revision that
// existed by that instant, and evaluates actual publisher dates.
import {execFileSync} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {isAuthorityStoryUsable,isSectionPublicationCurrent} from '../src/adapters/sectionsSnapshotAuthority.js';
const path='public/newsdata/sections_latest.json';
const lanes=['topStories','world'];
const ref=process.env.ROI_HISTORY_REF||'HEAD';
const interval=15*60000;
const end=Math.floor(Date.now()/interval)*interval;
const start=end-7*86400000;
const git=args=>execFileSync('git',args,{maxBuffer:20e6});
const history=git(['log','--first-parent','--format=%H%x09%ct',ref,'--',path]).toString().trim().split('\n').filter(Boolean).map(line=>{
 const [revision,seconds]=line.split('\t');
 return {revision,committedAt:Number(seconds)*1000};
}).filter(r=>Number.isFinite(r.committedAt)&&r.committedAt<=end).sort((a,b)=>a.committedAt-b.committedAt);
const cache=new Map();
function packet(revision){
 if(!cache.has(revision)){
   const bytes=git(['show',revision+':'+path]);
   cache.set(revision,{data:JSON.parse(bytes),sha256:createHash('sha256').update(bytes).digest('hex')});
 }
 return cache.get(revision);
}
const samples=[];
let cursor=-1;
for(let t=start;t<end;t+=interval){
 while(cursor+1<history.length&&history[cursor+1].committedAt<=t)cursor++;
 if(cursor<0){samples.push({at:t,observed:false});continue;}
 try{
   const row=history[cursor],{data,sha256}=packet(row.revision);
   const eligible=Object.fromEntries(lanes.map(l=>[l,[1,2].includes(Number(data.schemaVersion))&&isSectionPublicationCurrent(data,l,t)&&data.sectionPublication?.[l]?.status!=='retained'&&Array.isArray(data.sections?.[l])?data.sections[l].filter(x=>isAuthorityStoryUsable(x,l,t)).length:0]));
   samples.push({at:t,observed:true,committedAt:row.committedAt,sha256,eligible,available:lanes.every(l=>eligible[l]>0)});
 }catch(error){samples.push({at:t,observed:false,error:String(error).slice(0,200)});}
}
const observed=samples.filter(x=>x.observed);
const summary={basis:'Retrospective committed-data freshness; not deployed content, browser uptime, or counterfactual candidate reliability',ref,start,end,intervalMinutes:15,expected:672,observed:observed.length,unknown:samples.length-observed.length,distinctRevisions:cache.size,topAvailable:observed.filter(x=>x.eligible.topStories>0).length,worldAvailable:observed.filter(x=>x.eligible.world>0).length,bothAvailable:observed.filter(x=>x.available).length};
summary.bothRate=summary.observed?summary.bothAvailable/summary.observed:null;
const folder='artifacts/sections-roi-history';
await mkdir(folder,{recursive:true});
await writeFile(folder+'/results.json',JSON.stringify({summary,samples},null,2));
console.log('ROI-E '+JSON.stringify(summary));
