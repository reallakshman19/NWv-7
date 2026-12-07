// Mode-neutral identity candidate lookup only. Matching policy stays with each engine.
const ignored = new Set(['the','and','for','with','from','that','this','have','will','after','before','said','says','news','latest','update','updates','today','about']);
export const titleText = row => String(row?.title || row?.headline || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim();
export function titleTerms(row) {
  return [...new Set(titleText(row).split(/\s+/).filter(x => x.length >= 3 && !ignored.has(x)))];
}
export function termOverlap(a,b) {
  const x=titleTerms(a), y=new Set(titleTerms(b));
  const shared=x.filter(t=>y.has(t)).length;
  return {shared, ratio: shared ? 2*shared/(x.length+y.size) : 0};
}
export function createCandidateIndex() {
  const index = new Map();
  const tokens = row => {
    const terms=titleTerms(row);
    const event = row?.eventId || row?.event_id;
    return [...terms.map(x=>'t:'+x), ...(event ? ['e:'+String(event)] : []), ...(titleText(row) ? ['h:'+titleText(row)] : [])];
  };
  return {
    add(row, id) { for(const token of tokens(row)) { if(!index.has(token)) index.set(token,new Set()); index.get(token).add(id); } },
    find(row) {
      const hits=new Map();
      for(const token of tokens(row)) for(const id of index.get(token)||[]) hits.set(id,(hits.get(id)||0)+1);
      return [...hits].sort((a,b)=>b[1]-a[1]||a[0]-b[0]).map(x=>x[0]);
    }
  };
}
