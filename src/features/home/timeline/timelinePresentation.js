import {homeSection} from '../providerArticles.js';
export function eventCategories(event){return [...new Set((event.allReports||[event.newest]).map(row=>homeSection(row?.section)).filter(Boolean))];}
export function timelineCategories(buckets){
  const counts=new Map();
  for(const bucket of buckets)for(const event of bucket.events)for(const section of eventCategories(event))counts.set(section,(counts.get(section)||0)+1);
  return [...counts].sort((a,b)=>a[0].localeCompare(b[0]));
}
export function filterTimelineBuckets(buckets,section){
  if(section==='all')return buckets;
  return buckets.map(bucket=>({...bucket,events:bucket.events.filter(event=>eventCategories(event).includes(section))})).filter(bucket=>bucket.events.length);
}
