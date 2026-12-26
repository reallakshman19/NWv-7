import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import ErrorBoundary from '../components/ErrorBoundary';
import { Opening } from '../market-s/ui/parts.jsx';
import { useAppThemeMode } from '../market/services/liveFeedsPreference.js';
import { tabFiles } from '../runtime/tabFiles.js';
import { isFund, isShare, pageOf } from './address.js';
import { connect, hear, isLost, useData, useDoc, useLine } from './client.js';
import { MarketBContext } from './context.js';
import { formatBytes, formatClock, formatDay } from './format.js';
import { addressOf, MARKET_B_TABS, parseAddress } from './registry.js';
import { chime, leadWindow, popup } from './sound.js';
import { Dialog } from './ui/Parts.jsx';
import { Search } from './ui/Search.jsx';
import '../market-s/market-s.css';
import './market-b.css';

const { views: VIEWS, fetchAhead, show } = tabFiles({ desk: () => import('./tabs/Desk.jsx'), day: () => import('./tabs/Day.jsx'), invest: () => import('./tabs/Invest.jsx'), funds: () => import('./tabs/Funds.jsx'), currency: () => import('./tabs/Currency.jsx'), portfolio: () => import('./tabs/Portfolio.jsx'), news: () => import('./tabs/News.jsx'), alerts: () => import('./tabs/Alerts.jsx'), data: () => import('./tabs/Data.jsx') }, isLost);
const FIRST = { A: 'NSE_INDEX|Nifty 50', B: 'NSE_INDEX|Nifty Bank', C: 'NSE_EQ|INE002A01018' };
/** The tab and page an address opens, in words. */
const pageName = to => { const { tab, sub } = parseAddress(new URLSearchParams(to.split('?')[1])), entry = MARKET_B_TABS.find(item => item.id === tab); return `Open ${entry.label}${sub ? ' > ' + entry.subs.find(item => item.id === sub).label : ''}`; };
const LITTLE_ROOM = 500 * 1024 * 1024;
const NO_KEYS = Object.freeze({ own: Object.freeze([]) });
const KEYS = [['/', 'Find a symbol, page or command'], ['1 to 9', 'Open a tab'], ['?', 'Show these keys'], ['Esc', 'Close what is open']];

function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1_000); return () => clearInterval(timer); }, []);
  return now;
}
const typing = element => element?.closest?.('input, textarea, select, [contenteditable]');

/** Said beside the clock while something other than the usual source brings the prices. */
function insteadOf(board, token, trading) {
  if (board?.step === 'nse') return trading ? (token === 'missing' ? 'Prices are a few minutes late' : 'Prices from NSE, a few minutes late') : null;
  if (board?.step === 'bars') return 'NSE does not answer. New prices only for what you follow';
  if (board?.step === 'kept') return `No price source answers. ${board.at ? `Prices of ${formatClock(board.at)} stay` : 'The last prices stay'}`;
  return trading && token === 'missing' ? 'Prices are a few minutes late' : null;
}
function Line({ line, now, board }) {
  const stream = line.status?.stream, token = line.status?.token, session = line.status?.session, instead = insteadOf(board, token, ['open', 'auction'].includes(session?.phase));
  const [state, text] = line.state === 'lost' ? ['bad', 'Market(Desktop) stopped. Trying again. To start it: run_market_b.bat'] : line.state === 'connecting' ? ['wait', 'Connecting'] : stream?.state === 'live' ? ['live', 'LIVE']
    : stream?.state === 'reconnecting' || stream?.state === 'connecting' ? ['wait', ['Reconnecting to Upstox', instead].filter(Boolean).join('. ')] : ['expired', 'refused'].includes(token) ? ['wait', ['Your Upstox token stopped working. Data > Settings', instead].filter(Boolean).join('. ')]
      : [['bars', 'kept'].includes(board?.step) ? 'wait' : 'rest', [session?.text, instead].filter(Boolean).join('. ')];
  return <p className="mb-state" data-state={state} role="status"><i aria-hidden="true" />{text} <time>{formatClock(now)}:{String(new Date(now).getUTCSeconds()).padStart(2, '0')} IST</time></p>;
}

