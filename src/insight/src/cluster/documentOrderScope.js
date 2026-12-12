// Narrow source-clause identity for tribunal orders to disclose documents.
// Both named beneficiary and ordering authority must be explicit. An
// investigation, appeal, demand, prospective order or denial isn't a grant.
const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const party=String.raw`([\p{Lu}][\p{L}.-]+(?:\s+[\p{Lu}][\p{L}.-]+){1,3})`;
const authority=String.raw`(?:SAT|Securities Appellate Tribunal)`;
const regulator=String.raw`(?:SEBI|Sebi|Securities and Exchange Board of India)`;
const patterns=[
 new RegExp('^'+authority+'\\s+(?:directs?|orders?|mandated)\\s+'+regulator+'\\s+to\\s+(?:give|provide)\\s+'+party+'\\s+(?:counterparty|trade|order-log|additional|missing)\\b','u'),
 new RegExp('^'+authority+'\\s+(?:directs?|orders?|mandated)\\s+'+regulator+'\\s+to\\s+(?:share|provide)\\s+(?:additional|missing|trade|counterparty|order-log)[^.;!?]{0,60}\\b(?:documents|data|details)\\s+with\\s+'+party+'(?=\\s*(?:[,.!?;]|$))','u'),
 new RegExp('^'+authority+'\\s+(?:has\\s+)?(?:granted|grants?|allowed|allows?)\\s+'+party+'\\s+permission\\s+to\\s+review\\s+(?:some\\s+)?(?:additional|missing|trade|counterparty|order-log)[^.;!?]{0,40}\\b(?:documents|data|details)\\s+from\\s+'+regulator+'\\b','u')
];
export function readDocumentOrderScope(story){
 const text=[String(story?.title||''),...String(story?.summary||story?.excerpt||'').split(/(?:[.!?]\s+|;|<[^>]+>)/u)];
 const names=new Set();
 for(const clause of text){
  const clean=clause.trim();
  if(/\b(?:may|might|could|would|expected|proposed|asks?|requested|seeks?|sought|denies?|denied|rejects?|rejected|not|never|whether|if)\b/i.test(clean.split(/\bbut\b/i)[0]))continue;
  for(const re of patterns){const m=re.exec(clean);if(m)names.add(norm(m[1]));}
 }
 return names.size===1?'tribunal-disclosure-order:sat|sebi|'+[...names][0]+'|document-access':null;
}
