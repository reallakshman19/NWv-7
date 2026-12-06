import { finishMarketWrite } from '../../contracts/localRecordReconciliation.js';
/**
 * EquityResearchPanel component (WP-03).
 * Full workspace component for the 'equity' workspace.
 *
 * Implements:
 * - 16 tracked NSE universe explorer with official quote links (no fake quote feeds).
 * - Up to 12 saved watchlist items with reorder, remove, and custom ticker add.
 * - Non-destructive V2 storage with session fallback (P0-01).
 * - Curated metadata for 16 tracked shares, unverified warning for custom tickers (P1).
 * - Private research notes with 2,000 character limit (P0-03).
 * - Cross-workpack handoff for Portfolio (WP-04) and News (WP-07) (P0-04).
 * - Transactional import preview & export (P0-05).
 */
import React, { useEffect, useRef, useState } from 'react';
import { useWatchlist, defaultWatchlistStore } from './watchlistStore.js';
import { useEquityNote, defaultNotesStore, MAX_NOTE_LENGTH } from './notesStore.js';
import {
  TRACKED_NSE_METADATA,
  TRACKED_SYMBOLS,
  getEquityMetadata,
  getNseQuoteUrl,
  getNseAnnouncementsUrl,
} from './equityMetadata.js';
import {
  validateCustomSymbol,
  fromCanonicalKey,
  generateWatchlistCsv,
  generateWatchlistJson,
} from './equityModel.js';
import { ImportPreviewModal } from './ImportPreviewModal.jsx';
import { resolveNseResearchKey, searchTrackedEquities, selectEquityResearch } from './equityResearchResolution.js';
import {equityScope,publishInstrumentView} from '../health/instrumentObservability.js';
import {useHealthScope} from '../../../components/observability/useHealthScope.js';
import { MarketProviderBoard } from '../providers/MarketProviderBoard.jsx';
import { BSE_CATALOG } from '../providers/bseCoverage.js';
import { MultiTierDeck } from '../../components/MultiTierDeck.jsx';
import { ObservationCadenceBadge } from '../../components/ObservationCadenceBadge.jsx';
import { CADENCE_TYPES } from '../../services/fallbackChain.js';
import { checkPriceSourceRequest } from '../../contracts/priceSourceQualification.js';
import { getPlenitudeWidgetUrl } from '../indices/headlineIndexResolution.js';
import '../../components/marketBento.css';
import './equity.css';

