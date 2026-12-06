/**
 * Storage contract only: WP-00 does not migrate or mutate browser storage.
 * Feature owners consume immutable keys; WP-09 implements safe write/rollback.
 */
export const MARKET_LEGACY_STORAGE_KEYS = Object.freeze({
  watchlist:'newsapp.india-watchlist.v1',
  funds:'newsapp.market-saved-funds.v1',
  indexPins:'newsapp.market-index-pins.v1',
  settings:'dailyEventAI_settings'
});
export const MARKET_R21_STORAGE_KEYS = Object.freeze({
  portfolio:'newsapp.market-portfolio.v1',
  receipts:'newsapp.market-source-receipts.v1',
  watchlistV2:'newsapp.market-watchlist.v2',
  selectedFundHistory:'newsapp.market-fund-history.v1'
});
export const MARKET_STORAGE_RULES = Object.freeze({
  preserveLegacyKeys:true,
  noAutomaticDestructiveMigration:true,
  noPublicQuoteCache:true,
  noHoldingsInTelemetry:true,
  maxSavedEquities:12,
  maxSavedFunds:12,
  maxSourceReceipts:100,
  maxHistorySchemes:12,
  maxHistoryObservationsPerScheme:4000
});
