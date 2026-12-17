import {occurrenceLink,upAheadTimeMs,upAheadEventDayKey} from './upAheadLifecycle.js';

// Presentation only: these links are not aliases, merges, planner rows, or
// extra feed entries. No similarity match on headline or calendar listing ID.
const EVENT_CATEGORIES=new Set(['event','events','sports']);
const key=value=>typeof value==='string'?value.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu,' '):'';
const opaque=value=>typeof value==='string'?value.trim():'';
const allowedDay=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/u.test(value)&&
 Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
const excludedStatus=/\b(?:cancelled|canceled|postponed|rescheduled|retired|superseded)\b/iu;

export function safeUpAheadListingHref(value){
 try{
  const url=new URL(value);
  return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&
    /^(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$/iu.test(url.hostname)&&
    !/\.(?:local|internal|localhost)$/iu.test(url.hostname)?url.href:null;
 }catch{return null;}
}

function eventScope(item){
 if(!EVENT_CATEGORIES.has(item?.category)||item.reviewGroupStatus||item.displayEligible===false||item.suppressionReason||
  item.lifecycle?.isVisible===false||item.lifecycle?.isActionValid===false||
  [item.status,item.eventStatus].some(value=>excludedStatus.test(value??''))||/^(?:cancelled|canceled|postponed|rescheduled)\b/iu.test(item.title??''))return null;
 const day=item.eventDateKey,city=key(item.city||item.locationCanonical),venue=key(item.venue||item.venueName);
 const href=safeUpAheadListingHref(item.link||item.url);
 if(!allowedDay(day)||!city||!venue||!href)return null;
 // Explicitly stamped clocks only. Publication time, all-day and range
 // sentinels cannot become a session clock.
 const start=item.datePrecision==='time'&&(
    Number.isFinite(item.eventStartAt)||/T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:\d{2})$/u.test(item.eventStartAt??''))?
    upAheadTimeMs(item.eventStartAt):0;
 if(!start&&item.datePrecision!=='day'||start&&upAheadEventDayKey(start,item)!==day)return null;
 return {day,city,venue,start,href,canonical:occurrenceLink(href),
  official:item.sourceAuthority==='official',occurrenceId:opaque(item.occurrenceId),
  sessionId:opaque(item.sessionId),organizer:key(item.organizerName||item.organizer),title:key(item.title)};
}

function compare(a,b){
 if(a.canonical===b.canonical||a.city!==b.city||a.venue!==b.venue||a.day!==b.day||
  a.start!==b.start||a.sessionId!==b.sessionId)return null;
 if(a.occurrenceId&&b.occurrenceId&&a.occurrenceId!==b.occurrenceId)return null;
 // Don't let known conflicting organizer names be overruled by a copied ID.
 if(a.organizer&&b.organizer&&a.organizer!==b.organizer)return null;
 if(a.occurrenceId&&a.occurrenceId===b.occurrenceId&&(a.official||b.official))
  return 'Same official occurrence, date and venue';
 if(a.start&&a.organizer&&a.organizer===b.organizer&&a.title&&a.title===b.title)
  return 'Same organizer, listed start time and venue';
 return null;
}

export function upAheadRelatedListingIndex(items){
 const out=new Map(),buckets=new Map();
 if(!Array.isArray(items))return out;
 for(const item of items.slice(0,500)){
  const scope=eventScope(item);
  if(!scope)continue;
  const slot=JSON.stringify([scope.city,scope.venue,scope.day,scope.start,scope.sessionId]);
  if(!buckets.has(slot))buckets.set(slot,[]);
  buckets.get(slot).push({item,scope});
 }
 const add=(a,b,reason)=>{
  if(!out.has(a.item))out.set(a.item,[]);
  const list=out.get(a.item);
  if(list.length<4&&!list.some(r=>r.canonical===b.scope.canonical))
   list.push({listing:b.item,href:b.scope.href,canonical:b.scope.canonical,reason});
 };
 for(const group of buckets.values())for(const [i,a] of group.entries())for(const b of group.slice(i+1)){
  const reason=compare(a.scope,b.scope);
  if(reason){add(a,b,reason);add(b,a,reason);}
 }
 return out;
}
