import React,{useEffect,useState} from 'react';
import {FiDownload,FiRefreshCw} from 'react-icons/fi';
import {formatMarketTimestamp} from '../../../utils/marketSession.js';
import {canonicalFundCode} from '../../contracts/instrumentIdentity.js';
import {mayPerformSourceAction} from '../../registry/sourceRegistry.js';
import {saveMarketCsv} from '../../components/marketFileSave.js';
import {canonicalIndexId,isSectorIndex,selectMarketIndexRows} from '../indices/marketIndexSelection.js';
import {indexValue,indexQuoteTime} from '../../../services/marketQuotePolicy.js';
import {EXTENDED_INDIA_INDICES} from '../indices/headlineIndexResolution.js';
import {HostedIndexListQuotes,HostedIndexQuotes} from '../indices/HostedIndexQuotes.jsx';
import {useMacroStore} from '../macro/macroStore.js';
import {evaluateFxRateObservation} from '../macro/fxFreshness.js';
import {useFundStore} from '../funds/fundStore.js';
import {searchLocalFundSuggestions} from '../funds/fundDirectory.js';
import {useFundDashboardSearch} from '../funds/useFundDashboardSearch.js';
import {useEventsStore} from '../events/eventsStore.js';
import {useInstrumentMaster} from '../catalog/catalogStore.js';
import {HistoryPriceChart} from '../history/HistoryPriceChart.jsx';
import '../indices/indexDashboards.css';

const PAIRS=['USD/INR','OMR/INR','EUR/INR','GBP/INR'];
const EMPTY='—';
const BENCHMARK_DISCLOSURE_DATE='2026-09-30';
const BENCHMARK_DISCLOSURES={
  'INDEX:NSE:NIFTY50':'https://files.hdfcfund.com/s3fs-public/SID/2026-11/SID_HDFC%20Nifty%2050%20Index%20Fund%20dated%20November%2025%2C%202026.pdf?VersionId=qDAf7oobMwTfckqgrbQg4v8tSsKK0_tc#page=44',
  'INDEX:NSE:BANKNIFTY':'https://files.hdfcfund.com/s3fs-public/SID/2026-11/SID_HDFC%20NIFTY%20Bank%20ETF%20dated%20November%2025%2C%202026.pdf?VersionId=x9KlOLhd9pS31XeOFmXXkcMI1FN94Z6s#page=48',
  'INDEX:BSE:SENSEX':'https://files.hdfcfund.com/s3fs-public/SID/2026-11/SID_HDFC%20BSE%20SENSEX%20ETF%20dated%20November%2025%2C%202026.pdf?VersionId=xOqci8lOfw2l9fC6ECozaWEA78m.4CTS#page=48',
};
const valueText=value=>Number.isFinite(value)?value.toLocaleString('en-IN',{maximumFractionDigits:4}):EMPTY;
const dateText=value=>!value?EMPTY:/^\d{4}-\d{2}-\d{2}$/.test(value)?value:formatMarketTimestamp(value);
const marketLink=(view,key)=>'#/market-new?'+new URLSearchParams({view,...(key?{key}:{})});
const CHANGE=/^[+-]?\d+(?:\.\d+)?$/;
const isLocalExport=provider=>typeof provider==='string'&&mayPerformSourceAction(provider.toLowerCase(),'LOCAL_CALCULATE');

function indiaDay(ms){return new Date(ms+330*60000).toISOString().slice(0,10);}

function indexTimeText(value){
  if(!value)return EMPTY;
  const timestamp=new Date(value);
  return timestamp.toLocaleString('en-IN',{
    timeZone:'Asia/Kolkata',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',
    ...(timestamp.getUTCMilliseconds()?{fractionalSecondDigits:3}:{}),
  })+' IST';
}

function indexValueText(value){
  if(typeof value!=='string')return valueText(value);
  const [integer,fraction]=value.split('.');
  return Number(integer).toLocaleString('en-IN')+(fraction?'.'+fraction:'');
}

