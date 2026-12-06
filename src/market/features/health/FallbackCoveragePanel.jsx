import React from 'react';
import { ObservationCadenceBadge } from '../../components/ObservationCadenceBadge.jsx';
import { CADENCE_TYPES } from '../../services/fallbackChain.js';
import {
  AUTOMATIC_FX_REFERENCE_PAIRS,
  ECB_HISTORY_DELIVERY_SOURCES,
  ECB_LATEST_DELIVERY_SOURCES,
} from '../macro/fxMath.js';

const AUTO_FALLBACK_TARGET = 3;

const SERIES = [
  ...AUTOMATIC_FX_REFERENCE_PAIRS.map(([base, quote]) => ({
    name: `${base}/${quote}`,
    kind: 'Daily reference',
    cadence: CADENCE_TYPES.EOD,
    automaticCount: Math.max(0, ECB_LATEST_DELIVERY_SOURCES.length - 1),
    primary: 'Frankfurter /latest (ECB)',
    fallbacks: ['ECB SDMX Data API', 'AllRatesToday Mirror'],
    upstream: 'Shared ECB reference fixing',
    recovery: '7-day local cache · TradingView quote & official ECB portal.',
  })),
  {
    name: 'USD/INR',
    kind: 'Daily reference history',
    cadence: CADENCE_TYPES.EOD,
    automaticCount: Math.max(0, ECB_HISTORY_DELIVERY_SOURCES.length - 1),
    primary: 'Frankfurter window series',
    fallbacks: ['ECB SDMX Data API history'],
    upstream: 'Shared ECB reference fixing',
    recovery: 'Retained dated FX series · Official ECB & RBI FBIL reference archives.',
  },
  {
    name: 'OMR/INR',
    kind: 'Daily reference and history',
    cadence: CADENCE_TYPES.EOD,
    // Cloudflare Pages & jsDelivr mirror the same @fawazahmed0/currency-api dataset -> count 1 independent operator.
    automaticCount: 1,
    primary: 'Frankfurter /latest OMR/INR',
    fallbacks: ['Currency API (Pages CDN primary / jsDelivr mirror)'],
    upstream: 'Frankfurter + Fawazahmed0 Currency API (1 fallback operator across 2 CDN mirrors)',
    recovery: 'USD/INR × 2.6008 CBO Peg estimate · TradingView & Central Bank of Oman links.',
  },
  {
    name: 'NSE indices and equities',
    kind: 'India benchmarks & stocks',
    cadence: CADENCE_TYPES.HOSTED,
    cadenceLabel: 'Hosted',
    automaticCount: 0,
    primary: 'Plenitude Connect (/embed/indices & /stock)',
    fallbacks: [],
    upstream: 'Provider-hosted embeds + TradingView BSE EOD',
    recovery: 'TradingView BSE EOD, Plenitude Sector Heatmap, Local Mark & Official NSE/BSE links.',
  },
  {
    name: 'Global indices',
    kind: 'Selected benchmarks',
    cadence: CADENCE_TYPES.EOD,
    automaticCount: 0,
    primary: 'TradingView Asia-Pacific Overview (BSE / Global)',
    fallbacks: [],
    upstream: 'TradingView & exchange publisher directories',
    recovery: 'TradingView Quotes Table · S&P Dow Jones, Nasdaq, Nikkei, Hang Seng & LSE links.',
  },
  {
    name: 'Precious metals (XAU / XAG)',
    kind: 'Indicative live spot & INR conversion',
    cadence: CADENCE_TYPES.LAST_TRADED,
    cadenceLabel: 'Spot / 72h',
    automaticCount: 0,
    primary: 'Gold API (api.gold-api.com)',
    fallbacks: [],
    upstream: 'Gold API + live USD/INR conversion',
    recovery: 'Plenitude Commodities, GoldPrice.dev, TradingView OANDA, 72h local cache & IBJA/LBMA.',
  },
  {
    name: 'Mutual fund NAV',
    kind: 'Selected scheme and history',
    cadence: CADENCE_TYPES.EOD,
    automaticCount: 1,
    primary: 'MFapi /latest NAV (AMFI EOD)',
    fallbacks: ['MFapi 14-day History Window'],
    upstream: 'AMFI-published daily NAV',
    recovery: 'Plenitude Fund Widget (/embed/fund), 7-day local cache & Official AMFI NAV history.',
  },
  {
    name: 'IPO, NFO and market calendar',
    kind: 'Issues, results and events',
    cadence: CADENCE_TYPES.HOSTED,
    cadenceLabel: 'Hosted',
    automaticCount: 0,
    primary: 'Plenitude IPO & Results (/embed/ipo & /results)',
    fallbacks: [],
    upstream: 'Plenitude Connect + confirmed static schedules',
    recovery: 'NewsnWeather Verified Event Schedule · NSE IPO, BSE IPO Book & SEBI DRHP Archive links.',
  },
  {
    name: 'Economy news',
    kind: 'PIB Finance and Statistics releases',
    cadence: CADENCE_TYPES.EOD,
    automaticCount: 1,
    primary: 'Official PIB release index',
    fallbacks: ['PIB RSS verified release'],
    upstream: 'Shared PIB release publisher',
    recovery: 'Retained verified snapshot · Official PIB & RBI Press Portal links.',
  },
];

export function FallbackCoveragePanel() {
  return (
    <section className="health-section" aria-labelledby="market-fallback-coverage">
      <div>
        <h3 id="market-fallback-coverage" className="health-section-title">Market source coverage</h3>
        <p className="health-section-desc">
          Counts show qualified automatic network deliveries after the primary feed (target: {AUTO_FALLBACK_TARGET}). Hosted embeds, local caches, and official links appear separately as display/manual recovery.
        </p>
      </div>
      <table className="market-fallback-table" aria-labelledby="market-fallback-coverage">
        <thead>
          <tr>
            <th scope="col">Data series</th>
            <th scope="col">Automatic fallbacks</th>
            <th scope="col">Primary, auto fallbacks &amp; display/official recovery</th>
          </tr>
        </thead>
        <tbody>
          {SERIES.map(({ name, kind, cadence, cadenceLabel, automaticCount, primary, fallbacks = [], upstream, recovery }) => (
            <tr key={`${name}-${kind}`}>
              <th scope="row">
                {name}
                <small>{kind}</small>
                {cadence && <ObservationCadenceBadge cadence={cadence} labelOverride={cadenceLabel} compact pulse={false} />}
              </th>
              <td className="market-fallback-count">{automaticCount} / {AUTO_FALLBACK_TARGET}</td>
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
