import { useInstrumentMaster } from '../catalog/catalogStore.js';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { formatMarketTimestamp } from '../../../utils/marketSession.js';
import { OPEN_SOURCE_REFERENCE_LINKS } from '../../../services/marketFreeOpenPolicy.js';
import { describeFundNav } from '../../contracts/observationDisplay.js';
import { canonicalFundCode } from '../../contracts/instrumentIdentity.js';
import { fundClient } from '../funds/fundClient.js';
import { searchLocalFundSuggestions } from '../funds/fundDirectory.js';
import { ObservationCadenceBadge } from '../../components/ObservationCadenceBadge.jsx';
import { CADENCE_TYPES } from '../../services/fallbackChain.js';
import { getPlenitudeWidgetUrl } from '../indices/headlineIndexResolution.js';
import { useFundStore } from '../funds/fundStore.js';
import { recordMarketSourceFailure } from '../health/marketSourceRecorder.js';

/** Shows the selected scheme's dated NAV and any retained NAV while it is rechecked. */
export function FundQuickSearch() {
  const { state, actions } = useFundStore();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [searchStatus, setSearchStatus] = useState('idle');
  const [selected, setSelected] = useState(null);
  const activeSearch = useRef(null);
  useEffect(() => () => activeSearch.current?.abort(), []);

  const load = (code, name, force = false) => {
    activeSearch.current?.abort();
    setSearchStatus('idle');
    setSelected({ code, name });
    void actions.fetchSchemeNav(code, { force, signal: AbortSignal.timeout(8000) }).catch(() => {});
  };

  const onSearch = async event => {
    event.preventDefault();
    const term = query.trim();
    if (term.length < 3) return;
    setResults(null);
    setSelected(null);
    const code = canonicalFundCode(term);
    if (code) {
      load(code, 'Scheme ' + code);
      return;
    }

    activeSearch.current?.abort();
    const controller = new AbortController();
    activeSearch.current = controller;
    setSearchStatus('loading');
    const startedAt = Date.now();
    try {
      const matches = await fundClient.searchFunds(term, {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
        timeoutMs: 8000,
      });
      if (controller.signal.aborted) return;
      setResults(matches);
      setSearchStatus('ready');
    } catch (error) {
      if (controller.signal.aborted) return;
      recordMarketSourceFailure('mfapi', error, startedAt);
      setSearchStatus(error.status === 429 ? 'cooldown' : 'error');
    }
  };

  const {master:instrumentMaster} = useInstrumentMaster();
  const localSuggestions = useMemo(() => {
    if (query.trim().length < 2) return [];
    const matches = searchLocalFundSuggestions(query, {
      savedCodes: state.savedCodes,
      historyCache: state.historyCache,
      newestKnownNav: (code) => actions.newestKnownNav(code),
      limit: 6, instrumentMaster,
    });
    if (!results?.length) return matches;
    const liveCodes = new Set(results.map((item) => String(item.schemeCode)));
    return matches.filter((item) => !liveCodes.has(String(item.schemeCode)));
  }, [query, results, state.savedCodes, state.historyCache, actions, instrumentMaster]);

  const navStatus = state.navByCode[selected?.code]?.status;
  const nav = selected ? actions.newestKnownNav(selected.code) : null;
  const navFailed = navStatus === 'error' || navStatus === 'cooldown';
  const observation = describeFundNav(selected?.code, nav, navStatus);
  const checkedAt = formatMarketTimestamp(observation.checkedAt);
  return (
    <div className="md3-fund-search">
      <p className="md3-source-hint">
        Look up a single scheme&apos;s latest AMFI NAV by 6-digit code or name, or use Find a Fund above to search, save, and compare schemes.
      </p>
      <form onSubmit={onSearch}>
        <label htmlFor="md3-fund-query">Scheme name or code</label>
        <div className="md3-source-actions">
          <input
            id="md3-fund-query"
            value={query}
            onChange={(event) => {
              activeSearch.current?.abort();
              setQuery(event.target.value);
              setResults(null);
              if (searchStatus !== 'idle') setSearchStatus('idle');
            }}
            maxLength={120}
            minLength={3}
            required
          />
          <button className="md3-primary" type="submit">Search funds</button>
        </div>
      </form>
      {searchStatus === 'loading' && <p role="status">Searching MFapi…</p>}
      {searchStatus === 'error' && <p role="status">Fund search is unavailable. Try again, pick an instant suggestion below, or open AMFI.</p>}
      {searchStatus === 'cooldown' && <p role="status">MFapi is rate-limiting lookups. Try later, pick an instant suggestion below, or open AMFI.</p>}
      {results?.length === 0 && <p role="status">No matching schemes.</p>}
      {results?.length > 0 && (
        <ul className="md3-source-list" aria-label="Matching fund schemes">
          {results.map(({ schemeCode, schemeName }) => (
            <li key={schemeCode}>
              <button type="button" className="md3-secondary" onClick={() => load(schemeCode, schemeName)}>
                {schemeName} ({schemeCode})
              </button>
            </li>
          ))}
        </ul>
      )}
      {localSuggestions.length > 0 && (
        <div className="md3-fund-suggestions">
          <small>Instant scheme suggestions ({localSuggestions[0]?.origin === 'Saved / Cached' ? 'saved/cached & directory' : 'directory'})</small>
          <ul className="md3-source-list" aria-label="Instant local fund suggestions">
            {localSuggestions.map(({ schemeCode, schemeName }) => (
              <li key={schemeCode}>
                <button type="button" className="md3-secondary" onClick={() => load(schemeCode, schemeName)}>
                  {schemeName} ({schemeCode})
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {selected && (
        <div className="md3-source-observation" aria-live="polite">
          <strong>{nav?.schemeName || selected.name}</strong>
          <span>Scheme code {selected.code}</span>
          {observation.check && <span>{observation.check}</span>}
          {observation.value !== null
            ? <span>₹{observation.value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
                {' · '}{observation.status} · NAV date <time dateTime={observation.date}>{observation.date}</time> · {observation.source}</span>
            : navStatus !== 'loading' && <span>{observation.status}</span>}
          {checkedAt && <small>Last successful check {checkedAt}</small>}
          {(navStatus === 'ready' || navFailed) && (
            <button type="button" className="md3-secondary" onClick={() => load(selected.code, selected.name, true)}>
              {navFailed ? 'Retry NAV' : 'Refresh NAV'}
            </button>
          )}
          <div className="nw-deck__title-row" style={{ marginTop: 8 }}>
            <ObservationCadenceBadge
              cadence={CADENCE_TYPES.EOD}
              compact
              sourceLabel="MFapi EOD · 14d Window · AMFI"
            />
            {getPlenitudeWidgetUrl('fund', { code: selected.code }, {}, {
              type: 'FUND',
              instrumentId: `FUND:${selected.code}`,
              currency: 'INR',
              displayName: nav?.schemeName || selected.name || selected.code,
            }) && (
              <a
                href={getPlenitudeWidgetUrl('fund', { code: selected.code }, {}, {
                  type: 'FUND',
                  instrumentId: `FUND:${selected.code}`,
                  currency: 'INR',
                  displayName: nav?.schemeName || selected.name || selected.code,
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="nw-inline-link-btn"
              >
                Open Fund View ↗
              </a>
            )}
          </div>
        </div>
      )}
      {state.savedCodes.length > 0 && (
        <ul className="md3-source-list" aria-label="Saved fund schemes">
          {state.savedCodes.map(code => {
            const name = actions.newestKnownNav(code)?.schemeName || 'Scheme ' + code;
            return <li key={code}><button type="button" className="md3-secondary" onClick={() => load(code, name)}>
              {name}
            </button></li>;
          })}
        </ul>
      )}
      <a href={OPEN_SOURCE_REFERENCE_LINKS.amfiNAV} target="_blank" rel="noopener noreferrer">Official AMFI NAVs</a>
    </div>
  );
}
