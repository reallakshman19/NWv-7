import React, { useEffect, useId, useRef, useState } from 'react';
import { FiActivity } from 'react-icons/fi';
import {
  canAttemptHeadlineChart, getNseHeadlineReferenceEmbed, HEADLINE_INDEX_CHART_URL, selectHeadlineIndexBoard
} from '../indices/headlineIndexResolution.js';
import { createTradingViewFrameUrl, TRADINGVIEW_FRAME_SANDBOX } from '../providers/tradingViewFrame.js';

const benchmarks = selectHeadlineIndexBoard();
const DEFAULT_INDEX_ID = 'INDEX:BSE:SENSEX';

const NSE_CHART_PICKER = 'https://www.niftyindices.com/market-data/advanced-charting';
const NSE_HISTORY = 'https://www.niftyindices.com/reports/historical-data';
// Dated snapshots are reference documents, not feeds or substitutes for a last close.
const BSE_FACTSHEETS = Object.freeze({
  'INDEX:BSE:SENSEX': ['31 Jan 2025', 'https://www.bseindices.com/Downloads/Factsheet/Factsheet_BSESENSEX_Jan2025.pdf'],
  'INDEX:BSE:BSE500': ['30 Sep 2025', 'https://www.bseindices.com/Downloads/Factsheet/Factsheet_BSE500_Sep2025.pdf']
});

function IndexChartLinks({ index }) {
  const factsheet = BSE_FACTSHEETS[index.instrumentId];
  const isNse = index.exchange === 'NSE';
  const symbol = index.providerSymbol?.replace(':', '-');
  const links = [
    [isNse ? 'Open official NSE chart picker'
      : 'Open official ' + index.displayName + ' chart',
      isNse ? NSE_CHART_PICKER : index.referenceUrl],
    isNse ? ['Open official NSE quote board', index.referenceUrl]
      : symbol && ['Open standalone TradingView chart', 'https://www.tradingview.com/symbols/' + symbol + '/'],
    isNse ? ['View historical closes at NSE Indices', NSE_HISTORY]
      : factsheet && ['View BSE factsheet (' + factsheet[0] + ', PDF)', factsheet[1]]
  ];
  return <div className="mt-index-fallbacks">
    <h3>External fallback and references</h3>
    {isNse && <p className="mt-note">Select <strong>{index.displayName}</strong> on the NSE site. The quote board and historical closes are references, not in-app charts.</p>}
    <ol aria-label={index.displayName + ' chart and reference links'}>
      {links.filter(Boolean).map(([label, href]) => <li key={href}>
        <a href={href} target="_blank" rel="noopener noreferrer">{label} ↗</a>
      </li>)}
    </ol>
    {!isNse && <p className="mt-note">The dated factsheet is a historical reference, not a current quote.</p>}
  </div>;
}

function NseReferenceBoard({ src }) {
  const [open, setOpen] = useState(false);
  const frameId = useId();
  return <>
    <p className="mt-note">NIFTY 50 and NIFTY BANK quotes and daily changes from Plenitude Connect. Provider reference, not guaranteed real-time. In-app NSE charts are not supplied by this widget.</p>
    <button type="button" className="mt-button mt-index-connect" aria-expanded={open} aria-controls={frameId}
      onClick={() => setOpen(value => !value)}>{open ? 'Hide NSE quotes' : 'Show NSE quotes'}</button>
    <div id={frameId}>
      {open ? <>
        <iframe className="mt-index-provider-chart mt-index-provider-quotes" title="NIFTY 50 and NIFTY BANK quotes from Plenitude Connect"
          sandbox={TRADINGVIEW_FRAME_SANDBOX} referrerPolicy="no-referrer" src={src} />
        <p className="mt-note">If quotes do not appear, use the official NSE reference below.</p>
      </> : <p className="mt-note">Showing quotes connects to Plenitude Connect and shares your IP address with the provider.</p>}
    </div>
  </>;
}

