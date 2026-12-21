import React, { useId, useState } from 'react';
import { FiRefreshCw } from 'react-icons/fi';
import { useFundStore } from '../funds/fundStore.js';
import { useMacroStore } from '../macro/macroStore.js';
import { AUTOMATIC_FX_REFERENCE_PAIRS } from '../macro/fxMath.js';
import { selectFxReferences } from '../macro/selectFxReference.js';
import { FxReferenceCredit } from '../macro/FxReferenceCredit.jsx';
import { describeFundNav } from '../../contracts/observationDisplay.js';
import { mayPerformSourceAction } from '../../registry/sourceRegistry.js';
import { refreshMarketReferences } from '../../services/marketReferenceRefresh.js';

const FX_BASES = ['OMR', ...AUTOMATIC_FX_REFERENCE_PAIRS.map(([base]) => base)];
const SAVED_NAV_LIMIT = 3;
const referenceNumber = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});

function DetailLink({ view, instrument, onNavigate, children }) {
  const params = new URLSearchParams({ view });
  if (instrument) params.set('key', instrument);
  return (
    <a className="market-reference-label" href={'#/market-new?' + params.toString()} onClick={event => {
      if (!onNavigate || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      onNavigate(view, instrument ? { key: instrument } : undefined);
    }}>
      {children}
    </a>
  );
}

function refreshSummary({ rows, expected }) {
  const counts = { REPORTED: 0, DATED: 0, RETAINED: 0, UNAVAILABLE: Math.max(0, expected - rows.length) };
  for (const { state } of rows) counts[state]++;
  return [
    [counts.REPORTED, 'reported'],
    [counts.DATED, 'older'],
    [counts.RETAINED, 'retained'],
    [counts.UNAVAILABLE, 'unavailable'],
  ].filter(([count]) => count).map(([count, label]) => `${count} ${label}`).join(' · ');
}

export function MarketReferenceDesk({ onNavigate }) {
  const titleId = useId();
  const { state: macro } = useMacroStore();
  const { state: funds, actions: fundActions } = useFundStore();
  const [refreshing, setRefreshing] = useState(false);
  const [outcome, setOutcome] = useState(null);
  const now = Date.now();
  const rates = selectFxReferences(macro.ratesByPair, FX_BASES, now);
  const savedNavs = funds.savedCodes.slice(0, SAVED_NAV_LIMIT).map(code => {
    const nav = fundActions.newestKnownNav(code, now);
    return {
      code,
      name: nav?.schemeName || `AMFI ${code}`,
      ...describeFundNav(code, nav, funds.navByCode[code]?.status),
    };
  });

  async function refresh() {
    if (refreshing) return;
    setRefreshing(true);
    setOutcome(null);
    try {
      const result = await refreshMarketReferences({ includeFx: true, includeFunds: funds.savedCodes.length > 0 });
      setOutcome({ text: refreshSummary(result) });
    } catch {
      setOutcome({ text: 'Reference refresh failed', error: true });
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <section className="market-board market-reference-desk" aria-labelledby={titleId}>
      <header className="market-board-heading">
        <h2 id={titleId}>Rates &amp; NAV</h2>
        <button type="button" className="market-board-button" onClick={refresh} disabled={refreshing} aria-label="Refresh references">
          <FiRefreshCw aria-hidden="true" />
          {refreshing ? 'Checking…' : 'Refresh'}
        </button>
      </header>
      <table className="market-reference-table" aria-label="Dated currency references">
        <thead><tr><th scope="col">Currency</th><th scope="col">Rate / date</th></tr></thead>
        <tbody>
          {rates.map(observation => {
            const { id, observed, rate, status, date } = observation;
            const sourceId = observed?.deliverySource ?? observed?.receipt?.sourceId;
            const permitted = observed && (!sourceId || mayPerformSourceAction(sourceId, 'BROWSER_FETCH'));
            return <tr key={id}>
              <th scope="row">
                <DetailLink view="currency-macro" instrument={id} onNavigate={onNavigate}>{id}</DetailLink>
                <small className="market-reference-status">{permitted ? status : observation.checking ? 'Checking' : 'Unavailable'}</small>
              </th>
              <td>
                <span className="market-reference-value">{permitted && rate ? referenceNumber.format(rate.rate) : '—'}</span>
                {permitted && <small className="market-reference-meta">
                  <time dateTime={date}>{date}</time>
                  <span>{sourceId
                    ? <FxReferenceCredit rate={observed.deliverySource ? observed : { ...observed, deliverySource: sourceId }} />
                    : observed.referenceProvider === 'ecb'
                      ? observed.pegDerived ? 'ECB-derived peg estimate' : 'ECB-derived'
                      : 'Delivery unrecorded'}</span>
                </small>}
              </td>
            </tr>;
          })}
        </tbody>
      </table>
      <div className="market-reference-section">
        {savedNavs.length ? <>
          <table className="market-reference-table" aria-label="Saved fund NAVs">
            <thead><tr><th scope="col">Saved funds</th><th scope="col">NAV / date</th></tr></thead>
            <tbody>
              {savedNavs.map(({ code, name, value, date, source, status, check }) => (
                <tr key={code}>
                  <th scope="row">
                    <DetailLink view="funds" instrument={'FUND:' + code} onNavigate={onNavigate}>{name}</DetailLink>
                    <small className="market-reference-status" title={check ?? undefined}>{value === null && check ? check : status}</small>
                  </th>
                  <td>
                    <span className="market-reference-value">{value === null ? '—' : '₹' + referenceNumber.format(value)}</span>
                    {date && <small className="market-reference-meta">
                      <time dateTime={date}>{date}</time><span>{source}</span>
                    </small>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {funds.savedCodes.length > SAVED_NAV_LIMIT && <DetailLink view="funds" onNavigate={onNavigate}>
            All {funds.savedCodes.length} saved funds
          </DetailLink>}
        </> : <DetailLink view="funds" onNavigate={onNavigate}>Browse fund NAVs</DetailLink>}
      </div>
      {outcome?.text && <div className="market-reference-status" role={outcome.error ? 'alert' : 'status'}>{outcome.text}</div>}
    </section>
  );
}
