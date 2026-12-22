import {
  R21_MARKET_WORKSPACE_IDS,
  R21_DEFAULT_WORKSPACE,
  getR21MarketViewFromHash,
  withR21MarketViewHash
} from '../market/contracts/index.js';

export const LEGACY_MARKET_WORKSPACE_IDS = Object.freeze(['indices', 'equity', 'funds', 'currency']);
export const MARKET_WORKSPACE_IDS = R21_MARKET_WORKSPACE_IDS;

export function getMarketWorkspaceFromHash(hash = '') {
  return getR21MarketViewFromHash(hash);
}

export function withMarketWorkspaceHash(hash = '#/markets', view = R21_DEFAULT_WORKSPACE) {
  return withR21MarketViewHash(hash, view);
}

/** Accept old Market Today bookmarks without preserving a retired UI toggle. */
export function withoutMarketPreviewHash(hash) {
  const queryIndex = hash.indexOf('?');
  const route = hash.slice(0, Math.max(0, queryIndex));
  if (!['#/markets', '#/market-classic'].includes(route)) return hash;
  const params = new URLSearchParams(hash.slice(queryIndex + 1));
  if (params.get('preview') !== 'today') return hash;
  params.delete('preview');
  return params.size ? route + '?' + params.toString() : route;
}
