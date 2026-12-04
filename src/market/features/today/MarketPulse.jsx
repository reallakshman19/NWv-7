import React, { useId, useState } from 'react';
import { FiActivity } from 'react-icons/fi';
import {
  canAttemptHeadlineChart, HEADLINE_INDEX_CHART_URL, selectHeadlineIndexBoard
} from '../indices/headlineIndexResolution.js';
import { createTradingViewFrameUrl, TRADINGVIEW_FRAME_SANDBOX } from '../providers/tradingViewFrame.js';

const benchmarks = selectHeadlineIndexBoard();

function indexChartUrl(index) {
  if (index.exchange !== 'NSE') return index.referenceUrl;
  return 'https://www.niftyindices.com/market-data/advanced-charting?Iname=' + encodeURIComponent(index.displayName);
}

function IndexTrend({ index }) {
  const [showChart, setShowChart] = useState(false);
  const frameId = useId();
  const available = canAttemptHeadlineChart(index.providerSymbol);
  return <div className="mt-index-trend">
    <p className="mt-note">{available
      ? 'BSE end-of-day chart hosted by TradingView. Not a live quote.'
      : 'View this index on the exchange’s chart. No in-app data feed is available.'}</p>
    <div className="mt-pulse-links">
      {available && <button type="button" className="mt-button" aria-expanded={showChart}
        aria-controls={frameId} onClick={() => setShowChart(value => !value)}>
        {showChart ? 'Hide TradingView chart' : 'Load TradingView chart'}
      </button>}
      <a className="mt-button" href={indexChartUrl(index)} target="_blank" rel="noopener noreferrer">
        Open official {index.exchange} chart ↗
      </a>
    </div>
    {available && <div id={frameId}>
      {showChart ? <>
        <iframe className="mt-index-provider-chart" title={index.displayName + ' end-of-day chart from TradingView'}
          sandbox={TRADINGVIEW_FRAME_SANDBOX} referrerPolicy="no-referrer"
          src={createTradingViewFrameUrl(HEADLINE_INDEX_CHART_URL, {
            colorTheme: 'dark', dateRange: '1M', width: '100%', height: '100%', locale: 'en',
            showChart: true, showTabs: false, showSymbolLogo: false,
            tabs: [{ title: index.displayName, symbols: [{ s: index.providerSymbol, d: index.displayName }] }]
          })} />
        <p className="mt-note">
          Chart by <a href={'https://www.tradingview.com/symbols/' + index.providerSymbol.replace(':', '-') + '/'}
            target="_blank" rel="noopener noreferrer">TradingView ↗</a>. If it doesn’t appear, use the official chart above.
        </p>
      </> : <p className="mt-note">Loading connects to TradingView and shares your IP address with the provider.</p>}
    </div>}
  </div>;
}

export function MarketPulse({ currencies, fxTrend, onNavigate }) {
  const id = useId();
  const [group, setGroup] = useState('fx');
  const [selectedId, setSelectedId] = useState(benchmarks[0].instrumentId);
  const activeIndex = benchmarks.find(index => index.instrumentId === selectedId);
  const trendId = id + '-trend';

  return <section className="mt-pulse-stack" aria-labelledby={id + '-heading'}>
    <div className="mt-panel">
      <div className="mt-panel-head">
        <h2 id={id + '-heading'}><FiActivity aria-hidden="true" /> Market pulse</h2>
      </div>
      <div className="mt-pulse-switch" role="group" aria-label="Market pulse group">
        <button type="button" className="mt-button" aria-pressed={group === 'indices'}
          aria-controls={id + '-indices'} onClick={() => setGroup('indices')}>India indices</button>
        <button type="button" className="mt-button" aria-pressed={group === 'fx'}
          aria-controls={id + '-fx'} onClick={() => setGroup('fx')}>Currencies</button>
      </div>
      <div className="mt-pulse-group" id={id + '-indices'} data-selected={group === 'indices'}>
        <div className="mt-panel-head">
          <h3>India indices</h3>
        </div>
        <div className="mt-pulse">
          {benchmarks.map(index => <button type="button" className="mt-quote mt-index-quote" key={index.instrumentId}
            aria-pressed={group === 'indices' && selectedId === index.instrumentId} aria-controls={trendId}
            onClick={() => { setSelectedId(index.instrumentId); setGroup('indices'); }}>
            <strong>{index.displayName}</strong>
            <span className="mt-quote-meta">{index.exchange} · {canAttemptHeadlineChart(index.providerSymbol)
              ? 'TradingView end-of-day chart' : 'Official chart link'}</span>
          </button>)}
        </div>
      </div>
      <div className="mt-pulse-group" id={id + '-fx'} data-selected={group === 'fx'}>
        <div className="mt-panel-head">
          <h3>Currencies</h3>
          <div className="mt-pulse-links">
            {group === 'indices' && <button type="button" className="mt-action mt-return-fx"
              aria-controls={trendId} onClick={() => setGroup('fx')}>Show USD/INR trend</button>}
            <button type="button" className="mt-action" onClick={() => onNavigate('currency-macro')}>Currency desk</button>
          </div>
        </div>
        <div className="mt-pulse">{currencies}</div>
      </div>
    </div>
    <section className="mt-panel" id={trendId} aria-labelledby={id + '-trend-heading'}>
      <h2 id={id + '-trend-heading'} aria-live="polite"><FiActivity aria-hidden="true" /> {group === 'fx'
        ? 'USD/INR trend' : activeIndex.displayName + ' trend'}</h2>
      <div hidden={group !== 'fx'}>{fxTrend}</div>
      {group === 'indices' && <IndexTrend key={selectedId} index={activeIndex} />}
    </section>
  </section>;
}
