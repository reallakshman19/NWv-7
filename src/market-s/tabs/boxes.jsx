/** Provider boxes used on more than one tab. */
import React from 'react';
import {
  BSE_SENSEX_URL, NSE_INDICES_URL, plenitude, priceChart, quotesList, tradingView,
} from '../data/widgets.js';
import { useMarketS } from '../ui/context.js';
import { WidgetBox } from '../ui/WidgetBox.jsx';

const BSE_ROWS = [['BSE:SENSEX', 'SENSEX'], ['BSE:BSE500', 'BSE 500']];

export function IndexBox({ list, title = 'NSE indices' }) {
  const { theme } = useMarketS();
  const phone = 160 + 60 * list.length;
  return <WidgetBox title={title} links={[['NSE page', NSE_INDICES_URL]]} sources={[
    plenitude('indices', { list }, theme, phone, 370),
    { ...quotesList('India, BSE', BSE_ROWS, theme), title: 'BSE indices', note: 'No NIFTY here. Only Plenitude provides it on a public page.' },
  ]} />;
}

export function SensexBox({ chart = false }) {
  const { theme } = useMarketS();
  const source = chart
    ? priceChart('SENSEX', 'BSE:SENSEX', theme, 340, 420)
    : tradingView('single-quote', { symbol: 'BSE:SENSEX' }, theme, 90);
  return <WidgetBox title="SENSEX" links={[['BSE page', BSE_SENSEX_URL]]} sources={[source]} />;
}

export function MoversBox({ count = 3 }) {
  const { theme } = useMarketS();
  return <WidgetBox title="Breadth and movers" sources={[
    plenitude('market', { count }, theme, count > 3 ? 850 : 700),
    { ...tradingView('screener', { defaultColumn: 'overview', defaultScreen: 'top_gainers', market: 'india', showToolbar: false }, theme, 480), title: 'Top gainers, BSE', note: null },
  ]} note="NSE companies worth Rs 300 crore or more. The SENSEX line in this box can be a day or two old." />;
}
