// Candidate-only, private comparison. Neither imported by rank nor a publisher
// authority. Distinguish report-to-incident evidence from article similarity.
import {createHash} from 'node:crypto';
import {parentIncidentMentions} from '../../src/services/newsIntelligence/parentIncident.mjs';
const text=x=>String(x??'').normalize('NFKC').replace(/\s+/gu,' ').trim();
const word="[\\p{Lu}][\\p{L}'’-]*";
const place=word+"(?:[ -]"+word+"){0,2}";
const unit='(?:No\\.?|Number)\\s*\\d+';
const type='(?:(?:coal|underground)\\s+mine|mine|colliery|factory|refinery|warehouse|tunnel|bridge|construction\\s+site)';
const typeCase=type.replace(/(?<!\\)[a-z]/gu,c=>`[${c}${c.toUpperCase()}]`);
const kind='blast|explosion|collapse|fire|flood|accident';
const bodyClause=/[;!?]|(?<!\bNo)\.(?=\s)|\b(?:meanwhile|whereas|unlike|compared with|another|a different|a separate)\b/u;
const historical=/\b(?:years? ago|anniversary|retrospective|recalls?|previous disaster|history of|historical)\b/iu;
// Only a title-cased possessor ending in a legal/company marker, immediately
// before a named facility. Do not alter the facility name or its number.
const possessiveOperator=new RegExp('\\b('+kind+')((?: occurred| took place| was reported)? (?:at|inside|in) (?:the )?)'+
  "("+word+"(?: "+word+"){0,5} (?:Limited|Ltd\\.?|Corporation|Company|Group))['’]s "+
  '('+place+'(?: '+unit+')? '+typeCase+')(?![\\p{L}])','gu');
// Same clause, exact facility noun, one event and explicit date. A separately
// named site, compound subject or reporting clause must never resolve here.
const reflexive=new RegExp('\\b(?:at|inside|in) (?:the )?(?<site>'+place+' '+unit+') (?<type>'+typeCase+')'+
  '(?: of '+word+'(?: '+word+'){0,6}(?: \\([A-Z]{2,8}\\))?)?,? '+
  '(?:following|after) (?:an?|the) (?<kind>'+kind+') at (?:that|the same|the) (?<referent>'+typeCase+') (?<tail>on [^;!?]{5,95})','gu');
const eventWord=new RegExp('\\b(?:'+kind+')\\b','giu');
const eventDay=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/u.test(x)&&
 Number.isFinite(Date.parse(x+'T00:00:00Z'));
const sig=m=>JSON.stringify([m.key,m.unit??null,m.occurrenceDate??null]);
const scopeCompatible=(a,b)=>a.key===b.key&&!(a.unit&&b.unit&&a.unit!==b.unit)&&
 !(a.occurrenceDate&&b.occurrenceDate&&a.occurrenceDate!==b.occurrenceDate);
function extracted(span,url,policy,mode){
 return parentIncidentMentions({url,summary:span},policy)
  .filter(m=>m.binding==='explicit-facility').map(m=>({...m,mode}));
}

export function sourceScopedFacts(report,policy){
 if(!Array.isArray(report.statements)||report.statements.length>8||
  report.statements.some(s=>typeof s!=='string'||s.length>1800))return {status:'scope-unavailable',scopes:[]};
 const seen=new Map();
 for(const raw of report.statements){
  if(/\b(?:mock drill|training exercise|simulation)\b/iu.test(raw))continue;
  const clauses=text(raw.replace(/<[^>]*>/gu,' ')).split(bodyClause).map(text).filter(Boolean);
  if(clauses.length>16)return {status:'scope-unavailable',scopes:[]};
  for(const clause of clauses){
   const firstTrigger=clause.search(eventWord);
   if(firstTrigger<0||historical.test(clause)||
      /\b(?:no|not|never|denied|denies|false|rumou?r|simulated|hypothetical)\b/iu.test(clause.slice(0,firstTrigger).replace(/\bNo\.?\s*\d+\b/giu,''))||
      /\b(?:mock drill|training exercise|simulation)\b/iu.test(clause))continue;
   const record=(scopes)=>{for(const m of scopes){
    const key=sig(m);
    if(!seen.has(key))seen.set(key,{key:m.key,unit:m.unit??null,
     occurrenceDate:m.occurrenceDate??null,method:m.mode,
     clauseSha256:createHash('sha256').update(clause).digest('hex')});
   }};
   record(extracted(clause,report.url,policy,'direct'));
   // Additional bindings require exactly one incident trigger in this
   // clause. Never combine dates or locations from different sentences.
   if([...clause.matchAll(eventWord)].length!==1)continue;
   const normalized=clause.replace(possessiveOperator,'$1$2$4');
   if(normalized!==clause)record(extracted(normalized,report.url,policy,'operator-possessive'));
   for(const m of clause.matchAll(reflexive)){
    const {site,type,kind,referent,tail}=m.groups;
    if(type.toLowerCase().replace(/^(?:coal|underground) /u,'')!==referent.toLowerCase().replace(/^(?:coal|underground) /u,''))continue;
    record(extracted(`An ${kind} occurred at ${site} ${type} ${tail}`,report.url,policy,'same-clause-reference'));
   }
  }
 }
 const scopes=[...seen.values()];
 if(scopes.some((a,i)=>scopes.slice(i+1).some(b=>!scopeCompatible(a,b))))
  return {status:'conflicting-scope',scopes};
 return {status:scopes.length?'scoped':'scope-unavailable',scopes};
}

const clock=t=>Number.isSafeInteger(t)&&t>0;
function eligible(row,referenceMs){
 return clock(row.firstObservedAt)&&clock(row.publishedAt)&&row.publishedAt<=row.firstObservedAt&&
  row.firstObservedAt<=referenceMs;
}

export function compareIncidentReports(a,b,{referenceMs,policy}){
 if(!clock(referenceMs)||!eligible(a,referenceMs)||!eligible(b,referenceMs))return {status:'evidence-out-of-time'};
 if(typeof a.url!=='string'||typeof b.url!=='string'||!a.url||!b.url||a.url===b.url)return {status:'same-or-unverified-report'};
 const left=sourceScopedFacts(a,policy),right=sourceScopedFacts(b,policy);
 if([left,right].some(x=>x.status==='conflicting-scope'))return {status:'conflicting-scope'};
 if(!left.scopes.length||!right.scopes.length)return {status:'missing-source-local-facts'};
 const paired=left.scopes.flatMap(l=>right.scopes.map(r=>[l,r]));
 const exact=paired.find(([l,r])=>scopeCompatible(l,r)&&l.unit&&r.unit&&
  l.occurrenceDate===r.occurrenceDate&&eventDay(l.occurrenceDate)&&
  Date.parse(l.occurrenceDate+'T00:00:00Z')<=Math.min(a.publishedAt,b.publishedAt));
 if(!exact){
  if(paired.every(([l,r])=>!scopeCompatible(l,r)))return {status:'incompatible-physical-facts'};
  return {status:'facility-only-or-undated'};
 }
 // Origin must be verified upstream; absence isn't independent reporting.
 if(a.originVerified!==true||b.originVerified!==true||!a.originId||!b.originId)
  return {status:'common-facts-unverified-origin',evidence:exact};
 if(a.originId===b.originId)return {status:'common-facts-same-origin',evidence:exact};
 return {status:'independent-matching-incident-facts',evidence:exact};
}
