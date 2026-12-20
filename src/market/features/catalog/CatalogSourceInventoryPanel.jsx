import React,{useMemo,useState} from 'react';
import {SOURCE_PROFILES,reconcileSourceInventories} from './catalogSourceInventory.js';
export const CatalogSourceInventoryPanel=React.memo(function CatalogSourceInventoryPanel({master}){
  const [open,setOpen]=useState(false);
  const rows=useMemo(()=>open?reconcileSourceInventories(master.records,master.conflicts,master.inventories):[],[master,open]);
  return <details onToggle={e=>setOpen(e.currentTarget.open)}><summary>Source-file coverage ({Object.keys(master.inventories??{}).length} imported profiles)</summary>
    {open&&<>
    <p>Coverage is measured against the actual eligible claims in each selected file; imports do not certify origin or current market activity. No full exchange-wide denominator is inferred. Reimport an original authorized file to create its receipt if missing.</p>
    <p>NSE and BSE exchange data: owner-authorized download and private local import only; no automated bulk collection or redistribution. AMFI NAVAll counts reported scheme metadata, not active schemes. MFapi pages do not certify the provider universe.</p>
    <p><a href="https://betanseapi.nseindia.com/static/nse-terms-of-use" target="_blank" rel="noreferrer">NSE terms</a> · <a href="https://www.nseindia.com/market-data/securities-available-for-trading" target="_blank" rel="noreferrer">NSE downloadable directories</a> · <a href="https://www.amfiindia.com/net-asset-value/nav-download" target="_blank" rel="noreferrer">AMFI NAV report</a> · <a href="https://marketdata.bseindia.com/" target="_blank" rel="noreferrer">BSE data terms / plans</a></p>
    <div className="portfolio-table-container"><table className="portfolio-table" aria-label="Source file coverage"><thead><tr><th>Source / import</th><th>Received rows</th><th>Eligible unique claims</th><th>Exact ISIN matches</th><th>Code only</th><th>Missing / conflict / ambiguous</th></tr></thead>
    <tbody>{rows.map(r=><tr key={r.profile}><td><div>{SOURCE_PROFILES[r.profile]}</div><div><small>{r.fileName??'Local import'} · imported {r.checkedAt??'unknown'} · reported dates {r.reportedDates?.length??0}</small></div><div><small title={r.reportDigest??r.textDigest??'Unknown'}>{r.reportDigest?'Canonical report SHA-256: ':'Parsed-text SHA-256: '}{(r.reportDigest??r.textDigest)?.slice(0,16)??'not supplied'}</small></div></td><td>{r.received} ({r.rejected} rejected; {r.duplicateClaims} repeated claims)</td><td>{r.eligible} / {r.uniqueKeys} distinct keys</td><td>{r.matched}/{r.eligible}</td><td>{r.codeOnly}</td><td>{r.missing} / {r.conflict} / {r.ambiguous}</td></tr>)}</tbody></table></div>
    {rows.length===0&&<p>No qualifying source-file denominator saved yet.</p>}
    {!rows.some(r=>r.profile==='BSE_CATALOGUE')&&<p>BSE complete catalogue denominator: unknown; daily-report identities are not an active-listing inventory.</p>}
    </>}
  </details>;
});