function indexQuotes(data,localQuotes,session,now){
  const observations=new Map();
  for(const row of selectMarketIndexRows(data,now)){
    const source=row.sourceProvider||row.provider;
    const time=indexQuoteTime({quoteAt:row.quoteAt},now);
    if(!time||time>now||!isLocalExport(source))continue;
    const id=canonicalIndexId(row).toUpperCase();
    observations.set(id,{id,source,time,value:indexValue(row),row,asOf:new Date(time).toISOString()});
  }
  for(const row of localQuotes){
    const time=Date.parse(row.asOf);
    if(time<=now&&time>=(observations.get(row.id)?.time??0)){
      observations.set(row.id,{...row,time,ownerVerified:true});
    }
  }
  const known=new Map(EXTENDED_INDIA_INDICES.map(item=>[item.instrumentId,item]));
  return [...new Set([...known.keys(),...observations.keys()])].map(id=>{
    const entry=observations.get(id),row=entry?.row,meta=known.get(id);
    const provider=entry?.source;
    const live=row&&id.startsWith('INDEX:NSE:')&&session?.isOpen===true&&data?.sourceMode==='live'&&
      ['live','intraday'].includes(String(row.cadence).toLowerCase())&&indiaDay(entry.time)===indiaDay(now)&&now-entry.time<=5*60000;
    const change=entry?.change??(CHANGE.test(String(row?.changePercent??'').trim())?Number(row.changePercent):null);
    const sourceHistory=Array.isArray(row?.history)?row.history:[];
    const history=sourceHistory.filter(item=>item&&/^\d{4}-\d{2}-\d{2}$/.test(item.date)&&item.date<=indiaDay(entry.time)&&
      Number.isFinite(item.close)&&item.close>0&&(item.provider??provider)===provider).map(({date,close})=>({date,close}));
    return {id,name:meta?.displayName||row?.name||id.split(':').at(-1),market:id.split(':')[1],source:provider,
      value:entry?.value??null,change,asOf:entry?.asOf??null,
      status:entry?(live?'LIVE':'LAST REPORTED'):'NO VERIFIED QUOTE',href:meta?.referenceUrl,sector:isSectorIndex(row??{symbol:id}),
      history:[...new Map(history.map(value=>[value.date,value])).values()].sort((a,b)=>a.date.localeCompare(b.date)),
      metrics:row?{open:row.open,high:row.high,low:row.low,previousClose:row.previousClose}:{},
      ownerVerified:entry?.ownerVerified,sourceReference:entry?.sourceReference};
  });
}

function MarketSave({name,fields,rows,label='Save CSV…',disabled=false}){
  const [error,setError]=useState('');
  return <><button type="button" className="market-board-button" disabled={disabled||!rows.length} onClick={async()=>{
    setError('');
    try{await saveMarketCsv(name,fields,rows);}catch(problem){setError(problem.message);}
  }}><FiDownload aria-hidden="true"/> {label}</button>{error&&<span role="alert">{error}</span>}</>;
}

const quoteColumns=['Index','Index ID','Value','Change percent','Status','Source timestamp','Provider','Source reference'];
const indexCsv=rows=>rows.filter(row=>row.asOf).map(row=>[row.name,row.id,row.value,row.change,row.status,row.asOf,row.source,row.sourceReference]);

