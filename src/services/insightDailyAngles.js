// Pure reader projection: no NLP, rank scoring or network access.
// Upstream evidence groups retain modality, polarity, changed quantities and
// distinct source claims. Consolidation here is only exact claim identity.
import {annotateMaterialDevelopments} from './insightMaterialDevelopments.js';
const normalize=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').trim();
const dateOf=stamp=>Number.isFinite(Number(stamp))&&Number(stamp)>0?new Date(Number(stamp)).toISOString().slice(0,10):null;
function source(row,origin,originEvidence){const credit=originEvidence?.(row);return {url:row.url,title:row.title,publisher:row.publisher||row.source||null,publishedAt:Number(row.publishedAt),...(origin?{reportingOrigin:origin(row)||null}:{}),...(credit?{originEvidence:{agency:credit.agency||null,kind:credit.kind,relay:Boolean(credit.relay)}}:{}),...(Array.isArray(row.acquisitionFeedUrls)&&row.acquisitionFeedUrls.length?{acquisitionFeedUrls:row.acquisitionFeedUrls}: {})};}
export function projectDailyAngles(groups,claimKey,procedureKey,origin,originEvidence){
  const claims=new Map();
  for(const group of groups||[]){
    for(const item of group.contributions||[]){
      const label=item.evidence?.label||group.evidence?.label;
      const text=item.evidence?.scope,day=dateOf(item.row?.publishedAt);
      if(!text||!day||!item.row?.url||!label)continue;
      // Preserve distinct dated scope, polarity, quantity and attribution.
      const semantic=item.claims?.length?item.claims.map(c=>JSON.stringify([c.predicate,c.state,c.modality,c.polarity,c.actor,c.object,c.quantities,c.timeScope])).sort():[];
      const typed=claimKey?(item.claims||[]).filter(c=>c.basis!=='role-action'&&c.actor?.length&&c.object?.length).map(claimKey).sort():[];
      // Canonical typed identity consolidates paraphrases across publishers and labels.
      const procedure=procedureKey?.(text,item.row);
      const correction=item.evidence?.basis==='explicit-source-correction'||/^(?:correction|corrected|retraction|withdrawal)\s*[:—–-]\s*\S/iu.test(text);
      const key=correction?JSON.stringify(['explicit-correction',normalize(text),typed]):procedure?JSON.stringify(['procedure',procedure]):typed.length?JSON.stringify(['typed',[...new Set(typed)]]):JSON.stringify(['source-text',normalize(text),semantic,item.evidence?.modality||null,item.evidence?.polarity||null]);
      const sources=[item.row,...(item.observations||[]).map(o=>o.row)].filter(r=>r?.url&&dateOf(r.publishedAt));
      const prior=claims.get(key)||{key,label:correction?'Correction / retraction':label,text,modality:item.evidence?.modality||null,polarity:item.evidence?.polarity||null,sources:[],sourceStatements:[]};
      // Preserve the exact source text for each contributing publisher;
      // attribution must not imply that every report used the same wording.
      for(const observation of [{row:item.row,evidence:item.evidence},...(item.observations||[])]){
       const statement=observation.evidence?.scope, url=observation.row?.url;
       if(statement&&url&&!prior.sourceStatements.some(s=>s.url===url&&s.text===statement&&s.publishedAt===Number(observation.row.publishedAt)))prior.sourceStatements.push({url,text:statement,publishedAt:Number(observation.row.publishedAt)});
      }
      for(const row of sources){const s=source(row,origin,originEvidence);if(!prior.sources.some(v=>v.url===s.url&&v.publishedAt===s.publishedAt))prior.sources.push(s);}
      claims.set(key,prior);
    }
  }
  // Flag source positions that differ on the exact same typed dated
  // proposition. Negative/qualified is not automatically a contradiction.
  markDifferingPositions([...claims.values()]);
  for(const item of claims.values()){
    item.sources.sort((a,b)=>a.publishedAt-b.publishedAt||a.url.localeCompare(b.url));
    item.sourceStatements.sort((a,b)=>a.publishedAt-b.publishedAt||a.url.localeCompare(b.url)||a.text.localeCompare(b.text));
  }
  annotateMaterialDevelopments([...claims.values()]);
  const days=new Map();
  for(const item of claims.values()){
    const day=dateOf(item.sources[0]?.publishedAt);if(!day)continue;
    if(!days.has(day))days.set(day,new Map());
    const angles=days.get(day);if(!angles.has(item.label))angles.set(item.label,[]);
    angles.get(item.label).push(item);
  }
  return [...days].sort(([a],[b])=>b.localeCompare(a)).map(([day,angles])=>{
    const groups=[...angles].sort(([a],[b])=>a.localeCompare(b)).map(([label,contributions])=>({label,contributions:contributions.sort((a,b)=>a.sources[0].publishedAt-b.sources[0].publishedAt||a.key.localeCompare(b.key))}));
    const first=groups.flatMap(g=>g.contributions).sort((a,b)=>b.sources[0].publishedAt-a.sources[0].publishedAt||a.key.localeCompare(b.key))[0];
    return {day,summary:first.text,angleCount:countPublishedAngles([{angles:groups}]),claimCount:groups.reduce((n,g)=>n+g.contributions.length,0),angles:groups};
  });
}

