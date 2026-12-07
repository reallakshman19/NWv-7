import {articleImageCandidates} from '../articlePresentation.js';
import {canonicalNewsUrl} from '../../../services/newsStoryIdentity.js';
const archiveKey='nw.home.newspaper.editions.v1';
export function editionDay(now){const date=new Date(now);return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');}
function safeStory(row,related=true){
  if(!row||typeof row.key!=='string'||typeof row.title!=='string')return null;
  const images=articleImageCandidates(row);
  const story={key:row.key,title:row.title,summary:typeof row.summary==='string'?row.summary.slice(0,1000):typeof row.description==='string'?row.description.slice(0,1000):'',link:canonicalNewsUrl(row.link),imageUrl:images[0]||'',imageAlternatives:images.slice(1),imageSource:typeof row.imageSource==='string'?row.imageSource:undefined,eventId:typeof (row.eventId||row.event_id)==='string'?row.eventId||row.event_id:undefined,imageObservations:(Array.isArray(row.imageObservations)?row.imageObservations:[]).filter(x=>x&&images.includes(x.url)).map(x=>({url:x.url,state:x.state,checkedAt:x.checkedAt})),source:String(row.source||''),section:String(row.section||''),publishedAt:Number.isFinite(row.publishedAt)?row.publishedAt:null};
  if(related)story.relatedCoverage=(Array.isArray(row.relatedCoverage)?row.relatedCoverage:[]).map(x=>safeStory(x,false)).filter(Boolean);
  return story;
}
function safeEdition(edition){
  const zone=name=>(Array.isArray(edition?.[name])?edition[name]:[]).map(x=>safeStory(x)).filter(Boolean);
  return {headlines:zone('headlines'),leads:zone('leads'),briefs:zone('briefs'),enableImages:edition?.enableImages!==false,partial:edition?.partial===true,candidateCount:Number(edition?.candidateCount)||0,distinctCoverageCount:Number(edition?.distinctCoverageCount)||0};
}
export function retainEditions(entries,days,now=Date.now()){
  const cutoff=now-days*86400000;
  return entries.filter(e=>Number.isFinite(e.savedAt)&&e.savedAt>=cutoff&&e.savedAt<=now+300000).sort((a,b)=>b.savedAt-a.savedAt);
}
export function editionSlot(now,schedule){const day=editionDay(now);return schedule==='twice-daily'?day+(new Date(now).getHours()<12?' · Morning':' · Evening'):day;}
export function saveEdition(entries,edition,days,now=Date.now(),schedule='manual'){
  const copy=safeEdition(edition);
  if(!copy.headlines.length&&!copy.leads.length&&!copy.briefs.length)return retainEditions(entries,days,now);
  const day=editionSlot(now,schedule);
  return retainEditions([{day,savedAt:now,edition:copy},...entries.filter(e=>e.day!==day)],days,now);
}
export function readEditions(storage,days,now=Date.now()){
  try{const data=JSON.parse(storage.getItem(archiveKey));return retainEditions((Array.isArray(data)?data:[]).filter(e=>e&&typeof e.day==='string').map(e=>({...e,edition:safeEdition(e.edition)})),days,now);}
  catch{return [];}
}
export function persistEditions(storage,entries){try{storage.setItem(archiveKey,JSON.stringify(entries));return true;}catch{return false;}}