export function MarketQuoteDashboard({data,localQuotes,session,now,onRefresh,openSnapshot,
  hostedEnabled,hostedRefreshKey,hostedAutoActive,hostedOptions}){
  const rows=indexQuotes(data,localQuotes,session,now).slice(0,3);
  const hasSnapshot=rows.some(row=>row.asOf);
  return <section className="market-board market-quote-dashboard" aria-labelledby="market-dashboard-title">
    <header className="market-board-heading"><h2 id="market-dashboard-title">Benchmarks</h2>
      {onRefresh&&<button type="button" className="market-board-button" onClick={onRefresh}><FiRefreshCw aria-hidden="true"/> Refresh quotes</button>}
    </header>
    <HostedIndexQuotes key={String(hostedEnabled)} enabled={hostedEnabled} hostedRefreshKey={hostedRefreshKey}
      hostedAutoActive={hostedAutoActive} {...hostedOptions}/>
    <div className="market-board-heading market-snapshot-actions">
      {!hasSnapshot&&<nav className="market-board-actions" aria-label="Index details">{rows.map(row=>
        <a key={row.id} href={marketLink('indices',row.id)}>{row.name} ↗</a>)}</nav>}
      {(hasSnapshot||openSnapshot)&&<div className="market-board-actions" role="group" aria-label="Local quote snapshot">
        <span className="market-board-status">Local snapshot</span>
        {openSnapshot}
        <MarketSave name="market-quotes.csv" fields={quoteColumns} rows={indexCsv(rows)} label="Save snapshot CSV…"/>
      </div>}
    </div>
    {hasSnapshot&&<div className="market-quote-grid">{rows.map(row=><a className="market-quote-card" href={marketLink('indices',row.id)} key={row.id}>
      <strong>{row.name}</strong><span className="market-board-status" data-live={row.status==='LIVE'}>{row.status}</span>
      <span className="market-quote-value">{indexValueText(row.value)}</span><span>{row.change===null?EMPTY:`${valueText(row.change)}%`}</span>
      {row.asOf?<><time dateTime={row.asOf}>{indexTimeText(row.asOf)}</time>
        <small className="market-quote-source" title={row.sourceReference}>{row.source}{row.ownerVerified?' · Owner verified':''}</small></>:<span>{EMPTY}</span>}
    </a>)}</div>}
  </section>;
}

function DetailHeader({view,title,children,backKey}){
  return <header className="market-board-heading"><div><a href={marketLink(view,backKey)}>‹ All {view==='ipo-events'?'news':view==='currency-macro'?'pairs':view}</a><h2>{title}</h2></div><div className="market-board-actions">{children}</div></header>;
}

function HistoryView({label,rows,available=rows.length>0,range,setRange,ranges,loading,onLoad}){
  return <section className="market-board-history" aria-label={label}>
    <header className="market-board-heading"><h3>{label}</h3><div className="market-board-actions">
      {ranges.map(({id})=><button className="market-board-button" type="button" key={id} aria-pressed={range===id} disabled={!onLoad&&!available} onClick={()=>setRange(id)}>{id}</button>)}
      {onLoad&&<button className="market-board-button" type="button" onClick={onLoad} disabled={loading}>{loading?'Loading…':'Load history'}</button>}
    </div></header>
    {rows.length?<HistoryPriceChart bars={rows}/>:<div className="market-board-empty">{loading?'Loading history…':'No eligible history'}</div>}
  </section>;
}

const INDEX_RANGES=[{id:'1D',days:1},{id:'1M',days:31},{id:'3M',days:93},{id:'1Y',days:366},{id:'Max',days:Infinity}];
const FX_RANGES=[{id:'1M',days:30},{id:'3M',days:90},{id:'1Y',days:365}];
const FUND_RANGES=INDEX_RANGES.slice(1);
function inRange(rows,days){
  const latest=rows.at(-1)?.date;
  if(!latest||days===Infinity)return rows;
  return rows.filter(item=>Date.parse(item.date)>=Date.parse(latest)-Math.max(0,days-1)*86400000);
}

function indexCardObservation(row,observations,session,now,preferClosingCsv){
  const useClosingCsv=preferClosingCsv&&row.market==='NSE';
  const fallback=useClosingCsv?{...row,value:null,date:null,asOf:null,source:null}:row;
  const observation=observations.find(item=>item.id===row.id);
  if(!observation||!Number.isFinite(observation.value)||observation.value<=0)return fallback;
  const time=Date.parse(observation.asOf);
  const hasTime=Number.isFinite(time)&&time<=now;
  if(observation.asOf&&!hasTime)return fallback;
  const date=observation.date;
  const day=hasTime?indiaDay(time):date;
  if(!day||!/^\d{4}-\d{2}-\d{2}$/.test(day)||day>indiaDay(now))return fallback;
  if(row.asOf&&!useClosingCsv){
    const savedTime=Date.parse(row.asOf);
    if(hasTime?savedTime>time:indiaDay(savedTime)>day)return row;
  }
  return {
    ...row,value:observation.publishedClose??observation.value,change:Number.isFinite(observation.changePercent)?observation.changePercent:null,
    asOf:hasTime?observation.asOf:null,date:day,source:observation.source||(row.market==='NSE'?'NSE':'Exchange'),
    ownerVerified:false,status:observation.kind==='close'?'LAST CLOSE':
      session?.isOpen!==false&&hasTime&&now-time<=5*60_000?'DELAYED':'LAST REPORTED',
  };
}

