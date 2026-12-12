import {readScopedReferences,compareScopedReferences} from '../insight/src/cluster/scopedReferences.js';
import {qualifiedThreadKey} from './insightStoryThread.js';
import policy from '../../config/insight_history.json';
import {readLeadershipSuccession,compatibleSuccession} from '../insight/src/cluster/leadershipSuccession.js';
import {isInsightHistoricalReport} from './insightRetention.js';
import {hasConflictingEventIdentity} from '../insight/src/cluster/eventOccurrenceIdentity.ts';
import {newsUrl} from './newsStoryIdentity.js';
export function semanticStoryWitness(left,right,now,hours){
 if(!newsUrl(left)||!newsUrl(right)||!isInsightHistoricalReport(left,now,hours)||!isInsightHistoricalReport(right,now,hours))return false;
 if(hasConflictingEventIdentity({...left,summary:left.summary||left.excerpt},{...right,summary:right.summary||right.excerpt}))return false;
 if(compatibleSuccession(readLeadershipSuccession(left),readLeadershipSuccession(right)))return true;
 const a=readScopedReferences({...left,summary:left.summary||left.excerpt}),b=readScopedReferences({...right,summary:right.summary||right.excerpt});
 const common=compareScopedReferences(a,b);
 // Exact headline alone is not historical identity. Source-scoped direct
 // actions only match within the hot evidence window; qualified ongoing
 // references keep different occurrences separate.
 const age=Math.abs(Number(left.publishedAt)-Number(right.publishedAt));
 if(age<=policy.intervalHours*3600000&&(common.direct.some(key=>!key.startsWith('exact-headline:'))||common.thread.some(key=>key.startsWith('tribunal-disclosure-order:'))))return true;
 return common.thread.some(key=>{const x=qualifiedThreadKey(key,left),y=qualifiedThreadKey(key,right);return Boolean(x&&x===y);});
}
// Build only from actual ranked anchors; no global corpus scan or transitive
// closure. All pair matches are against the original highest-ranked anchor.
export function rankedSemanticPeers(anchor,candidates,now,hours){
 if(!rankedStorySource(anchor))return [];
 const possible=candidates.filter(item=>semanticStoryWitness(anchor,item.anchor,now,hours));
 // Reject ambiguity when two full actor names disagree, even if a surname
 // only anchor could have matched either one independently.
 if(possible.some((a,i)=>possible.slice(i+1).some(b=>!semanticStoryWitness(a.anchor,b.anchor,now,hours))))return [];
 return possible;
}
export function historicalSourceKeys(row){
 const source={...row,summary:row?.summary||row?.excerpt};
 const refs=readScopedReferences(source),succession=readLeadershipSuccession(source);
 return [...new Set([...(succession?['succession:'+succession.key]:[]),...refs.direct.filter(key=>!key.startsWith('exact-headline:')).map(key=>'direct:'+key),...refs.thread.flatMap(key=>{const qualified=qualifiedThreadKey(key,source);return qualified?['thread:'+qualified]:key.startsWith('tribunal-disclosure-order:')?['thread:'+key]:[];})])];
}
export function rankedStorySource(row){
 const summary=String(row?.summary||row?.excerpt||'').slice(0,policy.maxSourceExcerptChars);
 const refs=readScopedReferences({...row,summary});
 if(!readLeadershipSuccession(row)&&!refs.direct.some(key=>!key.startsWith('exact-headline:'))&&!refs.thread.some(key=>key.startsWith('tribunal-disclosure-order:')||qualifiedThreadKey(key,row)))return null;
 return {title:row.title||row.headline,summary,url:newsUrl(row),publishedAt:row.publishedAt,
 timestampConfidence:row.timestampConfidence||row.publishedAtConfidence,publishedAtSource:row.publishedAtSource||row.timestampSource,status:row.status,expiresAt:row.expiresAt,expiryAt:row.expiryAt,
 eventDate:row.eventDate,eventOccurrenceId:row.eventOccurrenceId,incidentId:row.incidentId};
}
