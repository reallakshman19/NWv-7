import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import ErrorBoundary from '../components/ErrorBoundary';
import PullIndicator from '../components/PullIndicator.jsx';
import { usePullToRefresh } from '../hooks/usePullToRefresh.js';
import { useSwipeTabs } from '../hooks/useSwipeTabs.js';
import { tabFiles } from '../runtime/tabFiles.js';
import { useAppThemeMode } from '../market/services/liveFeedsPreference.js';
import { MARKET_S_TABS, marketSPath, parseMarketSAddress } from './registry.js';
import { marketSEngine, useEngineSnapshot, useMarketSEngine } from './refresh/marketSEngine.js';
import { describeNseSession } from './refresh/nseClock.js';
import { MIN_MANUAL_GAP_MS } from './refresh/engine.js';
import { MarketSContext } from './ui/context.js';
import { Opening } from './ui/parts.jsx';
import { StatusDialog } from './ui/Status.jsx';
import { noticeFor, summarizeStatus } from './ui/statusText.js';
import { useBoxesBusy, useBoxesOnPage, useOnline, useWidgetResults } from './ui/widgetState.js';
import './market-s.css';

const { views: VIEWS, fetchAhead, show } = tabFiles({
  today: () => import('./tabs/Today.jsx'),
  indices: () => import('./tabs/Indices.jsx'),
  stocks: () => import('./tabs/Stocks.jsx'),
  funds: () => import('./tabs/Funds.jsx'),
  currency: () => import('./tabs/Currency.jsx'),
  news: () => import('./tabs/News.jsx'),
  portfolio: () => import('./tabs/Portfolio.jsx'),
}, () => navigator.onLine === false);
/** The open tab's own figures and boxes go first. */
const AHEAD_MS = 4_000;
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

/** One button for the whole page. It fetches what the open view shows, and turns until that has arrived. */
function RefreshButton({ busy, view, onPress }) {
  const [pressed, setPressed] = useState(false);
  useEffect(() => {
    if (!pressed) return undefined;
    const timer = setTimeout(() => setPressed(false), 800);
    return () => clearTimeout(timer);
  }, [pressed]);
  const turning = busy || pressed;
  return <button type="button" className="ms-refresh" aria-label={'Refresh ' + view} title={'Refresh ' + view} aria-busy={turning}
    onClick={() => { setPressed(true); onPress(); }}>
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 12a8 8 0 1 1-2.6-5.9L20 8.5" /><path d="M20 3.5v5h-5" />
    </svg>
    <span className="ms-wide-only">Refresh</span>
  </button>;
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
  const widgets = useWidgetResults(), online = useOnline(), boxes = useBoxesOnPage();
  const summary = summarizeStatus(snapshot, widgets, now, online), notice = noticeFor({ snapshot, widgets, boxes, online, now });
  const boxesBusy = useBoxesBusy();
  const [refreshed, setRefreshed] = useState({ count: 0, at: 0 });
  const place = `${tab}|${sub}`;
  const lastPlace = useRef(place);

  useEffect(() => {
    if (lastPlace.current === place) return;
    lastPlace.current = place;
    window.scrollTo(0, 0);
  }, [place]);

  useEffect(() => { show(tab); return () => show(null); }, [tab]);
  useEffect(() => {
    if (!online) return undefined;
    const timer = setTimeout(fetchAhead, AHEAD_MS);
    return () => clearTimeout(timer);
  }, [online]);

  const go = useCallback((target, options) => navigate(marketSPath(target), options), [navigate]);
  const refresh = () => {
    marketSEngine.refresh();
    const at = Date.now();
    if (at - refreshed.at >= MIN_MANUAL_GAP_MS) setRefreshed({ count: refreshed.count + 1, at });
  };
  const context = useMemo(
    () => ({ theme, now, session, refreshCount: refreshed.count, go }), [theme, now, session, refreshed.count, go]);

  const pull = usePullToRefresh(refresh);
  const swipe = useSwipeTabs({ count: MARKET_S_TABS.length, index: MARKET_S_TABS.findIndex(item => item.id === tab), onSelect: next => go({ tab: MARKET_S_TABS[next].id }) });

  const current = MARKET_S_TABS.find(item => item.id === tab);
  const View = VIEWS[tab];
  const view = [current.label, current.subs.find(item => item.id === sub)?.label].filter(Boolean).join(', ');
  return <MarketSContext.Provider value={context}>
    <div className="ms" data-market-s={tab} {...swipe}>
      <PullIndicator distance={pull.pullDistance} refreshing={pull.refreshing} />
      <header className="ms-head">
        <h1>Quick Market info</h1>
        <p>{session.text}</p>
      </header>
      <div className="ms-bar">
        <TabRow className="ms-tabs" label="Market sections" current={tab}
          items={MARKET_S_TABS.map(item => ({ ...item, to: marketSPath({ tab: item.id }) }))} />
        <RefreshButton busy={summary.busy || (boxesBusy && online)} view={view} onPress={refresh} />
      </div>
      {current.subs.length > 0 && <TabRow className="ms-subs" label={current.label + ' views'} current={sub}
        items={current.subs.map(item => ({ ...item, to: marketSPath({ tab, sub: item.id }) }))} />}
      {notice && <p className="ms-notice" data-kind={notice.kind} role="status"><span>{notice.text}</span>
        {notice.kind !== 'offline' && <button type="button" onClick={refresh}>Try again</button>}</p>}
      <main className="ms-body">
        <ErrorBoundary key={place} label={current.label}>
          <Suspense fallback={<Opening label={current.label} until={online ? null : 'you are online again'} />}>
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
