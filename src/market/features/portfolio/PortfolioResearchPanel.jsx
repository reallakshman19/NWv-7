import React,{useMemo,useState} from 'react';
import { calculateFifoLots,datedCoverage } from './portfolioResearch.js';
export function PortfolioResearchPanel(props){
  const [open,setOpen]=useState(false);
  return <details className="portfolio-allocation-card" onToggle={e=>setOpen(e.currentTarget.open)}><summary>Valuation coverage &amp; FIFO lots</summary>
    {open&&<PortfolioResearchContent {...props}/>}
  </details>;
}
function PortfolioResearchContent({valuation,transactions,asOf,formatCurrency}){
  const fifo=useMemo(()=>calculateFifoLots(transactions,asOf),[transactions,asOf]);
  const coverage=useMemo(()=>datedCoverage(valuation),[valuation]);
  return <>
    <h3>Known value by mark date</h3>
    <p>Only independently dated groups are shown. Do not add different mark dates as a current portfolio total.</p>
    {coverage.groups.map(g=><p key={g.date}><strong>{g.date} · {formatCurrency(g.value)}</strong> · {g.keys.length} holding(s) · basis {formatCurrency(g.cost)} · {g.keys.join(', ')}</p>)}
    {coverage.missing.map(m=><p key={m.key}>{m.key} · {m.reason}</p>)}
    <h3>FIFO analytical cost basis</h3>
    <p>First-in, first-out, fees included; this view does not modify the weighted-average ledger. Buy/sell transactions only; not a tax report and excludes unrecorded corporate actions and distributions.</p>
    <div className="portfolio-table-container"><table className="portfolio-table" aria-label="FIFO lots"><thead><tr><th>Instrument</th><th>Units</th><th>Remaining FIFO basis</th><th>Realized FIFO P&amp;L</th><th>Open lots</th></tr></thead><tbody>
      {fifo.map(p=><tr key={p.key}><td>{p.label??p.key}</td><td>{p.quantity??'Unavailable'}</td><td>{formatCurrency(p.cost)}</td><td>{formatCurrency(p.realized)}</td><td>{p.valid?p.lots.length:p.reason}</td></tr>)}
    </tbody></table></div>
  </>;
}
export function NavMarkPreview({preview,onApply,onCancel,formatCurrency,busy}){
  return <section className="portfolio-allocation-card" aria-label="NAV mark preview">
    <h3>Review reported NAV marks</h3>
    <p>Only newly fetched, exact scheme receipts can be copied. Retained or conflicting observations never overwrite a mark.</p>
    {preview.rows.map(row=><div key={row.key} className="market-data-result"><div><strong>{row.key}</strong><small>{row.previous?`Existing: ${formatCurrency(row.previous.price)} · ${row.previous.asOfDate}`:'No previous mark'}</small>
      <small>{row.ok?`Proposed: ${formatCurrency(row.price)} · ${row.date} · MFapi (reported NAV) · checked ${row.receipt.checkedAt}`:row.reason}</small></div></div>)}
    <button type="button" className="portfolio-btn portfolio-btn-primary" disabled={busy||!preview.rows.some(row=>row.ok)} onClick={onApply}>Apply eligible dated NAV marks</button>
    <button type="button" className="portfolio-btn portfolio-btn-secondary" disabled={busy} onClick={onCancel}>Cancel preview</button>
  </section>;
}
