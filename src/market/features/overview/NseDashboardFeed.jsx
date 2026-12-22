import React,{useId,useState} from 'react';
import {FiRefreshCw} from 'react-icons/fi';
import {canonicalInstrumentKey} from '../../contracts/instrumentIdentity.js';
import {NSE_DASHBOARD_SOURCE_URL} from '../../registry/sourceRegistry.js';
import {NSE_DASHBOARD_INDICES} from '../indices/nseDashboardIndices.js';
import {useNseRequest} from './useNseDashboardFeed.js';
import './NseDashboardFeed.css';

const SOURCE_DATE=new Intl.DateTimeFormat('en-IN',{
  timeZone:'Asia/Kolkata',day:'2-digit',month:'short',year:'numeric',
});
const SOURCE_CLOCK=new Intl.DateTimeFormat('en-IN',{
  timeZone:'Asia/Kolkata',
  hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',
});
const PRICE=new Intl.NumberFormat('en-IN',{minimumFractionDigits:2,maximumFractionDigits:4});
const CHANGE=new Intl.NumberFormat('en-IN',{signDisplay:'exceptZero',minimumFractionDigits:2,maximumFractionDigits:4});
const COUNT=new Intl.NumberFormat('en-IN');

export function NseSourceTime({asOf,date}){
  const time=Date.parse(asOf);
  if(asOf&&Number.isFinite(time))return <time className="market-nse-time" dateTime={asOf}>
    <span>{SOURCE_DATE.format(time)}</span>{' '}<span>{SOURCE_CLOCK.format(time)} IST</span>
  </time>;
  return date?<time dateTime={date}>{date}</time>:null;
}

function QuoteChange({value}){
  if(!Number.isFinite(value))return null;
  return <span className="market-nse-quote-change" data-direction={value>0?'up':value<0?'down':undefined}>{CHANGE.format(value)}%</span>;
}

export function IndexCloseSummary({report}){
  if(!report)return null;
  const rows=NSE_DASHBOARD_INDICES.slice(0,2)
    .map(index=>report.rows.find(row=>row.id===index.id)).filter(Boolean);
  if(!rows.length)return null;
  return <section className="market-board" aria-label="NSE closing summary">
    <header className="market-board-heading"><h2>NSE closing summary</h2>
      <small>Imported CSV · <time dateTime={report.day}>{report.day}</time></small>
    </header>
    <div className="market-board-table"><table>
      <thead><tr><th>Index</th><th>Close</th><th>Day change</th></tr></thead>
      <tbody>{rows.map(row=><tr key={row.id}>
        <th scope="row"><a href={`#/market-new?${new URLSearchParams({view:'indices',key:row.id})}`}>{row.name}</a></th>
        <td>{row.publishedClose}</td>
        <td>{Number.isFinite(row.changePercent)?<QuoteChange value={row.changePercent}/>:'Unavailable'}</td>
      </tr>)}</tbody>
    </table></div>
  </section>;
}

function QuoteCard({name,quote,session,now,indexId}){
  const time=Date.parse(quote?.asOf);
  const recent=quote?.kind==='delayed'&&session?.isOpen!==false&&now>=time&&now-time<=5*60_000;
  const status=quote?.kind==='close'?'Last close':recent?'Delayed':'Last reported';
  return <article className="market-quote-card market-nse-quote-card">
    <strong>{indexId?<a href={`#/market-new?${new URLSearchParams({view:'indices',key:indexId})}`}>{name}</a>:name}</strong>
    {quote?<>
      <span className="market-board-status">{status}</span>
      <span className="market-quote-value">{indexId?'':'₹'}{quote.publishedClose??PRICE.format(quote.value)}</span>
      <QuoteChange value={quote.changePercent}/>
      <NseSourceTime asOf={quote.asOf} date={quote.date}/>
    </>:<small className="market-quote-source">No verified quote</small>}
  </article>;
}

function SessionLevels({quote}){
  const levels=[['Open',quote?.open],['High',quote?.high],['Low',quote?.low],['Previous close',quote?.previousClose]]
    .filter(([,value])=>Number.isFinite(value));
  if(!levels.length)return null;
  return <dl className="market-board-metrics" aria-label="NSE session levels">{levels.map(([label,value])=>
    <div key={label}><dt>{label}</dt><dd>{PRICE.format(value)}</dd></div>)}</dl>;
}

function StockLookup({lookup,session,now}){
  const fieldId=useId();
  const [input,setInput]=useState('');
  const [query,setQuery]=useState(null);
  const key=canonicalInstrumentKey('NSE',input);
  const {data,pending,error}=useNseRequest(lookup,query);
  const quote=data?.rows.find(row=>row.id===`NSE:${query?.symbol}`||row.id===`EQUITY:NSE:${query?.symbol}`);
  return <details className="market-nse-stock"><summary>Look up an NSE stock</summary>
    <form className="market-board-actions" onSubmit={event=>{
      event.preventDefault();
      if(key)setQuery({kind:'stock',symbol:key.slice(4)});
    }}>
      <label htmlFor={fieldId}>NSE stock symbol</label>
      <input id={fieldId} value={input} onChange={event=>setInput(event.target.value.toUpperCase())}
        autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={20} placeholder="e.g. INFY"/>
      <button type="submit" className="market-board-button" disabled={!key||pending&&key===`NSE:${query?.symbol}`}>Get quote</button>
      <a href="https://www.nseindia.in/all-reports" target="_blank" rel="noreferrer">Stock P/E reports ↗</a>
    </form>
    {pending&&<small role="status">Loading {query.symbol}…</small>}
    {error&&<small role="status">{quote?'Refresh failed. Showing the last quote.':error}</small>}
    {quote&&<QuoteCard name={quote.name??query.symbol} quote={quote} session={session} now={now}/>}
  </details>;
}

