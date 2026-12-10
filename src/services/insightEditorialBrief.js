import policy from '../../config/insight_editorial_policy.json';
// Presentation-only: preserve source words, attribution, modality and chronology.
const stop=new Set(policy.stopWords);
export const cleanSourceText=value=>String(value||'').replace(/<[^>]*>/g,' ').replace(/&(?:nbsp|#160);/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/\s+/g,' ').trim();
const canonical=value=>cleanSourceText(value).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const terms=value=>new Set(canonical(value).split(' ').filter(word=>word.length>=policy.minTermLength&&!stop.has(word)&&!/^[0-9]+$/.test(word)));
const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'sentence'}):null;
function sentences(value){
 const source=cleanSourceText(value);if(!source)return [];
 return segmenter?Array.from(segmenter.segment(source),part=>part.segment.trim()).filter(Boolean):[source];
}
export function sourceExcerpt(report){
 if(!report?.url||!report.title)return {kind:'unavailable',sentences:[],source:report||null};
 const title=canonical(report.title),headlineTerms=terms(report.title);
 const selected=sentences(report.excerpt).filter(sentence=>{
  const key=canonical(sentence);if(!key||key===title||key.length<=title.length&&title.includes(key))return false;
  return [...terms(sentence)].filter(word=>headlineTerms.has(word)).length>=policy.minSharedHeadlineTerms;
 }).slice(0,policy.maxOverviewSentences);
 return {kind:selected.length?'source-excerpt':'headline-only',sentences:selected,source:report};
}
export function buildEditorialBrief(event){
 const primary=sourceExcerpt(event.lead),anchor=event.lead?.occurrenceAnchorId;
 const visible=event.reports.filter(row=>!row.hidden&&row.url&&row.id!==event.lead?.id);
 const same=visible.filter(row=>anchor&&row.occurrenceAnchorId===anchor);
 const seen=new Set([canonical(event.lead?.title),...primary.sentences.map(canonical)]);
 const supporting=[];
 for(const row of same){
  const key=canonical(row.title);if(!key||seen.has(key))continue;
  seen.add(key);supporting.push(sourceExcerpt(row));
  if(supporting.length>=policy.maxSupportingSources)break;
 }
 return {primary,supporting,relatedCount:visible.length-same.length};
}
export function groupReportPerspectives(reports){
 const groups=new Map();
 for(const row of reports.filter(row=>!row.hidden)){
  const key=row.kind||'unclassified';if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row);
 }
 return [...groups].map(([kind,rows])=>({kind,rows}));
}
export function reportChronology(reports){
 return reports.filter(row=>!row.hidden).slice().sort((a,b)=>{
  if(!a.publishedAt&&!b.publishedAt)return a.id.localeCompare(b.id);
  if(!a.publishedAt)return 1;if(!b.publishedAt)return -1;
  return a.publishedAt-b.publishedAt||a.id.localeCompare(b.id);
 });
}