function IndexObservation({quote}){
  return <>
    <strong className="market-quote-value">{indexValueText(quote.value)}</strong>
    {quote.change!==null&&<span>{quote.change>0?'+':''}{valueText(quote.change)}%</span>}
    {quote.asOf?<time dateTime={quote.asOf}>{indexTimeText(quote.asOf)}</time>:<time dateTime={quote.date}>{quote.date}</time>}
    {quote.source&&<small className="market-quote-source">{quote.source}</small>}
  </>;
}

export function IndexDashboardPage({data,localQuotes,session,now,detailKey,onRefresh,openSnapshot,
  renderIndexSource,indexObservations=[],preferClosingCsv=false,nseActions,
  hostedEnabled,hostedRefreshKey,hostedAutoActive,onEnableHosted,hostedActions,hostedOptions}){
  const [search,setSearch]=useState(''),[group,setGroup]=useState('All'),[range,setRange]=useState('1M');
  const rows=indexQuotes(data,localQuotes,session,now);
  const row=rows.find(item=>item.id===detailKey?.toUpperCase());
  const hostedProps={enabled:hostedEnabled,hostedRefreshKey,hostedAutoActive,...hostedOptions};
  const enableHosted=hostedEnabled===false&&onEnableHosted
    ? <button type="button" className="market-board-button" onClick={onEnableHosted}>Load provider quotes</button> : null;
  if(detailKey){
    const history=inRange(row?.history??[],INDEX_RANGES.find(item=>item.id===range).days);
    const quote=indexCsv(row?[row]:[]);
    const detailCsv=[...quote.map(record=>['Quote',...record]),...history.map(item=>['Close',row.name,row.id,item.close,null,'Historical',item.date,row.source,null])];
    return <div className="market-index-detail">
      <section className="market-board market-index-intro" aria-label="Index dashboard">
        <DetailHeader view="indices" title={row?.name??'Index unavailable'}>
          {row&&<span className="market-board-status">{row.market}</span>}
          {row?.href&&<a href={row.href} target="_blank" rel="noreferrer">Exchange reference ↗</a>}
          {row?.market==='NSE'&&nseActions}
          {hostedActions}
        </DetailHeader>
        {row&&<nav className="market-index-switcher" aria-label="Switch index">{rows.filter(item=>item.href).map(item=>
          <a key={item.id} className="market-board-button" aria-current={item.id===row.id?'page':undefined}
            href={marketLink('indices',item.id)}>{item.name}</a>)}</nav>}
      </section>
      {row&&<>
        {renderIndexSource?.(row.id)}
        <section className="market-board" aria-label="Hosted index quotes">
          <header className="market-board-heading"><h3>Provider quotes</h3>{enableHosted}</header>
          <HostedIndexQuotes instrumentId={row.id} {...hostedProps}/>
        </section>
        {(row.asOf||row.history.length>0)&&<section className="market-board" aria-label="Local index data">
          <header className="market-board-heading"><h3>Local index data</h3>
            <MarketSave name={`${row.id.split(':').at(-1)}.csv`} fields={['Record',...quoteColumns]} rows={detailCsv} label="Save index CSV…"/>
          </header>
          {row.asOf&&<div className="market-board-quote-line">
            <IndexObservation quote={row}/><span className="market-board-status">{row.status}</span>
          </div>}
          {Object.values(row.metrics).some(number=>Number.isFinite(number)&&number>0)&&<dl className="market-board-metrics">{[['Open','open'],['Day high','high'],['Day low','low'],['Previous close','previousClose']].map(([label,key])=>{
            const number=row.metrics[key];
            return Number.isFinite(number)&&number>0?<div key={key}><dt>{label}</dt><dd>{valueText(number)}</dd></div>:null;
          })}</dl>}
          {row.history.length>0&&<HistoryView label="Price history" rows={history} range={range} setRange={setRange} ranges={INDEX_RANGES}/>}
          {(row.ownerVerified||row.sourceReference)&&<small>{[row.ownerVerified?'Owner verified':null,row.sourceReference].filter(Boolean).join(' · ')}</small>}
        </section>}
        {BENCHMARK_DISCLOSURES[row.id]&&<section className="market-board" aria-label="Index constituents">
          <div className="market-board-heading market-index-disclosure"><h3>Index constituents</h3>
            <small>HDFC Mutual Fund · <time dateTime={BENCHMARK_DISCLOSURE_DATE}>30 Sep 2026</time></small>
          </div>
          <a href={BENCHMARK_DISCLOSURES[row.id]} target="_blank" rel="noreferrer">Constituents and weights ↗</a>
        </section>}
      </>}
    </div>;
  }
  const visible=rows.filter(item=>(group==='All'||(group==='Sector'?item.sector:item.market===group))&&item.name.toLowerCase().includes(search.trim().toLowerCase()));
  return <section className="market-board" aria-label="Index quotes">
    <header className="market-board-heading"><h2>Index dashboards</h2><div className="market-board-actions">
      {onRefresh&&<button type="button" className="market-board-button" onClick={onRefresh}>Refresh</button>}
      {nseActions}
      {hostedActions}
      {openSnapshot}<MarketSave name="indices.csv" fields={quoteColumns} rows={indexCsv(visible)} label="Save local CSV…"/>
    </div></header>
    <div className="market-board-actions"><label>Search indices <input type="search" value={search} onChange={event=>setSearch(event.target.value)}/></label><label>Market <select value={group} onChange={event=>setGroup(event.target.value)}>{['All','NSE','BSE','Sector'].map(name=><option key={name}>{name}</option>)}</select></label></div>
    {hostedOptions&&visible.length>0&&<div className="market-index-provider-strip">
      {enableHosted}
      <HostedIndexListQuotes instrumentIds={visible.map(item=>item.id)} {...hostedProps}/>
    </div>}
    {visible.length?<ul className="market-quote-grid market-index-grid">{visible.map(item=>{
      const observation=indexCardObservation(item,indexObservations,session,now,preferClosingCsv);
      return <li key={item.id}>
         <a className="market-quote-card market-index-card" data-navigation-only={observation.value===null||undefined} href={marketLink('indices',item.id)}>
          <strong>{item.name}</strong><span className="market-board-status">{item.market}</span>
          {observation.value!==null?<>
            <IndexObservation quote={observation}/><small className="market-quote-source">{observation.status}</small>
          </>:<small className="market-quote-source">Open dashboard ↗</small>}
        </a>
      </li>;
    })}</ul>:<div className="market-board-empty">No matching indices</div>}
    {!hostedOptions&&<div className="market-index-provider-strip">{enableHosted}<HostedIndexQuotes {...hostedProps}/></div>}
  </section>;
}

