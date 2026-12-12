import {readLeadershipSuccession,compatibleSuccession} from '../insight/src/cluster/leadershipSuccession.js';
import {semanticStoryWitness} from './insightSemanticStory.js';
import {INSIGHT_HISTORY_HOURS} from './insightHistoryPolicy.js';
import {readExplicitChangeContributions} from '../insight/src/cluster/sourceAssertion.js';
// Source-first typed transitions. The extractors only return a claim when an
// explicit subject, reporting object and state are present in the source text.
// Add other claim families with independently annotated real examples, not
// lexical novelty or angle scores. The output is a publisher assertion.
const normalize = value => String(value||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
function filingClaim(row) {
  if(!row.url || !row.publishedAt || row.hidden) return null;
  const subject = /^([\p{L}\p{N}][\p{L}\p{N}.& -]{0,80}?)\s+(?:stock|shares)\b/iu.exec(row.title)?.[1];
  if(!subject || !/\b10[- ]Q\s+filing\b/i.test(row.title)) return null;
  const waiting = /\b(?:investors|analysts)\s+(?:await|are awaiting)\s+(?:the\s+)?(?:delayed\s+)?10[- ]Q\s+filing\b/i.exec(row.title);
  if(waiting) return {subject:normalize(subject),predicate:'filing-status',object:'10-Q',state:'awaited',source:row,excerpt:row.title};
  // The article must actually assert completed filing by the same subject.
  // A future/conditional/negative verb does not match this anchored clause.
  const filed = /^([\p{L}\p{N}][\p{L}\p{N}.& -]{0,80}?)\s+filed\s+(?:its|the)\s+(?:delayed\s+)?(?:quarterly report|10[- ]Q(?: filing| report)?)(?=[\s,.;]|$)/iu.exec(row.excerpt);
  if(filed && normalize(filed[1])===normalize(subject)) return {subject:normalize(subject),predicate:'filing-status',object:'10-Q',state:'filed',source:row,excerpt:filed[0]};
  return null;
}
// A declared future attendance position is not proof that attendance occurred.
function attendanceClaim(row){
 if(!row.url||!row.publishedAt||row.hidden)return null;
 const title=row.title.replace(/\s[-–—]\s(?:Reuters|Associated Press|AP News|AFP|PTI|ANI)$/i,'').replace(/^EXCLUSIVE:\s*/i,'');
 const match=/^([\p{L}][\p{L}.'’ -]*?)\s+(silent on attending|plans to attend|says (?:he|she|they) will (?:not )?attend)\s+(.+)$/iu.exec(title);
 if(!match)return null;
 const action=match[2].toLowerCase(),subject=normalize(match[1]);
 const objectText=match[3].replace(/\s+amid\s+.+$/i,'').replace(/,\s*(?:sources? say|officials? say|report says).*$/i,'').replace(/[’']s\b/gi,'');
 const tokens=normalize(objectText).split(' ').filter(t=>!['the','a','an','in','at','with'].includes(t));
 if(!subject||tokens.length<2)return null;
 const state=action==='silent on attending'?'unannounced':action==='plans to attend'?'planned':action.includes(' not ')?'declared-not-attend':'declared-attend';
 return {subject,predicate:'attendance-position',object:[...new Set(tokens)].sort().join(' '),state,source:row,excerpt:title};
}
const claimExtractors=[filingClaim,attendanceClaim];
export const attributedTransitionClaims=row=>claimExtractors.map(extract=>extract(row)).filter(Boolean);
export function extractAttributedDevelopment(reports,{witnesses=[]}={}) {
  const directlyLinked=(a,b)=>[a,b].some(row=>row.threadReference?.relation==='thread'&&row.threadReference.anchorReportId===(row===a?b.id:a.id))||witnesses.some(edge=>(edge.localId===a.id&&edge.peerId===b.id)||(edge.localId===b.id&&edge.peerId===a.id));
  const claims=reports.flatMap(row=>claimExtractors.map(extract=>extract(row)).filter(Boolean)).sort((a,b)=>b.source.publishedAt-a.source.publishedAt);
  for(const after of claims){
    const filing=after.predicate==='filing-status'&&after.state==='filed';
    const stance=after.predicate==='attendance-position'&&after.state.startsWith('declared-');
    if(!filing&&!stance)continue;
    const before=claims.find(prior=>(!(prior.source.occurrenceAnchorId&&after.source.occurrenceAnchorId&&prior.source.occurrenceAnchorId!==after.source.occurrenceAnchorId)||directlyLinked(prior.source,after.source))&&prior.subject===after.subject&&prior.predicate===after.predicate&&prior.object===after.object&&prior.source.publishedAt<after.source.publishedAt&&(filing?prior.state==='awaited':['unannounced','planned'].includes(prior.state)));
    if(before)return filing
      ?{kind:'reported-state-transition',before,after,limitation:'Source reports describe a change of state; filing period and independent confirmation are not established.'}
      :{kind:'reported-stance-transition',before,after,limitation:'The sources report a change from an unannounced or planned position to a declared intention. Actual attendance is not established.'};
  }
  const succession=reports.filter(row=>row.url&&!row.hidden&&row.publishedAt).map(row=>({source:row,identity:readLeadershipSuccession(row)})).filter(x=>x.identity).sort((a,b)=>b.source.publishedAt-a.source.publishedAt);
  for(const after of succession.filter(x=>x.identity.stage.startsWith('reported-'))){
   const before=succession.find(x=>x.identity.stage==='prospective'&&x.source.url!==after.source.url&&x.source.publishedAt<after.source.publishedAt&&compatibleSuccession(x.identity,after.identity)&&semanticStoryWitness(x.source,after.source,after.source.publishedAt,INSIGHT_HISTORY_HOURS));
   if(before)return {kind:'reported-leadership-transition',before:{source:before.source,excerpt:before.identity.scope},after:{source:after.source,excerpt:after.identity.scope},limitation:'Earlier source described a prospective succession; later source reports a vote or appointment. This is source-attributed chronology, not independent verification.'};
  }
  return null;
}
export function isExplicitCorrection(row) {
  return /^(?:correction|corrected|retraction|withdrawal)\b/i.test(row.title)
    || /^(?:correction|retraction|withdrawal)\s*[:—-]/i.test(row.excerpt);
}

// Explicitly reported changes do not require inventing an earlier report.
// Preserve source wording and collapse equivalent extracted contributions.
export function extractReportedChanges(reports){
 const seen=new Set(),changes=[];
 const ordered=reports.filter(row=>!row.hidden&&row.url&&row.publishedAt).slice().sort((a,b)=>b.publishedAt-a.publishedAt||String(a.id).localeCompare(String(b.id)));
 for(const row of ordered)for(const claim of readExplicitChangeContributions(row)){
  const key=JSON.stringify([row.occurrenceAnchorId||row.id,claim.kind,claim.actor,claim.object]);
  if(seen.has(key))continue;seen.add(key);
  changes.push({...claim,source:row,excerpt:claim.scope});
 }
 return changes;
}
