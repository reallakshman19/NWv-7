// Source-first typed transitions. The extractors only return a claim when an
// explicit subject, reporting object and state are present in the source text.
// Add other claim families with independently annotated real examples, not
// lexical novelty or angle scores. The output is a publisher assertion.
const normalize = value => String(value||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
function filingClaim(row) {
  if(!row.url || !row.publishedAt || row.hidden) return null;
  const subject = /^([\p{L}\p{N}][\p{L}\p{N}.& -]{0,80}?)\s+(?:stock|shares)\b/iu.exec(row.title)?.[1];
  if(!subject || !/\b10[- ]Q\s+filing\b/i.test(row.title)) return null;
  const waiting = /\b(?:investors|analysts)\s+(?:await|are awaiting)\s+(?:the\s+)?(?:delayed\s+)?10[- ]Q\s+filing\b/i.exec(row.title);
  if(waiting) return {subject:normalize(subject),predicate:'filing-status',object:'10-Q',state:'awaited',source:row,excerpt:row.title};
  // The article must actually assert completed filing by the same subject.
  // A future/conditional/negative verb does not match this anchored clause.
  const filed = /^([\p{L}\p{N}][\p{L}\p{N}.& -]{0,80}?)\s+filed\s+(?:its|the)\s+(?:delayed\s+)?(?:quarterly report|10[- ]Q(?: filing| report)?)(?=[\s,.;]|$)/iu.exec(row.excerpt);
  if(filed && normalize(filed[1])===normalize(subject)) return {subject:normalize(subject),predicate:'filing-status',object:'10-Q',state:'filed',source:row,excerpt:filed[0]};
  return null;
}
const claimExtractors=[filingClaim];
export function extractAttributedDevelopment(reports) {
  const claims=reports.flatMap(row=>claimExtractors.map(extract=>extract(row)).filter(Boolean));
  for(const after of claims){
    if(after.state!=='filed')continue;
    const before=claims.find(prior=>prior.state==='awaited'&&prior.subject===after.subject&&prior.predicate===after.predicate&&prior.object===after.object&&prior.source.publishedAt<after.source.publishedAt);
    if(before)return {kind:'reported-state-transition',before,after,limitation:'Source reports describe a change of state; filing period and independent confirmation are not established.'};
  }
  return null;
}
export function isExplicitCorrection(row) {
  return /^(?:correction|corrected|retraction|withdrawal)\b/i.test(row.title)
    || /^(?:correction|retraction|withdrawal)\s*[:—-]/i.test(row.excerpt);
}