export function CurrencyDashboardPage({detailKey}){
  const {state,actions}=useMacroStore();
  const [range,setRange]=useState('1M');
  const [refreshing,setRefreshing]=useState(false);
  async function refreshRates(){
    setRefreshing(true);
    try{await Promise.allSettled(PAIRS.map(pair=>actions.fetchRate(pair.split('/')[0],'INR',{force:true})));}
    finally{setRefreshing(false);}
  }
  const rows=PAIRS.map(pair=>{
    const raw=state.ratesByPair[pair]?.value,classification=evaluateFxRateObservation(raw);
    const valid=Number.isFinite(raw?.rate)&&raw.rate>0&&classification?.asOf&&raw.date;
    const source=valid?raw.deliverySource??raw.receipt?.sourceId:null;
    return {pair,value:valid?raw.rate:null,date:valid?raw.date:null,source,
      status:valid?(raw.pegDerived?'PEG ESTIMATE':classification.stale?'RETAINED RATE':raw.referenceProvider==='ecb'?'ECB REFERENCE':'PUBLISHED RATE'):'UNAVAILABLE',exportable:valid&&isLocalExport(source)};
  });
  if(detailKey){
    const item=rows.find(row=>row.pair===detailKey),days=FX_RANGES.find(entry=>entry.id===range).days;
    const history=(state.historyByPair[item?.pair]?.[days]??[]).filter(point=>Number.isFinite(point.rate)&&point.rate>0&&/^\d{4}-\d{2}-\d{2}$/.test(point.date)).map(point=>({date:point.date,close:point.rate})).sort((a,b)=>a.date.localeCompare(b.date));
    const historySource=state.historySourcesByPair?.[item?.pair]?.[days];
    const [base,quote]=item?.pair.split('/')??[];
    return <section className="market-board" aria-label="Currency detail">
      <DetailHeader view="currency-macro" title={item?.pair??'Pair unavailable'}>
        {item&&<><button type="button" className="market-board-button" onClick={()=>actions.fetchRate(base,quote,{force:true}).catch(()=>{})}>Refresh rate</button>
          <MarketSave name={`${base}-${quote}.csv`} fields={['Pair','Type','Rate','Date','Source']} rows={[[item.pair,item.status,item.value,item.date,item.source],...history.map(point=>[item.pair,'Historical',point.close,point.date,historySource])]} disabled={!item.exportable||history.length>0&&!isLocalExport(historySource??item.source)} label="Save rate CSV…"/></>}
      </DetailHeader>
      {item&&<><div className="market-board-quote-line"><strong>{valueText(item.value)}</strong><span className="market-board-status">{item.status}</span><time dateTime={item.date??undefined}>{dateText(item.date)}</time><span>{item.source??EMPTY}</span></div>
        <HistoryView label="Rate history" rows={history} range={range} ranges={FX_RANGES} setRange={setRange} loading={state.historyLoading} onLoad={()=>actions.fetchRateHistory(base,quote,days).catch(()=>{})}/>
        {historySource&&<div className="market-board-footer">History · {historySource}</div>}
        {state.historyError&&<div role="status">{state.historyError}</div>}
      </>}
    </section>;
  }
  return <section className="market-board" aria-label="Currency pairs"><header className="market-board-heading"><h2>Currency</h2><div className="market-board-actions"><button type="button" className="market-board-button" disabled={refreshing} onClick={refreshRates}>Refresh rates</button><MarketSave name="currency-rates.csv" fields={['Pair','Rate','Status','Date','Source']} rows={rows.filter(item=>item.exportable).map(item=>[item.pair,item.value,item.status,item.date,item.source])} disabled={rows.some(item=>item.value!==null&&!item.exportable)}/></div></header>
    <div className="market-board-table"><table><thead><tr><th>Pair</th><th>Rate</th><th>Status</th><th>Source date</th><th>Detail</th></tr></thead><tbody>{rows.map(item=><tr key={item.pair}>
      <th scope="row">{item.pair}</th><td>{valueText(item.value)}</td><td>{item.status}</td><td>{dateText(item.date)}</td><td><a href={marketLink('currency-macro',item.pair)}>View</a></td>
    </tr>)}</tbody></table></div>
    <div className="market-board-footer"><a href="https://www.tradingview.com/markets/currencies/" target="_blank" rel="noreferrer">Live currency board ↗</a><span>References retain their publication date</span></div>
  </section>;
}

