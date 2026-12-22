// @vitest-environment jsdom
import React from 'react';
import {render,screen,cleanup} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import {PortfolioPulse} from './PortfolioPulse.jsx';
import {HostedMarketActivity} from './HostedMarketActivity.jsx';
import {checkPriceSourceRequest} from '../../contracts/priceSourceQualification.js';

vi.mock('../portfolio/usePortfolioMarketDay.js',()=>({usePortfolioMarketDay:()=> '2026-12-04'}));
afterEach(cleanup);
const buy={id:'buy',instrumentKey:'NSE:INFY',date:'2026-11-25',type:'BUY',quantity:10,price:100,fee:0};
const account=(date,tx=buy)=>({
  transactions:[tx],manualPriceMarks:date?{'NSE:INFY':{asOfDate:date,price:120}}:{},
});
it('uses dated marks for value and profit, suppressing missing, stale and invalid totals',()=>{
  const {rerender}=render(<PortfolioPulse account={account('2026-12-04')}/>);
  expect(screen.getByText('Dated value').nextSibling.textContent).toBe('₹1,200.00');
  expect(screen.getByText('Unrealized P&L').nextSibling.textContent).toBe('₹200.00');
  rerender(<PortfolioPulse account={account()}/>);
  expect(screen.getByText(/0\/1 holdings/)).toBeTruthy();
  expect(screen.getByText('Dated value').nextSibling.textContent).toBe('Unavailable');
  rerender(<PortfolioPulse account={account('2026-11-26')}/>);
  expect(screen.getByText(/Historical value on 2026-11-26/)).toBeTruthy();
  expect(screen.getByText('Unrealized P&L').nextSibling.textContent).toBe('Unavailable');
  rerender(<PortfolioPulse account={account(null,{...buy,type:'SELL'})}/>);
  expect(screen.getByRole('alert')).toBeTruthy();
  expect(screen.queryByText('Realized P&L')).toBeNull();
});
it('allows only the exact heatmap display and respects the widget switch',()=>{
  const url='https://alphatradeai.in/embed/heatmap/nifty-50/dark';
  const request={sourceId:'alpha-nifty-heatmap',action:'EMBED',kind:'HOSTED_VIEW',url,
    instrument:{instrumentId:'INDEX:NSE:NIFTY50',type:'INDEX',currency:'INR',displayName:'NIFTY 50'}};
  expect(checkPriceSourceRequest(request).allowed).toBe(true);
  for(const change of [{url:url.replace('nifty-50','bank-nifty')},{url:url+'?symbol=x'},{action:'LOCAL_CALCULATE'},{action:'BROWSER_FETCH'},{action:'PUBLIC_SNAPSHOT'}]){
    expect(checkPriceSourceRequest({...request,...change}).allowed).toBe(false);
  }
  const {rerender,container}=render(<HostedMarketActivity active preferHeatmap/>);
  expect(container.querySelector('iframe')?.src).toBe(url);
  rerender(<HostedMarketActivity active={false} preferHeatmap/>);
  expect(container.querySelector('iframe')).toBeNull();
});
