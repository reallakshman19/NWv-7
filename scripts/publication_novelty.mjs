// Real source rows only; normalized full headlines, not substring prefixes.
export const normalizedHeadline=value=>String(value||'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const identity=row=>String(row?.id||row?.canonicalId||row?.url||row?.link||'');
const allRows=snapshot=>Object.values(snapshot?.sections||{}).flat();
export function novelPublicationRows(next,...previous){
 const oldRows=previous.flatMap(allRows),ids=new Set(oldRows.map(identity).filter(Boolean)),titles=new Set(oldRows.map(row=>normalizedHeadline(row.title||row.headline)));
 return ['world','topStories'].flatMap(lane=>(next?.sections?.[lane]||[]).map(row=>({lane,id:identity(row),title:row.title||row.headline,normalized:normalizedHeadline(row.title||row.headline)}))).filter(row=>row.id&&row.normalized.length>=20&&!ids.has(row.id)&&!titles.has(row.normalized));
}
export function visibleNovelPublication(rows,texts){return rows.find(row=>texts.some(text=>normalizedHeadline(text).includes(row.normalized)))||null;}
