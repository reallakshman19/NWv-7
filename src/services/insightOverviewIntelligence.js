import {editorialEvidenceFor,cleanSourceText,reportChronology} from './insightEditorialBrief.js';
import {editorialClaimKey,supportsEditorialClaim} from '../insight/src/cluster/sourceAssertion.js';
const normalized=value=>cleanSourceText(value).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
// Labels come from the actual claim engine, never the feed category.
export function readerAngle(row,text,claim){
 if(claim?.label&&claim.basis!=='role-action')return claim.label;
 if(!row)return 'Other reporting';
 const data=editorialEvidenceFor(row),target=normalized(text||row.title);
 const claims=[...data.titleClaims,...data.excerptClaims].filter(c=>c.basis!=='role-action');
 const matches=claims.filter(c=>[c.scope,c.span].some(value=>normalized(value)===target));
 // Whole-headline labels may use a fully contained typed title claim, but
 // never a generic feed category or an unrelated excerpt claim.
 const titleMatches=normalized(row.title)===target?data.titleClaims.filter(c=>c.basis!=='role-action'&&normalized(c.scope)&&(' '+target+' ').includes(' '+normalized(c.scope)+' ')):[];
 return matches[0]?.label||titleMatches[0]?.label||'Other reporting';
}
export function principalStoryAngle(event){
 return event.leadMatchesHeadline?readerAngle(event.lead,event.headline):'Related reporting';
}
// Compact timeline is a projection of the existing explicit changes and
// published reports. Repeated reports of one occurrence are not new events.
export function compactStoryTimeline(event,limit){
 const visible=reportChronology(event.reports).filter(row=>row.url&&row.publishedAt&&row.title);
 const byId=new Map(visible.map(row=>[row.id,row])),entries=[],seen=new Set(),seenText=new Set();
 const push=(source,text,kind,claimKey)=>{
  const row=byId.get(source?.id);
  if(!row||!text)return;
  const key=claimKey||normalized(text);
  const textKey=JSON.stringify([row.occurrenceAnchorId||row.id,normalized(text)]);
  if(!key||seen.has(key)||seenText.has(textKey))return;
  seen.add(key);seenText.add(textKey);entries.push({row,text,kind});
 };
 const correction=event.correction,change=event.development;
 if(correction)push(correction,correction.title,'Source correction');
 if(change)for(const item of [change.after,change.before])push(item.source,item.excerpt,'Reported change');
 for(const item of event.reportedChanges||[])push(item.source,item.excerpt,'Reported change');
 const occurrenceFirst=new Map(),claimed=new Map();
 for(const row of visible){
  const identity=row.occurrenceAnchorId||row.id;
  const first=!occurrenceFirst.has(identity);
  if(first)occurrenceFirst.set(identity,row);
  const claims=editorialEvidenceFor(row).titleClaims.filter(c=>c.basis!=='role-action');
  // Full typed proposition equality is safe; lexical similarity is not proof.
  const prior=claimed.get(identity)||[];
  if(!first&&(!claims.length||claims.every(a=>prior.some(b=>supportsEditorialClaim(a,b)))))continue;
  if(claims.length)claimed.set(identity,[...prior,...claims]);
  push(row,row.title,row.id===visible[0]?.id?'First available report':'Other reported coverage',JSON.stringify([identity,claims.length?claims.map(editorialClaimKey).sort():normalized(row.title)]));
 }
 // Preserve the earliest available report when the compact limit permits.
 const ordered=entries.sort((a,b)=>b.row.publishedAt-a.row.publishedAt||a.row.id.localeCompare(b.row.id));
 if(ordered.length<=limit)return ordered;
 // A correction or explicit reported change is more useful than a repeated
 // headline. Preserve chronology after selecting the most useful entries.
 const selected=new Set();
 for(const item of ordered.filter(x=>x.kind==='Source correction'))if(selected.size<limit)selected.add(item);
 for(const item of ordered.filter(x=>x.kind==='Reported change'))if(selected.size<limit)selected.add(item);
 if(limit>1&&selected.size<limit)selected.add(ordered.at(-1));
 for(const item of ordered)if(selected.size<limit)selected.add(item);
 return ordered.filter(item=>selected.has(item));
}
