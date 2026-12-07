import { normalizeTimelineSettings } from '../homeSettings.js';
import { newsIdentityConflict } from '../../../services/newsStoryIdentity.js';
import { compareStorySimilarity } from '../../../utils/similarity.js';
import { createCandidateIndex, titleText, termOverlap } from '../articleCandidates.js';

const chronological = (a,b) => (b.publishedAt || 0) - (a.publishedAt || 0) || a.key.localeCompare(b.key);
export function buildTimeline(rows, preferences, now = Date.now()) {
  const { hours, limit } = normalizeTimelineSettings(preferences);
  const cutoff = now - hours * 3600000;
  return rows.filter(row => row.publishedAt == null || row.publishedAt >= cutoff)
    .sort(chronological).slice(0, limit);
}
function related(a,b,settings) {
  if (newsIdentityConflict(a,b)) return false;
  if (!a.publishedAt || !b.publishedAt || Math.abs(a.publishedAt-b.publishedAt)>settings.eventHours*3600000) return false;
  const idA=a.eventId||a.event_id, idB=b.eventId||b.event_id;
  if(idA && idB) return String(idA)===String(idB);
  const left=titleText(a),right=titleText(b);
  if(left && left===right && left.split(' ').length>=4) return true;
  const {shared,ratio}=termOverlap(a,b);
  if(shared<3 || ratio<0.65) return false;
  const similarity=compareStorySimilarity(a,b,{newsIdentity:true,similarityThreshold:settings.similarity});
  return similarity.titleSimilarity>=settings.similarity;
}
export function* timelineEventSteps(rows, preferences, now=Date.now(), cache=null) {
  const settings=normalizeTimelineSettings(preferences);
  // Group within the user-selected window; the event count, not related reports, limits the feed.
  const ordered=rows.filter(row=>row.publishedAt==null || row.publishedAt>=now-settings.hours*3600000).sort(chronological);
  const compare=(a,b)=>related(a,b,settings);
  const matches=cache?cache.prepare(ordered,JSON.stringify([settings.eventHours,settings.similarity]),compare):compare;
  const events=[], index=createCandidateIndex();
  const membership=cache?.membership(ordered,JSON.stringify([settings.groupEvents,settings.eventHours,settings.similarity]));
  const assignments=[];
  for(let position=0;position<ordered.length;position++) {
    const article=ordered[position];
    let id=position<(membership?.prefix||0)?membership.assignments[position]:-1;
    if(id<0&&settings.groupEvents) {
      for(const candidate of index.find(article)) {
        yield;
        const group=events[candidate];
        // Complete-link matching prevents unrelated events chaining through a generic headline.
        let compatible=true;
        for(const row of group.rows){if(!matches(row,article)){compatible=false;break;}yield;}
        if(compatible) { id=candidate; break; }
      }
    }
    if(id<0)id=events.length;
    if(!events[id])events[id]={rows:[]};
    assignments.push(id);
    events[id].rows.push(article);
    index.add(article,id);
    yield;
  }
  membership?.commit(assignments);
  return events.slice(0,settings.limit).map(({rows:members})=>{
    const newest=members[0], oldest=members.at(-1);
    return { key:oldest.key, newest, firstPublishedAt:oldest.publishedAt, latestPublishedAt:newest.publishedAt,
      sources:[...new Set(members.map(x=>x.source).filter(Boolean))], reportCount:members.length,
      reports:members.slice(0,settings.historyDepth), hiddenReports:Math.max(0,members.length-settings.historyDepth),
      allReports:members };
  });
}
export function buildTimelineEvents(rows,preferences,now=Date.now()) {
  const iterator=timelineEventSteps(rows,preferences,now);
  let step; do { step=iterator.next(); } while(!step.done);
  return step.value;
}
// Preserve event keys across newer reports, expiry and reordered representatives.
// Each previous identity may be inherited at most once after splits/merges.
export function reconcileEventKeys(previous, next) {
  const owners=new Map(), used=new Set(), claimed=new Set();
  const previousKeys=new Set(previous.map(event=>event.key));
  for(const event of previous)for(const report of event.allReports)owners.set(report.key,event.key);
  return next.map(event=>{
    const counts=new Map();
    for(const report of event.allReports){const key=owners.get(report.key);if(key)counts.set(key,(counts.get(key)||0)+1);}
    const inherited=[...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).find(([key])=>!claimed.has(key))?.[0];
    let key=inherited||event.key;
    if(inherited)claimed.add(inherited);
    else if(previousKeys.has(key)||used.has(key)){const base=key;let i=1;do{key=base+'#'+i++;}while(previousKeys.has(key)||used.has(key));}
    used.add(key);return {...event,key};
  });
}
export function timelineBuckets(events, grouping) {
  const buckets=new Map();
  for(const event of events) {
    const date=event.latestPublishedAt ? new Date(event.latestPublishedAt) : null;
    const day=date ? [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-') : 'unknown';
    const key=!date?'unknown':grouping==='none'?'all':grouping==='hour'?day+'T'+String(date.getHours()).padStart(2,'0'):day;
    const label=!date?'Publication time unknown':grouping==='none'?'Latest reports':grouping==='hour'?date.toLocaleDateString()+' · '+String(date.getHours()).padStart(2,'0')+':00':date.toLocaleDateString(undefined,{weekday:'long',month:'short',day:'numeric',year:'numeric'});
    if(!buckets.has(key)) buckets.set(key,{key,label,events:[]});
    buckets.get(key).events.push(event);
  }
  return [...buckets.values()];
}
