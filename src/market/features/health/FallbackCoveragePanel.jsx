import React from 'react';
import {
  AUTOMATIC_FX_REFERENCE_PAIRS,
  ECB_HISTORY_DELIVERY_SOURCES,
  ECB_LATEST_DELIVERY_SOURCES
} from '../macro/fxMath.js';
import { getMarketSource, mayPerformSourceAction } from '../../registry/sourceRegistry.js';

const FALLBACK_TARGET = 3;

function ecbDeliveryPaths(sourceIds) {
  const [primary, ...fallbacks] = sourceIds
    .filter(id => mayPerformSourceAction(id, 'BROWSER_FETCH'))
    .map(id => getMarketSource(id).publisher);
  return { primary, fallbacks, upstream: 'Shared ECB fixing' };
}

const SERIES = [
  ...AUTOMATIC_FX_REFERENCE_PAIRS.map(([base, quote]) => ({
    name: `${base}/${quote}`,
    kind: 'Daily reference',
    ...ecbDeliveryPaths(ECB_LATEST_DELIVERY_SOURCES),
    recovery: 'Last verified browser value, TradingView quote and official ECB link.'
  })),
  {
    name: 'USD/INR',
    kind: 'Daily reference history',
    ...ecbDeliveryPaths(ECB_HISTORY_DELIVERY_SOURCES),
    recovery: 'Official ECB link.'
  },
  {
    name: 'OMR/INR',
    kind: 'Daily reference and history',
    primary: 'Frankfurter on request',
    recovery: 'Last verified browser value, peg-derived daily estimate, TradingView quote and Central Bank of Oman link.'
  },
  {
    name: 'NSE indices and equities',
    kind: 'Tracked listings',
    recovery: 'Official NSE links for the indices and 16 tracked stocks.'
  },
  {
    name: 'BSE indices and equities',
    kind: 'Last close',
    recovery: 'TradingView closing prices and BSE source links.'
  },
  {
    name: 'Global indices',
    kind: 'Selected benchmarks',
    recovery: 'TradingView displays for Nikkei 225 and Hang Seng, with official benchmark links.'
  },
  {
    name: 'XAU/USD',
    kind: 'Indicative spot price',
    primary: 'Gold API',
    recovery: 'Last verified price in memory and OANDA and GoldPrice.dev provider displays.'
  },
  {
    name: 'India Gold 999',
    kind: 'IBJA daily reference',
    recovery: 'Official IBJA AM and PM reference in INR per 10 g.'
  },
  {
    name: 'Mutual fund NAV',
    kind: 'Selected scheme and history',
    primary: 'MFapi on request',
    upstream: 'AMFI-published NAV',
    recovery: 'Last verified browser value for the same scheme and an official AMFI link.'
  },
  {
    name: 'IPO, NFO and market calendar',
    kind: 'Issues, offers and events',
    recovery: 'Official exchange, regulator and issuer links.'
  },
  {
    name: 'Economy news',
    kind: 'PIB Finance and Statistics releases',
    primary: 'Official PIB release index',
    fallbacks: ['PIB RSS with verified release details'],
    upstream: 'Shared PIB release publisher',
    recovery: 'The Pages edition keeps its last validated releases. The browser can also show its retained copy and official links.'
  }
];

export function FallbackCoveragePanel() {
  return (
    <section className="health-section" aria-labelledby="market-fallback-coverage">
      <div>
        <h3 id="market-fallback-coverage" className="health-section-title">Market fallback coverage</h3>
        <p className="health-section-desc">
          Counts show qualified automatic deliveries after the primary feed. Shared upstreams can affect several deliveries.
        </p>
      </div>
      <table className="market-fallback-table" aria-labelledby="market-fallback-coverage">
        <thead>
          <tr>
            <th scope="col">Data series</th>
            <th scope="col">Automatic fallbacks</th>
            <th scope="col">Delivery and recovery</th>
          </tr>
        </thead>
        <tbody>
          {SERIES.map(({ name, kind, primary, fallbacks = [], upstream, recovery }) => (
            <tr key={`${name}-${kind}`}>
              <th scope="row">{name}<small>{kind}</small></th>
              <td className="market-fallback-count">{fallbacks.length} / {FALLBACK_TARGET}</td>
              <td>
                {primary && <div>{[primary, ...fallbacks].join(' → ')}</div>}
                {upstream && <small>{upstream}</small>}
                <small>{recovery}</small>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
