// Presentation ordering only, never claim admission or a new ranking authority.
// A source correction or comparable material change takes precedence over
// ordinary reporting. Keep every contribution accessible in its actual day.
export function editorialDaySummary(contributions){
 const entries=contributions.map(item=>({item,kind:JSON.parse(item.key)[0]}));
 const tier=e=>e.kind==='explicit-correction'?3:e.item.developments?.length||e.item.differingPosition?2:e.kind==='typed'||e.kind==='procedure'?1:0;
 let first=null;
 const sourceUrls=new Set(),creditedAgencies=new Set();
 let materialComparisons=0,sourceCorrections=0;
 for(const entry of entries){
  const item=entry.item;
  if(!first||tier(entry)>tier(first)||tier(entry)===tier(first)&&(item.sources[0].publishedAt>first.item.sources[0].publishedAt||item.sources[0].publishedAt===first.item.sources[0].publishedAt&&item.key.localeCompare(first.item.key)<0))first=entry;
  if(item.developments?.length||item.differingPosition)materialComparisons++;
  if(entry.kind==='explicit-correction')sourceCorrections++;
  for(const source of item.sources){sourceUrls.add(source.url);if(source.originEvidence?.agency)creditedAgencies.add(source.originEvidence.agency);}
 }
 return {summary:first?.item.text||'',summaryLabel:first?.item.label||null,materialComparisons,sourceCorrections,sourceCount:sourceUrls.size,creditedAgencyCount:creditedAgencies.size};
}
