import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import ErrorBoundary from '../components/ErrorBoundary';
import { useAppThemeMode } from '../market/services/liveFeedsPreference.js';
import { MARKET_S_TABS, marketSPath, parseMarketSAddress } from './registry.js';
import { marketSEngine, useEngineSnapshot, useMarketSEngine } from './refresh/marketSEngine.js';
import { describeNseSession } from './refresh/nseClock.js';
import { MIN_MANUAL_GAP_MS } from './refresh/engine.js';
import { MarketSContext } from './ui/context.js';
import { StatusDialog } from './ui/Status.jsx';
import { summarizeStatus } from './ui/statusText.js';
import { useWidgetResults } from './ui/widgetState.js';
import './market-s.css';

const VIEWS = {
  today: lazy(() => import('./tabs/Today.jsx')),
  indices: lazy(() => import('./tabs/Indices.jsx')),
  stocks: lazy(() => import('./tabs/Stocks.jsx')),
  funds: lazy(() => import('./tabs/Funds.jsx')),
  currency: lazy(() => import('./tabs/Currency.jsx')),
  news: lazy(() => import('./tabs/News.jsx')),
  portfolio: lazy(() => import('./tabs/Portfolio.jsx')),
};
const TICK_MS = 15_000;

function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => { if (document.visibilityState !== 'hidden') setNow(Date.now()); };
    const timer = setInterval(tick, TICK_MS);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tick); };
  }, []);
  return now;
}

/** One row of links. The current one scrolls into view on narrow screens. */
function TabRow({ items, current, className, label }) {
  const row = useRef(null);
  useEffect(() => {
    const link = row.current?.querySelector('[aria-current]');
    if (link) row.current.scrollLeft = link.offsetLeft - (row.current.clientWidth - link.offsetWidth) / 2;
  }, [current]);
  return <nav ref={row} className={className} aria-label={label}>
    {items.map(item => <Link key={item.id} to={item.to} aria-current={item.id === current ? 'page' : undefined}>
      {item.short ? <><span className="ms-wide-only">{item.label}</span><span className="ms-narrow-only">{item.short}</span></> : item.label}
    </Link>)}
  </nav>;
}

export default function MarketS() {
  useMarketSEngine();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const address = useMemo(() => parseMarketSAddress(params), [params]);
  const { tab, sub, key, status } = address;
  const now = useNow();
  const session = useMemo(() => describeNseSession(now), [now]);
  const theme = useAppThemeMode();
  const snapshot = useEngineSnapshot();
  const summary = summarizeStatus(snapshot, useWidgetResults(), now);
  const [refreshed, setRefreshed] = useState({ count: 0, at: 0 });
  const place = `${tab}|${sub}`;
  const lastPlace = useRef(place);

  useEffect(() => {
    if (lastPlace.current === place) return;
    lastPlace.current = place;
    window.scrollTo(0, 0);
  }, [place]);

  const go = useCallback((target, options) => navigate(marketSPath(target), options), [navigate]);
  const refresh = () => {
    marketSEngine.refresh();
    const at = Date.now();
    if (at - refreshed.at >= MIN_MANUAL_GAP_MS) setRefreshed({ count: refreshed.count + 1, at });
  };
  const context = useMemo(
    () => ({ theme, now, session, refreshCount: refreshed.count, go }), [theme, now, session, refreshed.count, go]);

  const current = MARKET_S_TABS.find(item => item.id === tab);
  const View = VIEWS[tab];
  return <MarketSContext.Provider value={context}>
    <div className="ms" data-market-s={tab}>
      <header className="ms-head">
        <h1>Market_S</h1>
        <p>{session.text}</p>
        <button type="button" onClick={refresh} disabled={summary.busy}>{summary.busy ? 'Refreshing' : 'Refresh'}</button>
      </header>
      <TabRow className="ms-tabs" label="Market sections" current={tab}
        items={MARKET_S_TABS.map(item => ({ ...item, to: marketSPath({ tab: item.id }) }))} />
      {current.subs.length > 0 && <TabRow className="ms-subs" label={current.label + ' views'} current={sub}
        items={current.subs.map(item => ({ ...item, to: marketSPath({ tab, sub: item.id }) }))} />}
      <main className="ms-body">
        <ErrorBoundary key={place} label={current.label}>
          <Suspense fallback={<p className="ms-quiet">Opening {current.label}</p>}>
            <View sub={sub} itemKey={key} />
          </Suspense>
        </ErrorBoundary>
      </main>
      <footer className="ms-bottom">
        <p role="status">{summary.text}</p>
        {summary.late.length > 0 && <button type="button" onClick={refresh}>Retry</button>}
        <button type="button" onClick={() => go({ tab, sub, key, status: true })}>Status</button>
      </footer>
      {status && <StatusDialog snapshot={snapshot} now={now} session={session} onClose={() => go({ tab, sub, key }, { replace: true })} />}
    </div>
  </MarketSContext.Provider>;
}
