// No persistent state. Reuse the actual publisher registry, parser and
// existing regional/dedup projection; this is not a ranked Insight edition.
import registry from '../../../config/section_sources.json' with {type:'json'};
import {buildSectionsSourceRegistryAuthority} from '../../../scripts/top-stories-shadow/sectionsShadowSourceRegistry.mjs';
import {acquireLiveLane,assembleLiveSections,buildLiveLaneDefinitions} from '../../../scripts/sections-live/sectionsLiveAuthority.mjs';
import {isAuthorityStoryUsable} from '../../../src/adapters/sectionsSnapshotAuthority.js';

import {livePublisherCoverage} from '../../../src/services/livePublisherCoverage.js';
import {boundedInteger,requestBudget,registeredFeedFetch} from './requestBudget.mjs';
const authority=buildSectionsSourceRegistryAuthority(registry);
const lanes=buildLiveLaneDefinitions(authority);
const integer=(value,min,max)=>boundedInteger(value,min,max,'live_budget');
export function liveConfiguration(env){
  const maxFeeds=integer(env.LIVE_MAX_FEEDS,1,lanes.length);
  const perSection=integer(env.LIVE_FEEDS_PER_SECTION,1,Math.max(...Object.values(authority.feedCounts)));
  const concurrency=integer(env.LIVE_CONCURRENCY,1,6);
  const timeoutMs=integer(env.LIVE_TIMEOUT_MS,1000,15000);
  const maxSubrequests=integer(env.LIVE_MAX_SUBREQUESTS,1,50);
  const maxRedirects=integer(env.LIVE_MAX_REDIRECTS,0,5);
  const maxBytes=integer(env.LIVE_MAX_FEED_BYTES,1024,500000);
  return {maxFeeds,perSection,concurrency,timeoutMs,maxSubrequests,maxRedirects,maxBytes};
}
export function livePlan(env,scope=null){
 const {maxFeeds,perSection,concurrency,maxBytes}=liveConfiguration(env);const all=lanes;
  const sections=Object.keys(authority.canonicalRegistry.sections);
  const requestedSections=scope==null?sections:[...new Set(scope.split(','))];
  if(!requestedSections.length||requestedSections.some(key=>!sections.includes(key)))throw Error('unknown_registered_section');
  const bySection=new Map(requestedSections.map(key=>[key,all.filter(l=>l.sectionKey===key).sort((a,b)=>a.tier.localeCompare(b.tier))]));
  // Round-robin across actual lanes so a small budget does not starve an
  // entire section merely because it appears later in the registry.
  const selected=[];
  for(let round=0;round<perSection;round++)for(const key of requestedSections){
    const lane=bySection.get(key)[round];
    if(lane&&selected.length<maxFeeds)selected.push(lane);
  }

 return {sections,requestedSections,selected,concurrency,maxBytes};
}
export function scopedLivePlan(env,scope){
 return livePlan(env,scope);
}
export function publicLivePlan(env,scope=null){
 const {sections,requestedSections,selected,concurrency,maxBytes}=scopedLivePlan(env,scope);
 return {sections,requestedSections,lanes:selected.map(({feedUrl,feedUrlDigest,...lane})=>lane),concurrency,maxBytes};
}
export async function acquireSectionsPublication(env,scope=null){
  const {maxFeeds,perSection,concurrency,timeoutMs,maxSubrequests,maxRedirects,maxBytes}=liveConfiguration(env);
  const all=lanes,budget=requestBudget(maxSubrequests);
  const hosts=new Set(all.flatMap(lane=>{try{return [new URL(lane.feedUrl).hostname.replace(/^www\./,'')];}catch{return [];}}));
  const fetchImpl=registeredFeedFetch(budget,hosts,maxRedirects);
  const {requestedSections:sections,selected}=scopedLivePlan(env,scope);
  const now=Date.now(),results=[];let next=0;
  await Promise.all(Array.from({length:Math.min(concurrency,selected.length)},async()=>{
    while(next<selected.length){
      const lane=selected[next++];
      if(!budget.remaining)break;
      results.push(await acquireLiveLane(lane,{nowMs:now,timeoutMs,maxBytes,fetchImpl}));
    }
  }));
  const assembled=assembleLiveSections(results,now);
  // Backfilled rows must never make an unsuccessful publisher lane fresh.
  const sectionPublication=Object.fromEntries(sections.map(key=>{
    const good=results.some(r=>r.lane.sectionKey===key&&r.disposition==='OK'&&r.items.some(item=>isAuthorityStoryUsable(item,key,now)));
    return [key,{status:good?'fresh':'unavailable',fetchedAt:good?now:0}];
  }));
  const sourceCoverage=Object.fromEntries(sections.map(key=>[key,{
    attempted:results.filter(r=>r.lane.sectionKey===key).length,
    successful:results.filter(r=>r.lane.sectionKey===key&&r.disposition==='OK').length
  }]));
  return {schemaVersion:2,fetchedAt:now,contentHash:assembled.inputEvidenceDigest,
    sections:assembled.sectionItems,sectionPublication,provisional:true,sourceCoverage,publisherCoverage:livePublisherCoverage(selected,results,now),
    acquisitionReceipt:{startedAt:now,completedAt:Date.now(),registeredLanes:all.length,selectedLanes:selected.length,
      attemptedLanes:results.length,successfulLanes:results.filter(r=>r.disposition==='OK').length,subrequests:budget.used,
      subrequestLimit:maxSubrequests,dispositions:Object.fromEntries(results.map(r=>[r.lane.laneId,{status:r.disposition,httpStatus:r.httpStatus,itemCount:r.items.length,durationMs:r.durationMs}]))}};
}
