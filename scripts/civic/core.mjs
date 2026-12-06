import { createHash } from 'node:crypto';
import {notifyDecision} from './decisionAudit.mjs';
import {lifecycleIntent,stamp,identities} from './lifecycle.mjs';
import {scheduleText,clockRanges,partialClocks} from './schedule.mjs';
export const normalize = s => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[\u064b-\u065f\u0670]/gu,'').replace(/[أإآ]/gu,'ا').replace(/\s+/gu,' ').trim();
const rules = [
 ['road', /\b(?:roads?|streets?|junctions?|lanes?|highways?|traffic|vehicle movement)\b.{0,100}\b(?:clos(?:e|ed|es|ure|ures|ing)|diver(?:t|ted|sion|sions)|restrict(?:ed|ion|ions)|ban(?:ned|s)?|block(?:ed|age)|suspend(?:ed|s|ension))\b|\b(?:clos(?:ure|ures|ed)|diversions?|restrictions?)\b.{0,65}\b(?:roads?|traffic|street|junction|lanes?)\b|(?:اغلاق|غلق|تحويلات|قيود).{0,35}(?:الطرق|الطريق|مرور|الحركة المرورية)|போக்குவரத்து\s*(?:மாற்றம்|தடை|மாற்றங்கள்)|சாலை\s*(?:மூடல்|மூடப்படும்)/iu],
 ['power', /\b(?:power|electricity|electric supply)\b.{0,65}\b(?:cuts?|outages?|shutdowns?|interrupt(?:ed|ions?)|suspend(?:ed|s|ension))\b|انقطاع\s*(?:التيار|الكهرباء)|மின்தடை|பவர்\s*கட்|மின்\s*விநியோகம்.{0,25}தடை/iu],
 ['water', /\bwater\b.{0,65}\b(?:cuts?|outages?|shutdowns?|interrupt(?:ed|ions?)|suspend(?:ed|s|ension)|disrupt(?:ed|ions?))\b|انقطاع\s*المياه|குடிநீர்.{0,35}(?:தடை|நிறுத்தம்)/iu],
 ['health', /\b(?:boil[\s-]+water|unsafe drinking water|water contamination)\b|تلوث\s*المياه/iu],
 ['transport', /\b(?:metro|bus(?:es)?|trains?|rail(?:way)?|airport|flights?)\b.{0,60}\b(?:cancel(?:led|ed|lation|lations)|suspend(?:ed|s|ension)|disrupt(?:ed|ions?)|clos(?:ed|ures?)|divert(?:ed|s))\b|(?:تعليق|الغاء).{0,30}(?:الرحلات|النقل)|ரயில்.{0,30}ரத்து/iu],
 ['weather', /\b(?:cyclone|flood|storm|heavy rain|dust storm|sea state|weather)\b.{0,55}\b(?:warning|alert|advisory)\b|\b(?:warning|alert|advisory)\b.{0,55}\b(?:cyclone|flood|storm|rain|weather|sea state)\b|تحذير.{0,30}(?:امطار|طقس|رياح)|மழை.{0,30}எச்சரிக்கை/iu],
 ['education', /\b(?:schools?|colleges?|classes|exams?)\b.{0,45}\b(?:clos(?:ed|ures?)|suspend(?:ed|s|ension)|postpon(?:ed|ement)|cancel(?:led|ed|lation))\b|تعليق\s*الدراسة|பள்ளி\s*விடுமுறை/iu],
 ['safety', /\b(?:evacuation order|public safety advisory|public safety warning|residents advised to evacuate)\b|امر\s*اخلاء/iu],
 ['municipal', /\b(?:waste collection|municipal services?|government offices?|public services?)\b.{0,55}\b(?:suspend(?:ed|s|ension)|interrupt(?:ed|ions?)|clos(?:ed|ures?)|disrupt(?:ed|ions?))\b/iu]
];
export function classify(title,body='') {
 const t=normalize(title), b=normalize(body);
 if(/\b(?:proposed|proposal|simulation|mock drill)\b/.test(t)&&!/\b(?:announced|effective|scheduled)\b/.test(t)) return [];
 return rules.filter(([,r])=>r.test(t)||r.test(b)).map(([k])=>k);
}
export function time(v) { if(v==null||v==='')return null;const n=typeof v==='number'?v:Date.parse(v);return Number.isFinite(n)&&n>0?n:null; }
function parts(ms,tz) {return Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(ms).map(x=>[x.type,x.value]));}
export function dateKey(ms,tz){const p=parts(ms,tz);return p.year+'-'+p.month+'-'+p.day;}
function offsetDay(k,n){return new Date(Date.parse(k+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);}
export function midnight(k,tz){const target=Date.parse(k+'T00:00:00Z');if(!Number.isFinite(target)||new Date(target).toISOString().slice(0,10)!==k)return null;let t=target;for(let i=0;i<3;i++){const p=parts(t,tz);t+=target-Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second);}return t;}
export function dates(text,ref,tz){
 const t=normalize(scheduleText(text)), k=dateKey(ref,tz), out=[], months='january february march april may june july august september october november december'.split(' ');
 const add=(y,m,d)=>{const key=[String(y).padStart(4,'0'),String(m).padStart(2,'0'),String(d).padStart(2,'0')].join('-');if(midnight(key,tz)!=null&&!out.includes(key))out.push(key);};
 for(const m of t.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g))add(+m[1],+m[2],+m[3]);
 for(const m of t.matchAll(/\b(?:(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,9})|([a-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?)(?:[,\s]+(\d{4}))?\b/g)){
  const w=m[2]||m[3], month=months.findIndex(x=>x===w||x.slice(0,3)===w)+1;if(month)add(+(m[5]||k.slice(0,4)),month,+(m[1]||m[4]));
 }
 if(!out.length){if(/\btomorrow\b|غدا|நாளை/u.test(t))out.push(offsetDay(k,1));else if(/\btoday\b|اليوم|இன்று/u.test(t))out.push(k);else{const ds=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];const i=ds.findIndex(d=>new RegExp('\\b'+d+'\\b').test(t));if(i>=0)out.push(offsetDay(k,(i-new Date(k+'T00:00:00Z').getUTCDay()+7)%7));}}
 return out.sort();
}
function cleanSegmentPrefix(before){
 const boundary=/[;!?\n]|(?<!\d)\.|\.(?!\d)/gu;
 return (before.split(boundary).at(-1)||'').replace(/^.*?according to[^,]{1,100},\s*/iu,'').trim();
}
export function impactWindows(text,keys,tz,aliases=[]){
 if(!keys.length)return [];
 const start=midnight(keys[0],tz),end=midnight(offsetDay(keys.at(-1),1),tz);
 if(start==null||end==null||end<=start)return [];
 const normalized=scheduleText(text);
 const rows=clockRanges(text);
 // Multiple distinct dates cannot safely share a single clock range.
 if(keys.length>1)return keys.map(key=>({startAt:midnight(key,tz),endAt:midnight(offsetDay(key,1),tz),precision:'day',label:key})).filter(w=>w.endAt>w.startAt);
 if(!rows.length)return [{startAt:start,endAt:end,precision:'day',label:keys[0]}];
 return rows.map((r,i)=>{
  const previous=rows[i-1],next=rows[i+1];
  const before=normalized.slice(Math.max(previous?previous.index+previous.label.length:0,r.index-300),r.index);
  const after=normalized.slice(r.index+r.label.length,Math.min(next?next.index:normalized.length,r.index+r.label.length+160));
  const boundaries=/[;!?\n]|(?<!\d)\.|\.(?!\d)/gu;
  const prefix=cleanSegmentPrefix(before);
  const tail=after.split(boundaries)[0]||'';
  const segment=(prefix+' '+r.label+' '+(/^\s*(?:for|on|between|along|at)\b/.test(tail)?tail:'')).trim();
  return {startAt:start+r.start*60000,endAt:start+r.end*60000,precision:'time',label:r.label,areas:aliases.filter(p=>hasPlace(segment,p)),segment:segment.trim().slice(0,240)};
 });
}


