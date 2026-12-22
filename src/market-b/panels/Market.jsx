/** Panels about one symbol or the whole market. Each is a small component that fetches what it shows. */
import React from 'react';
import { useData, useDoc, useQuote, useQuotes } from '../client.js';
import { dayText, formatClock, formatCount, formatDay, formatNumber, formatPrice, formatSigned, formatWhen, moveOf } from '../format.js';
import { useMarketB } from '../context.js';
import { Facts, Loaded, Move, Quiet, Range } from '../ui/Parts.jsx';

const encoded = key => encodeURIComponent(key ?? '');

export function OrderBook({ symbol }) {
  const quote = useQuote(symbol), depth = quote?.depth;
  if (!depth?.buy?.length && !depth?.sell?.length) return <Quiet>{/_INDEX|^(?:FX|METAL|COIN|FUND|PCR)\|/.test(symbol) ? 'An index, currency or metal has no order book. Pick a share or a future.' : 'The order book appears while the market is open and Upstox is connected.'}</Quiet>;
  const most = Math.max(...depth.buy.map(row => row[1]), ...depth.sell.map(row => row[1]), 1);
  return <table className="mb-book"><thead><tr><th>Qty</th><th>Buy</th><th>Sell</th><th>Qty</th></tr></thead>
    <tbody>{Array.from({ length: Math.max(depth.buy.length, depth.sell.length) }, (_, index) => {
      const [buy, sell] = [depth.buy[index], depth.sell[index]];
      return <tr key={index}>
        <td style={{ '--mb-share': buy ? buy[1] / most : 0 }} data-side="buy">{buy ? formatCount(buy[1]) : ''}</td><td>{buy ? formatPrice(buy[0], symbol) : ''}</td>
        <td>{sell ? formatPrice(sell[0], symbol) : ''}</td><td style={{ '--mb-share': sell ? sell[1] / most : 0 }} data-side="sell">{sell ? formatCount(sell[1]) : ''}</td>
      </tr>;
    })}</tbody>
    <tfoot><tr><td>{formatCount(quote.tbq)}</td><td colSpan={2}>Total</td><td>{formatCount(quote.tsq)}</td></tr></tfoot></table>;
}

export function DayFigures({ symbol }) {
  const quote = useQuote(symbol), levels = useData(symbol ? '/levels?key=' + encoded(symbol) : null, { every: 300_000 }).data;
  if (!quote) return <Quiet>No price yet.</Quiet>;
  const usual = levels?.usualVolume;
  return <>
    <Facts items={[
      ['Open', formatPrice(quote.o, symbol)], ['High', formatPrice(quote.h, symbol)], ['Low', formatPrice(quote.l, symbol)], ['Close before', formatPrice(quote.prev, symbol)],
      ...(quote.atp ? [['VWAP', formatPrice(quote.atp, symbol)]] : []), ...(quote.v > 0 ? [['Volume', `${formatCount(quote.v)}${usual > 0 ? `, ${formatNumber(quote.v / usual, 1)}x usual` : ''}`]] : []),
      ...(quote.high ? [['Price band', `${formatPrice(quote.low, symbol)} to ${formatPrice(quote.high, symbol)}`]] : []), ...(quote.oi ? [['Open interest', formatCount(quote.oi)]] : []),
    ]} />
    <Range low={quote.l} high={quote.h} value={quote.ltp} label="Price between day low and day high" />
  </>;
}

export function Levels({ symbol }) {
  const state = useData(symbol ? '/levels?key=' + encoded(symbol) : null, { every: 300_000 }), price = value => formatPrice(value, symbol);
  return <Loaded state={state} what="levels">{({ range, pivots, previous, atr, high52, low52 }) => (previous || range ? <Facts items={[
    ['First 15 minutes', range ? `${price(range.l)} to ${price(range.h)}` : null], ['Day before', previous ? `${price(previous.low)} to ${price(previous.high)}` : null],
    ['Pivot', pivots && price(pivots.p)], ['R1, R2', pivots && `${price(pivots.r1)}, ${price(pivots.r2)}`], ['S1, S2', pivots && `${price(pivots.s1)}, ${price(pivots.s2)}`],
    ['Usual daily range', atr && price(atr)], ['52 weeks', high52 ? `${price(low52)} to ${price(high52)}` : null],
  ]} /> : <Quiet>No price history for this one yet.</Quiet>)}</Loaded>;
}

