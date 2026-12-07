// Ordered deltas synchronize the active worker's article map.
export function createRowDelta(previous,rows){
  const next=new Map(rows.map(row=>[row.key,row]));
  return {next,delta:{keys:rows.map(row=>row.key),upserts:rows.filter(row=>previous.get(row.key)!==row),removed:[...previous.keys()].filter(key=>!next.has(key))}};
}
export function applyRowDelta(store,delta){
  for(const key of delta.removed)store.delete(key);
  for(const row of delta.upserts)store.set(row.key,row);
  return delta.keys.map(key=>store.get(key)).filter(Boolean);
}
