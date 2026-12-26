import React, { useState } from 'react';
import { defaultNotesStore, useEquityNote } from '../../market/features/equity/notesStore.js';
import { getNseAnnouncementsUrl, getNseQuoteUrl } from '../../market/features/equity/equityMetadata.js';
import { resolveNseResearchKey } from '../../market/features/equity/equityResearchResolution.js';
import { useWatchlist } from '../../market/features/equity/watchlistStore.js';
import { stockName } from '../data/nseNames.js';
import { targetIn } from '../data/notes.js';
import { NSE_MOVERS_URL, bseSymbol, plenitude, quotesList, smallChart, tradingView, trendlyne } from '../data/widgets.js';
import { useMarketS } from '../ui/context.js';
import { FindStock } from '../ui/FindStock.jsx';
import { formatNumber } from '../ui/format.js';
import { SharedStocks } from '../ui/SharedLists.jsx';
import { Choice } from '../ui/parts.jsx';
import { useWide } from '../ui/useWide.js';
import { WidgetBox } from '../ui/WidgetBox.jsx';
import { ChartBox, MoversBox } from './boxes.jsx';

const symbolOf = key => key.replace(/^NSE:/, '');

function PriceBox({ symbol }) {
  const { theme } = useMarketS();
  return <WidgetBox key={symbol} title={`${symbol}, NSE`} links={[['NSE page', getNseQuoteUrl(symbol)]]} sources={[
    plenitude('stock', { symbol }, theme, 480, 410),
    { ...smallChart(bseSymbol(symbol), '12M', theme, 240), title: `${symbol}, BSE`, note: 'Blank for a stock listed only on NSE.' },
  ]} note="Can run an hour or two behind. The box shows its own time." />;
}

function Note({ symbol }) {
  const { note, saveNote } = useEquityNote('NSE:' + symbol);
  const [draft, setDraft] = useState(null);
  return <section className="ms-box"><h2>My note on {symbol}</h2>
    {draft === null
      ? <div className="ms-line"><p className="ms-notetext">{note?.text ?? 'No note yet. A line such as “Target 1,500” shows in your list.'}</p>
        <button type="button" onClick={() => setDraft(note?.text ?? '')}>{note ? 'Edit' : 'Write a note'}</button></div>
      : <form className="ms-stack" onSubmit={event => { event.preventDefault(); saveNote(draft); setDraft(null); }}>
        <textarea aria-label={`Note on ${symbol}`} rows={4} maxLength={2000} value={draft} onChange={event => setDraft(event.target.value)} />
        <div className="ms-line"><button type="submit">Keep note</button><button type="button" onClick={() => setDraft(null)}>Cancel</button></div>
      </form>}
  </section>;
}

function MyList({ itemKey }) {
  const { theme, go } = useMarketS();
  const wide = useWide();
  const { keys, removeKey, reorderKeys } = useWatchlist();
  const symbols = keys.map(symbolOf);
  const [open, setOpen] = useState(itemKey && symbols.includes(itemKey) ? itemKey : null);
  const selected = open && symbols.includes(open) ? open : wide ? symbols[0] : null;
  const research = symbol => go({ tab: 'stocks', sub: 'research', key: symbol });
  const detail = selected && <div className="ms-stack">
    <PriceBox symbol={selected} />
    <Note key={selected} symbol={selected} />
    <div className="ms-line">
      <button type="button" onClick={() => research(selected)}>Open research</button>
      <button type="button" disabled={keys.indexOf('NSE:' + selected) < 1} onClick={() => reorderKeys(keys.indexOf('NSE:' + selected), keys.indexOf('NSE:' + selected) - 1)}>Move up</button>
      <button type="button" onClick={() => removeKey('NSE:' + selected)}>Remove from list</button>
    </div>
  </div>;
  if (!symbols.length) return <div className="ms-stack"><FindStock onPick={research} /><p className="ms-quiet">Your list is empty. Find a stock, then choose “Add to my list”.</p><SharedStocks /></div>;
  return <div className="ms-stack">
    <FindStock onPick={research} />
    <div className="ms-columns">
      <div className="ms-stack">
        <WidgetBox key={symbols.join()} title="My list, BSE last close" sources={[quotesList('My list', symbols.map(symbol => [bseSymbol(symbol), stockName(symbol) ?? symbol]), theme)]}
          note="A stock listed only on NSE is missing here. Use its price card." spare={<p>Choose a stock below. Its price card comes from another provider.</p>} />
        <section className="ms-box"><h2>Prices and notes</h2>
          <ul className="ms-rows ms-short">{symbols.map(symbol => {
            const target = targetIn(defaultNotesStore.getNote('NSE:' + symbol)?.text);
            return <li key={symbol}><button type="button" aria-expanded={wide ? undefined : symbol === selected} aria-pressed={wide ? symbol === selected : undefined} onClick={() => setOpen(symbol === selected && !wide ? null : symbol)}>
              <span>{stockName(symbol) ?? symbol}</span><span className="ms-num">{target && `Target ${formatNumber(target)}`}</span><small>{symbol === selected ? 'shown' : 'show'}</small></button>
            {!wide && symbol === selected && detail}</li>;
          })}</ul>
        </section>
      </div>
      {wide && detail}
    </div>
    <SharedStocks />
  </div>;
}