// Count editorial dimensions, not parser variants or new date/number details.
// Keep source contributions separately in the timeline, including revisions.
export function countEditorialAngles(groups,claimKey){
 const seen=new Set(),typedLabels=new Set(),fallbackLabels=new Set();let count=0;
 for(const group of groups||[]){
  let typed=false;
  for(const item of group.contributions||[]){
   const signatures=(item.claims||[]).filter(c=>c.basis!=='role-action'&&c.actor?.length&&c.object?.length&&c.predicate).map(c=>JSON.stringify(JSON.parse(claimKey(c)).slice(0,8)));
   if(!signatures.length)continue;
   typed=true;
   typedLabels.add(group.evidence?.label);
   const novel=signatures.some(s=>!seen.has(s));
   for(const s of signatures)seen.add(s);
   if(novel)count++;
  }
  if(!typed&&group.evidence?.label&&(group.contributions||[]).length)fallbackLabels.add(group.evidence.label);
 }
 return count+[...fallbackLabels].filter(label=>!typedLabels.has(label)).length;
}

// Selection and presentation share the same consolidated source contributions.
// Quantity/date revisions remain visible, but don't inflate angle dimensions.
export function countPublishedAngles(days){
 const seen=new Set(),typedLabels=new Set(),fallbackLabels=new Set();
 for(const day of days)for(const group of day.angles)for(const item of group.contributions){
  const key=JSON.parse(item.key);
  if(key[0]==='typed'){
   typedLabels.add(group.label);
   for(const value of key[1])seen.add(JSON.stringify(JSON.parse(value).slice(0,8)));
  }else if(key[0]==='procedure')seen.add(JSON.stringify(key));
  else fallbackLabels.add(group.label);
 }
 return seen.size+[...fallbackLabels].filter(label=>!typedLabels.has(label)).length;
}

// Re-anchor a consolidated claim to its earliest retained actual source
// when the configured history excludes the initial reporting day.
export function filterPublishedDays(days,cutoff){
 const grouped=new Map();
 for(const day of days||[])for(const angle of day.angles)for(const claim of angle.contributions){
  const sources=claim.sources.filter(s=>s.publishedAt>=cutoff);
  if(!sources.length)continue;
  const statements=(claim.sourceStatements||[]).filter(s=>sources.some(r=>r.url===s.url&&r.publishedAt===s.publishedAt));
  // A legacy detail may lack per-source statements; keep its wording only
  // when its original representative source is still in the window.
  const originalRetained=claim.sources[0]?.publishedAt>=cutoff;
  const text=statements.some(s=>s.text===claim.text)?claim.text:statements[0]?.text||(originalRetained?claim.text:null);
  if(!text)continue;
  const key=dateOf(sources[0].publishedAt);
  if(!grouped.has(key))grouped.set(key,new Map());
  const groups=grouped.get(key);if(!groups.has(angle.label))groups.set(angle.label,[]);
  groups.get(angle.label).push({...claim,text,sources,sourceStatements:statements,differingPosition:false});
 }
 const retained=[...grouped.values()].flatMap(groups=>[...groups.values()].flat());
 markDifferingPositions(retained);annotateMaterialDevelopments(retained);
 return [...grouped].sort(([a],[b])=>b.localeCompare(a)).map(([day,groups])=>{
  const angles=[...groups].sort(([a],[b])=>a.localeCompare(b)).map(([label,contributions])=>({label,contributions:contributions.sort((a,b)=>a.sources[0].publishedAt-b.sources[0].publishedAt||a.key.localeCompare(b.key))}));
  const claims=angles.flatMap(a=>a.contributions),first=[...claims].sort((a,b)=>b.sources[0].publishedAt-a.sources[0].publishedAt||a.key.localeCompare(b.key))[0];
  return {day,angles,angleCount:countPublishedAngles([{angles}]),claimCount:claims.length,summary:first.text};
 });
}

function markDifferingPositions(items){
 const positions=new Map();
 for(const item of items){
  const key=JSON.parse(item.key);if(key[0]!=='typed')continue;
  for(const raw of key[1]){
   const fields=JSON.parse(raw);
   // Only an exact common proposition AND explicit time scope; preserve
   // amounts, state, speaker, attribution modality and all original text.
   if(!fields[9]?.length||!['affirmative','negative or qualified'].includes(fields[5]))continue;
   const id=JSON.stringify(fields.map((v,i)=>i===5?null:v));
   const entry=positions.get(id)||new Map();
   if(!entry.has(fields[5]))entry.set(fields[5],new Set());
   entry.get(fields[5]).add(item);positions.set(id,entry);
  }
 }
 for(const entry of positions.values())if(entry.size>1)for(const group of entry.values())for(const item of group)item.differingPosition=true;
}
