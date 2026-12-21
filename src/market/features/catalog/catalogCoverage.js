// Count only reconciled local records; this is not an exchange active-listing census.
export function catalogueCoverage(records){
  const stats=new Map(),byIsin=new Map();
  for(const r of records){
    const key=r.venue+' · '+(r.assetClass==='ETF'?'ETF':r.type==='FUND'?'Fund scheme':'Cash listing');
    const row=stats.get(key)??{key,count:0,observed:0,withIsin:0,missingIsin:0,sources:new Set()};
    row.count++;if(r.observedSession)row.observed++;if(r.isins.length)row.withIsin++;else row.missingIsin++;
    row.sources.add(r.source);stats.set(key,row);
    if(r.type==='EQUITY')for(const isin of r.isins){const list=byIsin.get(isin)??[];list.push(r);byIsin.set(isin,list);}
  }
  return {groups:[...stats.values()].map(r=>({...r,sources:[...r.sources].sort()})),byIsin,
    crossListed:[...byIsin].filter(([,r])=>new Set(r.map(x=>x.venue)).size>1).length};
}
