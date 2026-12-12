// Compare source-attributed typed propositions, not headline similarity.
// Different states/quantities/dates are reported differences, not proof
// of causation, correction, or even occurrence equivalence.
const fields=['state','attribution','position','quantity','stated time'];
const scope=f=>JSON.stringify([f[0],f[3],f[6],f[7]]);
const signature=f=>JSON.stringify([f[1],f[4],f[5],f[8],f[9]]);
export function annotateMaterialDevelopments(items){
 const index=new Map();
 const sorted=[...items].sort((a,b)=>a.sources[0].publishedAt-b.sources[0].publishedAt||a.key.localeCompare(b.key));
 for(const item of sorted){
  item.developments=[];
  const key=JSON.parse(item.key);if(key[0]!=='typed')continue;
  const stamp=item.sources[0].publishedAt;
  for(const raw of key[1]){
   const f=JSON.parse(raw);if(!f[6]?.length||!f[7]?.length)continue;
   const k=scope(f),v=signature(f),prior=index.get(k)||{seen:new Set(),latest:null,earlier:null};
   // Items are already sorted by first publication clock. For a previously
   // unseen signature every prior signature differs; only the latest strictly
   // earlier observation can be the predecessor. Equal clocks stay distinct.
   if(prior.latest&&prior.latest.stamp<stamp)prior.earlier=prior.latest;
   const predecessor=prior.earlier;
   if(predecessor&&!prior.seen.has(v)){
    const before=JSON.parse(predecessor.signature),after=JSON.parse(v);
    const changed=fields.filter((_,i)=>JSON.stringify(before[i])!==JSON.stringify(after[i]));
    if(changed.length&&!item.developments.some(d=>d.priorKey===predecessor.key&&JSON.stringify(d.fields)===JSON.stringify(changed)))item.developments.push({priorKey:predecessor.key,priorText:predecessor.text,priorUrl:predecessor.url,priorReportedAt:predecessor.stamp,fields:changed});
   }
   prior.seen.add(v);prior.latest={signature:v,stamp,key:item.key,text:item.text,url:item.sources[0].url};index.set(k,prior);
  }
 }
}
