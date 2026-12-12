// Extractive briefing of first observed distinct contribution keys.
// This is reported information, not independent proof of event evolution.
import {issueClaimIdentity} from './issue-claim-identity.mjs';
const normalize=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const sort=(a,b)=>a.reportedAt-b.reportedAt||a.url.localeCompare(b.url)||a.key.localeCompare(b.key)||a.text.localeCompare(b.text);
export function buildIssueInformation(days){
 const byKey=new Map(),seenText=new Set();
 for(const day of days)for(const angle of day.angles)for(const c of angle.contributions){
  for(const st of c.sourceStatements||[]){
   if(!st.text||!st.url||!Number.isFinite(st.publishedAt)||!c.sources.some(s=>s.url===st.url&&s.publishedAt===st.publishedAt))continue;
   const typed=(c.typedStatements||[]).filter(t=>t.url===st.url&&t.publishedAt===st.publishedAt&&t.text===st.text).map(t=>t.key);
   // A grouped contribution can contain several distinct typed facts. Preserve
   // each first source witness instead of allowing the group key to erase it.
   for(const identity of typed.length?[...new Set(typed.map(raw=>issueClaimIdentity(raw,st.text)))]:[c.key]){
    const witness={key:c.key,identity,text:st.text,url:st.url,reportedAt:st.publishedAt,typed:typed.length>0,angle:angle.label};
    const prior=byKey.get(identity);
    if(!prior||sort(witness,prior)<0)byKey.set(identity,witness);
   }
  }
 }
 const first=[];
 for(const item of [...byKey.values()].sort(sort)){
  const text=normalize(item.text),identity=item.typed?JSON.stringify([text,item.identity]):text;if(!text||seenText.has(identity))continue;
  seenText.add(identity);first.push(item);
 }
 const buckets=new Map();
 for(const item of first){const day=new Date(item.reportedAt).toISOString().slice(0,10);const list=buckets.get(day)||[];list.push(item);buckets.set(day,list);}
 const chronology=[...buckets].map(([day,items])=>{
  // One source-custodied witness per angle with a first-observed contribution.
  // The angle may have appeared before: this is new reporting, not a new event.
  const angles=new Map();
  for(const item of items){
   if(!item.angle)continue;
   const prior=angles.get(item.angle);
   if(prior)prior.contributions++;
   else angles.set(item.angle,{label:item.angle,key:item.key,url:item.url,reportedAt:item.reportedAt,contributions:1});
  }
  const lead=[...items].sort((a,b)=>Number(b.typed)-Number(a.typed)||sort(a,b))[0];
  return {day,contributionCount:items.length,lead,firstContributionKeys:[...new Set(items.map(x=>x.key))],firstAngles:[...angles.values()]};
 });
 return {version:1,distinctContributionCount:first.length,contributionDays:chronology.length,chronology};
}