/** A notice can mention another outage (for example yesterday's maintenance)
 * alongside today's schedule. Bind clock ranges only to their dated clause or
 * the most recent unambiguous date heading, never to a different title date. */
export function scheduleForNotice(title,body,keys,ref,tz,aliases=[]){
 if(!keys.length)return [];
 const clauses=String(body||'').split(/\n+|(?<=[.!?])\s+(?=[\p{Lu}])/gu);
 const fragments=new Map(keys.map(key=>[key,[]]));
 let active=keys.length===1?keys[0]:null, diverged=keys.length>1;
 for(const clause of clauses){
  const local=dates(clause,ref,tz);
  if(local.length){
   if(local.length!==1||!fragments.has(local[0]))diverged=true;
   active=local.length===1&&fragments.has(local[0])?local[0]:null;
  }
  if(active)fragments.get(active).push(clause);
 }
 if(!diverged)return impactWindows(title+'\n'+body,keys,tz,aliases);
 return keys.flatMap(key=>{
  const fragment=fragments.get(key).join('\n');
  return impactWindows(fragment,[key],tz,aliases);
 });
}

function hasPlace(text,p){const v=normalize(p), t=normalize(text);return /[^\x00-\x7f]/.test(v)?t.includes(v):new RegExp('(^|[^a-z0-9])'+v.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g,'\\$&')+'(?=$|[^a-z0-9])','i').test(t);}
function tokens(s){return new Set(normalize(s).match(/[\p{L}\p{N}]{3,}/gu)||[]);}
function overlap(a,b){const x=tokens(a),y=tokens(b);return [...x].filter(w=>y.has(w)).length/Math.max(1,Math.min(x.size,y.size));}
function eventMatch(eventTitle,noticeTitle,city){
 const common=new Set(['experience','discover','annual','international','world','championship','festival','event','race','sports','competition','the',...tokens(city.name),...tokens(city.country==='OM'?'Oman':city.country==='IN'?'India':'')]);
 const distinctive=[...tokens(eventTitle)].filter(w=>!common.has(w));
 const notice=tokens(noticeTitle);
 return distinctive.length>0&&distinctive.some(w=>w.length>=5&&notice.has(w))&&distinctive.filter(w=>notice.has(w)).length/distinctive.length>=0.5;
}
export function link(s){try{const u=new URL(s);if(!['http:','https:'].includes(u.protocol)||u.username||u.password)return null;u.hash='';for(const key of [...u.searchParams.keys()])if(/^utm_|^(?:oc|gclid|fbclid)$/i.test(key))u.searchParams.delete(key);return u.href;}catch{return null;}}
export function headlineKey(title,source=''){
 let t=normalize(title);
 const suffix=normalize(source);
 if(suffix&&t.endsWith(' - '+suffix))t=t.slice(0,-suffix.length-3);
 return t.replace(/[^\p{L}\p{N}]+/gu,' ').trim();
}
function relevantKinds(title,body,city,scope,kinds){
 if(!/[;|]/.test(title))return kinds;
 // A compound regional headline can describe a warning elsewhere and ordinary
 // conditions in the selected city. Associate each impact with its own clause.
 const titleParts=title.split(/[;|]/),local=part=>city.aliases.some(p=>hasPlace(part,p));
 const bodyParts=body.split(/(?<=[.!?])\s+|[\n;]/u);
 return kinds.filter(kind=>titleParts.some(p=>local(p)&&classify(p).includes(kind))||
 bodyParts.some(p=>local(p)&&classify(p).includes(kind)&&!titleParts.some(t=>!local(t)&&classify(t).includes(kind)))||
 !titleParts.some(p=>classify(p).includes(kind)));
}
export function occurrences(doc,city,now,events=[],observe){
 const reject=reason=>{notifyDecision(observe,reason);return [];};
 const title=String(doc.title||'').trim(), body=String(doc.body||doc.summary||doc.description||'').trim(), url=link(doc.url||doc.link);
 if(!title||!url)return reject('missing_title_or_url');
 const pub=time(doc.publishedAt), seen=time(doc.firstSeenAt)||time(doc.observedAt)||now, ref=pub||seen;
 if(ref>now+300000||ref<now-7*86400000)return reject('outside_observation_window');
 const text=title+' '+body, areas=city.aliases.filter(p=>hasPlace(text,p));
 const localAreas=(doc.affectedLocations||[]).filter(p=>city.aliases.some(a=>hasPlace(p,a)));
 if(!areas.length&&!localAreas.length&&doc.scope!=='city')return reject('outside_city_scope');
 areas.push(...localAreas);
 const statusText=normalize(title);
 const intent=lifecycleIntent(statusText);
 let kinds=doc.structured&&doc.category==='weather_alerts'?['weather']:classify(title,body);
 if((intent==='resolved'||intent==='postponed'||intent==='updated')&&!kinds.length){
  if(/\b(?:road|roads|traffic|street|highway|junction)\b|الطرق|الطريق|சாலை/iu.test(statusText))kinds=['road'];
  else if(/\b(?:power|electricity)\b|الكهرباء|மின்சாரம்/iu.test(statusText))kinds=['power'];
  else if(/\bwater\b|المياه/iu.test(statusText))kinds=['water'];
  else if(/\b(?:bus|metro|train|flight)\b/iu.test(statusText))kinds=['transport'];
 }
 kinds=relevantKinds(title,body,city,doc.scope,kinds);
 if(!kinds.length)return reject('no_relevant_civic_kind');
 const titleDates=dates(title,ref,city.timezone),bodyDates=dates(body,ref,city.timezone);
 const keys=titleDates.length?titleDates:bodyDates, start=time(doc.eventStartAt), end=time(doc.eventEndAt);
 const windows=start&&end&&end>start?[{startAt:start,endAt:end,precision:doc.datePrecision||'time',label:'Source schedule'}]:scheduleForNotice(title,body,keys,ref,city.timezone,[...city.aliases,...city.corridors]);
 const revision=time(doc.revisionAt);
 const revisedAt=revision&&revision>=ref&&revision<=now+300000?revision:null;
 const announced=revisedAt||ref;
 // A postponement often mentions only the original date. Do not present
 // that date as the replacement unless the publisher gives a new schedule.
 const replacement=/\b(?:rescheduled|moved|postponed|shifted|revised)\s+(?:from\s+[^;.!?]{1,100}?\s+)?(?:until|to)\s+(?!a later date|further notice)([^;!?\n]+)/iu.exec(text)?.[1];
 const replacementDates=replacement?dates(replacement,announced,city.timezone):[];
 const replacementWindows=replacementDates.length?scheduleForNotice('',replacement,replacementDates,announced,city.timezone,[...city.aliases,...city.corridors]):[];
 const revisedWindows=intent==='resolved'?[]:replacementWindows.length?replacementWindows:intent==='postponed'?[]:windows;
 const status=intent==='resolved'?'resolved':intent==='postponed'&&!revisedWindows.length?'postponed':'notice';
 const related=events.filter(e=>e.city===city.name&&time(e.eventStartAt)&&e.eventStartAt>=ref-(intent?7:1)*86400000&&e.eventStartAt<=now+7*86400000&&eventMatch(e.title,title,city)).sort((a,b)=>overlap(b.title,title)-overlap(a.title,title))[0];
 const expiry=status!=='notice'?announced+24*3600000:revisedWindows.length?Math.max(...revisedWindows.map(w=>w.endAt)):(time(doc.expiryAt)||Math.max(ref+36*3600000,related?Math.min(time(related.eventEndAt)||related.eventStartAt+86400000,ref+7*86400000):0));
 if(expiry<=now)return reject('notice_expired');
 const windowsForKind=kind=>{
  if(!['power','water'].includes(kind))return revisedWindows;
  const unique=new Map();
  for(const window of revisedWindows){
   const key=[window.startAt,window.endAt,window.precision].join('|'),previous=unique.get(key);
   unique.set(key,previous?{...previous,areas:[...new Set([...(previous.areas||[]),...(window.areas||[])])]}:window);
  }
  return [...unique.values()];
 };
 const recognized=kinds.map(kind=>({id:'civic-'+createHash('sha256').update(city.id+'|'+kind+'|'+(doc.occurrenceId||doc.id&&doc.structured&&doc.id||link(doc.documentUrl)||url)).digest('hex').slice(0,24),city:city.name,cityId:city.id,timezone:city.timezone,kind,status,...(intent?{lifecycleIntent:intent,referenceDates:[...new Set([...titleDates,...bodyDates])]}:{}),...(revisedAt?{revisionAt:revisedAt}:{}),sourceOccurrenceId:doc.occurrenceId||(doc.structured?doc.id:null)||null,title,description:body.slice(0,3500),url,source:doc.source||doc.sourceId||new URL(url).hostname,publishedAt:pub,firstSeenAt:seen,lastSeenAt:now,areas:[...new Set([...areas,...city.corridors.filter(p=>hasPlace(text,p))])],impactWindows:windowsForKind(kind),scheduleSource:revisedWindows.length?{url,source:doc.source||doc.sourceId||new URL(url).hostname}:null,partialTiming:status!=='notice'||revisedWindows.some(w=>w.precision==='time')?[]:partialClocks(text),relatedEventId:related?.id||null,relatedEventStartAt:related?.eventStartAt||null,expiresAt:expiry,priority:['road','weather','safety','health'].includes(kind)?2:1,sources:[{url,title,source:doc.source||doc.sourceId||new URL(url).hostname,publishedAt:pub}]}));
 notifyDecision(observe,'recognized',recognized.map(row=>row.id));
 return recognized;
}
function sameUtility(a,b){
 if(!['power','water'].includes(a.kind)||a.status==='resolved'||b.status==='resolved')return false;
 const overlapTime=a.impactWindows.some(x=>b.impactWindows.some(y=>x.startAt<y.endAt&&y.startAt<x.endAt));
 if(!overlapTime)return false;
 const x=new Set(a.areas.map(normalize).filter(p=>p!==normalize(a.city))),y=new Set(b.areas.map(normalize).filter(p=>p!==normalize(b.city)));
 // Do not collapse separate area shutdowns merely because they occur on the
 // same date. Require a shared affected locality and matching published times.
 const exact=a.impactWindows.some(w=>w.precision==='time'&&b.impactWindows.some(v=>v.precision==='time'&&w.startAt===v.startAt&&w.endAt===v.endAt));
 return exact&&[...x].some(p=>y.has(p));
}
const areaSet=r=>new Set(r.areas.map(normalize).filter(a=>a!==normalize(r.city)));
const sharedArea=(a,b)=>[...areaSet(a)].some(x=>areaSet(b).has(x));
const collides=(a,b)=>a.impactWindows.some(x=>b.impactWindows.some(y=>x.startAt<y.endAt&&y.startAt<x.endAt));
const noDistinctTimes=(a,b)=>!a.impactWindows.length||!b.impactWindows.length||collides(a,b);
const overlapsRoute=(a,b)=>!areaSet(a).size||!areaSet(b).size||sharedArea(a,b);
const exactIdentity=(a,b)=>identities(a).some(id=>identities(b).includes(id))||
 (!a.sourceOccurrenceId&&!b.sourceOccurrenceId&&a.sources.some(s=>b.sources.some(t=>link(s.url)&&link(s.url)===link(t.url))));
