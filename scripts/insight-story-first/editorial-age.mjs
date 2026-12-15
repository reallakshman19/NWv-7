// Reuse source-local claim/milestone intelligence; never use fetch, rank or observation timestamps.
import {validateAgePolicy} from '../../src/services/insightAgeRanking.mjs';
const encode=JSON.stringify;
export function deriveEditorialAge(detail,referenceMs,policy,priorStory){
 const p=validateAgePolicy(policy),valid=t=>Number.isFinite(t)&&t>0&&t<=referenceMs;
 const sources=new Map();
 for(const day of detail.days||[])for(const angle of day.angles||[])for(const c of angle.contributions||[])for(const s of c.sourceStatements||[]){
  if(s.url&&s.text&&valid(s.publishedAt)&&c.sources?.some(x=>x.url===s.url&&x.publishedAt===s.publishedAt))sources.set(encode([s.url,s.publishedAt,s.text]),s.publishedAt);
 }
 const witnessed=w=>Boolean(w&&sources.has(encode([w.url,w.reportedAt,w.text])));
 const sameScope=priorStory?.memberUrls?.length===detail.memberUrls.length&&priorStory.memberUrls.every(u=>detail.memberUrls.includes(u));
 const sameAnchor=priorStory?.anchorUrl===detail.anchorUrl&&priorStory?.memberUrls?.includes(detail.anchorUrl)&&detail.memberUrls.includes(detail.anchorUrl);
 const prior=priorStory?.id===detail.id&&(sameAnchor||sameScope)?priorStory.editorialAge:null;
 const clocks=[...sources.values(),prior?.firstSourceAt].filter(valid);
 const firstSourceAt=clocks.length?Math.min(...clocks):null;
 const events=new Map();
 for(const event of prior?.materialEvents||[])if(event.key&&valid(event.reportedAt))events.set(event.key,event);
 const accept=(key,before,after,kind)=>{
  if(!witnessed(before)||!witnessed(after)||before.reportedAt>=after.reportedAt)return;
  const old=events.get(key);
  if(!old||after.reportedAt<old.reportedAt)events.set(key,{key,reportedAt:after.reportedAt,url:after.url,kind});
 };
 for(const d of detail.knowledgeState?.differences||[]){
  if(d.fields?.some(f=>p.resetDifferenceFields.includes(f)))accept(encode(['difference',d.scope,d.fields,d.after?.key]),d.before,d.after,'reported-change');
 }
 for(const m of detail.reportedMilestones||[])accept(encode(['milestone',m.family,m.scope,m.to]),m.before,m.after,'reported-progression');
 // Keep earliest witness for each material event. Retention or republication
 // must not make the same known state new. Scope continuity is explicit.
 const materialEvents=[...events.values()].sort((a,b)=>a.reportedAt-b.reportedAt||a.key.localeCompare(b.key));
 return {firstSourceAt,lastMaterialAt:materialEvents.at(-1)?.reportedAt??null,materialEvents};
}
