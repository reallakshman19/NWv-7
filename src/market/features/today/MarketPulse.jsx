import React, { useId, useState } from 'react';
import { FiActivity } from 'react-icons/fi';
import { selectHeadlineIndexBoard } from '../indices/headlineIndexResolution.js';

const benchmarks = selectHeadlineIndexBoard();

function IndexTrend({ index, onNavigate }) {
  return <div className="mt-index-trend">
    <p className="mt-note">{index.exchange} index · INR benchmark</p>
    <p>No dated price history is available to plot for this index.</p>
    {index.hostedAttemptAllowed && <p className="mt-note">
      TradingView can show the provider’s BSE board on request. It does not supply data to this chart.
    </p>}
    <div className="mt-pulse-links">
      <a className="mt-button" href={index.referenceUrl} target="_blank" rel="noopener noreferrer">
        Official {index.exchange} reference ↗
      </a>
      <button type="button" className="mt-button" onClick={() => onNavigate('indices')}>
        {index.hostedAttemptAllowed ? 'Open provider board in Indices' : 'Open Indices & sectors'}
      </button>
    </div>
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
            <span className="mt-quote-value" aria-hidden="true">—</span>
            <span className="mt-quote-meta">{index.exchange} · Quote unavailable</span>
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
      {group === 'indices' && <IndexTrend index={activeIndex} onNavigate={onNavigate} />}
    </section>
  </section>;
}
