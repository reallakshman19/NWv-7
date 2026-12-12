import {readLeadershipSuccession,compatibleSuccession} from '../insight/src/cluster/leadershipSuccession.js';
import {isInsightHistoricalReport} from './insightRetention.js';
import {hasConflictingEventIdentity} from '../insight/src/cluster/eventOccurrenceIdentity.ts';
import {newsUrl} from './newsStoryIdentity.js';
export function semanticStoryWitness(left,right,now,hours){
 if(!newsUrl(left)||!newsUrl(right)||!isInsightHistoricalReport(left,now,hours)||!isInsightHistoricalReport(right,now,hours))return false;
 if(hasConflictingEventIdentity({...left,summary:left.summary||left.excerpt},{...right,summary:right.summary||right.excerpt}))return false;
 return compatibleSuccession(readLeadershipSuccession(left),readLeadershipSuccession(right));
}
// Build only from actual ranked anchors; no global corpus scan or transitive
// closure. All pair matches are against the original highest-ranked anchor.
export function rankedSemanticPeers(anchor,candidates,now,hours){
 const identity=readLeadershipSuccession(anchor);
 if(!identity)return [];
 const possible=candidates.filter(item=>semanticStoryWitness(anchor,item.anchor,now,hours));
 // Reject ambiguity when two full actor names disagree, even if a surname
 // only anchor could have matched either one independently.
 if(possible.some((a,i)=>possible.slice(i+1).some(b=>!semanticStoryWitness(a.anchor,b.anchor,now,hours))))return [];
 return possible;
}
export function rankedStorySource(row){
 if(!readLeadershipSuccession(row))return null;
 return {title:row.title||row.headline,url:newsUrl(row),publishedAt:row.publishedAt,
 timestampConfidence:row.timestampConfidence||row.publishedAtConfidence,publishedAtSource:row.publishedAtSource||row.timestampSource,status:row.status,expiresAt:row.expiresAt,expiryAt:row.expiryAt,
 eventDate:row.eventDate,eventOccurrenceId:row.eventOccurrenceId,incidentId:row.incidentId};
}