const REVIEWS = [['qvt', 'Scores'], ['swot', 'SWOT'], ['checklist', 'Checks'], ['technical', 'Trend']];
const REVIEW_TITLES = { qvt: 'Scores', swot: 'Strengths and weaknesses', checklist: 'Check before you buy', technical: 'Technicals, end of day' };

function Research({ itemKey }) {
  const { go } = useMarketS();
  const wide = useWide();
  const { keys, addKey, removeKey } = useWatchlist();
  const [review, setReview] = useState('qvt');
  const [message, setMessage] = useState('');
  const key = resolveNseResearchKey(itemKey?.toUpperCase() ?? '') ?? keys[0] ?? 'NSE:RELIANCE';
  const symbol = symbolOf(key), listed = keys.includes(key);
  const pick = next => { setMessage(''); go({ tab: 'stocks', sub: 'research', key: next }); };
  const toggle = () => { const result = listed ? removeKey(key) : addKey(key); setMessage(result?.ok === false ? result.reason : ''); };
  const box = kind => <WidgetBox key={kind + symbol} title={REVIEW_TITLES[kind]} sources={[trendlyne(kind, symbol)]} links={[['NSE page', getNseQuoteUrl(symbol)]]} />;
  return <div className="ms-stack">
    <FindStock onPick={pick} />
    <div className="ms-line">
      <h2 className="ms-name">{stockName(symbol) ?? symbol} <small>{symbol}</small></h2>
      <button type="button" onClick={toggle}>{listed ? 'Remove from my list' : 'Add to my list'}</button>
      <a className="ms-button" href={getNseQuoteUrl(symbol)} target="_blank" rel="noreferrer">NSE page</a>
      <a className="ms-button" href={getNseAnnouncementsUrl(symbol)} target="_blank" rel="noreferrer">Company filings</a>
      {message && <p role="alert" className="ms-warn">{message}</p>}
    </div>
    <div className="ms-columns">
      <PriceBox symbol={symbol} />
      <ChartBox key={symbol} title="Chart, BSE" name={symbol} symbol={bseSymbol(symbol)} note="Blank for a stock listed only on NSE." />
      {wide && REVIEWS.map(([kind]) => box(kind))}
    </div>
    {!wide && <><Choice label="Review" value={review} onChange={setReview} options={REVIEWS} />{box(review)}</>}
    <Note key={symbol} symbol={symbol} />
  </div>;
}

function Screener() {
  const { theme } = useMarketS();
  return <div className="ms-stack">
    <div className="ms-screener">
      <MoversBox count={5} />
      <WidgetBox title="India screener, BSE stocks" links={[['NSE gainers and losers', NSE_MOVERS_URL]]} sources={[tradingView('screener', { defaultColumn: 'overview', defaultScreen: 'top_gainers', market: 'india', showToolbar: true }, theme, 560, 850)]}
        note="Filters belong to TradingView and reset when the page is refreshed." />
    </div>
  </div>;
}

export default function Stocks({ sub, itemKey }) {
  if (sub === 'research') return <Research itemKey={itemKey} />;
  if (sub === 'screener') return <Screener />;
  return <MyList itemKey={itemKey} />;
}