function IndexValuation({lookup,indexId}){
  const [query,setQuery]=useState(null);
  const {data,pending,error}=useNseRequest(lookup,query);
  const valuation=data?.valuation;
  return <div className="market-nse-stock">
    <div className="market-board-actions">
      <button type="button" className="market-board-button" disabled={pending}
        onClick={()=>setQuery({kind:'valuation',indexId})}>{valuation?'Refresh valuation':'Load index valuation'}</button>
      {valuation&&<NseSourceTime asOf={valuation.asOf} date={valuation.date}/>}
    </div>
    {pending&&<small role="status">Loading index valuation…</small>}
    {error&&<small role="status">{valuation?'Refresh failed. Showing the last valuation.':error}</small>}
    <ValuationMetrics valuation={valuation}/>
  </div>;
}

function ValuationMetrics({valuation}){
  const metrics=[['P/E',valuation?.pe],['P/B',valuation?.pb],['Dividend yield',valuation?.dividendYield,'%']]
    .filter(([,value])=>Number.isFinite(value));
  return metrics.length>0&&<dl className="market-board-metrics">{metrics.map(([label,value,suffix])=>
    <div key={label}><dt>{label}</dt><dd>{PRICE.format(value)}{suffix}</dd></div>)}</dl>;
}

export function NseRefreshControl({feed,onRefresh,transport}){
  return <div className="market-nse-refresh">
    <div className="market-board-actions">
      {transport&&<button type="button" className="market-board-button market-overview-provider" disabled={feed.pending} onClick={onRefresh}>
        <FiRefreshCw aria-hidden="true"/> {feed.pending?'Refreshing NSE…':'Refresh NSE'}
      </button>}
      {transport==='local-client'&&<details className="market-nse-connection">
        <summary>NSE connection</summary>
        <small>Run <code>npm run market:nse-web</code> on this computer and allow local network access when prompted.</small>
      </details>}
    </div>
    {!transport&&<small>Open Market_NEW over HTTPS or on localhost to use NSE.</small>}
    {feed.error&&<small role="status">{feed.error}{feed.hasData?' Showing the last available values.':''}</small>}
    {feed.incomplete?.length>0&&<small role="status">Partial NSE update · {feed.incomplete.join(', ')}</small>}
    {feed.hasSourceWarning&&<small role="status">NSE flagged a source delay or limitation.</small>}
  </div>;
}

function MoversList({title,rows}){
  return <div><h4>{title}</h4>
    {rows?.length?<ul className="market-nse-movers">{rows.map(row=><li key={row.symbol}>
      <a href={`#/market-new?${new URLSearchParams({view:'equity',key:`NSE:${row.symbol}`})}`}>{row.symbol}</a>
      <span>₹{PRICE.format(row.value)}</span><QuoteChange value={row.changePercent}/>
    </li>)}</ul>:<small>{rows?'None reported':'Awaiting NSE data'}</small>}
  </div>;
}

function NseMarketActivity({breadth,movers}){
  return <div className="market-nse-pulse">
    <section aria-label="NSE mainboard breadth">
      <div className="market-board-heading"><h3>NSE mainboard breadth</h3>{breadth&&<NseSourceTime {...breadth}/>}</div>
      {breadth?<dl className="market-board-metrics market-nse-breadth">
        <div><dt>Advances</dt><dd>{COUNT.format(breadth.advanced)}</dd></div>
        <div><dt>Declines</dt><dd>{COUNT.format(breadth.declined)}</dd></div>
        <div><dt>Unchanged</dt><dd>{COUNT.format(breadth.unchanged)}</dd></div>
      </dl>:<small>Awaiting NSE data</small>}
    </section>
    <section aria-label="NIFTY 50 movers">
      <div className="market-board-heading"><h3>NIFTY 50 movers</h3>{movers&&<NseSourceTime {...movers}/>}</div>
      <div className="market-nse-movers-grid"><MoversList title="Gainers" rows={movers?.gainers}/><MoversList title="Losers" rows={movers?.losers}/></div>
    </section>
  </div>;
}

export function NseDashboardFeed({canLookup,indexId,session,now,lookup,feed}){
  const headingId=useId();
  const index=indexId?NSE_DASHBOARD_INDICES.find(({id})=>id===indexId):null;
  if(indexId&&!index)return null;
  const {rows,breadth,movers,fromClosingCsv}=feed;
  const benchmarks=index?[index]:NSE_DASHBOARD_INDICES.slice(0,2);
  const quotes=new Map(rows.map(row=>[row.id,row]));
  const detailQuote=index?quotes.get(index.id):null;
  return <section className="market-board market-nse-feed" aria-labelledby={headingId}>
    <header className="market-board-heading">
      <h2 id={headingId}>{fromClosingCsv?'NSE closing prices':'NSE exchange quotes'}</h2>
      {!fromClosingCsv&&<a href={NSE_DASHBOARD_SOURCE_URL} target="_blank" rel="noreferrer">NSE source ↗</a>}
    </header>
    <div className={`market-quote-grid${index?'':' market-nse-benchmarks'}`}>{benchmarks.map(({id,name})=>
      <QuoteCard key={id} name={name} quote={quotes.get(id)} session={session} now={now} indexId={id}/>)}</div>
    {index&&<SessionLevels quote={detailQuote}/>}
    {index&&!index.volatility&&(fromClosingCsv?<ValuationMetrics valuation={detailQuote}/>:
      canLookup&&<IndexValuation key={index.id} lookup={lookup} indexId={index.id}/>)}
    {!index&&<NseMarketActivity breadth={breadth} movers={movers}/>}
    {!index&&canLookup&&<StockLookup lookup={lookup} session={session} now={now}/>}
  </section>;
}