export function FundDashboardPage({detailKey}){
  const {state,actions}=useFundStore();
  const {master}=useInstrumentMaster();
  const [search,setSearch]=useState(''),[range,setRange]=useState('1Y'),[error,setError]=useState(''),[loading,setLoading]=useState(false);
  const code=detailKey?canonicalFundCode(detailKey.replace(/^FUND:/i,'')):null;
  const query=search.trim().replace(/\s+/g,' ');
  const direct=canonicalFundCode(query);
  const live=useFundDashboardSearch(query,!detailKey&&!direct&&query.length>=3&&!/^\d+$/.test(query));
  useEffect(()=>{
    if(code)void actions.fetchSchemeNav(code).catch(()=>{});
  },[actions,code]);
  if(detailKey){
    const nav=code?actions.newestKnownNav(code):null,history=state.historyCache?.[code];
    const navRequest=state.navByCode?.[code];
    const checking=navRequest?.status==='loading';
    const points=(history?.observations??[]).filter(row=>typeof row.date==='string'&&Number.isFinite(row.nav)&&row.nav>0).map(row=>({date:row.date,close:row.nav})).sort((a,b)=>a.date.localeCompare(b.date));
    const visible=inRange(points,FUND_RANGES.find(item=>item.id===range).days);
    const load=async()=>{setLoading(true);setError('');try{await actions.fetchSchemeHistory(code,{force:true});}catch(problem){setError(`MFapi history: ${problem.message}`);}finally{setLoading(false);}};
    return <section className="market-board" aria-label="Mutual fund detail">
      <DetailHeader view="funds" title={nav?.schemeName||history?.schemeName||(code?`AMFI ${code}`:'Scheme unavailable')}>
        {code&&<button type="button" className="market-board-button" disabled={checking}
          onClick={()=>void actions.fetchSchemeNav(code,{force:true}).catch(()=>{})}>{checking?'Checking NAV…':'Refresh NAV'}</button>}
        <MarketSave name={`fund-${code??'nav'}.csv`} fields={['AMFI code','NAV date','NAV','Source']} rows={visible.map(item=>[code,item.date,item.close,'MFapi'])} disabled={!mayPerformSourceAction('mfapi','LOCAL_CALCULATE')||history?.delivery==='imported'||history?.fullHistoryVerified===false} label="Save NAV history…"/>
      </DetailHeader>
      {code&&<><div className="market-board-quote-line">
        <strong>{nav?`₹${valueText(nav.nav)}`:EMPTY}</strong>
        <span className="market-board-status">{nav?(checking||nav.delivery==='cache'||navRequest?.error?'Last verified NAV':'Published NAV'):(checking?'Checking NAV…':'NAV unavailable')}</span>
        {nav?.date&&<time dateTime={nav.date}>{dateText(nav.date)}</time>}
        <span>AMFI {code} {nav?.plan??''} {nav?.option??''}</span><a href="https://www.mfapi.in/docs/" target="_blank" rel="noreferrer">MFapi ↗</a>
      </div>
      {navRequest?.error&&<div role="alert">MFapi NAV: {navRequest.error}</div>}
      <HistoryView label="NAV history" rows={visible} range={range} setRange={setRange} ranges={FUND_RANGES} loading={loading} onLoad={load}/>
      {error&&<div role="alert">{error}</div>}</>}
    </section>;
  }
  const local=searchLocalFundSuggestions(query,{savedCodes:state.savedCodes,historyCache:state.historyCache,
    newestKnownNav:schemeCode=>actions.newestKnownNav(schemeCode),instrumentMaster:master,limit:20});
  const entries=new Map(local.map(item=>[item.schemeCode,item.schemeName]));
  for(const row of live.rows)entries.set(row.schemeCode,row.schemeName);
  if(direct&&!entries.has(direct))entries.set(direct,`AMFI ${direct}`);
  return <section className="market-board" aria-label="Mutual fund list"><header className="market-board-heading"><h2>Mutual funds</h2><label>Scheme or AMFI code <input type="search" value={search} maxLength={120} placeholder="SBI Small Cap or 125497" onChange={event=>setSearch(event.target.value)}/></label></header>
    {live.loading&&<small role="status">Searching MFapi…</small>}
    {live.error&&<div className="market-board-actions"><small role="alert">{live.error}</small><button type="button" className="market-board-button" onClick={live.retry}>Retry search</button></div>}
    <div className="market-board-table"><table><thead><tr><th>Scheme</th><th>AMFI code</th><th>NAV</th><th>NAV date</th><th>Detail</th></tr></thead><tbody>{[...entries].map(([schemeCode,name])=>{
      const nav=actions.newestKnownNav(schemeCode);
      const scheme=nav?.schemeName??name;
      return <tr key={schemeCode}><th scope="row">{scheme}</th><td>{schemeCode}</td><td>{valueText(nav?.nav)}</td><td>{dateText(nav?.date)}</td>
        <td><a href={marketLink('funds',`FUND:${schemeCode}`)} aria-label={`View ${scheme}`}>View</a></td></tr>;
    })}</tbody></table>{!entries.size&&!live.loading&&!live.error&&<div className="market-board-empty">{query.length<3?'Enter a scheme name or AMFI code':'No matching funds'}</div>}</div>
  </section>;
}