function IndexTrend({ index }) {
  const [showChart, setShowChart] = useState(false);
  const [chartAttempt, setChartAttempt] = useState(0);
  const [scriptFailed, setScriptFailed] = useState(false);
  const frameRef = useRef(null);
  useEffect(() => {
    const onMessage = event => {
      if (event.origin === 'null' && event.source === frameRef.current?.contentWindow &&
          event.data === 'nw7-tradingview-script-error') setScriptFailed(true);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);
  const frameId = useId();
  const available = canAttemptHeadlineChart(index.providerSymbol);
  const nseEmbed = getNseHeadlineReferenceEmbed(index.instrumentId);
  // Use the two exact BSE symbols in the provider's published indices example.
  // The selected instrument comes first; neither an ETF nor NIFTY 500 substitutes for BSE 500.
  const symbols = available ? [index, ...benchmarks.filter(item =>
    item.instrumentId !== index.instrumentId && canAttemptHeadlineChart(item.providerSymbol)
  )].map(item => ({ s: item.providerSymbol, d: item.displayName })) : [];
  return <div className="mt-index-trend">
    {nseEmbed ? <NseReferenceBoard src={nseEmbed} /> : <p className="mt-note">{available
      ? 'BSE end-of-day values, daily change and trend from TradingView. Not exchange real-time.'
      : 'No permitted in-app data feed is configured for this index. No index value or chart is shown.'}</p>}
    {available && <>
      <div className="mt-pulse-links">
        <button type="button" className="mt-button mt-index-connect" aria-expanded={showChart}
          aria-controls={frameId} onClick={() => { setScriptFailed(false); setShowChart(value => !value); }}>
          {showChart ? 'Hide BSE index data' : 'Show BSE values and chart'}
        </button>
        {showChart && <button type="button" className="mt-button" aria-controls={frameId}
          onClick={() => { setScriptFailed(false); setChartAttempt(attempt => attempt + 1); }}>Reload BSE index data</button>}
      </div>
      <div id={frameId}>
        {showChart ? <>
          <iframe key={chartAttempt} ref={frameRef} hidden={scriptFailed} className="mt-index-provider-chart" title={index.displayName + ' end-of-day data and chart from TradingView'}
            sandbox={TRADINGVIEW_FRAME_SANDBOX} referrerPolicy="no-referrer"
            src={createTradingViewFrameUrl(HEADLINE_INDEX_CHART_URL, {
              colorTheme: 'dark', dateRange: '1M', width: '100%', height: '100%', locale: 'en',
              showChart: true, showTabs: false, showSymbolLogo: false,
              tabs: [{ title: 'BSE indices', symbols }]
            }, { reportScriptError: true })} />
          <p className="mt-note" role="status">{scriptFailed
            ? 'TradingView did not load. Reload the data or use the official exchange fallback below.'
            : 'If the chart stays blank, reload the data or use the official exchange fallback below.'}</p>
        </> : <p className="mt-note">Showing data connects to TradingView and shares your IP address with the provider.</p>}
      </div>
    </>}
    <IndexChartLinks index={index} />
  </div>;
}

export function MarketPulse({ currencies, fxTrend, onNavigate }) {
  const id = useId();
  const [group, setGroup] = useState('fx');
  const [selectedId, setSelectedId] = useState(DEFAULT_INDEX_ID);
  const activeIndex = benchmarks.find(index => index.instrumentId === selectedId);
  const indexTrendId = id + '-index-trend';
  const fxTrendId = id + '-fx-trend';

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
            aria-pressed={group === 'indices' && selectedId === index.instrumentId} aria-controls={indexTrendId}
            onClick={() => { setSelectedId(index.instrumentId); setGroup('indices'); }}>
            <strong>{index.displayName}</strong>
            <span className="mt-quote-meta">{index.exchange} · {canAttemptHeadlineChart(index.providerSymbol)
              ? 'End-of-day data' : getNseHeadlineReferenceEmbed(index.instrumentId) ? 'Provider reference quotes' : 'In-app data unavailable'}</span>
          </button>)}
        </div>
        <section className="mt-inline-index-board" id={indexTrendId} hidden={group !== 'indices'}
          aria-labelledby={id + '-index-heading'}>
          <h2 id={id + '-index-heading'} aria-live="polite"><FiActivity aria-hidden="true" /> {activeIndex.displayName} trend</h2>
          {group === 'indices' && <IndexTrend key={selectedId} index={activeIndex} />}
        </section>
      </div>
      <div className="mt-pulse-group" id={id + '-fx'} data-selected={group === 'fx'}>
        <div className="mt-panel-head">
          <h3>Currencies</h3>
          <div className="mt-pulse-links">
            {group === 'indices' && <button type="button" className="mt-action mt-return-fx"
              aria-controls={fxTrendId} onClick={() => setGroup('fx')}>Show USD/INR trend</button>}
            <button type="button" className="mt-action" onClick={() => onNavigate('currency-macro')}>Currency desk</button>
          </div>
        </div>
        <div className="mt-pulse">{currencies}</div>
      </div>
    </div>
    <section className="mt-panel" id={fxTrendId} aria-labelledby={id + '-fx-heading'} hidden={group !== 'fx'}>
      <h2 id={id + '-fx-heading'}><FiActivity aria-hidden="true" /> USD/INR trend</h2>
      {fxTrend}
    </section>
  </section>;
}
