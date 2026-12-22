/** Small lists the reader arranges: indices, currency pairs, coins. Kept in this browser. */
import { useCallback, useSyncExternalStore } from 'react';
import { safeGetJson, safeSetJson } from '../../data/safeStorage.js';
import { DEFAULT_COINS, COINS } from '../data/crypto.js';
import { CURRENCIES, DEFAULT_PAIRS } from '../data/rates.js';

export const INDEX_CHOICES = Object.freeze({
  'nifty-50': 'NIFTY 50', 'nifty-bank': 'NIFTY Bank', 'nifty-next-50': 'NIFTY Next 50', 'nifty-midcap-150': 'NIFTY Midcap 150',
  'nifty-smallcap-250': 'NIFTY Smallcap 250', 'nifty-500': 'NIFTY 500', 'nifty-it': 'NIFTY IT',
  'nifty-financial-services': 'NIFTY Financials', 'india-vix': 'India VIX',
});
/** Pins from the old Market page, by its index names. */
const OLD_PINS = {
  NIFTY50: 'nifty-50', BANKNIFTY: 'nifty-bank', NIFTYNEXT50: 'nifty-next-50', NIFTYMIDCAP150: 'nifty-midcap-150',
  NIFTYSMALLCAP250: 'nifty-smallcap-250', NIFTY500: 'nifty-500', NIFTYIT: 'nifty-it', NIFTYFINSERVICE: 'nifty-financial-services', INDIAVIX: 'india-vix',
};
const fromOldPins = () => {
  const pins = safeGetJson('newsapp.market-index-pins.v1', []);
  const mine = (Array.isArray(pins) ? pins : []).map(pin => OLD_PINS[String(pin).replace(/^index:NSE:/, '')]).filter(Boolean);
  return mine.length ? [...mine, ...Object.keys(INDEX_CHOICES)] : null;
};
const isPair = pair => {
  const [base, quote] = String(pair).split('/');
  return base !== quote && Object.hasOwn(CURRENCIES, base) && Object.hasOwn(CURRENCIES, quote);
};
const LISTS = {
  indices: { key: 'newsapp.market-s.indices.v1', start: Object.keys(INDEX_CHOICES).slice(0, 8), max: 8, valid: id => Object.hasOwn(INDEX_CHOICES, id) },
  pairs: { key: 'newsapp.market-s.pairs.v1', start: DEFAULT_PAIRS, max: 12, valid: isPair },
  coins: { key: 'newsapp.market-s.coins.v1', start: DEFAULT_COINS, max: 10, valid: id => Object.hasOwn(COINS, id) },
};

const values = new Map();
const listeners = new Set();
export function cleanList(name, saved) {
  const { start, max, valid } = LISTS[name];
  const rows = Array.isArray(saved) ? [...new Set(saved)].filter(valid).slice(0, max) : [];
  return rows.length ? rows : [...start];
}
function read(name) {
  if (!values.has(name)) values.set(name, cleanList(name, safeGetJson(LISTS[name].key, null) ?? (name === 'indices' ? fromOldPins() : null)));
  return values.get(name);
}
const subscribe = listener => { listeners.add(listener); return () => listeners.delete(listener); };

/** [list, setList, max]. An empty list goes back to the starting one. */
export function useList(name) {
  const list = useSyncExternalStore(subscribe, () => read(name));
  const setList = useCallback(next => {
    const rows = cleanList(name, next);
    values.set(name, rows);
    safeSetJson(LISTS[name].key, rows);
    for (const listener of listeners) listener();
  }, [name]);
  return [list, setList, LISTS[name].max];
}