function safeNewsLink(value){
  try{const url=new URL(value);return ['https:','http:'].includes(url.protocol)&&!url.username&&!url.password?url.href:null;}
  catch{return null;}
}

export function NewsDashboardPage({detailKey,releases=[],headlines=[]}){
  const {state}=useEventsStore();
  const [search,setSearch]=useState(''),[topic,setTopic]=useState('All'),[publisher,setPublisher]=useState('All');
  const rows=[...new Map([...(state.newsStories??[]),...headlines,...releases].flatMap(item=>{
    const url=safeNewsLink(item.url),title=item.title??item.headline;
    if(!url||!title)return [];
    const topic=/\b(fx|rupee|forex|currency|dollar)\b/i.test(title)?'Currency':/\b(mutual fund|nav|sip|amfi)\b/i.test(title)?'Mutual funds':'Markets';
    return [[url,{id:url,title,url,topic,publisher:item.publisher??item.ministry??'PIB',date:item.publishedAt??item.publishedOn??null}]];
  })).values()].sort((a,b)=>(b.date??'').localeCompare(a.date??''));
  const fields=['Headline','Publisher','Published','Link'];
  const csv=value=>[value.title,value.publisher,value.date,value.url];
  if(detailKey!=='news'){
    const item=rows.find(row=>`news:${row.id}`===detailKey);
    return <section className="market-board" aria-label="News detail"><DetailHeader view="ipo-events" backKey="news" title={item?.title??'Article unavailable'}>
      {item&&<MarketSave name="market-news-link.csv" fields={fields} rows={[csv(item)]} label="Save link…"/>}
    </DetailHeader>{item&&<div className="market-board-footer"><span>{item.publisher}</span><time dateTime={item.date??undefined}>{dateText(item.date)}</time><span>{item.topic}</span><a href={item.url} target="_blank" rel="noreferrer">Open original article ↗</a></div>}</section>;
  }
  const publishers=[...new Set(rows.map(item=>item.publisher))].sort();
  const visible=rows.filter(item=>(topic==='All'||topic===item.topic)&&(publisher==='All'||publisher===item.publisher)&&item.title.toLowerCase().includes(search.trim().toLowerCase()));
  return <section className="market-board" aria-label="Market news"><header className="market-board-heading"><h2>News</h2><MarketSave name="market-news-links.csv" fields={fields} rows={visible.map(csv)} label="Save links…"/></header>
    <div className="market-board-actions"><label>Search <input type="search" value={search} onChange={event=>setSearch(event.target.value)}/></label><label>Topic <select value={topic} onChange={event=>setTopic(event.target.value)}>{['All','Markets','Currency','Mutual funds'].map(value=><option key={value}>{value}</option>)}</select></label><label>Publisher <select value={publisher} onChange={event=>setPublisher(event.target.value)}>{['All',...publishers].map(value=><option key={value}>{value}</option>)}</select></label></div>
    <div className="market-board-table"><table><thead><tr><th>Headline</th><th>Topic</th><th>Publisher</th><th>Published</th><th>Detail</th></tr></thead><tbody>{visible.map(item=><tr key={item.id}>
      <th scope="row">{item.title}</th><td>{item.topic}</td><td>{item.publisher}</td><td>{dateText(item.date)}</td><td><a href={marketLink('ipo-events',`news:${item.id}`)}>View</a></td>
    </tr>)}</tbody></table>{!visible.length&&<div className="market-board-empty">No matching market news</div>}</div>
  </section>;
}
