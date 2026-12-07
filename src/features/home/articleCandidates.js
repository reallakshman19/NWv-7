// Mode-neutral identity candidate lookup only. Matching policy stays with each engine.
const ignored = new Set(['the','and','for','with','from','that','this','have','will','after','before','said','says','news','latest','update','updates','today','about']);
// Pure text features are reusable between all engines in this isolate, even
// when independent projections hold different objects for the same report.
// Never cache policy decisions or source/occurrence identity here.
const preparedTitles=new Map(),MAX_TITLES=3000,MAX_TITLE_LENGTH=1024;
function prepareTitle(row){
  const raw=String(row?.title||row?.headline||'');
  const cached=preparedTitles.get(raw);if(cached)return cached;
  const text=raw.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim();
  const terms=[...new Set(text.split(/\s+/).filter(x=>x.length>=3&&!ignored.has(x)))];
  const value={text,terms,termSet:new Set(terms)};
  if(raw.length<=MAX_TITLE_LENGTH){preparedTitles.set(raw,value);if(preparedTitles.size>MAX_TITLES)preparedTitles.delete(preparedTitles.keys().next().value);}
  return value;
}
export const titleText=row=>prepareTitle(row).text;
export function titleTerms(row){return prepareTitle(row).terms.slice();}
export function termOverlap(a,b){
  const x=prepareTitle(a).terms,y=prepareTitle(b).termSet;
  const shared=x.filter(t=>y.has(t)).length;
  return {shared,ratio:shared?2*shared/(x.length+y.size):0};
}
export function createCandidateIndex() {
  const index = new Map();
  const tokens = row => {
    const {terms,text}=prepareTitle(row);
    const event = row?.eventId || row?.event_id;
    return [...terms.map(x=>'t:'+x), ...(event ? ['e:'+String(event)] : []), ...(text ? ['h:'+text] : [])];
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
