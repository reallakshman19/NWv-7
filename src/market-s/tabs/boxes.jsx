/** Provider boxes used on more than one tab. */
import React, { useState } from 'react';
import {
  BSE_SENSEX_URL, NSE_INDICES_URL, NSE_MOVERS_URL, plenitude, priceChart, quotesList, smallChart, tradingView,
} from '../data/widgets.js';
import { useMarketS } from '../ui/context.js';
import { Choice } from '../ui/parts.jsx';
import { useWide } from '../ui/useWide.js';
import { WidgetBox } from '../ui/WidgetBox.jsx';
import { IndexFunds } from './IndexFunds.jsx';

const BSE_ROWS = [['BSE:SENSEX', 'SENSEX'], ['BSE:BSE500', 'BSE 500']];

export function IndexBox({ list, title = 'NSE indices' }) {
  const { theme } = useMarketS();
  const phone = 160 + 60 * list.length;
  return <WidgetBox title={title} links={[['NSE page', NSE_INDICES_URL]]} spare={<IndexFunds list={list} />} sources={[
    plenitude('indices', { list }, theme, phone, 370),
    { ...quotesList('India, BSE', BSE_ROWS, theme), title: 'BSE indices', note: null },
  ]} />;
}

/** TradingView has no shorter period for BSE symbols on a public page. */
const PERIODS = [['3M', '3 months'], ['12M', '1 year'], ['60M', '5 years'], ['ALL', 'All']];

/** The full chart on a desktop, a lighter one with our own period buttons on a phone. */
export function ChartBox({ name, symbol, desktop = 410, ...box }) {
  const { theme } = useMarketS();
  const wide = useWide();
  const [period, setPeriod] = useState('12M');
  if (wide) return <WidgetBox {...box} sources={[priceChart(name, symbol, theme, 340, desktop)]} />;
  return <WidgetBox {...box} sources={[smallChart(symbol, period, theme, 240)]}
    controls={<Choice label="Period" value={period} onChange={setPeriod} options={PERIODS} />} />;
}

export function SensexBox({ chart = false }) {
  const { theme } = useMarketS();
  const links = [['BSE page', BSE_SENSEX_URL]], spare = <IndexFunds list={['sensex']} />;
  if (chart) return <ChartBox title="SENSEX" name="SENSEX" symbol="BSE:SENSEX" desktop={420} links={links} spare={spare} />;
  return <WidgetBox title="SENSEX" links={links} spare={spare} sources={[tradingView('single-quote', { symbol: 'BSE:SENSEX' }, theme, 90)]} />;
}

export function MoversBox({ count = 3 }) {
  const { theme } = useMarketS();
  return <WidgetBox title="Breadth and movers" links={[['NSE page', NSE_MOVERS_URL]]} sources={[
    plenitude('market', { count }, theme, count > 3 ? 850 : 700),
    { ...tradingView('screener', { defaultColumn: 'overview', defaultScreen: 'top_gainers', market: 'india', showToolbar: false }, theme, 480), title: 'Top gainers, BSE', note: null },
  ]} note="NSE companies worth Rs 300 crore or more. The SENSEX line in this box can be a day or two old." />;
}
