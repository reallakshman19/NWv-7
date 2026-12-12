// Interpret existing source-local proposition fields without modifying the
// original claim key or its source custody. Dates must not double as amounts.
const quantityPattern=/(?:[$₹€£]\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:million|billion|crore|lakh|thousand))?|\b\d[\d,]*(?:\.\d+)?\s*(?:per\s+cent|percent|basis points|million|billion|crore|lakh|thousand)\b|\b\d[\d,]*(?:\.\d+)?%|\b\d[\d,]*(?:\.\d+)?\b)/giu;
const quantityKeys=text=>new Set([...String(text).matchAll(quantityPattern)].map(m=>m[0].toLowerCase().replace(/,/g,'').replace(/per\s+cent|percent/g,'%').replace(/\s+/g,'')));
const datePattern=/\b(?:\d{4}-\d{2}-\d{2}|(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2}(?:,?\s+\d{4})?|(?:fiscal|FY)\s*\d{2,4}|in\s+\d+\s+(?:days?|weeks?|months?|years?))\b/giu;
const normalize=s=>String(s).normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
export function interpretedClaim(raw,text){
 let f;try{f=JSON.parse(raw);}catch{return null;}
 if(!Array.isArray(f)||f.length!==10||f[2]==='role-action'||!Array.isArray(f[6])||!Array.isArray(f[7])||!f[6].length||!f[7].length||!Array.isArray(f[8])||!Array.isArray(f[9]))return null;
 const dates=new Set(f[9].map(normalize));
 const original=String(text||'');
 const outside=original.replace(datePattern,m=>dates.has(normalize(m))?' '.repeat(m.length):m);
 if(outside!==original){
  const full=quantityKeys(original),remaining=quantityKeys(outside);
  // Remove only a quantity witnessed in this statement exclusively as time.
  f[8]=f[8].filter(q=>!full.has(q)||remaining.has(q));
 }
 return f;
}
export function issueClaimIdentity(raw,text){
 const f=interpretedClaim(raw,text);
 if(!f)return raw;
 // Extraction basis is not part of a typed factual identity.
 return JSON.stringify([f[0],f[1],f[3],f[4],f[5],f[6],f[7],f[8],f[9]]);
}
