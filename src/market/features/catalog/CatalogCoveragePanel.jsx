import React,{useMemo,useState} from 'react';
import {catalogueCoverage} from './catalogCoverage.js';
export function CatalogCoveragePanel({records}){
  const coverage=useMemo(()=>catalogueCoverage(records),[records]),[isin,setIsin]=useState('');
  const exact=coverage.byIsin.get(isin.trim().toUpperCase())??[];
  return <details><summary>Catalogue coverage &amp; cross-listing identity</summary>
    <p>Unique reconciled records, not a live/active exchange census. Source counts are local; no verified current universe denominator is available.</p>
    <div className="portfolio-table-container"><table className="portfolio-table"><thead><tr><th>Venue / class</th><th>Records</th><th>Report-observed</th><th>ISIN present</th><th>Source</th></tr></thead><tbody>{coverage.groups.map(r=><tr key={r.key}><td>{r.key}</td><td>{r.count}</td><td>{r.observed}</td><td>{r.withIsin}</td><td>{r.sources.join('; ')}</td></tr>)}</tbody></table></div>
    <p>{coverage.crossListed} exact ISINs observed in multiple exchanges; venue/series remain separate.</p>
    <label>Compare exact ISIN<input aria-label="Compare exact ISIN" value={isin} onChange={e=>setIsin(e.target.value)} placeholder="12-character ISIN"/></label>
    {isin&&<ul>{exact.length?exact.map(r=><li key={r.id}>{r.id} · {r.name} · {r.source}</li>):<li>No matching observed equity identity</li>}</ul>}
  </details>;
}
