import React, { useState } from 'react';
import { COINS } from '../data/crypto.js';
import { INDICATORS } from '../data/economy.js';
import { METALS, metalChange, metalIn } from '../data/metals.js';
import { CURRENCIES, latestRate, pairView } from '../data/rates.js';
import { plenitude, quotesList } from '../data/widgets.js';
import { useMarketItems } from '../refresh/marketSEngine.js';
import { useMarketS } from '../ui/context.js';
import { formatDay, formatNumber, formatWhen, isLive } from '../ui/format.js';
import { useList } from '../ui/lists.js';
import { Change, Choice, SourceLine, TrendLine, Waiting } from '../ui/parts.jsx';
import { WidgetBox } from '../ui/WidgetBox.jsx';

const CODES = Object.keys(CURRENCIES);
function CurrencySelect({ value, onChange, label }) {
  return <select aria-label={label} value={value} onChange={event => onChange(event.target.value)}>
    {CODES.map(code => <option key={code} value={code}>{code}, {CURRENCIES[code]}</option>)}
  </select>;
}

/** Where today's rate sits between the 30-day low and high. */
function Range({ low, high, now, label }) {
  const place = high > low ? (now - low) / (high - low) * 100 : 50;
  return <span className="ms-range" role="img" aria-label={label}><i style={{ left: `${place}%` }} /></span>;
}

function PairTable({ rates, state }) {
  const { now } = useMarketS();
  const [pairs, setPairs, max] = useList('pairs');
  const [editing, setEditing] = useState(false);
  const [base, setBase] = useState('AED');
  const [quote, setQuote] = useState('INR');
  const up = index => setPairs(pairs.map((pair, at) => (at === index - 1 ? pairs[index] : at === index ? pairs[index - 1] : pair)));
  const next = `${base}/${quote}`;
  const views = pairs.map(pair => pairView(rates, pair));
  const date = views.find(Boolean)?.date;
  return <section className="ms-box"><h2>Rates{date && `, ${formatDay(date, now)}`}</h2>
    {!rates && <Waiting state={state} what="Rates" />}
    {rates && <table className="ms-table ms-pairs">
      <thead><tr><th>Pair</th><th className="ms-num">Rate</th><th className="ms-num">1 day</th><th>30 days</th>
        <th className="ms-num ms-wide-only">Low</th><th className="ms-wide-only" aria-label="Place in the 30-day range" /><th className="ms-wide-only">High</th>{editing && <th>Change</th>}</tr></thead>
      <tbody>{pairs.map((pair, index) => {
        const view = views[index];
        return <tr key={pair}>
          <td>{pair}</td><td className="ms-num"><strong>{formatNumber(view?.rate)}</strong></td><td className="ms-num"><Change value={view?.change} digits={2} /></td>
          <td className="ms-trend-cell"><TrendLine points={view?.points} label={`${pair}, last 30 days`} height={24} /></td>
          <td className="ms-num ms-wide-only">{formatNumber(view?.low)}</td>
          <td className="ms-wide-only">{view && <Range low={view.low} high={view.high} now={view.rate} label={`Between ${formatNumber(view.low)} and ${formatNumber(view.high)}`} />}</td>
          <td className="ms-wide-only">{formatNumber(view?.high)}</td>
          {editing && <td className="ms-row-tools">
            <button type="button" disabled={index === 0} onClick={() => up(index)} aria-label={`Move ${pair} up`}>Up</button>
            <button type="button" disabled={pairs.length === 1} onClick={() => setPairs(pairs.filter(other => other !== pair))} aria-label={`Remove ${pair}`}>Remove</button>
          </td>}
        </tr>;
      })}</tbody>
    </table>}
    <div className="ms-line">
      <button type="button" aria-pressed={editing} onClick={() => setEditing(!editing)}>{editing ? 'Done' : 'Add or arrange'}</button>
      {editing && <>
        <CurrencySelect label="Currency to add" value={base} onChange={setBase} />
        <CurrencySelect label="Priced in" value={quote} onChange={setQuote} />
        <button type="button" disabled={base === quote || pairs.includes(next) || pairs.length >= max} onClick={() => setPairs([...pairs, next])}>Add {next}</button>
      </>}
    </div>
  </section>;
}