const PULSE = ['NSE_INDEX|India VIX', 'PCR|NIFTY'];
export function Breadth() {
  const state = useData('/breadth', { on: 'board', every: 300_000 }), flows = useData('/flows', { on: 'job' }).data, quote = useQuotes(PULSE);
  const cash = who => flows?.find(row => row.kind === `${who}|NSE_EQ|CASH`);
  const [fii, dii] = [cash('fii'), cash('dii')];
  return <Loaded state={state} what="breadth">{({ now }) => {
    const total = now.up + now.down + now.same;
    return <>
      {total ? <>
        <p className="mb-updown"><strong>{formatNumber(now.up, 0)} up</strong><strong>{formatNumber(now.down, 0)} down</strong></p>
        <div className="mb-split" role="img" aria-label={`${now.up} shares up, ${now.down} down, ${now.same} unchanged`}><i data-dir="up" style={{ flexGrow: now.up }} /><i style={{ flexGrow: now.same }} /><i data-dir="down" style={{ flexGrow: now.down }} /></div>
      </> : <Quiet>Breadth starts with the first prices of the day.</Quiet>}
      <Facts items={[
        ['New 52-week highs, lows', total ? `${now.highs}, ${now.lows}` : null], ['India VIX', formatPrice(quote(PULSE[0])?.ltp)], ['NIFTY put-call ratio', formatNumber(quote(PULSE[1])?.ltp, 2)],
        ['Foreign funds, Rs crore', fii ? `${formatSigned(fii.buy - fii.sell, 0)} on ${formatDay(dayText(fii.day))}` : null], ['Indian funds, Rs crore', dii ? `${formatSigned(dii.buy - dii.sell, 0)} on ${formatDay(dayText(dii.day))}` : null],
      ]} />
      {now.at && <p className="ms-source">{now.source}, {formatClock(now.at)}</p>}
    </>;
  }}</Loaded>;
}

export function News({ symbol, all }) {
  const { now } = useMarketB();
  // Only shares have stories of their own. Anything else gets the latest headlines.
  const own = !all && symbol?.startsWith('NSE_EQ|');
  const state = useData(own ? '/news?limit=40&key=' + encoded(symbol) : '/news?limit=60', { on: 'world job', every: 300_000 });
  return <Loaded state={state} what="news">{rows => (rows.length ? <ul className="mb-stories">{rows.map(row => <li key={row.id}>
    <a href={row.url} target="_blank" rel="noreferrer noopener">{row.title}</a><small>{formatWhen(row.t, now)} {row.source}</small></li>)}</ul>
    : <Quiet>{own ? 'No stories about this share yet. They come from Upstox, for shares on your lists.' : 'No stories yet.'}</Quiet>)}</Loaded>;
}

export function Coming() {
  const state = useData('/coming', { every: 600_000, on: 'job' });
  return <Loaded state={state} what="dates">{rows => (rows.length ? <ul className="mb-stories">{rows.map(row => <li key={row.day + row.text}><span>{row.text}</span><small>{formatDay(row.day)}</small></li>)}</ul> : <Quiet>Nothing in the next weeks.</Quiet>)}</Loaded>;
}

export function Notes({ id }) {
  const [note, save] = useDoc('note', 'panel-' + id, { text: '' });
  return <textarea key={note.savedAt ? 'kept' : 'new'} className="mb-notes" aria-label="Notes" defaultValue={note.text} placeholder="Write anything. It is kept on this PC." maxLength={20_000} onBlur={event => { if (event.target.value !== note.text) save({ text: event.target.value }); }} />;
}

/** The name, price and move that sit above a chart. */
export function SymbolHead({ symbol }) {
  const quote = useQuote(symbol), { now } = useMarketB();
  const about = useData(symbol ? '/levels?key=' + encoded(symbol) : null).data?.about;
  return <p className="mb-symbol"><strong title={about?.name}>{about?.symbol ?? symbol?.split('|')[1]}</strong><b>{formatPrice(quote?.ltp, symbol)}</b><Move value={moveOf(quote)} />{quote?.prev > 0 && <span className="ms-change">{formatSigned(quote.ltp - quote.prev, 2)}</span>}<small>{quote?.t ? formatWhen(quote.t, now) : null}</small></p>;
}
