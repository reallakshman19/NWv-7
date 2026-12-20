import React,{useState} from 'react';
const format=n=>Number.isFinite(n)?n.toLocaleString('en-IN',{maximumFractionDigits:8}):'Unavailable';
export function HistoryBarsTable({bars,adjusted=false}){
  const [count,setCount]=useState(20),[open,setOpen]=useState(false);
  return <details onToggle={e=>setOpen(e.currentTarget.open)}><summary>{adjusted?'Inspect adjusted analytical bars':'Inspect source bars'}</summary>
    {open&&<><label>Rows shown<input type="number" min="1" max="500" value={count} onChange={e=>setCount(Number(e.target.value))}/></label>
      {Number.isInteger(count)&&count>=1&&count<=500?<div className="portfolio-table-container"><table className="portfolio-table" aria-label="Imported OHLCV observations">
        <thead><tr><th>Date / time</th><th>Open</th><th>High</th><th>Low</th><th>Close</th><th>{adjusted?'Share-equivalent volume':'Volume'}</th></tr></thead>
        <tbody>{bars.slice(-count).reverse().map(b=><tr key={b.date}><td>{b.date}</td>{['open','high','low','close','volume'].map(k=><td key={k}>{format(b[k])}</td>)}</tr>)}</tbody>
      </table></div>:<p role="alert">Choose 1–500 rows.</p>}</>}
  </details>;
}
