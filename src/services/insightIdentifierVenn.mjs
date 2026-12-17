import {parentIncidentMentions} from './newsIntelligence/parentIncident.mjs';

const DAY=86400000;
const scopePolicy={nonPlaceWords:['company','minister','workers','authorities','officials','police']};
const fields=[
 ['country','Location','Named region',1],['locality','Location','Named locality',2],['asset','Location','Exact site / unit',3],
 ['actor','Who','Reported actor',2],['speaker','Who','Attributed speaker',2],['other','Who','Other reported actor',2],
 ['event','What','Occurrence type',1],['action','What','Reported action',1],['angle','What','Coverage angle',1],
 ['incidentDay','When','Explicit incident date',6],['reportDay','When','Publication day (UTC)',0],['window','When','Reporting window (UTC)',0],
];
const clean=x=>typeof x==='string'?x.normalize('NFKC').trim().replace(/\s+/gu,' ').slice(0,160):'';
const key=x=>clean(x).toLowerCase();
const day=x=>Number.isFinite(x)&&Math.abs(x)<=8640000000000000?new Date(x).toISOString().slice(0,10):'';
const agreed=values=>[...new Set(values.filter(Boolean))].length===1?values.find(Boolean):'';
const field=(value,link,origin)=>value?{value,link,origin}:null;
const sourceUrl=x=>{try{const u=new URL(x);return /^https?:$/u.test(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}};
function publishedRows(story,detail){
 if(detail?.id!==story?.id||!sourceUrl(story?.anchorUrl)||!Array.isArray(detail.days))return [];
 const url=story.anchorUrl, selected=[];
 for(const bucket of detail.days.slice(0,45))for(const angle of (bucket.angles??[]).slice(0,40))for(const c of (angle.contributions??[]).slice(0,30)){
  const sources=(c.sources??[]).filter(s=>s.url===url&&Number.isFinite(s.publishedAt));
  if(!sources.length)continue;
  const statements=(c.sourceStatements??[]).filter(s=>s.url===url&&sources.some(x=>x.publishedAt===s.publishedAt));
  const typed=(c.typedStatements??[]).flatMap(s=>{
   if(s.url!==url||!sources.some(x=>x.publishedAt===s.publishedAt)||!statements.some(x=>x.publishedAt===s.publishedAt&&x.text===s.text))return [];
   if(typeof s.key!=='string'||s.key.length>4500)return [];
   try{
    const parts=JSON.parse(s.key);
    const actor=Array.isArray(parts?.[6])?clean(parts[6].filter(x=>typeof x==='string').join(' ')):'';
    return parts?.[5]==='affirmative'?[{actor,role:clean(parts[0]),action:clean(parts[3]),attributed:parts[0]==='attributed-position'}]:[];
   }catch{return [];}
  });
  selected.push({angle:clean(angle.label),sources,statements,typed});
 }
 return selected;
}
// An anchor's own reports supply identity; background material visible in
// both briefs cannot make the two anchors appear to be the same occurrence.
export function buildInsightIdentifierProfile(story,detail){
 const link=sourceUrl(story?.anchorUrl),rows=publishedRows(story,detail);
 const texts=[...new Set(rows.flatMap(r=>r.statements.map(s=>s.text)).filter(x=>typeof x==='string'&&x.length<=500))];
 const mentions=texts.flatMap(summary=>parentIncidentMentions({url:link,summary},scopePolicy));
 const explicit=mentions.filter(m=>m.binding==='explicit-facility'&&m.unit);
 const typed=rows.flatMap(r=>r.typed);
 const speakers=[...new Set(typed.filter(x=>x.attributed).map(x=>x.actor).filter(Boolean))];
 const actors=[...new Set(typed.filter(x=>!x.attributed).map(x=>x.actor).filter(x=>x&&!speakers.includes(x)))];
 const clocks=[...new Set(rows.flatMap(r=>r.sources.map(s=>s.publishedAt)))];
 const publishedSingletons=detail?.id===story?.id&&Array.isArray(detail?.evolution?.occurrenceGroups)?detail.evolution.occurrenceGroups.filter(g=>g.reportUrls?.length===1&&g.reportUrls[0]===story.anchorUrl&&g.firstReportedAt===g.lastReportedAt).map(g=>g.firstReportedAt).filter(Number.isFinite):[];
 const reportDay=agreed((clocks.length?clocks:publishedSingletons).map(day));
 const validDays=(detail?.id===story?.id&&Array.isArray(detail?.days)?detail.days:[]).map(x=>x.day).filter(x=>/^\d{4}-\d{2}-\d{2}$/u.test(x)).sort();
 const window=validDays.length>0?(validDays[0]===validDays.at(-1)?validDays[0]:validDays[0]+' to '+validDays.at(-1)):'';
 const assetKeys=explicit.map(m=>JSON.stringify([m.siteType,m.site,m.unit]));
 const assetKey=agreed(assetKeys);
 const asset=assetKey?explicit.find(m=>JSON.stringify([m.siteType,m.site,m.unit])===assetKey):null;
 const site=asset?asset.site+' No. '+asset.unit+' · '+asset.siteType:'';
 const eventKind=asset?agreed(explicit.map(m=>m.phenomenon)):'';
 const incidentDay=asset&&eventKind?agreed(explicit.map(m=>m.occurrenceDate)):'';
 const extraPlaces=texts.flatMap(s=>[...s.matchAll(/\b(?:in|near)\s+((?:[\p{Lu}][\p{L}'’-]+)(?:\s+[\p{Lu}][\p{L}'’-]+){0,2})\s+(district|province|county|state|region)\b/gu)].map(m=>m[1]+' '+m[2]));
 const civic=agreed(mentions.filter(m=>m.binding==='named-event').map(m=>m.site));
 const headline=detail?.id===story?.id&&link&&clean(detail.title)===clean(story.title)?clean(story.title):'';
 const titleMentions=headline?parentIncidentMentions({url:link,title:headline},scopePolicy):[];
 const headPlace=!civic?agreed(titleMentions.filter(m=>m.binding==='named-event').map(m=>m.site)):'';
 const bodyEvent=agreed(mentions.map(m=>m.phenomenon)),headEvent=bodyEvent?'':agreed(titleMentions.map(m=>m.phenomenon));
 const values={country:agreed(extraPlaces),locality:civic||headPlace,asset:site,actor:actors[0],speaker:speakers.length===1?speakers[0]:'',other:actors.length===2?actors[1]:'',
  event:bodyEvent||headEvent,action:agreed(typed.map(x=>x.action)),angle:agreed(rows.map(r=>r.angle)),incidentDay,reportDay,window};
 const isNamed=value=>Boolean(value&&texts.some(t=>value.split(' ').every(token=>t.split(/[^\p{L}\p{N}]+/u).some(w=>w.toLowerCase()===token&&/^\p{Lu}/u.test(w)))));
 return {reportDay,occurrence:{assetKey,eventKind},slots:fields.map(([id,group,label,weight])=>({id,group,label,weight:group==='Who'&&!isNamed(values[id])||id==='locality'&&headPlace?1:weight,evidence:field(clean(values[id]),id==='window'?null:link,id==='locality'&&headPlace||id==='event'&&headEvent?'Headline only':id==='window'?'Briefing coverage':id==='reportDay'&&!clocks.length?'Published report record':'Anchor source')}))};
}
export function compareInsightIdentifierProfiles(left,right){
 const gap=left.reportDay&&right.reportDay?Math.abs(Date.parse(left.reportDay)-Date.parse(right.reportDay))/DAY:null;
 const dayNumber=Number.isFinite(gap)?gap+1:null;
 const factor=dayNumber===null?null:Math.max(0,(14-dayNumber)/13);
 const rs=new Map(right.slots.map(s=>[s.id,s]));
 const differentOccurrence=Boolean(left.occurrence?.eventKind&&right.occurrence?.eventKind&&left.occurrence.eventKind!==right.occurrence.eventKind);
 const dateScopeAgrees=Boolean(left.occurrence?.assetKey&&left.occurrence.assetKey===right.occurrence?.assetKey&&left.occurrence?.eventKind&&left.occurrence.eventKind===right.occurrence?.eventKind);
 const conflict=differentOccurrence||['asset','incidentDay'].some(id=>{
  const a=left.slots.find(s=>s.id===id)?.evidence?.value,b=rs.get(id)?.evidence?.value;
  return Boolean(a&&b&&key(a)!==key(b));
 });
 const rows=left.slots.map(({id,group,label,weight,evidence:a})=>{
  const b=rs.get(id)?.evidence??null,matching=Boolean(a&&b&&key(a.value)===key(b.value));
  const withheld=id==='incidentDay'&&matching&&!dateScopeAgrees;
  const base=matching&&!withheld?Math.min(weight,rs.get(id)?.weight??0):0;
  const adjusted=matching&&base>0?(id==='incidentDay'?base:factor===null?null:base*factor):0;
  return {id,group,label,a,b,matching,base,adjusted,withheld};
 });
 return {rows,factor,conflict,dayNumber,shared:rows.filter(x=>x.matching).length,leftOnly:rows.filter(x=>x.a&&!x.matching).length,rightOnly:rows.filter(x=>x.b&&!x.matching).length,
  neither:rows.filter(x=>!x.a&&!x.b).length,base:rows.reduce((n,x)=>n+x.base,0),adjusted:rows.reduce((n,x)=>n+(x.adjusted??0),0),pending:rows.some(x=>x.adjusted===null)};
}