const fingerprint=r=>createHash('sha256').update(JSON.stringify([
 r.status,[...areaSet(r)].sort(),r.impactWindows.map(w=>[w.startAt,w.endAt,w.precision,normalize(w.segment||''),[...(w.areas||[])].map(normalize).sort()]).sort(),
])).digest('hex').slice(0,24);
const windowDays=r=>r.impactWindows.map(w=>dateKey(w.startAt,r.timezone||'UTC'));
function updateMatch(old,row){
 if(stamp(row)<=stamp(old)||!overlapsRoute(old,row))return false;
 if(row.relatedEventId&&old.relatedEventId===row.relatedEventId)return true;
 // For non-event notices require an independently stated matching date,
 // common affected locality, and the same reporting publisher.
 return sharedArea(old,row)&&old.sources.some(s=>normalize(s.source)===normalize(row.source))
  &&windowDays(old).some(day=>row.referenceDates?.includes(day));
}
const specificity=r=>r.impactWindows.reduce((n,w)=>n+(w.precision==='time'?4:1),0);
function ordinaryMatch(a,b){
 if(!noDistinctTimes(a,b)||!overlapsRoute(a,b))return false;
 if(sameUtility(a,b))return true;
 if(!a.sourceOccurrenceId&&!b.sourceOccurrenceId&&headlineKey(a.title,a.source)===headlineKey(b.title,b.source)&&normalize(a.source)===normalize(b.source)&&Math.abs(stamp(a)-stamp(b))<24*3600000)return true;
 return Boolean(a.relatedEventId&&a.relatedEventId===b.relatedEventId);
}
function mergePair(old,row,exact){
 const t=stamp(row),oldTime=old.updatedAt||stamp(old);
 const newReport=t>=oldTime;
 const day=w=>dateKey(w.startAt,row.timezone||old.timezone||'UTC');
 const before=new Set(old.impactWindows.map(day)),after=new Set(row.impactWindows.map(day));
 const moved=before.size&&after.size&&![...after].some(d=>before.has(d));
 const explicit=Boolean(row.lifecycleIntent)&&(t>oldTime||exact&&t===oldTime&&row.lastSeenAt>old.lastSeenAt&&row.status!=='notice');
 const attributed=exact&&newReport&&(t>oldTime||row.lastSeenAt>old.lastSeenAt)&&row.impactWindows.length
  &&(moved||row.impactWindows.some(w=>w.precision==='time'));
 const lifecycleChange=old.status!==row.status;
 const beforeKey=fingerprint(old),afterKey=fingerprint(row);
 const replay=t<=oldTime&&old.supersededMaterial?.includes(afterKey);
 const reinstate=old.status!=='notice'&&row.status==='notice'&&row.lifecycleIntent&&t>oldTime;
 const revise=!replay&&beforeKey!==afterKey&&(old.status!=='notice'&&row.status==='notice'?reinstate:explicit||(!row.lifecycleIntent&&attributed&&old.status==='notice')||(exact&&lifecycleChange&&t>oldTime));
 const sourceList=[...new Map([...old.sources,...row.sources].map(s=>[s.url,s])).values()];
 const common={id:old.id,firstSeenAt:Math.min(old.firstSeenAt,row.firstSeenAt),lastSeenAt:Math.max(old.lastSeenAt,row.lastSeenAt),lineageIds:[...new Set([...identities(old),...identities(row)])].slice(0,40),sources:sourceList.slice(-40)};
 if(revise)return {...row,...common,supersededMaterial:[...new Set([...(old.supersededMaterial||[]),beforeKey])].slice(-12),updatedAt:t,updateKind:row.status==='notice'?(old.status==='notice'?'revised':'reinstated'):row.status};
 // A replay or a sparse syndication must not copy old affected routes,
 // descriptions, or windows back into a materially revised notice.
 if(old.updatedAt||old.status!=='notice')return {...old,...common};
 const newest=t>=stamp(old)?row:old;
 const richer=specificity(row)>specificity(old)?row:old;
 return {...newest,...common,areas:[...new Set([...old.areas,...row.areas])],description:[row.description||'',old.description||''].sort((a,b)=>b.length-a.length)[0],scheduleSource:richer.scheduleSource||null,partialTiming:richer.partialTiming||[],impactWindows:richer.impactWindows,expiresAt:richer.impactWindows.length?Math.max(...richer.impactWindows.map(w=>w.endAt)):Math.max(old.expiresAt,row.expiresAt)};
}
export function merge(previous,incoming,now,observe){
 const rows=new Map(previous.filter(Boolean).map(r=>[r.id,r]));
 // Build the ordinary lineage before applying later amendments, regardless
 // of arrival order. Never choose between multiple possible prior notices.
 for(const row of [...incoming].filter(Boolean).sort((a,b)=>stamp(a)-stamp(b)||Number(Boolean(a.lifecycleIntent))-Number(Boolean(b.lifecycleIntent)))){
  const pool=[...rows.values()].filter(x=>x.cityId===row.cityId&&x.kind===row.kind);
  const direct=pool.find(x=>exactIdentity(x,row));
  let candidates=[];
  if(!direct){
   candidates=row.lifecycleIntent
    ?pool.filter(x=>updateMatch(x,row))
    :pool.filter(x=>x.expiresAt>now&&ordinaryMatch(x,row));
   if(row.lifecycleIntent&&candidates.length>1){
    const dated=candidates.filter(x=>windowDays(x).some(d=>row.referenceDates?.includes(d)));
    if(dated.length===1)candidates=dated;
   }
  }
  const old=direct||(candidates.length===1?candidates[0]:null);
  if(old){rows.set(old.id,mergePair(old,row,Boolean(direct)));try{observe?.(row.id,'merged_into_notice',old.id);}catch{/* advisory */}}
  else {rows.set(row.id,row);try{observe?.(row.id,candidates.length>1?'ambiguous_match_kept_separate':'new_notice',row.id);}catch{/* advisory */}}
 }
 return [...rows.values()].filter(r=>r.expiresAt>now).sort((a,b)=>b.priority-a.priority||a.expiresAt-b.expiresAt||a.id.localeCompare(b.id));
}