export function EquityResearchPanel({
  compact = false,
  initialKey = null,
  onNavigate,
  onOpenHolding,
  onFindNews,
  store = defaultWatchlistStore,
  notesStore = defaultNotesStore,
  className = '',
}) {
  const {
    keys,
    count,
    maxLimit,
    isFull,
    isPersistent,
    errorMessage,
    addKey,
    removeKey,
    reorderKeys,
    mergeKeys,
  } = useWatchlist(store);

  const [selectedKey, setSelectedKey] = useState(() => resolveNseResearchKey(initialKey) || keys[0] || 'NSE:RELIANCE');
  const [prevInitialKey, setPrevInitialKey] = useState(initialKey);
  if (initialKey && initialKey !== prevInitialKey) {
    setPrevInitialKey(initialKey);
    const resolved = resolveNseResearchKey(initialKey);
    if (resolved) setSelectedKey(resolved);
  }
  const detailHeading = useRef(null);
  const detailPickerRef = useRef(null);
  const detailPickerInputRef = useRef(null);
  const [detailPickerOpen, setDetailPickerOpen] = useState(false);
  const [detailPickerQuery, setDetailPickerQuery] = useState('');
  const [detailHighlightedIndex, setDetailHighlightedIndex] = useState(-1);
  const [customInput, setCustomInput] = useState('');
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [highlightedSuggestion, setHighlightedSuggestion] = useState(-1);
  const [researchQuery, setResearchQuery] = useState('');
  const [inputFeedback, setInputFeedback] = useState('');
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);

  const inspectSymbol = (key) => {
    setSelectedKey(key);
    setDetailPickerOpen(false);
    setDetailPickerQuery('');
    setDetailHighlightedIndex(-1);
    if (!window.matchMedia?.('(max-width: 880px)').matches) return;
    window.requestAnimationFrame(() => {
      detailHeading.current?.focus({ preventScroll: true });
      detailHeading.current?.scrollIntoView?.({ block: 'start' });
    });
  };

  useEffect(() => {
    if (!detailPickerOpen) return undefined;
    const focusTimer = window.setTimeout(() => {
      detailPickerInputRef.current?.focus();
    }, 0);
    const onPointerDown = (event) => {
      if (detailPickerRef.current && !detailPickerRef.current.contains(event.target)) {
        setDetailPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [detailPickerOpen]);

  // Selected item derived state
  const selectedSymbol = fromCanonicalKey(selectedKey) || 'RELIANCE';
  const selectedMeta = getEquityMetadata(selectedSymbol);
  // Curated cross-listed references only; never treat BSE prices as NSE quotes.
  const bseReference = selectedMeta?.isCurated ? BSE_CATALOG[`BSE:${selectedSymbol}`] : null;
  const research = selectEquityResearch(selectedKey);
  const diagnosticScope=equityScope(selectedKey);
  useHealthScope('markets',{filters:{market:diagnosticScope?[diagnosticScope]:[]}});
  const nativeState=research?.state;
  useEffect(()=>{if(nativeState==='SOURCE_RESTRICTED')publishInstrumentView(diagnosticScope,'instrument-quote',()=>({outcome:'unknown',usable:null,reasonCodes:['DATA-13']}));},[diagnosticScope,nativeState]);
  const selectedQuoteUrl = research?.referenceUrl ?? null;
  const searchResults = searchTrackedEquities(researchQuery);
  const selectedAnnouncementsUrl = getNseAnnouncementsUrl(selectedSymbol);

  const detailPickerTerm = detailPickerQuery.trim().toUpperCase().replace(/^NSE:/, '').replace(/\.NS$/, '');
  const detailBaseOptions = (() => {
    const bySymbol = new Map();
    for (const key of keys) {
      const sym = fromCanonicalKey(key);
      if (!sym || bySymbol.has(sym)) continue;
      const meta = getEquityMetadata(sym);
      bySymbol.set(sym, {
        key: `NSE:${sym}`,
        symbol: sym,
        label: meta?.isCurated ? meta.name : 'Saved custom NSE symbol (listing not verified)',
        sourceBadge: 'Watchlist',
        isCurated: Boolean(meta?.isCurated),
      });
    }
    for (const sym of TRACKED_SYMBOLS) {
      if (bySymbol.has(sym)) continue;
      const meta = TRACKED_NSE_METADATA[sym];
      bySymbol.set(sym, {
        key: `NSE:${sym}`,
        symbol: sym,
        label: meta.name,
        sourceBadge: 'Tracked NSE',
        isCurated: true,
      });
    }
    return Array.from(bySymbol.values());
  })();

  const filteredDetailOptions = detailPickerTerm
    ? detailBaseOptions.filter(
        (item) =>
          item.symbol.includes(detailPickerTerm) ||
          item.label.toUpperCase().includes(detailPickerTerm)
      )
    : detailBaseOptions;

  const customDetailTicker = detailPickerTerm ? validateCustomSymbol(detailPickerQuery) : null;
  const hasExactDetailMatch = Boolean(
    customDetailTicker && detailBaseOptions.some((item) => item.symbol === customDetailTicker)
  );
  const detailDropdownOptions =
    customDetailTicker && !hasExactDetailMatch
      ? [
          {
            key: `NSE:${customDetailTicker}`,
            symbol: customDetailTicker,
            label: 'Inspect custom NSE symbol — listing not verified',
            sourceBadge: 'Custom NSE',
            isCurated: false,
          },
          ...filteredDetailOptions,
        ]
      : filteredDetailOptions;

  const selectDetailFromDropdown = (canonicalKey) => {
    setSelectedKey(canonicalKey);
    setDetailPickerOpen(false);
    setDetailPickerQuery('');
    setDetailHighlightedIndex(-1);
  };

  // Notes state for selected symbol
  const { note, saveNote, deleteNote } = useEquityNote(selectedKey, notesStore);
  const [noteDraft, setNoteDraft] = useState('');
  const [noteFeedback, setNoteFeedback] = useState('');

  // Sync draft when selected symbol or loaded note changes
  const [prevSelectedKey, setPrevSelectedKey] = useState(selectedKey);
  if (prevSelectedKey !== selectedKey) {
    setPrevSelectedKey(selectedKey);
    setNoteDraft(note?.text || '');
    setNoteFeedback('');
  }

  const addSymbolToWatchlist = (rawValue) => {
    setInputFeedback('');
    const validSymbol = validateCustomSymbol(rawValue);
    if (!validSymbol) {
      setInputFeedback('Enter a valid NSE ticker (1-20 alphanumeric characters, no formula characters).');
      return;
    }

    const canonical = `NSE:${validSymbol}`;
    if (keys.includes(canonical)) {
      setSelectedKey(canonical);
      setSuggestionsOpen(false);
      setInputFeedback(`${validSymbol} is already in your watchlist.`);
      return;
    }

    if (isFull) {
      setInputFeedback(`Watchlist limit (${maxLimit}) reached. Remove a symbol first.`);
      return;
    }

    finishMarketWrite(addKey(canonical),res=>{
    if (res.ok) {
      setSelectedKey(canonical);
      setCustomInput('');
      setSuggestionsOpen(false);
      setHighlightedSuggestion(-1);
      const isCurated = Boolean(TRACKED_NSE_METADATA[validSymbol]);
      setInputFeedback(
        isCurated
          ? `${validSymbol} added to watchlist.`
          : `${validSymbol} added. Note: User-entered NSE symbol — listing not verified.`
      );
    } else {
      setInputFeedback(res.reason || res.error || 'Could not add symbol.');
    }
    });
  };

  // Add custom symbol handler
  const handleAddCustom = (e) => {
    e.preventDefault();
    addSymbolToWatchlist(customInput);
  };

  const trimmedCustomQuery = customInput.trim();
  const curatedSuggestions = trimmedCustomQuery ? searchTrackedEquities(trimmedCustomQuery) : [];
  const customValidated = trimmedCustomQuery ? validateCustomSymbol(trimmedCustomQuery) : null;
  const watchlistSuggestions = trimmedCustomQuery
    ? [
        ...curatedSuggestions.map((item) => ({
          id: `curated-${item.symbol}`,
          symbol: item.symbol,
          key: item.key,
          label: item.displayName,
          isCurated: true,
          isSaved: keys.includes(item.key),
        })),
        ...(customValidated && !curatedSuggestions.some((item) => item.symbol === customValidated)
          ? [
              {
                id: `custom-${customValidated}`,
                symbol: customValidated,
                key: `NSE:${customValidated}`,
                label: 'Custom NSE ticker (listing not verified)',
                isCurated: false,
                isSaved: keys.includes(`NSE:${customValidated}`),
              },
            ]
          : []),
      ]
    : [];
  const showWatchlistSuggestions = suggestionsOpen && !isFull && watchlistSuggestions.length > 0;
  const activeSuggestion =
    showWatchlistSuggestions && highlightedSuggestion >= 0 && highlightedSuggestion < watchlistSuggestions.length
      ? watchlistSuggestions[highlightedSuggestion]
      : null;

  // Note save handler
  const handleSaveNote = (e) => {
    e.preventDefault();
    const res = saveNote(noteDraft);
    if (res.ok) {
      setNoteFeedback(
        res.isPersistent
          ? 'Note saved locally in browser profile.'
          : 'Note saved for this session only (storage denied).'
      );
    } else {
      setNoteFeedback(res.reason || 'Could not save note.');
    }
  };

  // Note delete handler
  const handleDeleteNote = () => {
    deleteNote();
    setNoteDraft('');
    setNoteFeedback('Note deleted.');
  };

  // Export handlers
  const handleExportJson = () => {
    const jsonStr = generateWatchlistJson(keys);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `newsnweather_watchlist_export_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = () => {
    const csvStr = generateWatchlistCsv(keys);
    const blob = new Blob([csvStr], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `newsnweather_watchlist_export_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className={`market-equity-panel ${compact ? 'market-equity-panel--compact' : ''} ${className}`.trim()}
      aria-label="NSE Equity Research and Watchlist Workspace"
    >
      {/* HEADER SECTION */}
      <div className="market-equity-panel__header">
        <div className="market-equity-panel__branding">
          <h2 className="market-equity-panel__title">NSE Equity Research & Watchlist</h2>
          <p className="market-equity-panel__subtitle">
            Curated 16 tracked universe shares, official exchange links, and private local research.
            Free/open mode does not publish native quote feeds.
          </p>
        </div>

        <div className="market-equity-panel__toolbar">
          {typeof onNavigate === 'function' && (
            <button
              type="button"
              className="market-equity-btn market-equity-btn--secondary"
              onClick={() => onNavigate('overview')}
            >
              Overview
            </button>
          )}
          <button
            type="button"
            className="market-equity-btn market-equity-btn--secondary"
            onClick={handleExportCsv}
            disabled={keys.length === 0}
            aria-label="Export watchlist as CSV"
          >
            Export CSV
          </button>
          <button
            type="button"
            className="market-equity-btn market-equity-btn--secondary"
            onClick={handleExportJson}
            disabled={keys.length === 0}
            aria-label="Export watchlist as JSON"
          >
            Export JSON
          </button>
          <button
            type="button"
            className="market-equity-btn market-equity-btn--primary"
            onClick={() => setIsImportModalOpen(true)}
            aria-label="Import watchlist from file"
          >
            Import File
          </button>
        </div>
      </div>

      {/* STORAGE & PERSISTENCE WARNING (P0-01 / MKT-030) */}
      {!isPersistent && (
        <div className="market-equity-panel__warning-banner" role="status">
          <strong>Storage Notice:</strong> {errorMessage || 'Browser storage is unavailable. Changes are retained for this session only.'}
        </div>
      )}

      {/* MAIN TWO-COLUMN WORKSPACE LAYOUT */}
      <div className="market-equity-panel__grid">
        {/* LEFT COLUMN: WATCHLIST & EXPLORER */}
        <div className="market-equity-panel__col-main">
          {/* 1. SAVED WATCHLIST MANAGER */}
          <section className="market-equity-card" aria-label="Saved Watchlist Manager">
            <div className="market-equity-card__header">
              <h3 className="market-equity-card__title">
                Saved Watchlist ({count}/{maxLimit})
              </h3>
              <span className="market-equity-muted">Drag or use arrows to reorder</span>
            </div>

            {keys.length === 0 ? (
              <p className="market-equity-empty-note">
                No saved shares yet. Add from the 16 tracked shares below or enter a custom symbol.
              </p>
            ) : (
              <ul className="market-equity-watchlist-list" aria-label="Saved symbols list">
                {keys.map((key, index) => {
                  const sym = fromCanonicalKey(key) || key;
                  const isSelected = key === selectedKey;
                  const meta = getEquityMetadata(sym);

                  return (
                    <li
                      key={key}
                      className={`market-equity-watchlist-item ${isSelected ? 'is-selected' : ''}`}
                    >
                      <button
                        type="button"
                        className="market-equity-watchlist-item__select-btn"
                        onClick={() => inspectSymbol(key)}
                        aria-pressed={isSelected}
                        aria-label={`Select ${sym} for research detail`}
                      >
                        <span className="market-equity-watchlist-item__symbol">{sym}</span>
                        <span className="market-equity-watchlist-item__name">
                          {meta?.isCurated ? meta.name : 'Custom symbol'}
                        </span>
                      </button>

                      <div className="market-equity-watchlist-item__actions">
                        <button
                          type="button"
                          className="market-equity-icon-btn"
                          disabled={index === 0}
                          onClick={() => reorderKeys(index, index - 1)}
                          aria-label={`Move ${sym} up`}
                        >
                          ▲
                        </button>
                        <button
                          type="button"
                          className="market-equity-icon-btn"
                          disabled={index === keys.length - 1}
                          onClick={() => reorderKeys(index, index + 1)}
                          aria-label={`Move ${sym} down`}
                        >
                          ▼
                        </button>
                        <button
                          type="button"
                          className="market-equity-icon-btn market-equity-icon-btn--remove"
                          onClick={() => removeKey(key)}
                          aria-label={`Remove ${sym} from watchlist`}
                        >
                          ✕
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {/* ADD CUSTOM SYMBOL FORM */}
            <form className="market-equity-add-form" onSubmit={handleAddCustom}>
              <div className="market-equity-add-form__autocomplete">
                <div className="market-equity-add-form__input-group">
                  <label htmlFor="custom-symbol-input" className="sr-only">
                    Add NSE symbol
                  </label>
                  <input
                    id="custom-symbol-input"
                    type="text"
                    maxLength={20}
                    placeholder="Add NSE symbol or search curated stocks (e.g. TCS, tata, INFY)"
                    value={customInput}
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={showWatchlistSuggestions}
                    aria-controls="custom-symbol-suggestions"
                    aria-activedescendant={activeSuggestion ? activeSuggestion.id : undefined}
                    onFocus={() => setSuggestionsOpen(true)}
                    onBlur={() => setSuggestionsOpen(false)}
                    onChange={(e) => {
                      setCustomInput(e.target.value);
                      setSuggestionsOpen(true);
                      setHighlightedSuggestion(-1);
                    }}
                    onKeyDown={(e) => {
                      if (!showWatchlistSuggestions) return;
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setHighlightedSuggestion((prev) => (prev + 1) % watchlistSuggestions.length);
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setHighlightedSuggestion((prev) => (prev <= 0 ? watchlistSuggestions.length - 1 : prev - 1));
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setSuggestionsOpen(false);
                        setHighlightedSuggestion(-1);
                      } else if (e.key === 'Enter' && activeSuggestion) {
                        e.preventDefault();
                        addSymbolToWatchlist(activeSuggestion.symbol);
                      }
                    }}
                    className="market-equity-input"
                    disabled={isFull}
                  />
                  <button
                    type="submit"
                    className="market-equity-btn market-equity-btn--primary"
                    disabled={isFull || customInput.trim().length === 0}
                  >
                    Save Symbol
                  </button>
                </div>

                {showWatchlistSuggestions && (
                  <ul
                    id="custom-symbol-suggestions"
                    className="market-equity-suggestions"
                    role="listbox"
                    aria-label="Matching NSE stocks and custom symbol"
                  >
                    {watchlistSuggestions.map((item, idx) => (
                      <li
                        key={item.id}
                        id={item.id}
                        role="option"
                        aria-selected={idx === highlightedSuggestion}
                        className={`market-equity-suggestion-item ${idx === highlightedSuggestion ? 'is-highlighted' : ''}`}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          addSymbolToWatchlist(item.symbol);
                        }}
                      >
                        <div className="market-equity-suggestion-item__main">
                          <strong>{item.symbol}</strong>
                          <span className="market-equity-suggestion-item__name">{item.label}</span>
                        </div>
                        <span className="market-equity-suggestion-item__action">
                          {item.isSaved ? '✓ Saved' : item.isCurated ? '+ Add' : '+ Add custom'}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {inputFeedback && (
                <p className="market-equity-feedback" role="status">
                  {inputFeedback}
                </p>
              )}
            </form>
          </section>

          {/* 2. 16 TRACKED UNIVERSE EXPLORER (MKT-009) */}
          <section className="market-equity-card" aria-label="Tracked Universe Explorer">
            <div className="market-equity-card__header">
              <div>
                <h3 className="market-equity-card__title">16 Tracked NSE Universe</h3>
                <p className="market-equity-muted">
                  Tracked core equity universe with direct exchange verification links.
                </p>
              </div>
            </div>

            <label htmlFor="tracked-equity-search">Search tracked shares by name or symbol</label>
            <input id="tracked-equity-search" className="market-equity-input" type="search"
              value={researchQuery} onChange={event => setResearchQuery(event.target.value)} />
            {searchResults.length === 0 && <p role="status">No matching tracked shares. Custom NSE symbols can be saved above; listings are not verified.</p>}
            <div className="market-equity-universe-grid">
              {searchResults.map(({symbol}) => {
                const meta = TRACKED_NSE_METADATA[symbol];
                const canonical = `NSE:${symbol}`;
                const isSaved = keys.includes(canonical);
                const isSelected = selectedKey === canonical;
                const quoteUrl = getNseQuoteUrl(symbol);

                return (
                  <div
                    key={symbol}
                    className={`market-equity-universe-card ${isSelected ? 'is-selected' : ''}`}
                  >
                    <div className="market-equity-universe-card__header">
                      <strong className="market-equity-universe-card__sym">{symbol}</strong>
                      <span className="market-equity-badge">NSE</span>
                    </div>

                    <p className="market-equity-universe-card__name">{meta.name}</p>
                    <p className="market-equity-universe-card__sector">{meta.sector}</p>

                    <div className="market-equity-universe-card__actions">
                      <button
                        type="button"
                        className="market-equity-btn market-equity-btn--tiny"
                        onClick={() => inspectSymbol(canonical)}
                      >
                        Inspect
                      </button>

                      {isSaved ? (
                        <span className="market-equity-saved-indicator" aria-label={`${symbol} saved in watchlist`}>
                          ✓ Saved
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="market-equity-btn market-equity-btn--tiny market-equity-btn--add"
                          onClick={() => addKey(canonical)}
                          disabled={isFull}
                          aria-label={`Add ${symbol} to watchlist`}
                        >
                          + Watch
                        </button>
                      )}

                      {quoteUrl && (
                        <a
                          href={quoteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="market-equity-quote-link"
                          aria-label={`Official NSE quote for ${symbol} (opens in new tab)`}
                        >
                          Quote ↗
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN: EQUITY DETAIL & RESEARCH NOTES */}
        <div className="market-equity-panel__col-side">
          <section className="market-equity-card market-equity-detail" aria-label="Equity Research Detail">
            <div className="market-equity-detail__header">
              <div className="market-equity-detail__header-body">
                <div className="market-equity-detail__eyebrow-row">
                  <span className="market-equity-badge">NSE Equity</span>
                  {keys.includes(selectedKey) ? (
                    <span className="market-equity-saved-indicator">✓ In Watchlist</span>
                  ) : (
                    <button
                      type="button"
                      className="market-equity-btn market-equity-btn--tiny market-equity-btn--add"
                      onClick={() => addSymbolToWatchlist(selectedSymbol)}
                      disabled={isFull}
                      aria-label={`Save ${selectedSymbol} to watchlist`}
                    >
                      + Watch
                    </button>
                  )}
                </div>

                <div className="market-equity-detail__picker" ref={detailPickerRef}>
                  <h3 className="market-equity-detail__heading">
                    <button
                      type="button"
                      ref={detailHeading}
                      className="market-equity-detail__title market-equity-detail__selector"
                      aria-haspopup="listbox"
                      aria-expanded={detailPickerOpen}
                      aria-controls="equity-detail-selector-menu"
                      aria-label={`Selected equity ${selectedSymbol}. Open dropdown to select any equity`}
                      onClick={() => {
                        setDetailPickerOpen((open) => !open);
                        setDetailPickerQuery('');
                        setDetailHighlightedIndex(-1);
                      }}
                    >
                      <span>{selectedSymbol}</span>
                      <svg
                        className={`market-equity-detail__caret ${detailPickerOpen ? 'is-open' : ''}`}
                        viewBox="0 0 16 16"
                        width="16"
                        height="16"
                        aria-hidden="true"
                        focusable="false"
                      >
                        <path
                          d="M4 6l4 4 4-4"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </button>
                  </h3>

                  {detailPickerOpen && (
                    <div id="equity-detail-selector-menu" className="market-equity-detail__dropdown">
                      <div className="market-equity-detail__dropdown-search">
                        <label htmlFor="equity-detail-picker-input" className="sr-only">
                          Select or enter NSE equity symbol
                        </label>
                        <input
                          id="equity-detail-picker-input"
                          ref={detailPickerInputRef}
                          type="text"
                          className="market-equity-input"
                          placeholder="Search tracked/saved or type any NSE symbol…"
                          value={detailPickerQuery}
                          autoComplete="off"
                          spellCheck={false}
                          aria-controls="equity-detail-selector-listbox"
                          aria-activedescendant={
                            detailHighlightedIndex >= 0 && detailDropdownOptions[detailHighlightedIndex]
                              ? `detail-opt-${detailDropdownOptions[detailHighlightedIndex].symbol}`
                              : undefined
                          }
                          onChange={(e) => {
                            setDetailPickerQuery(e.target.value);
                            setDetailHighlightedIndex(-1);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              setDetailPickerOpen(false);
                              detailHeading.current?.focus();
                              return;
                            }
                            if (e.key === 'ArrowDown' && detailDropdownOptions.length > 0) {
                              e.preventDefault();
                              setDetailHighlightedIndex((prev) => (prev + 1) % detailDropdownOptions.length);
                              return;
                            }
                            if (e.key === 'ArrowUp' && detailDropdownOptions.length > 0) {
                              e.preventDefault();
                              setDetailHighlightedIndex((prev) =>
                                prev <= 0 ? detailDropdownOptions.length - 1 : prev - 1
                              );
                              return;
                            }
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              const picked =
                                detailHighlightedIndex >= 0
                                  ? detailDropdownOptions[detailHighlightedIndex]
                                  : detailDropdownOptions[0];
                              if (picked) selectDetailFromDropdown(picked.key);
                            }
                          }}
                        />
                      </div>
                      <ul
                        id="equity-detail-selector-listbox"
                        className="market-equity-detail__options"
                        role="listbox"
                        aria-label="Equity selector options"
                      >
                        {detailDropdownOptions.length > 0 ? (
                          detailDropdownOptions.map((item, idx) => {
                            const isCurrent = item.key === selectedKey;
                            const isHighlighted = idx === detailHighlightedIndex;
                            return (
                              <li
                                key={item.key}
                                id={`detail-opt-${item.symbol}`}
                                role="option"
                                aria-selected={isCurrent}
                                className={`market-equity-detail__option ${isCurrent ? 'is-current' : ''} ${
                                  isHighlighted ? 'is-highlighted' : ''
                                }`}
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  selectDetailFromDropdown(item.key);
                                }}
                              >
                                <div className="market-equity-suggestion-item__main">
                                  <strong>{item.symbol}</strong>
                                  <span className="market-equity-suggestion-item__name">{item.label}</span>
                                </div>
                                <span className="market-equity-detail__option-meta">
                                  {item.sourceBadge}
                                  {isCurrent ? ' · Selected' : ''}
                                </span>
                              </li>
                            );
                          })
                        ) : (
                          <li className="market-equity-detail__option-empty" role="status">
                            Enter a valid alphanumeric NSE symbol (1-20 chars) to inspect its detail.
                          </li>
                        )}
                      </ul>
                    </div>
                  )}
                </div>

                <p className="market-equity-detail__name">
                  {selectedMeta?.isCurated
                    ? selectedMeta.name
                    : 'User-entered NSE symbol — listing not verified'}
                </p>
                <p className="market-equity-muted">
                  {selectedMeta?.sector}{' '}
                  <ObservationCadenceBadge cadence={CADENCE_TYPES.LAST_TRADED} compact sourceLabel="3-tier lookup" />
                </p>
              </div>
            </div>

            {/* Native NSE quotes require an authorized source; use official links. */}
            <div className="market-equity-quote-block" role="status" style={{ margin: '16px 0', padding: '12px 14px', background: 'var(--market-bg-primary, #0f172a)', border: '1px solid var(--market-border, #334155)', borderRadius: '6px' }}>
              <div style={{ color: 'var(--market-text-muted, #94a3b8)' }}>
                Native quote unavailable. Verify price, change and 52-week range directly at NSE.
              </div>
            </div>

            {/* OFFICIAL VERIFICATION LINKS */}
            <div className="market-equity-detail__links-row">
              {selectedQuoteUrl && (
                <a
                  href={selectedQuoteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="market-equity-link-pill"
                >
                  Official NSE Quote <span aria-hidden="true">↗</span>
                </a>
              )}
              {selectedAnnouncementsUrl && (
                <a
                  href={selectedAnnouncementsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="market-equity-link-pill"
                >
                  Corporate Filings / Announcements <span aria-hidden="true">↗</span>
                </a>
              )}
              {bseReference?.pageVerified && (
                <a href={bseReference.providerUrl} target="_blank" rel="noopener noreferrer"
                  className="market-equity-link-pill">
                  {bseReference.key} on TradingView ↗
                </a>
              )}
            </div>

            <MultiTierDeck
              key={`equity-deck-${selectedKey}`}
              title={`${selectedSymbol} Live & Verified Sources`}
              subtitle="Plenitude Live NSE equity → TradingView BSE EOD → Local mark & Official NSE links"
              compact
              tiers={[
                {
                  id: `equity-plenitude-${selectedSymbol}`,
                  sourceId: 'plenitude-nse-indices',
                  label: `Plenitude NSE:${selectedSymbol}`,
                  shortLabel: 'Plenitude Live',
                  publisher: 'Plenitude Connect',
                  kind: 'plenitude',
                  cadence: CADENCE_TYPES.LIVE,
                  exchangeSessionSensitive: true,
                  frameHeight: 380,
                  frameTitle: `${selectedSymbol} Live Stock Panel from Plenitude Connect`,
                  disclaimer: 'Free live NSE equity panel (requires Live Feeds on)',
                  instrument: {
                    type: 'EQUITY',
                    instrumentId: `EQUITY:NSE:${selectedSymbol}`,
                    currency: 'INR',
                    displayName: selectedMeta?.name || selectedSymbol,
                  },
                  buildUrl: (look) =>
                    getPlenitudeWidgetUrl(
                      'stock',
                      { symbol: selectedSymbol },
                      look,
                      {
                        type: 'EQUITY',
                        instrumentId: `EQUITY:NSE:${selectedSymbol}`,
                        currency: 'INR',
                        displayName: selectedMeta?.name || selectedSymbol,
                      }
                    ),
                },
                ...(bseReference?.widgetVerified &&
                checkPriceSourceRequest({
                  sourceId: 'tradingview-bse',
                  action: 'EMBED',
                  kind: 'HOSTED_VIEW',
                  url: 'https://s3.tradingview.com/external-embedding/embed-widget-symbol-info.js',
                  instrument: {
                    type: 'EQUITY',
                    instrumentId: `EQUITY:${bseReference.key}`,
                    currency: 'INR',
                    displayName: bseReference.key,
                  },
                }).allowed
                  ? [
                      {
                        id: `equity-tv-bse-${selectedSymbol}`,
                        sourceId: 'tradingview-bse',
                        label: `${bseReference.key} on TradingView`,
                        shortLabel: 'BSE EOD (TV)',
                        publisher: 'TradingView BSE',
                        kind: 'tradingview',
                        cadence: CADENCE_TYPES.EOD,
                        frameHeight: 220,
                        frameTitle: `${bseReference.key} from TradingView`,
                        disclaimer: 'Cross-listed BSE EOD quote (separate from NSE native quotes)',
                        instrument: {
                          type: 'EQUITY',
                          instrumentId: `EQUITY:${bseReference.key}`,
                          currency: 'INR',
                          displayName: bseReference.key,
                        },
                        scriptUrl: 'https://s3.tradingview.com/external-embedding/embed-widget-symbol-info.js',
                        config: {
                          symbol: bseReference.key,
                          width: '100%',
                          locale: 'en',
                        },
                      },
                    ]
                  : [
                      {
                        id: `equity-plenitude-pulse-${selectedSymbol}`,
                        sourceId: 'plenitude-nse-indices',
                        label: 'Plenitude Broad Market Pulse',
                        shortLabel: 'NSE Market Pulse',
                        publisher: 'Plenitude Connect',
                        kind: 'plenitude',
                        cadence: CADENCE_TYPES.LIVE,
                        exchangeSessionSensitive: true,
                        frameHeight: 320,
                        frameTitle: 'India Market Pulse from Plenitude Connect',
                        disclaimer: 'Market breadth source when BSE widget unavailable',
                        instrument: {
                          type: 'INDEX',
                          instrumentId: 'INDEX:NSE:MARKETPULSE',
                          currency: 'INR',
                          displayName: 'India Market Pulse',
                        },
                        buildUrl: (look) =>
                          getPlenitudeWidgetUrl('market', {}, look, {
                            type: 'INDEX',
                            instrumentId: 'INDEX:NSE:MARKETPULSE',
                            currency: 'INR',
                            displayName: 'India Market Pulse',
                          }),
                      },
                    ]),
                {
                  id: `equity-official-${selectedSymbol}`,
                  label: 'Local Mark & Official NSE',
                  shortLabel: 'Mark / Official',
                  publisher: 'NSE India & NewsnWeather Local Mark',
                  kind: 'custom',
                  cadence: CADENCE_TYPES.LAST_TRADED,
                  render: () => (
                    <div className="nw-deck__links-panel">
                      <p className="nw-deck__note">
                        Record your own Last Traded price in Portfolio or verify statutory NSE/BSE filings directly.
                      </p>
                      <div className="nw-link-pills">
                        {typeof onOpenHolding === 'function' && (
                          <button
                            type="button"
                            className="nw-btn nw-btn--primary"
                            onClick={() => onOpenHolding(selectedKey)}
                          >
                            Record / View Local Mark in Portfolio
                          </button>
                        )}
                        {selectedQuoteUrl && (
                          <a href={selectedQuoteUrl} target="_blank" rel="noopener noreferrer" className="nw-link-pill">
                            NSE India Quote ↗
                          </a>
                        )}
                        {selectedAnnouncementsUrl && (
                          <a href={selectedAnnouncementsUrl} target="_blank" rel="noopener noreferrer" className="nw-link-pill">
                            NSE Filings ↗
                          </a>
                        )}
                      </div>
                    </div>
                  ),
                },
              ]}
              fallbackLinks={[
                ...(selectedQuoteUrl ? [{ label: `NSE:${selectedSymbol}`, href: selectedQuoteUrl }] : []),
                ...(selectedAnnouncementsUrl ? [{ label: 'Corporate Filings', href: selectedAnnouncementsUrl }] : []),
                ...(bseReference?.pageVerified ? [{ label: bseReference.key, href: bseReference.providerUrl }] : []),
              ]}
            />

            {bseReference?.group === 'equities' && bseReference.widgetVerified && (
              <MarketProviderBoard key={bseReference.key} providerSymbol={bseReference.key} group="equities" compact />
            )}

            {/* CROSS-WORKPACK INTEGRATION ACTIONS (P0-04) */}
            <div className="market-equity-detail__cross-actions">
              <h4 className="market-equity-subheading">Actions & Cross-Workspace</h4>
              <div className="market-equity-action-group">
                {typeof onOpenHolding === 'function' ? (
                  <button
                    type="button"
                    className="market-equity-btn market-equity-btn--secondary"
                    onClick={() => onOpenHolding(selectedKey)}
                  >
                    View in Portfolio
                  </button>
                ) : (
                  <button
                    type="button"
                    className="market-equity-btn market-equity-btn--secondary is-disabled"
                    disabled
                    title="Portfolio integration available in WP-04"
                  >
                    Portfolio (WP-04)
                  </button>
                )}

                {typeof onFindNews === 'function' ? (
                  <button
                    type="button"
                    className="market-equity-btn market-equity-btn--secondary"
                    onClick={() => onFindNews(selectedKey)}
                  >
                    Find Market News
                  </button>
                ) : (
                  <button
                    type="button"
                    className="market-equity-btn market-equity-btn--secondary is-disabled"
                    disabled
                    title="News integration available in WP-07"
                  >
                    Related News (WP-07)
                  </button>
                )}
              </div>
            </div>

            {/* PRIVATE RESEARCH NOTES (P0-03) */}
            <div className="market-equity-detail__notes-section">
              <div className="market-equity-notes__header">
                <h4 className="market-equity-subheading">Private Research Notes</h4>
                <span className="market-equity-char-count">
                  {noteDraft.length}/{MAX_NOTE_LENGTH}
                </span>
              </div>

              <p className="market-equity-notes__disclosure">
                Research notes are stored locally in your browser profile.
              </p>

              <form onSubmit={handleSaveNote}>
                <textarea
                  className="market-equity-notes__textarea"
                  maxLength={MAX_NOTE_LENGTH}
                  rows={4}
                  placeholder={`Private notes on ${selectedSymbol} (e.g. investment thesis, target metrics)...`}
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  aria-label={`Private research notes for ${selectedSymbol}`}
                />

                <div className="market-equity-notes__actions">
                  <button
                    type="submit"
                    className="market-equity-btn market-equity-btn--primary"
                    disabled={noteDraft.trim().length === 0 && !note?.text}
                  >
                    Save Note
                  </button>

                  {note?.text && (
                    <button
                      type="button"
                      className="market-equity-btn market-equity-btn--secondary"
                      onClick={handleDeleteNote}
                    >
                      Delete Note
                    </button>
                  )}
                </div>

                {noteFeedback && (
                  <p className="market-equity-feedback" role="status">
                    {noteFeedback}
                  </p>
                )}
              </form>
            </div>
          </section>
        </div>
      </div>

      {/* TRANSACTIONAL IMPORT PREVIEW MODAL (P0-05) */}
      <ImportPreviewModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        currentKeys={keys}
        onConfirmMerge={(newKeys) => mergeKeys(newKeys)}
      />
    </div>
  );
}
