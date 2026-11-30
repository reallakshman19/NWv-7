import React, { useId, useState } from 'react';
import { checkPriceSourceRequest } from '../../contracts/priceSourceQualification.js';
import { createTradingViewFrameUrl, TRADINGVIEW_FRAME_SANDBOX } from './tradingViewFrame.js';
import './providers.css';

const WIDGET_SCRIPT_URL = 'https://s3.tradingview.com/external-embedding/embed-widget-market-overview.js';
const GLOBAL_INDEX_REFERENCES = [
  { name: 'S&P 500', instrumentId: 'INDEX:US:SP500', publisher: 'S&P Dow Jones Indices', url: 'https://www.spglobal.com/spdji/en/indices/equity/sp-500/' },
  { name: 'Nasdaq Composite', instrumentId: 'INDEX:US:NASDAQCOMPOSITE', publisher: 'Nasdaq', url: 'https://indexes.nasdaqomx.com/Index/Overview/COMP' },
  {
    name: 'Nikkei 225', publisher: 'Nikkei Indexes', url: 'https://indexes.nikkei.co.jp/en/nkave/index?idx=nk225',
    instrumentId: 'INDEX:JP:NIKKEI225', currency: 'JPY', providerSymbol: 'INDEX:NKY',
  },
  {
    name: 'Hang Seng Index', publisher: 'Hang Seng Indexes',
    url: 'https://www.hsi.com.hk/en-hk/indexes/all-indexes/index-details/?seriesCode=hsi',
    instrumentId: 'INDEX:HK:HANGSENG', currency: 'HKD', providerSymbol: 'INDEX:HSI',
  },
  { name: 'FTSE 100', instrumentId: 'INDEX:GB:FTSE100', publisher: 'London Stock Exchange', url: 'https://www.londonstockexchange.com/en/indices/ftse-100' },
];

// TradingView's free index widget demo includes INDEX:NKY and INDEX:HSI.
const PROVIDER_INDICES = GLOBAL_INDEX_REFERENCES.filter(index => index.providerSymbol && checkPriceSourceRequest({
  sourceId: 'tradingview-global-indices', action: 'EMBED', kind: 'HOSTED_VIEW', url: WIDGET_SCRIPT_URL,
  instrument: { type: 'INDEX', instrumentId: index.instrumentId, displayName: index.name, currency: index.currency },
}).allowed);

export function GlobalIndexReferences({ omitIndexIds = [] }) {
  const [showProvider, setShowProvider] = useState(false);
  const titleId = useId();
  const include = index => !omitIndexIds.includes(index.instrumentId.replace(/^INDEX:/, 'index:'));
  const references = GLOBAL_INDEX_REFERENCES.filter(include);
  const providerSymbols = PROVIDER_INDICES.filter(include).map(index => ({ s: index.providerSymbol, d: index.name }));
  const frameHeight = providerSymbols.length * 60 + 12;
  const providerTitle = providerSymbols.map(symbol => symbol.d).join(' and ');
  const includesHangSeng = providerSymbols.some(symbol => symbol.s === 'INDEX:HSI');

  if (references.length === 0) return null;

  return (
    <section className="index-sector-panel" aria-labelledby={titleId}>
      <h3 id={titleId} className="index-sector-panel__title">Global index references</h3>
      <div className="benchmark-grid">
        {references.map(({ name, publisher, url }) => (
          <div className="benchmark-card" key={name}>
            <strong>{name}</strong>
            <a className="benchmark-card__link" href={url} target="_blank" rel="noopener noreferrer">
              {publisher} ↗
            </a>
          </div>
        ))}
      </div>
      {providerSymbols.length > 0 && (
        <div className="index-sector-panel__section">
          <div className="market-provider-board__controls">
            <button type="button" className="market-provider-board__btn" aria-expanded={showProvider}
              onClick={() => setShowProvider(visible => !visible)}>
              {showProvider ? 'Hide Asia-Pacific quotes' : 'Load Asia-Pacific quotes from TradingView'}
            </button>
          </div>
          {showProvider && (
            <>
              <iframe
                className="global-index-provider-frame"
                title={providerTitle + ' from TradingView'}
                height={frameHeight}
                sandbox={TRADINGVIEW_FRAME_SANDBOX}
                referrerPolicy="no-referrer"
                src={createTradingViewFrameUrl(WIDGET_SCRIPT_URL, {
                  width: '100%', height: frameHeight, locale: 'en', colorTheme: 'dark',
                  showChart: false, showTabs: false, showSymbolLogo: false,
                  tabs: [{ title: 'Asia-Pacific', symbols: providerSymbols }],
                })}
              />
              <p className="index-sector-panel__section-desc">
                {includesHangSeng && 'Hang Seng values are end-of-day. '}
                Check the observation date on TradingView or use the index links above.
              </p>
            </>
          )}
        </div>
      )}
    </section>
  );
}
