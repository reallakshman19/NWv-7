import React, { useEffect, useRef, useState } from 'react';
import { FiActivity } from 'react-icons/fi';
import { FxReferenceCredit } from '../macro/FxReferenceCredit.jsx';
import { evaluateEcbFxObservation } from '../macro/fxFreshness.js';
import { fundNavDateWindow } from '../funds/fundMath.js';
import { describeFundNav } from '../../contracts/observationDisplay.js';
import { ECB_INR_REFERENCE_BASES as FX_BASES } from '../../registry/sourceRegistry.js';
import { MarketTrendChart } from './MarketTrendChart.jsx';
import { todayFundHistoryPoints, todayHistoryPoints } from './todayModel.js';

const days = 30;
const rateFormat = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 4 });

function useReferenceAttempt() {
  const pending = useRef(null);
  const [status, setStatus] = useState('idle');
  useEffect(() => () => pending.current?.abort(), []);
  const check = async (request) => {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setStatus('loading');
    try {
      await request(controller.signal);
      if (!controller.signal.aborted) setStatus('done');
    } catch (error) {
      if (!controller.signal.aborted) setStatus(error?.status === 429 ? 'limited' : 'failed');
    } finally {
      if (pending.current === controller) pending.current = null;
    }
  };
  return { status, check };
}

export function MarketFxTrend({ base, onBaseChange, state, actions }) {
  return <>
    <label className="mt-reference-picker">FX history pair
      <select value={base} onChange={(event) => {
        if (FX_BASES.includes(event.target.value)) onBaseChange(event.target.value);
      }}>
        {FX_BASES.map(currency => <option key={currency} value={currency}>{currency}/INR</option>)}
      </select>
    </label>
    <FxSeries key={base} base={base} state={state} actions={actions} />
  </>;
}

function FxSeries({ base, state, actions }) {
  const { status, check } = useReferenceAttempt();
  const pair = base + '/INR';
  const points = todayHistoryPoints(state.historyByPair?.[pair]?.[days]);
  const source = state.historySourcesByPair?.[pair]?.[days];
  const canPlot = points.length >= 2 && Boolean(source);
  const last = points.at(-1);
  const age = last ? evaluateEcbFxObservation(last.date) : null;
  const retained = Boolean(age && age.missedExpectedFixings > 0);
  const label = status === 'loading' ? 'Loading ' + pair + ' history…'
    : status === 'failed' || status === 'limited' ? pair + ' history could not be loaded.'
    : status === 'done' && !canPlot ? 'Not enough dated observations to draw a chart.'
    : null;
  return <>
    {canPlot ? <MarketTrendChart
      points={points.map(pt => ({ date: pt.date, value: pt.rate }))}
      label={base + ' to INR'} seriesLabel="daily reference points"
      formatValue={rate => rateFormat.format(rate)} tableLabel="View exact rates" unit={'INR per ' + base}>
        {points.length} daily reference points, not intraday prices.{' '}
        <FxReferenceCredit rate={{ base, deliverySource: source }} history />
        {retained && ' · Earlier dated series'}
      </MarketTrendChart> : <div className="mt-chart-empty">
        <FiActivity aria-hidden="true" />
        {!label && <p>Load dated reference rates to see the last 30 days.</p>}
      </div>}
    {label && <p className="mt-note" role="status">{label}{canPlot && status === 'failed' ? ' Earlier observations remain visible.' : ''}</p>}
    <button type="button" className="mt-button" disabled={status === 'loading'}
      onClick={() => check(signal => actions.fetchRateHistory(base, 'INR', days, { signal }))}>
      {status === 'failed' || status === 'limited' ? 'Retry history' : canPlot ? 'Check for newer history' : 'Load 30-day history'}
    </button>
  </>;
}

export function MarketFundTodayDetail({ code, state, actions, onOpenFunds }) {
  const latest = useReferenceAttempt();
  const history = useReferenceAttempt();
  const nav = actions.newestKnownNav(code);
  const obs = describeFundNav(code, nav, state.navByCode?.[code]?.status);
  const existing = state.windowHistoryByCode?.[code];
  const range = fundNavDateWindow();
  const points = todayFundHistoryPoints(existing, code);
  const earlierRange = existing?.windowStart !== range.windowStart || existing?.windowEnd !== range.windowEnd;
  const historyIssue = history.status === 'limited' ? 'MFapi rate limited this check.'
    : history.status === 'failed' ? 'Could not check the NAV history.' : '';
  return <div className="mt-detail-body">
    <p>
      {obs.value === null ? 'NAV unavailable' : '₹' + rateFormat.format(obs.value)}{' '}
      {obs.date && <>· {obs.status} · <time dateTime={obs.date}>{obs.date}</time></>}
      {obs.source && <> · {obs.source}</>}
    </p>
    {obs.check && <p role="status">{obs.check}</p>}
    <div className="mt-reference-actions">
      <button type="button" className="mt-button" disabled={latest.status === 'loading' || state.navByCode?.[code]?.status === 'loading'}
        onClick={() => latest.check(signal => actions.fetchSchemeNav(code, { signal, force: true }))}>Check latest NAV</button>
      <button type="button" className="mt-button" disabled={history.status === 'loading'}
        onClick={() => history.check(signal => actions.fetchSchemeWindowHistory(code, { days: 14, signal }))}>
        {history.status === 'loading' ? 'Loading NAV history…' : historyIssue ? 'Retry NAV history' : points.length ? 'Check 14-day NAV history' : 'Load 14-day NAV history'}
      </button>
    </div>
    {historyIssue && <p className="mt-note" role="status">{historyIssue}{points.length > 0 ? ' Earlier observations remain visible.' : ''}</p>}
    {points.length >= 2 && <MarketTrendChart points={points} label={'AMFI scheme ' + code}
      seriesLabel="reported NAV points" formatValue={value => '₹' + rateFormat.format(value)}
      tableLabel="View exact NAVs" unit="INR per unit">
      {earlierRange ? 'Earlier 14-calendar-day window' : '14-calendar-day window'} · AMFI via MFapi. Reported NAVs only; no values are filled in.
    </MarketTrendChart>}
    {points.length === 1 && <p>Only one NAV was reported in this window: ₹{points[0].value} on{' '}
      <time dateTime={points[0].date}>{points[0].date}</time>. AMFI via MFapi.</p>}
    {!points.length && history.status === 'done' && <p role="status">No qualified dated NAVs for this window.</p>}
    <button type="button" className="mt-button" onClick={onOpenFunds}>Open Funds workspace</button>
  </div>;
}
