// No persistent state. Reuse the actual publisher registry, parser and
// existing regional/dedup projection; this is not a ranked Insight edition.
import registry from '../../../config/section_sources.json' with {type:'json'};
import {buildSectionsSourceRegistryAuthority} from '../../../scripts/top-stories-shadow/sectionsShadowSourceRegistry.mjs';
import {acquireLiveLane,assembleLiveSections,buildLiveLaneDefinitions} from '../../../scripts/sections-live/sectionsLiveAuthority.mjs';
import {isAuthorityStoryUsable} from '../../../src/adapters/sectionsSnapshotAuthority.js';

function boundedInteger(value,min,max){
  const n=Number(value);
  if(!Number.isInteger(n)||n<min||n>max)throw Error('invalid_live_budget');
  return n;
}
export function liveConfiguration(env){
  const maxFeeds=boundedInteger(env.LIVE_MAX_FEEDS,1,41);
  const perSection=boundedInteger(env.LIVE_FEEDS_PER_SECTION,1,5);
  const concurrency=boundedInteger(env.LIVE_CONCURRENCY,1,6);
  const timeoutMs=boundedInteger(env.LIVE_TIMEOUT_MS,1000,15000);
  return {maxFeeds,perSection,concurrency,timeoutMs};
}
export async function acquireSectionsPublication(env){
  const {maxFeeds,perSection,concurrency,timeoutMs}=liveConfiguration(env);
  const authority=buildSectionsSourceRegistryAuthority(registry);
  const all=buildLiveLaneDefinitions(authority);
  const sections=Object.keys(authority.canonicalRegistry.sections);
  const bySection=new Map(sections.map(key=>[key,all.filter(l=>l.sectionKey===key).sort((a,b)=>a.tier.localeCompare(b.tier))]));
  // Round-robin across actual lanes so a small budget does not starve an
  // entire section merely because it appears later in the registry.
  const selected=[];
  for(let round=0;round<perSection;round++)for(const key of sections){
    const lane=bySection.get(key)[round];
    if(lane&&selected.length<maxFeeds)selected.push(lane);
  }
  const now=Date.now(),results=[];let next=0;
  await Promise.all(Array.from({length:Math.min(concurrency,selected.length)},async()=>{
    while(next<selected.length){
      const lane=selected[next++];
      results.push(await acquireLiveLane(lane,{nowMs:now,timeoutMs}));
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
    sections:assembled.sectionItems,sectionPublication,provisional:true,sourceCoverage};
}