function Converter({ rates }) {
  const [amount, setAmount] = useState('100');
  const [from, setFrom] = useState('OMR');
  const [to, setTo] = useState('INR');
  const rate = from === to ? 1 : latestRate(rates, from, to);
  const value = Number(amount.replace(/,/g, ''));
  return <section className="ms-box"><h2>Convert</h2>
    <div className="ms-line">
      <input aria-label="Amount" inputMode="decimal" className="ms-amount" value={amount} onChange={event => setAmount(event.target.value)} />
      <CurrencySelect label="From" value={from} onChange={setFrom} />
      <button type="button" onClick={() => { setFrom(to); setTo(from); }}>Swap</button>
      <CurrencySelect label="To" value={to} onChange={setTo} />
    </div>
    <p className="ms-result" aria-live="polite">{rate && value >= 0 ? <><strong>{formatNumber(value * rate, 2)}</strong> {to}</> : 'Enter an amount'}</p>
    <p className="ms-note">Reference rate, not a bank's or exchange house's rate.</p>
  </section>;
}

function Rates() {
  const { theme } = useMarketS();
  const state = useMarketItems(['rates'])('rates');
  return <div className="ms-stack">
    <div className="ms-rates">
      <Converter rates={state.value} />
      <PairTable rates={state.value} state={state} />
      <WidgetBox title="Market rate" sources={[quotesList('Currency', [
        ['FX_IDC:USDINR', 'USD/INR'], ['FX_IDC:OMRINR', 'OMR/INR'], ['FX_IDC:EURINR', 'EUR/INR'], ['FX_IDC:GBPINR', 'GBP/INR'],
      ], theme)]} note="Moves during the day. The rates in the table change once a day."
        spare={<p>The rates in the table come from another source and still work.</p>} />
    </div>
    <SourceLine states={[state]} />
  </div>;
}

const METAL_ROWS = [['XAU', 'Gold 24K', 1], ['XAU', 'Gold 22K', 22 / 24], ['XAG', 'Silver', 1], ['XPT', 'Platinum', 1], ['HG', 'Copper', 1]];
const PURITY = { '24K': 1, '22K': 22 / 24, '18K': 18 / 24 };

function MyGold({ gold, rates }) {
  const [grams, setGrams] = useState('10');
  const [purity, setPurity] = useState('22K');
  const weight = Number(grams);
  const worth = currency => formatNumber(weight >= 0 ? metalIn(gold, rates, currency, weight, PURITY[purity]) : null);
  return <section className="ms-box"><h2>My gold</h2>
    <div className="ms-line">
      <input aria-label="Grams" inputMode="decimal" className="ms-amount" value={grams} onChange={event => setGrams(event.target.value)} /> grams
      <Choice label="Purity" value={purity} onChange={setPurity} options={Object.keys(PURITY).map(name => [name, name])} />
    </div>
    <p className="ms-result" aria-live="polite"><strong>{worth('INR')}</strong> INR <strong>{worth('OMR')}</strong> OMR</p>
  </section>;
}

function Gold() {
  const { theme, now } = useMarketS();
  const ids = ['metal:XAU', 'metal:XAG', 'metal:XPT', 'metal:HG', 'rates', 'daystart'];
  const read = useMarketItems(ids);
  const rates = read('rates').value, dayStart = read('daystart').value;
  return <div className="ms-stack">
    <section className="ms-box"><h2>Metals, world price</h2>
      <table className="ms-table"><thead><tr><th>Metal</th><th className="ms-num">INR</th><th className="ms-num">OMR</th>
        <th className="ms-num ms-wide-only">USD</th><th className="ms-num">Today</th><th className="ms-num ms-wide-only">Time</th></tr></thead>
      <tbody>{METAL_ROWS.map(([symbol, name, purity]) => {
        const { value } = read('metal:' + symbol), metal = METALS[symbol];
        return <tr key={name}><td>{name}<small className="ms-under">per {metal.unit}{value?.daily && ', daily price'}</small></td>
          <td className="ms-num"><strong>{formatNumber(metalIn(value, rates, 'INR', metal.per, purity))}</strong></td>
          <td className="ms-num">{formatNumber(metalIn(value, rates, 'OMR', metal.per, purity))}</td>
          <td className="ms-num ms-wide-only">{purity === 1 ? `${formatNumber(value?.usd)}/${metal.quotedUnit}` : ''}</td>
          <td className="ms-num"><Change value={metalChange(value, dayStart)} /></td>
          <td className="ms-num ms-wide-only">{value ? `${isLive(value.at, now) && !value.daily ? 'Live ' : ''}${value.daily ? formatDay(new Date(value.at).toISOString().slice(0, 10), now) : formatWhen(value.at, now)}` : ''}</td></tr>;
      })}</tbody></table>
      <p className="ms-note">“Today” counts from 05:30 IST. Shops add duty, GST and making charges.</p>
    </section>
    <div className="ms-columns">
      <MyGold gold={read('metal:XAU').value} rates={rates} />
      <WidgetBox title="Energy" sources={[
        plenitude('commodities', { list: ['crude-oil', 'natural-gas'] }, theme, 310),
        quotesList('Energy', [['TVC:UKOIL', 'Brent crude'], ['TVC:USOIL', 'WTI crude']], theme),
      ]} />
    </div>
    <SourceLine states={ids.slice(0, 5).map(read)} />
  </div>;
}

