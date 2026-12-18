const HOUR=3600000;
const HARD_AGE=48*HOUR, UPDATE_AGE=24*HOUR;
const clock={kind:'bounded-first-archived-rank',normalHours:48,exceptionHours:24,persistentAcrossArchiveRetention:false};
const urlOf=row=>row?.anchorUrl??row?.url;
const validClock=t=>Number.isFinite(t)&&t>0;
const nonempty=s=>typeof s==='string'&&s.trim().length>0;
const renderable=r=>nonempty(urlOf(r))&&nonempty(r.title)&&nonempty(r.detail);
const asContext=row=>Object.fromEntries(['id','title','detail','dayCount','reportCount','anchorUrl','imageUrl','imageMedia','angleLabels'].filter(k=>row[k]!==undefined).map(k=>[k,row[k]]));

// Receipt provenance and substantive event identity are verified by the
// producer before calling this selector. Never take receipts from a client.
export function projectInsightFreshness({ranked,rankLedger,referenceMs,verifiedUpdates=[],updateRows=[],limit=10,eligibilityPolicy=null,sourcePublishedAt=null,admissions=null}){
 if(!validClock(referenceMs)||!Number.isInteger(limit)||limit<0||
  ![ranked,rankLedger,verifiedUpdates,updateRows].every(Array.isArray))throw Error('Invalid Insight freshness input');
 const strict=eligibilityPolicy!==null;
 if(strict&&(!Number.isFinite(eligibilityPolicy.normalHours)||eligibilityPolicy.normalHours<=0||
   !Number.isFinite(eligibilityPolicy.materialUpdateHours)||eligibilityPolicy.materialUpdateHours<=0||
   !(sourcePublishedAt instanceof Map)))throw Error('Explicit edition eligibility policy and source clocks required');
 const normalAge=strict?eligibilityPolicy.normalHours*HOUR:HARD_AGE;
 const updateAge=strict?eligibilityPolicy.materialUpdateHours*HOUR:UPDATE_AGE;
 const firstSeen=new Map(),rows=new Map(),ambiguous=new Set();
 if(strict&&admissions instanceof Map)for(const [url,a] of admissions)
  if(validClock(a.firstRankedAt)&&validClock(a.sourcePublishedAt)&&a.sourcePublishedAt<=a.firstRankedAt&&a.firstRankedAt<=referenceMs)
   firstSeen.set(url,a.firstRankedAt);
 for(const edition of rankLedger){
  if(!validClock(edition?.rankedAt)||edition.rankedAt>referenceMs||!Array.isArray(edition.rows))continue;
  for(const source of edition.rows){
   const url=urlOf(source);
   if(nonempty(url))firstSeen.set(url,Math.min(firstSeen.get(url)??Infinity,edition.rankedAt));
  }
 }
 for(const row of [...ranked,...updateRows]){
  const url=urlOf(row);
  if(!renderable(row))continue;
  const prior=rows.get(url);
  if(prior&&(prior.id!==row.id||prior.title!==row.title||prior.detail!==row.detail||(prior.eventId??null)!==(row.eventId??null)))ambiguous.add(url);
  else if(!prior)rows.set(url,row);
 }
 const related=new Map(),usedBy=new Map();
 for(const r of verifiedUpdates){
  if(nonempty(r?.anchorUrl)){
   if(!related.has(r.anchorUrl))related.set(r.anchorUrl,[]);
   related.get(r.anchorUrl).push(r);
  }
  if(nonempty(r?.updateUrl)){
   if(!usedBy.has(r.updateUrl))usedBy.set(r.updateUrl,[]);
   usedBy.get(r.updateUrl).push(r);
  }
 }
 const stories=[],decisions=[],normal=[],continuations=[],seen=new Set(),seenEvents=new Set(),shownIssues=new Map();
 for(const row of ranked){
  const anchorUrl=urlOf(row),firstRankedAt=firstSeen.get(anchorUrl)??null;
  const publishedAt=Math.min(sourcePublishedAt?.get(anchorUrl)??Infinity,admissions?.get(anchorUrl)?.sourcePublishedAt??Infinity);
  // The archived rank clock is insufficient when an old article is newly ranked.
  // Use the anchor's original source clock, not the age of related coverage.
  const basis=strict&&validClock(publishedAt)&&publishedAt<=referenceMs
   ?Math.min(firstRankedAt??Infinity,publishedAt):strict?null:firstRankedAt;
  let story=null,reason='missing-archived-rank',receipt=null;
  if(!renderable(row)||ambiguous.has(anchorUrl))reason='unrenderable-or-ambiguous-anchor';
  else if(firstRankedAt!==null&&basis!==null){
   if(referenceMs-basis<=normalAge){story=row;reason=strict?'within-window':'within-48h';}
   else {
    reason='no-verified-update';
    const witnesses=related.get(anchorUrl)||[];
    if(witnesses.length>1)reason='ambiguous-update';
    if(witnesses.length===1){
     const [r]=witnesses,update=rows.get(r.updateUrl);
     if((usedBy.get(r.updateUrl)?.length??0)>1&&(!strict||
      (usedBy.get(r.updateUrl)??[]).some(w=>{const seed=rows.get(w.anchorUrl);const typed=r.scopeKind==='process'&&w.scopeKind==='process'&&typeof r.eventId==='string'&&r.eventId.startsWith('process:');
       return w.eventId!==r.eventId||w.firstReportedAt!==r.firstReportedAt||w.observedAt!==r.observedAt||
       !firstSeen.has(w.anchorUrl)||!ranked.includes(seed)||(typed?Boolean(seed?.episodeId):seed?.episodeId!==r.eventId||seed.episodeStatus!=='source-supported');})||
      (r.scopeKind==='process'&&typeof r.eventId==='string'&&r.eventId.startsWith('process:')?Boolean(update?.episodeId):update?.episodeId!==r.eventId||update.episodeStatus!=='source-supported')))reason='ambiguous-update';
     else if(!nonempty(r.eventId)||!validClock(r.firstReportedAt)||!validClock(r.observedAt)||
       r.firstReportedAt<=firstRankedAt||r.firstReportedAt>r.observedAt||r.observedAt>referenceMs)reason='invalid-update-clock-or-event';
     else if(referenceMs-r.firstReportedAt>updateAge)reason='update-outside-24h';
     else if(strict&&(!update||!(firstSeen.has(r.updateUrl)&&validClock(sourcePublishedAt.get(r.updateUrl))||
      updateRows.includes(update)&&update.sourcePublishedAt===r.firstReportedAt&&update.firstObservedAt===r.observedAt&&
      Number.isFinite(update.editorialScore?.score)&&update.editorialScore?.values?.importance===0)))reason='no-independent-renderable-update';
     else if(r.updateUrl===anchorUrl||!update||ambiguous.has(r.updateUrl)||update.id===row.id||update.detail===row.detail)reason='no-distinct-renderable-update';
     else if([row.eventId,update.eventId,...(strict?[row.episodeId,update.episodeId]:[])].some(id=>id!=null&&id!==r.eventId))reason='conflicting-event';
     else {
      const context=[asContext(row),...(row.alternateBriefings??[]),...(update.alternateBriefings??[])];
      const contextUrls=new Set([r.updateUrl]);
      const alternateBriefings=context.filter(x=>{
       const url=urlOf(x);if(!url||contextUrls.has(url))return false;contextUrls.add(url);return true;
      });
      story={...update,alternateBriefings};
      receipt={anchorUrl,updateUrl:r.updateUrl,eventId:r.eventId,firstReportedAt:r.firstReportedAt,observedAt:r.observedAt,...(r.scopeKind?{scopeKind:r.scopeKind}:{})};
      reason='verified-material-update';
     }
    }
   }
  }
  const decision={anchorUrl,firstRankedAt,...(strict?{sourcePublishedAt:validClock(publishedAt)?publishedAt:null,eligibilityBasis:basis}:{}),reason,selectedUrl:null,...(receipt?{receipt}:{})};
  decisions.push(decision);
  if(story)(receipt?continuations:normal).push({story,decision,receipt});
 }
 // A continuation cannot inherit the expired article's ranking slot. Keep
 // eligible ranked rows in their original order; unranked updates follow
 // by their own comparable priority when provided by the producer, or follow
 // in verified report order. A ranked update keeps its own slot.
 const updateByUrl=new Map();
 for(const item of continuations){
  const url=urlOf(item.story),existing=updateByUrl.get(url);
  if(!existing){updateByUrl.set(url,item);continue;}
  const seenContext=new Set([url,...(existing.story.alternateBriefings??[]).map(urlOf)]);
  const contexts=(item.story.alternateBriefings??[]).filter(r=>{const u=urlOf(r);if(!u||seenContext.has(u))return false;seenContext.add(u);return true;});
  existing.story={...existing.story,alternateBriefings:[...(existing.story.alternateBriefings??[]),...contexts]};
 }
 const normalUrls=new Set(normal.map(x=>urlOf(x.story)));
 const fallback=[...updateByUrl.values()].filter(x=>!normalUrls.has(urlOf(x.story)))
  .sort((a,b)=>b.receipt.firstReportedAt-a.receipt.firstReportedAt||urlOf(a.story).localeCompare(urlOf(b.story)));
 const priority=x=>x.story.ageRanking?.adjustedRank;
 const comparable=x=>Number.isFinite(priority(x))&&priority(x)>0;
 const queue=[...normal];
 const independentlyRanked=normal.every(comparable)?fallback.filter(comparable).sort((a,b)=>priority(a)-priority(b)):[];
 for(const item of independentlyRanked){
  const at=queue.findIndex(x=>priority(x)>priority(item));
  queue.splice(at<0?queue.length:at,0,item);
 }
 queue.push(...fallback.filter(x=>!independentlyRanked.includes(x)));
 for(const x of queue){
  const selectedUrl=urlOf(x.story),update=updateByUrl.get(selectedUrl),story=update?.story??x.story;
  const eventId=update?.receipt.eventId??story.eventId??null;
  const issue=story.issueGroup??story.id??selectedUrl;
  const shown=shownIssues.get(issue);
  if(shown && !seen.has(selectedUrl)){
   const context=[asContext(story),...(story.alternateBriefings??[])];
   const used=new Set([urlOf(shown),...(shown.alternateBriefings??[]).map(urlOf)]);
   const added=context.filter(row=>{
    const url=urlOf(row);if(!url||used.has(url))return false;used.add(url);return true;
   });
   shown.alternateBriefings=[...(shown.alternateBriefings??[]),...added];
   seen.add(selectedUrl);if(eventId)seenEvents.add(eventId);
   x.decision.reason='alternate-of-eligible-issue';
   if(update)update.decision.reason='alternate-of-eligible-issue';
   continue;
  }
  const reason=seen.has(selectedUrl)||(eventId&&seenEvents.has(eventId))?'already-selected':stories.length>=limit?'display-limit':null;
  if(reason){
   x.decision.reason=reason;
   if(update)update.decision.reason=reason;
   continue;
  }
  seen.add(selectedUrl);
  if(eventId)seenEvents.add(eventId);
  const entry={...story};stories.push(entry);shownIssues.set(issue,entry);x.decision.selectedUrl=selectedUrl;
  if(update)update.decision.selectedUrl=selectedUrl;
 }
 // Pool eligibility is distinct from Top10 projection. A reader may rescore
 // admitted rows but cannot reconstruct the expired candidate population.
 if(strict){
  const byId=new Map();
  for(const item of queue){
   const update=updateByUrl.get(urlOf(item.story));
   const story=update?.story??item.story;
   if(!byId.has(story.id))byId.set(story.id,{...story,eligibility:{
    reason:update?'verified-material-update':'within-window',
    basis:update?.receipt.firstReportedAt??item.decision.eligibilityBasis,
    ...(update?{receipt:update.receipt}:{})}});
  }
  return {stories,decisions,eligibleRows:[...byId.values()],clock:{kind:'source-and-main-rank',normalHours:eligibilityPolicy.normalHours,exceptionHours:eligibilityPolicy.materialUpdateHours}};
 }
 return {stories,decisions,clock:{...clock}};
}


// Preserve the earliest source clock witnessed in the actual Main rank
// archive. A later revised feed date does not reset an already ranked URL.
export function mainRankSourceClocks(editions,referenceMs,candidateLimit){
 if(!Number.isInteger(candidateLimit)||candidateLimit<1||!validClock(referenceMs))throw Error('Explicit Main rank basis required');
 const result=new Map();
 for(const edition of editions){
  if(!validClock(edition?.rankedAt)||edition.rankedAt>referenceMs)continue;
  for(const row of edition.rows??[]){
   const url=urlOf(row),clock=row.source?.publishedAt;
   if(!nonempty(url)||!Number.isInteger(row.rank)||row.rank<1||row.rank>candidateLimit||
     !validClock(clock)||clock>edition.rankedAt)continue;
   result.set(url,Math.min(result.get(url)??Infinity,clock));
  }
 }
 return result;
}
