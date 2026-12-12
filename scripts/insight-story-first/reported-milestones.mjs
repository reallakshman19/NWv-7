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
 {family:'legislation',scope:/\b(?:bill|amendment|legislation|quota|act|law)\b/iu,stages:[
  ['ratified',/\b(?:ratif(?:y|ies|ied)|ratification)\b/iu],
  ['assent',/\b(?:gives? assent|gave assent|receives? assent|received assent|grants? assent|granted assent|signed into law|becomes law)\b/iu]]}
];
function witnessScope(text,anchor,family){
 const t=words(text),a=words(anchor);
 const tokens=common(t,a).filter(x=>x.length>=3&&!generic.has(x));
 // Leadership identity requires a literal proper-name witness in both
 // statements; legislation needs two distinctive subject tokens.
 const proper=[...String(text).matchAll(/\b\p{Lu}[\p{L}\p{M}-]{2,}\b/gu)].flatMap(m=>words(m[0]));
 return family==='leadership'?tokens.filter(x=>proper.includes(x)):tokens;
}
export function buildReportedMilestones(days,anchorTitle){
 const observations=[];
 for(const day of days||[])for(const angle of day.angles||[])for(const c of angle.contributions||[])for(const st of c.sourceStatements||[]){
  if(!st.text||!st.url||!Number.isFinite(st.publishedAt)||!c.sources?.some(s=>s.url===st.url&&s.publishedAt===st.publishedAt))continue;
  for(const rule of rules){
   if(!rule.scope.test(st.text)||/\b(?:denied|denies|not yet|unlikely|rumou?r|allegedly)\b/iu.test(st.text))continue;
   const matches=rule.stages.map(([stage,re],order)=>({stage,order,match:re.exec(st.text)})).filter(x=>x.match);
   if(matches.length!==1)continue;
   const {stage,order,match}=matches[0],scope=witnessScope(st.text,anchorTitle,rule.family);
   if(scope.length<(rule.family==='leadership'?1:2))continue;
   observations.push({family:rule.family,stage,order,scope,verb:match[0],key:c.key,text:st.text,url:st.url,reportedAt:st.publishedAt});
  }
 }
 observations.sort((a,b)=>a.reportedAt-b.reportedAt||a.url.localeCompare(b.url)||a.key.localeCompare(b.key));
 const first=new Map();
 for(const after of observations){
  for(const before of observations){
   if(before.reportedAt>=after.reportedAt)break;
   if(before.family!==after.family||before.order>=after.order||before.url===after.url)continue;
   const scope=common(before.scope,after.scope);
   if(scope.length<(after.family==='leadership'?1:2))continue;
   const key=JSON.stringify([after.family,before.stage,after.stage,scope]);
   if(!first.has(key))first.set(key,{kind:'reported-procedural-progression',family:after.family,scope,from:before.stage,to:after.stage,before,after});
  }
 }
 return [...first.values()].sort((a,b)=>a.after.reportedAt-b.after.reportedAt||a.before.reportedAt-b.before.reportedAt||a.family.localeCompare(b.family));
}
