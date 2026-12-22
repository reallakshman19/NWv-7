import React,{useMemo} from 'react';
import {describePortfolioValuation,POSITION_MARK_LABELS} from '../portfolio/portfolioValuation.js';
import {usePortfolioMarketDay} from '../portfolio/usePortfolioMarketDay.js';
import {useVerifiedPortfolioMarks} from '../portfolio/useVerifiedPortfolioMarks.js';

const money=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'});
const amount=value=>Number.isFinite(value)?money.format(value):'Unavailable';

export function PortfolioPulse({account}){
  const day=usePortfolioMarketDay();
  const marks=useVerifiedPortfolioMarks(account);
  const ledger=useMemo(()=>describePortfolioValuation(account.transactions,marks,day),
    [account.transactions,marks,day]);
  if(ledger.hasInvalidLedger||ledger.futureTrade)return <small role="alert">{ledger.note} Review the ledger.</small>;

  const open=ledger.positions.filter(position=>position.currentQty>0);
  const marked=open.filter(position=>position.markStatus==='DATED').length;
  const metrics=[
    ['Open cost',ledger.totalRemainingCostBasis],
    ['Realized P&L',ledger.totalRealizedPnL],
    ...(open.length?[['Dated value',ledger.totalCurrentValue],['Unrealized P&L',ledger.totalUnrealizedPnL]]:[]),
  ];
  return <div className="market-portfolio-pulse">
    <dl>{metrics.map(([label,value])=><div key={label}>
      <dt>{label}</dt><dd data-direction={label.endsWith('P&L')&&Number.isFinite(value)?Math.sign(value):undefined}>{amount(value)}</dd>
    </div>)}</dl>
    {ledger.hasUnknownFees&&<small>Missing fees limit cost and P&amp;L calculations.</small>}
    {open.length>0?<details>
      <summary>{marked}/{open.length} holdings with recent marks</summary>
      <ul>{open.map(position=><li key={position.positionKey}>
        <strong>{position.instrumentKey}</strong> × {position.currentQty.toLocaleString('en-IN',{maximumFractionDigits:8})}
        <small>{position.markStatus==='DATED'?amount(position.currentValue):POSITION_MARK_LABELS[position.markStatus]??'Price needed'}
          {position.mark?.date&&' · '+position.mark.date}</small>
      </li>)}</ul>
    </details>:<small>All positions closed</small>}
    {open.length>0&&<small>{ledger.status==='DATED'?'Saved prices as of '+ledger.date+' · Not live':
      ledger.status==='HISTORICAL'?'Historical value on '+ledger.date+' · '+amount(ledger.historicalValue):
      ledger.status==='MISSING'?'Add dated prices in the ledger to complete valuation.':ledger.note}</small>}
  </div>;
}
