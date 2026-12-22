import React,{useId} from 'react';
import {parseInstrumentKey} from '../../contracts/instrumentIdentity.js';
import {getNseQuoteUrl} from '../equity/equityMetadata.js';
import {useWatchlist} from '../equity/watchlistStore.js';
import {useFundStore} from '../funds/fundStore.js';
import {isDemoSamplePortfolio} from '../portfolio/demoSamplePortfolio.js';
import {usePortfolioStore} from '../portfolio/portfolioStore.js';
import {PortfolioPulse} from './PortfolioPulse.jsx';
import {NseSourceTime} from './NseDashboardFeed.jsx';

const SHORTCUT_LIMIT=4;
const INR=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:4});
const CHANGE=new Intl.NumberFormat('en-IN',{signDisplay:'exceptZero',minimumFractionDigits:2,maximumFractionDigits:4});

export function MarketNewDesk({onNavigate,stockQuotes=[]}){
  const headingId=useId();
  const {state:portfolio}=usePortfolioStore();
  const {keys:watchlist,isPersistent}=useWatchlist();
  const {state:funds}=useFundStore();
  const active=portfolio.portfolios.find(account=>account.id===portfolio.activePortfolioId)??portfolio.portfolios[0];
  const transactionCount=active?.transactions?.length??0;
  const savedStocks=watchlist.map(parseInstrumentKey).filter(instrument=>instrument?.exchange==='NSE');
  const quotesByKey=new Map(stockQuotes.map(quote=>[quote.id,quote]));
  const savedFunds=funds.savedCodes;

  return <section className="market-board" aria-labelledby={headingId}>
    <header className="market-board-heading">
      <h2 id={headingId}>My workbench</h2>
      <div className="market-board-actions">
        <button className="market-board-button" type="button" onClick={()=>onNavigate('reports')}>Import daily reports</button>
        <button className="market-board-button" type="button" onClick={()=>onNavigate('catalog')}>Instrument catalogue</button>
      </div>
    </header>
    <div className="market-new-desk-grid">
      <section className="market-new-desk-card" aria-label="Active portfolio">
        <header className="market-board-heading"><h3>Portfolio</h3>
          <button className="market-board-button" type="button" onClick={()=>onNavigate('portfolio')}>Open ledger</button>
        </header>
        <strong>{active?.name||'No portfolio selected'}</strong>
        <small>{transactionCount} {transactionCount===1?'transaction':'transactions'}{isDemoSamplePortfolio(active)?' · Sample account':''}</small>
        {transactionCount>0&&<PortfolioPulse account={active}/>}
        {portfolio.storageWarning&&<small role="status">Portfolio storage needs review</small>}
      </section>
      <section className="market-new-desk-card" aria-label="Saved stocks">
        <header className="market-board-heading"><h3>Stock watchlist</h3>
          <button className="market-board-button" type="button" onClick={()=>onNavigate('equity')}>Manage stocks</button>
        </header>
        <small>{savedStocks.length} saved{isPersistent?'':' · Session only'}</small>
        {savedStocks.length>0&&<div className="market-board-table market-nse-watchlist">
          <table aria-label="NSE stock watchlist quotes">
            <thead><tr><th scope="col">Stock</th><th scope="col">Last traded</th></tr></thead>
            <tbody>{savedStocks.map(({key,symbol})=>{
              const quote=quotesByKey.get(key);
              return <tr key={key}>
                <th scope="row"><button type="button" className="market-board-button" aria-label={'Research '+key}
                  onClick={()=>onNavigate('equity',{key})}>{symbol}</button></th>
                <td>{quote?<>
                  <strong>{INR.format(quote.value)}</strong>
                  {Number.isFinite(quote.changePercent)&&<small> {CHANGE.format(quote.changePercent)}%</small>}
                  <NseSourceTime asOf={quote.asOf} date={quote.date}/>
                </>:<small>No verified quote · <a href={getNseQuoteUrl(symbol)} target="_blank" rel="noreferrer"
                    aria-label={'View '+symbol+' on NSE'}>View on NSE ↗</a></small>}</td>
              </tr>;
            })}</tbody>
          </table>
        </div>}
      </section>
      <section className="market-new-desk-card" aria-label="Saved funds">
        <header className="market-board-heading"><h3>Saved funds</h3>
          <button className="market-board-button" type="button" onClick={()=>onNavigate('funds')}>Find a fund</button>
        </header>
        <small>{savedFunds.length} saved{funds.storageWarning?' · Storage needs review':''}</small>
        <div className="market-board-actions market-new-desk-items">
          {savedFunds.slice(0,SHORTCUT_LIMIT).map(code=>{
            const name=funds.navByCode[code]?.value?.schemeName??funds.historyCache[code]?.schemeName;
            return <button key={code} type="button" className="market-board-button"
              aria-label={name?`${name}, AMFI ${code}`:`AMFI ${code}`}
              onClick={()=>onNavigate('funds',{key:'FUND:'+code})}>{name??`AMFI ${code}`}</button>;
          })}
        </div>
      </section>
    </div>
  </section>;
}
