// @vitest-environment jsdom
import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MarketFundTodayDetail, MarketFxTrend } from './MarketReferenceTrends.jsx';
import { todayFundHistoryPoints } from './todayModel.js';

const now = new Date('2026-12-05T06:45Z');
const dec3 = '2026-12-03', dec4 = '2026-12-04', dec5 = '2026-12-05';
const code = '122639';
const window = {
  schemeCode: code, windowStart: '2026-11-22', windowEnd: dec5,
  observations: [{date: dec3, nav: 71.2345}, {date: dec4, nav: 72.3456}],
};
const frozen = () => vi.setSystemTime(now);
function ChartHarness({actions,state}){
  const [base,setBase]=useState('USD');
  return <MarketFxTrend base={base} onBaseChange={setBase} actions={actions} state={state}/>;
}
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('Market Today source-dated native charts', () => {
  it('FX: loads only the selected known pair, cancels a superseded view, and never labels its old data EUR/INR', async () => {
    frozen();
    const actions = { fetchRateHistory: vi.fn((base, quote, days, {signal}) =>
      base === 'USD' ? new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
        : Promise.reject(new Error('offline'))) };
    const state = {
      historyByPair: { 'USD/INR': { 30: [{date: dec3, rate: 89.1},{date: dec4, rate: 89.2}] }},
      historySourcesByPair: { 'USD/INR': { 30: 'frankfurter' }},
    };
    const { rerender } = render(<ChartHarness actions={actions} state={state}/>);
    expect(screen.getByRole('img', {name:/USD to INR/})).toBeTruthy();
    expect(actions.fetchRateHistory).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', {name:'Check for newer history'}));
    expect(actions.fetchRateHistory).toHaveBeenCalledWith('USD','INR',30,{signal:expect.any(AbortSignal)});
    fireEvent.change(screen.getByLabelText('FX history pair'), { target: { value: 'EUR' } });
    expect(actions.fetchRateHistory.mock.calls[0][3].signal.aborted).toBe(true);
    expect(screen.queryByRole('img', {name:/USD to INR|EUR to INR/})).toBeNull();
    fireEvent.click(screen.getByRole('button', {name:'Load 30-day history'}));
    expect(actions.fetchRateHistory).toHaveBeenLastCalledWith('EUR','INR',30,{signal:expect.any(AbortSignal)});
    await screen.findByText('EUR/INR history could not be loaded.');
    rerender(<ChartHarness actions={actions} state={{
      historyByPair:{...state.historyByPair, 'EUR/INR': {30:[{date:dec3,rate:104.9},{date:dec4,rate:105.1}]}},
      historySourcesByPair:{...state.historySourcesByPair,'EUR/INR': {30:'frankfurter'}},
    }}/>);
    expect(screen.getByRole('img', {name:/EUR to INR/})).toBeTruthy();
    expect(screen.queryByRole('img', {name:/USD to INR/})).toBeNull();
    expect(screen.getByText('105.1')).toBeTruthy();
  });

  it('Fund: explicit latest/history checks, retained rows on outage, exact dated NAV table, and no invented values', async () => {
    frozen();
    const actions = {
      newestKnownNav: vi.fn(() => ({schemeCode:code,nav:72.3456,date:dec4,delivery:'cache'})),
      fetchSchemeNav: vi.fn(() => Promise.reject(new Error('offline'))),
      fetchSchemeWindowHistory: vi.fn(() => Promise.reject(Object.assign(new Error('limited'),{status:429}))),
    };
    const state = { navByCode:{[code]:{status:'error'}},windowHistoryByCode:{[code]:window} };
    const open = vi.fn();
    render(<MarketFundTodayDetail code={code} state={state} actions={actions} onOpenFunds={open}/>);
    expect(screen.getByText(/Last verified NAV/)).toBeTruthy();
    expect(screen.getByText('NAV check failed')).toBeTruthy();
    expect(screen.getByRole('img',{name:/AMFI scheme 122639: 2 reported NAV points/})).toBeTruthy();
    expect(screen.getByText('71.2345')).toBeTruthy();
    expect(screen.getByText('72.3456')).toBeTruthy();
    expect(actions.fetchSchemeWindowHistory).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button',{name:'Check latest NAV'}));
    expect(actions.fetchSchemeNav).toHaveBeenCalledWith(code,{signal:expect.any(AbortSignal),force:true});
    fireEvent.click(screen.getByRole('button',{name:'Check 14-day NAV history'}));
    expect(actions.fetchSchemeWindowHistory).toHaveBeenCalledWith(code,{days:14,signal:expect.any(AbortSignal)});
    await waitFor(() => expect(screen.getByText(/rate limited.*Earlier observations remain visible/)).toBeTruthy());
    expect(screen.getByRole('img',{name:/2 reported NAV points/})).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:'Open Funds workspace'}));
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('Fund: wrong scheme, wrong range, future/zero values, and conflicting date do not cross the plot boundary', () => {
    expect(todayFundHistoryPoints(window,'123456',now.getTime())).toEqual([]);
    expect(todayFundHistoryPoints({...window,windowStart:'2026-11-20'},code,now.getTime())).toEqual([]);
    expect(todayFundHistoryPoints({...window,observations:[
      ...window.observations,{date:dec3,nav:123},{date:dec5,nav:0},{date:'2026-12-06',nav:999},
    ]},code,now.getTime())).toEqual([{date:dec4,value:72.3456}]);
  });
});
