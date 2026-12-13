// Coverage is distinct from the section acquisition clock. A partial feed
// result must not imply that every publisher was successfully refreshed.
import {isAuthorityStoryUsable} from '../adapters/sectionsSnapshotAuthority.js';
export function livePublisherCoverage(selected,results,now){
 const byId=new Map(results.map(row=>[row.lane.laneId,row]));
 return Object.fromEntries(selected.map(lane=>{
  const result=byId.get(lane.laneId);
  const usable=Boolean(result?.disposition==='OK'&&result.items.some(item=>isAuthorityStoryUsable(item,lane.sectionKey,now)));
  return [lane.laneId,{section:lane.sectionKey,sourceGroup:lane.sourceGroup,sourceName:lane.sourceName,status:usable?'usable':result?.disposition==='OK'?'no_usable_stories':result?.disposition||'not_attempted',attemptedAt:result?now:null,acquiredAt:usable?now:null}];
 }));
}
export function mergePublisherCoverage(previous,next){
 const merged={...previous};
 for(const [id,row] of Object.entries(next||{})){
  const prior=merged[id];
  if(prior&&(!row.attemptedAt||Number(prior.attemptedAt||0)>Number(row.attemptedAt)))continue;
  merged[id]={...row,acquiredAt:row.acquiredAt||prior?.acquiredAt||null};
 }
 return merged;
}
