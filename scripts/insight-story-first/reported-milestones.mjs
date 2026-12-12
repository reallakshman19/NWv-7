// Reported procedural milestones within an already source-admitted issue.
 // A stage is a source observation, not proof of completion or causation.
const words=s=>String(s||'').normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)||[];
const common=(a,b)=>[...new Set(a)].filter(t=>b.includes(t)).sort();
const generic=new Set('the a an in on at to as of for by and or is be was been has had have will would could may might can new next former first prime minister president parliament parliamentary government coalition party leader leaders leadership country nations vote confidence election elections sworn office court supreme bill act law amendment constitution assembly legislation legislative state states ratifies ratified ratify ratification assent approval approves approved passes passed passage decision says said reportedly report reports moves move becomes become after before amid over linked india us uk today'.split(' '));
const rules=[
 {family:'leadership',scope:/\b(?:prime minister|PM|president|premier)\b/iu,stages:[
  ['prospective',/\b(?:could be|could become|on course to become|set to become|expected to become|likely to become)\b/iu],
  ['approved',/\b(?:parliament|assembly|legislature)\b.{0,80}\b(?:approves?|approved|elects?|elected|backs?|backed|confirms?|confirmed)\b/iu],
  ['inaugurated',/\b(?:sworn in|takes? office|took office|inaugurated)\b/iu]]},
 {family:'judicial-relief',scope:/\b(?:court|tribunal)\b/iu,stages:[
  ['assurance',/\b(?:court|tribunal)\s+assures?\s+([\p{L}\p{N}-]+)\s+permission\b/iu],
  ['permission',/\b(?:court|tribunal)\s+allows?\s+([\p{L}\p{N}-]+)(?=[,.;]|\s+but\b|$)/iu]]},
 {family:'legislation',scope:/\b(?:bill|amendment|legislation|quota|act|law)\b/iu,stages:[
  ['ratified',/\b(?:ratif(?:y|ies|ied)|ratification)\b/iu],
  ['assent',/\b(?:gives? assent|gave assent|receives? assent|received assent|grants? assent|granted assent|signed into law|becomes law)\b/iu]]}
];
function witnessScope(text,anchor,family,stage,match){
 const t=words(text),a=words(anchor);
 const tokens=common(t,a).filter(x=>x.length>=3&&!generic.has(x));
 // Leadership identity requires a literal proper-name witness in both
 // statements; legislation needs two distinctive subject tokens.
 if(family==='judicial-relief'){
  // Exact explicitly named relief, not another ruling in the same proceeding.
  const object=words(match[1])[0];
  return object&&tokens.includes(object)?[object,...tokens.filter(t=>t!==object)].sort():[];
 }
 if(family!=='leadership')return tokens;
 // Restrict names to the grammatical side of the milestone verb, not a
 // predecessor, commentator, or country mentioned later in the headline.
 const side=stage==='approved'?text.slice(match.index+match[0].length):text.slice(0,match.index);
 const name=stage==='approved'?/^\s*(\p{Lu}[\p{L}\p{M}-]+(?:\s+\p{Lu}[\p{L}\p{M}-]+){0,3})/u.exec(side):
 /(\p{Lu}[\p{L}\p{M}-]+(?:\s+\p{Lu}[\p{L}\p{M}-]+){0,3})\s*(?:(?:was|is|has been|had been)\s*)?$/u.exec(side);
 const subject=words(name?.[1]);
 const last=subject.at(-1);
 return last&&tokens.includes(last)?[last]:[];
}
export function buildReportedMilestones(days,anchorTitle){
 const observations=[];
 for(const day of days||[])for(const angle of day.angles||[])for(const c of angle.contributions||[])for(const st of c.sourceStatements||[]){
  if(!st.text||!st.url||!Number.isFinite(st.publishedAt)||!c.sources?.some(s=>s.url===st.url&&s.publishedAt===st.publishedAt))continue;
  for(const rule of rules){
   if(!rule.scope.test(st.text)||/\b(?:denied|denies|not yet|unlikely|rumou?r|allegedly)\b/iu.test(st.text))continue;
   const matches=rule.stages.map(([stage,re],order)=>({stage,order,match:re.exec(st.text)})).filter(x=>x.match);
   if(matches.length!==1)continue;
   const {stage,order,match}=matches[0],scope=witnessScope(st.text,anchorTitle,rule.family,stage,match);
   if(scope.length<(rule.family==='leadership'?1:2))continue;
   observations.push({family:rule.family,stage,order,scope,...(rule.family==='judicial-relief'?{relief:words(match[1])[0]}:{}),verb:match[0],key:c.key,text:st.text,url:st.url,reportedAt:st.publishedAt});
  }
 }
 observations.sort((a,b)=>a.reportedAt-b.reportedAt||a.url.localeCompare(b.url)||a.key.localeCompare(b.key));
 const first=new Map();
 for(const after of observations){
  for(const before of observations){
   if(before.reportedAt>=after.reportedAt)break;
   if(before.family!==after.family||before.order>=after.order||before.url===after.url)continue;
   if(after.family==='judicial-relief'&&before.relief!==after.relief)continue;
   const scope=common(before.scope,after.scope);
   if(scope.length<(after.family==='leadership'?1:2))continue;
   const key=JSON.stringify([after.family,before.stage,after.stage,scope]);
   if(!first.has(key))first.set(key,{kind:'reported-procedural-progression',family:after.family,scope,from:before.stage,to:after.stage,before,after});
  }
 }
 return [...first.values()].sort((a,b)=>a.after.reportedAt-b.after.reportedAt||a.before.reportedAt-b.before.reportedAt||a.family.localeCompare(b.family));
}
