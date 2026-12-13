import {execFileSync} from 'node:child_process';
import {editionFromPublicTree} from '../cloudflare/freshness-relay/src/edition.mjs';
// Exact production commits before and after the December 13 refresh incident.
export const INCIDENT_OLD='3721ec749dc8f9ae606efad62c18489debf54139';
export const INCIDENT_NEW='4ed135ee2091762b7b7d2a84befb1c9eecf20b47';
// Reader projections commit separately from Sections; use the actual advancing reader editions.
export const INSIGHT_INCIDENT_OLD='2f56ebfe56e39e8f7d3e9d6b5ba9a20fac578123';
export const INSIGHT_INCIDENT_NEW='a512a6f87d355346eb385752699e9174c59e2a5d';
// Weather's independent producer commits, not the later Insight reader commits.
export const WEATHER_INCIDENT_OLD='2479de33a67566c8852d388b21948ccec09a33e1';
export const WEATHER_INCIDENT_NEW='139d9a1d306bb879866848c7238f65eced3136d0';
const git=(...args)=>execFileSync('git',args,{maxBuffer:32*1024*1024});
export function gitEdition(revision){
 const commit=git('rev-parse',revision).toString().trim();
 const committedAt=Date.parse(git('show','-s','--format=%cI',commit).toString().trim());
 const rows=git('ls-tree','-r','-l','-z',commit,'public/').toString().split('\0').filter(Boolean).map(line=>{
  const [metadata,path]=line.split('\t');
  const [,type,sha,size]=metadata.trim().split(/\s+/);
  return {type,sha,size:Number(size),path:path.slice('public/'.length)};
 });
 return editionFromPublicTree(commit,committedAt,{tree:rows,truncated:false});
}
export function gitPublicationBytes(revision,path){return git('show',revision+':public/'+path);}
