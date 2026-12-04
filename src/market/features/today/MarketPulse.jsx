import React, { useEffect, useId, useRef, useState } from 'react';
import { FiActivity } from 'react-icons/fi';
import {
  INDEX_CSV_HEADER, INDEX_CSV_MAX_BYTES, isIndexCsvTemplate, parseMappedIndexHistory,
  readIndexCsv, readRememberedIndexHistory, rememberIndexHistory
} from './indexHistory.js';
import { MarketTrendChart } from './MarketTrendChart.jsx';
import { selectHeadlineIndexBoard } from '../indices/headlineIndexResolution.js';

const benchmarks = selectHeadlineIndexBoard();

const formatPoints = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 8 });

function IndexTrend({ index, onNavigate, history, remembered, savedEarlier, onImport, onRemember }) {
  const hintId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [storageWarning, setStorageWarning] = useState(null);
  const [table, setTable] = useState(null);
  const [dateColumn, setDateColumn] = useState('');
  const [closeColumn, setCloseColumn] = useState('');
  const [dateFormat, setDateFormat] = useState('iso');
  const template = [INDEX_CSV_HEADER, index.instrumentId + ',,', index.instrumentId + ',,'].join('\r\n');
  function applyCsv(csvTable, mapping) {
    const points = parseMappedIndexHistory(csvTable, index.instrumentId, mapping);
    setStorageWarning(onImport(points));
    setTable(null);
    setError(null);
  }
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  async function readCsv(event) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    setError(null);
    setTable(null);
    if (file.size > INDEX_CSV_MAX_BYTES) {
      setError('Choose a CSV of 256 KB or less.');
      return;
    }
    setBusy(true);
    try {
      const csv = await file.text().catch(() => { throw new Error('This file could not be read. Choose it again.'); });
      if (!active.current) return;
      const csvTable = readIndexCsv(csv);
      if (isIndexCsvTemplate(csvTable)) {
        applyCsv(csvTable, { dateColumn: 1, closeColumn: 2, dateFormat: 'iso' });
      } else {
        setDateColumn('');
        setCloseColumn('');
        setDateFormat('iso');
        setTable(csvTable);
      }
    } catch (failure) {
      if (active.current) setError(failure.message);
    } finally {
      if (active.current) setBusy(false);
    }
  }

  return <div className="mt-index-trend">
    <p className="mt-note">{index.exchange} index · INR benchmark</p>
    {history ? <MarketTrendChart points={history} label={index.displayName}
      seriesLabel="imported closing levels" formatValue={value => formatPoints.format(value)}
      unit="Index points" tableLabel="View exact closes">
      Imported history · {history.length} dated closes in index points. Not a live quote.
    </MarketTrendChart> : <p>No dated price history is available to plot for this index.</p>}
    <div className="mt-index-import">
      <label>Import {index.displayName} history (CSV)
        <input type="file" accept=".csv,text/csv" aria-describedby={hintId} onChange={readCsv} disabled={busy} />
      </label>
      <p className="mt-note" id={hintId}>
        Select a CSV for this index, or fill in the template. Only the latest 30 dated closes are plotted.
        Your file is never uploaded.
      </p>
      <a className="mt-button mt-index-template" download={index.instrumentId.split(':').at(-1).toLowerCase() + '-history-template.csv'}
        href={'data:text/csv;charset=utf-8,' + encodeURIComponent(template)}>Download CSV template</a>
      {table && <form className="mt-index-map" onSubmit={event => {
        event.preventDefault();
        try {
          applyCsv(table, { dateColumn: Number(dateColumn), closeColumn: Number(closeColumn), dateFormat });
        } catch (failure) {
          setError(failure.message);
        }
      }}>
        <p>Choose columns for {index.displayName}. Use a file containing only this index.</p>
        {[['Date column', dateColumn, setDateColumn], ['Close column', closeColumn, setCloseColumn]].map(([label, value, setValue]) =>
          <label key={label}>{label}
            <select required value={value} onChange={event => setValue(event.target.value)}>
              <option value="">Choose a column</option>
              {table.header.map((name, i) => <option key={i} value={i} disabled={name.toLowerCase() === 'instrument_id'}>
                {i + 1}: {name || 'Untitled column'}
              </option>)}
            </select>
          </label>
        )}
        <label>Date format
          <select value={dateFormat} onChange={event => setDateFormat(event.target.value)}>
            <option value="iso">YYYY-MM-DD</option>
            <option value="dmy">DD/MM/YYYY</option>
          </select>
        </label>
        <div className="mt-pulse-links">
          <button type="submit" className="mt-button">Import for {index.displayName}</button>
          <button type="button" className="mt-button" onClick={() => { setTable(null); setError(null); }}>Cancel column mapping</button>
        </div>
      </form>}
      {busy && <p role="status">Reading history…</p>}
      {error && <p role="alert">{error}{history && ' The previous history is still shown.'}</p>}
      {storageWarning && <p role="alert">{storageWarning}</p>}
      {history && <div className="mt-index-save">
        <label><input type="checkbox" checked={remembered} disabled={busy}
          onChange={event => setStorageWarning(onRemember(event.target.checked))} /> Remember on this device</label>
        <p className="mt-note">{savedEarlier ? 'The previous closes are still saved in this browser.' : remembered ? 'The plotted closes are saved in this browser.' : 'History clears when you leave Market Today or reload.'}</p>
        <button type="button" className="mt-button" disabled={busy} onClick={() => {
          setError(null);
          setTable(null);
          setStorageWarning(onImport(null));
        }}>Clear imported history</button>
      </div>}
    </div>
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
  const [historyByIndex, setHistoryByIndex] = useState(() => {
    try {
      return Object.fromEntries(benchmarks.flatMap(({ instrumentId }) => {
        const points = readRememberedIndexHistory(window.localStorage, instrumentId);
        return points ? [[instrumentId, { points, remembered: true }]] : [];
      }));
    } catch {
      return {};
    }
  });
  const [selectedId, setSelectedId] = useState(benchmarks[0].instrumentId);
  const activeIndex = benchmarks.find(index => index.instrumentId === selectedId);
  const trendId = id + '-trend';

  const current = historyByIndex[selectedId];
  function setIndexHistory(points, remember, write) {
    if (write) {
      try {
        rememberIndexHistory(window.localStorage, selectedId, remember ? points : null);
      } catch {
        if (!points || !remember || points === current?.points) {
          return 'Browser storage could not be changed. The existing history was kept.';
        }
        setHistoryByIndex(previous => ({ ...previous, [selectedId]: { points, remembered: true, savedEarlier: true } }));
        return 'The new chart is shown, but could not be saved. The previously saved closes may return on reload.';
      }
    }
    setHistoryByIndex(previous => ({ ...previous, [selectedId]: { points, remembered: remember && Boolean(points) } }));
    return null;
  }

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
          {benchmarks.map(index => {
            const close = historyByIndex[index.instrumentId]?.points?.at(-1);
            return <button type="button" className="mt-quote mt-index-quote" key={index.instrumentId}
              aria-pressed={group === 'indices' && selectedId === index.instrumentId} aria-controls={trendId}
              onClick={() => { setSelectedId(index.instrumentId); setGroup('indices'); }}>
              <strong>{index.displayName}</strong>
              {close ? <span className="mt-quote-value">{formatPoints.format(close.value)}</span> :
                <span className="mt-quote-value" aria-hidden="true">—</span>}
              <span className="mt-quote-meta">{index.exchange} · {close ? <>
                Imported close · <time dateTime={close.date}>{close.date}</time>
              </> : 'Quote unavailable'}</span>
            </button>;
          })}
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
      {group === 'indices' && <IndexTrend key={selectedId} index={activeIndex} onNavigate={onNavigate}
        history={current?.points} remembered={Boolean(current?.remembered)} savedEarlier={Boolean(current?.savedEarlier)}
        onImport={points => setIndexHistory(points, Boolean(current?.remembered && points), Boolean(current?.remembered))}
        onRemember={checked => setIndexHistory(current.points, checked, true)} />}
    </section>
  </section>;
}