function Crypto({ read }) {
  const { now } = useMarketS();
  const [coins, setCoins, max] = useList('coins');
  const [inRupees, setInRupees] = useState(true);
  const state = read('crypto');
  const rate = inRupees ? latestRate(read('rates').value, 'USD', 'INR') : 1;
  const others = Object.keys(COINS).filter(code => !coins.includes(code));
  return <section className="ms-box"><h2>Crypto{state.value && `, ${isLive(state.value.at, now) ? 'live ' : ''}${formatWhen(state.value.at, now)}`}</h2>
    {!state.value && <Waiting state={state} what="Crypto prices" />}
    <Choice label="Currency" value={inRupees} onChange={setInRupees} options={[[true, 'INR'], [false, 'USD']]} />
    <table className="ms-table"><tbody>{coins.map(code => {
      const coin = state.value?.coins[code];
      return <tr key={code}><td>{COINS[code]}</td><td className="ms-num"><strong>{formatNumber(coin && rate ? coin.usd * rate : null)}</strong></td>
        <td className="ms-num"><Change value={coin?.change} /></td>
        <td className="ms-num"><button type="button" className="ms-plain" disabled={coins.length === 1} aria-label={`Remove ${COINS[code]}`} onClick={() => setCoins(coins.filter(other => other !== code))}>Remove</button></td></tr>;
    })}</tbody></table>
    {others.length > 0 && coins.length < max && <div className="ms-line"><select aria-label="Add a coin" value="" onChange={event => setCoins([...coins, event.target.value])}>
      <option value="" disabled>Add a coin</option>{others.map(code => <option key={code} value={code}>{COINS[code]}</option>)}</select></div>}
    <p className="ms-note">Change over 24 hours. World price in US dollars, turned into rupees at the day's rate.</p>
  </section>;
}

function EconomyFacts({ read }) {
  const { now } = useMarketS();
  const policy = read('policy').value;
  const figure = (percent, digits) => (Number.isFinite(percent) ? formatNumber(percent, digits) + '%' : '–');
  const rows = [
    ['RBI repo rate', figure(policy?.IN?.percent, 2), policy?.IN && formatDay(policy.IN.date, now), 'https://data.bis.org/topics/CBPOL'],
    ['US Fed rate', figure(policy?.US?.percent, 2), policy?.US && formatDay(policy.US.date, now), 'https://data.bis.org/topics/CBPOL'],
    ...['inflation', 'growth'].map(name => [INDICATORS[name].label, figure(read(name).value?.percent, 1), read(name).value?.year, INDICATORS[name].page]),
  ];
  return <section className="ms-box"><h2>Economy</h2>
    <ul className="ms-rows ms-short">{rows.map(([name, value, date, href]) => <li key={name}><a href={href} target="_blank" rel="noreferrer">
      <span>{name}</span><strong className="ms-num">{value}</strong><small>{date ?? ''}</small></a></li>)}</ul>
    <p className="ms-note">Each figure carries its own date. A rate can have changed since then.</p>
  </section>;
}

function Economy() {
  const { now } = useMarketS();
  const ids = ['crypto', 'rates', 'policy', 'inflation', 'growth', 'news:official', 'news:rbi'];
  const read = useMarketItems(ids);
  const releases = ['news:official', 'news:rbi'].flatMap(id => read(id).value?.items ?? []).sort((a, b) => b.at - a.at).slice(0, 8);
  return <div className="ms-stack">
    <div className="ms-columns"><Crypto read={read} /><EconomyFacts read={read} /></div>
    <section className="ms-box"><h2>Official releases</h2>
      {!releases.length && <Waiting state={read('news:official')} what="Official releases" />}
      <ul className="ms-rows ms-stories">{releases.map(item => <li key={item.url}><a href={item.url} target="_blank" rel="noreferrer">
        <span>{item.title}</span><small>{item.day ? formatDay(item.day, now) : formatWhen(item.at, now)}, {item.publisher}</small></a></li>)}</ul>
    </section>
    <SourceLine states={ids.slice(0, 5).map(read)} />
  </div>;
}

export default function Currency({ sub }) {
  if (sub === 'gold') return <Gold />;
  if (sub === 'economy') return <Economy />;
  return <Rates />;
}
