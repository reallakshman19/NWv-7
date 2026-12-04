import React, { useEffect, useId, useRef, useState } from 'react';
import { FiActivity, FiArrowLeft, FiArrowRight, FiCalendar, FiLayers, FiList, FiX } from 'react-icons/fi';
import { fromCanonicalKey } from '../equity/equityModel.js';
import { useWatchlist } from '../equity/watchlistStore.js';
import { useEventsStore } from '../events/eventsStore.js';
import { FxReferenceCredit } from '../macro/FxReferenceCredit.jsx';
import { useMacroStore } from '../macro/macroStore.js';
import { usePortfolioStore } from '../portfolio/portfolioStore.js';
import { replayPortfolio } from '../portfolio/portfolioAccounting.js';
import { qualifyTrackedEquities } from '../../../services/marketEquityPolicy.js';
import { formatMarketTimestamp } from '../../../utils/marketSession.js';
import { selectTodayEvents, selectTodayFx, todayHistoryPoints } from './todayModel.js';
import './marketToday.css';

const HISTORY_DAYS = 30;
const QUOTE_MODES = new Set(['live', 'snapshot', 'cache', 'stale-snapshot', 'stale-cache']);
const compactRate = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const formatRate = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 4 });

function Action({ children, ...props }) {
  return <button type="button" className="mt-action" {...props}>{children} <FiArrowRight aria-hidden="true" /></button>;
}

function Panel({ icon: Icon, title, action, children }) {
  const id = useId();
  return <section className="mt-panel" aria-labelledby={id}>
    <div className="mt-panel-head"><h2 id={id}>{React.createElement(Icon, { 'aria-hidden': true })} {title}</h2>{action}</div>
    {children}
  </section>;
}

