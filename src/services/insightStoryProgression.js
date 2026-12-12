import {editorialFrame} from './insightEditorialAngles.js';
import {publisherHeadlineBody} from '../insight/src/cluster/publisherHeadline.js';
import {ownSourceText} from './insightStoryContext.js';

const key=text=>String(text||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const contains=(text,part)=>Boolean(part&&(' '+key(text)+' ').includes(' '+part+' '));
const valid=row=>Boolean(row?.id&&row.url&&row.title&&!row.hidden&&Number(row.publishedAt)>0);
const directWitness=(before,after,edges=[])=>[before,after].find(row=>row.threadReference?.relation==='thread'&&row.threadReference.anchorReportId===(row===before?after.id:before.id))?.threadReference||edges.find(edge=>(edge.localId===before.id&&edge.peerId===after.id)||(edge.peerId===before.id&&edge.localId===after.id));
const affirmative=frame=>frame&&frame.polarity==='affirmative';
function appointmentDecision(before,after,witness){
 const a=before.frame,b=after.frame;
 if(!affirmative(a)||!affirmative(b)||a.frameId!=='appointment'||b.frameId!=='appointment'||a.stage!=='prospective'||b.stage!=='decision'||b.modality!=='reported')return null;
 // Naming a designate is already an appointment announcement. Compare
 // only an explicit prospective construction with an explicit decision.
 if(!/^to (?:be|succeed)\b/iu.test(a.roles?.action||'')||!/^appointed$/iu.test(b.roles?.action||''))return null;
 const name=(b.roles?.subject||'').split(',')[0].trim(),person=key(name);
 if(!/^(?:\p{Lu}[\p{Ll}\p{M}'’-]+\s+){1,3}\p{Lu}[\p{Ll}\p{M}'’-]+$/u.test(name))return null;
 const office=key(b.roles?.object);
 const beforeOffice=key(a.roles?.object).replace(/^next /u,'');
 if(!office||!(beforeOffice===office||beforeOffice.endsWith(' as '+office))||!key(a.roles?.subject).endsWith(person))return null;
 const anchors=new Set((witness.evidence||[]).map(key));
 if(!anchors.has(person)||!anchors.has(office))return null;
 return {family:'office-appointment',subject:name,object:b.roles.object,stage:'reported appointment decision'};
}
function leadershipDecision(before,after,witness){
 const a=before.frame,b=after.frame;
 if(!affirmative(a)||!affirmative(b)||a.frameId!=='leadership-prospect'||a.modality!=='prospective'||b.frameId!=='confidence'||b.stage!=='decision'||b.modality!=='reported')return null;
 // The office holder is the object of the parliamentary action, not the
 // grammatical subject. Match both explicit jurisdiction and office.
 const prior=/^(?<person>[\p{L}'’-]+(?:\s+[\p{L}'’-]+){0,2})\s+on course to become\s+(?<country>[\p{L}'’-]+(?:\s+[\p{L}'’-]+){0,2})\s+(?:PM|Prime Minister)(?:,\s*ousting\s+(?<incumbent>[\p{L}'’-]+(?:\s+[\p{L}'’-]+){0,2}))?$/iu.exec(before.text)?.groups;
 const current=/^(?<country>[\p{L}'’-]+(?:\s+[\p{L}'’-]+){0,2})\s+Parliament\s+approves\s+(?<person>[\p{L}'’-]+(?:\s+[\p{L}'’-]+){0,2})\s+as\s+(?:PM|Prime Minister)(?:,\s*ousting\s+(?<incumbent>[\p{L}'’-]+(?:\s+[\p{L}'’-]+){0,2}))?$/iu.exec(after.text)?.groups;
 if(!prior||!current||key(prior.person)!==key(current.person)||key(prior.country)!==key(current.country))return null;
 // A single surname needs a second explicit identity anchor, not a loose
 // token overlap. The incumbent is named by both sources and the link.
 if(key(prior.person).split(' ').length===1){
  if(!prior.incumbent||key(prior.incumbent)!==key(current.incumbent)||!(witness.evidence||[]).some(x=>contains(x,key(prior.incumbent))))return null;
 }
 return {family:'leadership-decision',subject:current.person,object:current.country+' Prime Minister',stage:'reported parliamentary decision'};
}
export function reportedStageProgressions(event){
 const reports=(event?.reports||[]).filter(valid);
 const lead=reports.find(row=>row.id===event?.lead?.id);
 if(!lead||!event.leadMatchesHeadline)return [];
 const after={row:lead,text:publisherHeadlineBody(lead)};
 if(!ownSourceText(after.row,after.text))return [];
 after.frame=editorialFrame(after.row,after.text);
 const candidates=[];
 for(const row of reports){
  if(row.id===lead.id||row.url===lead.url||Number(row.publishedAt)>=Number(lead.publishedAt))continue;
  const witness=directWitness(row,lead,event.internalThreadWitnesses||[]);if(!witness)continue;
  const before={row,text:publisherHeadlineBody(row)};
  if(!ownSourceText(before.row,before.text))continue;
  before.frame=editorialFrame(before.row,before.text);
  const progression=appointmentDecision(before,after,witness)||leadershipDecision(before,after,witness);
  if(progression)candidates.push({before,after,...progression,witness});
 }
 // Several earlier forecasts of one reported decision are not several
 // developments. Keep the latest explicitly matched source witness.
 candidates.sort((a,b)=>Number(b.before.row.publishedAt)-Number(a.before.row.publishedAt)||String(a.before.row.id).localeCompare(String(b.before.row.id)));
 return candidates.slice(0,1);
}
