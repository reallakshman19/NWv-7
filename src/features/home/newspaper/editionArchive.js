import {articleImageCandidates} from '../articlePresentation.js';
import {canonicalNewsUrl} from '../../../services/newsStoryIdentity.js';
const archiveKey='nw.home.newspaper.editions.v1';
export function editionDay(now){const date=new Date(now);return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');}
function safeStory(row,related=true){
  if(!row||typeof row.key!=='string'||typeof row.title!=='string')return null;
  const images=articleImageCandidates(row);
  const story={key:row.key,title:row.title,summary:typeof row.summary==='string'?row.summary.slice(0,1000):typeof row.description==='string'?row.description.slice(0,1000):'',link:canonicalNewsUrl(row.link),imageUrl:images[0]||'',imageAlternatives:images.slice(1),imageSource:typeof row.imageSource==='string'?row.imageSource:undefined,eventId:typeof (row.eventId||row.event_id)==='string'?row.eventId||row.event_id:undefined,imageObservations:(Array.isArray(row.imageObservations)?row.imageObservations:[]).filter(x=>x&&images.includes(x.url)).map(x=>({url:x.url,state:x.state,checkedAt:x.checkedAt})),source:String(row.source||''),section:String(row.section||''),homeSections:Array.isArray(row.homeSections)?row.homeSections.filter(x=>typeof x==='string').slice(0,10):undefined,publishedAt:Number.isFinite(row.publishedAt)?row.publishedAt:null};
  if(related)story.relatedCoverage=(Array.isArray(row.relatedCoverage)?row.relatedCoverage:[]).map(x=>safeStory(x,false)).filter(Boolean);
  return story;
}
function safeEdition(edition){
  const zone=name=>(Array.isArray(edition?.[name])?edition[name]:[]).map(x=>safeStory(x)).filter(Boolean);
  return {headlines:zone('headlines'),leads:zone('leads'),briefs:zone('briefs'),enableImages:edition?.enableImages!==false,editorialRanking:['publisher','classic','chronological'].includes(edition?.editorialRanking)?edition.editorialRanking:'publisher',partial:edition?.partial===true,contentAt:Number.isFinite(edition?.contentAt)&&edition.contentAt>0?edition.contentAt:null,candidateCount:Number(edition?.candidateCount)||0,distinctCoverageCount:Number(edition?.distinctCoverageCount)||0};
}
export function retainEditions(entries,days,now=Date.now()){
  const cutoff=now-days*86400000;
  return entries.filter(e=>Number.isFinite(e.savedAt)&&e.savedAt>=cutoff&&e.savedAt<=now+300000).sort((a,b)=>b.savedAt-a.savedAt);
}
// Keep a complete edition for each slot; a later explicit partial save is a
// separate reading copy, never a replacement for the complete edition.
const PARTIAL_SUFFIX=' · Partial';
function preferEntry(previous,incoming){
  if(!previous)return incoming;
  const a=previous.edition?.contentAt,b=incoming.edition?.contentAt;
  if(Number.isFinite(a)&&a>0&&Number.isFinite(b)&&b>0&&a!==b)return b>a?incoming:previous;
  return incoming.savedAt>=previous.savedAt?incoming:previous;
}
export function mergeEditionEntries(a,b,days=30,now=Date.now()){
  const slots=new Map();
  for(const entry of retainEditions([...(Array.isArray(a)?a:[]),...(Array.isArray(b)?b:[])].filter(e=>e&&typeof e.day==='string'),days,now)){
    const day=entry.day.endsWith(PARTIAL_SUFFIX)?entry.day.slice(0,-PARTIAL_SUFFIX.length):entry.day;
    const slot=slots.get(day)||{};
    const kind=entry.edition?.partial===true?'partial':'complete';
    slot[kind]=preferEntry(slot[kind],entry);slots.set(day,slot);
  }
  const result=[];
  for(const [day,{complete,partial}] of slots){
    if(complete){result.push({...complete,day});if(partial&&partial.savedAt>complete.savedAt)result.push({...partial,day:day+PARTIAL_SUFFIX});}
    else if(partial)result.push({...partial,day});
  }
  return retainEditions(result,days,now);
}
export function editionSlot(now,schedule){const day=editionDay(now);return schedule==='twice-daily'?day+(new Date(now).getHours()<12?' · Morning':' · Evening'):day;}
export function saveEdition(entries,edition,days,now=Date.now(),schedule='manual'){
  const copy=safeEdition(edition);
  if(!copy.headlines.length&&!copy.leads.length&&!copy.briefs.length)return retainEditions(entries,days,now);
  const day=editionSlot(now,schedule);
  return mergeEditionEntries(entries,[{day,savedAt:now,edition:copy}],days,now);
}
export function readEditions(storage,days,now=Date.now()){
  try{const data=JSON.parse(storage.getItem(archiveKey));return retainEditions((Array.isArray(data)?data:[]).filter(e=>e&&typeof e.day==='string').map(e=>({...e,edition:safeEdition(e.edition)})),days,now);}
  catch{return [];}
}
export function persistEditions(storage,entries){try{storage.setItem(archiveKey,JSON.stringify(entries));return true;}catch{return false;}}
