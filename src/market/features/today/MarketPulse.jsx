import React, { useId, useState } from 'react';
import { FiActivity } from 'react-icons/fi';
import {
  canAttemptHeadlineChart, HEADLINE_INDEX_CHART_URL, selectHeadlineIndexBoard
} from '../indices/headlineIndexResolution.js';
import { createTradingViewFrameUrl, TRADINGVIEW_FRAME_SANDBOX } from '../providers/tradingViewFrame.js';

const benchmarks = selectHeadlineIndexBoard();
const BSE_500_ID = 'INDEX:BSE:BSE500';

const NSE_CHART_PICKER = 'https://www.niftyindices.com/market-data/advanced-charting';
const NSE_HISTORY = 'https://www.niftyindices.com/reports/historical-data';
// Dated snapshots are reference documents, not feeds or substitutes for a last close.
const BSE_FACTSHEETS = Object.freeze({
  'INDEX:BSE:SENSEX': ['31 Jan 2025', 'https://www.bseindices.com/Downloads/Factsheet/Factsheet_BSESENSEX_Jan2025.pdf'],
  'INDEX:BSE:BSE500': ['30 Sep 2025', 'https://www.bseindices.com/Downloads/Factsheet/Factsheet_BSE500_Sep2025.pdf']
});

function IndexChartLinks({ index, externalFirst }) {
  const factsheet = BSE_FACTSHEETS[index.instrumentId];
  const isNse = index.exchange === 'NSE';
  const symbol = index.providerSymbol?.replace(':', '-');
  const links = [
    [isNse ? 'Open official NSE chart picker'
      : externalFirst ? 'Open official BSE 500 chart' : 'Open official BSE chart',
      isNse ? NSE_CHART_PICKER : index.referenceUrl],
    isNse ? ['Open official NSE quote board', index.referenceUrl]
      : symbol && ['Open standalone TradingView chart', 'https://www.tradingview.com/symbols/' + symbol + '/'],
    isNse ? ['View historical closes at NSE Indices', NSE_HISTORY]
      : factsheet && ['View BSE factsheet (' + factsheet[0] + ', PDF)', factsheet[1]]
  ];
  return <div className="mt-index-fallbacks">
    <h3>Chart and reference links</h3>
    {isNse && <p className="mt-note">Select <strong>{index.displayName}</strong> on the NSE site. The quote board and historical closes are references, not in-app charts.</p>}
    <ol aria-label={index.displayName + ' chart and reference links'}>
      {links.filter(Boolean).map(([label, href], position) => <li key={href}>
        <a className={externalFirst && position === 0 ? 'mt-button mt-index-primary-link' : undefined} href={href} target="_blank" rel="noopener noreferrer">{label} ↗</a>
      </li>)}
    </ol>
    {!isNse && <p className="mt-note">The dated factsheet is a historical reference, not a current quote.</p>}
  </div>;
}

function IndexTrend({ index }) {
  const [showChart, setShowChart] = useState(false);
  const [chartAttempt, setChartAttempt] = useState(0);
  const frameId = useId();
  const available = canAttemptHeadlineChart(index.providerSymbol);
  const externalFirst = index.instrumentId === BSE_500_ID;
  return <div className="mt-index-trend">
    {externalFirst && <IndexChartLinks index={index} externalFirst />}
    <p className="mt-note">{available
      ? externalFirst ? 'Optional in-app preview from TradingView. Not a live quote.'
        : 'BSE end-of-day chart hosted by TradingView. Not a live quote.'
      : 'No in-app chart or quote feed is available for this index.'}</p>
    {available && <div className="mt-pulse-links">
      <button type="button" className="mt-button" aria-expanded={showChart}
        aria-controls={frameId} onClick={() => setShowChart(value => !value)}>
        {showChart ? 'Hide TradingView chart' : externalFirst ? 'Try in-app TradingView chart' : 'Load TradingView chart'}
      </button>
      {showChart && <button type="button" className="mt-button" aria-controls={frameId}
        onClick={() => setChartAttempt(attempt => attempt + 1)}>Retry TradingView chart</button>}
    </div>}
    {!externalFirst && <IndexChartLinks index={index} />}
    {available && <div id={frameId}>
      {showChart ? <>
        <p className="mt-note">If the chart stays blank, try the links above or retry. The app cannot confirm that TradingView rendered the chart.</p>
        <iframe key={chartAttempt} className="mt-index-provider-chart" title={index.displayName + ' end-of-day chart from TradingView'}
          sandbox={TRADINGVIEW_FRAME_SANDBOX} referrerPolicy="no-referrer"
          src={createTradingViewFrameUrl(HEADLINE_INDEX_CHART_URL, {
            colorTheme: 'dark', dateRange: '1M', width: '100%', height: '100%', locale: 'en',
            showChart: true, showTabs: false, showSymbolLogo: false,
            tabs: [{ title: index.displayName, symbols: [{ s: index.providerSymbol, d: index.displayName }] }]
          })} />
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
            <span className="mt-quote-meta">{index.exchange} · {index.instrumentId !== BSE_500_ID && canAttemptHeadlineChart(index.providerSymbol)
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