export default function MarketB() {
  const [params] = useSearchParams(), navigate = useNavigate(), theme = useAppThemeMode(), now = useNow(), line = useLine();
  const { tab, sub, item, panel } = useMemo(() => parseAddress(params), [params]);
  const [groups, saveGroups] = useDoc('settings', 'groups', FIRST), [look] = useDoc('settings', 'look', null), [keys] = useDoc('settings', 'keys', NO_KEYS), own = keys.own ?? NO_KEYS.own;
  const [toasts, setToasts] = useState([]), [help, setHelp] = useState(false);
  const search = useRef(null), lead = useRef(false);
  const program = useData('/state', { on: 'alert board', every: 60_000 }).data, fired = program?.alerts, room = program?.room;
  const go = useCallback(address => navigate(addressOf(address)), [navigate]);
  const notify = useCallback(text => {
    const id = Math.random();
    setToasts(list => [...list.slice(-3), { id, ...(typeof text === 'string' ? { title: text } : text) }]);
    setTimeout(() => setToasts(list => list.filter(toast => toast.id !== id)), typeof text === 'string' ? 5_000 : 15_000);
  }, []);
  const pick = useCallback((group, key) => saveGroups({ ...FIRST, ...groups, [group]: key }), [groups, saveGroups]);

  useEffect(() => { connect(); return leadWindow(value => { lead.current = value; }); }, []);
  useEffect(() => { show(tab); return () => show(null); }, [tab]);
  useEffect(() => { if (line.state !== 'open') return undefined; const timer = setTimeout(fetchAhead, 2_000); return () => clearTimeout(timer); }, [line.state]);
  useEffect(() => {
    const leave = [
      hear('alert', event => { notify(event); if (lead.current) { popup(event, () => go({ tab: 'alerts', sub: 'history' })); if (event.sound) chime(); } }),
      hear('trouble', text => notify(text)), hear('restored', ({ line: again }) => { if (again) notify('Market(Desktop) is back'); }),
    ];
    return () => { for (const stop of leave) stop(); };
  }, [notify, go]);
  useEffect(() => {
    const press = event => {
      if (event.ctrlKey || event.metaKey || event.altKey || typing(event.target) || document.querySelector('dialog[open]')) return;
      if (event.key === '/') { event.preventDefault(); search.current?.focus(); }
      else if (event.key === '?') setHelp(true);
      else if (/^[1-9]$/.test(event.key) && MARKET_B_TABS[event.key - 1]) go({ tab: MARKET_B_TABS[event.key - 1].id });
      else { const mine = own.find(item => item.key === event.key.toLowerCase()); if (mine?.to?.startsWith('/market-b?')) navigate(mine.to); }
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [go, own, navigate]);

  const commands = useMemo(() => MARKET_B_TABS.flatMap(entry => [{ label: entry.label, name: 'Open this tab', run: () => go({ tab: entry.id }) }, ...entry.subs.map(child => ({ label: `${entry.label}: ${child.label}`, name: 'Open this page', run: () => go({ tab: entry.id, sub: child.id }) }))]), [go]);
  const shown = { ...FIRST, ...groups };
  /** A fund opens its page. On the long-term pages a share does too. Anything else goes to the chart you are looking at. */
  const open = found => {
    if (isFund(found.key)) { go(pageOf(found.key)); return; }
    pick('A', found.key);
    if (tab === 'invest' && isShare(found.key)) go(pageOf(found.key)); else if (tab !== 'desk') go({ tab: 'day', sub: 'live' });
  };
  const context = { theme, now, session: line.status?.session ?? null, groups: shown, pick, go, notify };
  const current = MARKET_B_TABS.find(entry => entry.id === tab), View = VIEWS[tab];

  if (line.state === 'signed-out') return <div className="ms mb"><h1>Market(Desktop)</h1><p className="ms-quiet">This window is not signed in. Start Market(Desktop) with run_market_b.bat. It opens the page for you.</p></div>;
  const body = <ErrorBoundary key={`${tab}|${sub}`} label={current.label}><Suspense fallback={<Opening label={current.label} until={line.state === 'lost' ? 'Market(Desktop) is back' : null} />}><View sub={sub} item={item} panel={panel} /></Suspense></ErrorBoundary>;
  return <MarketBContext.Provider value={context}><div className="ms mb" data-market-b={tab} data-tight={look?.tight || undefined}>
    {!panel && <><header className="mb-head"><h1>Market(Desktop)</h1>
      <Search inputRef={search} placeholder="/  Find a symbol, page or command" label="Find a symbol, page or command" commands={commands} onPick={open} />
      <Line line={line} now={now} board={program?.board} /><Link className="ms-button" to={addressOf({ tab: 'alerts', sub: 'history' })}>Alerts today {fired ?? 0}</Link><button type="button" onClick={() => setHelp(true)}>Keys</button></header>
    <nav className="ms-tabs" aria-label="Market(Desktop) sections">{MARKET_B_TABS.map((entry, index) => <Link key={entry.id} to={addressOf({ tab: entry.id })} title={`Key ${index + 1}`} aria-current={entry.id === tab ? 'page' : undefined}>{entry.label}</Link>)}</nav>
    {current.subs.length > 0 && <nav className="ms-subs" aria-label={current.label + ' views'}>{current.subs.map(entry => <Link key={entry.id} to={addressOf({ tab, sub: entry.id })} aria-current={entry.id === sub ? 'page' : undefined}>{entry.label}</Link>)}</nav>}</>}
    {!panel && program?.newer && <p className="mb-room" role="status">A newer Market(Desktop) of {formatDay(program.newer.built.slice(0, 10))} is ready. <a href={program.newer.page} target="_blank" rel="noreferrer">Get it</a>, close the black window, and start the new one. Your data stays.</p>}
    {!panel && (room?.full || (room?.free !== null && room?.free < LITTLE_ROOM)) && <p className="mb-room ms-warn" role="alert">{room.full ? 'The disk is full, so nothing new is kept. Free some space, and it goes on by itself.' : `Only ${formatBytes(room.free)} left on the disk. Market(Desktop) needs about 2 GB.`}</p>}
    <p className="mb-narrow">Market(Desktop) is made for a desktop screen at least 1280 px wide.</p>
    <main className="ms-body ms-stack">{body}</main>
    <div className="mb-toasts" role="status" aria-live="polite">{toasts.map(toast => <p key={toast.id}><strong>{toast.title}</strong>{toast.detail && <span>{toast.detail}</span>}<button type="button" aria-label="Close this message" onClick={() => setToasts(list => list.filter(other => other.id !== toast.id))}>×</button></p>)}</div>
    {help && <Dialog title="Keys" onClose={() => setHelp(false)}><dl className="mb-facts">{[...KEYS, ...own.map(item => [item.key, pageName(item.to)])].map(([key, what]) => <div key={key}><dt><kbd>{key}</kbd></dt><dd>{what}</dd></div>)}</dl></Dialog>}
  </div></MarketBContext.Provider>;
}