function Detail({ title, onClose, children }) {
  const headingId = useId();
  const dialog = useRef(null);
  useEffect(() => {
    const node = dialog.current;
    const opener = document.activeElement;
    node.showModal();
    return () => {
      if (node.open) node.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  return <dialog ref={dialog} className="mt-detail" aria-labelledby={headingId}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <div className="mt-panel-head"><h2 id={headingId}>{title}</h2>
      <button type="button" className="mt-close" aria-label="Close details" onClick={onClose}><FiX aria-hidden="true" /></button>
    </div>
    {children}
  </dialog>;
}

function Quote({ quote, compact = false }) {
  return <>
    <strong className="mt-quote-value">{quote.rate ? (compact ? compactRate : formatRate).format(quote.rate.rate) : '—'}</strong>
    <span className="mt-quote-meta">{quote.status}
      {quote.date && <>{!quote.rate ? ' since ' : ' · '}<time dateTime={quote.date}>{quote.date}</time></>}
    </span>
  </>;
}

function HistoryChart({ points, source }) {
  const first = points[0], last = points.at(-1);
  const min = Math.min(...points.map(point => point.rate));
  const max = Math.max(...points.map(point => point.rate));
  const padding = Math.max((max - min) * .12, .005);
  const start = Date.parse(first.date), end = Date.parse(last.date);
  const xy = point => [
    12 + 576 * (Date.parse(point.date) - start) / (end - start),
    140 - 120 * (point.rate - min + padding) / (max - min + 2 * padding)
  ];
  return <figure className="mt-chart">
    <div className="mt-chart-range"><span>Low {formatRate.format(min)}</span><span>High {formatRate.format(max)}</span></div>
    <svg viewBox="0 0 600 160" width="600" height="160" role="img"
      aria-label={`USD to INR: ${points.length} daily reference points, ${first.date} to ${last.date}. Low ${min}, high ${max}.`}>
      {[20, 60, 100, 140].map(y => <line key={y} x1="12" x2="588" y1={y} y2={y} className="mt-grid-line" />)}
      <polyline points={points.map(xy).map(point => point.join(',')).join(' ')} className="mt-chart-line" />
      {points.map(point => {
        const [x, y] = xy(point);
        return <circle key={point.date} cx={x} cy={y} r="2.8" className="mt-chart-dot" />;
      })}
    </svg>
    <div className="mt-chart-range"><time dateTime={first.date}>{first.date}</time><time dateTime={last.date}>{last.date}</time></div>
    <figcaption>{points.length} daily reference points, not intraday prices. <FxReferenceCredit rate={{ deliverySource: source }} history /></figcaption>
    <details className="mt-chart-table"><summary>View exact rates</summary><table><thead><tr><th scope="col">Date</th><th scope="col">INR per USD</th></tr></thead>
      <tbody>{points.map(point => <tr key={point.date}><td>{point.date}</td><td>{point.rate}</td></tr>)}</tbody>
    </table></details>
  </figure>;
}

function FxTrend({ state, actions }) {
  const [load, setLoad] = useState('idle');
  const pending = useRef(false);
  const points = todayHistoryPoints(state.historyByPair['USD/INR']?.[HISTORY_DAYS]);
  const source = state.historySourcesByPair?.['USD/INR']?.[HISTORY_DAYS];
  const canPlot = points.length >= 2 && Boolean(source);
  const requestHistory = async () => {
    if (pending.current) return;
    pending.current = true;
    setLoad('loading');
    try {
      const series = await actions.fetchRateHistory('USD', 'INR', HISTORY_DAYS);
      setLoad(todayHistoryPoints(series).length >= 2 ? 'done' : 'insufficient');
    } catch {
      setLoad('failed');
    } finally {
      pending.current = false;
    }
  };
  return <>
    {canPlot ? <HistoryChart points={points} source={source} /> :
      <div className="mt-chart-empty">
        <FiActivity aria-hidden="true" />
        <p role="status">{{
          idle: 'Load dated reference rates to see the last 30 days.',
          loading: 'Loading USD/INR history…',
          failed: 'USD/INR history could not be loaded.',
          insufficient: 'Not enough dated observations to draw a chart.',
          done: 'History has no verified source to display.'
        }[load]}</p>
        <button type="button" className="mt-button" disabled={load === 'loading'} onClick={requestHistory}>
          {load === 'failed' || load === 'insufficient' ? 'Retry history' : 'Load 30-day history'}
        </button>
      </div>}
  </>;
}

export default function MarketTodayPreview({ data, error, loading, onNavigate, onExit }) {
  const { state: macro, actions } = useMacroStore();
  const { keys } = useWatchlist();
  const { state: events } = useEventsStore();
  const { state: portfolio } = usePortfolioStore();
  const [detail, setDetail] = useState(null);
  const [research, setResearch] = useState(false);
  const firstHeading = useRef(null);
  useEffect(() => firstHeading.current.focus({ preventScroll: true }), []);
  const rates = selectTodayFx(macro.ratesByPair);
  const quote = rates.find(item => item.id === detail);
  const marketEvents = selectTodayEvents(events.events);
  const active = portfolio.portfolios.find(item => item.id === portfolio.activePortfolioId);
  // Count positions without consulting marks: the preview does not vouch for their valuation.
  const ledger = replayPortfolio(active?.transactions || []);
  const quotes = new Map((QUOTE_MODES.has(data?.sourceMode) ? qualifyTrackedEquities(data.equities) : [])
    .map(item => [item.symbol, item]));
  const saved = keys.map(fromCanonicalKey).filter(Boolean);
  const symbol = detail?.startsWith('equity:') ? detail.slice(7) : null;
  const equity = symbol ? quotes.get(symbol) : null;

  return <div className="page-container market-today">
    <header className="mt-header">
      <div><span className="mt-kicker">MARKET DESK <span className="mt-chip">Preview</span></span>
        <h1 ref={firstHeading} tabIndex={-1}>Market Today</h1>
        <p>Daily market references, your watchlist, and what’s ahead.</p>
      </div>
      <div className="mt-header-actions">
        <button type="button" className="mt-button" onClick={() => setDetail('status')}>Data status</button>
        <button type="button" className="mt-button" onClick={onExit}><FiArrowLeft aria-hidden="true" /> Classic Market</button>
      </div>
    </header>
    <nav className="mt-nav" aria-label="Market preview">
      <button type="button" aria-current="page" onClick={() => document.getElementById('mt-content')?.focus()}>Today</button>
      <button type="button" onClick={() => onNavigate('equity')}>Watchlist</button>
      <button type="button" onClick={() => onNavigate('portfolio')}>Portfolio</button>
      <button type="button" aria-expanded={research} aria-controls="mt-research" onClick={() => setResearch(value => !value)}>Research</button>
      <button type="button" onClick={() => onNavigate('lab')}>Lab</button>
    </nav>
    <div id="mt-research" className="mt-research" hidden={!research}>
      {[['indices', 'Indices'], ['equity', 'Stocks'], ['funds', 'Funds'], ['currency-macro', 'FX & Gold'], ['ipo-events', 'Events']]
        .map(([id, label]) => <Action key={id} onClick={() => onNavigate(id)}>{label}</Action>)}
    </div>
    <main id="mt-content" tabIndex={-1}>
      <Panel title="Market pulse" icon={FiActivity}
        action={<Action onClick={() => onNavigate('currency-macro')}>Currency desk</Action>}>
        <div className="mt-pulse">
          {rates.map(item => <button type="button" className="mt-quote" key={item.id} onClick={() => setDetail(item.id)}>
            <span>{item.id}</span><Quote quote={item} compact />
          </button>)}
        </div>
        <p className="mt-note">{data?.sourceMode === 'free-open-only'
          ? 'No approved native exchange prices. Use Research for exchange references.'
          : 'Exchange references are in Research.'}</p>
      </Panel>
      <div className="mt-split">
        <Panel title="USD/INR trend" icon={FiActivity}><FxTrend state={macro} actions={actions} /></Panel>
        <Panel title="Watchlist" icon={FiList} action={<Action onClick={() => onNavigate('equity')}>Manage</Action>}>
          {saved.length ? <ul className="mt-rows">{saved.slice(0, 5).map(ticker => {
            const row = quotes.get(ticker);
            return <li key={ticker}><button type="button" className="mt-row" onClick={() => setDetail('equity:' + ticker)}>
              <span><strong>{ticker}</strong><small>NSE</small></span>
              <span>{row ? '₹' + formatRate.format(row.value) : 'Quote unavailable'}
                {row && <small>{formatMarketTimestamp(row.quoteAt)}</small>}</span>
            </button></li>;
          })}</ul> : <p className="mt-empty">No saved stocks. Add symbols in Watchlist to see them here.</p>}
          {saved.length > 5 && <p className="mt-note">Showing 5 of {saved.length} saved symbols.</p>}
        </Panel>
      </div>
      <div className="mt-split mt-equal">
        <Panel title="Portfolio" icon={FiLayers} action={<Action onClick={() => onNavigate('portfolio')}>Open ledger</Action>}>
          <p className="mt-empty">{ledger.hasInvalidLedger ? 'Some transactions need review before valuing this portfolio.'
            : ledger.activeHoldingsCount ? `${ledger.activeHoldingsCount} open positions in your local ledger. No current valuation shown here.`
              : 'No open positions in your local ledger.'}</p>
        </Panel>
        <Panel title="What’s ahead" icon={FiCalendar} action={<Action onClick={() => onNavigate('ipo-events')}>Calendar</Action>}>
          {marketEvents.length ? <ul className="mt-rows">{marketEvents.map(event => <li className="mt-event" key={event.id}>
            <span><time dateTime={event.startDate}>{event.startDate}</time>
              {event.endDate && event.endDate !== event.startDate && <> to <time dateTime={event.endDate}>{event.endDate}</time></>}
            </span><span><strong>{event.title}</strong><small>{event.authority} · IST</small></span>
          </li>)}</ul> : <p className="mt-empty">No upcoming events with a confirmed date in this calendar.</p>}
        </Panel>
      </div>
    </main>
    {detail && <Detail title={quote?.id || (symbol ? `${symbol} · NSE` : 'Market data status')} onClose={() => setDetail(null)}>
      {quote ? <div className="mt-detail-body">
        <Quote quote={quote} />
        {quote.rate && <p><FxReferenceCredit rate={quote.rate} />{quote.retained && ' · Retained reference'}</p>}
        {quote.rate?.pegDerived && <p>Uses the USD/INR daily reference and the OMR/USD peg. Not a direct OMR/INR quote.</p>}
        <button type="button" className="mt-button" disabled={macro.ratesByPair[quote.id]?.status === 'loading'}
          onClick={() => actions.fetchRate(quote.base, 'INR', { force: true }).catch(() => {})}>
          {macro.ratesByPair[quote.id]?.status === 'loading' ? 'Checking…' : 'Check this rate'}
        </button>
        {quote.error && <p role="status">The last check failed. Any displayed rate retains its original date.</p>}
      </div> : symbol ? <div className="mt-detail-body">
        {equity ? <p>₹{formatRate.format(equity.value)} · {equity.sourceProvider || equity.provider || equity.source}
          <br />As of {formatMarketTimestamp(equity.quoteAt)}</p> : <p>No qualified NSE quote for this saved symbol.</p>}
        <Action onClick={() => onNavigate('equity')}>Open Watchlist</Action>
      </div> : <div className="mt-detail-body">
        {loading && <p role="status">Checking the market publication…</p>}
        {error && <p role="status">The market publication could not be checked. Currency references are dated separately.</p>}
        <p>Currency cards show dates from their own sources, not a single dashboard timestamp.</p>
        <ul className="mt-rows">{rates.map(item => <li className="mt-event" key={item.id}>
          <strong>{item.id}</strong> <span>{item.status}{item.date ? ' · ' + item.date : ''}</span>
        </li>)}</ul>
        <Action onClick={() => onNavigate('health')}>Open full source health</Action>
      </div>}
    </Detail>}
    <footer className="mt-note">Reference data only. Source times and availability differ by instrument.</footer>
  </div>;
}
