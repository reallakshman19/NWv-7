// Stable, explicitly named procedural/operational objects, not a fuzzy
// topic or a physical incident date borrowed from a publication clock.
import {isAssertedIncidentScope} from '../../utils/incidentDateScope.js';
import {bilateralProcessScope,bilateralProcessTransition} from './bilateralProcessScope.mjs';
const clean=s=>String(s??'').normalize('NFKC').replace(/<[^>]+>/gu,' ').replace(/\s+/gu,' ').trim();
const norm=s=>clean(s).toLowerCase().replace(/[’']/gu,"'");
const nonAsserted=/\b(?:will|would|could|might|may|expected|likely|plans? to|set to|proposed to|calls? for|urges?|seeks? to|ahead of|anniversary|years? ago|rumou?r)\b/iu;
const proper=String.raw`[\p{Lu}][\p{L}\p{M}'’-]*(?:\s+[\p{Lu}][\p{L}\p{M}'’-]*){0,5}`;
const iso=/\b(?:outage on (20\d{2}-\d{2}-\d{2})|(20\d{2}-\d{2}-\d{2}) outage)\b/giu;
const rules=[
 {family:'fiscal-budget',object:new RegExp(String.raw`\b(${proper})['’]s\s+(?:\p{Lu}[\p{L}'’-]+\s+){0,3}[^.;]{0,75}?\b(20\d{2})\s+budget\b`,'gu'),scope:m=>[norm(m[1]),m[2]],stages:[['introduced',/\b(?:introduces?|introduced|tables?|tabled|presents?|presented)\b/iu],['adopted',/\b(?:adopts?|adopted|passes?|passed|approves?|approved)\b/iu],['enacted',/\b(?:enacts?|enacted|decrees?|decreed|signed into law)\b/iu]],transitions:['introduced>adopted','adopted>enacted','introduced>enacted']},
 {family:'numbered-instrument',object:new RegExp(String.raw`\b(${proper}\s+(?:Bill|Act|Amendment))\s*,?\s*(20\d{2})\b`,'gu'),scope:m=>[norm(m[1]).replace(/\s+(?:bill|act|amendment)$/u,''),m[2]],needsJurisdiction:true,stages:[['ratified',/\b(?:ratifies?|ratified|ratification)\b/iu],['assent',/\b(?:grants? assent|granted assent|receives? assent|received assent|gives? assent|gave assent|signed into law)\b/iu]],transitions:['ratified>assent']},
 {family:'named-infrastructure',object:new RegExp(String.raw`(?<![\p{L}\p{N}-])(${proper}\s+(?:Expressway|Airport|Railway|Bridge|Tunnel))\b`,'gu'),scope:m=>[norm(m[1])],needsJurisdiction:true,stages:[['approved',/\b(?:approves?|approved|approval)\b/iu],['commissioned',/\b(?:inaugurates?|inaugurated|commissioned|opened to traffic)\b/iu]],transitions:['approved>commissioned']},
 {family:'docket',object:/\b(?:Case|Petition|Appeal)\s+(?:No\.?|Number)\s*([A-Z0-9][A-Z0-9/-]{3,40})\b/gu,scope:m=>[norm(m[1])],needsJurisdiction:true,needsCourt:true,stages:[['filed',/\b(?:filed|lodged)\b/iu],['decided',/\b(?:court dismissed|court grants?|court granted|court allowed|court ruled)\b/iu]],transitions:['filed>decided']},
 {family:'dated-service-outage',object:new RegExp(String.raw`\b(${proper}(?:,\s*${proper}){0,4}(?:\s+(?:and|&)\s+${proper})?)\s+(?=(?:were\s+|are\s+|is\s+)?(?:down|restored|recovered|face|faced|experience|experienced)\b)`,'gu'),scope:m=>norm(m[1]).split(/\s*(?:,|\band\b|&)\s*/u).filter(Boolean).sort(),date:true,stages:[['outage',/\b(?:down|outage|disruption)\b/iu],['restored',/\b(?:restored|recovered|service resumed)\b/iu]],transitions:['outage>restored']}
];
export function extractMaterialProcess(text,policy){
 const s=clean(text);
 if(!policy||!Array.isArray(policy.families)||!Array.isArray(policy.jurisdictions)||!s||s.length>500||/\b(?:another|separate|different|whereas|unlike)\b/iu.test(s)||
  !isAssertedIncidentScope(s)||nonAsserted.test(s))return null;
 const out=[];
 if(policy.families.includes('bilateral-instrument')){const b=bilateralProcessScope(s,policy.mentionPolicy);if(b)out.push(b);}
 for(const rule of rules){
  if(!policy.families.includes(rule.family))continue;
  const matches=[...s.matchAll(rule.object)];
  if(matches.length!==1)continue;
  const match=matches[0],scope=rule.scope(match);
  if(rule.family==='named-infrastructure'&&/\b(?:approves?|approved|inaugurates?|inaugurated|commissioned)\b/iu.test(match[1]))continue;
  if(scope.some(x=>!x)||!scope.length)continue;
  if(rule.family==='fiscal-budget'&&!policy.jurisdictions.some(j=>norm(j)===scope[0]))continue;
  if(rule.needsJurisdiction){
   const locations=policy.jurisdictions.filter(j=>new RegExp('(?:^|[^\\p{L}])'+String(j).replace(/[.*+?^$\{\}()|[\]\\]/gu,'\\$&')+'(?:$|[^\\p{L}])','iu').test(s));
   if(locations.length!==1)continue;scope.push(norm(locations[0]));
  }
  if(rule.needsCourt){
   const courts=[...s.matchAll(new RegExp(String.raw`\b(${proper}\s+(?:High Court|Supreme Court|Court of Appeals|Tribunal))\b`,'gu'))];
   if(courts.length!==1)continue;scope.push(norm(courts[0][1]));
  }
  if(rule.date){
   const dates=[...new Set([...s.matchAll(iso)].map(m=>m[1]??m[2]))];
   if(dates.length!==1)continue;
   const date=new Date(dates[0]+'T00:00:00Z');
   if(!Number.isFinite(+date)||date.toISOString().slice(0,10)!==dates[0])continue;
   scope.push(dates[0]);
  }
  let stages=rule.stages.filter(([,re])=>re.test(s));
  if(rule.date&&stages.length===2&&/\b(?:restored|recovered|service resumed)\s+after\b/iu.test(s))stages=stages.filter(([stage])=>stage==='restored');
  if(stages.length!==1)continue;
  if(rule.family==='named-infrastructure'){
   // Require the milestone to govern this named object, not an earlier
   // unrelated project. Only currency/length qualifiers can intervene.
   const verb=stages[0][0]==='approved'?'(?:approves?|approved)':'(?:inaugurates?|inaugurated|commissioned|opened to traffic)';
   const pre=s.slice(0,match.index),post=s.slice(match.index+match[0].length);
   const before=new RegExp(verb+String.raw`\s+(?:(?:the|new|proposed)\s+)?(?:(?:₹|Rs\.?|\$)?\s*[\d,.]+(?:[- ]?(?:cr|crore|km|million|billion))?\s+)?$`,'iu');
   const after=new RegExp(String.raw`^\s+(?:(?:is|was|has been|had been)\s+)?`+verb+String.raw`\b`,'iu');
   if(!before.test(pre)&&!after.test(post))continue;
  }
  out.push({family:rule.family,scope:JSON.stringify([rule.family,...scope]),stage:stages[0][0],span:s});
 }
 return out.length===1?out[0]:null;
}
export function allowedProcessTransition(before,after){
 if(bilateralProcessTransition(before,after))return true;
 return Boolean(before&&after&&before.scope===after.scope&&before.family===after.family&&
  rules.find(r=>r.family===before.family)?.transitions.includes(before.stage+'>'+after.stage));
}
export function reportMaterialProcess(report,policy){
 const sentences=clean(report?.summary).split(/(?<!\b[A-Z]\.[A-Z])(?<=[.!?;])\s+/u);
 const headline=extractMaterialProcess(clean(report?.title),policy);
 const leads=sentences.map(t=>extractMaterialProcess(t,policy)).filter(Boolean);
 // A bilateral instrument must be the primary asserted headline milestone;
 // a market story, summit roundup or future headline may mention it in context.
 const matches=[headline,...leads.filter(x=>x.family!=='bilateral-instrument'||headline?.family==='bilateral-instrument')].filter(Boolean);
 if(!matches.length||new Set(matches.map(r=>r.scope)).size!==1||new Set(matches.map(r=>r.stage)).size!==1)return null;
 return matches[0];
}
